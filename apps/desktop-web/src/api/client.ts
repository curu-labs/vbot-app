/**
 * C2 v3 的有类型请求客户端。
 *
 * 基于 openapi-fetch：路径、参数、请求体和响应类型全部来自契约生成的 paths，
 * 路径参数编码、query 序列化、JSON 解析由 openapi-fetch 完成。本文件只补充三件事：
 * 1. 中间件：注入 Bearer 令牌、按契约路径查策略、401 时通知连接管理；
 * 2. fetch 包装：超时、取消（外部信号 + 连接级信号）、按 retry.ts 规则自动重试；
 * 3. unwrap：成功返回 data，失败统一抛 ApiError。
 *
 * 用法：
 *   const bots = await api.unwrap(api.GET('/api/v1/bots', { params: { query } }));
 *   await api.with({ timeoutMs: COLD_START_TIMEOUT_MS }).unwrap(api.GET(...)); // 调用处覆盖策略
 */
import createClient, { type Client, type Middleware } from 'openapi-fetch';
import { ApiError, ApiErrorCode, toApiError } from './errors.ts';
import type { paths } from './generated/schema.ts';
import { resolvePolicy, type Policy } from './policies.ts';
import { backoffMs, parseRetryAfter, shouldRetry, type AttemptOutcome } from './retry.ts';

export interface ApiLogEntry {
  method: string;
  path: string;
  /** HTTP 状态码；未拿到响应时为 0。 */
  status: number;
  durationMs: number;
  /** 第几次尝试，首次为 0。 */
  attempt: number;
  requestId?: string;
  error?: string;
}

export interface ApiConfig {
  /** 服务端地址，如 https://vbot.example.com（不含 /api/v1）。 */
  baseUrl: string;
  /** 每次请求时读取当前令牌；没有令牌时不带 Authorization。 */
  getToken: () => string | undefined;
  /** 收到 401 时调用，交给连接管理处理（进入“未连接”，不再重试）。 */
  onUnauthorized?: () => void;
  /** 连接级取消信号：断开连接或切换账号时中止所有进行中的请求。 */
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  log?: (entry: ApiLogEntry) => void;
}

interface RequestMeta {
  method: string;
  path: string;
  policy: Policy;
}

/** openapi-fetch 方法返回值的公共形状。 */
interface FetchResult {
  data?: unknown;
  error?: unknown;
  response: Response;
}

export type ApiClient = Client<paths> & {
  readonly baseUrl: string;
  /** 成功返回 data（204 时为 undefined），失败抛 ApiError。 */
  unwrap<R extends FetchResult>(pending: Promise<R>): Promise<Exclude<R['data'], undefined>>;
  /** 派生一个覆盖了超时 / 重试策略的客户端，只影响通过它发出的请求。 */
  with(override: Partial<Policy>): ApiClient;
};

const defaultSleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

/**
 * 把多个取消信号与超时合并成一个控制器。
 * 不使用 AbortSignal.any：部分 WebView 版本不支持。
 *
 * - clearTimer：拿到响应头后清除超时，之后的响应体读取（如 SSE 流）不受超时约束；
 * - release：清除超时并移除挂在外部信号上的监听。连接级信号存活于整个连接期间，
 *   每次请求结束都必须 release，否则监听器与控制器会随轮询请求持续累积（内存泄漏）。
 */
function linkSignals(signals: Array<AbortSignal | undefined | null>, timeoutMs: number) {
  const controller = new AbortController();
  // 统一注销本次挂上的全部监听：abort 它即可移除所有带 { signal } 选项注册的监听器。
  const listeners = new AbortController();
  let timedOut = false;
  for (const s of signals) {
    if (!s) continue;
    if (s.aborted) {
      controller.abort(s.reason);
      break;
    }
    s.addEventListener('abort', () => controller.abort(s.reason), { once: true, signal: listeners.signal });
  }
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort(new DOMException('请求超时', 'TimeoutError'));
        }, timeoutMs)
      : undefined;
  return {
    signal: controller.signal,
    get timedOut() {
      return timedOut;
    },
    clearTimer: () => clearTimeout(timer),
    release: () => {
      clearTimeout(timer);
      listeners.abort();
    },
  };
}

/** 流式响应（SSE）在拿到响应头后仍需响应取消，监听要保留到请求自身的信号结束。 */
function isStreamRequest(request: Request): boolean {
  return request.headers.get('Accept')?.includes('text/event-stream') ?? false;
}

/** 服务端 HTTP 根地址：去掉首尾空白与末尾斜杠，兼容旧配置中的 ws(s):// 写法。 */
export function toHttpOrigin(serverUrl: string): string {
  return serverUrl.trim().replace(/\/+$/, '').replace(/^ws(s?):\/\//i, 'http$1://');
}

export function createApiClient(config: ApiConfig, override?: Partial<Policy>): ApiClient {
  const fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const sleep = config.sleep ?? defaultSleep;
  const random = config.random ?? Math.random;
  const requestMeta = new WeakMap<Request, RequestMeta>();
  const responseMeta = new WeakMap<Response, RequestMeta>();

  const middleware: Middleware = {
    onRequest({ request, schemaPath }) {
      const token = config.getToken()?.trim();
      if (token) request.headers.set('Authorization', `Bearer ${token}`);
      requestMeta.set(request, {
        method: request.method,
        path: schemaPath,
        policy: resolvePolicy(request.method, schemaPath, override),
      });
    },
    onResponse({ response }) {
      if (response.status === 401) config.onUnauthorized?.();
    },
  };

  /** 交给 openapi-fetch 使用的 fetch：负责超时、取消和自动重试。 */
  async function wrappedFetch(input: Request): Promise<Response> {
    const meta = requestMeta.get(input) ?? {
      method: input.method,
      path: new URL(input.url).pathname,
      policy: resolvePolicy(input.method, '', override),
    };
    for (let attempt = 0; ; attempt++) {
      const started = Date.now();
      const link = linkSignals([input.signal, config.signal], meta.policy.timeoutMs);
      let outcome: AttemptOutcome;
      let response: Response | undefined;
      let failure: unknown;
      try {
        // 每次尝试都克隆原请求，保证请求体可以重复发送。
        response = await fetchImpl(new Request(input.clone(), { signal: link.signal }));
        outcome = { kind: 'status', status: response.status };
      } catch (err) {
        failure = err;
        outcome = link.timedOut
          ? { kind: 'timeout' }
          : link.signal.aborted
            ? { kind: 'aborted' }
            : { kind: 'network' };
      } finally {
        link.clearTimer();
      }

      config.log?.({
        method: meta.method,
        path: meta.path,
        status: response?.status ?? 0,
        durationMs: Date.now() - started,
        attempt,
        requestId: response?.headers.get('X-Request-ID') ?? undefined,
        error: outcome.kind === 'status' ? undefined : outcome.kind,
      });

      const retry = shouldRetry(outcome, { method: meta.method, retryable: meta.policy.retry, attempt });
      if (!retry) {
        if (response) {
          responseMeta.set(response, meta);
          // 普通请求拿到响应头即释放监听；SSE 等流式请求保留到调用方关闭流（请求信号 abort）为止。
          if (isStreamRequest(input) && !input.signal.aborted) {
            input.signal.addEventListener('abort', link.release, { once: true });
          } else {
            link.release();
          }
          return response;
        }
        link.release();
        throw clientSideError(outcome, meta, failure);
      }
      link.release();
      // 丢弃本次失败响应的响应体，释放连接。
      void response?.body?.cancel().catch(() => undefined);
      const waitMs = backoffMs(attempt, parseRetryAfter(response?.headers.get('Retry-After')), random);
      // 退避等待同样要响应连接级取消（断开 / 切换账号），否则最长会卡住 10 秒。
      const wait = linkSignals([input.signal, config.signal], 0);
      try {
        await sleep(waitMs, wait.signal);
      } catch (reason) {
        throw clientSideError({ kind: 'aborted' }, meta, reason);
      } finally {
        wait.release();
      }
    }
  }

  const client = createClient<paths>({ baseUrl: config.baseUrl.replace(/\/+$/, ''), fetch: wrappedFetch });
  client.use(middleware);

  const api = client as ApiClient;
  Object.defineProperty(api, 'baseUrl', { value: config.baseUrl, enumerable: true });
  api.unwrap = async <R extends FetchResult>(pending: Promise<R>) => {
    const { data, error, response } = await pending;
    if (response.ok) return data as Exclude<R['data'], undefined>;
    const meta = responseMeta.get(response);
    throw toApiError(error, response, { method: meta?.method ?? '', path: meta?.path ?? '' });
  };
  api.with = (next) => createApiClient(config, { ...override, ...next });
  return api;
}

function clientSideError(outcome: AttemptOutcome, meta: RequestMeta, cause: unknown): ApiError {
  const base = { status: 0, method: meta.method, path: meta.path, cause };
  switch (outcome.kind) {
    case 'timeout':
      return new ApiError({ ...base, code: ApiErrorCode.Timeout, message: `请求超时（${meta.policy.timeoutMs / 1000} 秒）` });
    case 'aborted':
      return new ApiError({ ...base, code: ApiErrorCode.Aborted, message: '请求已取消' });
    default:
      return new ApiError({ ...base, code: ApiErrorCode.Network, message: '网络连接失败，请检查网络或服务端地址' });
  }
}
