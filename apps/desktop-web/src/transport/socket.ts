/**
 * Client transport to vbot-controld (contract C2 v3): REST calls with a Bearer
 * JWT, and the `{ code, message, request_id }` errors they answer with.
 */
import { resolveRestRequest } from './restRoutes.ts';

// Allow for a PVC bind, cold image pull and up to three minutes of Runner registration.
export function cloudRpcTimeoutMs(method: string, params: Record<string, unknown>): number {
  switch (method) {
    case 'machine.wake':
    case 'bot.create':
    case 'bot.spec.import':
    case 'bot.share.import':
    case 'market.templates.import':
    case 'grok.import':
      return 240_000;
    case 'admin.machines.control':
      return params.action === 'start' ? 240_000 : 20_000;
    case 'bot.list':
      return params.auto_bootstrap === true ? 240_000 : 20_000;
    default:
      return 20_000;
  }
}

/** An error answered by the server, keeping its string code and HTTP status. */
export class RpcError extends Error {
  readonly method: string;
  readonly code: string;
  readonly status: number;
  readonly serverMessage: string;
  readonly requestId?: string;

  constructor(method: string, code: string, message: string, status = 0, requestId?: string) {
    super(`[${code}] ${message}`);
    this.name = 'RpcError';
    this.method = method;
    this.code = code;
    this.status = status;
    this.serverMessage = message;
    this.requestId = requestId;
  }

  get isMethodNotFound(): boolean {
    return this.code === 'not_found' || this.status === 404;
  }

  get isConflict(): boolean {
    return this.code === 'conflict' || this.status === 409;
  }

  get isQuotaExceeded(): boolean {
    return this.code === 'quota_exceeded' || this.status === 429;
  }

  get isUnauthorized(): boolean {
    return this.code === 'unauthorized' || this.status === 401;
  }
}

export function rpcErrorCode(err: unknown): string | undefined {
  return err instanceof RpcError ? err.code : undefined;
}

/** Builds the `RpcError` of a non-2xx response from its `{ code, message, request_id }` body. */
export async function errorFromResponse(method: string, res: Response): Promise<RpcError> {
  const body = (await res.json().catch(() => null)) as { code?: string; message?: string; request_id?: string } | null;
  return new RpcError(method, body?.code || `http_${res.status}`, body?.message || res.statusText || `HTTP ${res.status}`, res.status, body?.request_id);
}

/** One REST call: 2xx resolves with the parsed JSON (`{}` for an empty body), anything else rejects. */
export async function restCall<T>(
  fetchImpl: typeof fetch,
  baseUrl: string,
  authToken: string,
  method: string,
  params: Record<string, unknown>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  const spec = resolveRestRequest(method, params);
  const query = new URLSearchParams(spec.query).toString();
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = authToken.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (spec.body) headers['Content-Type'] = 'application/json';

  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${baseUrl}${spec.path}${query ? `?${query}` : ''}`, {
      method: spec.httpMethod,
      headers,
      body: spec.body ? JSON.stringify(spec.body) : undefined,
      signal: signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal,
    });
    if (!res.ok) throw await errorFromResponse(method, res);
    const text = await res.text();
    return (text ? JSON.parse(text) : {}) as T;
  } catch (err) {
    if (timeout.signal.aborted && !signal?.aborted) throw new Error(`RPC ${method} timed out after ${timeoutMs}ms`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
