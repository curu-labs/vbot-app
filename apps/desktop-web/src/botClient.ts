import { resumeTeammate } from './chat/conversations.ts';
import { useStore } from '@vbot/ui/store/useStore';
import I18n from '@vbot/ui/i18n/index.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { accountApi, adminApi, botsApi, integrationsApi, sessionApi } from './api/domains/index.ts';
import { COLD_START_TIMEOUT_MS } from './api/policies.ts';
import { isApiError } from './api/errors.ts';
import type { components } from './api/types.ts';
import { getCloudBotBridge, type CloudBotBridgeController, type CloudBotSnapshot } from './cloudBotBridge.ts';
import { getRustDesktopController } from './rustDesktopBridge.ts';
import { type ApprovalDecision, type PendingActionItem, type PendingActionView, type ReminderView, type TakeoverLeaseView } from './transport/c2.ts';

type Schemas = components['schemas'];

/** 员工摘要，即契约中的 `Bot`。 */
export type BotSummary = Schemas['Bot'];

export type BotTemplate = Schemas['BotTemplate'];

export type CreateBotParams = Schemas['CreateBotInput'];

/**
 * Fields of a bot update. There is no `runner_id`: an employee's main computer is
 * its persistent cloud computer (C2 §2.2 (3)); desktops are granted as devices.
 */
export type UpdateBotParams = Omit<Schemas['UpdateBotInput'], 'runner_id'> & { bot_id: string };

export interface BotMemory {
  memory_id: string;
  bot_id?: string;
  scope?: 'bot' | 'team' | 'group' | string;
  content: string;
  tier?: 'hot' | 'cold' | string;
  actor?: string;
  created_at_ms: number;
  updated_at_ms?: number;
}

export interface MemoryJournalEntry {
  journal_id: string;
  scope: 'bot' | 'team' | 'group' | string;
  bot_id?: string;
  memory_id: string;
  op: 'add' | 'replace' | 'remove' | 'undo' | string;
  actor: string;
  before?: BotMemory | null;
  after?: BotMemory | null;
  undone: boolean;
  undone_of?: string;
  created_at_ms: number;
}

export interface UserFact {
  key: string;
  value: string;
  updated_at_ms: number;
}

export interface BotSchedule {
  schedule_id: string;
  bot_id: string;
  name: string;
  cron_expr?: string;
  interval_minutes?: number;
  once_at_ms?: number;
  prompt: string;
  enabled: boolean;
  next_run_ms: number;
  last_run_ms: number;
  last_status: string;
  created_at_ms: number;
}

/** A future reminder in the employee's inbox (`bot.schedules.list` → `reminders`). */
export type BotReminder = ReminderView;

/** An item of `pending.list`: an approval, a question or a desktop takeover. */
export type PendingInboxItem = PendingActionItem;

export interface BotDeliverable {
  deliverable_id: string;
  bot_id: string;
  session_id: string;
  kind: 'file' | 'pr' | 'link' | string;
  name: string;
  target_ref: string;
  note: string;
  updated_at_ms: number;
}

export interface BotDailyUsage {
  day_key: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  turns_count: number;
}

export interface BotUsageSummary {
  bot_id: string;
  day_key: string;
  today_input_tokens: number;
  today_output_tokens: number;
  today_total_tokens: number;
  today_turns: number;
  total_tokens_7d: number;
  daily_token_limit: number;
  budget_exceeded: boolean;
  recent_days: BotDailyUsage[];
}

export type MachineStatusInfo = Schemas['MachineStatusResponse'];

export type AppConnectionItem = Schemas['AppConnection'];

export type BotGrantViewItem = Schemas['BotGrantView'];

export interface RemoteMcpToolItem {
  name: string;
  exposed_name: string;
  description: string;
  read_only: boolean;
  /** 工具服务明确标记为危险操作（destructiveHint: true）。 */
  destructive?: boolean;
  /** 每次调用都必须经用户确认（hub 声明强制或工具标记危险），不能"记住"。 */
  always_confirm?: boolean;
  effective_mode?: string;
}

/** A desktop takeover lease; takeover.acquire returns C2 TakeoverLeaseView. */
export type TakeoverLeaseInfo = Omit<TakeoverLeaseView, 'lease_until_ms'> & { lease_until_ms?: number };

export interface FeishuStatusInfo {
  app_id: string;
  has_secret: boolean;
  secret_mask?: string;
  api_base_url?: string;
  bound_open_id?: string;
  away?: boolean;
  push_enabled?: boolean;
  push_delay_sec?: number;
}

export interface FeishuScanStatusInfo {
  status: 'none' | 'pending' | 'connected' | 'denied' | 'expired' | 'error' | string;
  qr_url?: string;
  expires_in?: number;
  app_id?: string;
  open_id?: string;
  error?: string;
}

export interface BotSkillItem {
  skill_id: string;
  scope: 'public' | 'user' | string;
  name: string;
  description: string;
  body?: string;
  sha256: string;
  can_undo: boolean;
  enabled: boolean;
  source: string;
  used_by_bot?: boolean;
  used_by_count?: number;
  created_at_ms?: number;
  updated_at_ms: number;
}

export interface CatalogAppItem {
  app_id: string;
  slug: string;
  title: string;
  /** 内嵌 SVG（data:image/svg+xml;base64,…）；为空时客户端回退首字母。 */
  icon?: string;
  description: string;
  kind: 'github' | 'gitea' | 'coder' | 'mcp_http' | string;
  endpoint_url: string;
  auth_type: 'token' | 'oauth' | 'none' | string;
  headers?: Record<string, string>;
  token_header?: string;
  token_prefix?: string;
  token_hint?: string;
  oauth_authorize_url?: string;
  oauth_token_url?: string;
  oauth_token_body?: 'form' | 'json' | string;
  oauth_scopes?: string;
  oauth_client_id?: string;
  has_client_secret?: boolean;
  needs_user_client?: boolean;
  supports_device_flow?: boolean;
  /** 插件声明：MCP 工具服务地址、工具别名、必须确认的工具。 */
  plugin?: {
    version?: number;
    tool_service_url?: string;
    tool_aliases?: Record<string, string>;
    always_confirm?: string[];
  };
  /** 建连接时的平台约定：接口路径、连通性检查路径、设备码登录。 */
  connection?: {
    api_path?: string;
    probe_path?: string;
    device_flow?: { device_code_url?: string; token_url?: string; scope?: string };
  };
  /** 这个应用能当什么用（如 code_host：支持 vcoder 编程任务派单）。 */
  provides?: string[];
  /** vbot = 平台自带工具服务（forge-mcp）；official = 平台官方 MCP。 */
  provider?: 'vbot' | 'official' | string;
  /** 同一平台的条目写同一个值，界面按它分组。 */
  family?: string;
  source?: string;
  connection_count?: number;
  updated_at_ms?: number;
  enabled: boolean;
  connected?: AppConnectionItem | null;
}

export interface DeviceFlowStatusInfo {
  state: 'none' | 'pending' | 'done' | 'error' | string;
  app_slug?: string;
  user_code?: string;
  verification_uri?: string;
  expires_at_ms?: number;
  connection_id?: string;
  error?: string;
}

export interface BotSpecSkillDef {
  name: string;
  description: string;
  body: string;
}

export interface BotSpecRoutineDef {
  name: string;
  cron_expr?: string;
  interval_minutes?: number;
  prompt: string;
}

export interface BotSharedChatMsg {
  id?: string;
  role: 'user' | 'assistant' | string;
  content: string;
}

export interface BotSharedChatSession {
  id?: string;
  title: string;
  created_at_ms?: number;
  messages: BotSharedChatMsg[];
}

export interface BotSpecPackageInfo {
  format: string;
  name: string;
  avatar?: string;
  role?: string;
  default_primary?: boolean;
  description: string;
  instructions: string;
  getting_started?: string;
  tools_allowlist?: string[];
  require_rules?: string[];
  allow_rules?: string[];
  skills: BotSpecSkillDef[];
  routines: BotSpecRoutineDef[];
  plugins: unknown[];
  memories: string[];
  vcoder_chats?: BotSharedChatSession[];
}

export interface MarketTemplateItem {
  template_id: string;
  name: string;
  avatar: string;
  role: string;
  tagline: string;
  source: string;
  enabled: boolean;
  created_by?: string;
  updated_at_ms: number;
  package?: BotSpecPackageInfo;
}

export type BotSharePreviewInfo = Schemas['BotSharePreviewResponse'];

export interface DeliverableContentInfo {
  deliverable_id: string;
  name: string;
  content_type: string;
  size: number;
  inline_safe: boolean;
  content_base64: string;
  text?: string;
}

export interface UserLLMConfigInfo {
  user_id: string;
  provider_kind: 'anthropic' | 'openai' | string;
  base_url: string;
  has_api_key: boolean;
  llm_ready?: boolean;
  key_mask?: string;
  default_model: string;
  context_window?: number;
  enabled: boolean;
  updated_at_ms: number;
}

export interface AdminUserInfo {
  user_id: string;
  /** 登录用户名；#47 之后 user_id 是不可变内部标识（UUIDv7），界面上优先展示用户名。 */
  username?: string;
  display_name?: string;
  email?: string;
  /** local = 本地密码，sso = 企业单点登录，hybrid = 两者都有。 */
  auth_source?: 'local' | 'sso' | 'hybrid' | string;
  bot_count: number;
  session_count: number;
  disabled: boolean;
  is_admin: boolean;
  has_local_password?: boolean;
  has_byok?: boolean;
  has_byok_llm?: boolean;
  default_model?: string;
  machine_id: string;
  machine_status: string;
}

export interface CursorStatusInfo {
  signed_in: boolean;
  waiting: boolean;
  login_url?: string;
  error?: string;
}

export type GrokLinkPreviewInfo = Schemas['GrokPreviewResponse'];

export type HubSyncStatusInfo = Schemas['HubSyncStatus'];
export type HubSettingsInfo = Schemas['HubSettings'];

export interface AdminOverviewInfo {
  self_user_id?: string;
  users: AdminUserInfo[];
  catalog_apps: CatalogAppItem[];
  public_skills: BotSkillItem[];
  market: MarketTemplateItem[];
  hub_status?: HubSyncStatusInfo;
}

export interface AdminRuntimeInfo {
  started_at_ms: number;
  uptime_sec: number;
  db_driver: string;
  redis_enabled: boolean;
  sandbox_driver: string;
  sandbox_idle_ttl_sec: number;
  max_sandboxes_per_user: number;
  provider_kind: string;
  llm_base_url: string;
  default_model: string;
  compact_model: string;
  memory_model: string;
  catalog_models: string[];
  oidc_enabled: boolean;
  oidc_provider_name: string;
  dev_sso: boolean;
  websearch_enabled: boolean;
  allow_private_mcp: boolean;
  web_hosted: boolean;
  hub_status?: HubSyncStatusInfo;
}

export interface AdminQuotasInfo {
  max_tpm_global: number;
  max_tpm_per_user: number;
  max_turns_per_user: number;
  allow_private_mcp: boolean;
  updated_by: string;
  updated_at_ms: number;
}

export interface AdminSystemStatusInfo {
  runtime: AdminRuntimeInfo;
  quotas: AdminQuotasInfo;
  metrics: {
    total_users: number;
    disabled_users: number;
    admin_users: number;
    total_bots: number;
    total_sessions: number;
    active_sessions: number;
    online_runners: number;
    online_cloud_vms: number;
    online_desktops: number;
    pending_actions: number;
    running_tasks: number;
    enabled_schedules: number;
    today_tokens: number;
    tokens_7d: number;
    today_turns: number;
  };
  top_users: Array<{
    user_id: string;
    today_tokens: number;
    tokens_7d: number;
    turns_7d: number;
    bot_count: number;
  }>;
}

export interface AdminMachineItem {
  sandbox_id: string;
  owner_user_id: string;
  driver: string;
  status: string;
  persistent: boolean;
  workspace_dir: string;
  created_at_ms: number;
  last_active_ms: number;
  expires_at_ms: number;
  online: boolean;
}

export interface AdminRunnerItem {
  runner_id: string;
  owner_user_id: string;
  mode: string;
  hostname?: string;
  os?: string;
  arch?: string;
  workspace_root?: string;
  sandboxed?: boolean;
  runner_version?: string;
  last_seen_ms: number;
}

export interface AdminMachinesListInfo {
  driver: string;
  machines: AdminMachineItem[];
  runners: AdminRunnerItem[];
}

export interface AdminSettingsInfo {
  quotas: AdminQuotasInfo;
  runtime: AdminRuntimeInfo;
}

export interface AdminOperationsInfo {
  schedules: Array<{
    schedule_id: string;
    bot_id: string;
    bot_name: string;
    user_id: string;
    name: string;
    cron_expr?: string;
    interval_minutes?: number;
    once_at_ms?: number;
    enabled: boolean;
    next_run_ms: number;
    last_run_ms: number;
    last_status: string;
  }>;
  tasks: Array<{
    handle: string;
    session_id: string;
    bot_name: string;
    user_id: string;
    kind: string;
    title: string;
    status: string;
    started_at_ms: number;
    ended_at_ms: number;
  }>;
  pending_actions: Array<{
    action_id: string;
    session_id: string;
    bot_name: string;
    user_id: string;
    kind: string;
    tool_name: string;
    reason: string;
    created_at_ms: number;
  }>;
}

export interface AdminAuditLogItem {
  id: string;
  actor_user_id: string;
  action: string;
  target_type: string;
  target_id: string;
  detail: Record<string, unknown>;
  created_at_ms: number;
}

export function resolveActiveCloudController(): CloudBotBridgeController {
  return getRustDesktopController()?.cloud ?? getCloudBotBridge();
}

const SEEN_SEQ_STORAGE_KEY = 'vbot.seenSeqByBot.v1';

/** session.event kinds that change the roster, the pending inbox or the cloud computer. */
const REFRESH_KINDS = new Set([
  'approval_requested',
  'approval_resolved',
  'question_requested',
  'question_answered',
  'takeover_requested',
  'takeover_resolved',
  'turn_started',
  'turn_completed',
  'turn_cancelled',
  'turn_failed',
  'machine_woken',
]);

function loadSeenSeqMap(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SEEN_SEQ_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function saveSeenSeqMap(map: Record<string, number>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SEEN_SEQ_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function lastBotKey(serverUrl: string, bot: BotSummary) {
  return 'vbot.lastBot.' + JSON.stringify([serverUrl, bot.user_id]);
}

export function useBotWorkspace() {
  const currentSessionId = useStore((s) => s.currentSessionId);
  const controller = resolveActiveCloudController();
  const [cloudSnap, setCloudSnap] = useState<CloudBotSnapshot>(() => controller.getSnapshot());
  const [bots, setBots] = useState<BotSummary[]>([]);
  const [templates, setTemplates] = useState<BotTemplate[]>([]);
  const [pendingItems, setPendingItems] = useState<PendingInboxItem[]>([]);
  const [machineInfo, setMachineInfo] = useState<MachineStatusInfo | null>(null);
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [seenSeqByBot, setSeenSeqByBot] = useState<Record<string, number>>(loadSeenSeqMap);
  const bootstrappedRef = useRef(false);
  /**
   * 首次冷启动（auto_bootstrap）的进度：同一时间只发一个；仅瞬时失败才按指数退避补做。
   * generation 在断开时递增，防止旧连接上迟到的结果把新连接标记为已完成。
   */
  const bootstrapRef = useRef({ state: 'pending' as 'pending' | 'running' | 'done', generation: 0, failures: 0, notBefore: 0 });
  /** 轮询防重叠：上一轮还没结束时跳过本轮。 */
  const refreshingRef = useRef(false);
  const [failedSessionId, setFailedSessionId] = useState<string | null>(null);
  const openConversation = useCallback(async (sessionId: string) => {
    setFailedSessionId(null);
    try {
      await controller.openSession(sessionId);
    } catch {
      if (controller.getSnapshot().activeSessionId === sessionId) setFailedSessionId(sessionId);
    }
  }, [controller]);

  useEffect(() => {
    return controller.subscribe(() => {
      setCloudSnap(controller.getSnapshot());
    });
  }, [controller]);

  const markBotSeen = useCallback((bot: BotSummary) => {
    if (!bot.last_finished_seq) return;
    setSeenSeqByBot((prev) => {
      if ((prev[bot.bot_id] ?? 0) >= bot.last_finished_seq) return prev;
      const next = { ...prev, [bot.bot_id]: bot.last_finished_seq };
      saveSeenSeqMap(next);
      return next;
    });
  }, []);

  /** 冷启动单独发起：结果只看 listBots，自身失败按瞬时与否决定是否退避重试。 */
  const runBootstrap = useCallback(async () => {
    const boot = bootstrapRef.current;
    if (boot.state !== 'pending' || Date.now() < boot.notBefore) return;
    const generation = boot.generation;
    boot.state = 'running';
    try {
      // 冷启动要开云电脑、拉镜像，可能远超默认 20 秒，单独放宽到 240 秒且不重试。
      await botsApi.listBots(controller.api.with({ timeoutMs: COLD_START_TIMEOUT_MS, retry: false }), { auto_bootstrap: true });
      if (bootstrapRef.current.generation === generation) boot.state = 'done';
    } catch (err) {
      if (bootstrapRef.current.generation !== generation) return;
      if (isApiError(err) && err.isTransient) {
        // 瞬时失败：5s、10s、20s… 最长 5 分钟后再试。
        boot.failures += 1;
        boot.notBefore = Date.now() + Math.min(5000 * 2 ** (boot.failures - 1), 300_000);
        boot.state = 'pending';
        console.warn('[botClient] 首次冷启动失败，稍后重试：', err);
      } else {
        // 配额、权限等确定性错误重试无益，本次连接内不再自动发起。
        boot.state = 'done';
        console.warn('[botClient] 首次冷启动失败：', err);
      }
    }
  }, [controller]);

  const refreshAll = useCallback(
    async (allowBootstrap = false) => {
      const snap = controller.getSnapshot();
      if (snap.connectionStatus !== 'connected') return;
      if (allowBootstrap && bootstrapRef.current.state === 'pending') {
        await runBootstrap();
        if (controller.getSnapshot().connectionStatus !== 'connected') return;
      }
      try {
        const api = controller.api;
        const [botRes, pendRes, machRes] = await Promise.all([
          botsApi.listBots(api),
          sessionApi.listPendingActions(api),
          accountApi.getMachineStatus(api),
        ]);
        const current = controller.getSnapshot();
        if (current.connectionStatus !== 'connected' || current.config.serverUrl !== snap.config.serverUrl ||
            current.config.authToken !== snap.config.authToken) return;
        const nextBots = Array.isArray(botRes?.bots) ? botRes.bots : [];
        setBots(nextBots);
        controller.setBotDirectory(nextBots);
        setPendingItems(Array.isArray(pendRes?.items) ? pendRes.items : []);
        setMachineInfo(machRes ?? null);

        if (!nextBots.length) {
          setSelectedBotId(null);
          if (current.activeSessionId) controller.resetActiveSession();
          return;
        }
        let saved = null;
        if (!current.activeSessionId) {
          try {
            saved = localStorage.getItem(lastBotKey(current.config.serverUrl, nextBots[0]));
          } catch { /* storage may be disabled */ }
        }
        const target = resumeTeammate(nextBots, current.activeSessionId, saved);
        setSelectedBotId(target.bot_id);
        if (target.session_id !== current.activeSessionId) void openConversation(target.session_id);
      } catch {
        // 重连期间的瞬时失败，下一次轮询会自然恢复。
      }
    },
    [controller, openConversation, runBootstrap],
  );

  const refreshTemplates = useCallback(async () => {
    try {
      const res = await botsApi.listBotTemplates(controller.api);
      if (Array.isArray(res?.templates)) {
        setTemplates(res.templates);
      }
    } catch {
      // ignore transient disconnect
    }
  }, [controller]);

  // Pending actions and the cloud computer change with session events: refresh
  // the roster / inbox / machine at once instead of waiting for the poll.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = controller.onSessionEvent((evt) => {
      if (!REFRESH_KINDS.has(evt.kind)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void refreshAll(false), 150);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, [controller, refreshAll]);

  useEffect(() => {
    if (cloudSnap.connectionStatus !== 'connected') {
      bootstrappedRef.current = false;
      // 与原逻辑一致：断开（含切换账号）后重新连接时再做一次冷启动检查。
      bootstrapRef.current = { state: 'pending', generation: bootstrapRef.current.generation + 1, failures: 0, notBefore: 0 };
      setIsAdmin(false);
      return;
    }
    const firstConnect = !bootstrappedRef.current;
    bootstrappedRef.current = true;
    void refreshAll(firstConnect);
    if (firstConnect) {
      void refreshTemplates();
      // 管理员才能读取 Hub 状态，借此探测当前用户是否为管理员。
      adminApi
        .getAdminHubStatus(controller.api)
        .then(() => setIsAdmin(true))
        .catch(() => setIsAdmin(false));
    }

    // 冷启动尚未成功时，轮询顺带补做（runBootstrap 内部负责单飞与退避）；上一轮未结束则跳过。
    const poll = setInterval(() => {
      if (refreshingRef.current) return;
      refreshingRef.current = true;
      void refreshAll(true).finally(() => { refreshingRef.current = false; });
    }, 5000);
    return () => clearInterval(poll);
  }, [cloudSnap.connectionStatus, controller, refreshAll, refreshTemplates]);

  const selectBot = useCallback(
    async (botId: string) => {
      const target = bots.find((b) => b.bot_id === botId);
      if (!target) return;
      setSelectedBotId(target.bot_id);
      if (currentSessionId !== target.session_id || controller.getSnapshot().activeSessionId !== target.session_id) {
        await openConversation(target.session_id);
      }
    },
    [bots, controller, currentSessionId, openConversation],
  );

  const createBot = useCallback(
    async (input: CreateBotParams): Promise<BotSummary> => {
      const created = await botsApi.createBot(controller.api, input);
      await refreshAll(false);
      setSelectedBotId(created.bot_id);
      await controller.openSession(created.session_id);
      return created;
    },
    [controller, refreshAll],
  );

  const importBotSpec = useCallback(
    async (rawJson: string, includeChats = true): Promise<BotSummary> => {
      const created = await botsApi.importBotSpec(controller.api, {
        raw_json: rawJson,
        include_chats: includeChats,
      });
      await refreshAll(false);
      setSelectedBotId(created.bot_id);
      await controller.openSession(created.session_id);
      return created;
    },
    [controller, refreshAll],
  );

  const importShareCode = useCallback(
    async (code: string, includeChats = true): Promise<BotSummary> => {
      // 分享码即契约中的分享令牌（路径参数）。
      const created = await botsApi.importBotShare(controller.api, code, { include_chats: includeChats });
      await refreshAll(false);
      setSelectedBotId(created.bot_id);
      await controller.openSession(created.session_id);
      return created;
    },
    [controller, refreshAll],
  );

  const importGrokLink = useCallback(
    async (link: string): Promise<BotSummary> => {
      const created = await integrationsApi.importGrok(controller.api, { link });
      await refreshAll(false);
      setSelectedBotId(created.bot_id);
      await controller.openSession(created.session_id);
      return created;
    },
    [controller, refreshAll],
  );

  const exportSessionMarkdown = useCallback(
    async (sessionId: string): Promise<void> => {
      if (!sessionId) return;
      const res = await sessionApi.exportSession(controller.api, sessionId, { format: 'markdown' });
      // 契约同时声明了 text/markdown 与 JSON 两种响应，生成类型是二者的联合；两种都兼容处理。
      const { markdown, filename } = typeof res === 'string' ? { markdown: res, filename: '' } : res;
      const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'chat.md';
      a.click();
      URL.revokeObjectURL(url);
    },
    [controller],
  );

  const updateBot = useCallback(
    async (input: UpdateBotParams): Promise<BotSummary> => {
      const { bot_id: botId, ...body } = input;
      const updated = await botsApi.updateBot(controller.api, botId, body);
      await refreshAll(false);
      return updated;
    },
    [controller, refreshAll],
  );

  const deleteBot = useCallback(
    async (botId: string, force = false): Promise<void> => {
      const wasActive = botId === selectedBotId;
      await botsApi.deleteBot(controller.api, botId, { force });
      await refreshAll(wasActive);
    },
    [controller, refreshAll, selectedBotId],
  );

  /** `approval.respond` for an approval item; a takeover is completed only by `takeover.release`. */
  const respondApproval = useCallback(
    async (
      item: PendingActionView,
      decision: ApprovalDecision,
      options?: { modifiedArguments?: Record<string, unknown>; feedback?: string },
    ) => {
      if (item.kind !== 'approval') throw new Error(I18n.isZh() ? '只有审批类待办可以批准或拒绝。' : 'Only approval items can be approved or rejected.');
      try {
        await controller.respondAction(item, {
          decision,
          ...(decision === 'allow_always'
            ? { remember_scope: item.preview?.kind === 'device_call' ? 'device_rule' : 'bot_authorization' }
            : {}),
          ...(options?.feedback ? { feedback: options.feedback } : {}),
          ...(options?.modifiedArguments ? { modified_arguments: options.modifiedArguments } : {}),
        });
      } finally {
        await refreshAll(false);
      }
    },
    [controller, refreshAll],
  );

  const wakeMachine = useCallback(async () => {
    await accountApi.wakeMachine(controller.api);
    await refreshAll(false);
  }, [controller, refreshAll]);

  const startBotOnboarding = useCallback(
    async (botId: string) => {
      const target = bots.find((b) => b.bot_id === botId);
      if (target && controller.getSnapshot().activeSessionId !== target.session_id) {
        await controller.openSession(target.session_id);
      }
      await botsApi.startBotOnboarding(controller.api, botId);
      await refreshAll(false);
    },
    [bots, controller, refreshAll],
  );

  const saveConnection = useCallback(
    async (serverUrl: string, authToken: string) => {
      const rustHost = getRustDesktopController();
      if (rustHost) {
        await rustHost.updateCloudConnection({ serverUrl, authToken });
      } else {
        controller.updateConfig({ serverUrl, authToken });
      }
    },
    [controller],
  );

  const loginWithSso = useCallback(
    async (serverUrl?: string) => {
      const targetUrl = (serverUrl ?? controller.getSnapshot().config.serverUrl).trim();
      const rustHost = getRustDesktopController();
      if (rustHost) {
        await rustHost.startDesktopSso(targetUrl);
        return;
      }
      if (targetUrl && targetUrl !== controller.getSnapshot().config.serverUrl) {
        controller.updateConfig({ serverUrl: targetUrl });
      }
      controller.loginWithSso();
    },
    [controller],
  );

  const isBotUnread = useCallback(
    (bot: BotSummary): boolean => {
      if (!bot.has_unread || bot.session_id === currentSessionId) return false;
      return bot.last_finished_seq > (seenSeqByBot[bot.bot_id] ?? 0);
    },
    [seenSeqByBot, currentSessionId],
  );

  const activeBot =
    bots.find((b) => b.bot_id === selectedBotId) ??
    bots.find((b) => b.session_id === cloudSnap.activeSessionId) ??
    null;

  useEffect(() => {
    if (activeBot && activeBot.session_id === currentSessionId &&
        currentSessionId === cloudSnap.activeSessionId && cloudSnap.connectionStatus === 'connected') {
      try {
        localStorage.setItem(lastBotKey(cloudSnap.config.serverUrl, activeBot), activeBot.bot_id);
      } catch { /* opening the conversation does not require storage */ }
      markBotSeen(activeBot);
    }
  }, [activeBot, cloudSnap.activeSessionId, cloudSnap.config.serverUrl, cloudSnap.connectionStatus, currentSessionId, markBotSeen]);

  return {
    failedSessionId,
    controller,
    cloudSnap,
    bots,
    activeBot,
    templates,
    pendingItems,
    machineInfo,
    isAdmin,
    isBotUnread,
    refreshAll,
    refreshTemplates,
    selectBot,
    createBot,
    importBotSpec,
    importShareCode,
    importGrokLink,
    exportSessionMarkdown,
    updateBot,
    deleteBot,
    respondApproval,
    wakeMachine,
    startBotOnboarding,
    saveConnection,
    loginWithSso,
  };
}
