import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ChevronRight,
  Copy,
  Crown,
  Download,
  FileText,
  FolderOpen,
  Monitor,
  CalendarClock,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Alert, AlertDescription } from '@vbot/ui/components/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@vbot/ui/components/dialog';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { Popover, PopoverContent, PopoverTrigger } from '@vbot/ui/components/popover';
import { DeliverableActions, DeliverableIcon } from './DeliverableFile';
import { AppMark } from './AppMark';
import { ConfirmAction } from './ConfirmAction';
import { grantConfirmation, grantPayload } from './appPermissions.ts';
import type { RoutineSeed } from './routines.ts';
import { BotAvatar, BotAvatarPicker } from './BotAvatar.tsx';
import { botRoleLabel, seaAvatar } from './botIdentity.ts';
import { EmployeeAuthorizations } from './AccessSettings.tsx';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@vbot/ui/components/collapsible';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@vbot/ui/components/tabs';
import { SwitchControl } from '@vbot/ui/components/SwitchControl';
import { useStore } from '@vbot/ui/store/useStore';
import { cn } from '@vbot/ui/lib/utils';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type {
  BotDeliverable,
  BotGrantViewItem,
  BotSharedChatMsg,
  BotSharedChatSession,
  BotSummary,
  BotUsageSummary,
  BotReminder,
  BotSchedule,
  MachineStatusInfo,
  RemoteMcpToolItem,
  UpdateBotParams,
  UserFact,
} from '../botClient.ts';
import { BotDetailSkillsSection } from './BotDetailSkillsSection.tsx';
import { CoderWorkspacesSection } from './CoderWorkspacesSection.tsx';
import { FeishuConciergeSection, isFeishuConcierge } from './FeishuConciergeSection.tsx';
import { BotMemoryScopeSection } from './BotMemoryScopeSection.tsx';
import { botDetailPage, botDetailPages, routineFromMessage, type BotDetailTab } from './botDetailPages.ts';

export type { BotDetailTab } from './botDetailPages.ts';

interface BotDetailDrawerProps {
  open: boolean;
  bot: BotSummary | null;
  initialTab?: BotDetailTab;
  onTabChange?: (tab: BotDetailTab) => void;
  controller: CloudBotBridgeController;
  machineInfo: MachineStatusInfo | null;
  onWakeMachine?: () => Promise<void>;
  onOpenTakeover?: () => void;
  onOpenFiles?: () => void;
  /** 打开全局「连接应用」弹窗（添加、重新连接、删除应用）。 */
  onOpenApps?: () => void;
  onGrantsChanged?: () => void;
  onOpenRoutines?: (seed?: RoutineSeed) => void;
  /** 连接应用弹窗里的变动计数，变化时重新拉取授权列表。 */
  appsRev?: number;
  canDelete: boolean;
  onClose: () => void;
  onUpdateBot: (input: UpdateBotParams) => Promise<BotSummary>;
  onDeleteBot: (botId: string, force?: boolean) => Promise<void>;
}

function DetailSection({ id, label, active, onSelect, children }: {
  id: BotDetailTab;
  label: string;
  active: BotDetailTab | null;
  onSelect: (section: BotDetailTab | null) => void;
  children: React.ReactNode;
}) {
  return (
    <Collapsible
      open={active === id}
      onOpenChange={(expanded) => onSelect(expanded ? id : null)}
      className="border-b border-border/60 last:border-0"
    >
      <CollapsibleTrigger className="group flex w-full items-center gap-1.5 px-3 py-2.5 text-left text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground aria-expanded:text-foreground">
        <ChevronRight className="size-3.5 transition-transform group-aria-expanded:rotate-90" />
        {label}
      </CollapsibleTrigger>
      <CollapsibleContent className="px-4 pb-4 pt-1">{children}</CollapsibleContent>
    </Collapsible>
  );
}

// 项目组件库没有 select / textarea，这里复用 Input 的外观
const CONTROL =
  'w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

type ToolMode = 'allow' | 'ask' | 'deny';

/**
 * 三种权限各有固定颜色，对齐 bot-lite：绿 = 放行、琥珀 = 要问你、红 = 禁止。
 * bar 是行左侧的状态条，on 是选中态的按钮底色，text 用于状态文字。
 */
const TOOL_MODES: Array<{ mode: ToolMode; label: string; bar: string; on: string; text: string }> = [
  { mode: 'allow', label: '总是允许', bar: 'bg-success', on: 'bg-success text-success-foreground', text: 'text-success' },
  { mode: 'ask', label: '每次询问', bar: 'bg-warning', on: 'bg-warning text-warning-foreground', text: 'text-warning' },
  { mode: 'deny', label: '禁止', bar: 'bg-destructive', on: 'bg-destructive text-destructive-foreground', text: 'text-destructive' },
];

/** 与后端 EffectiveMcpToolMode 一致：没有覆盖项时，只读工具免审，写操作逐次询问。 */
function defaultToolMode(readOnly: boolean): ToolMode {
  return readOnly ? 'allow' : 'ask';
}

export function BotDetailDrawer({
  open,
  bot,
  initialTab = 'settings',
  onTabChange,
  controller,
  machineInfo,
  onWakeMachine,
  onOpenTakeover,
  onOpenFiles,
  onOpenApps,
  onGrantsChanged,
  onOpenRoutines,
  appsRev = 0,
  canDelete,
  onClose,
  onUpdateBot,
  onDeleteBot,
}: BotDetailDrawerProps) {
  const zh = useI18n().language.startsWith('zh');
  const [tab, setTab] = useState<BotDetailTab>(initialTab);
  const [collapsed, setCollapsed] = useState(false);
  const page = botDetailPage(tab).sections[0];
  const panelRef = useRef<HTMLDivElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [tab]);
  const [wakeBusy, setWakeBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [heroName, setHeroName] = useState('');
  const [avatarOpen, setAvatarOpen] = useState(false);
  useEffect(() => {
    setHeroName(bot?.name ?? '');
  }, [bot?.name]);
  const cloud = useSyncExternalStore(
    (cb) => controller.subscribe(cb),
    () => controller.getSnapshot(),
  );

  // Settings form state：名称、头像、首席在头部和设定页就地保存；只有岗位职责走弹窗
  const [instructions, setInstructions] = useState('');
  const [toolsText, setToolsText] = useState('');
  const [requireRulesText, setRequireRulesText] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // User Facts state (Bot/Team memories managed in BotMemoryScopeSection)
  const [facts, setFacts] = useState<UserFact[]>([]);
  const [factKey, setFactKey] = useState('');
  const [factVal, setFactVal] = useState('');
  const [memBusy, setMemBusy] = useState(false);

  const [schedules, setSchedules] = useState<BotSchedule[]>([]);
  const [reminders, setReminders] = useState<BotReminder[]>([]);
  const [confirmRemoval, setConfirmRemoval] = useState<{ title: string; description: string; action: () => Promise<void> } | null>(null);
  const [dismissal, setDismissal] = useState<'ask' | 'force' | null>(null);
  const [grantChange, setGrantChange] = useState<BotGrantViewItem | null>(null);
  const [grantBusy, setGrantBusy] = useState(false);
  const grantRequest = useRef(0);

  // M3: App Connections & Per-Bot Grants state
  const [grants, setGrants] = useState<BotGrantViewItem[]>([]);
  const [grantStatus, setGrantStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [toolsByConn, setToolsByConn] = useState<Record<string, RemoteMcpToolItem[]>>({});
  const [toolPermsFor, setToolPermsFor] = useState<string | null>(null);
  // 工具权限弹窗里已展开描述的工具名；换应用或关闭弹窗时清空
  const [openToolDescs, setOpenToolDescs] = useState<ReadonlySet<string>>(new Set());

  // M5 + M6: Deliverables, Per-Bot Token Budget, Upload, Preview & Share Code state
  const [deliverables, setDeliverables] = useState<BotDeliverable[]>([]);
  const [usageSummary, setUsageSummary] = useState<BotUsageSummary | null>(null);
  const [dailyLimitInput, setDailyLimitInput] = useState('0');
  const [budgetBusy, setBudgetBusy] = useState(false);
  const [shareCode, setShareCode] = useState('');
  const [sharedChatCount, setSharedChatCount] = useState(0);
  const [chatPickerOpen, setChatPickerOpen] = useState(false);
  const [selectableMsgs, setSelectableMsgs] = useState<BotSharedChatMsg[]>([]);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Record<string, boolean>>({});
  const [uploadBusy, setUploadBusy] = useState(false);

  useLayoutEffect(() => {
    setTab(initialTab);
    setCollapsed(false);
  }, [initialTab, open]);

  // The roster is polled. An unrelated activity update must not wipe an in-progress edit or error.
  const tools = (bot?.tools_allowlist ?? []).join(', ');
  const requireRules = (bot?.require_rules ?? []).join('\n');
  const botId = bot?.bot_id;
  useEffect(() => { setToolsText(tools); }, [tools, botId]);
  useEffect(() => { setRequireRulesText(requireRules); }, [requireRules, botId]);
  useEffect(() => {
    setStatusMsg(null);
    setErrMsg(null);
    setDismissal(null);
    setGrantChange(null);
    setToolPermsFor(null);
    grantRequest.current++;
    setGrants([]);
    setGrantStatus('loading');
    setReminders([]);
    setUsageSummary(null);
    setDeliverables([]);
    setShareCode('');
    setSharedChatCount(0);
    setSettingsOpen(false);
    setConfirmRemoval(null);
    setChatPickerOpen(false);
    setSelectedMsgIds({});
  }, [botId, open]);

  const loadMemoriesAndFacts = useCallback(async () => {
    if (!botId) return;
    try {
      const factRes = await controller.callCloudRpc<{ facts: UserFact[] }>('user.facts.list', {});
      setFacts(Array.isArray(factRes?.facts) ? factRes.facts : []);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  }, [botId, controller]);

  const loadSchedules = useCallback(async () => {
    if (!botId) return;
    try {
      const res = await controller.callCloudRpc<{
        schedules?: BotSchedule[];
        reminders: BotReminder[];
      }>('bot.schedules.list', { bot_id: botId });
      setSchedules(Array.isArray(res?.schedules) ? res.schedules : []);
      setReminders(Array.isArray(res?.reminders) ? res.reminders : []);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  }, [botId, controller]);

  const loadGrants = useCallback(async () => {
    if (!botId) return;
    const request = ++grantRequest.current;
    setGrantStatus('loading');
    try {
      const res = await controller.callCloudRpc<{ grants: BotGrantViewItem[] }>('bot.grants.list', {
        bot_id: botId,
      });
      if (grantRequest.current !== request) return;
      if (!Array.isArray(res?.grants)) throw new Error(zh ? '未收到授权清单。' : 'No grant list returned.');
      setGrants(res.grants);
      setGrantStatus('ready');
    } catch (e) {
      if (grantRequest.current !== request) return;
      setGrantStatus('failed');
      setGrants([]);
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  }, [botId, controller, zh]);

  const loadDeliverables = useCallback(async () => {
    if (!botId) return;
    try {
      const result = await controller.callCloudRpc<{ deliverables: BotDeliverable[] }>(
        'bot.deliverables.list', { bot_id: botId },
      );
      setDeliverables(Array.isArray(result?.deliverables) ? result.deliverables : []);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  }, [botId, controller]);

  // 员工自己设的提醒、产物与记忆变化时就地刷新（C2 session.event）。
  useEffect(() => {
    if (!open || !botId || collapsed) return;
    return controller.onSessionEvent((evt) => {
      if (evt.session_id !== bot?.session_id) return;
      if (tab === 'routines' && (evt.kind === 'reminder_set' || evt.kind === 'messages_cancelled' || evt.kind === 'approval_resolved')) void loadSchedules();
      if (tab === 'deliverables' && evt.kind === 'deliverable_added') void loadDeliverables();
    });
  }, [open, botId, bot?.session_id, tab, collapsed, controller, loadSchedules, loadDeliverables]);

  useEffect(() => {
    if (!open || !botId || collapsed) return;
    if (tab === 'deliverables') void loadDeliverables();
    if (tab === 'integrations') void loadGrants();
    if (tab === 'memory') void loadMemoriesAndFacts();
    if (tab === 'routines') void loadSchedules();
  }, [open, botId, tab, collapsed, appsRev, loadDeliverables, loadGrants, loadMemoriesAndFacts, loadSchedules]);

  if (!open || !bot) return null;

  const selectSection = (section: BotDetailTab | null) => {
    setCollapsed(section === null);
    if (section) {
      setStatusMsg(null);
      setErrMsg(null);
      setTab(section);
      onTabChange?.(section);
    }
  };
  const sectionProps = { active: collapsed ? null : tab, onSelect: selectSection };

  // 就地保存的通用入口：只发被改的字段，失败时把错误显示在右栏顶部
  const patchBot = async (patch: Omit<UpdateBotParams, 'bot_id'>, okMsg: string) => {
    setErrMsg(null);
    try {
      await onUpdateBot({ bot_id: bot.bot_id, ...patch });
      setStatusMsg(okMsg);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
  };

  const commitTools = () => {
    const list = toolsText.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    if (list.join(',') !== (bot.tools_allowlist ?? []).join(',')) void patchBot({ tools_allowlist: list }, '工具白名单已更新');
  };
  const commitRules = () => {
    const list = requireRulesText.split('\n').map((s) => s.trim()).filter(Boolean);
    if (list.join('\n') !== (bot.require_rules ?? []).join('\n')) void patchBot({ require_rules: list }, '必审规则已更新');
  };

  // 弹窗只改岗位职责
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      await onUpdateBot({ bot_id: bot.bot_id, instructions });
      setStatusMsg('岗位设定已保存');
      setSettingsOpen(false);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  // 每次打开弹窗都从当前同事重新取值，取消后的改动不会残留
  const openSettings = () => {
    setInstructions(bot.instructions || '');
    setErrMsg(null);
    setStatusMsg(null);
    setSettingsOpen(true);
  };

  const showSharing = async () => {
    try {
      const result = await controller.callCloudRpc<{ code: string; chat_messages?: number }>(
        'bot.share.get', { bot_id: bot.bot_id },
      );
      setShareCode(result?.code ?? '');
      setSharedChatCount(result?.chat_messages ?? 0);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const showBudget = async () => {
    try {
      const result = await controller.callCloudRpc<BotUsageSummary>('bot.usage.get', { bot_id: bot.bot_id });
      setUsageSummary(result);
      setDailyLimitInput(String(result.daily_token_limit ?? 0));
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const brief = (bot.instructions || '').trim().replace(/\s+/g, ' ');

  // 选中即保存：头像是单字段小改动，不必进设定弹窗
  const pickAvatar = async (em: string) => {
    setAvatarOpen(false);
    if (em === seaAvatar(bot)) return;
    setErrMsg(null);
    try {
      await onUpdateBot({ bot_id: bot.bot_id, avatar: em });
      setStatusMsg('头像已更新');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  // 失焦保存名字；空值或未变化则还原，不发请求
  const commitHeroName = async () => {
    const v = heroName.trim();
    if (!v || v === bot.name) return setHeroName(bot.name);
    setErrMsg(null);
    try {
      await onUpdateBot({ bot_id: bot.bot_id, name: v });
      setStatusMsg('名称已更新');
    } catch (err) {
      setHeroName(bot.name);
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };
  // 主工作区固定为持久云电脑（C2：bot.create / bot.update 不接受本机设备作主电脑）。
  const sandboxId = machineInfo?.machine?.sandbox_id;
  // 编号优先用实际的 sandbox_id，没创建时退回 machine_id
  const vmId = sandboxId || machineInfo?.machine_id || '';
  const runnerLabel = `持久云电脑${vmId ? ` · ${vmId}` : ''}`;

  // 状态：绿=在线，黄=休眠/启动中/等待连接，红=已终止，灰=未创建/未启用。
  const connected = cloud.connectionStatus === 'connected';
  const cloudRunnerOnline = connected && (machineInfo?.local_runners ?? []).some(
    (r) => r.runner_id === sandboxId || r.mode === 'vm' || r.mode === 'cloud_vm',
  );
  const machineStatus = machineInfo?.machine?.status;
  let runState: 'on' | 'wait' | 'off' | 'none' = 'none';
  let machineHint = '';
  if (!machineInfo) {
    machineHint = '持久云电脑：状态未知';
  } else if (!machineStatus) {
    machineHint = machineInfo?.pool_enabled ? '持久云电脑：按需创建' : '持久云电脑：未启用';
  } else if (machineStatus === 'ready') {
    runState = cloudRunnerOnline ? 'on' : 'wait';
    machineHint = cloudRunnerOnline ? '持久云电脑：运行中' : '持久云电脑：已启动，等待连接';
  } else if (machineStatus === 'stopped') {
    runState = 'wait'; machineHint = '持久云电脑：已休眠';
  } else if (machineStatus === 'provisioning') {
    runState = 'wait'; machineHint = '持久云电脑：启动中';
  } else {
    runState = 'off'; machineHint = '持久云电脑：已终止';
  }
  const machineDot = { on: 'bg-success', wait: 'bg-warning', off: 'bg-destructive', none: 'bg-muted-foreground/50' }[runState];

  const handleDeleteBot = async (force: boolean) => {
    setDismissal(null);
    setErrMsg(null);
    try {
      await onDeleteBot(bot.bot_id, force);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!force && (msg.includes('force=true') || msg.includes('currently working'))) setDismissal('force');
      else setErrMsg(msg);
    }
  };

  const handleSaveFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factKey.trim() || !factVal.trim()) return;
    setMemBusy(true);
    setErrMsg(null);
    try {
      await controller.callCloudRpc('user.facts.set', {
        key: factKey.trim(),
        value: factVal.trim(),
      });
      setFactKey('');
      setFactVal('');
      await loadMemoriesAndFacts();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setMemBusy(false);
    }
  };

  const handleDeleteFact = async (key: string) => {
    setErrMsg(null);
    try {
      await controller.callCloudRpc('user.facts.set', { key, value: '' });
      await loadMemoriesAndFacts();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  /** 取消员工收件箱里尚未触发的提醒（C2：queue.remove 取代 bot.wakeups.cancel）。 */
  const handleCancelReminder = async (inboxId: string) => {
    setErrMsg(null);
    try {
      await controller.callCloudRpc('queue.remove', {
        session_id: bot.session_id,
        inbox_id: inboxId,
      });
      await loadSchedules();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const saveGrant = async (g: BotGrantViewItem, enabled: boolean, perms: Record<string, string>) => {
    setGrantChange(null);
    setGrantBusy(true);
    setErrMsg(null);
    try {
      const result = await controller.callCloudRpc<{ ok: boolean }>('bot.grants.save', grantPayload(bot.bot_id, g, enabled, perms));
      if (!result?.ok) throw new Error(zh ? '尚未确认授权结果，请刷新后再查看。' : 'Access change unconfirmed. Refresh to check.');
      setGrants((prev) => prev.map((grant) => grant === g ? { ...grant, enabled, tool_perms: perms } : grant));
      if (onGrantsChanged) onGrantsChanged();
      else await loadGrants();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setGrantBusy(false);
    }
  };

  const handleLoadMcpTools = async (connId: string) => {
    setErrMsg(null);
    try {
      const res = await controller.callCloudRpc<{ tools: RemoteMcpToolItem[] }>(
        'ecosystem.connections.tools',
        { connection_id: connId, refresh: true },
      );
      setToolsByConn((prev) => ({
        ...prev,
        [connId]: Array.isArray(res?.tools) ? res.tools : [],
      }));
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  // 工具权限弹窗：连接 id → 打开；工具清单每次打开时刷新
  const openToolPerms = (connId: string) => {
    setToolPermsFor(connId);
    setOpenToolDescs(new Set());
    void handleLoadMcpTools(connId);
  };

  const toggleToolDesc = (name: string) =>
    setOpenToolDescs((prev) => {
      const next = new Set(prev);
      if (!next.delete(name)) next.add(name);
      return next;
    });

  /** 把某个工具的权限写回授权；mode 为 null 表示恢复默认（删除覆盖项）。 */
  const handleSetToolPerm = async (g: BotGrantViewItem, tool: string, mode: ToolMode | null) => {
    setErrMsg(null);
    const perms = { ...(g.tool_perms ?? {}) };
    if (mode === null) delete perms[tool];
    else perms[tool] = mode;
    await saveGrant(g, g.enabled, perms);
  };

  return (
    <>
    <aside
      data-slot="bot-detail-drawer"
      data-testid="bot-detail-drawer"
      className="flex h-full w-full min-w-0 shrink-0 flex-col border-l border-border bg-card text-card-foreground"
    >
      {/* 标题栏 */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
        <h2 className="m-0 text-lg font-semibold">{zh ? '同事详情' : 'Teammate details'}</h2>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label={zh ? '关闭同事详情' : 'Close teammate details'} title={zh ? '关闭' : 'Close'}>
          <X />
        </Button>
      </header>

      <div className="flex items-center gap-2 px-4 pt-2 pb-3">
        <Popover open={avatarOpen} onOpenChange={setAvatarOpen}>
          <PopoverTrigger
            render={<button type="button" />}
            aria-label={zh ? '更换头像' : 'Change avatar'}
            title={zh ? '更换头像' : 'Change avatar'}
            className="flex size-12 shrink-0 items-center justify-center rounded-md outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BotAvatar bot={bot} size={44} />
          </PopoverTrigger>
          <PopoverContent className="w-64 p-2">
            <BotAvatarPicker compact value={seaAvatar(bot)} onChange={(animal) => void pickAvatar(animal)} />
          </PopoverContent>
        </Popover>
        <div className="min-w-0 flex-1">
          <Input
            aria-label={zh ? '同事名称' : 'Teammate name'}
            title={zh ? '点击编辑同事名称' : 'Edit teammate name'}
            value={heroName}
            onChange={(e) => setHeroName(e.target.value)}
            onBlur={commitHeroName}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
              if (e.key === 'Escape') {
                setHeroName(bot.name);
                e.currentTarget.blur();
              }
            }}
            className="h-8 min-w-0 border-transparent bg-transparent px-1 text-base font-semibold hover:bg-muted focus-visible:bg-background md:text-base dark:bg-transparent"
          />
          <div className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
            {bot.is_primary && <Crown className="size-3 shrink-0 text-warning-subtle-foreground" aria-label={zh ? '首席同事' : 'Lead teammate'} />}
            <span className="max-w-1/2 shrink-0 truncate">{botRoleLabel(bot, zh)}</span>
            <span className="inline-flex min-w-0 items-center gap-1.5 text-2xs" title={`${runnerLabel} · ${machineHint}`}>
              <i className={cn('size-1.5 shrink-0 rounded-full', machineDot)} aria-hidden />
              <span className="truncate">{machineHint.replace('持久云电脑：', '云电脑 · ')}</span>
            </span>
          </div>
        </div>
      </div>

      <Tabs
        value={page}
        onValueChange={(value) => selectSection(value as BotDetailTab)}
        className="min-h-0 flex-1 gap-0"
      >
        <TabsList variant="line" aria-label={zh ? '同事详情' : 'Teammate details'} className="w-full shrink-0 border-b border-border px-2">
          {botDetailPages.map(({ label, english, sections: [id] }) => (
            <TabsTrigger key={id} value={id} className="px-0.5 text-sm after:bg-primary">
              {zh ? label : english}
            </TabsTrigger>
          ))}
        </TabsList>

        {(errMsg || statusMsg) && (
          <div className="space-y-2 px-4 pt-3">
            {errMsg && (
              <Alert variant="destructive">
                <AlertDescription className="[overflow-wrap:anywhere]">{errMsg}</AlertDescription>
              </Alert>
            )}
            {statusMsg && (
              <p role="status" className="m-0 rounded-lg bg-success/10 px-3 py-2 text-xs text-success">
                {statusMsg}
              </p>
            )}
          </div>
        )}

        <TabsContent ref={panelRef} key={page} value={page} className="min-h-0 overflow-y-auto text-xs">
          {page === 'settings' && (
            <>
              <DetailSection id="settings" label={zh ? '岗位设定' : 'Role settings'} {...sectionProps}>
                <div className="space-y-4">
                  <section className="space-y-2" aria-label={zh ? '岗位职责' : 'Role responsibilities'}>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="m-0 text-sm font-medium">{zh ? '岗位职责' : 'Role responsibilities'}</h3>
                      <Button type="button" size="xs" variant="ghost" onClick={openSettings}>
                        <SlidersHorizontal data-icon="inline-start" />
                        {zh ? '编辑设定' : 'Edit settings'}
                      </Button>
                    </div>
                    <p className={cn('m-0 line-clamp-4 text-xs leading-relaxed', brief ? 'text-foreground' : 'text-muted-foreground')}>
                      {brief || (zh ? '还没有填写岗位职责。点「编辑设定」告诉它负责什么、怎么做事。' : 'Choose Edit settings to describe this role.')}
                    </p>
                  </section>

                  <details className="space-y-3 border-y border-border/60 py-2">
                    <summary className="cursor-pointer text-foreground">{zh ? '工具范围与必审规则' : 'Tools and approval rules'}</summary>
                    <FieldGroup className="gap-3">
                      <Field>
                        <FieldLabel htmlFor="bd-tools">{zh ? '工具白名单' : 'Allowed tools'}</FieldLabel>
                        <Input
                          id="bd-tools"
                          value={toolsText}
                          onChange={(e) => setToolsText(e.target.value)}
                          onBlur={commitTools}
                          onKeyDown={blurOnEnter}
                          placeholder="Read, Glob, Grep, Bash, WebSearch"
                          autoComplete="off"
                          spellCheck={false}
                          className="font-mono text-xs"
                        />
                        <FieldDescription className="text-xs">{zh ? '逗号分隔，留空允许全部标准工具。' : 'Separate with commas. Leave empty to allow all standard tools.'}</FieldDescription>
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="bd-require">{zh ? '高危必审规则' : 'Mandatory approval rules'}</FieldLabel>
                        <textarea
                          id="bd-require"
                          value={requireRulesText}
                          onChange={(e) => setRequireRulesText(e.target.value)}
                          onBlur={commitRules}
                          rows={3}
                          placeholder="每行一条必审规则"
                          spellCheck={false}
                          className={cn(CONTROL, 'py-2 font-mono text-xs')}
                        />
                        <FieldDescription className="text-xs">{zh ? '每行一条正则表达式，匹配的操作会进入「待我处理」。点击别处自动保存。' : 'One regular expression per line. Matching actions require approval. Changes save on blur.'}</FieldDescription>
                      </Field>
                    </FieldGroup>
                  </details>

                  <Field orientation="horizontal" className="gap-2">
                    <input
                      id="bd-primary"
                      type="checkbox"
                      checked={bot.is_primary}
                      onChange={(e) => void patchBot({ is_primary: e.target.checked }, e.target.checked ? '已设为首席总助' : '已取消首席总助')}
                    />
                    <FieldLabel htmlFor="bd-primary" className="font-normal">
                      {zh ? '设为首席总助，负责协调其他同事' : 'Assign as lead to coordinate other teammates'}
                    </FieldLabel>
                  </Field>

                  <div className="flex items-center justify-between gap-2">
                    {canDelete ? (
                      <Button type="button" size="sm" variant="destructive-subtle" onClick={() => setDismissal('ask')}>
                        <Trash2 data-icon="inline-start" />
                        {zh ? '解散同事' : 'Dismiss teammate'}
                      </Button>
                    ) : (
                      <span className="text-2xs text-muted-foreground">{zh ? '至少保留一位同事' : 'Keep at least one teammate'}</span>
                    )}
                  </div>
                </div>
              </DetailSection>
              <DetailSection id="routines" label={zh ? '巡检与提醒' : 'Routines and reminders'} {...sectionProps}>
                <div className="space-y-5">
                  {/* 例行工作与定时任务（bot_schedules） */}
                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="m-0 text-sm font-medium text-foreground">
                        {zh ? '例行与定时任务' : 'Scheduled routines'} ({schedules.length})
                      </h3>
                    </div>
                    {schedules.length === 0 ? (
                      <p className="text-muted-foreground">
                        {zh ? '暂未配置定时任务。' : 'No scheduled routines yet.'}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {schedules.map((sc) => {
                          const scheduleDesc = sc.cron_expr
                            ? `Cron · ${sc.cron_expr}`
                            : sc.interval_minutes
                              ? (zh ? `每 ${sc.interval_minutes} 分钟` : `Every ${sc.interval_minutes} min`)
                              : (zh ? '仅执行一次' : 'One time');
                          const doneOnce = !sc.enabled && !!sc.once_at_ms && sc.last_status === 'triggered';
                          return (
                            <div
                              key={sc.schedule_id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-2"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium text-foreground">{sc.name}</div>
                                <div className="truncate text-2xs text-muted-foreground">
                                  {scheduleDesc}
                                  {sc.enabled && sc.next_run_ms > 0 ? ` · ${new Date(sc.next_run_ms).toLocaleString()}` : ''}
                                </div>
                              </div>
                              <span className={sc.enabled ? 'shrink-0 text-2xs text-link' : 'shrink-0 text-2xs text-muted-foreground'}>
                                {sc.enabled ? (zh ? '已启用' : 'Active') : doneOnce ? (zh ? '已完成' : 'Completed') : (zh ? '已停用' : 'Inactive')}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* 员工给自己设的提醒（收件箱里未到期的 reminder） */}
                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="m-0 text-sm font-medium text-foreground">
                        {zh ? '待触发的提醒' : 'Upcoming reminders'} ({reminders.length})
                      </h3>
                    </div>
                    {reminders.length === 0 ? (
                      <p className="text-muted-foreground">
                        {zh ? '当前没有待触发的提醒。' : 'No upcoming reminders.'}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {reminders.map((r) => (
                          <div
                            key={r.inbox_id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-2"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-foreground">
                                {r.promise_to === 'user' ? (zh ? '答应你的提醒' : 'Reminder for you') : (zh ? '自我提醒' : 'Personal reminder')}
                              </div>
                              <div className="truncate text-2xs text-muted-foreground">
                                {r.note || (zh ? '无备注' : 'No note')} · {new Date(r.deliver_at_ms).toLocaleString()}
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmRemoval({
                                title: zh ? '取消提醒？' : 'Cancel reminder?',
                                description: [r.note, new Date(r.deliver_at_ms).toLocaleString()].filter(Boolean).join(' · '),
                                action: () => handleCancelReminder(r.inbox_id),
                              })}
                            >
                              {zh ? '取消' : 'Cancel'}
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    <Button type="button" size="sm" variant="outline" onClick={() => onOpenRoutines?.()}>
                      <CalendarClock />
                      {zh ? '管理例行工作' : 'Manage routines'}
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => {
                      const { currentSessionId, messages } = useStore.getState();
                      const last = currentSessionId === bot.session_id
                        ? [...messages].reverse().find((msg) => msg.role === 'user' && msg.content?.trim())
                        : undefined;
                      const task = routineFromMessage(last?.content ?? '', zh);
                      if (!task) {
                        setStatusMsg(zh ? '先发一条消息给这位同事，再从对话中提炼任务。' : 'Send a request to this teammate first.');
                        return;
                      }
                      onOpenRoutines?.({ botId: bot.bot_id, title: zh ? '例行巡检' : 'Routine check', task });
                    }}>
                      <Sparkles />
                      {zh ? '从当前对话提炼' : 'Use last request'}
                    </Button>
                  </div>
                </div>
              </DetailSection>
              <details className="space-y-2 border-b border-border/60 px-4 py-3" onToggle={(e) => {
                if (e.currentTarget.open) void showSharing();
              }}>
                <summary className="cursor-pointer text-sm font-medium">{zh ? '分享与导出岗位' : 'Share and export'}</summary>
                <div className="space-y-2 border-t border-border pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <Share2 className="size-3.5 text-primary" />
                      <span className="font-medium text-foreground">岗位分享</span>
                      {shareCode ? (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono font-semibold text-primary">
                          {shareCode}
                        </span>
                      ) : (
                        <span className="text-2xs text-muted-foreground">未发布</span>
                      )}
                      {shareCode && sharedChatCount > 0 && (
                        <span className="rounded bg-success/10 px-1.5 py-0.5 text-2xs text-success">
                          含 {sharedChatCount} 条对话
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {shareCode && (
                        <>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              void navigator.clipboard.writeText(shareCode);
                              setStatusMsg(`已复制分享码 ${shareCode}`);
                            }}
                          >
                            <Copy data-icon="inline-start" />
                            复制
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            onClick={() => setConfirmRemoval({
                              title: zh ? '撤销分享码？' : 'Revoke share code?',
                              description: zh ? `「${bot.name}」的分享码将立即失效。` : `The share code for ${bot.name} will stop working immediately.`,
                              action: async () => {
                                await controller.callCloudRpc('bot.share.revoke', { bot_id: bot.bot_id });
                                setShareCode('');
                                setSharedChatCount(0);
                                setStatusMsg(zh ? '已撤销分享码' : 'Share code revoked');
                              },
                            })}
                          >
                            撤销
                          </Button>
                        </>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          setErrMsg(null);
                          try {
                            const pickedIds = Object.entries(selectedMsgIds)
                              .filter(([, checked]) => checked)
                              .map(([id]) => id);
                            const res = await controller.callCloudRpc<{
                              code: string;
                              chat_messages?: number;
                            }>('bot.share.publish', {
                              bot_id: bot.bot_id,
                              ...(chatPickerOpen && pickedIds.length > 0
                                ? { message_ids: pickedIds }
                                : {}),
                            });
                            setShareCode(res.code);
                            setSharedChatCount(res.chat_messages ?? 0);
                            setStatusMsg(
                              res.chat_messages
                                ? `已发布分享码 ${res.code}（附带 ${res.chat_messages} 条脱敏聊天记录）`
                                : `已发布岗位分享码：${res.code}`,
                            );
                          } catch (err) {
                            setErrMsg(err instanceof Error ? err.message : String(err));
                          }
                        }}
                      >
                        {shareCode ? '更新快照' : '生成分享码'}
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      onClick={async () => {
                        const nextOpen = !chatPickerOpen;
                        setChatPickerOpen(nextOpen);
                        if (nextOpen) {
                          try {
                            const res = await controller.callCloudRpc<{
                              sessions: BotSharedChatSession[];
                            }>('bot.chats.list', { bot_id: bot.bot_id });
                            const msgs = (res?.sessions ?? []).flatMap((s) => s.messages ?? []);
                            setSelectableMsgs(msgs);
                            setSelectedMsgIds({});
                          } catch (err) {
                            setErrMsg(err instanceof Error ? err.message : String(err));
                          }
                        }
                      }}
                    >
                      <FileText data-icon="inline-start" />
                      {chatPickerOpen
                        ? '收起分享聊天记录勾选'
                        : '勾选附带聊天记录（用于分享码或导出 JSON）'}
                    </Button>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={async () => {
                          setErrMsg(null);
                          try {
                            const pickedIds = Object.entries(selectedMsgIds)
                              .filter(([, checked]) => checked)
                              .map(([id]) => id);
                            const res = await controller.callCloudRpc<{ raw_json: string }>(
                              'bot.spec.export',
                              {
                                bot_id: bot.bot_id,
                                include_memories: true,
                                ...(chatPickerOpen && pickedIds.length > 0
                                  ? { include_chats: true, message_ids: pickedIds }
                                  : {}),
                              },
                            );
                            const blob = new Blob([res.raw_json], { type: 'application/json' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${bot.name || 'bot'}.botspec.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                            setStatusMsg(
                              chatPickerOpen && pickedIds.length > 0
                                ? `已导出含 ${pickedIds.length} 条对话的岗位包 JSON`
                                : '已导出声明式岗位包 JSON',
                            );
                          } catch (err) {
                            setErrMsg(err instanceof Error ? err.message : String(err));
                          }
                        }}
                      >
                        <Download data-icon="inline-start" />
                        导出岗位包 (.json)
                      </Button>
                    </div>
                  </div>

                  {chatPickerOpen && (
                    <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-border bg-background p-2">
                      {selectableMsgs.length === 0 ? (
                        <div className="py-2 text-center text-2xs text-muted-foreground">
                          当前会话暂无可分享的聊天记录
                        </div>
                      ) : (
                        selectableMsgs.map((m, idx) => {
                          const key = m.id || `msg-${idx}`;
                          return (
                            <label
                              key={key}
                              className="flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 text-2xs hover:bg-muted/50"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(m.id && selectedMsgIds[m.id])}
                                onChange={(e) => {
                                  if (!m.id) return;
                                  setSelectedMsgIds((prev) => ({
                                    ...prev,
                                    [m.id!]: e.target.checked,
                                  }));
                                }}
                                className="mt-0.5"
                              />
                              <span className="min-w-0 flex-1">
                                <strong className="mr-1 text-foreground">
                                  {m.role === 'user' ? '用户:' : `${bot.name}:`}
                                </strong>
                                <span className="line-clamp-2 text-muted-foreground">
                                  {m.content}
                                </span>
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </details>
              <details className="space-y-2 border-b border-border/60 px-4 py-3" onToggle={(e) => {
                if (e.currentTarget.open) void showBudget();
              }}>
                <summary className="cursor-pointer text-sm font-medium">{zh ? '用量与预算' : 'Usage and budget'}</summary>
              {/* G3: Per-Bot Token Usage & Daily Circuit Breaker */}
              <section className="space-y-2.5 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 text-sm font-medium text-foreground">
                    用量与每日预算
                  </h3>
                  {usageSummary?.budget_exceeded && (
                    <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-2xs font-medium text-destructive">
                      已达上限
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0 py-1">
                    <div className="text-2xs text-muted-foreground">今日累计消耗 ({usageSummary?.today_turns ?? 0} 轮)</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-foreground">
                      {(usageSummary?.today_total_tokens ?? 0).toLocaleString()} tok
                    </div>
                    <div className="mt-0.5 font-mono text-2xs text-muted-foreground">
                      入 {(usageSummary?.today_input_tokens ?? 0).toLocaleString()} · 出{' '}
                      {(usageSummary?.today_output_tokens ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="min-w-0 py-1">
                    <div className="text-2xs text-muted-foreground">近 7 日累计消耗</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-foreground">
                      {(usageSummary?.total_tokens_7d ?? 0).toLocaleString()} tok
                    </div>
                    <div className="mt-0.5 text-2xs text-muted-foreground">
                      {usageSummary?.daily_token_limit
                        ? `上限 ${usageSummary.daily_token_limit.toLocaleString()}/日`
                        : '当前不限单日额度'}
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBudgetBusy(true);
                    setErrMsg(null);
                    try {
                      const limitVal = Math.max(0, Number.parseInt(dailyLimitInput, 10) || 0);
                      const updated = await controller.callCloudRpc<BotUsageSummary>(
                        'bot.usage.set_limit',
                        {
                          bot_id: bot.bot_id,
                          daily_token_limit: limitVal,
                        },
                      );
                      setUsageSummary(updated);
                      setStatusMsg(
                        limitVal > 0
                          ? `已设置每日用量上限：${limitVal.toLocaleString()} tokens`
                          : '已解除单日 Token 预算上限',
                      );
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : String(err));
                    } finally {
                      setBudgetBusy(false);
                    }
                  }}
                  className="space-y-2"
                >
                  <label className="block text-2xs text-muted-foreground">
                    每日 Token 上限，填 0 表示不限额。
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label="每日 Token 上限"
                      type="number"
                      min={0}
                      step={10000}
                      value={dailyLimitInput}
                      onChange={(e) => setDailyLimitInput(e.target.value)}
                      className="flex-1 font-mono"
                    />
                    <Button type="submit" size="sm" variant="secondary" disabled={budgetBusy}>
                      保存上限
                    </Button>
                  </div>
                </form>
              </section>
              </details>
            </>
          )}
          {page === 'integrations' && (
            <>
              <DetailSection id="integrations" label={zh ? '同事授权' : 'App permissions'} {...sectionProps}>
                <div className="space-y-4">
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="m-0 text-sm font-medium text-foreground">
                        {zh ? '已授权的应用' : 'Authorized apps'}
                        {grantStatus === 'ready' && ` (${grants.filter((g) => g.enabled).length}/${grants.length})`}
                      </h3>
                      <Button type="button" variant="link" size="xs" className="text-sm text-link" onClick={() => onOpenApps?.()}>
                        {zh ? '管理应用连接' : 'Manage connections'}
                      </Button>
                    </div>
                    <p className="rounded-lg bg-primary/10 px-3 py-2.5 text-sm leading-relaxed">
                      {zh ? `这里只修改 ${bot.name} 的应用权限，不影响其他同事或你的账号连接。`
                        : `Only ${bot.name}’s permissions change. Other teammates and account connections stay the same.`}
                    </p>

                    {grantStatus === 'failed' ? (
                      <Button type="button" variant="outline" size="sm" onClick={() => { setErrMsg(null); void loadGrants(); }}>
                        {zh ? '重新读取同事授权' : 'Retry loading permissions'}
                      </Button>
                    ) : grantStatus === 'loading' && grants.length === 0 ? (
                      <p className="text-muted-foreground">{zh ? '正在读取授权…' : 'Loading permissions…'}</p>
                    ) : grants.length === 0 ? (
                      <p className="leading-relaxed text-muted-foreground">
                        {zh ? `还没有连接任何应用。请先完成账号连接，再选择是否授权给 ${bot.name}。`
                          : `Connect an account before granting ${bot.name} access.`}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {grants.map((g) => {
                          const c = g.connection;
                          const ok = c.status === 'ok';
                          const canSetTools = c.kind === 'mcp_http';
                          return (
                            <div
                              key={c.connection_id}
                              data-slot="bot-app-row"
                              className="flex items-center gap-2.5 border-b border-border/60 py-2 last:border-0"
                            >
                              <AppMark name={c.name} slug={c.slug} />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-base font-medium text-foreground">{c.name}</div>
                                {!ok && (
                                  <div className="truncate text-xs text-destructive">{zh ? '连接已失效，请在「应用连接」里重新连接' : 'Expired. Reconnect in App connections.'}</div>
                                )}
                              </div>
                              {canSetTools && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="xs"
                                  disabled={!g.enabled}
                                  title={g.enabled ? undefined : (zh ? '先授权这个应用' : 'Grant access first')}
                                  onClick={() => openToolPerms(c.connection_id)}
                                >
                                  <SlidersHorizontal data-icon="inline-start" />
                                  {zh ? '工具权限' : 'Tool permissions'}
                                </Button>
                              )}
                              <SwitchControl
                                checked={g.enabled}
                                disabled={grantBusy || grantStatus !== 'ready' || (!ok && !g.enabled)}
                                slot="bot-app-grant-switch"
                                label={`${g.enabled ? (zh ? '取消授权' : 'Revoke access to') : (zh ? '授权' : 'Grant access to')} ${c.name}`}
                                onToggle={() => setGrantChange(g)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                  <EmployeeAuthorizations key={bot.bot_id} controller={controller} botId={bot.bot_id} grants={grants} />
                  {isFeishuConcierge(bot) && (
                    <FeishuConciergeSection controller={controller} onStatus={setStatusMsg} onError={setErrMsg} />
                  )}
                  {grants.some((g) => g.connection.slug === 'coder' && g.enabled) && (
                    <CoderWorkspacesSection bot={bot} controller={controller} onStatus={setStatusMsg} onError={setErrMsg} />
                  )}
                </div>
              </DetailSection>
              <DetailSection id="skills" label={zh ? '技能' : 'Skills'} {...sectionProps}>
                <BotDetailSkillsSection
                  bot={bot}
                  controller={controller}
                  onStatus={setStatusMsg}
                  onError={setErrMsg}
                />
              </DetailSection>
              <DetailSection id="memory" label={zh ? '记忆' : 'Memory'} {...sectionProps}>
                <div className="space-y-5">
                  <BotMemoryScopeSection
                    bot={bot}
                    controller={controller}
                    onStatus={setStatusMsg}
                    onError={setErrMsg}
                  />

                  {/* Shared User Facts */}
                  <section className="space-y-2 border-t border-border pt-4">
                    <div className="flex items-center justify-between">
                      <h3 className="m-0 text-sm font-medium text-foreground">
                        跨同事共享画像 ({facts.length})
                      </h3>
                      <span className="text-2xs text-muted-foreground">所有 AI 同事共享</span>
                    </div>
                    <form onSubmit={handleSaveFact} className="grid grid-cols-[1fr_1.3fr_auto] gap-1.5">
                      <Input
                        aria-label="画像键"
                        value={factKey}
                        onChange={(e) => setFactKey(e.target.value)}
                        placeholder="键（如 timezone）"
                        autoComplete="off"
                        spellCheck={false}
                        className="font-mono"
                      />
                      <Input
                        aria-label="画像值"
                        value={factVal}
                        onChange={(e) => setFactVal(e.target.value)}
                        placeholder="值（如 Asia/Shanghai）"
                        autoComplete="off"
                      />
                      <Button type="submit" variant="secondary" disabled={memBusy}>
                        保存
                      </Button>
                    </form>

                    <div className="space-y-1">
                      {facts.map((f) => (
                        <div
                          key={f.key}
                          className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono font-semibold text-foreground">{f.key}</span>
                            <span className="mx-1.5 text-muted-foreground">=</span>
                            <span className="text-muted-foreground">{f.value}</span>
                          </div>
                          <Button type="button" variant="ghost" size="icon-xs" aria-label={`删除 ${f.key}`} title="删除" onClick={() => setConfirmRemoval({
                            title: zh ? '删除共享信息？' : 'Remove shared information?',
                            description: zh ? `所有同事都将失去「${f.key}」这条共享信息。` : `All teammates will lose access to “${f.key}”.`,
                            action: () => handleDeleteFact(f.key),
                          })}>
                            <Trash2 />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              </DetailSection>
            </>
          )}
          {page === 'deliverables' && (
            <div className="space-y-4 px-4 py-3">
              <section className="space-y-2" aria-label="云电脑">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 text-sm font-medium">云电脑</h3>
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title={runnerLabel}>
                    <i className={cn('size-1.5 rounded-full', machineDot)} aria-hidden />
                    {machineHint.replace(/^[^：]+：/, '')}
                  </span>
                </div>
                {vmId && <p className="m-0 truncate font-mono text-2xs text-muted-foreground" title={vmId}>{vmId}</p>}
                <div className="flex flex-wrap gap-2">
                  {machineStatus === 'stopped' && onWakeMachine && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={wakeBusy || !connected}
                      onClick={async () => {
                        setWakeBusy(true);
                        setErrMsg(null);
                        try {
                          await onWakeMachine();
                        } catch (error) {
                          setErrMsg(error instanceof Error ? error.message : String(error));
                        } finally {
                          setWakeBusy(false);
                        }
                      }}
                    >
                      {wakeBusy ? '唤醒中…' : '唤醒'}
                    </Button>
                  )}
                  {onOpenTakeover && (
                    <Button type="button" variant="outline" size="sm" onClick={onOpenTakeover} disabled={!connected}>
                      <Monitor data-icon="inline-start" />
                      打开云桌面
                    </Button>
                  )}
                  {onOpenFiles && (
                    <Button type="button" variant="outline" size="sm" onClick={onOpenFiles} disabled={!connected}>
                      <FolderOpen data-icon="inline-start" />
                      浏览文件
                    </Button>
                  )}
                </div>
              </section>

              <section className="space-y-2 border-t border-border pt-3">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 text-sm font-medium text-foreground">
                    交付物 ({deliverables.length})
                  </h3>
                </div>
                {deliverables.length === 0 ? (
                  <p className="leading-relaxed text-muted-foreground">
                    {bot.name} 提交的文件和链接会显示在这里。
                  </p>
                ) : (
                  <div className="space-y-2">
                    {deliverables.map((d) => {
                      return (
                        <div
                          key={d.deliverable_id}
                          className="space-y-1 border-b border-border/60 py-2 last:border-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                              <DeliverableIcon item={d} size={14} />
                              <span className="truncate">{d.name}</span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <DeliverableActions item={d} controller={controller} />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                aria-label={`移除 ${d.name}`}
                                title="移除记录"
                                onClick={() => setConfirmRemoval({
                                  title: zh ? '移除交付记录？' : 'Remove this delivery record?',
                                  description: zh ? `将从交付物列表中移除「${d.name || d.target_ref}」。` : `Remove “${d.name || d.target_ref}” from deliverables.`,
                                  action: async () => {
                                    await controller.callCloudRpc('bot.deliverables.delete', {
                                      bot_id: bot.bot_id, deliverable_id: d.deliverable_id,
                                    });
                                    await loadDeliverables();
                                  },
                                })}
                              >
                                <Trash2 />
                              </Button>
                            </div>
                          </div>
                          <div className="truncate font-mono text-2xs text-muted-foreground">
                            {d.target_ref}
                          </div>
                          {d.note && <p className="m-0 text-2xs text-foreground/85">{d.note}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Upload reference files to the employee workspace. */}
              <section className="grid grid-cols-1 gap-3 border-t border-border pt-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-foreground">上传文件到云工作区</div>
                    <div className="text-xs text-muted-foreground">
                      自动写入 <span className="font-mono">/workspace/uploads/</span>（上限 10 MB）
                    </div>
                  </div>
                  <Button variant="outline" size="sm" disabled={uploadBusy} onClick={() => uploadRef.current?.click()}>
                    <Upload data-icon="inline-start" />
                    {uploadBusy ? '上传中…' : '选择文件'}
                  </Button>
                  <input
                      ref={uploadRef}
                      type="file"
                      disabled={uploadBusy}
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        if (f.size > 10 * 1024 * 1024) {
                          setErrMsg('文件不能超过 10 MB');
                          return;
                        }
                        setUploadBusy(true);
                        setErrMsg(null);
                        try {
                          const buf = await f.arrayBuffer();
                          let binary = '';
                          const bytes = new Uint8Array(buf);
                          for (let i = 0; i < bytes.length; i += 1) {
                            binary += String.fromCharCode(bytes[i]);
                          }
                          const b64 = window.btoa(binary);
                          const res = await controller.callCloudRpc<{ path: string }>(
                            'workspace.upload_file',
                            {
                              bot_id: bot.bot_id,
                              file_name: f.name,
                              content_base64: b64,
                            },
                          );
                          setStatusMsg(`已上传至 /workspace/${res.path}`);
                        } catch (err) {
                          setErrMsg(err instanceof Error ? err.message : String(err));
                        } finally {
                          setUploadBusy(false);
                        }
                      }}
                    />
                </div>

              </section>

            </div>
          )}
        </TabsContent>
      </Tabs>
    </aside>
    {confirmRemoval && (
      <ConfirmAction
        title={confirmRemoval.title}
        description={confirmRemoval.description}
        confirmLabel={zh ? '确认' : 'Confirm'}
        onClose={() => setConfirmRemoval(null)}
        onConfirm={() => {
          setConfirmRemoval(null);
          void confirmRemoval.action().catch((e) => setErrMsg(e instanceof Error ? e.message : String(e)));
        }}
      />
    )}
    {dismissal && (
      <ConfirmAction
        title={dismissal === 'force' ? (zh ? '中止任务并解散同事？' : 'Stop work and dismiss teammate?') : (zh ? '解散同事？' : 'Dismiss teammate?')}
        description={dismissal === 'force'
          ? (zh ? `「${bot.name}」正在工作。继续将强制中止任务，并删除这位同事及其专属会话。`
            : `Stop ${bot.name}’s current task and delete this teammate and their conversation.`)
          : (zh ? `将删除「${bot.name}」及其专属会话记录。` : `Delete ${bot.name} and their conversation.`)}
        confirmLabel={dismissal === 'force' ? (zh ? '中止并解散' : 'Stop and dismiss') : (zh ? '解散同事' : 'Dismiss teammate')}
        onClose={() => setDismissal(null)}
        onConfirm={() => void handleDeleteBot(dismissal === 'force')}
      />
    )}
    {grantChange && (
      <ConfirmAction
        {...grantConfirmation(bot, grantChange, zh)}
        onClose={() => setGrantChange(null)}
        onConfirm={() => void saveGrant(grantChange, !grantChange.enabled, grantChange.tool_perms ?? {})}
      />
    )}
    {(() => {
      // 始终取最新的授权：每次改权限后 loadGrants 会刷新 grants，弹窗不保留副本
      const permGrant = toolPermsFor ? grants.find((g) => g.connection.connection_id === toolPermsFor) : undefined;
      const permTools = toolPermsFor ? toolsByConn[toolPermsFor] : undefined;
      return (
        <Dialog open={!!permGrant} onOpenChange={(o) => { if (!o) setToolPermsFor(null); }}>
          {/* flex 列 + 固定最大高度：标题固定，只有列表滚动；工具很多时也不会撑出弹窗 */}
          <DialogContent
            data-slot="tool-perm-dialog"
            className="flex max-h-[min(86dvh,44rem)] flex-col gap-3 overflow-hidden sm:max-w-2xl"
          >
            <DialogHeader className="shrink-0 pr-8">
              <DialogTitle className="text-base">{permGrant?.connection.name} 的工具权限</DialogTitle>
              {/* 弹窗标题只用于无障碍描述，不显示说明文字 */}
              <DialogDescription className="sr-only">
                设置 {bot.name} 调用每个工具时是直接执行、先询问，还是禁止。
              </DialogDescription>
            </DialogHeader>
            {errMsg && (
              <Alert variant="destructive" className="shrink-0">
                <AlertDescription className="[overflow-wrap:anywhere]">{errMsg}</AlertDescription>
              </Alert>
            )}
            {permTools && permTools.length > 0 && (
              // 汇总：和列表里的颜色一一对应，先看总体再逐个调
              <div data-slot="tool-perm-summary" className="flex shrink-0 items-center gap-4 text-sm">
                {TOOL_MODES.map(({ mode, label, bar, text }) => {
                  const n = permTools.filter(
                    (t) => ((permGrant?.tool_perms?.[t.name] as ToolMode | undefined) ?? defaultToolMode(t.read_only)) === mode,
                  ).length;
                  return (
                    <span key={mode} className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <i className={cn('size-2 rounded-full', bar)} aria-hidden />
                      {label}
                      <b className={cn('font-semibold tabular-nums', n > 0 ? text : 'text-muted-foreground')}>{n}</b>
                    </span>
                  );
                })}
              </div>
            )}
            <div
              data-slot="tool-perm-list"
              className="-mx-1 min-h-0 flex-1 space-y-1.5 overflow-x-hidden overflow-y-auto overscroll-contain px-1"
            >
              {!permTools ? (
                <p className="m-0 py-8 text-center text-sm text-muted-foreground">正在读取工具清单…</p>
              ) : permTools.length === 0 ? (
                <p className="m-0 rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                  这个应用没有提供可调用的工具。
                </p>
              ) : (
                permTools.map((t) => {
                  const fallback = defaultToolMode(t.read_only);
                  const explicit = permGrant?.tool_perms?.[t.name] as ToolMode | undefined;
                  const current = explicit ?? fallback;
                  const currentMeta = TOOL_MODES.find((m) => m.mode === current)!;
                  const descOpen = openToolDescs.has(t.name);
                  const descId = `tool-desc-${toolPermsFor}-${t.name}`;
                  return (
                    <div
                      key={t.name}
                      data-slot="tool-perm-row"
                      data-mode={current}
                      className="relative overflow-hidden rounded-xl border border-border bg-background"
                    >
                      {/* 左侧状态条：不靠读文字也能扫出哪些放行、哪些要问、哪些禁止 */}
                      <i className={cn('absolute inset-y-0 left-0 w-1', currentMeta.bar)} aria-hidden />
                      <div className="flex items-center gap-3 py-2 pr-3 pl-4">
                        {/* 整块信息区是按钮：点一下展开 / 收起完整描述 */}
                        <button
                          type="button"
                          data-slot="tool-perm-info"
                          aria-expanded={descOpen}
                          aria-controls={descId}
                          onClick={() => toggleToolDesc(t.name)}
                          className="-my-1 -ml-1 flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-1 py-1 text-left outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ChevronRight
                            aria-hidden
                            className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', descOpen && 'rotate-90')}
                          />
                          <span className="min-w-0 truncate font-mono text-sm font-medium text-foreground">{t.name}</span>
                          {/* 只读是常态，不标；只有会修改数据的才提示，列表更安静 */}
                          {!t.read_only && (
                            <span className="shrink-0 rounded bg-warning/10 px-1.5 text-xs text-warning">会修改数据</span>
                          )}
                        </button>
                        <div role="radiogroup" aria-label={`${t.name} 的权限`} className="flex shrink-0 rounded-lg bg-muted p-0.5">
                          {TOOL_MODES.map(({ mode, label, on }) => (
                            <button
                              key={mode}
                              type="button"
                              disabled={grantBusy || grantStatus !== 'ready'}
                              role="radio"
                              aria-checked={current === mode}
                              data-mode={mode}
                              // 选回默认值就删除覆盖项，之后默认策略变化时仍然跟随
                              onClick={() => permGrant && void handleSetToolPerm(permGrant, t.name, mode === fallback ? null : mode)}
                              className={cn(
                                'cursor-pointer rounded-md border-0 px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                                current === mode ? on : 'bg-transparent text-muted-foreground hover:text-foreground',
                              )}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      {descOpen && (
                        <div
                          id={descId}
                          data-slot="tool-perm-desc"
                          className="border-t border-border/60 py-2 pr-4 pl-[2.375rem] text-sm leading-relaxed break-words whitespace-pre-wrap text-secondary-foreground"
                        >
                          {t.description?.trim() || <span className="text-muted-foreground">这个工具没有提供描述。</span>}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </DialogContent>
        </Dialog>
      );
    })()}
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
      <DialogContent className="max-h-[88vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>{zh ? '编辑设定' : 'Edit settings'}</DialogTitle>
          <DialogDescription>告诉 {bot.name} 负责什么、怎么做事、产出什么。保存后立即生效。</DialogDescription>
        </DialogHeader>
        <form id="bot-settings-form" onSubmit={handleSaveSettings} className="min-h-0 space-y-3 overflow-y-auto pr-1 pb-1">
          {errMsg && (
            <Alert variant="destructive">
              <AlertDescription className="[overflow-wrap:anywhere]">{errMsg}</AlertDescription>
            </Alert>
          )}
          <Field>
            <FieldLabel htmlFor="bd-instructions" className="sr-only">
              岗位职责说明
            </FieldLabel>
            <textarea
              id="bd-instructions"
              autoFocus
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={12}
              placeholder="负责什么、怎么做事、产出什么"
              className={cn(CONTROL, 'py-2 leading-relaxed')}
            />
            <FieldDescription className="text-xs">{instructions.trim().length} 字</FieldDescription>
          </Field>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={() => setSettingsOpen(false)}>
            {zh ? '取消' : 'Cancel'}
          </Button>
          <Button type="submit" form="bot-settings-form" disabled={saving || instructions === (bot.instructions || '')}>
            {saving ? '保存中…' : '保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
