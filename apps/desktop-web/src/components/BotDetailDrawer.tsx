import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ChevronRight,
  Crown,
  FolderOpen,
  FolderSearch,
  LoaderCircle,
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
import { FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { Popover, PopoverContent, PopoverTrigger } from '@vbot/ui/components/popover';
import { DeliverableActions, DeliverableIcon, deliverableAction } from './DeliverableFile';
import { deliverableHost } from './deliverablePreview';
import { AppMark } from './AppMark';
import { ConfirmAction } from './ConfirmAction';
import { connectionIssue, effectiveToolMode, grantConfirmation, grantPayload, withToolMode } from './appPermissions.ts';
import type { RoutineSeed } from './routines.ts';
import { BotAvatar, BotAvatarPicker } from './BotAvatar.tsx';
import { botRoleLabel, seaAvatar } from './botIdentity.ts';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@vbot/ui/components/collapsible';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@vbot/ui/components/tabs';
import { SwitchControl } from '@vbot/ui/components/SwitchControl';
import { MarkdownContent } from '@vbot/ui/components/MarkdownContent';
import { useStore } from '@vbot/ui/store/useStore';
import { cn } from '@vbot/ui/lib/utils';
import { formatTokens } from '@vbot/ui/utils/tokenFormat';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type {
  BotDeliverable,
  BotGrantViewItem,
  BotSummary,
  BotUsageSummary,
  BotReminder,
  BotSchedule,
  MachineStatusInfo,
  RemoteMcpToolItem,
  UpdateBotParams,
} from '../botClient.ts';
import { BotToolScopeSection } from './BotToolScopeSection.tsx';
import { ToolPermDialog } from './ToolPermRow.tsx';
import { ago } from './relativeTime.ts';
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
  /** 不传 path = 只切到文件面板；传 path = 在云电脑的文件夹里定位并选中该文件。 */
  onOpenFiles?: (path?: string) => void;
  /** 打开全局「连接应用」弹窗（添加、重新连接、删除应用）。 */
  onOpenApps?: () => void;
  /** 共享技能不在抽屉里编辑，打开团队弹窗。 */
  onOpenTeam?: (tab: 'skills') => void;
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
      className={SECTION_CARD}
    >
      <CollapsibleTrigger className={cn('group text-left', SECTION_HEAD)}>
        {label}
        <ChevronRight className="size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none group-aria-expanded:rotate-90" />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t border-border/60 px-4 pb-4 pt-3">{children}</CollapsibleContent>
    </Collapsible>
  );
}

// 折叠区做成圆角卡片（对齐 DS-bot 详情面板）；手风琴与原生 <details> 共用，保证同一页里长得一样
const SECTION_CARD = 'overflow-hidden rounded-xl border border-border/60 bg-card';
const SECTION_HEAD = 'flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-[length:calc(13px*var(--vc-font-scale,1))] font-medium text-foreground outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';

// 项目组件库没有 select / textarea，这里复用 Input 的外观
const CONTROL =
  'w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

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
  onOpenTeam,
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
  const [usageOpen, setUsageOpen] = useState(false);
  const [roleEditing, setRoleEditing] = useState(false);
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
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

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
  const [permTools, setPermTools] = useState<RemoteMcpToolItem[]>();
  const toolRequest = useRef(0);
  const [toolPermsFor, setToolPermsFor] = useState<string | null>(null);

  // M5 + M6: Deliverables, Per-Bot Token Budget, Upload, Preview & Share Code state
  const [deliverables, setDeliverables] = useState<BotDeliverable[]>([]);
  const [usageSummary, setUsageSummary] = useState<BotUsageSummary | null>(null);
  const [dailyLimitInput, setDailyLimitInput] = useState('0');
  const [budgetBusy, setBudgetBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  useLayoutEffect(() => {
    setTab(initialTab);
    setCollapsed(false);
  }, [initialTab, open]);

  // The roster is polled. An unrelated activity update must not wipe an in-progress edit or error.
  const botId = bot?.bot_id;
  useEffect(() => {
    setStatusMsg(null);
    setErrMsg(null);
    setDismissal(null);
    setGrantChange(null);
    setToolPermsFor(null);
    grantRequest.current++;
    toolRequest.current++;
    setGrantBusy(false);
    setPermTools(undefined);
    setGrants([]);
    setGrantStatus('loading');
    setReminders([]);
    setUsageSummary(null);
    setDeliverables([]);
    setSettingsOpen(false);
    setUsageOpen(false);
    setConfirmRemoval(null);
  }, [botId, open]);

  // 头部的用量行要一打开就有数据；换同事或重新打开时重新拉取
  useEffect(() => {
    if (!open || !botId) return;
    let stale = false;
    controller
      .callCloudRpc<BotUsageSummary>('bot.usage.get', { bot_id: botId })
      .then((r) => {
        if (stale) return;
        setUsageSummary(r);
        setDailyLimitInput(String(r.daily_token_limit ?? 0));
      })
      .catch(() => {}); // 头部统计拿不到就不显示，不打扰用户
    return () => { stale = true; };
  }, [botId, open, controller]);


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
    if (tab === 'routines') void loadSchedules();
  }, [open, botId, tab, collapsed, appsRev, loadDeliverables, loadGrants, loadSchedules]);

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

  // 弹窗只改岗位职责
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      await onUpdateBot({ bot_id: bot.bot_id, instructions });
      setStatusMsg(zh ? '岗位设定已保存' : 'Role settings saved');
      setSettingsOpen(false);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  // 每次打开弹窗都从当前同事重新取值，取消后的改动不会残留；已有内容先看预览，还没写过就直接进入编辑
  const openSettings = () => {
    setInstructions(bot.instructions || '');
    setRoleEditing(!(bot.instructions || '').trim());
    setErrMsg(null);
    setStatusMsg(null);
    setSettingsOpen(true);
  };

  // 取消编辑：有原内容就丢弃改动回到预览，没有原内容则直接关闭
  const cancelRoleEdit = () => {
    if (!(bot.instructions || '').trim()) return setSettingsOpen(false);
    setInstructions(bot.instructions || '');
    setErrMsg(null);
    setRoleEditing(false);
  };

  // 分享 = 发一句自然的话（同 bot-lite），由同事按技能描述自己选 export-bot-template（去敏后 bot_export），预览与发布卡片出现在对话里。
  // 直接走 turn.submit：对话区会把它当作来自其他入口的用户消息显示出来。
  const handleShare = async () => {
    setErrMsg(null);
    try {
      await controller.callCloudRpc('turn.submit', {
        session_id: bot.session_id,
        prompt: zh
          ? '创建一个你自己的公开模板，让我可以分享给其他人'
          : 'Create a public template of yourself so I can share it with others.',
        client_message_id: crypto.randomUUID(),
      });
      onClose();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const saveDailyLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBudgetBusy(true);
    setErrMsg(null);
    try {
      const limitVal = Math.max(0, Number.parseInt(dailyLimitInput, 10) || 0);
      const updated = await controller.callCloudRpc<BotUsageSummary>('bot.usage.set_limit', {
        bot_id: bot.bot_id,
        daily_token_limit: limitVal,
      });
      setUsageSummary(updated);
      setStatusMsg(
        limitVal > 0
          ? (zh ? `已设置每日用量上限：${limitVal.toLocaleString()} tokens` : `Daily limit set to ${limitVal.toLocaleString()} tokens`)
          : (zh ? '已解除单日 Token 预算上限' : 'Daily token limit removed'),
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBudgetBusy(false);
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

  // 保留换行与缩进，Markdown 才能正确渲染；过长时在面板里截断，完整内容在编辑弹窗中
  const role = (bot.instructions || '').trim();
  const roleLong = role.length > 400 || role.split('\n').length > 12;

  // 选中即保存：头像是单字段小改动，不必进设定弹窗
  const pickAvatar = async (em: string) => {
    setAvatarOpen(false);
    if (em === seaAvatar(bot)) return;
    setErrMsg(null);
    try {
      await onUpdateBot({ bot_id: bot.bot_id, avatar: em });
      setStatusMsg(zh ? '头像已更新' : 'Avatar updated');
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
      setStatusMsg(zh ? '名称已更新' : 'Name updated');
    } catch (err) {
      setHeroName(bot.name);
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };
  // 主工作区固定为持久云电脑（C2：bot.create / bot.update 不接受本机设备作主电脑）。
  const sandboxId = machineInfo?.machine?.sandbox_id;
  // 编号优先用实际的 sandbox_id，没创建时退回 machine_id
  const vmId = sandboxId || machineInfo?.machine_id || '';

  // 状态：绿=在线，黄=休眠/启动中/等待连接，红=已终止，灰=未创建/未启用。
  const connected = cloud.connectionStatus === 'connected';
  const cloudRunnerOnline = connected && (machineInfo?.local_runners ?? []).some(
    (r) => r.runner_id === sandboxId || r.mode === 'vm' || r.mode === 'cloud_vm',
  );
  const machineStatus = machineInfo?.machine?.status;
  let runState: 'on' | 'wait' | 'off' | 'none' = 'none';
  let machineState = zh ? '状态未知' : 'Status unknown';
  if (!machineInfo) {
    // 保持默认：状态未知
  } else if (!machineStatus) {
    machineState = machineInfo?.pool_enabled ? (zh ? '按需创建' : 'Created on demand') : (zh ? '未启用' : 'Not enabled');
  } else if (machineStatus === 'ready') {
    runState = cloudRunnerOnline ? 'on' : 'wait';
    machineState = cloudRunnerOnline ? (zh ? '运行中' : 'Running') : (zh ? '已启动，等待连接' : 'Started, waiting to connect');
  } else if (machineStatus === 'stopped') {
    runState = 'wait'; machineState = zh ? '已休眠' : 'Asleep';
  } else if (machineStatus === 'provisioning') {
    runState = 'wait'; machineState = zh ? '启动中' : 'Starting';
  } else {
    runState = 'off'; machineState = zh ? '已终止' : 'Terminated';
  }
  const machineDot ={ on: 'bg-success', wait: 'bg-warning', off: 'bg-destructive', none: 'bg-muted-foreground/50' }[runState];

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

  const openToolPerms = async (connId: string) => {
    const request = ++toolRequest.current;
    setToolPermsFor(connId);
    setPermTools(undefined);
    setGrantBusy(true);
    setErrMsg(null);
    let tools: RemoteMcpToolItem[] | undefined;
    try {
      const res = await controller.callCloudRpc<{ tools: RemoteMcpToolItem[] }>(
        'ecosystem.connections.tools',
        { connection_id: connId, refresh: true },
      );
      if (!Array.isArray(res?.tools)) throw new Error(zh ? '未收到工具清单。' : 'Tool list missing.');
      tools = res.tools;
    } catch (err) {
      if (toolRequest.current === request) setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      // Discovery may invalidate a previous allow or change connection status.
      // Do not present the new tools with the old grant, even on refresh failure.
      if (toolRequest.current === request) await loadGrants();
      if (toolRequest.current === request) {
        setPermTools(tools);
        setGrantBusy(false);
      }
    }
  };

  return (
    <>
    <aside
      data-slot="bot-detail-drawer"
      data-testid="bot-detail-drawer"
      className="flex h-full w-full min-w-0 shrink-0 flex-col border-l border-border bg-card text-card-foreground"
    >
      {/* 顶栏只放操作，标题留给读屏；身份信息居中，是整个面板唯一的视觉重点（对齐 DS-bot 详情面板） */}
      <header className="flex h-12 shrink-0 items-center justify-end gap-0.5 px-3">
        <h2 className="sr-only">{zh ? '同事详情' : 'Teammate details'}</h2>
        <Button type="button" variant="ghost" size="icon-sm" onClick={() => void handleShare()} aria-label={zh ? '分享这位同事' : 'Share this teammate'} title={zh ? '分享（让同事整理成可分享的岗位模板）' : 'Share (the teammate prepares a shareable role template)'}>
          <Share2 />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label={zh ? '关闭同事详情' : 'Close teammate details'} title={zh ? '关闭' : 'Close'}>
          <X />
        </Button>
      </header>

      <div className="flex flex-col items-center px-4 pb-4">
        <Popover open={avatarOpen} onOpenChange={setAvatarOpen}>
          <PopoverTrigger
            render={<button type="button" />}
            aria-label={zh ? '更换头像' : 'Change avatar'}
            title={zh ? '更换头像' : 'Change avatar'}
            className="flex size-[72px] shrink-0 items-center justify-center rounded-full outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none motion-reduce:hover:scale-100"
          >
            <BotAvatar bot={bot} size={64} />
          </PopoverTrigger>
          <PopoverContent className="w-64 p-2">
            <BotAvatarPicker compact value={seaAvatar(bot)} onChange={(animal) => void pickAvatar(animal)} />
          </PopoverContent>
        </Popover>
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
          className="mt-2 h-8 w-full min-w-0 border-transparent bg-transparent px-1.5 text-center text-[length:calc(17px*var(--vc-font-scale,1))] font-medium hover:bg-muted focus-visible:bg-background md:text-[length:calc(17px*var(--vc-font-scale,1))] dark:bg-transparent"
        />
        {bot.is_primary && (
          <div className="mt-1 flex max-w-full items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <Crown className="size-3 shrink-0 text-warning-subtle-foreground" aria-label={zh ? '首席同事' : 'Lead teammate'} />
            <span className="truncate">{botRoleLabel(bot, zh)}</span>
          </div>
        )}
        {usageSummary && (
          // 一行小字，对齐 DS-bot 侧边栏的「轮数 · 速度 · 缓存」写法；点开在屏幕中央看明细并设每日上限
          <>
            <button
              type="button"
              onClick={() => {
                setUsageOpen(true);
                void showBudget();
              }}
              aria-label={zh ? '用量与预算详情' : 'Usage and budget details'}
              className={cn(
                'mt-1 max-w-full cursor-pointer rounded-md border-0 bg-transparent px-1.5 py-0.5 text-center text-[length:calc(13px*var(--vc-font-scale,1))] leading-5 tabular-nums outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                usageSummary.budget_exceeded ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {[
                zh ? `今日 ${usageSummary.today_turns} 轮` : `${usageSummary.today_turns} turns today`,
                `${formatTokens(usageSummary.today_total_tokens)} token`,
                zh ? `近 7 日 ${formatTokens(usageSummary.total_tokens_7d)} token` : `7d ${formatTokens(usageSummary.total_tokens_7d)} token`,
                usageSummary.budget_exceeded
                  ? (zh ? '已达上限' : 'Limit reached')
                  : usageSummary.daily_token_limit > 0
                    ? (zh ? `额度 ${Math.round((usageSummary.today_total_tokens / usageSummary.daily_token_limit) * 100)}%` : `Limit ${Math.round((usageSummary.today_total_tokens / usageSummary.daily_token_limit) * 100)}%`)
                    : null,
              ].filter(Boolean).join(' · ')}
            </button>
            <Dialog open={usageOpen} onOpenChange={setUsageOpen}>
              <DialogContent className="sm:max-w-md">
                <DialogHeader className="pr-8">
                  <DialogTitle>{zh ? '用量与预算' : 'Usage and budget'}</DialogTitle>
                  <DialogDescription className="sr-only">
                    {zh ? `${bot.name} 的 token 用量和每日上限` : `Token usage and daily limit for ${bot.name}`}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4">
                <div className="min-w-0">
                  <div className="text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">{zh ? `今日 · ${usageSummary.today_turns} 轮` : `Today · ${usageSummary.today_turns} turns`}</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                    {usageSummary.today_total_tokens.toLocaleString()}
                    <span className="ml-1 text-[length:calc(13px*var(--vc-font-scale,1))] font-normal text-muted-foreground">token</span>
                  </div>
                  <div className="mt-0.5 text-[length:calc(13px*var(--vc-font-scale,1))] tabular-nums text-muted-foreground">
                    {zh ? '入' : 'in'} {usageSummary.today_input_tokens.toLocaleString()} · {zh ? '出' : 'out'} {usageSummary.today_output_tokens.toLocaleString()}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">{zh ? '近 7 日' : 'Last 7 days'}</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                    {usageSummary.total_tokens_7d.toLocaleString()}
                    <span className="ml-1 text-[length:calc(13px*var(--vc-font-scale,1))] font-normal text-muted-foreground">token</span>
                  </div>
                  <div className="mt-0.5 text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">
                    {usageSummary.daily_token_limit
                      ? (zh ? `上限 ${usageSummary.daily_token_limit.toLocaleString()}/日` : `Limit ${usageSummary.daily_token_limit.toLocaleString()}/day`)
                      : (zh ? '当前不限单日额度' : 'No daily limit')}
                  </div>
                </div>
              </div>
              <form onSubmit={(e) => void saveDailyLimit(e)} className="space-y-2">
                <label htmlFor="bd-daily-limit" className="block text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">
                  {zh ? '每日 Token 上限，填 0 表示不限额。' : 'Daily token limit. Enter 0 for no limit.'}
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    id="bd-daily-limit"
                    type="number"
                    min={0}
                    step={10000}
                    value={dailyLimitInput}
                    onChange={(e) => setDailyLimitInput(e.target.value)}
                    className="h-9 flex-1 text-sm tabular-nums"
                  />
                  <Button type="submit" variant="secondary" disabled={budgetBusy}>
                    {zh ? '保存上限' : 'Save limit'}
                  </Button>
                </div>
              </form>
                </div>
              </DialogContent>
            </Dialog>
          </>
        )}
      </div>

      <Tabs
        value={page}
        onValueChange={(value) => selectSection(value as BotDetailTab)}
        className="min-h-0 flex-1 gap-0"
      >
        <TabsList aria-label={zh ? '同事详情' : 'Teammate details'} className="mx-3 h-auto w-auto shrink-0 justify-center gap-0.5 bg-transparent p-0">
          {botDetailPages.map(({ label, english, sections: [id] }) => (
            <TabsTrigger key={id} value={id} className="h-7 flex-none rounded-full px-2.5 text-[length:calc(13px*var(--vc-font-scale,1))] data-active:bg-muted data-active:shadow-none dark:data-active:border-transparent dark:data-active:bg-muted">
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

        <TabsContent ref={panelRef} key={page} value={page} className="mt-3 flex min-h-0 flex-col gap-3 overflow-y-auto px-3 pb-4 text-[length:calc(13px*var(--vc-font-scale,1))] leading-5">
          {page === 'settings' && (
            <>
              <DetailSection id="settings" label={zh ? '岗位设定' : 'Role settings'} {...sectionProps}>
                {/* 行与行之间只用细线分隔，不再套卡片 */}
                <div className="space-y-3 [&>*+*]:border-t [&>*+*]:border-border/60 [&>*+*]:pt-3">
                  <section aria-label={zh ? '岗位职责' : 'Role responsibilities'}>
                    {/* 整块内容就是编辑入口；选中文字或点链接不会误开弹窗 */}
                    <div
                      role="button"
                      tabIndex={0}
                      title={zh ? '点击编辑岗位设定' : 'Edit role settings'}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('a') || window.getSelection()?.toString()) return;
                        openSettings();
                      }}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          openSettings();
                        }
                      }}
                      className={cn(
                        '-mx-2 cursor-text rounded-lg px-2 py-1.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
                        roleLong && 'max-h-52 overflow-hidden [mask-image:linear-gradient(to_bottom,black_78%,transparent)]',
                      )}
                    >
                      {role ? (
                        <MarkdownContent content={role} className="text-[length:calc(13px*var(--vc-font-scale,1))]" />
                      ) : (
                        <p className="m-0 text-muted-foreground">
                          {zh ? '还没有填写岗位职责。点击这里，告诉它负责什么、怎么做事。' : 'No role described yet. Click to say what this teammate owns and how it works.'}
                        </p>
                      )}
                    </div>
                  </section>
                </div>
              </DetailSection>
              {/* 与岗位设定同级的分区：和「用量与预算」一样用原生 details，不占用 sectionProps 的单开逻辑 */}
              <details className={cn('group', SECTION_CARD)}>
                <summary className={cn('list-none [&::-webkit-details-marker]:hidden', SECTION_HEAD)}>
                  {zh ? '工具范围与必审规则' : 'Tools and approval rules'}
                  <ChevronRight className="size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none group-open:rotate-90" />
                </summary>
                <div className="border-t border-border/60 px-4 pb-4">
                  <BotToolScopeSection bot={bot} onUpdate={patchBot} />
                </div>
              </details>
              <DetailSection id="routines" label={zh ? '巡检与提醒' : 'Routines and reminders'} {...sectionProps}>
                <div className="space-y-4">
                  {/* 例行工作与定时任务（bot_schedules） */}
                  <section className="space-y-1">
                    <h3 className="m-0 text-xs font-medium text-muted-foreground">
                      {zh ? '例行与定时任务' : 'Scheduled routines'} <span className="font-normal tabular-nums">{schedules.length}</span>
                    </h3>
                    {schedules.length === 0 ? (
                      <p className="m-0 py-1 text-muted-foreground">
                        {zh ? '暂未配置定时任务。' : 'No scheduled routines yet.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-border/60">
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
                              className="flex items-center justify-between gap-2 py-2"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium text-foreground">{sc.name}</div>
                                <div className="truncate text-xs text-muted-foreground">
                                  {scheduleDesc}
                                  {sc.enabled && sc.next_run_ms > 0 ? ` · ${new Date(sc.next_run_ms).toLocaleString()}` : ''}
                                </div>
                              </div>
                              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                                <i className={cn('size-1.5 rounded-full', sc.enabled ? 'bg-success' : 'bg-muted-foreground/50')} aria-hidden />
                                {sc.enabled ? (zh ? '已启用' : 'Active') : doneOnce ? (zh ? '已完成' : 'Completed') : (zh ? '已停用' : 'Inactive')}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* 员工给自己设的提醒（收件箱里未到期的 reminder） */}
                  <section className="space-y-1">
                    <h3 className="m-0 text-xs font-medium text-muted-foreground">
                      {zh ? '待触发的提醒' : 'Upcoming reminders'} <span className="font-normal tabular-nums">{reminders.length}</span>
                    </h3>
                    {reminders.length === 0 ? (
                      <p className="m-0 py-1 text-muted-foreground">
                        {zh ? '当前没有待触发的提醒。' : 'No upcoming reminders.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-border/60">
                        {reminders.map((r) => (
                          <div
                            key={r.inbox_id}
                            className="flex items-center justify-between gap-2 py-2"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-foreground">
                                {r.promise_to === 'user' ? (zh ? '答应你的提醒' : 'Reminder for you') : (zh ? '自我提醒' : 'Personal reminder')}
                              </div>
                              <div className="truncate text-xs text-muted-foreground">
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

                  <div className="flex flex-wrap gap-2 border-t border-border/60 pt-3">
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
              {/* 同事级操作，不属于岗位设定：与上方分区同款卡片，固定在面板最下方 */}
              <div className={cn(SECTION_CARD, 'mt-auto divide-y divide-border/60')}>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="font-medium text-foreground">{zh ? '首席总助' : 'Lead teammate'}</div>
                    <div className="text-xs text-muted-foreground">{zh ? '负责协调其他同事' : 'Coordinates the other teammates'}</div>
                  </div>
                  <SwitchControl
                    checked={bot.is_primary}
                    slot="bot-primary-switch"
                    label={zh ? '设为首席总助' : 'Assign as lead teammate'}
                    onToggle={() => void patchBot({ is_primary: !bot.is_primary }, !bot.is_primary ? (zh ? '已设为首席总助' : 'Set as lead teammate') : (zh ? '已取消首席总助' : 'Lead teammate removed'))}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="font-medium text-foreground">{zh ? '解散同事' : 'Dismiss teammate'}</div>
                    <div className="text-xs text-muted-foreground">
                      {canDelete ? (zh ? '解散后会删除专属会话记录' : 'Dismissing also deletes the conversation') : (zh ? '至少保留一位同事' : 'Keep at least one teammate')}
                    </div>
                  </div>
                  <Button type="button" size="sm" variant="destructive-subtle" disabled={!canDelete} onClick={() => setDismissal('ask')}>
                    <Trash2 data-icon="inline-start" />
                    {zh ? '解散' : 'Dismiss'}
                  </Button>
                </div>
              </div>
            </>
          )}
          {page === 'integrations' && (
            <>
              <DetailSection id="integrations" label={zh ? '同事授权' : 'App permissions'} {...sectionProps}>
                <div className="space-y-4">
                  <section className="space-y-2">
                    {/* 折叠区标题已是「同事授权」，这里只放计数与入口，不再重复标题 */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {grantStatus === 'ready' ? (zh ? `已授权 ${grants.filter((g) => g.enabled).length}/${grants.length}` : `${grants.filter((g) => g.enabled).length}/${grants.length} granted`) : ''}
                      </span>
                      <Button type="button" variant="link" size="xs" className="h-auto p-0 text-xs text-link" onClick={() => onOpenApps?.()}>
                        {zh ? '管理应用连接' : 'Manage connections'}
                      </Button>
                    </div>
                    <p className="m-0 text-xs leading-relaxed text-muted-foreground">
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
                      <div>
                        {grants.map((g) => {
                          const c = g.connection;
                          const ok = c.status === 'ok';
                          const canSetTools = c.kind === 'mcp_http';
                          return (
                            <div
                              key={c.connection_id}
                              data-slot="bot-app-row"
                              className="flex items-center gap-2.5 border-b border-border/60 py-2.5 last:border-0"
                            >
                              <AppMark name={c.name} slug={c.slug} />
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium text-foreground">{c.name}</div>
                                {ok ? (
                                  <div className={cn('text-xs', g.enabled ? 'text-success' : 'text-muted-foreground')}>
                                    {g.enabled ? (zh ? '已授权' : 'Granted') : (zh ? '未授权' : 'Not granted')}
                                  </div>
                                ) : (
                                  <div className="truncate text-xs text-destructive">{connectionIssue(c, zh)}</div>
                                )}
                              </div>
                              {canSetTools && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="xs"
                                  disabled={!g.enabled || grantBusy || grantStatus !== 'ready' || c.status === 'expired'}
                                  title={g.enabled ? undefined : (zh ? '先授权这个应用' : 'Grant access first')}
                                  onClick={() => void openToolPerms(c.connection_id)}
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
                  {isFeishuConcierge(bot) && (
                    <FeishuConciergeSection controller={controller} onStatus={setStatusMsg} onError={setErrMsg} />
                  )}
                  {grants.some((g) => g.connection.slug === 'coder' && g.enabled) && (
                    <CoderWorkspacesSection bot={bot} controller={controller} onStatus={setStatusMsg} onError={setErrMsg} />
                  )}
                </div>
              </DetailSection>
              <DetailSection id="skills" label={zh ? '技能' : 'Skills'} {...sectionProps}>
                <p className="m-0 text-[length:calc(13px*var(--vc-font-scale,1))] leading-5 text-muted-foreground">
                  {zh ? '技能由你的所有同事共享，统一在“团队”里管理。' : 'Skills are shared by all teammates and managed in Team.'}{' '}
                  <Button type="button" variant="link" size="xs" className="h-auto p-0 text-[length:calc(13px*var(--vc-font-scale,1))] text-link" onClick={() => onOpenTeam?.('skills')}>
                    {zh ? '打开团队' : 'Open Team'}
                  </Button>
                </p>
              </DetailSection>
              <DetailSection id="memory" label={zh ? '记忆' : 'Memory'} {...sectionProps}>
                <BotMemoryScopeSection
                  bot={bot}
                  scope="bot"
                  controller={controller}
                  onStatus={setStatusMsg}
                  onError={setErrMsg}
                />
              </DetailSection>
            </>
          )}
          {page === 'deliverables' && (
            <div className="flex flex-col gap-4">
              <section aria-label={zh ? '云电脑' : 'Cloud computer'} className="flex flex-col gap-2">
                {/* 整行就是「打开云桌面」；状态点叠在图标角上：绿 = 运行中，黄 = 休眠 / 启动中，红 = 已终止，灰 = 未创建 */}
                <div className="flex items-center overflow-hidden rounded-xl border border-border/60 bg-card">
                  <button
                    type="button"
                    disabled={!onOpenTakeover || !connected}
                    onClick={onOpenTakeover}
                    title={zh ? '打开云桌面' : 'Open desktop'}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <span className="relative grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground [&>svg]:size-4">
                      <Monitor />
                      <i className={cn('absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-card', machineDot)} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base leading-5 font-semibold text-foreground">{zh ? '云电脑' : 'Cloud computer'}</span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {machineState}{vmId && <span className="font-mono"> · {vmId}</span>}
                      </span>
                    </span>
                  </button>
                  {machineStatus === 'stopped' && onWakeMachine && (
                    <Button
                      type="button"
                      size="sm"
                      className="mr-3 shrink-0"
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
                      {wakeBusy ? (zh ? '唤醒中…' : 'Waking…') : (zh ? '唤醒' : 'Wake up')}
                    </Button>
                  )}
                </div>
                {onOpenFiles && (
                  <button
                    type="button"
                    disabled={!connected}
                    onClick={() => onOpenFiles()}
                    title={zh ? '浏览文件' : 'Browse files'}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border/60 bg-card px-4 py-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-card"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground [&>svg]:size-4"><FolderOpen /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base leading-5 font-semibold text-foreground">{zh ? '浏览文件' : 'Browse files'}</span>
                      <span className="block truncate text-sm text-muted-foreground">{zh ? '查看云工作区里的文件' : 'See the files in the cloud workspace'}</span>
                    </span>
                  </button>
                )}
                {/* 上传参考文件到这位同事的云工作区；整行点击即选择文件 */}
                <button
                  type="button"
                  disabled={uploadBusy || !connected}
                  onClick={() => uploadRef.current?.click()}
                  title={zh ? '上传文件到云工作区' : 'Upload to the workspace'}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border/60 bg-card px-4 py-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-card"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground [&>svg]:size-4">
                    {uploadBusy ? <LoaderCircle className="motion-safe:animate-spin" /> : <Upload />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base leading-5 font-semibold text-foreground">
                      {uploadBusy ? (zh ? '上传中…' : 'Uploading…') : (zh ? '上传文件到云工作区' : 'Upload to the workspace')}
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {zh ? '自动写入' : 'Saved to'} <span className="font-mono">/workspace/uploads/</span>{zh ? '，单个文件不超过 10 MB' : ', up to 10 MB per file'}
                    </span>
                  </span>
                </button>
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
                    setErrMsg(zh ? '文件不能超过 10 MB' : 'File must be 10 MB or smaller');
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
                    setStatusMsg(`${zh ? '已上传至' : 'Uploaded to'} /workspace/${res.path}`);
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : String(err));
                  } finally {
                    setUploadBusy(false);
                  }
                }}
                    />
              </section>

              <section className="flex flex-col gap-1">
                <h3 className="m-0 text-base font-semibold text-foreground">
                  {zh ? '交付物' : 'Deliverables'} <span className="font-normal tabular-nums text-muted-foreground">{deliverables.length}</span>
                </h3>
                {deliverables.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                    <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground [&>svg]:size-5"><FolderOpen /></span>
                    <h4 className="m-0 text-lg font-semibold">{zh ? '还没有交付物' : 'No deliverables yet'}</h4>
                    <p className="m-0 max-w-xs text-base leading-5 text-muted-foreground">
                      {zh ? `${bot.name} 提交的文件和链接会显示在这里，可以直接预览、下载或打开。` : `Files and links ${bot.name} delivers show up here. Preview, download or open them directly.`}
                    </p>
                  </div>
                ) : (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {deliverables.map((d) => (
                      <li key={d.deliverable_id} className="group flex min-h-[3.25rem] items-center gap-3 border-b border-border/60 py-2 last:border-b-0">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted">
                          <DeliverableIcon item={d} size={16} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="min-w-0 truncate text-base font-medium text-foreground" title={d.name}>{d.name}</span>
                            <span className="ml-auto shrink-0 text-sm text-muted-foreground tabular-nums">{ago(d.updated_at_ms, zh)}</span>
                          </div>
                          {/* 文件不再显示路径；链接只显示域名 */}
                          {d.kind !== 'file' && (
                            <div className="truncate text-sm text-muted-foreground" title={d.target_ref}>{deliverableHost(d.target_ref)}</div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {d.kind === 'file' && onOpenFiles && (
                            <button
                              type="button"
                              className={deliverableAction}
                              disabled={!connected}
                              title={zh ? '在云电脑的文件夹中显示' : 'Show in the cloud computer’s folder'}
                              aria-label={`${zh ? '在云电脑的文件夹中显示' : 'Show in the cloud computer’s folder'} ${d.name}`}
                              onClick={() => onOpenFiles(d.target_ref)}
                            >
                              <FolderSearch size={15} />
                            </button>
                          )}
                          <DeliverableActions item={d} controller={controller} />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="text-muted-foreground opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:text-destructive [@media(hover:none)]:opacity-100"
                            aria-label={`${zh ? '移除' : 'Remove'} ${d.name}`}
                            title={zh ? '移除记录' : 'Remove record'}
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
                      </li>
                    ))}
                  </ul>
                )}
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
      return (
        <ToolPermDialog
          open={!!permGrant?.enabled}
          onClose={() => setToolPermsFor(null)}
          zh={zh}
          title={zh ? `${permGrant?.connection.name ?? ''} 的工具权限` : `${permGrant?.connection.name ?? ''} tool permissions`}
          description={zh ? `设置 ${bot.name} 调用每个工具时是直接执行、先询问，还是禁止。` : `Choose whether ${bot.name} runs each tool, asks first, or is blocked.`}
          error={errMsg}
          tools={permTools}
          loading={grantBusy}
          onRetry={() => toolPermsFor && void openToolPerms(toolPermsFor)}
          modeOf={(t) => effectiveToolMode(t, permGrant)}
          disabled={grantBusy || grantStatus !== 'ready'}
          onMode={(t, mode) => permGrant && void saveGrant(permGrant, permGrant.enabled, withToolMode(permGrant, t.name, mode))}
        />
      );
    })()}
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
      <DialogContent className="max-h-[88vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-[clamp(36rem,60vw,80rem)]">
        <DialogHeader className="pr-8">
          <DialogTitle>{roleEditing ? (zh ? '编辑设定' : 'Edit settings') : (zh ? '岗位设定' : 'Role settings')}</DialogTitle>
          <DialogDescription className={roleEditing ? undefined : 'sr-only'}>
            {roleEditing
              ? (zh ? `告诉 ${bot.name} 负责什么、怎么做事、产出什么。支持 Markdown，保存后立即生效。` : `Tell ${bot.name} what to be responsible for, how to work, and what to deliver. Markdown is supported; changes take effect once saved.`)
              : (zh ? `${bot.name} 的岗位职责` : `${bot.name}'s role responsibilities`)}
          </DialogDescription>
        </DialogHeader>
        {/* 预览与编辑共用同一个固定高度的内容框，切换时弹窗不变形；内容过长在框内滚动 */}
        <form id="bot-settings-form" onSubmit={handleSaveSettings} className="flex h-[62vh] min-h-0 flex-col gap-3">
          {errMsg && (
            <Alert variant="destructive" className="shrink-0">
              <AlertDescription className="[overflow-wrap:anywhere]">{errMsg}</AlertDescription>
            </Alert>
          )}
          <div className="flex min-h-0 flex-1 flex-col gap-1.5">
            {roleEditing ? (
              <>
                <FieldLabel htmlFor="bd-instructions" className="sr-only">
                  {zh ? '岗位职责说明' : 'Role responsibilities'}
                </FieldLabel>
                {/* 字号与预览一致（13px），不用等宽字体 */}
                <textarea
                  id="bd-instructions"
                  autoFocus
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder={zh ? '负责什么、怎么做事、产出什么' : 'What to be responsible for, how to work, and what to deliver'}
                  className={cn(CONTROL, 'min-h-0 flex-1 resize-none py-2 text-[length:calc(13px*var(--vc-font-scale,1))] leading-5')}
                />
              </>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
                <MarkdownContent content={instructions} className="text-[length:calc(13px*var(--vc-font-scale,1))]" />
              </div>
            )}
            <p className="m-0 shrink-0 text-xs text-muted-foreground">{instructions.trim().length} {zh ? '字' : 'chars'}</p>
          </div>
        </form>
        <DialogFooter>
          {roleEditing ? (
            <>
              <Button key="cancel" type="button" variant="outline" disabled={saving} onClick={cancelRoleEdit}>
                {zh ? '取消' : 'Cancel'}
              </Button>
              <Button key="save" type="submit" form="bot-settings-form" disabled={saving || instructions === (bot.instructions || '')}>
                {saving ? (zh ? '保存中…' : 'Saving…') : (zh ? '保存' : 'Save')}
              </Button>
            </>
          ) : (
            <>
              <Button key="close" type="button" variant="outline" onClick={() => setSettingsOpen(false)}>
                {zh ? '关闭' : 'Close'}
              </Button>
              <Button key="edit" type="button" onClick={() => setRoleEditing(true)}>
                {zh ? '编辑' : 'Edit'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
