/**
 * VBot cloud session transport over WebSocket JSON-RPC 2.0
 *
 * Connects `@vbot/ui` to `vbot-controld` (`/ws/client`, client contract C2
 * v2.0.2 — `vbot-controld/api/`) and translates its JSON-RPC into the webview
 * HostToWebviewMessage / RuntimeEvent protocol the UI consumes.
 *
 * Each digital employee (bot) has exactly one resident session. The main chat
 * shows only the messages the employee and the user exchange (`message_delta` /
 * `message`), a one-line `activity` status and the pending actions (approvals,
 * questions, desktop takeovers); tool calls and thinking are stream detail and
 * are not shown here.
 */
import {
  encodeHostMessageForWire,
  stampHostMessage,
  type Attachment,
  type EcosystemData,
  type FileViewerData,
  type HistorySession,
  type HostBridgeApi,
  type HostToWebviewMessage,
  type ProviderCatalogData,
  type RuntimeEvent,
  type Session,
} from '@vbot/shared';
import { isRpcRequest, type RpcErrorCode, type RpcRequestEnvelope } from '@vbot/shared/rpc';
import I18n from '@vbot/ui/i18n';
import {
  C2ErrorCode,
  isStreamDetailKind,
  type ActionRespondResult,
  type ApprovalRespondParams,
  type QuestionRespondParams,
  type ActivityPayload,
  type AttachmentView,
  type ApprovalResolvedPayload,
  type BackgroundTaskView,
  type C2EventPayloads,
  type InboxUpdatedPayload,
  type MessageDeltaPayload,
  type MessagePayload,
  type MessagesCancelledPayload,
  type NotesUpdatedPayload,
  type PendingActionView,
  type QuestionAnsweredPayload,
  type QuestionRequestedPayload,
  type ReminderView,
  type SessionEventFrame,
  type SessionHistoryResult,
  type SessionView,
  type TakeoverRequestedPayload,
  type TakeoverResolvedPayload,
  type TaskFinishedPayload,
  type TaskStartedPayload,
  type TurnCompletedPayload,
  type TurnFailedPayload,
  type TurnSubmitResult,
} from './transport/c2.ts';
import { buildModelCatalog, type PlatformModel } from './chat/modelCatalog.ts';
import { uploadChatFiles } from './chat/attachments.ts';
import { readCloudFile, visibleWorkspacePath } from './transport/cloudFiles.ts';
import { canRememberAction, missingRequiredAnswer, pendingActionError, submitPendingAction, type PendingCard } from './chat/pendingActions.ts';
import { mergeTasks } from './chat/work.ts';
import { buildClientWsUrl, clientWsProtocols, cloudRpcTimeoutMs, RpcError } from './transport/socket.ts';
import {
  OpenDrafts,
  SessionInbox,
  activityText,
  approvalDecision,
  bubbleFromMessage,
  confirmationFor,
  historyToChatMessages,
  isMainChatMessage,
  questionAnswers,
  takeoverFromEvent,
  takeoverFromPending,
  turnFailedCode,
  turnFailedText,
  type ConfirmChoice,
  type TakeoverCard,
} from './chat/c2Chat.ts';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface CloudBotConfig {
  /** Base HTTP(S) or WS(S) URL of `vbot-controld`, e.g. `http://127.0.0.1:8787` */
  serverUrl: string;
  /** Enterprise user JWT (the server is fail-closed: `org:user` dev tokens are rejected). */
  authToken: string;
  /** Default LLM model ID */
  defaultModel: string;
  /** True when hosted inside `vcoder-desktop` native shell */
  desktopMode?: boolean;
  /** Local loopback control API exposed by `vcoder-desktop` for Bot daemon controls */
  localDesktopApiUrl?: string;
  /** Ephemeral native-shell capability; never persisted or sent to the cloud. */
  localDesktopApiToken?: string;
}

/** A runner as `machine.status` lists it (`local_runners`). */
export interface CloudRunnerSummary {
  runner_id: string;
  mode: 'desktop' | 'desktop_local' | 'vm' | 'cloud_vm';
  hostname: string;
  os: string;
  arch: string;
  workspace_root: string;
  capabilities?: string[];
  last_seen_ms: number;
}

/** The resident session of a bot (C2 `SessionView`). */
export type CloudSessionSummary = SessionView;

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id?: string | number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string };
}

export interface SocketLike {
  readonly readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  send(data: string): void;
  close(): void;
}

/** The persistent cloud computer as `machine.status` reports it (`machine`). */
export interface CloudSandboxSummary {
  sandbox_id: string;
  org_id: string;
  owner_user_id: string;
  driver: string;
  status: 'provisioning' | 'ready' | 'stopped' | 'terminated';
  persistent?: boolean;
  repo_url?: string;
  git_branch?: string;
  workspace_dir: string;
  created_at_ms: number;
  last_active_ms: number;
  expires_at_ms: number;
}

export interface CloudAuthState {
  ssoEnabled: boolean;
  devLoginEnabled: boolean;
  /** Null while discovering the server's login options. */
  localLoginEnabled: boolean | null;
  providerName: string;
  authRequired: boolean;
  sandboxPoolReady: boolean;
  orgId: string | null;
  userId: string | null;
  displayName: string | null;
  email: string | null;
}

export function loginUnavailable(auth: CloudAuthState): boolean {
  return auth.localLoginEnabled === false && !auth.ssoEnabled && !auth.devLoginEnabled;
}

function loginPrompt(auth: CloudAuthState): string {
  const zh = I18n.isZh();
  if (loginUnavailable(auth)) return zh ? '本环境暂未开放登录。' : 'Sign-in is not available in this environment.';
  return auth.ssoEnabled || auth.devLoginEnabled
    ? (zh ? '控制面已启用鉴权，请点击下方一键登录连接。' : 'The control plane requires authentication. Use the sign-in button below to connect.')
    : (zh ? '控制面已启用鉴权，请填写有效访问令牌后连接。' : 'The control plane requires authentication. Enter a valid access token to connect.');
}

/** Session state the drawer and the stream view read (from history and events). */
export interface SessionSideData {
  notes: string;
  notesVersion: number;
  reminders: ReminderView[];
  tasks: BackgroundTaskView[];
}

export interface CloudBotSnapshot {
  connectionStatus: ConnectionStatus;
  lastError: string | null;
  config: CloudBotConfig;
  auth: CloudAuthState;
  sessions: CloudSessionSummary[];
  activeSessionId: string | null;
  /** One-line status of each session's employee (null when idle). */
  activityBySession: Readonly<Record<string, string | null>>;
  /** Desktop takeovers each session's employee waits on. */
  takeoversBySession: Readonly<Record<string, readonly TakeoverCard[]>>;
  sessionDataBySession: Readonly<Record<string, SessionSideData>>;
  /** 控制面确认平台模型或个人网关已配置。旧版服务或尚未读取时为 null。 */
  llmReady: boolean | null;
}

/** A `session.event` frame as delivered to `onSessionEvent` listeners. */
export type SessionEventListener = (event: SessionEventFrame<string, Record<string, unknown>>) => void;

export interface CloudBotBridgeOptions {
  initialConfig?: Partial<CloudBotConfig>;
  /** Opens the client socket; `protocols` carry the C2 subprotocol and the JWT. */
  createSocket?: (wsUrl: string, protocols: string[]) => SocketLike;
  emitToUi?: (wireMessage: unknown) => void;
  fetchImpl?: typeof fetch;
  autoConnect?: boolean;
  /** Native hosts persist connection credentials outside browser storage. */
  persistConfig?: boolean;

}

const STORAGE_KEY = 'vcoder.cloudBot.config.v1';
const WS_OPEN = 1;
/**
 * The platform gateway's models as of agent-core v0.3. The server's `llm.models`
 * replaces these on connect; they only cover a server that does not answer it.
 * They serve the default-model setting of the platform settings (`user.llm.save`).
 */
const FALLBACK_DEFAULT_MODEL = 'claude-haiku-5.5';
const FALLBACK_PLATFORM_MODELS: readonly PlatformModel[] = [
  { id: 'claude-haiku-5.5', tier: 'light' },
  { id: 'claude-sonnet-5.5', tier: 'standard' },
  { id: 'claude-opus-5.5', tier: 'heavy' },
];

const noResidentSessionError = () => I18n.isZh()
  ? '还没有打开同事的会话：请先在左侧选择一位同事再发送。'
  : 'No teammate conversation is open. Select a teammate on the left before sending.';
const residentSessionOnly = () => I18n.isZh()
  ? '每位同事只有一个常驻会话，不支持新建、删除或分叉对话。'
  : 'Each teammate has a single ongoing conversation. Creating, deleting or forking conversations is not supported.';

declare global {
  interface Window {
    __VCODER_BOT_CONFIG__?: Partial<CloudBotConfig>;
  }
}

export function resolveInitialCloudBotConfig(overrides?: Partial<CloudBotConfig>): CloudBotConfig {
  let persisted: Partial<CloudBotConfig> = {};
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) persisted = JSON.parse(raw) as Partial<CloudBotConfig>;
    } catch {
      // ignore storage read errors
    }
  }

  const injected =
    typeof window !== 'undefined' && window.__VCODER_BOT_CONFIG__
      ? window.__VCODER_BOT_CONFIG__
      : {};

  // Credentials never come from the query string (C2 §1.1); only the SSO
  // redirect fragment below carries a token, and it is stripped at once.
  const queryCfg: Partial<CloudBotConfig> = {};
  if (typeof window !== 'undefined' && window.location?.search) {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('server')) queryCfg.serverUrl = sp.get('server')!;
    if (sp.get('model')) queryCfg.defaultModel = sp.get('model')!;
  }

  // Consume SSO redirect fragment `#vcoder_jwt=...` and strip it from the address bar immediately
  let hashToken: string | undefined;
  if (typeof window !== 'undefined' && window.location?.hash?.startsWith('#')) {
    const hp = new URLSearchParams(window.location.hash.slice(1));
    const jwtFromHash = hp.get('vcoder_jwt');
    if (jwtFromHash) {
      hashToken = jwtFromHash;
      try {
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search,
        );
      } catch {
        // ignore history API errors in headless test environments
      }
    }
  }

  const defaultOrigin =
    typeof window !== 'undefined' &&
    window.location?.origin &&
    window.location.origin.startsWith('http') &&
    !window.location.origin.includes(':5175')
      ? window.location.origin
      : 'http://127.0.0.1:8787';

  const firstNonEmpty = (...vals: Array<string | undefined>): string | undefined =>
    vals.find((v) => typeof v === 'string' && v.trim() !== '');

  const resolved: CloudBotConfig = {
    serverUrl:
      firstNonEmpty(
        overrides?.serverUrl,
        queryCfg.serverUrl,
        injected.serverUrl,
        persisted.serverUrl,
      ) ?? defaultOrigin,
    authToken:
      firstNonEmpty(
        hashToken,
        overrides?.authToken,
        injected.authToken,
        persisted.authToken,
      ) ?? '',
    defaultModel:
      firstNonEmpty(
        overrides?.defaultModel,
        queryCfg.defaultModel,
        injected.defaultModel,
        persisted.defaultModel,
      ) ?? FALLBACK_DEFAULT_MODEL,
    desktopMode: overrides?.desktopMode ?? injected.desktopMode ?? false,
    localDesktopApiUrl: overrides?.localDesktopApiUrl ?? injected.localDesktopApiUrl,
    localDesktopApiToken: overrides?.localDesktopApiToken ?? injected.localDesktopApiToken,
  };

  if (hashToken && !resolved.desktopMode && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          serverUrl: resolved.serverUrl,
          authToken: resolved.authToken,
          defaultModel: resolved.defaultModel,
        }),
      );
    } catch {
      // ignore storage errors
    }
  }

  return resolved;
}

export function buildServerHttpOrigin(serverUrl: string): string {
  const trimmed = serverUrl.trim().replace(/\/+$/, '');
  if (trimmed.startsWith('wss://')) {
    return `https://${trimmed.slice('wss://'.length).replace(/\/ws\/client$/, '')}`;
  }
  if (trimmed.startsWith('ws://')) {
    return `http://${trimmed.slice('ws://'.length).replace(/\/ws\/client$/, '')}`;
  }
  return trimmed;
}

function emptySideData(): SessionSideData {
  return { notes: '', notesVersion: 0, reminders: [], tasks: [] };
}

export class CloudBotBridgeController {
  async listTasks(sessionId: string): Promise<void> {
    const previous = this.sessionDataBySession[sessionId]?.tasks;
    const result = await this.callCloudRpc<{ tasks: BackgroundTaskView[] }>('tasks.list', { session_id: sessionId });
    // Events or a cancellation may have overtaken the read.
    if (previous === this.sessionDataBySession[sessionId]?.tasks) {
      this.patchSideData(sessionId, { tasks: mergeTasks(sessionId, [], result.tasks) });
    }
  }

  async cancelTask(sessionId: string, handle: string): Promise<void> {
    const { task } = await this.callCloudRpc<{ cancelled: boolean; task?: BackgroundTaskView }>(
      'tasks.cancel', { session_id: sessionId, handle },
    );
    if (!task) return this.listTasks(sessionId);
    if (task.handle !== handle || task.session_id !== sessionId) throw new Error('Task identity mismatch');
    const prev = this.sessionDataBySession[sessionId]?.tasks ?? [];
    this.patchSideData(sessionId, { tasks: mergeTasks(sessionId, prev, [task]) });
    if (task.status === 'running' && !task.cancel_requested) throw new Error('Stop not confirmed');
  }

  private config: CloudBotConfig;
  private socket: SocketLike | null = null;
  private connectionStatus: ConnectionStatus = 'disconnected';
  private lastError: string | null = null;
  private sessions: CloudSessionSummary[] = [];
  private activeSessionId: string | null = null;
  private sessionSelectionGeneration = 0;
  private connectionGeneration = 0;
  private persistedUiState: unknown = undefined;
  private auth: CloudAuthState = {
    ssoEnabled: false,
    devLoginEnabled: false,
    localLoginEnabled: null,
    providerName: 'Enterprise SSO',
    authRequired: false,
    sandboxPoolReady: false,
    orgId: null,
    userId: null,
    displayName: null,
    email: null,
  };
  private cachedSnapshot: CloudBotSnapshot | null = null;

  private rpcSeq = 0;
  private pendingRpc = new Map<
    string,
    {
      method: string;
      resolve: (val: unknown) => void;
      reject: (err: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private subscribedSeqBySession = new Map<string, number>();
  private subscribedSessions = new Set<string>();
  private gappedSessions = new Set<string>();
  private pendingHistoryBuffers = new Map<string, { generation: number; events: SessionEventFrame[] }>();

  /** Chat state per session. */
  private inboxBySession = new Map<string, SessionInbox>();
  private knownMessageIdsBySession = new Map<string, Set<string>>();
  private draftsBySession = new Map<string, OpenDrafts>();
  private actionsBySession = new Map<string, Map<string, PendingCard>>();
  private responding = new Set<string>();
  private activityBySession: Record<string, string | null> = {};
  private takeoversBySession: Record<string, readonly TakeoverCard[]> = {};
  private sessionDataBySession: Record<string, SessionSideData> = {};
  private botBySession = new Map<string, { botId: string; name: string; runnerId?: string }>();
  private queueRevision = 0;

  private userDefaultModel = '';
  private userByokEnabled = false;
  private personalContext?: number;
  private llmReady: boolean | null = null;
  private discoveredModels: string[] = [];
  private platformModels: readonly PlatformModel[] = FALLBACK_PLATFORM_MODELS;
  private platformDefaultModel = FALLBACK_DEFAULT_MODEL;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private disposed = false;
  private listeners = new Set<() => void>();
  private sessionEventListeners = new Set<SessionEventListener>();

  private readonly createSocket: (wsUrl: string, protocols: string[]) => SocketLike;
  private readonly emitToUi: (wireMessage: unknown) => void;
  private readonly fetchImpl: typeof fetch | undefined;
  private readonly persistConfig: boolean;

  constructor(options: CloudBotBridgeOptions = {}) {
    this.config = resolveInitialCloudBotConfig(options.initialConfig);
    this.persistConfig = options.persistConfig !== false;
    this.createSocket =
      options.createSocket ??
      ((wsUrl: string, protocols: string[]) => new WebSocket(wsUrl, protocols) as unknown as SocketLike);
    this.emitToUi =
      options.emitToUi ??
      ((wireMessage: unknown) => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new MessageEvent('message', { data: wireMessage }));
        }
      });
    this.fetchImpl =
      options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);

    if (options.autoConnect !== false && this.config.serverUrl.trim()) {
      void this.fetchServerAuthConfig();
      this.connect();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Every `session.event` of a subscribed session (drawers refresh their data from it). */
  onSessionEvent(listener: SessionEventListener): () => void {
    this.sessionEventListeners.add(listener);
    return () => {
      this.sessionEventListeners.delete(listener);
    };
  }

  getSnapshot(): CloudBotSnapshot {
    if (!this.cachedSnapshot) {
      this.cachedSnapshot = {
        connectionStatus: this.connectionStatus,
        lastError: this.lastError,
        config: this.config,
        auth: this.auth,
        sessions: this.sessions,
        activeSessionId: this.activeSessionId,
        activityBySession: this.activityBySession,
        takeoversBySession: this.takeoversBySession,
        sessionDataBySession: this.sessionDataBySession,
        llmReady: this.llmReady,
      };
    }
    return this.cachedSnapshot;
  }

  private notifyListeners(): void {
    this.cachedSnapshot = null;
    for (const fn of this.listeners) {
      fn();
    }
  }

  createHostBridgeApi(): HostBridgeApi {
    return {
      postMessage: (msg: unknown) => {
        void this.handleOutboundFromWebview(msg);
      },
      getState: () => this.persistedUiState,
      setState: (state: unknown) => {
        this.persistedUiState = state;
      },
      getCapabilities: () => ({}),
    };
  }

  updateConfig(patch: Partial<CloudBotConfig>): void {
    const reconnectNeeded =
      (patch.serverUrl !== undefined && patch.serverUrl !== this.config.serverUrl) ||
      (patch.authToken !== undefined && patch.authToken !== this.config.authToken);

    this.config = { ...this.config, ...patch };
    if (this.persistConfig && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            serverUrl: this.config.serverUrl,
            authToken: this.config.authToken,
            defaultModel: this.config.defaultModel,
          }),
        );
      } catch {
        // ignore quota errors
      }
    }
    this.notifyListeners();
    if (reconnectNeeded) {
      this.subscribedSessions.clear();
      this.connect();
    }
  }

  /** Switch server/account only after the host has accepted the configuration. */
  replaceConnectionConfig(config: Pick<CloudBotConfig, 'serverUrl' | 'authToken'>): void {
    this.connectionGeneration += 1;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    const previous = this.socket;
    this.socket = null;
    if (previous) {
      previous.onopen = null;
      previous.onclose = null;
      previous.onerror = null;
      previous.onmessage = null;
      try { previous.close(); } catch { /* already closed */ }
    }
    this.rejectAllPendingRpc(new Error('Cloud connection changed'));
    this.clearConnectionState();
    this.auth = {
      ssoEnabled: false, devLoginEnabled: false, localLoginEnabled: null, providerName: 'Enterprise SSO',
      authRequired: false, sandboxPoolReady: false,
      orgId: null, userId: null, displayName: null, email: null,
    };
    this.connectionStatus = 'disconnected';
    this.lastError = null;
    this.reconnectAttempts = 0;
    this.updateConfig(config);
    void this.fetchServerAuthConfig();
  }

  /** Remove the legacy browser credential only after native persistence succeeds. */
  clearPersistedAuthToken(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const persisted = JSON.parse(raw) as Record<string, unknown>;
      delete persisted.authToken;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch { /* unavailable browser storage */ }
  }

  /** Bot names and ids of the resident sessions (sessions carry no title in C2). */
  setBotDirectory(bots: ReadonlyArray<{ bot_id: string; session_id: string; name: string; runner_id?: string }>): void {
    let changed = bots.length !== this.botBySession.size;
    for (const b of bots) {
      if (!b.session_id) continue;
      const prev = this.botBySession.get(b.session_id);
      if (!prev || prev.name !== b.name || prev.botId !== b.bot_id || prev.runnerId !== b.runner_id) changed = true;
    }
    if (!changed) return;
    this.botBySession = new Map(
      bots.filter((b) => b.session_id).map((b) => [b.session_id, { botId: b.bot_id, name: b.name, runnerId: b.runner_id }]),
    );
    this.emitSessionLists();
  }

  async fetchServerAuthConfig(): Promise<void> {
    if (!this.fetchImpl || !this.config.serverUrl.trim()) return;
    const generation = this.connectionGeneration;
    const base = buildServerHttpOrigin(this.config.serverUrl);
    try {
      const res = await this.fetchImpl(`${base}/auth/config`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        sso_enabled?: boolean;
        dev_login_enabled?: boolean;
        local_login_enabled?: boolean;
        provider_name?: string;
        auth_required?: boolean;
        sandbox_pool_ready?: boolean;
      };
      if (generation !== this.connectionGeneration || this.disposed) return;
      this.auth = {
        ...this.auth,
        ssoEnabled: Boolean(data.sso_enabled),
        devLoginEnabled: Boolean(data.dev_login_enabled),
        // Older servers omit this field and support local sign-in.
        localLoginEnabled: data.local_login_enabled !== false,
        providerName: data.provider_name || 'Enterprise SSO',
        authRequired: Boolean(data.auth_required),
        sandboxPoolReady: Boolean(data.sandbox_pool_ready),
      };
      if (this.auth.authRequired && !this.config.authToken.trim()) {
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        if (this.socket) {
          const prev = this.socket;
          this.socket = null;
          prev.onclose = null;
          prev.onerror = null;
          prev.onmessage = null;
          try {
            prev.close();
          } catch {
            // ignore
          }
        }
        this.connectionStatus = 'disconnected';
        this.lastError = loginPrompt(this.auth);
      }
      this.notifyListeners();
    } catch {
      // ignore offline discovery errors
    }
  }

  loginWithSso(): void {
    const base = buildServerHttpOrigin(this.config.serverUrl);
    const origin =
      typeof window !== 'undefined' && window.location
        ? `${window.location.origin}${window.location.pathname}`
        : '/';
    const target = `${base}/auth/login?origin=${encodeURIComponent(origin)}`;
    if (typeof window !== 'undefined') {
      window.location.assign(target);
    }
  }

  logout(): void {
    this.clearConnectionState();
    this.updateConfig({ authToken: '' });
  }

  private clearConnectionState(): void {
    this.resetActiveSession();
    this.auth = {
      ...this.auth,
      orgId: null,
      userId: null,
      displayName: null,
      email: null,
    };
    this.sessions = [];
    this.subscribedSeqBySession.clear();
    this.subscribedSessions.clear();
    this.gappedSessions.clear();
    this.pendingHistoryBuffers.clear();
    this.inboxBySession.clear();
    this.knownMessageIdsBySession.clear();
    this.actionsBySession.clear();
    this.activityBySession = {};
    this.takeoversBySession = {};
    this.sessionDataBySession = {};
    this.botBySession.clear();
    this.userDefaultModel = '';
    this.userByokEnabled = false;
    this.personalContext = undefined;
    this.llmReady = null;
    this.discoveredModels = [];
    this.sendHostMessage({ type: 'sessions', data: [] });
    this.sendHostMessage({ type: 'historySessions', data: [] });
  }

  async refreshIdentity(): Promise<void> {
    if (!this.socket || this.socket.readyState !== WS_OPEN) return;
    const generation = this.connectionGeneration;
    try {
      const who = await this.callCloudRpc<{
        org_id?: string;
        user_id?: string;
        name?: string;
        email?: string;
        sandbox_pool_ready?: boolean;
      }>('auth.whoami', {});
      if (generation !== this.connectionGeneration || this.disposed) return;
      this.auth = {
        ...this.auth,
        orgId: who.org_id ?? null,
        userId: who.user_id ?? null,
        displayName: who.name ?? null,
        email: who.email ?? null,
        sandboxPoolReady: Boolean(who.sandbox_pool_ready ?? this.auth.sandboxPoolReady),
      };
      this.notifyListeners();
    } catch {
      // transient; the next connect retries
    }
  }

  connect(): void {
    if (this.disposed) return;
    if (!this.config.serverUrl.trim()) {
      this.connectionStatus = 'disconnected';
      this.notifyListeners();
      return;
    }
    if (this.auth.authRequired && !this.config.authToken.trim()) {
      this.connectionStatus = 'disconnected';
      this.lastError = loginPrompt(this.auth);
      this.notifyListeners();
      return;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      const prev = this.socket;
      this.socket = null;
      prev.onclose = null;
      prev.onerror = null;
      prev.onmessage = null;
      try {
        prev.close();
      } catch {
        // ignore
      }
    }

    this.connectionStatus = this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting';
    this.notifyListeners();

    // The JWT travels in Sec-WebSocket-Protocol, never in the URL (C2 §1.1).
    const wsUrl = buildClientWsUrl(this.config.serverUrl);
    let ws: SocketLike;
    try {
      ws = this.createSocket(wsUrl, clientWsProtocols(this.config.authToken));
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.scheduleReconnect();
      return;
    }

    this.socket = ws;
    let opened = false;
    ws.onopen = () => {
      if (this.socket !== ws) return;
      opened = true;
      this.connectionStatus = 'connected';
      this.lastError = null;
      this.reconnectAttempts = 0;
      this.subscribedSessions.clear();
      this.notifyListeners();

      void this.syncUserLLMConfig();
      void this.refreshIdentity();
      void this.refreshSessions();
      if (this.activeSessionId) {
        // Reopen through history: events missed while disconnected may include
        // transient message deltas that no replay brings back.
        void this.openSession(this.activeSessionId).catch(() => undefined);
      }
    };

    ws.onmessage = (ev) => {
      if (this.socket !== ws || typeof ev.data !== 'string') return;
      this.handleInboundWsFrame(ev.data);
    };

    ws.onerror = () => {
      if (this.socket !== ws) return;
      this.lastError = (I18n.isZh() ? `无法连接到云端控制面 (${this.config.serverUrl})` : `Can't connect to the cloud control plane (${this.config.serverUrl})`);
      this.notifyListeners();
    };

    ws.onclose = () => {
      if (this.socket !== ws) return;
      this.socket = null;
      for (const sid of this.subscribedSeqBySession.keys()) {
        this.gappedSessions.add(sid);
      }
      this.rejectAllPendingRpc(new Error('WebSocket connection closed'));
      if (opened || !this.config.authToken.trim()) {
        this.scheduleReconnect();
        return;
      }
      // 浏览器 WebSocket 拿不到握手的 401：用 HTTP RPC 探测令牌是否被拒，被拒就别再无限重试。
      const generation = this.connectionGeneration;
      void this.probeTokenRejected().then((rejected) => {
        if (generation !== this.connectionGeneration || this.disposed || this.socket) return;
        if (!rejected) {
          this.scheduleReconnect();
          return;
        }
        this.connectionStatus = 'disconnected';
        this.lastError = I18n.isZh() ? '登录已失效，请重新登录。' : 'Your session has expired. Please sign in again.';
        this.notifyListeners();
      });
    };
  }

  /** `POST /rpc auth.whoami` with the token as a Bearer header: true when the server rejects it. */
  private async probeTokenRejected(): Promise<boolean> {
    if (!this.fetchImpl) return false;
    try {
      const res = await this.fetchImpl(`${buildServerHttpOrigin(this.config.serverUrl)}/rpc`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.authToken.trim()}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 'auth_probe', method: 'auth.whoami', params: {} }),
      });
      if (res.status === 401) return true;
      const body = (await res.json().catch(() => null)) as JsonRpcResponse | null;
      return body?.error?.code === C2ErrorCode.Unauthorized;
    } catch {
      return false;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.rejectAllPendingRpc(new Error('Bridge disposed'));
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.close();
      this.socket = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed) return;
    this.connectionStatus = 'reconnecting';
    this.notifyListeners();
    const delay = Math.min(5_000, 400 * Math.pow(2, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private rejectAllPendingRpc(err: Error): void {
    for (const [, entry] of this.pendingRpc) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this.pendingRpc.clear();
  }

  /**
   * Calls a C2 method. A JSON-RPC error rejects with `RpcError`, keeping its
   * code (e.g. -32009 conflict, -32029 quota) for callers to branch on.
   */
  async callCloudRpc<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = cloudRpcTimeoutMs(method, params),
  ): Promise<T> {
    if (!this.socket || this.socket.readyState !== WS_OPEN) {
      throw new Error(I18n.isZh() ? '尚未连接到云端控制面' : 'Not connected to the cloud control plane.');
    }
    const generation = this.connectionGeneration;
    this.rpcSeq += 1;
    const id = `c_${this.rpcSeq}`;
    const payload = JSON.stringify({
      jsonrpc: '2.0',
      id,
      method,
      params,
    });

    const result = await new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRpc.delete(id);
        reject(new Error(`RPC ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pendingRpc.set(id, {
        method,
        resolve: (v) => resolve(v as T),
        reject,
        timer,
      });
      this.socket!.send(payload);
    });
    if (generation !== this.connectionGeneration) throw new Error('Cloud connection changed');
    return result;
  }

  private handleInboundWsFrame(raw: string): void {
    let frame: JsonRpcResponse;
    try {
      frame = JSON.parse(raw) as JsonRpcResponse;
    } catch {
      return;
    }

    if (frame.id !== undefined && frame.method === undefined) {
      const key = String(frame.id);
      const pending = this.pendingRpc.get(key);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pendingRpc.delete(key);
      if (frame.error) {
        pending.reject(new RpcError(pending.method, frame.error.code, frame.error.message));
      } else {
        pending.resolve(frame.result);
      }
      return;
    }

    if (frame.method === 'session.event' && frame.params) {
      const evt = frame.params as SessionEventFrame;
      const pendingBuf = this.pendingHistoryBuffers.get(evt.session_id);
      if (pendingBuf) {
        pendingBuf.events.push(evt);
        return;
      }
      const prevSeq = this.subscribedSeqBySession.get(evt.session_id) ?? 0;
      // Transient kinds (message_delta, activity) may come without a seq of their own.
      if (typeof evt.seq === 'number' && evt.seq > 0) {
        // Replay may include the last acknowledged event; never apply it twice.
        if (evt.seq <= prevSeq) return;
        this.subscribedSeqBySession.set(evt.session_id, evt.seq);
      }
      this.translateSessionEvent(evt);
    }
  }

  private sendHostMessage(msg: HostToWebviewMessage): void {
    const wire = stampHostMessage(encodeHostMessageForWire(msg, 2));
    this.emitToUi(wire);
  }

  private sendRuntimeEvent(event: RuntimeEvent): void {
    this.sendHostMessage({ type: 'runtimeEvent', data: event });
  }

  async refreshSessions(): Promise<CloudSessionSummary[]> {
    if (!this.socket || this.socket.readyState !== WS_OPEN) return this.sessions;
    const generation = this.connectionGeneration;
    try {
      const res = await this.callCloudRpc<{ sessions?: SessionView[] }>('session.list', { limit: 100 });
      if (generation !== this.connectionGeneration || this.disposed) return this.sessions;
      this.sessions = Array.isArray(res?.sessions) ? res.sessions : [];
      this.notifyListeners();
      this.emitSessionLists();
    } catch {
      // ignore
    }
    return this.sessions;
  }

  /** Session lists for the UI, titled by their bot. */
  private emitSessionLists(): void {
    const titled = this.sessions.map((s) => ({
      id: s.session_id,
      title: this.botBySession.get(s.session_id)?.name || (I18n.isZh() ? '数字员工' : 'Teammate'),
      createdAt: new Date(s.created_at_ms).toISOString(),
      updatedAt: new Date(s.updated_at_ms || s.created_at_ms).toISOString(),
    }));
    const uiSessions: Session[] = titled;
    const histSessions: HistorySession[] = titled.map((s, i) => ({
      ...s,
      projectKey: this.sessions[i].runner_id || 'cloud',
    }));
    this.sendHostMessage({ type: 'sessions', data: uiSessions });
    if (!this.activeSessionId && uiSessions.length > 0) {
      this.sendHostMessage({ type: 'currentSession', data: { sessionId: null } });
    }
    this.sendHostMessage({ type: 'historySessions', data: histSessions });
  }

  private async ensureSubscribed(sessionId: string): Promise<void> {
    if (!sessionId || this.subscribedSessions.has(sessionId)) return;
    if (!this.socket || this.socket.readyState !== WS_OPEN) return;
    const generation = this.connectionGeneration;
    const afterSeq = this.subscribedSeqBySession.get(sessionId) ?? Number.MAX_SAFE_INTEGER;
    const subRes = await this.callCloudRpc<{ last_seq?: number }>('session.subscribe', {
      session_id: sessionId,
      after_seq: afterSeq,
    });
    if (generation !== this.connectionGeneration || this.disposed) return;
    this.subscribedSessions.add(sessionId);
    if (typeof subRes?.last_seq === 'number') {
      this.subscribedSeqBySession.set(
        sessionId,
        Math.max(this.subscribedSeqBySession.get(sessionId) ?? 0, subRes.last_seq),
      );
    }
  }

  resetActiveSession(): void {
    this.sessionSelectionGeneration += 1;
    this.activeSessionId = null;
    this.notifyListeners();
    this.sendHostMessage({ type: 'currentSession', data: { sessionId: null } });
  }

  // ── Per-session chat state ─────────────────────────────────────────────────

  private inbox(sessionId: string): SessionInbox {
    let inbox = this.inboxBySession.get(sessionId);
    if (!inbox) {
      inbox = new SessionInbox();
      this.inboxBySession.set(sessionId, inbox);
    }
    return inbox;
  }

  private drafts(sessionId: string): OpenDrafts {
    let drafts = this.draftsBySession.get(sessionId);
    if (!drafts) {
      drafts = new OpenDrafts();
      this.draftsBySession.set(sessionId, drafts);
    }
    return drafts;
  }

  /** Drops the drafts a finished turn never closed with their message. */
  private discardOpenDrafts(sessionId: string, ts: number): void {
    for (const messageId of this.drafts(sessionId).turnEnded()) {
      this.sendRuntimeEvent({ type: 'chat_message_discard', sessionId, timestamp: ts, messageId });
    }
  }

  private knownIds(sessionId: string): Set<string> {
    let ids = this.knownMessageIdsBySession.get(sessionId);
    if (!ids) {
      ids = new Set();
      this.knownMessageIdsBySession.set(sessionId, ids);
    }
    return ids;
  }

  private actions(sessionId: string): Map<string, PendingCard> {
    let refs = this.actionsBySession.get(sessionId);
    if (!refs) {
      refs = new Map();
      this.actionsBySession.set(sessionId, refs);
    }
    return refs;
  }

  private findAction(sessionId: string, toolCallId: string, actionId?: string): PendingCard | undefined {
    const card = this.actionsBySession.get(sessionId)?.get(toolCallId);
    // A delayed response must never target a replacement with the same tool id.
    return !actionId || card?.action_id === actionId ? card : undefined;
  }

  /** Synchronous lookup of a live pending action (with full C2 preview) for a session. */
  getPendingAction(
    sessionId: string | null | undefined,
    toolCallId?: string,
    actionId?: string,
  ): PendingCard | undefined {
    if (!sessionId) return undefined;
    const refs = this.actionsBySession.get(sessionId);
    if (!refs) return undefined;
    if (toolCallId) {
      const byCall = refs.get(toolCallId);
      if (byCall && (!actionId || byCall.action_id === actionId)) return byCall;
    }
    if (actionId) {
      for (const card of refs.values()) {
        if (card.action_id === actionId) return card;
      }
    }
    return undefined;
  }

  private setActivity(sessionId: string, text: string | null): void {
    if ((this.activityBySession[sessionId] ?? null) === text) return;
    this.activityBySession = { ...this.activityBySession, [sessionId]: text };
    this.notifyListeners();
  }

  private setTakeovers(sessionId: string, cards: readonly TakeoverCard[]): void {
    this.takeoversBySession = { ...this.takeoversBySession, [sessionId]: cards };
    this.notifyListeners();
  }

  private patchSideData(sessionId: string, patch: Partial<SessionSideData>): void {
    const prev = this.sessionDataBySession[sessionId] ?? emptySideData();
    this.sessionDataBySession = { ...this.sessionDataBySession, [sessionId]: { ...prev, ...patch } };
    this.notifyListeners();
  }

  /** Shows the card of a pending approval or question. */
  private showAction(sessionId: string, action: PendingCard, ts: number, error?: string): void {
    if (action.kind === 'takeover') return;
    this.actions(sessionId).set(action.tool_call_id, { ...action, session_id: sessionId });
    const card = confirmationFor(action);
    this.sendRuntimeEvent({
      type: 'confirmation_request',
      sessionId,
      timestamp: ts,
      request: {
        id: action.action_id,
        confirmationId: action.action_id,
        response: { submitting: this.responding.has(action.action_id), error },
        canRemember: canRememberAction(action),
        toolName: action.tool_name,
        confirmationType: card.confirmationType,
        toolCallId: action.tool_call_id,
        summary: card.summary,
        details: card.details,
      },
    });
  }

  /** Withdraws the card of a resolved approval or question. */
  private hideAction(sessionId: string, toolCallId: string, actionId?: string): void {
    if (!this.findAction(sessionId, toolCallId, actionId)) return;
    this.actionsBySession.get(sessionId)?.delete(toolCallId);
    this.sendRuntimeEvent({
      type: 'permission_resolved',
      sessionId,
      timestamp: Date.now(),
      request: { id: toolCallId },
    });
  }

  private emitQueueSnapshot(sessionId: string): void {
    this.queueRevision += 1;
    this.sendRuntimeEvent({
      type: 'queue_changed',
      sessionId,
      timestamp: Date.now(),
      revision: this.queueRevision,
      items: this.inbox(sessionId).rows().map((row) => ({
        id: row.id,
        text: row.text,
        mode: 'prompt',
        priority: 'next',
        editable: true,
      })),
    });
  }

  private emitSessionEvent(evt: SessionEventFrame): void {
    for (const fn of this.sessionEventListeners) {
      try {
        fn(evt as SessionEventFrame<string, Record<string, unknown>>);
      } catch {
        // a listener's failure must not break the event stream
      }
    }
  }

  /** Applies a `session.history` snapshot to the chat of `sessionId`. */
  private applyHistory(sessionId: string, hist: SessionHistoryResult): void {
    const ts = Date.now();
    const messages = Array.isArray(hist.messages) ? hist.messages : [];
    this.knownMessageIdsBySession.set(sessionId, new Set(messages.map((m) => m.id)));
    const inbox = this.inbox(sessionId);
    inbox.restore(Array.isArray(hist.queue) ? hist.queue : []);

    this.sendHostMessage({ type: 'currentSession', data: { sessionId } });
    this.sendHostMessage({
      type: 'historyMessages',
      sessionId,
      data: historyToChatMessages(messages),
      replaceLive: true,
    });
    this.emitModelState(sessionId);
    this.emitQueueSnapshot(sessionId);

    this.patchSideData(sessionId, {
      notes: hist.notes ?? '',
      notesVersion: hist.notes_version ?? 0,
      reminders: Array.isArray(hist.reminders) ? hist.reminders : [],
      tasks: Array.isArray(hist.tasks) ? hist.tasks : [],
    });

    const running = hist.session?.turn_status === 'running' || Boolean(hist.inflight);
    if (running) {
      this.sendRuntimeEvent({ type: 'state_change', sessionId, timestamp: ts, state: 'thinking' });
    }
    this.setActivity(
      sessionId,
      activityText(hist.inflight?.activity) ?? (running ? activityText({ phase: 'working' }) : null),
    );
    const draft = hist.inflight?.streaming_message;
    this.drafts(sessionId).reset(draft?.message_id && draft.text ? [draft.message_id] : []);
    if (draft?.message_id && draft.text) {
      // The whole draft so far: it replaces what this client already showed.
      this.sendRuntimeEvent({
        type: 'chat_message_delta',
        sessionId,
        timestamp: ts,
        messageId: draft.message_id,
        text: draft.text,
        replace: true,
      });
    }

    const pending = Array.isArray(hist.pending_actions) ? hist.pending_actions : [];
    // Preserve drafts on reconnect when the same card is still pending.
    const pendingIds = new Set(pending.map((item) => item.action_id));
    for (const card of this.actionsBySession.get(sessionId)?.values() ?? []) {
      if (!pendingIds.has(card.action_id)) this.hideAction(sessionId, card.tool_call_id, card.action_id);
    }
    const botId = hist.session?.bot_id ?? this.botBySession.get(sessionId)?.botId ?? '';
    this.setTakeovers(
      sessionId,
      pending.filter((a) => a.kind === 'takeover').map((a) => takeoverFromPending(a, botId)),
    );
    for (const action of pending) this.showAction(sessionId, action, action.created_at_ms || ts);

    if (typeof hist.last_seq === 'number') {
      this.subscribedSeqBySession.set(sessionId, hist.last_seq);
    }
  }

  /** Opens a bot's resident session: history snapshot, then live events. */
  async openSession(sessionId: string): Promise<void> {
    const connectionGeneration = this.connectionGeneration;
    const selectionGeneration = ++this.sessionSelectionGeneration;
    this.activeSessionId = sessionId;
    this.notifyListeners();

    const baseSeq = this.subscribedSeqBySession.get(sessionId) ?? 0;
    const hasCleanLivePrefix =
      baseSeq > 0 && this.subscribedSessions.has(sessionId) && !this.gappedSessions.has(sessionId);
    const bufferEntry = { generation: selectionGeneration, events: [] as SessionEventFrame[] };
    this.pendingHistoryBuffers.set(sessionId, bufferEntry);

    const drainBufferedEvents = () => {
      if (connectionGeneration !== this.connectionGeneration) return;
      if (this.pendingHistoryBuffers.get(sessionId) === bufferEntry) {
        this.pendingHistoryBuffers.delete(sessionId);
      }
      const sorted = [...bufferEntry.events].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
      for (const evt of sorted) {
        if (typeof evt.seq === 'number' && evt.seq > 0) {
          const prevSeq = this.subscribedSeqBySession.get(sessionId) ?? 0;
          if (evt.seq <= prevSeq) continue;
          this.subscribedSeqBySession.set(sessionId, evt.seq);
        }
        this.translateSessionEvent(evt);
      }
    };

    try {
      const hist = await this.callCloudRpc<SessionHistoryResult>('session.history', {
        session_id: sessionId,
      });
      if (selectionGeneration !== this.sessionSelectionGeneration) {
        drainBufferedEvents();
        return;
      }

      if (hasCleanLivePrefix && typeof hist.last_seq === 'number' && baseSeq >= hist.last_seq) {
        // The live stream already applied everything up to the snapshot: re-applying
        // it would drop the streaming draft the deltas built.
        this.sendHostMessage({ type: 'currentSession', data: { sessionId } });
        this.emitModelState(sessionId);
        this.emitQueueSnapshot(sessionId);
      } else {
        this.gappedSessions.delete(sessionId);
        this.applyHistory(sessionId, hist);
      }
      drainBufferedEvents();

      if (!this.subscribedSessions.has(sessionId)) {
        const afterSeq = this.subscribedSeqBySession.get(sessionId) ?? Number.MAX_SAFE_INTEGER;
        const subRes = await this.callCloudRpc<{ last_seq?: number }>('session.subscribe', {
          session_id: sessionId,
          after_seq: afterSeq,
        });
        if (selectionGeneration !== this.sessionSelectionGeneration) return;
        this.subscribedSessions.add(sessionId);
        if (typeof subRes?.last_seq === 'number') {
          this.subscribedSeqBySession.set(
            sessionId,
            Math.max(this.subscribedSeqBySession.get(sessionId) ?? 0, subRes.last_seq),
          );
        }
      }
    } catch (error) {
      drainBufferedEvents();
      // A rejected history load from the previous workspace must not clear the
      // active view's running state through the global host error handler.
      if (selectionGeneration === this.sessionSelectionGeneration) throw error;
    }
  }

  /** Model IDs the platform gateway serves, lightest first. */
  getPlatformModels(): string[] {
    return this.platformModels.map((m) => m.id);
  }

  /** Models the user's own gateway serves, else the platform's. */
  getSelectableModels(): string[] {
    return this.userByokEnabled ? [...this.discoveredModels] : this.getPlatformModels();
  }

  /** The model the platform runs on when the user names none. */
  getPlatformDefaultModel(): string {
    return this.platformDefaultModel;
  }

  getEffectiveDefaultModel(): string {
    if (this.userByokEnabled) return this.userDefaultModel.trim();
    return (
      this.userDefaultModel.trim() ||
      this.config.defaultModel.trim() ||
      this.platformDefaultModel
    );
  }

  async syncUserLLMConfig(hint?: {
    defaultModel?: string;
    contextWindow?: number;
    models?: string[];
    enabled?: boolean;
    llmReady?: boolean | null;
  }): Promise<void> {
    if (hint) {
      if (hint.defaultModel !== undefined) {
        const dm = hint.defaultModel.trim();
        this.userDefaultModel = dm;
        this.personalContext = hint.contextWindow;
        this.updateConfig({ defaultModel: dm || this.platformDefaultModel });
      }
      if (hint.enabled !== undefined) {
        this.userByokEnabled = Boolean(hint.enabled);
      }
      if (hint.llmReady !== undefined) {
        this.llmReady = hint.llmReady;
      }
      if (Array.isArray(hint.models)) {
        this.discoveredModels = Array.from(
          new Set(hint.models.map((m) => m.trim()).filter(Boolean)),
        );
      }
      this.emitModelState(this.activeSessionId);
      this.notifyListeners();
      if (hint.defaultModel !== undefined || Array.isArray(hint.models)) {
        return;
      }
    }

    if (!this.socket || this.socket.readyState !== WS_OPEN) return;
    const generation = this.connectionGeneration;
    await this.syncPlatformModels(generation);
    try {
      const cfg = await this.callCloudRpc<{
        provider_kind?: string;
        base_url?: string;
        has_api_key?: boolean;
        llm_ready?: boolean;
        key_mask?: string;
        default_model?: string;
        context_window?: number;
        enabled?: boolean;
      }>('user.llm.get', {});
      if (generation !== this.connectionGeneration || this.disposed) return;
      const dm = typeof cfg?.default_model === 'string' ? cfg.default_model.trim() : '';
      this.userDefaultModel = dm;
      this.userByokEnabled = Boolean(cfg?.enabled);
      this.personalContext = cfg?.context_window;
      this.discoveredModels = [];
      this.llmReady = cfg?.llm_ready ?? null;
      this.updateConfig({ defaultModel: dm || this.platformDefaultModel });
      this.emitModelState(this.activeSessionId);
      this.notifyListeners();

      if (cfg?.has_api_key || cfg?.key_mask) {
        const probed = await this.callCloudRpc<{ models?: string[] }>('user.llm.probe_models', {
          provider_kind: cfg.provider_kind || 'anthropic',
          base_url: cfg.base_url || '',
        });
        if (generation !== this.connectionGeneration || this.disposed) return;
        const list = Array.isArray(probed?.models)
          ? Array.from(new Set(probed.models.map((m) => m.trim()).filter(Boolean)))
          : [];
        if (list.length > 0) {
          this.discoveredModels = list;
          this.emitModelState(this.activeSessionId);
        }
      }
    } catch {
      // ignore transient errors or servers without user.llm endpoints
    }
  }

  /**
   * Loads the platform gateway's catalogue for the default-model setting; keeps
   * the fallback when the server does not answer `llm.models`.
   */
  private async syncPlatformModels(generation: number): Promise<void> {
    try {
      const res = await this.callCloudRpc<{ default_model?: string; models?: PlatformModel[] }>(
        'llm.models',
        {},
      );
      if (generation !== this.connectionGeneration || this.disposed) return;
      const models = Array.isArray(res?.models)
        ? res.models.filter((m) => typeof m?.id === 'string' && m.id.trim() !== '')
        : [];
      if (models.length > 0) {
        this.platformModels = models;
      }
      const dm = typeof res?.default_model === 'string' ? res.default_model.trim() : '';
      if (dm) {
        this.platformDefaultModel = dm;
      }
    } catch {
      // servers without llm.models keep the fallback catalogue
    }
  }

  /** The chat runs on the model the control plane routes to; the UI shows the default. */
  private emitModelState(sessionId: string | null = this.activeSessionId): void {
    this.sendHostMessage({
      type: 'settingsChanged',
      ...(sessionId ? { sessionId } : {}),
      data: { model: this.getEffectiveDefaultModel() },
    });
    this.sendHostMessage({
      type: 'providerCatalog',
      data: this.buildProviderCatalog(),
    });
  }

  private buildProviderCatalog(): ProviderCatalogData {
    return buildModelCatalog({
      platformModels: this.platformModels,
      platformDefault: this.platformDefaultModel,
      personalModels: this.discoveredModels,
      personalEnabled: this.userByokEnabled,
      personalContext: this.personalContext,
      activeModel: this.getEffectiveDefaultModel(),
    });
  }

  private async handleRpcRequestFromWebview(req: RpcRequestEnvelope): Promise<void> {
    const replyOk = (result: unknown) => {
      this.sendHostMessage({ type: 'rpc:res', id: req.id, ok: true, result });
    };
    const replyErr = (code: RpcErrorCode, message: string) => {
      this.sendHostMessage({ type: 'rpc:res', id: req.id, ok: false, error: { code, message } });
    };

    try {
      switch (req.method) {
        case 'getProviderCatalog':
          replyOk(this.buildProviderCatalog());
          return;
        case 'getEcosystemData': {
          const eco: EcosystemData = {
            mcp: [],
            skills: [],
            hooks: [],
            plugins: [],
          };
          replyOk(eco);
          return;
        }
        case 'getWorkspaceEntries':
          // The employee file pane loads cloud files on demand. There is no IDE workspace.
          replyOk([]);
          return;
        case 'pickAttachments':
          replyOk({ attachments: [], rejected: [] });
          return;
        case 'connectApp': {
          // The credential goes straight to apps.catalog.connect, never into tool
          // arguments; connecting resolves the waiting app_connect action.
          const p = (req.params ?? {}) as { slug?: string; token?: string; endpointUrl?: string };
          if (!p.slug) {
            replyErr('invalid_params', 'slug is required');
            return;
          }
          await this.callCloudRpc('apps.catalog.connect', {
            slug: p.slug,
            token: p.token?.trim() ?? '',
            ...(p.endpointUrl?.trim() ? { endpoint_url: p.endpointUrl.trim() } : {}),
          });
          replyOk({ connected: true });
          return;
        }
        case 'startAppOAuth': {
          const p = (req.params ?? {}) as { slug?: string };
          if (!p.slug) {
            replyErr('invalid_params', 'slug is required');
            return;
          }
          const res = await this.callCloudRpc<{ authorize_url?: string }>('apps.oauth.start', {
            slug: p.slug,
            return_origin: typeof window !== 'undefined' ? window.location.origin : '',
          });
          const url = res?.authorize_url ?? '';
          if (url && typeof window !== 'undefined') {
            window.open(url, '_blank', 'noopener,noreferrer');
          }
          replyOk({ opened: Boolean(url) });
          return;
        }
        case 'getAuditStats':
          replyOk({
            totalEvents: this.subscribedSeqBySession.get(this.activeSessionId ?? '') ?? 0,
            sessionCount: this.sessions.length,
            errorCount: 0,
            fileSize: 0,
          });
          return;
        case 'rewindPreview':
          // C2 removed session.rewind: a resident session's history is never rewritten.
          replyOk({ canRestore: false, filesChanged: [], insertions: 0, deletions: 0 });
          return;
        case 'editHistoryMessage':
          replyErr('rejected', I18n.isZh() ? '数字员工的对话不支持回退或改写历史消息。' : "A teammate's conversation can't be rewound or edited.");
          return;
        default:
          replyErr('unknown_method', `Unsupported RPC method: ${req.method}`);
      }
    } catch (err) {
      replyErr('internal', err instanceof Error ? err.message : String(err));
    }
  }

  private resolveSessionId(msg: Record<string, unknown>): string {
    return (typeof msg.sessionId === 'string' && msg.sessionId) || this.activeSessionId || '';
  }

  /** Writes a user message into the employee's inbox (`turn.submit`). */
  private async submitTurn(
    sessionId: string, localId: string, prompt: string, queued: boolean, attachments?: AttachmentView[],
  ): Promise<void> {
    const inbox = this.inbox(sessionId);
    inbox.submit(localId, prompt, queued);
    if (queued) this.emitQueueSnapshot(sessionId);
    try {
      await this.ensureSubscribed(sessionId);
      const res = await this.callCloudRpc<TurnSubmitResult>('turn.submit', {
        session_id: sessionId,
        prompt,
        ...(attachments?.length ? { attachments } : {}),
        // The local bubble id doubles as the idempotency key of the send.
        client_message_id: localId,
      });
      if (inbox.accepted(localId, res)) {
        this.knownIds(sessionId).add(res.message_id);
      }
      if (queued) this.emitQueueSnapshot(sessionId);
    } catch (err) {
      inbox.rejected(localId);
      if (queued) this.emitQueueSnapshot(sessionId);
      if (err instanceof RpcError && err.isQuotaExceeded) {
        throw new Error(I18n.isZh() ? `已超出今日用量或速率限制，请稍后再试（${err.message}）` : `Daily usage or rate limit exceeded. Please try again later (${err.message}).`);
      }
      throw err;
    }
  }

  /** Shared by the inbox and chat. The card stays mounted until C2 confirms resolution. */
  async respondAction(
    item: PendingCard,
    decision: Omit<ApprovalRespondParams, 'action_id'> | Omit<QuestionRespondParams, 'action_id'>,
  ): Promise<void> {
    const { session_id: sid, tool_call_id: callId, action_id: id } = item;
    if (this.responding.has(id)) throw new Error(I18n.isZh() ? '正在提交此待办，请稍候。' : 'This item is already being submitted. Please wait.');
    const updateCard = (error?: string) => {
      const card = this.findAction(sid, callId, id);
      if (card) this.showAction(sid, card, Date.now(), error);
    };
    this.responding.add(id);
    let failure: string | undefined;
    try {
      updateCard();
      const question = 'answers' in decision;
      if (item.kind !== (question ? 'question' : 'approval')) throw new Error(I18n.isZh() ? '请选择与待办类型匹配的操作。' : 'Choose an action that matches this item.');
      if (question && missingRequiredAnswer(item, decision.answers)) throw new Error(I18n.isZh() ? '请回答所有必答问题。' : 'Answer all required questions.');
      if (!question && decision.decision === 'allow_always' && !canRememberAction(item)) {
        throw new Error(I18n.isZh() ? '此操作需要逐次确认。' : 'This action needs confirmation each time.');
      }
      const result = await submitPendingAction(id,
        () => this.callCloudRpc<ActionRespondResult>(question ? 'question.respond' : 'approval.respond', {
          action_id: id, ...decision,
        }),
        () => this.callCloudRpc<{ items: PendingActionView[] }>('pending.list', {}),
      );
      this.hideAction(sid, callId, id);
      if (result === 'alreadyHandled') throw new Error(I18n.isZh() ? '该待办已在其他入口处理。' : 'This item was already handled elsewhere.');
    } catch (error) {
      failure = pendingActionError(error);
      throw error;
    } finally {
      this.responding.delete(id);
      if (failure !== undefined) updateCard(failure);
    }
  }

  private async handleOutboundFromWebview(rawMsg: unknown): Promise<void> {
    if (isRpcRequest(rawMsg)) {
      await this.handleRpcRequestFromWebview(rawMsg);
      return;
    }
    if (typeof rawMsg !== 'object' || rawMsg === null) return;
    const msg = rawMsg as Record<string, unknown>;
    const type = typeof msg.type === 'string' ? msg.type : '';
    let requestSelectionGeneration: number | undefined;

    try {
      switch (type) {
        case 'uiReady':
          this.sendHostMessage({
            type: 'settingsChanged',
            data: { model: this.getEffectiveDefaultModel() },
          });
          this.sendHostMessage({ type: 'perfConfig', data: { enabled: false } });
          this.sendHostMessage({ type: 'providerCatalog', data: this.buildProviderCatalog() });
          void this.refreshSessions();
          break;

        case 'getPerfConfig':
          this.sendHostMessage({ type: 'perfConfig', data: { enabled: false } });
          break;

        case 'getProviderCatalog':
          this.sendHostMessage({ type: 'providerCatalog', data: this.buildProviderCatalog() });
          break;

        case 'listSessions':
        case 'listHistory':
          await this.refreshSessions();
          break;

        case 'switchSession':
        case 'loadHistory':
        case 'resumeHistory': {
          const sid = typeof msg.sessionId === 'string' ? msg.sessionId : '';
          if (sid) await this.openSession(sid);
          break;
        }

        // C2 §2.1: no new / deleted / forked sessions — one resident session per employee.
        case 'newSession':
        case 'deleteSession':
        case 'deleteHistory':
        case 'forkSession':
        case 'forkThread':
          throw new Error(residentSessionOnly());

        case 'send': {
          requestSelectionGeneration = this.sessionSelectionGeneration;
          const rawContent = typeof msg.content === 'string' ? msg.content : '';
          const attachments = Array.isArray(msg.attachments) ? (msg.attachments as Attachment[]) : [];
          if (!rawContent.trim() && !attachments.length) break;
          const sessionId =
            (typeof msg.resumeSessionId === 'string' && msg.resumeSessionId) || this.activeSessionId;
          if (!sessionId) throw new Error(noResidentSessionError());
          const localId = typeof msg.messageId === 'string' && msg.messageId ? msg.messageId : crypto.randomUUID();
          try {
            // Bind uploads to the original employee even if the user switches
            // conversations or browses a different runner while they finish.
            const botId = this.botBySession.get(sessionId)?.botId ||
              this.sessions.find((s) => s.session_id === sessionId)?.bot_id || '';
            const uploaded = attachments.length
              ? await uploadChatFiles(botId, attachments, (params) =>
                this.callCloudRpc('workspace.upload_file', params, 35_000))
              : [];
            // C2 rejects empty prompts, including turns consisting only of files.
            const prompt = rawContent.trim() ? rawContent : `[${uploaded.map((file) => file.name).join(', ')}]`;
            await this.submitTurn(sessionId, localId, prompt, false, uploaded);
          } catch (err) {
            // The composer already shows the message and a waiting reply: end that
            // reply with the error instead of leaving it waiting.
            this.sendRuntimeEvent({
              type: 'session_complete',
              sessionId,
              timestamp: Date.now(),
              reason: 'error',
              ...(attachments.length ? { failedSend: { messageId: localId, text: rawContent } } : {}),
              error: { code: 'INVALID_REQUEST', message: `${I18n.isZh() ? '发送失败：' : 'Failed to send: '}${err instanceof Error ? err.message : String(err)}` },
            });
          }
          break;
        }

        case 'queueEnqueue': {
          const sid = this.resolveSessionId(msg);
          const text = typeof msg.content === 'string' ? msg.content : '';
          if (!text.trim()) break;
          if (!sid) throw new Error(noResidentSessionError());
          const localId = typeof msg.id === 'string' && msg.id ? msg.id : crypto.randomUUID();
          await this.submitTurn(sid, localId, text, true);
          break;
        }

        case 'cancel': {
          const sid = this.resolveSessionId(msg);
          if (sid) {
            await this.callCloudRpc('turn.cancel', { session_id: sid });
          }
          break;
        }

        case 'queueRemove': {
          const sid = this.resolveSessionId(msg);
          const id = typeof msg.id === 'string' ? msg.id : '';
          if (!sid || !id) break;
          const row = this.inbox(sid).removeRow(id);
          this.emitQueueSnapshot(sid);
          if (row?.inboxId) {
            await this.callCloudRpc('queue.remove', { session_id: sid, inbox_id: row.inboxId });
          }
          break;
        }

        case 'queueClear': {
          const sid = this.resolveSessionId(msg);
          if (!sid) break;
          this.inbox(sid).clearRows();
          this.emitQueueSnapshot(sid);
          await this.callCloudRpc('queue.clear', { session_id: sid });
          break;
        }

        case 'queueUpdate': {
          const sid = this.resolveSessionId(msg);
          const id = typeof msg.id === 'string' ? msg.id : '';
          const content = typeof msg.content === 'string' ? msg.content : '';
          if (!sid || !id || !content.trim()) break;
          const inbox = this.inbox(sid);
          const inboxId = inbox.inboxIdOf(id);
          inbox.updateRow(id, content);
          this.emitQueueSnapshot(sid);
          if (inboxId) {
            await this.callCloudRpc('queue.update', { session_id: sid, inbox_id: inboxId, prompt: content });
          }
          break;
        }

        // C2 §2.1 removed queue.steer: each step claims every due inbox message at its start.
        case 'queueSteer':
        case 'queueReorder':
          break;

        case 'confirmTool':
        case 'answerQuestion': {
          const sid = this.resolveSessionId(msg);
          const toolCallId = typeof msg.toolCallId === 'string' ? msg.toolCallId : '';
          const actionId = typeof msg.confirmationId === 'string' ? msg.confirmationId : undefined;
          const card = this.findAction(sid, toolCallId, actionId);
          if (!card || this.responding.has(card.action_id)) break;
          const raw = typeof msg.answer === 'string' ? msg.answer : '';
          const answers = questionAnswers(raw, card.questions ?? card.preview?.questions ?? []);
          const decision = type === 'answerQuestion'
            ? { answers, ...(Object.keys(answers).length ? {} : { feedback: '用户跳过了提问' }) }
            : approvalDecision(Boolean(msg.confirmed), msg.options as ConfirmChoice | undefined, card.preview);
          try {
            await this.respondAction(card, decision);
          } catch (error) {
            // A still-pending card shows the error inline, preserving the user's answers.
            if (!this.findAction(sid, toolCallId, actionId)) throw error;
          }
          break;
        }

        // C2 §2.1 removed session.set_mode / session.set_model: no permission
        // modes, and the control plane routes models (BYOK via user.llm.save).
        case 'setPermissionMode':
        case 'setPlanMode':
          break;

        case 'setProvider':
        case 'setModel':
          this.emitModelState(this.activeSessionId);
          break;

        case 'openFile':
        case 'readFile': {
          const path = typeof msg.path === 'string' ? msg.path : '';
          const generation = this.sessionSelectionGeneration;
          const member = this.botBySession.get(this.activeSessionId ?? '');
          if (!member?.runnerId || !visibleWorkspacePath(path, member.botId)) break;
          const res = await readCloudFile(this, member.runnerId, path);
          if (generation !== this.sessionSelectionGeneration) break;
          if (type === 'openFile') {
            const viewerData: FileViewerData = {
              mode: 'file',
              path: res.path,
              content: res.content,
            };
            this.sendHostMessage({ type: 'fileViewerContent', data: viewerData });
          } else {
            this.sendHostMessage({
              type: 'fileContent',
              data: { path: res.path, content: res.content },
            });
          }
          break;
        }

        case 'getChangeLedger': {
          // File changes are stream detail in C2; the main chat keeps no ledger.
          const sid = typeof msg.sessionId === 'string' ? msg.sessionId : this.activeSessionId;
          this.sendHostMessage({ type: 'changeLedger', data: { sessionId: sid, entries: [] } });
          break;
        }

        case 'openExternal': {
          const url = typeof msg.url === 'string' ? msg.url : '';
          if (url && typeof window !== 'undefined') {
            window.open(url, '_blank', 'noopener,noreferrer');
          }
          break;
        }

        case 'loginWithSso':
          this.loginWithSso();
          break;

        case 'logoutSso':
          this.logout();
          break;

        default:
          // Heartbeats (`webviewHeartbeat`) and non-critical host notifications are safe no-ops
          break;
      }
    } catch (err) {
      if (requestSelectionGeneration !== undefined && requestSelectionGeneration !== this.sessionSelectionGeneration) return;
      this.sendHostMessage({
        type: 'error',
        data: {
          message: err instanceof Error ? err.message : String(err),
        },
      });
    }
  }

  /** Translates one C2 `session.event` (§4) into the chat. */
  private translateSessionEvent(evt: SessionEventFrame): void {
    const sessionId = evt.session_id;
    const ts = evt.timestamp_ms || Date.now();
    this.emitSessionEvent(evt);
    // Thinking and tool calls belong to the expanded stream view, not the chat.
    if (isStreamDetailKind(evt.kind)) return;
    const payload = (evt.payload ?? {}) as Record<string, unknown>;
    const p = <K extends keyof C2EventPayloads>(_kind: K) => payload as unknown as C2EventPayloads[K];

    switch (evt.kind) {
      case 'message_delta': {
        const d: MessageDeltaPayload = p('message_delta');
        if (!d.message_id || !d.delta) break;
        this.drafts(sessionId).opened(d.message_id);
        this.sendRuntimeEvent({
          type: 'chat_message_delta',
          sessionId,
          timestamp: ts,
          messageId: d.message_id,
          text: d.delta,
        });
        break;
      }

      case 'message': {
        const m: MessagePayload = p('message');
        if (!m.id || !isMainChatMessage(m)) break;
        const known = this.knownIds(sessionId);
        if (m.direction === 'out') {
          known.add(m.id);
          this.drafts(sessionId).closed(m.id);
          this.sendRuntimeEvent({ type: 'chat_message', sessionId, timestamp: ts, message: bubbleFromMessage(m) });
          break;
        }
        const inbound = this.inbox(sessionId).inboundUser(m);
        if (inbound.kind === 'local') {
          known.add(m.id);
          if (inbound.wasQueued) {
            // The queue row becomes the user's bubble under the same id.
            this.sendRuntimeEvent({
              type: 'chat_message',
              sessionId,
              timestamp: ts,
              message: { ...bubbleFromMessage(m), id: inbound.localId },
            });
            this.emitQueueSnapshot(sessionId);
          }
          break;
        }
        if (inbound.dequeuedRowId) this.emitQueueSnapshot(sessionId);
        if (known.has(m.id)) break;
        known.add(m.id);
        this.sendRuntimeEvent({ type: 'chat_message', sessionId, timestamp: ts, message: bubbleFromMessage(m) });
        break;
      }

      case 'activity': {
        const a: ActivityPayload = p('activity');
        this.setActivity(sessionId, activityText(a));
        break;
      }

      case 'turn_started':
        this.sendRuntimeEvent({ type: 'state_change', sessionId, timestamp: ts, state: 'thinking' });
        if (!this.activityBySession[sessionId]) this.setActivity(sessionId, activityText({ phase: 'working' }));
        break;

      case 'turn_completed': {
        const done: TurnCompletedPayload = p('turn_completed');
        const usage = {
          inputTokens: done.usage?.input_tokens ?? 0,
          outputTokens: done.usage?.output_tokens ?? 0,
        };
        if (usage.inputTokens > 0 || usage.outputTokens > 0) {
          this.sendRuntimeEvent({ type: 'token_usage', sessionId, timestamp: ts, usage });
        }
        this.discardOpenDrafts(sessionId, ts);
        this.sendRuntimeEvent({ type: 'session_complete', sessionId, timestamp: ts, reason: 'completed', usage });
        this.setActivity(sessionId, null);
        break;
      }

      case 'turn_cancelled':
        this.discardOpenDrafts(sessionId, ts);
        this.sendRuntimeEvent({ type: 'session_complete', sessionId, timestamp: ts, reason: 'cancelled' });
        this.setActivity(sessionId, null);
        break;

      case 'turn_failed': {
        const failed: TurnFailedPayload = p('turn_failed');
        this.discardOpenDrafts(sessionId, ts);
        const message = turnFailedText(failed);
        const code = turnFailedCode(failed.code);
        this.sendRuntimeEvent({
          type: 'error',
          sessionId,
          timestamp: ts,
          error: { code, message, ...(failed.code ? { details: failed.code } : {}), recoverable: false },
        });
        this.sendRuntimeEvent({
          type: 'session_complete',
          sessionId,
          timestamp: ts,
          reason: 'error',
          error: { code, message },
        });
        this.setActivity(sessionId, null);
        break;
      }

      case 'approval_requested':
        this.showAction(sessionId, p('approval_requested'), ts);
        break;

      case 'approval_resolved': {
        const r: ApprovalResolvedPayload = p('approval_resolved');
        this.hideAction(sessionId, r.tool_call_id, r.action_id);
        break;
      }

      case 'question_requested': {
        const q: QuestionRequestedPayload = p('question_requested');
        this.showAction(sessionId, {
          action_id: q.action_id,
          kind: 'question',
          session_id: sessionId,
          tool_call_id: q.tool_call_id,
          tool_name: 'AskUserQuestion',
          questions: Array.isArray(q.questions) ? q.questions : [],
          created_at_ms: q.created_at_ms,
        }, ts);
        break;
      }

      case 'question_answered': {
        const a: QuestionAnsweredPayload = p('question_answered');
        this.hideAction(sessionId, a.tool_call_id, a.action_id);
        break;
      }

      case 'takeover_requested': {
        const t: TakeoverRequestedPayload = p('takeover_requested');
        const cards = (this.takeoversBySession[sessionId] ?? []).filter((c) => c.actionId !== t.action_id);
        this.setTakeovers(sessionId, [...cards, takeoverFromEvent(t)]);
        break;
      }

      case 'takeover_resolved': {
        const t: TakeoverResolvedPayload = p('takeover_resolved');
        this.setTakeovers(
          sessionId,
          (this.takeoversBySession[sessionId] ?? []).filter((c) => c.actionId !== t.action_id),
        );
        break;
      }

      case 'inbox_updated': {
        const u: InboxUpdatedPayload = p('inbox_updated');
        if (u.inbox_id && this.inbox(sessionId).inboxUpdated(u.inbox_id, u.prompt ?? '')) {
          this.emitQueueSnapshot(sessionId);
        }
        break;
      }

      case 'messages_cancelled': {
        const c: MessagesCancelledPayload = p('messages_cancelled');
        const ids = Array.isArray(c.inbox_ids) ? c.inbox_ids : [];
        if (ids.length === 0) break;
        if (this.inbox(sessionId).cancelled(ids)) this.emitQueueSnapshot(sessionId);
        const side = this.sessionDataBySession[sessionId];
        if (side?.reminders.some((r) => ids.includes(r.inbox_id))) {
          this.patchSideData(sessionId, { reminders: side.reminders.filter((r) => !ids.includes(r.inbox_id)) });
        }
        break;
      }

      case 'reminder_set': {
        const r: ReminderView = p('reminder_set');
        const prev = this.sessionDataBySession[sessionId]?.reminders ?? [];
        this.patchSideData(sessionId, { reminders: [...prev.filter((x) => x.inbox_id !== r.inbox_id), r] });
        break;
      }

      case 'notes_updated': {
        const n: NotesUpdatedPayload = p('notes_updated');
        if (n.notes_version > (this.sessionDataBySession[sessionId]?.notesVersion ?? 0)) {
          void this.refreshNotes(sessionId);
        }
        break;
      }

      case 'task_started': {
        const t: TaskStartedPayload = p('task_started');
        const prev = this.sessionDataBySession[sessionId]?.tasks ?? [];
        this.patchSideData(sessionId, {
          tasks: mergeTasks(sessionId, prev, [
            {
              handle: t.handle,
              session_id: sessionId,
              kind: t.kind,
              title: t.title,
              status: 'running',
              ...(t.remote_id ? { remote_id: t.remote_id } : {}),
              started_at_ms: ts,
            },
          ]),
        });
        break;
      }

      case 'task_finished': {
        const t: TaskFinishedPayload = p('task_finished');
        const prev = this.sessionDataBySession[sessionId]?.tasks ?? [];
        this.patchSideData(sessionId, {
          tasks: mergeTasks(sessionId, prev, [{
            handle: t.handle, session_id: sessionId, kind: t.kind, title: t.title,
            started_at_ms: prev.find((row) => row.handle === t.handle)?.started_at_ms ?? ts,
            status: t.status, ended_at_ms: ts,
          }]),
        });
        break;
      }

      case 'memory_changed':
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('vbot:memory-changed', { detail: { sessionId, payload } }));
        }
        break;

      // desktop_taken / desktop_released / deliverable_added / machine_woken:
      // the takeover modal and the drawers follow them through onSessionEvent.
      default:
        break;
    }
  }

  private async refreshNotes(sessionId: string): Promise<void> {
    try {
      const res = await this.callCloudRpc<{ notes: string; notes_version: number }>('session.notes', {
        session_id: sessionId,
      });
      if (res.notes_version >= (this.sessionDataBySession[sessionId]?.notesVersion ?? 0)) {
        this.patchSideData(sessionId, { notes: res.notes ?? '', notesVersion: res.notes_version });
      }
    } catch {
      // the next history load brings the notes
    }
  }
}

let singletonController: CloudBotBridgeController | null = null;

export function getCloudBotBridge(): CloudBotBridgeController {
  return singletonController ??= new CloudBotBridgeController();
}
