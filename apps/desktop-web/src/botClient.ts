import { resumeTeammate } from './chat/conversations.ts';
import { useStore } from '@vbot/ui/store/useStore';
import I18n from '@vbot/ui/i18n/index.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getCloudBotBridge,
  type CloudBotBridgeController,
  type CloudBotSnapshot,
  type CloudRunnerSummary,
  type CloudSandboxSummary,
} from './cloudBotBridge.ts';
import { getRustDesktopController } from './rustDesktopBridge.ts';
import { type ApprovalDecision, type PendingActionItem, type PendingActionView, type ReminderView, type TakeoverLeaseView } from './transport/c2.ts';

export interface BotSummary {
  bot_id: string;
  org_id: string;
  user_id: string;
  session_id: string;
  name: string;
  avatar: string;
  role: string;
  first_skill?: string;
  instructions: string;
  runner_id: string;
  tools_allowlist: string[];
  require_rules: string[];
  allow_rules: string[];
  is_primary: boolean;
  last_finished_seq: number;
  last_quiet_seq: number;
  created_at_ms: number;
  updated_at_ms: number;
  turn_status?: string;
  active_turn_id?: string;
  preview?: string;
  has_pending?: boolean;
  has_unread?: boolean;
}

export interface BotTemplate {
  template_id: string;
  name: string;
  avatar: string;
  role: string;
  tagline: string;
  instructions: string;
  tools_allowlist: string[] | null;
  require_rules: string[] | null;
  allow_rules: string[] | null;
  default_primary: boolean;
  suggested_schedule?: string;
}

export interface CreateBotParams {
  template_id?: string;
  name?: string;
  avatar?: string;
  role?: string;
  instructions?: string;
  tools_allowlist?: string[];
  require_rules?: string[];
  allow_rules?: string[];
  is_primary?: boolean;
}

/**
 * Fields of `bot.update`. There is no `runner_id`: an employee's main computer is
 * its persistent cloud computer (C2 §2.2 (3)); desktops are granted as devices.
 */
export interface UpdateBotParams {
  bot_id: string;
  name?: string;
  avatar?: string;
  instructions?: string;
  tools_allowlist?: string[];
  require_rules?: string[];
  allow_rules?: string[];
  is_primary?: boolean;
}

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

export interface MachineStatusInfo {
  machine_id: string;
  pool_enabled: boolean;
  machine: CloudSandboxSummary | null;
  local_runners: CloudRunnerSummary[];
}

export interface AppConnectionItem {
  connection_id: string;
  name: string;
  slug: string;
  kind: 'github' | 'gitea' | 'mcp_http';
  endpoint_url: string;
  has_secret: boolean;
  secret_mask?: string;
  status: string;
}

export interface BotGrantViewItem {
  connection: AppConnectionItem;
  enabled: boolean;
  tool_perms?: Record<string, string>;
}

export interface RemoteMcpToolItem {
  name: string;
  exposed_name: string;
  description: string;
  read_only: boolean;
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

export interface BotSharePreviewInfo {
  code: string;
  chat_sessions?: number;
  chat_messages?: number;
  package: {
    name: string;
    avatar: string;
    role: string;
    description?: string;
    instructions: string;
    getting_started?: string;
    skills?: Array<{ name: string; description: string }>;
    memories?: string[];
    vcoder_chats?: BotSharedChatSession[];
  };
}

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
  org_id: string;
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
  org_id: string;
  user_id: string;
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

export interface GrokLinkPreviewInfo {
  need_cursor_auth: boolean;
  expired?: boolean;
  message?: string;
  card?: {
    share_id: string;
    name: string;
    creator?: string;
    description?: string;
    color?: string;
    url: string;
    slug?: string;
  };
  package?: BotSpecPackageInfo;
  raw_json?: string;
}

export interface HubSyncStatusInfo {
  configured: boolean;
  hub_dir?: string;
  last_synced_at_ms?: number;
  templates_updated: number;
  skills_updated: number;
  apps_updated: number;
  last_error?: string;
}

export interface AdminOverviewInfo {
  self_org_id?: string;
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
  single_org_id: string;
  websearch_enabled: boolean;
  allow_private_mcp: boolean;
  web_hosted: boolean;
  hub_dir: string;
  hub_status?: HubSyncStatusInfo;
}

export interface AdminQuotasInfo {
  max_tpm_per_org: number;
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
  org_id: string;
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
  org_id: string;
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
  org_id: string;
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
  return 'vbot.lastBot.' + JSON.stringify([serverUrl, bot.org_id, bot.user_id]);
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

  const refreshAll = useCallback(
    async (allowBootstrap = false) => {
      const snap = controller.getSnapshot();
      if (snap.connectionStatus !== 'connected') return;
      try {
        const [botRes, pendRes, machRes] = await Promise.all([
          controller.callCloudRpc<{ bots: BotSummary[] }>('bot.list', {
            auto_bootstrap: allowBootstrap,
          }),
          controller.callCloudRpc<{ items: PendingInboxItem[] }>('pending.list', {}),
          controller.callCloudRpc<MachineStatusInfo>('machine.status', {}),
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
        // transient RPC race during reconnect
      }
    },
    [controller, openConversation],
  );

  const refreshTemplates = useCallback(async () => {
    try {
      const res = await controller.callCloudRpc<{ templates: BotTemplate[] }>('bot.templates', {});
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
      setIsAdmin(false);
      return;
    }
    const firstConnect = !bootstrappedRef.current;
    bootstrappedRef.current = true;
    void refreshAll(firstConnect);
    if (firstConnect) {
      void refreshTemplates();
      controller
        .callCloudRpc('admin.hub.status', {})
        .then(() => setIsAdmin(true))
        .catch(() => setIsAdmin(false));
    }

    const poll = setInterval(() => {
      void refreshAll(false);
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
      const created = await controller.callCloudRpc<BotSummary>('bot.create', input as Record<string, unknown>);
      await refreshAll(false);
      setSelectedBotId(created.bot_id);
      await controller.openSession(created.session_id);
      return created;
    },
    [controller, refreshAll],
  );

  const importBotSpec = useCallback(
    async (rawJson: string, includeChats = true): Promise<BotSummary> => {
      const created = await controller.callCloudRpc<BotSummary>('bot.spec.import', {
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
      const created = await controller.callCloudRpc<BotSummary>('bot.share.import', {
        code,
        include_chats: includeChats,
      });
      await refreshAll(false);
      setSelectedBotId(created.bot_id);
      await controller.openSession(created.session_id);
      return created;
    },
    [controller, refreshAll],
  );

  const importGrokLink = useCallback(
    async (link: string): Promise<BotSummary> => {
      const created = await controller.callCloudRpc<BotSummary>('grok.import', { link });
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
      const res = await controller.callCloudRpc<{ filename: string; markdown: string }>(
        'session.export_markdown',
        { session_id: sessionId },
      );
      const blob = new Blob([res.markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || 'chat.md';
      a.click();
      URL.revokeObjectURL(url);
    },
    [controller],
  );

  const updateBot = useCallback(
    async (input: UpdateBotParams): Promise<BotSummary> => {
      const updated = await controller.callCloudRpc<BotSummary>('bot.update', input as unknown as Record<string, unknown>);
      await refreshAll(false);
      return updated;
    },
    [controller, refreshAll],
  );

  const deleteBot = useCallback(
    async (botId: string, force = false): Promise<void> => {
      const wasActive = botId === selectedBotId;
      await controller.callCloudRpc('bot.delete', { bot_id: botId, force });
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
    await controller.callCloudRpc('machine.wake', {});
    await refreshAll(false);
  }, [controller, refreshAll]);

  const startBotOnboarding = useCallback(
    async (botId: string) => {
      const target = bots.find((b) => b.bot_id === botId);
      if (target && controller.getSnapshot().activeSessionId !== target.session_id) {
        await controller.openSession(target.session_id);
      }
      await controller.callCloudRpc('bot.onboarding.start', { bot_id: botId });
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
