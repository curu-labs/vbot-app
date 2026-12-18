/**
 * 单个会话的 SSE 事件流：GET /api/v1/sessions/{id}/events。
 *
 * 浏览器原生 EventSource 不能携带 Authorization 头，因此通过 openapi-fetch 以流的形式读取响应体，
 * 再交给成熟的 eventsource-parser 解析 SSE 帧（处理分片、多行 data、id、注释心跳等）。
 *
 * 本模块负责：
 * - 断点续传：有进度时发 Last-Event-ID，否则 ?mode=live（不发超大序号）；
 * - 去重：持久事件（seq > 0）序号不大于已处理序号时丢弃；瞬态事件（seq 为 0）直接下发；
 * - 心跳看门狗：服务端每 18 秒发一次 ping，超过 heartbeatTimeoutMs 没收到任何数据即判定断线；
 * - 退避重连：指数退避加抖动；重连前回调 onGap 让上层补拉历史并给出新的续传位置；
 * - 401 / 403 / 404 停止重连并通过 onFatal 上报。
 */
import { createParser } from 'eventsource-parser';
import type { ApiClient } from '../client.ts';
import { ApiError } from '../errors.ts';
import type { SessionEvent } from '../types.ts';

export type SessionStreamState = 'connecting' | 'open' | 'reconnecting' | 'stopped';

export interface SessionStreamOptions {
  api: ApiClient;
  sessionId: string;
  /** 已处理的最后一个持久事件序号（通常为 history.last_seq）；0 表示只订阅实时事件。 */
  startSeq: number;
  /** 已去重的事件。 */
  onEvent: (event: SessionEvent) => void;
  onState?: (state: SessionStreamState) => void;
  /** 不可恢复的错误（401 / 403 / 404）：流已停止。 */
  onFatal?: (error: ApiError) => void;
  /** 断线后、重连前调用：上层补拉历史，返回新的续传序号；返回 undefined 则沿用当前进度。 */
  onGap?: () => Promise<number | undefined>;
  /** 心跳超时，默认 45 秒。 */
  heartbeatTimeoutMs?: number;
  /** 重连退避，默认 1 秒起、30 秒封顶。 */
  backoff?: { baseMs: number; maxMs: number };
  random?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

export interface SessionStreamHandle {
  close(): void;
  /** 当前已处理的最后一个持久事件序号。 */
  readonly lastSeq: number;
}

const DEFAULT_HEARTBEAT_TIMEOUT_MS = 45_000;
const DEFAULT_BACKOFF = { baseMs: 1_000, maxMs: 30_000 };

/** 可被取消的等待；正常到时也要移除监听，避免在长存活的 closer 信号上逐次累积。 */
const abortableSleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });

function isFatal(err: unknown): err is ApiError {
  return err instanceof ApiError && (err.isUnauthorized || err.isForbidden || err.isNotFound);
}

export function openSessionStream(o: SessionStreamOptions): SessionStreamHandle {
  const closer = new AbortController();
  const heartbeatTimeoutMs = o.heartbeatTimeoutMs ?? DEFAULT_HEARTBEAT_TIMEOUT_MS;
  const backoff = o.backoff ?? DEFAULT_BACKOFF;
  const random = o.random ?? Math.random;
  const sleep = o.sleep ?? abortableSleep;
  let lastSeq = Math.max(0, o.startSeq);

  const deliver = (raw: string) => {
    let event: SessionEvent;
    try {
      event = JSON.parse(raw) as SessionEvent;
    } catch {
      return; // 单帧损坏不影响整条流
    }
    if (typeof event.seq === 'number' && event.seq > 0) {
      if (event.seq <= lastSeq) return; // 续传回放中已处理过的事件
      lastSeq = event.seq;
    }
    o.onEvent(event);
  };

  /** 连接一次并读到流结束；返回是否成功建立过连接。不可恢复的错误向上抛出。 */
  const connectOnce = async (): Promise<boolean> => {
    let opened = false;
    const attempt = new AbortController();
    const abortAttempt = () => attempt.abort();
    closer.signal.addEventListener('abort', abortAttempt, { once: true });
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    const feedWatchdog = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(abortAttempt, heartbeatTimeoutMs);
    };
    try {
      const resume = lastSeq > 0;
      const body = await o.api.unwrap(
        o.api.GET('/api/v1/sessions/{id}/events', {
          params: {
            path: { id: o.sessionId },
            query: resume ? undefined : { mode: 'live' },
            header: resume ? { 'Last-Event-ID': String(lastSeq) } : undefined,
          },
          headers: { Accept: 'text/event-stream' },
          parseAs: 'stream',
          signal: attempt.signal,
        }),
      );
      if (!body) return opened;
      opened = true;
      o.onState?.('open');
      feedWatchdog();
      const parser = createParser({
        onEvent: (msg) => {
          if (!msg.event || msg.event === 'session.event' || msg.event === 'message') deliver(msg.data);
        },
      });
      const reader = body.pipeThrough(new TextDecoderStream()).getReader();
      // 中止时主动取消读取：不依赖运行环境是否会随请求信号关闭响应体。
      attempt.signal.addEventListener('abort', () => void reader.cancel().catch(() => undefined), { once: true });
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          feedWatchdog(); // 任何数据（包括心跳注释）都说明连接仍然存活
          parser.feed(value);
        }
      } finally {
        reader.releaseLock();
      }
    } catch (err) {
      // 被看门狗或 close() 中止时视为普通断线；其余可恢复错误同样交给重连。
      if (isFatal(err)) throw err;
    } finally {
      clearTimeout(watchdog);
      closer.signal.removeEventListener('abort', abortAttempt);
      attempt.abort();
    }
    return opened;
  };

  const run = async () => {
    let failures = 0;
    o.onState?.('connecting');
    while (!closer.signal.aborted) {
      try {
        // 成功建立过连接则重置退避，避免长时间稳定运行后的一次断线也要等很久。
        if (await connectOnce()) failures = 0;
      } catch (err) {
        if (closer.signal.aborted) break;
        o.onState?.('stopped');
        o.onFatal?.(err as ApiError);
        return;
      }
      if (closer.signal.aborted) break;
      o.onState?.('reconnecting');
      const base = Math.min(backoff.baseMs * 2 ** failures, backoff.maxMs);
      failures += 1;
      await sleep(Math.round(base * (0.5 + random() * 0.5)), closer.signal);
      if (closer.signal.aborted) break;
      const resumeAt = await o.onGap?.().catch(() => undefined);
      if (typeof resumeAt === 'number' && resumeAt > lastSeq) lastSeq = resumeAt;
    }
    o.onState?.('stopped');
  };

  void run();

  return {
    close: () => closer.abort(),
    get lastSeq() {
      return lastSeq;
    },
  };
}
