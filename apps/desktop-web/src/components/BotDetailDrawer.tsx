import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GitPullRequest,
  Play,
  Plus,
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
import { Tabs, TabsList, TabsTrigger } from '@vbot/ui/components/tabs';
import { SwitchControl } from '@vbot/ui/components/MgmtPanel';
import { BrandIcon, modelBrand } from '@vbot/ui/components/modelBrand';
import { useStore } from '@vbot/ui/store/useStore';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type {
  BotDeliverable,
  BotGrantViewItem,
  BotSchedule,
  BotSharedChatMsg,
  BotSharedChatSession,
  BotSummary,
  BotUsageSummary,
  BotWakeup,
  DeliverableContentInfo,
  MachineStatusInfo,
  RemoteMcpToolItem,
  UpdateBotParams,
  UserFact,
} from '../botClient.ts';
import { BotDetailSkillsSection } from './BotDetailSkillsSection.tsx';
import { CoderWorkspacesSection } from './CoderWorkspacesSection.tsx';
import { FeishuConciergeSection, isFeishuConcierge } from './FeishuConciergeSection.tsx';
import { BotMemoryScopeSection } from './BotMemoryScopeSection.tsx';
import { getRustDesktopController } from '../rustDesktopBridge.ts';

const noopSubscribe = () => () => {};

export type BotDetailTab =
  | 'settings'
  | 'skills'
  | 'deliverables'
  | 'integrations'
  | 'memory'
  | 'routines';

interface BotDetailDrawerProps {
  open: boolean;
  bot: BotSummary | null;
  initialTab?: BotDetailTab;
  controller: CloudBotBridgeController;
  machineInfo: MachineStatusInfo | null;
  onWakeMachine?: () => Promise<void>;
  /** 打开全局「连接应用」弹窗（添加、重新连接、删除应用）。 */
  onOpenApps?: () => void;
  /** 连接应用弹窗里的变动计数，变化时重新拉取授权列表。 */
  appsRev?: number;
  canDelete: boolean;
  onClose: () => void;
  onUpdateBot: (input: UpdateBotParams) => Promise<BotSummary>;
  onDeleteBot: (botId: string, force?: boolean) => Promise<void>;
}

const AVATAR_OPTIONS = ['👑', '🛠️', '🔍', '📡', '🤖', '⚡', '🧭', '📊'];

const DRAWER_TABS: Array<{ id: BotDetailTab; label: string }> = [
  { id: 'settings', label: '设定' },
  { id: 'skills', label: '技能' },
  { id: 'deliverables', label: '产物' },
  { id: 'integrations', label: '应用' },
  { id: 'memory', label: '记忆' },
  { id: 'routines', label: '巡检' },
];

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
  controller,
  machineInfo,
  onWakeMachine,
  onOpenApps,
  appsRev = 0,
  canDelete,
  onClose,
  onUpdateBot,
  onDeleteBot,
}: BotDetailDrawerProps) {
  const [tab, setTab] = useState<BotDetailTab>(initialTab);
  const [wakeBusy, setWakeBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [heroName, setHeroName] = useState('');
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const providerCatalog = useStore((s) => s.providerCatalog);
  const modelProvider = providerCatalog?.providers[0];
  const modelProviderId = modelProvider?.id ?? '';
  const defaultModel = controller.getEffectiveDefaultModel();
  const modelChoices = controller.getSelectableModels();
  const supportsVision = (m: string) => modelProvider?.modelCapabilities?.[m]?.supportsVision ?? modelProvider?.supportsVision === true;
  useEffect(() => {
    setHeroName(bot?.name ?? '');
  }, [bot?.name]);
  // 在线判断和对话底栏 RunnerSwitcher 用同一份数据（runner.list / 本机 bot 快照），两边才不会不一致。
  const rust = getRustDesktopController();
  const cloud = useSyncExternalStore(
    (cb) => controller.subscribe(cb),
    () => controller.getSnapshot(),
  );
  const localBot = useSyncExternalStore(
    rust ? (cb) => rust.subscribe(cb) : noopSubscribe,
    () => rust?.getSnapshot().localBot ?? null,
  );

  // Settings form state：名称、头像、首席在头部和设定页就地保存；只有岗位职责走弹窗
  const [model, setModel] = useState('');
  const shownModel = model.trim() || defaultModel;
  const [runnerId, setRunnerId] = useState('');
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

  // Schedules & Wakeups state
  const [schedules, setSchedules] = useState<BotSchedule[]>([]);
  const [wakeups, setWakeups] = useState<BotWakeup[]>([]);
  const [schedName, setSchedName] = useState('');
  const [schedMode, setSchedMode] = useState<'interval' | 'cron'>('interval');
  const [schedInterval, setSchedInterval] = useState('30');
  const [schedCron, setSchedCron] = useState('*/30 * * * *');
  const [schedPrompt, setSchedPrompt] = useState('');
  const [schedBusy, setSchedBusy] = useState(false);

  // M3: App Connections & Per-Bot Grants state
  const [grants, setGrants] = useState<BotGrantViewItem[]>([]);
  const [toolsByConn, setToolsByConn] = useState<Record<string, RemoteMcpToolItem[]>>({});
  const [toolPermsFor, setToolPermsFor] = useState<string | null>(null);
  // 工具权限弹窗里已展开描述的工具名；换应用或关闭弹窗时清空
  const [openToolDescs, setOpenToolDescs] = useState<ReadonlySet<string>>(new Set());

  // M5 + M6: Deliverables, Per-Bot Token Budget, Upload, Preview & Share Code state
  const [deliverables, setDeliverables] = useState<BotDeliverable[]>([]);
  const [usageSummary, setUsageSummary] = useState<BotUsageSummary | null>(null);
  const [dailyLimitInput, setDailyLimitInput] = useState('0');
  const [budgetBusy, setBudgetBusy] = useState(false);
  const [previewDeliv, setPreviewDeliv] = useState<DeliverableContentInfo | null>(null);
  const [shareCode, setShareCode] = useState('');
  const [sharedChatCount, setSharedChatCount] = useState(0);
  const [chatPickerOpen, setChatPickerOpen] = useState(false);
  const [selectableMsgs, setSelectableMsgs] = useState<BotSharedChatMsg[]>([]);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Record<string, boolean>>({});
  const [uploadBusy, setUploadBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!bot) return;
    setModel(bot.model || '');
    setRunnerId(bot.runner_id || '');
    setToolsText((bot.tools_allowlist ?? []).join(', '));
    setRequireRulesText((bot.require_rules ?? []).join('\n'));
    setStatusMsg(null);
    setErrMsg(null);
  }, [bot]);

  const loadMemoriesAndFacts = useCallback(async () => {
    if (!bot) return;
    try {
      const factRes = await controller.callCloudRpc<{ facts: UserFact[] }>('user.facts.list', {});
      setFacts(Array.isArray(factRes?.facts) ? factRes.facts : []);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  }, [bot, controller]);

  const loadSchedules = useCallback(async () => {
    if (!bot) return;
    try {
      const res = await controller.callCloudRpc<{
        schedules: BotSchedule[];
        wakeups: BotWakeup[];
      }>('bot.schedules.list', { bot_id: bot.bot_id });
      setSchedules(Array.isArray(res?.schedules) ? res.schedules : []);
      setWakeups(Array.isArray(res?.wakeups) ? res.wakeups : []);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  }, [bot, controller]);

  const loadGrants = useCallback(async () => {
    if (!bot) return;
    try {
      const res = await controller.callCloudRpc<{ grants: BotGrantViewItem[] }>('bot.grants.list', {
        bot_id: bot.bot_id,
      });
      setGrants(Array.isArray(res?.grants) ? res.grants : []);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  }, [bot, controller]);

  const loadDeliverablesAndUsage = useCallback(async () => {
    if (!bot) return;
    try {
      const [delivRes, usageRes, shareRes] = await Promise.all([
        controller.callCloudRpc<{ deliverables: BotDeliverable[] }>('bot.deliverables.list', {
          bot_id: bot.bot_id,
        }),
        controller.callCloudRpc<BotUsageSummary>('bot.usage.get', {
          bot_id: bot.bot_id,
        }),
        controller
          .callCloudRpc<{ code: string; chat_messages?: number }>('bot.share.get', {
            bot_id: bot.bot_id,
          })
          .catch(() => ({ code: '', chat_messages: 0 })),
      ]);
      setDeliverables(Array.isArray(delivRes?.deliverables) ? delivRes.deliverables : []);
      if (usageRes) {
        setUsageSummary(usageRes);
        setDailyLimitInput(String(usageRes.daily_token_limit ?? 0));
      }
      setShareCode(shareRes?.code ?? '');
      setSharedChatCount(shareRes?.chat_messages ?? 0);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  }, [bot, controller]);

  useEffect(() => {
    if (!open || !bot) return;
    if (tab === 'deliverables') void loadDeliverablesAndUsage();
    if (tab === 'integrations') void loadGrants();
    if (tab === 'memory') void loadMemoriesAndFacts();
    if (tab === 'routines') void loadSchedules();
  }, [open, bot, tab, appsRev, loadDeliverablesAndUsage, loadGrants, loadMemoriesAndFacts, loadSchedules]);

  if (!open || !bot) return null;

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

  const pickModel = (value: string) => {
    setModelOpen(false);
    setModel(value);
    if (value !== (bot.model || '')) void patchBot({ model: value }, '模型已更新');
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

  const handleExport = async () => {
    setErrMsg(null);
    try {
      const res = await controller.callCloudRpc<{ raw_json: string }>('bot.spec.export', { bot_id: bot.bot_id, include_memories: true });
      const url = URL.createObjectURL(new Blob([res.raw_json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${bot.name || 'bot'}.botspec.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('已导出声明式岗位包（vcoderbot.grok/1 JSON）');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const brief = (bot.instructions || '').trim().replace(/\s+/g, ' ');

  // 选中即保存：头像是单字段小改动，不必进设定弹窗
  const pickAvatar = async (em: string) => {
    setAvatarOpen(false);
    if (em === (bot.avatar || '🤖')) return;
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
  // 服务端保存时会把 auto:machine 换成云电脑的 sandbox_id，云电脑自己也会作为 cloud_vm runner 上线；
  // 这两类都归到「持久云电脑」一项，下拉里只留真正的本机。
  const sandboxId = machineInfo?.machine?.sandbox_id;
  // 编号优先用实际的 sandbox_id，没创建时退回 machine_id
  const vmId = sandboxId || machineInfo?.machine_id || '';
  const isCloudRunner = (r: { runner_id: string; mode: string }) =>
    r.mode === 'vm' || r.mode === 'cloud_vm' || (!!sandboxId && r.runner_id === sandboxId);
  const localRunners = (machineInfo?.local_runners ?? []).filter((r) => !isCloudRunner(r));
  const currentRunner =
    !runnerId || runnerId === 'auto:machine' || (!!sandboxId && runnerId === sandboxId) ||
    (machineInfo?.local_runners ?? []).some((r) => r.runner_id === runnerId && isCloudRunner(r))
      ? 'auto:machine'
      : runnerId;
  const localRunner = localRunners.find((r) => r.runner_id === bot.runner_id);
  const runnerLabel = currentRunner === 'auto:machine' ? `持久云电脑${vmId ? ` · ${vmId}` : ''}` : localRunner ? `本机 · ${localRunner.hostname}` : bot.runner_id;

  // 状态跟随「当前运行位置」：绿=在线，黄=休眠/启动中/等待连接，红=已终止/离线，灰=未创建/未启用。
  const connected = cloud.connectionStatus === 'connected';
  const cloudRunnerOnline = connected && cloud.runners.some((r) => r.runner_id === sandboxId || r.mode === 'vm' || r.mode === 'cloud_vm');
  const machineStatus = machineInfo?.machine?.status;
  let runState: 'on' | 'wait' | 'off' | 'none' = 'none';
  let machineHint = '';
  if (currentRunner !== 'auto:machine') {
    const online = connected && (localBot?.runner_id === currentRunner ? localBot.bot_enabled && localBot.connected_to_cloud : cloud.runners.some((r) => r.runner_id === currentRunner));
    runState = online ? 'on' : 'off';
    machineHint = online ? '本机：运行中' : '本机：离线';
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

  const handleDeleteBot = async () => {
    if (!window.confirm(`确定解散同事「${bot.name}」及其专属会话记录吗？`)) return;
    setErrMsg(null);
    try {
      await onDeleteBot(bot.bot_id, false);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('force=true') || msg.includes('currently working')) {
        if (window.confirm(`「${bot.name}」当前正在执行任务，是否强制中止并解散？`)) {
          await onDeleteBot(bot.bot_id, true);
          onClose();
        }
      } else {
        setErrMsg(msg);
      }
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

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedPrompt.trim()) {
      setErrMsg('请填写巡检或定时任务指令');
      return;
    }
    setSchedBusy(true);
    setErrMsg(null);
    try {
      const payload: Record<string, unknown> = {
        bot_id: bot.bot_id,
        name: schedName.trim() || '例行巡检',
        prompt: schedPrompt.trim(),
        enabled: true,
      };
      if (schedMode === 'cron') {
        payload.cron_expr = schedCron.trim();
      } else {
        payload.interval_minutes = Math.max(3, Number.parseInt(schedInterval, 10) || 30);
      }
      await controller.callCloudRpc('bot.schedules.save', payload);
      setSchedName('');
      setSchedPrompt('');
      await loadSchedules();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSchedBusy(false);
    }
  };

  const handleToggleSchedule = async (sc: BotSchedule) => {
    setErrMsg(null);
    try {
      await controller.callCloudRpc('bot.schedules.save', {
        schedule_id: sc.schedule_id,
        bot_id: bot.bot_id,
        name: sc.name,
        cron_expr: sc.cron_expr,
        interval_minutes: sc.interval_minutes,
        once_at_ms: sc.once_at_ms,
        prompt: sc.prompt,
        enabled: !sc.enabled,
      });
      await loadSchedules();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    setErrMsg(null);
    try {
      await controller.callCloudRpc('bot.schedules.delete', {
        bot_id: bot.bot_id,
        schedule_id: scheduleId,
      });
      await loadSchedules();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCancelWakeup = async (wakeupId: string) => {
    setErrMsg(null);
    try {
      await controller.callCloudRpc('bot.wakeups.cancel', {
        bot_id: bot.bot_id,
        wakeup_id: wakeupId,
      });
      await loadSchedules();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleGrant = async (g: BotGrantViewItem) => {
    setErrMsg(null);
    try {
      await controller.callCloudRpc('bot.grants.save', {
        bot_id: bot.bot_id,
        connection_id: g.connection.connection_id,
        enabled: !g.enabled,
        tool_perms: g.tool_perms ?? {},
      });
      await loadGrants();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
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
    try {
      await controller.callCloudRpc('bot.grants.save', {
        bot_id: bot.bot_id,
        connection_id: g.connection.connection_id,
        enabled: g.enabled,
        tool_perms: perms,
      });
      await loadGrants();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
    <aside
      data-slot="bot-detail-drawer"
      data-testid="bot-detail-drawer"
      className="flex h-full w-96 shrink-0 flex-col border-l border-border bg-card text-card-foreground"
    >
      {/* 标题栏 */}
      <header className="flex items-center justify-between gap-2 px-4 pt-3">
        <h2 className="m-0 text-sm font-semibold">同事档案</h2>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="关闭同事档案" title="关闭">
          <X />
        </Button>
      </header>

      {/* Hero：居中大头像，名字就地编辑（失焦或回车保存，Esc 还原） */}
      <div className="flex flex-col items-center gap-1 px-4 pt-2 pb-3 text-center">
        <Popover open={avatarOpen} onOpenChange={setAvatarOpen}>
          <PopoverTrigger
            render={<button type="button" />}
            aria-label="更换头像"
            title="更换头像"
            className="flex size-16 items-center justify-center rounded-2xl bg-muted text-4xl outline-none transition-shadow hover:ring-3 hover:ring-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {bot.avatar || '🤖'}
          </PopoverTrigger>
          <PopoverContent className="w-auto p-2">
            <div role="radiogroup" aria-label="头像" className="grid grid-cols-4 gap-1.5">
              {AVATAR_OPTIONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  role="radio"
                  aria-checked={(bot.avatar || '🤖') === em}
                  onClick={() => void pickAvatar(em)}
                  className={cn(
                    'size-9 rounded-lg border text-lg outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50',
                    (bot.avatar || '🤖') === em ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-muted',
                  )}
                >
                  {em}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <Input
          aria-label="同事名称"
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
          // md:text-lg 必须写：Input 自带 md:text-sm，只写 text-lg 在桌面宽度下会被它盖掉
          className="mt-2 h-9 max-w-64 border-transparent bg-transparent px-2 text-center text-lg font-semibold hover:bg-muted focus-visible:bg-background md:text-lg dark:bg-transparent"
        />
        {bot.is_primary && (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-warning/10 px-1.5 py-0.5 text-2xs font-medium text-warning">
            <Crown className="size-2.5" /> 总助
          </span>
        )}
        <div className="inline-flex items-center gap-1.5 text-2xs text-muted-foreground" title={machineHint}>
          <i className={cn('size-1.5 shrink-0 rounded-full', machineDot)} aria-hidden />
          {runnerLabel}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as BotDetailTab)} className="gap-0 px-4 pb-1">
        <TabsList className="w-full">
          {DRAWER_TABS.map(({ id, label }) => (
            <TabsTrigger key={id} value={id} className="text-xs">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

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

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 text-xs">
        {tab === 'settings' && (
          <div className="space-y-4">
            <section className="space-y-3 rounded-xl border border-border bg-muted/20 p-3" aria-label="运行">
              <div className="flex items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-medium">运行</h3>
                {machineInfo && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title={machineHint}>
                    <i className={cn('size-2 rounded-full', machineDot)} aria-hidden />
                    {machineHint.replace(/^[^：]+：/, '')}
                    {machineInfo.machine?.status === 'stopped' && onWakeMachine && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={wakeBusy}
                        onClick={() => {
                          setWakeBusy(true);
                          void onWakeMachine().finally(() => setWakeBusy(false));
                        }}
                      >
                        {wakeBusy ? '唤醒中…' : '唤醒'}
                      </Button>
                    )}
                  </span>
                )}
              </div>
              <FieldGroup className="gap-3">
                <Field>
                  <FieldLabel htmlFor="bd-runner">运行位置</FieldLabel>
                  <select
                    id="bd-runner"
                    value={currentRunner}
                    onChange={(e) => {
                      setRunnerId(e.target.value);
                      void patchBot({ runner_id: e.target.value }, '运行位置已更新');
                    }}
                    className={cn(CONTROL, 'h-8 py-0')}
                  >
                    <option value="auto:machine">☁️ 持久云电脑{vmId ? ` · ${vmId}` : ''}</option>
                    {localRunners.map((r) => (
                      <option key={r.runner_id} value={r.runner_id}>
                        💻 本机 · {r.hostname}
                        {r.workspace_root ? `（${r.workspace_root.replace(/^\\\\\?\\/, '')}）` : ''}
                      </option>
                    ))}
                    {/* 当前值不在上面任何一项里（例如离线的 runner）：保留一项，避免下拉显示空白 */}
                    {!['auto:machine', ...localRunners.map((r) => r.runner_id)].includes(currentRunner) && (
                      <option value={currentRunner}>{runnerLabel}（当前，不可用）</option>
                    )}
                  </select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="bd-model">模型</FieldLabel>
                  <Popover open={modelOpen} onOpenChange={setModelOpen}>
                    <PopoverTrigger
                      id="bd-model"
                      render={<button type="button" />}
                      className="flex h-9 w-full items-center gap-2 rounded-lg border border-input bg-transparent px-2.5 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <BrandIcon brand={modelBrand(modelProviderId, shownModel)} size={15} />
                      <span className="min-w-0 flex-1 truncate font-mono text-xs">{model.trim() ? model.trim() : `默认 · ${defaultModel}`}</span>
                      {supportsVision(shownModel) && <span className="shrink-0 text-xs text-muted-foreground">多模态</span>}
                      <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                    </PopoverTrigger>
                    <PopoverContent align="start" className="max-h-72 w-(--anchor-width) min-w-64 overflow-y-auto p-1">
                      {['', ...modelChoices].map((m) => {
                        const name = m || defaultModel;
                        const selected = model.trim() === m;
                        return (
                          <button
                            key={m || '__default'}
                            type="button"
                            onClick={() => pickModel(m)}
                            className={cn(
                              'flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:bg-accent',
                              selected && 'bg-accent',
                            )}
                          >
                            <BrandIcon brand={modelBrand(modelProviderId, name)} size={15} />
                            <span className="min-w-0 flex-1 truncate font-mono text-xs">{m ? m : `默认 · ${name}`}</span>
                            {supportsVision(name) && <span className="shrink-0 text-xs text-muted-foreground">多模态</span>}
                            {selected && <Check className="size-3.5 shrink-0 text-primary" />}
                          </button>
                        );
                      })}
                    </PopoverContent>
                  </Popover>
                </Field>
              </FieldGroup>
            </section>

            <section className="space-y-3 rounded-xl border border-border bg-muted/20 p-3" aria-label="设定">
              <div className="flex items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-medium">设定</h3>
                <Button type="button" size="sm" variant="outline" onClick={openSettings}>
                  <SlidersHorizontal data-icon="inline-start" />
                  编辑设定
                </Button>
              </div>
              <p className={cn('m-0 line-clamp-4 text-xs leading-relaxed', brief ? 'text-foreground' : 'text-muted-foreground')}>
                {brief || '还没有填写岗位职责。点「编辑设定」告诉它负责什么、怎么做事。'}
              </p>
            </section>

            <section className="space-y-3 rounded-xl border border-border bg-muted/20 p-3" aria-label="权限">
              <h3 className="m-0 text-sm font-medium">权限</h3>
              <FieldGroup className="gap-3">
                <Field>
                  <FieldLabel htmlFor="bd-tools">工具白名单</FieldLabel>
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
                  <FieldDescription className="text-xs">逗号分隔，留空允许全部标准工具。</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="bd-require">高危必审规则</FieldLabel>
                  <textarea
                    id="bd-require"
                    value={requireRulesText}
                    onChange={(e) => setRequireRulesText(e.target.value)}
                    onBlur={commitRules}
                    rows={3}
                    placeholder={'git\\s+push\nrm\\s+-rf'}
                    spellCheck={false}
                    className={cn(CONTROL, 'py-2 font-mono text-xs')}
                  />
                  <FieldDescription className="text-xs">正则，每行一条；命中后进入待我处理收件箱。点别处即保存。</FieldDescription>
                </Field>
              </FieldGroup>
            </section>

            <Field orientation="horizontal" className="rounded-xl border border-border bg-muted/20 px-3 py-2.5">
              <input
                id="bd-primary"
                type="checkbox"
                checked={bot.is_primary}
                onChange={(e) => void patchBot({ is_primary: e.target.checked }, e.target.checked ? '已设为首席总助' : '已取消首席总助')}
              />
              <FieldLabel htmlFor="bd-primary" className="font-normal">
                设为首席总助（置顶并承担统一调度）
              </FieldLabel>
            </Field>

            <div className="flex items-center justify-between gap-2">
              {canDelete ? (
                <Button type="button" size="sm" variant="destructive-subtle" onClick={handleDeleteBot}>
                  <Trash2 data-icon="inline-start" />
                  解散同事
                </Button>
              ) : (
                <span className="text-2xs text-muted-foreground">至少保留一位同事</span>
              )}
              <Button type="button" size="sm" variant="ghost" onClick={() => void handleExport()}>
                <Download data-icon="inline-start" />
                导出岗位包
              </Button>
            </div>
          </div>
        )}

        {tab === 'skills' && (
          <BotDetailSkillsSection
            bot={bot}
            controller={controller}
            onStatus={setStatusMsg}
            onError={setErrMsg}
          />
        )}

        {tab === 'deliverables' && (
          <div className="space-y-5">
            {/* M6: Upload reference files to `/workspace/uploads/` & `XXXX-XXXX` Share Code */}
            <section className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-muted/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-foreground">上传文件到云工作区</div>
                  <div className="text-xs text-muted-foreground">
                    自动写入 <span className="font-mono">/workspace/uploads/</span>（上限 10 MB）
                  </div>
                </div>
                <Button variant="outline" size="sm" disabled={uploadBusy} render={<label className="cursor-pointer" />}>
                  <Upload data-icon="inline-start" />
                  {uploadBusy ? '上传中…' : '选择文件'}
                  <input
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
                </Button>
              </div>

              <div className="space-y-2 border-t border-border pt-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <Share2 className="size-3.5 text-primary" />
                    <span className="font-medium text-foreground">岗位与对话分享：</span>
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
                          onClick={async () => {
                            await controller.callCloudRpc('bot.share.revoke', { bot_id: bot.bot_id });
                            setShareCode('');
                            setSharedChatCount(0);
                            setStatusMsg('已撤销分享码');
                          }}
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
                          const initSel: Record<string, boolean> = {};
                          for (const m of msgs) {
                            if (m.id) initSel[m.id] = true;
                          }
                          setSelectedMsgIds(initSel);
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
                          const res = await controller.callCloudRpc<{
                            filename: string;
                            markdown: string;
                          }>('session.export_markdown', { session_id: bot.session_id });
                          const blob = new Blob([res.markdown], {
                            type: 'text/markdown;charset=utf-8',
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = res.filename || `${bot.name || 'chat'}.md`;
                          a.click();
                          URL.revokeObjectURL(url);
                          setStatusMsg(`已导出会话 Markdown：${res.filename}`);
                        } catch (err) {
                          setErrMsg(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      <Download data-icon="inline-start" />
                      导出会话 (.md)
                    </Button>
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
            </section>

            {/* G1: First-class Deliverables */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-sm font-medium text-foreground">
                  正式交付物与 PR 成果 ({deliverables.length})
                </h3>
                <span className="text-2xs text-muted-foreground">与底层工具日志分层</span>
              </div>
              {deliverables.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-3 text-center text-muted-foreground">
                  暂无交付物。同事可通过 deliver_file 登记报告/脚本，或通过 swe_propose_pr 自动沉淀 PR 链接。
                </p>
              ) : (
                <div className="space-y-2">
                  {deliverables.map((d) => {
                    const isPR = d.kind === 'pr' || d.target_ref.startsWith('http');
                    return (
                      <div
                        key={d.deliverable_id}
                        className="space-y-1 rounded-xl border border-border bg-background p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                            {isPR ? (
                              <GitPullRequest className="size-3.5 shrink-0 text-primary" />
                            ) : (
                              <FileText className="size-3.5 shrink-0 text-primary" />
                            )}
                            <span className="truncate">{d.name}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {d.kind === 'file' && !d.target_ref.startsWith('http') && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                aria-label={`预览或下载 ${d.name}`}
                                title="安全在线预览或下载文件"
                                onClick={async () => {
                                  setErrMsg(null);
                                  try {
                                    const content =
                                      await controller.callCloudRpc<DeliverableContentInfo>(
                                        'bot.deliverables.content',
                                        { deliverable_id: d.deliverable_id },
                                      );
                                    if (content.inline_safe && content.text !== undefined) {
                                      setPreviewDeliv(content);
                                    } else {
                                      const raw = window.atob(content.content_base64);
                                      const arr = new Uint8Array(raw.length);
                                      for (let i = 0; i < raw.length; i += 1) {
                                        arr[i] = raw.charCodeAt(i);
                                      }
                                      const blob = new Blob([arr], {
                                        type: 'application/octet-stream',
                                      });
                                      const url = URL.createObjectURL(blob);
                                      const a = document.createElement('a');
                                      a.href = url;
                                      a.download = content.name || 'deliverable';
                                      a.click();
                                      URL.revokeObjectURL(url);
                                    }
                                  } catch (err) {
                                    setErrMsg(err instanceof Error ? err.message : String(err));
                                  }
                                }}
                              >
                                <Eye />
                              </Button>
                            )}
                            {d.target_ref.startsWith('http') && (
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                aria-label={`打开 ${d.name} 的外部链接`}
                                title="打开外部链接"
                                render={<a href={d.target_ref} target="_blank" rel="noreferrer" />}
                              >
                                <ExternalLink />
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              aria-label={`移除 ${d.name}`}
                              title="移除记录"
                              onClick={async () => {
                                await controller.callCloudRpc('bot.deliverables.delete', {
                                  bot_id: bot.bot_id,
                                  deliverable_id: d.deliverable_id,
                                });
                                await loadDeliverablesAndUsage();
                              }}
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
              {previewDeliv && (
                <div className="space-y-1.5 rounded-xl border border-primary/35 bg-muted/30 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      预览：{previewDeliv.name} ({previewDeliv.size} B)
                    </span>
                    <Button type="button" variant="ghost" size="xs" onClick={() => setPreviewDeliv(null)}>
                      关闭
                    </Button>
                  </div>
                  <pre className="m-0 max-h-56 overflow-auto rounded-lg bg-background p-2.5 font-mono text-2xs whitespace-pre-wrap text-foreground">
                    {previewDeliv.text}
                  </pre>
                </div>
              )}
            </section>

            {/* G3: Per-Bot Token Usage & Daily Circuit Breaker */}
            <section className="space-y-2.5 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-sm font-medium text-foreground">
                  单同事 Token 账单与日预算熔断
                </h3>
                {usageSummary?.budget_exceeded && (
                  <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-2xs font-medium text-destructive">
                    已触发熔断
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-border bg-background p-2.5">
                  <div className="text-2xs text-muted-foreground">今日累计消耗 ({usageSummary?.today_turns ?? 0} 轮)</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-foreground">
                    {(usageSummary?.today_total_tokens ?? 0).toLocaleString()} tok
                  </div>
                  <div className="mt-0.5 font-mono text-2xs text-muted-foreground">
                    入 {(usageSummary?.today_input_tokens ?? 0).toLocaleString()} · 出{' '}
                    {(usageSummary?.today_output_tokens ?? 0).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-background p-2.5">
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
                        ? `已设置单日预算熔断上限：${limitVal.toLocaleString()} tokens`
                        : '已解除单日 Token 预算上限',
                    );
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : String(err));
                  } finally {
                    setBudgetBusy(false);
                  }
                }}
                className="space-y-2 rounded-xl border border-border bg-muted/20 p-3"
              >
                <label className="block text-2xs text-muted-foreground">
                  每日 Token 预算熔断上限（设为 0 表示不限制，防止后台 Routine 异常空烧配额）
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    aria-label="每日 Token 预算熔断上限"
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
          </div>
        )}

        {tab === 'memory' && (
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
                    <Button type="button" variant="ghost" size="icon-xs" aria-label={`删除 ${f.key}`} title="删除" onClick={() => handleDeleteFact(f.key)}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === 'routines' && (
          <div className="space-y-5">
            {/* Active Self-Wakeups */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-sm font-medium text-foreground">
                  挂起中的自唤醒预约 ({wakeups.length}/5)
                </h3>
                <span className="text-2xs text-muted-foreground">wait_for 触发器</span>
              </div>
              {wakeups.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-2.5 text-center text-muted-foreground">
                  当前无挂起的定时器或后台进程退出监听。
                </p>
              ) : (
                <div className="space-y-1.5">
                  {wakeups.map((w) => (
                    <div
                      key={w.wakeup_id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-foreground">
                          {w.event_kind === 'process_exit'
                            ? `监听进程 ${w.target_id || ''}（防休眠保护）`
                            : '定时自唤醒'}
                        </div>
                        <div className="truncate text-2xs text-muted-foreground">
                          {w.note || '无备注'} · 截止 {new Date(w.deadline_ms).toLocaleTimeString()}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleCancelWakeup(w.wakeup_id)}
                      >
                        取消
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Scheduled Routines */}
            <section className="space-y-2.5 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-sm font-medium text-foreground">
                  例行巡检与定时任务 ({schedules.length})
                </h3>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    const msgs = useStore.getState().messages;
                    const lastUserMsg = [...msgs]
                      .reverse()
                      .find((m) => m.role === 'user' && typeof m.content === 'string' && m.content.trim());
                    const seed = lastUserMsg?.content?.trim() ?? '';
                    if (!seed) {
                      setStatusMsg('当前会话暂无历史提问，可先 1-on-1 手动跑通一次再提炼');
                      return;
                    }
                    setSchedName('对话提炼例行任务');
                    setSchedPrompt(
                      `${seed}\n\n（例行执行规则：若检查发现一切正常无新增异常，请调用 no_update 静默收尾不打扰；若有重要变化请简明汇报。）`,
                    );
                    setStatusMsg('已从最近对话提炼草稿！保存后建议先点击「试跑」验证一次。');
                  }}
                >
                  <Sparkles data-icon="inline-start" />
                  从当前对话提炼
                </Button>
              </div>

              <form
                onSubmit={handleCreateSchedule}
                className="space-y-2 rounded-xl border border-border bg-muted/20 p-3"
              >
                <div className="grid grid-cols-2 gap-1.5">
                  <Input
                    aria-label="任务名"
                    value={schedName}
                    onChange={(e) => setSchedName(e.target.value)}
                    placeholder="任务名（如 CI 巡检）"
                    autoComplete="off"
                  />
                  <select
                    aria-label="调度方式"
                    value={schedMode}
                    onChange={(e) => setSchedMode(e.target.value as 'interval' | 'cron')}
                    className={cn(CONTROL, 'h-8 py-0')}
                  >
                    <option value="interval">按分钟间隔 (≥3m)</option>
                    <option value="cron">5 段 Cron 表达式</option>
                  </select>
                </div>

                {schedMode === 'interval' ? (
                  <label className="flex items-center gap-2 text-muted-foreground">
                    每隔
                    <Input
                      type="number"
                      min={3}
                      aria-label="间隔分钟数"
                      value={schedInterval}
                      onChange={(e) => setSchedInterval(e.target.value)}
                      className="w-20 font-mono"
                    />
                    分钟唤醒一次
                  </label>
                ) : (
                  <Input
                    aria-label="Cron 表达式"
                    value={schedCron}
                    onChange={(e) => setSchedCron(e.target.value)}
                    placeholder="*/15 * * * * （最小间隔 3 分钟）"
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono"
                  />
                )}

                <textarea
                  aria-label="巡检指令"
                  value={schedPrompt}
                  onChange={(e) => setSchedPrompt(e.target.value)}
                  rows={3}
                  placeholder="巡检指令（若无异常，同事会自动调用 no_update 静默结束，不打扰你）"
                  className={cn(CONTROL, 'py-2 leading-relaxed')}
                />

                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={schedBusy}>
                    <Plus data-icon="inline-start" />
                    添加例行任务
                  </Button>
                </div>
              </form>

              <div className="space-y-1.5">
                {schedules.map((sc) => (
                  <div
                    key={sc.schedule_id}
                    className="space-y-1 rounded-lg border border-border bg-background p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-medium text-foreground">
                        <span>{sc.name}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                          {sc.cron_expr || `每 ${sc.interval_minutes}m`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="xs"
                          variant="secondary"
                          title="立即试跑一次（Dry Run）验证无误后再开启周期调度"
                          onClick={async () => {
                            setErrMsg(null);
                            try {
                              await controller.callCloudRpc('bot.schedules.run_now', {
                                bot_id: bot.bot_id,
                                schedule_id: sc.schedule_id,
                              });
                              setStatusMsg(`已触发「${sc.name}」立即试跑（Dry Run），可在主对话查看过程`);
                            } catch (err) {
                              setErrMsg(err instanceof Error ? err.message : String(err));
                            }
                          }}
                        >
                          <Play data-icon="inline-start" />
                          试跑
                        </Button>
                        <Button
                          type="button"
                          role="switch"
                          size="xs"
                          variant={sc.enabled ? 'success-subtle' : 'secondary'}
                          aria-checked={sc.enabled}
                          onClick={() => handleToggleSchedule(sc)}
                        >
                          {sc.enabled ? '已启用' : '已暂停'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`删除 ${sc.name}`}
                          title="删除"
                          onClick={() => handleDeleteSchedule(sc.schedule_id)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                    <p className="m-0 line-clamp-2 text-muted-foreground">{sc.prompt}</p>
                    {sc.enabled && sc.next_run_ms > 0 && (
                      <div className="text-2xs text-muted-foreground">
                        下次运行：{new Date(sc.next_run_ms).toLocaleString()}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === 'integrations' && (
          <div className="space-y-4">
            {isFeishuConcierge(bot) && (
              <FeishuConciergeSection controller={controller} onStatus={setStatusMsg} onError={setErrMsg} />
            )}
            {grants.some((g) => g.connection.slug === 'coder' && g.enabled) && (
              <CoderWorkspacesSection bot={bot} controller={controller} onStatus={setStatusMsg} onError={setErrMsg} />
            )}
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-medium text-foreground">
                  已授权的应用 ({grants.filter((g) => g.enabled).length}/{grants.length})
                </h3>
                <Button type="button" variant="link" size="xs" onClick={() => onOpenApps?.()}>
                  连接更多应用
                </Button>
              </div>

              {grants.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-3 text-center text-muted-foreground">
                  还没有连接任何应用。先在「连接应用」里连接，再回来授权给 {bot.name}。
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
                        className="flex items-center gap-2.5 rounded-xl border border-border bg-background p-2.5"
                      >
                        <i
                          className={cn('size-2.5 shrink-0 rounded-full', !ok ? 'bg-destructive' : g.enabled ? 'bg-success' : 'bg-muted-foreground/40')}
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-foreground">{c.name}</div>
                          {/* 只在连接失效时给出文字：这是需要用户去处理的问题；正常状态由圆点颜色和开关表达 */}
                          {!ok && (
                            <div className="truncate text-xs text-destructive">连接已失效，请在「连接应用」里重新连接</div>
                          )}
                        </div>
                        {canSetTools && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={!g.enabled}
                            title={g.enabled ? undefined : '先授权这个应用'}
                            onClick={() => openToolPerms(c.connection_id)}
                          >
                            <SlidersHorizontal data-icon="inline-start" />
                            工具权限
                          </Button>
                        )}
                        <SwitchControl
                          checked={g.enabled}
                          disabled={!ok && !g.enabled}
                          slot="bot-app-grant-switch"
                          label={`${g.enabled ? '取消授权' : '授权'} ${c.name}`}
                          onToggle={() => void handleToggleGrant(g)}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </aside>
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
          <DialogTitle>编辑设定</DialogTitle>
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
            取消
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
