/**
 * 自动重试的判定与退避计算（纯函数，便于表格化测试）。
 *
 * 规则（与实施方案 §6.3 一致）：
 * - 策略关闭重试、已达最大次数、用户主动取消：不重试；
 * - 网络错误、502 / 503 / 504：重试；
 * - 超时：只有 GET 重试（写操作超时后无法确定服务端是否已执行）；
 * - 其余 4xx / 5xx（含 401）：不重试。
 */

/** 最多重试次数（不含首次请求），即总共最多 3 次请求。 */
export const MAX_RETRIES = 2;

const BASE_DELAY_MS = 500;
const MAX_BACKOFF_MS = 5_000;
/** Retry-After 的上限，避免服务端给出过长等待导致界面长时间无响应。 */
const MAX_RETRY_AFTER_MS = 10_000;

export type AttemptOutcome =
  | { kind: 'status'; status: number }
  | { kind: 'network' }
  | { kind: 'timeout' }
  | { kind: 'aborted' };

export interface RetryContext {
  method: string;
  /** 策略是否允许该请求重试。 */
  retryable: boolean;
  /** 已经重试的次数，首次请求失败时为 0。 */
  attempt: number;
}

const RETRYABLE_STATUS = new Set([502, 503, 504]);

export function shouldRetry(outcome: AttemptOutcome, ctx: RetryContext): boolean {
  if (!ctx.retryable || ctx.attempt >= MAX_RETRIES) return false;
  switch (outcome.kind) {
    case 'aborted':
      return false;
    case 'network':
      return true;
    case 'timeout':
      return ctx.method.toUpperCase() === 'GET';
    case 'status':
      return RETRYABLE_STATUS.has(outcome.status);
  }
}

/**
 * 解析 Retry-After 响应头（秒数或 HTTP 日期），返回毫秒；无法解析时返回 undefined。
 */
export function parseRetryAfter(header: string | null | undefined, now: number = Date.now()): number | undefined {
  if (!header) return undefined;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/**
 * 第 attempt 次重试前的等待时间：优先遵循 Retry-After，否则指数退避（×3）加 ±25% 抖动。
 */
export function backoffMs(attempt: number, retryAfterMs: number | undefined, random: () => number = Math.random): number {
  if (retryAfterMs !== undefined) return Math.min(retryAfterMs, MAX_RETRY_AFTER_MS);
  const base = Math.min(BASE_DELAY_MS * 3 ** attempt, MAX_BACKOFF_MS);
  return Math.round(base * (0.75 + random() * 0.5));
}
