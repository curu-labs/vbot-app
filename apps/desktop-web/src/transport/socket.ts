/**
 * Client transport to vbot-controld (contract C2 §1.1): the WebSocket URL, its
 * authentication and JSON-RPC errors.
 */
import { C2ErrorCode } from './c2.ts';

/** Subprotocol announcing the C2 client API; the server echoes it on accept. */
export const C2_SUBPROTOCOL = 'vbot.v2';
const JWT_SUBPROTOCOL_PREFIX = 'vbot.jwt.';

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

/** WebSocket URL of `/ws/client`. Credentials never go in the URL. */
export function buildClientWsUrl(serverUrl: string): string {
  const trimmed = serverUrl.trim().replace(/\/+$/, '');
  if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) {
    return trimmed.endsWith('/ws/client') ? trimmed : `${trimmed}/ws/client`;
  }
  if (trimmed.startsWith('https://')) return `wss://${trimmed.slice('https://'.length)}/ws/client`;
  if (trimmed.startsWith('http://')) return `ws://${trimmed.slice('http://'.length)}/ws/client`;
  return `ws://${trimmed}/ws/client`;
}

/**
 * Subprotocols carrying the JWT (`Sec-WebSocket-Protocol: vbot.v2, vbot.jwt.<jwt>`).
 * A JWT is base64url segments joined by dots, all valid subprotocol characters.
 */
export function clientWsProtocols(authToken: string): string[] {
  const token = authToken.trim();
  return token ? [C2_SUBPROTOCOL, JWT_SUBPROTOCOL_PREFIX + token] : [C2_SUBPROTOCOL];
}

/** A JSON-RPC error answered by the server, keeping its code. */
export class RpcError extends Error {
  readonly code: number;
  readonly method: string;

  constructor(method: string, code: number, message: string) {
    super(`[${code}] ${message}`);
    this.name = 'RpcError';
    this.method = method;
    this.code = code;
  }

  get isMethodNotFound(): boolean {
    return this.code === C2ErrorCode.MethodNotFound;
  }

  get isConflict(): boolean {
    return this.code === C2ErrorCode.Conflict;
  }

  get isQuotaExceeded(): boolean {
    return this.code === C2ErrorCode.QuotaExceeded;
  }

  get isUnauthorized(): boolean {
    return this.code === C2ErrorCode.Unauthorized;
  }
}

export function rpcErrorCode(err: unknown): number | undefined {
  return err instanceof RpcError ? err.code : undefined;
}
