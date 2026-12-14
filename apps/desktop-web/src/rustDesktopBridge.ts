/** Native window services and the optional local device connector.
 * Employee sessions and file previews always use the cloud transport.
 */
import {
  CloudBotBridgeController,
  type CloudBotBridgeOptions,
  type CloudBotConfig,
  type CloudBotSnapshot,
} from './cloudBotBridge.ts';

export interface LocalRustBotDaemonStatus {
  runner_id: string;
  workspace_root: string;
  bot_enabled: boolean;
  connected_to_cloud: boolean;
  active_executions: number;
  cloud_ws_url: string;
}

export interface RustDesktopSnapshot {
  cloud: CloudBotSnapshot;
  localBot: LocalRustBotDaemonStatus | null;
}

declare global {
  interface Window {
    __VCODER_RUST_DESKTOP__?: Partial<CloudBotConfig> & { workspaceRoot?: string };
  }
}

class LocalDesktopApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class RustDesktopHostController {
  readonly cloud: CloudBotBridgeController;
  private readonly localApiBase: string;
  private readonly fetchFn: typeof fetch;
  private localBot: LocalRustBotDaemonStatus | null = null;
  private cachedSnapshot: RustDesktopSnapshot | null = null;
  private listeners = new Set<() => void>();
  private statusTimer: ReturnType<typeof setInterval> | null = null;
  private ssoPollTimer: ReturnType<typeof setInterval> | null = null;
  private ssoWatchUntil = 0;
  private deviceGeneration = 0;
  private updatingCloudConnection = false;

  constructor(
    localApiBase: string,
    cloudOptions: CloudBotBridgeOptions = {},
  ) {
    this.localApiBase = localApiBase.replace(/\/+$/, '');
    this.fetchFn =
      cloudOptions.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : fetch);
    this.cloud = new CloudBotBridgeController({
      ...cloudOptions,
      persistConfig: false,
    });
    this.cloud.subscribe(() => this.notify());

    if (cloudOptions.autoConnect !== false) {
      const initialAuth = cloudOptions.initialConfig?.authToken ?? '';
      const resolvedAuth = this.cloud.getSnapshot().config.authToken;
      if (!initialAuth && resolvedAuth) {
        void this.updateCloudConnection({
          serverUrl: this.cloud.getSnapshot().config.serverUrl,
          authToken: resolvedAuth,
        }).catch(() => {});
      }
      void this.pollLocalBotStatus();
      this.statusTimer = setInterval(() => void this.pollLocalBotStatus(), 3_000);
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): RustDesktopSnapshot {
    if (!this.cachedSnapshot) {
      this.cachedSnapshot = {
        cloud: this.cloud.getSnapshot(),
        localBot: this.localBot,
      };
    }
    return this.cachedSnapshot;
  }

  private notify(): void {
    this.cachedSnapshot = null;
    for (const fn of this.listeners) fn();
  }

  dispose(): void {
    if (this.statusTimer) clearInterval(this.statusTimer);
    if (this.ssoPollTimer) clearInterval(this.ssoPollTimer);
    this.cloud.dispose();
  }

  private async callLocalJson<T>(path: string, body?: unknown): Promise<T> {
    const res = await this.fetchFn(`${this.localApiBase}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-VCoder-Desktop-Token': this.cloud.getSnapshot().config.localDesktopApiToken ?? '' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      let message = text || `Local Desktop API ${path} returned ${res.status}`;
      try {
        const body = JSON.parse(text) as { error?: unknown };
        if (typeof body.error === 'string') message = body.error;
      } catch { /* retain plain-text server errors */ }
      throw new LocalDesktopApiError(res.status, message);
    }
    return (await res.json()) as T;
  }

  async pollLocalBotStatus(): Promise<void> {
    const generation = this.deviceGeneration;
    try {
      const st = await this.callLocalJson<LocalRustBotDaemonStatus>('/api/desktop/status');
      if (generation !== this.deviceGeneration) return;
      this.localBot = st;
      if (
        !this.updatingCloudConnection &&
        (!this.cloud.getSnapshot().config.authToken || Date.now() < this.ssoWatchUntil)
      ) {
        await this.syncAuthFromDesktopHost();
      }
      this.notify();
    } catch {
      // ignore
    }
  }

  private async syncAuthFromDesktopHost(): Promise<boolean> {
    try {
      const cfg = await this.callLocalJson<{
        serverUrl?: string;
        authToken?: string;
      }>('/api/desktop/config');
      const cur = this.cloud.getSnapshot().config;
      if (
        typeof cfg.authToken === 'string' &&
        cfg.authToken.trim() !== '' &&
        (cfg.authToken !== cur.authToken || (cfg.serverUrl && cfg.serverUrl !== cur.serverUrl))
      ) {
        this.ssoWatchUntil = 0;
        if (this.ssoPollTimer) {
          clearInterval(this.ssoPollTimer);
          this.ssoPollTimer = null;
        }
        this.cloud.replaceConnectionConfig({
          serverUrl: cfg.serverUrl || cur.serverUrl,
          authToken: cfg.authToken,
        });
        this.notify();
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  async startDesktopSso(serverUrl?: string): Promise<void> {
    const targetServer = (serverUrl ?? this.cloud.getSnapshot().config.serverUrl).trim();
    const res = await this.callLocalJson<{ loginUrl: string; nonce: string }>(
      '/api/desktop/sso/start',
      { serverUrl: targetServer },
    );
    this.ssoWatchUntil = Date.now() + 180_000;
    if (this.ssoPollTimer) clearInterval(this.ssoPollTimer);
    this.ssoPollTimer = setInterval(() => {
      if (Date.now() >= this.ssoWatchUntil) {
        if (this.ssoPollTimer) {
          clearInterval(this.ssoPollTimer);
          this.ssoPollTimer = null;
        }
        return;
      }
      void this.syncAuthFromDesktopHost();
      void this.pollLocalBotStatus();
    }, 900);
    if (typeof window !== 'undefined' && res.loginUrl) {
      window.location.assign(res.loginUrl);
    }
  }

  async updateCloudConnection(config: Pick<CloudBotConfig, 'serverUrl' | 'authToken'>): Promise<void> {
    if (this.updatingCloudConnection) throw new Error('A cloud connection update is already in progress');
    this.updatingCloudConnection = true;
    try {
      const result = await this.callLocalJson<{
        serverUrl: string;
        authToken: string;
        status: LocalRustBotDaemonStatus;
      }>('/api/desktop/connection', config);
      const previous = this.cloud.getSnapshot();
      const changed = result.serverUrl !== previous.config.serverUrl || result.authToken !== previous.config.authToken;
      this.deviceGeneration += 1;
      this.localBot = result.status;
      if (changed) {
        this.cloud.replaceConnectionConfig({
          serverUrl: result.serverUrl,
          authToken: result.authToken,
        });
      } else if (previous.connectionStatus !== 'connected') {
        this.cloud.connect();
      }
      this.cloud.clearPersistedAuthToken();
      this.notify();
    } finally {
      this.updatingCloudConnection = false;
    }
  }

  async toggleLocalBot(): Promise<void> {
    const target = !(this.localBot?.bot_enabled ?? true);
    const st = await this.callLocalJson<LocalRustBotDaemonStatus>('/api/desktop/toggle-bot', {
      enabled: target,
    });
    this.localBot = st;
    this.notify();
  }

  async chooseDeviceFolder(): Promise<void> {
    const result = await this.callLocalJson<{
      selected: boolean;
      status?: LocalRustBotDaemonStatus;
    }>('/api/desktop/select-workspace', {});
    if (!result.selected) return;
    this.deviceGeneration += 1;
    if (result.status) this.localBot = result.status;
    this.notify();
    await this.pollLocalBotStatus();
  }
}

let activeRustDesktopController: RustDesktopHostController | null = null;

export function getRustDesktopController(): RustDesktopHostController | null {
  return activeRustDesktopController;
}

export function installRustDesktopBridgeIfPresent(): RustDesktopHostController | null {
  if (activeRustDesktopController) return activeRustDesktopController;
  if (typeof window === 'undefined' || !window.__VCODER_RUST_DESKTOP__) {
    return null;
  }


  const injected = window.__VCODER_RUST_DESKTOP__;
  const localApiUrl = injected.localDesktopApiUrl || window.location.origin;

  const controller = new RustDesktopHostController(localApiUrl, {
    initialConfig: {
      ...injected,
      desktopMode: true,
      localDesktopApiUrl: localApiUrl,
    },
  });
  activeRustDesktopController = controller;

  return controller;
}
