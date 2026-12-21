/**
 * 云电脑桌面的连接流程（纯逻辑，便于测试）：
 *   检查云电脑状态 → 休眠则唤醒并等待就绪 → 向服务端申请带 ticket 的启动地址 → 得到 iframe 地址。
 */
import { toHttpOrigin } from '../api/client.ts';
import { isApiError } from '../api/errors.ts';

export type DesktopPhase = 'checking' | 'waking' | 'connecting';

export interface ConnectDeps {
  /** 当前云电脑状态，没有云电脑时返回 undefined。 */
  getStatus(): Promise<string | undefined>;
  /** 唤醒云电脑，返回唤醒后的状态。 */
  wake(): Promise<string | undefined>;
  /** 申请启动地址（相对路径）。 */
  createSession(): Promise<string>;
  sleep(ms: number): Promise<void>;
  isCancelled(): boolean;
  onPhase(phase: DesktopPhase): void;
}

export interface ConnectOptions {
  pollMs?: number;
  /** 唤醒后等待就绪的最多轮询次数。 */
  maxPolls?: number;
  /** 申请启动地址遇到 machine_not_ready 时的最多重试次数。 */
  sessionRetries?: number;
}

/** 云电脑始终没有进入就绪状态。 */
export class DesktopNotReadyError extends Error {
  constructor() {
    super('machine not ready');
    this.name = 'DesktopNotReadyError';
  }
}

/** 服务端返回的地址不在预期范围内（防止 iframe 被引到别处）。 */
export class DesktopUrlError extends Error {
  constructor() {
    super('invalid desktop url');
    this.name = 'DesktopUrlError';
  }
}

const DESKTOP_PATH_PREFIX = '/api/v1/machine/desktop/';

/**
 * 把服务端返回的相对地址拼成 iframe 地址。只接受控制面同源、且位于桌面接口路径下的地址。
 * 与 API 客户端一致：直接拼在 serverUrl 之后，保留 serverUrl 自带的路径前缀。
 */
export function resolveDesktopUrl(serverUrl: string, vncUrl: string): string {
  const origin = toHttpOrigin(serverUrl);
  if (!origin || !vncUrl) throw new DesktopUrlError();
  let base: URL;
  let url: URL;
  try {
    base = new URL(origin);
    url = new URL(vncUrl.startsWith('/') ? origin + vncUrl : vncUrl);
  } catch {
    throw new DesktopUrlError();
  }
  const basePath = base.pathname.replace(/\/+$/, '');
  if (url.origin !== base.origin || !url.pathname.startsWith(basePath + DESKTOP_PATH_PREFIX)) {
    throw new DesktopUrlError();
  }
  return url.toString();
}

function isMachineNotReady(err: unknown): boolean {
  return isApiError(err) && (err.isConflict || err.code === 'machine_not_ready');
}

/** 识别登录会话所需的连接配置（只取服务端地址与令牌）。 */
export interface SessionIdentity {
  serverUrl: string;
  authToken: string;
}

/** 登录会话标识：服务端或令牌任一变化（重新登录、切换账号 / 服务端）都视为另一个会话。 */
export function sessionKey(config: SessionIdentity): string {
  return JSON.stringify([config.serverUrl.trim(), config.authToken]);
}

/**
 * 桌面画面与接管状态所属的登录会话是否已经失效：
 * 已断开（含收到 401）或会话标识变了。`reconnecting` / `connecting` 只是网络抖动，不算失效。
 */
export function isSessionLost(
  baselineKey: string,
  snapshot: { connectionStatus: string; config: SessionIdentity },
): boolean {
  return snapshot.connectionStatus === 'disconnected' || sessionKey(snapshot.config) !== baselineKey;
}

/** 返回启动地址（相对路径）；被取消时返回 undefined。 */
export async function connectDesktop(deps: ConnectDeps, options: ConnectOptions = {}): Promise<string | undefined> {
  const pollMs = options.pollMs ?? 3000;
  const maxPolls = options.maxPolls ?? 40;
  const sessionRetries = options.sessionRetries ?? 5;

  deps.onPhase('checking');
  let status = await deps.getStatus();
  if (deps.isCancelled()) return undefined;

  if (status !== 'ready') {
    deps.onPhase('waking');
    status = await deps.wake();
    let pollErrors = 0;
    for (let i = 0; status !== 'ready' && i < maxPolls; i++) {
      await deps.sleep(pollMs);
      if (deps.isCancelled()) return undefined;
      try {
        status = await deps.getStatus();
        pollErrors = 0;
      } catch (err) {
        // 冷启动期间偶发的网络抖动不应让整个流程失败，连续出错才放弃。
        if (++pollErrors > 2) throw err;
      }
    }
    if (deps.isCancelled()) return undefined;
    if (status !== 'ready') throw new DesktopNotReadyError();
  }

  deps.onPhase('connecting');
  for (let attempt = 0; ; attempt++) {
    try {
      const vncUrl = await deps.createSession();
      return deps.isCancelled() ? undefined : vncUrl;
    } catch (err) {
      // 刚唤醒时实例可能还没拿到地址，稍等重试。
      if (!isMachineNotReady(err) || attempt >= sessionRetries) throw err;
      await deps.sleep(pollMs);
      if (deps.isCancelled()) return undefined;
    }
  }
}
