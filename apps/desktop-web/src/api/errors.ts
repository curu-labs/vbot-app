/**
 * C2 v3 的统一错误模型。
 *
 * 服务端非 2xx 响应的错误体为 `{ code, message, request_id }`（契约 ErrorBody）；
 * 客户端侧的网络错误、超时、取消等也统一包装成 ApiError，调用方只需处理一种错误类型。
 */
import type { components } from './generated/schema.ts';

type ServerErrorCode = components['schemas']['ErrorBody']['code'];

export const ApiErrorCode = {
  // 服务端错误码（与契约 ErrorBody.code 一致）
  InvalidArgument: 'invalid_argument',
  Unauthorized: 'unauthorized',
  Forbidden: 'forbidden',
  NotFound: 'not_found',
  Conflict: 'conflict',
  QuotaExceeded: 'quota_exceeded',
  Internal: 'internal_error',
  // 客户端侧错误码
  Network: 'network',
  Timeout: 'timeout',
  Aborted: 'aborted',
  /** 契约中不存在该接口（服务端尚未提供）。 */
  Unsupported: 'unsupported',
  /** 客户端与服务端契约主版本不兼容。 */
  Incompatible: 'incompatible_version',
} as const satisfies Record<string, ServerErrorCode | string>;

export type ApiErrorCodeValue = (typeof ApiErrorCode)[keyof typeof ApiErrorCode];

export interface ApiErrorInit {
  /** HTTP 状态码；客户端侧错误为 0。 */
  status: number;
  /** 错误码；服务端返回的未知 code 原样保留。 */
  code: ApiErrorCodeValue | (string & {});
  /** 人类可读的错误信息，可直接展示。 */
  message: string;
  requestId?: string;
  /** HTTP 方法，如 GET。 */
  method?: string;
  /** 契约路径模板，如 /api/v1/bots/{botID}。 */
  path?: string;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly method: string;
  readonly path: string;

  constructor(init: ApiErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.method = init.method ?? '';
    this.path = init.path ?? '';
  }

  get isConflict(): boolean {
    return this.code === ApiErrorCode.Conflict || this.status === 409;
  }

  get isQuotaExceeded(): boolean {
    return this.code === ApiErrorCode.QuotaExceeded || this.status === 429;
  }

  get isUnauthorized(): boolean {
    return this.code === ApiErrorCode.Unauthorized || this.status === 401;
  }

  get isForbidden(): boolean {
    return this.code === ApiErrorCode.Forbidden || this.status === 403;
  }

  get isNotFound(): boolean {
    return this.code === ApiErrorCode.NotFound || this.status === 404;
  }

  get isUnsupported(): boolean {
    return this.code === ApiErrorCode.Unsupported;
  }

  /** 网络抖动或服务端暂时不可用，稍后重试可能成功。 */
  get isTransient(): boolean {
    return (
      this.code === ApiErrorCode.Network ||
      this.code === ApiErrorCode.Timeout ||
      this.status === 502 ||
      this.status === 503 ||
      this.status === 504
    );
  }
}

/** 从状态码推断错误码，用于错误体缺失或不是 JSON 的情况。 */
function codeFromStatus(status: number): string {
  switch (status) {
    case 400:
      return ApiErrorCode.InvalidArgument;
    case 401:
      return ApiErrorCode.Unauthorized;
    case 403:
      return ApiErrorCode.Forbidden;
    case 404:
      return ApiErrorCode.NotFound;
    case 409:
      return ApiErrorCode.Conflict;
    case 429:
      return ApiErrorCode.QuotaExceeded;
    default:
      return ApiErrorCode.Internal;
  }
}

/**
 * 把服务端错误体（openapi-fetch 已解析的 error 字段，可能是对象、字符串或空）转成 ApiError。
 * 错误体缺字段时按 HTTP 状态码兜底；请求编号缺省取响应头 X-Request-ID。
 */
export function toApiError(
  body: unknown,
  response: Response,
  request: { method: string; path: string },
): ApiError {
  const obj = body && typeof body === 'object' ? (body as Record<string, unknown>) : undefined;
  const code = typeof obj?.code === 'string' && obj.code ? obj.code : codeFromStatus(response.status);
  const message =
    (typeof obj?.message === 'string' && obj.message) ||
    (typeof body === 'string' && body.trim()) ||
    response.statusText ||
    `HTTP ${response.status}`;
  const requestId =
    (typeof obj?.request_id === 'string' && obj.request_id) || response.headers.get('X-Request-ID') || undefined;
  return new ApiError({ status: response.status, code, message, requestId, ...request });
}

/** 界面展示用：错误信息后附请求编号，便于用户反馈时与服务端日志对照。 */
export function errorMessageForUi(err: unknown): string {
  if (err instanceof ApiError) {
    return err.requestId ? `${err.message}（请求编号 ${err.requestId}）` : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

/** 类型守卫：判断错误是否为接口层统一的 ApiError。 */
export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}
