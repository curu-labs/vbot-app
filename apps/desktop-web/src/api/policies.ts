/**
 * 接口策略表：按“契约路径模板 + HTTP 方法”登记超时与重试规则。
 *
 * - 键类型来自生成的 paths：接口在契约中改名或删除时，这里会编译失败，策略不会悄悄失效；
 * - 未登记的接口使用默认策略：超时 20 秒，GET 可重试，写操作不重试；
 * - 同一路径下由参数决定快慢的接口（如带 auto_bootstrap 的 bot 列表），在调用处用 api.with() 覆盖。
 */
import type { paths } from './generated/schema.ts';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';
export type ContractPath = keyof paths;

export interface Policy {
  /** 超时（毫秒）。 */
  timeoutMs: number;
  /** 失败时是否允许自动重试（仍受 retry.ts 的判定规则约束）。 */
  retry: boolean;
}

export const DEFAULT_TIMEOUT_MS = 20_000;
/** 冷启动类操作：要拉镜像、开云电脑，最长可达数分钟。 */
export const COLD_START_TIMEOUT_MS = 240_000;
export const UPLOAD_TIMEOUT_MS = 35_000;
/** 超过该时长的请求不自动重试，避免用户等待时间成倍增加。 */
const NO_RETRY_ABOVE_MS = 60_000;

type PolicyTable = {
  [P in ContractPath]?: { [M in HttpMethod & keyof paths[P]]?: Partial<Policy> };
};

export const POLICIES: PolicyTable = {
  '/api/v1/machine/wake': { post: { timeoutMs: COLD_START_TIMEOUT_MS } },
  '/api/v1/bots': { post: { timeoutMs: COLD_START_TIMEOUT_MS } },
  '/api/v1/bots/import-spec': { post: { timeoutMs: COLD_START_TIMEOUT_MS } },
  '/api/v1/shares/{token}/import': { post: { timeoutMs: COLD_START_TIMEOUT_MS } },
  '/api/v1/market/templates/{id}/import': { post: { timeoutMs: COLD_START_TIMEOUT_MS } },
  '/api/v1/imports/grok/import': { post: { timeoutMs: COLD_START_TIMEOUT_MS } },
  '/api/v1/bots/{botID}/upload': { post: { timeoutMs: UPLOAD_TIMEOUT_MS } },
  // 服务端要从 GitHub 下载（最长 60 秒）再写库。
  '/api/v1/admin/hub/sync': { post: { timeoutMs: 120_000 } },
  // 发消息带 client_message_id，服务端按它去重（DeliverFromUser 的 DedupeKey），重发不会产生重复消息。
  '/api/v1/sessions/{id}/turns': { post: { retry: true } },
  // 事件流由 sessionStream 自己负责退避重连，客户端层不再叠加重试。
  '/api/v1/sessions/{id}/events': { get: { retry: false } },
};

/** 查出某个请求的最终策略；override 为调用处通过 api.with() 指定的覆盖值。 */
export function resolvePolicy(method: string, schemaPath: string, override?: Partial<Policy>): Policy {
  const m = method.toLowerCase() as HttpMethod;
  const entry = (POLICIES as Record<string, Partial<Record<HttpMethod, Partial<Policy>>> | undefined>)[schemaPath]?.[m];
  const timeoutMs = override?.timeoutMs ?? entry?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retry = override?.retry ?? entry?.retry ?? m === 'get';
  return { timeoutMs, retry: retry && timeoutMs <= NO_RETRY_ABOVE_MS };
}
