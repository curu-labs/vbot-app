import { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Blocks,
  Crown,
  FolderOpen,
  Inbox,
  KeyRound,
  Laptop,
  PanelLeftClose,
  PanelLeftOpen,
  PlugZap,
  Plus,
  Search,
  Shield,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@vbot/ui/components/dropdown-menu';
import { cn } from '@vbot/ui/lib/utils';
import { OPEN_CONNECTION_EVENT } from './DesktopBotStatusPill.tsx';
import type { CloudBotSnapshot, ConnectionStatus } from '../cloudBotBridge.ts';
import type { BotSummary } from '../botClient.ts';

export interface BotRosterSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  bots: BotSummary[];
  activeBot: BotSummary | null;
  pendingCount: number;
  connectionStatus: ConnectionStatus;
  /** 已连接的外部应用，用于在「连接应用」按钮上叠放图标；status 非 ok 的显示红点。 */
  connectedApps?: Array<{ id: string; name: string; ok: boolean }>;
  authState?: CloudBotSnapshot['auth'];
  desktopMode?: boolean;
  lastError: string | null;
  isBotUnread: (bot: BotSummary) => boolean;
  onSelectBot: (botId: string) => void;
  onOpenBotDetail: (botId: string) => void;
  onOpenNewBot: () => void;
  onOpenPendingInbox: () => void;
  onOpenCommandPalette: () => void;
  onOpenLocalFolder: () => void;
  onShowEcosystem: () => void;
  onOpenPlatformSettings?: () => void;
  onOpenUsageSummary?: () => void;
  onOpenDeviceSettings?: () => void;
  onOpenAccountSettings?: () => void;
  isAdmin?: boolean;
  onOpenAdminPanel?: () => void;
}

function getBotStatusBadge(bot: BotSummary, unread: boolean): {
  label: string;
  tone: 'warning' | 'running' | 'unread' | 'idle';
} {
  if (bot.has_pending || bot.turn_status === 'awaiting_approval' || bot.turn_status === 'awaiting_question') {
    return { label: '待审批', tone: 'warning' };
  }
  if (bot.turn_status === 'running') {
    return { label: '工作中', tone: 'running' };
  }
  if (unread) {
    return { label: '有进展', tone: 'unread' };
  }
  return { label: '待命', tone: 'idle' };
}

export function BotRosterSidebar({
  collapsed,
  onToggleCollapse,
  bots,
  activeBot,
  pendingCount,
  connectionStatus,
  connectedApps = [],
  authState,
  desktopMode = false,
  lastError,
  isBotUnread,
  onSelectBot,
  onOpenBotDetail,
  onOpenNewBot,
  onOpenPendingInbox,
  onOpenCommandPalette,
  onOpenLocalFolder,
  onShowEcosystem,
  onOpenPlatformSettings,
  onOpenUsageSummary,
  onOpenDeviceSettings,
  onOpenAccountSettings,
  isAdmin = false,
  onOpenAdminPanel,
}: BotRosterSidebarProps) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState('');
  const filteredBots = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return bots;
    return bots.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.role.toLowerCase().includes(q) ||
        (b.preview ?? '').toLowerCase().includes(q),
    );
  }, [bots, query]);

  const primaryBot = useMemo(
    () => filteredBots.find((b) => b.is_primary) ?? null,
    [filteredBots],
  );
  const specialistBots = useMemo(
    () => filteredBots.filter((b) => !b.is_primary),
    [filteredBots],
  );

  const connected = connectionStatus === 'connected';
  const userLabel = (authState?.displayName || authState?.userId || '').trim() || '我';
  const userInitial = Array.from(userLabel)[0]?.toUpperCase() || '?';

  const openConnPanel = () => window.dispatchEvent(new Event(OPEN_CONNECTION_EVENT));
  const appsBroken = connectedApps.some((a) => !a.ok);
  const appsTitle = !connected
    ? '连接云端后才能连接应用'
    : connectedApps.length === 0
      ? '连接 GitHub、飞书等外部应用，供同事按需授权'
      : `已连接 ${connectedApps.length} 个应用${appsBroken ? '，有连接已失效' : ''}`;

  if (collapsed) {
    return (
      <aside
        data-slot="bot-roster-rail"
        className="flex h-full w-13 shrink-0 flex-col items-center justify-between border-r border-border bg-sidebar py-2.5 text-sidebar-foreground select-none"
      >
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground"
            title="展开同事花名册 (⌘B)"
            aria-label="展开同事花名册"
          >
            <PanelLeftOpen className="size-4" />
          </button>

          <button
            type="button"
            onClick={onOpenPendingInbox}
            className={cn(
              'relative inline-flex size-9 items-center justify-center rounded-xl border transition-colors',
              pendingCount > 0
                ? 'border-warning/40 bg-warning-subtle text-warning-subtle-foreground'
                : 'border-transparent text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground',
            )}
            title={`待我处理收件箱 (${pendingCount})`}
            aria-label="打开待我处理收件箱"
          >
            <Inbox className="size-4" />
            {pendingCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-2xs font-bold text-white">
                {pendingCount}
              </span>
            )}
          </button>

          <div className="my-0.5 h-px w-6 bg-sidebar-border" />

          <div className="flex max-h-[58vh] flex-col items-center gap-1.5 overflow-y-auto">
            {bots.map((bot) => {
              const selected = activeBot?.bot_id === bot.bot_id;
              const unread = isBotUnread(bot);
              const badge = getBotStatusBadge(bot, unread);
              return (
                <button
                  key={bot.bot_id}
                  type="button"
                  onClick={() => onSelectBot(bot.bot_id)}
                  className={cn(
                    'relative inline-flex size-9 items-center justify-center rounded-xl text-base transition-colors',
                    selected
                      ? 'bg-sidebar-accent ring-1 ring-primary/40'
                      : 'hover:bg-sidebar-accent/70',
                  )}
                  title={`${bot.name} · ${badge.label}`}
                >
                  <span>{bot.avatar || '🤖'}</span>
                  {badge.tone !== 'idle' && (
                    <span
                      className={cn(
                        'absolute right-0.5 bottom-0.5 size-2 rounded-full ring-2 ring-sidebar',
                        badge.tone === 'warning' && 'bg-warning',
                        badge.tone === 'running' && 'bg-emerald-500 animate-pulse',
                        badge.tone === 'unread' && 'bg-primary',
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {connected && (
            <button
              type="button"
              onClick={onOpenNewBot}
              className="inline-flex size-8 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
              title="添加 AI 同事"
              aria-label="添加 AI 同事"
            >
              <Plus className="size-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onShowEcosystem}
          disabled={!connected}
          className="relative inline-flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground disabled:opacity-50"
          title={appsTitle}
          aria-label="连接应用"
        >
          <Blocks className="size-4" />
          {appsBroken && <i className="absolute top-1 right-1 size-2 rounded-full bg-destructive ring-2 ring-sidebar" aria-hidden />}
        </button>
      </aside>
    );
  }

  const renderBotCard = (bot: BotSummary, featured = false) => {
    const selected = activeBot?.bot_id === bot.bot_id;
    const unread = isBotUnread(bot);
    const badge = getBotStatusBadge(bot, unread);
    const subtitle = bot.preview?.trim() || 'AI 同事';

    const statusDot = (
      <span
        className={cn(
          'absolute size-2.5 rounded-full ring-2 ring-sidebar',
          badge.tone === 'running' && 'bg-emerald-500 animate-pulse',
          badge.tone === 'unread' && 'bg-primary',
        )}
        title={badge.label}
      />
    );

    // 首席：居中大头像（bot-lite 的 primary-tile）
    if (featured) {
      return (
        <Button
          key={bot.bot_id}
          variant="ghost"
          onClick={() => onSelectBot(bot.bot_id)}
          title={bot.name}
          className={cn(
            'mx-auto my-1 flex h-auto w-24 flex-col gap-1.5 rounded-xl px-1 pt-2 pb-1.5',
            selected && 'bg-sidebar-accent',
          )}
        >
          <span className="relative flex size-14 items-center justify-center rounded-full bg-muted text-2xl">
            {bot.avatar || '🤖'}
            <span className="absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full bg-amber-500 text-white ring-2 ring-sidebar">
              <Crown className="size-2.5" />
            </span>
            {(badge.tone === 'running' || badge.tone === 'unread') && (
              <span className="absolute top-0 right-0">{statusDot}</span>
            )}
          </span>
          <span className="max-w-full truncate text-xs font-medium">{bot.name}</span>
          {badge.tone === 'warning' && (
            <span className="rounded-full bg-warning-subtle px-1.5 text-2xs font-medium text-warning-subtle-foreground">
              {badge.label}
            </span>
          )}
        </Button>
      );
    }

    // 普通同事：头像 + 名称/副标题 + 右侧状态；悬停出现设定入口
    return (
      <div
        key={bot.bot_id}
        className={cn(
          'group relative flex min-h-13 items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors',
          selected ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'hover:bg-sidebar-accent/60',
        )}
      >
        <button
          type="button"
          onClick={() => onSelectBot(bot.bot_id)}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-lg">
            {bot.avatar || '🤖'}
          </span>
          <div className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-foreground">{bot.name}</span>
            <p className="m-0 truncate text-xs text-muted-foreground">{subtitle}</p>
          </div>
          {badge.tone === 'warning' && (
            <span className="shrink-0 rounded-full bg-warning-subtle px-1.5 py-0.5 text-2xs font-medium text-warning-subtle-foreground">
              {badge.label}
            </span>
          )}
          {badge.tone === 'running' && (
            <span className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-500" title={badge.label} />
          )}
          {badge.tone === 'unread' && <span className="size-2 shrink-0 rounded-full bg-primary" title="有新进展" />}
        </button>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => {
            onSelectBot(bot.bot_id);
            onOpenBotDetail(bot.bot_id);
          }}
          className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          title="岗位设定、记忆与巡检"
          aria-label={`${bot.name} 设定`}
        >
          <SlidersHorizontal />
        </Button>
      </div>
    );
  };

  return (
    <aside
      data-slot="bot-roster-sidebar"
      data-testid="bot-roster-sidebar"
      className="flex h-full w-66 shrink-0 flex-col border-r border-border bg-sidebar text-sidebar-foreground select-none"
    >
      {/* Top actions：参照 bot-lite，圆形「收起 / 搜索 / 新建」 */}
      <div className="flex h-13 shrink-0 items-center gap-1.5 px-3">
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full"
          onClick={onToggleCollapse}
          title="收起侧栏 (⌘B)"
          aria-label="收起侧栏"
        >
          <PanelLeftClose />
        </Button>
        <span className="flex-1" />
        <Button
          variant="secondary"
          size="icon"
          className={cn('rounded-full', filterOpen && 'bg-accent')}
          onClick={() => {
            setFilterOpen((v) => !v);
            setQuery('');
          }}
          aria-pressed={filterOpen}
          title="搜索同事"
          aria-label="搜索同事"
        >
          <Search />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={!connected}
            render={
              <Button
                variant="secondary"
                size="icon"
                className="rounded-full"
                title={connected ? '新建' : '请先连接云端控制面'}
                aria-label="新建"
              />
            }
          >
            <Plus />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-40 rounded-xl p-1">
            <DropdownMenuItem onClick={onOpenNewBot}>
              <UserPlus />
              添加 AI 同事
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {filterOpen && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setFilterOpen(false);
                  setQuery('');
                }
              }}
              placeholder="搜索同事姓名、职责或进展…"
              className="h-9 rounded-full bg-secondary pl-8 text-xs"
              autoFocus
            />
          </div>
        </div>
      )}

      {/* Global Pending Inbox Banner */}
      <div className="px-2.5 pt-2.5">
        <button
          type="button"
          onClick={onOpenPendingInbox}
          data-testid="open-pending-inbox-btn"
          className={cn(
            'flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors',
            pendingCount > 0
              ? 'border-warning/40 bg-warning-subtle text-warning-subtle-foreground hover:brightness-98'
              : 'border-sidebar-border bg-background/60 text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground',
          )}
        >
          <span className="flex items-center gap-2 text-xs font-medium">
            {pendingCount > 0 ? <Bell className="size-3.5 text-warning" /> : <Inbox className="size-3.5" />}
            <span>待我处理收件箱</span>
          </span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-xs font-semibold',
              pendingCount > 0
                ? 'bg-warning text-white'
                : 'bg-muted text-muted-foreground',
            )}
          >
            {pendingCount}
          </span>
        </button>
      </div>

      {/* Bot Roster Body */}
      <div className="flex-1 space-y-3 overflow-y-auto px-2.5 py-3">
        {!connected ? (
          <div className="rounded-xl border border-dashed border-border bg-background/50 p-3.5 text-xs">
            <div className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
              <PlugZap className="size-3.5 text-warning" />
              <span>尚未连接云端控制面</span>
            </div>
            <p className="mb-2.5 text-muted-foreground">
              连接 <code className="font-mono">bot-controld</code> 后将自动为你分配持久云电脑与首席总助。
            </p>
            {lastError && (
              <p className="mb-2 rounded bg-destructive/10 px-2 py-1 text-2xs text-destructive">
                {lastError}
              </p>
            )}
            <div className="flex flex-col gap-1.5">
              <Button
                size="sm"
                variant="default"
                className="w-full"
                onClick={openConnPanel}
              >
                配置云端连接
              </Button>
            </div>
          </div>
        ) : (
          <>
            {primaryBot && renderBotCard(primaryBot, true)}

            <section className="space-y-0.5">
              <div className="flex items-center gap-1.5 px-2 text-xs font-semibold text-muted-foreground">
                <span>专职同事</span>
                <em className="ml-auto text-xs font-medium not-italic tabular-nums">{specialistBots.length}</em>
              </div>
              {specialistBots.length === 0 ? (
                <button
                  type="button"
                  onClick={onOpenNewBot}
                  className="flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground hover:border-primary/40 hover:text-foreground"
                >
                  <span>按职责雇佣研发、PR 审查或值班哨兵</span>
                  <span className="font-medium text-primary">从岗位模板一键添加 →</span>
                </button>
              ) : (
                <div className="space-y-0.5">
                  {specialistBots.map((bot) => renderBotCard(bot, false))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* 左下角参照 bot-lite：头像 + 个人菜单；连接与云电脑状态在右上角 */}
      <div className="flex shrink-0 items-center gap-2.5 border-t border-sidebar-border px-4 pt-2.5 pb-3.5">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="secondary"
                size="icon"
                className="size-9 shrink-0 rounded-full text-sm font-semibold"
                title={userLabel}
                aria-label="个人菜单"
              />
            }
          >
            {userInitial}
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-64 rounded-xl p-1">
            <div className="flex items-baseline justify-between gap-2 px-2.5 pt-1.5 pb-2">
              <span className="truncate text-sm font-semibold" title={userLabel}>{userLabel}</span>
              <span className="shrink-0 text-2xs text-muted-foreground">{isAdmin ? '管理员' : '成员'}</span>
            </div>
            {onOpenUsageSummary && (
              <DropdownMenuItem disabled={!connected} onClick={onOpenUsageSummary} title="查看所有同事的 Token 用量汇总与趋势">
                <BarChart3 />
                用量
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            {desktopMode && (
              <DropdownMenuItem onClick={onOpenLocalFolder} title="切换本机绑定的工作目录">
                <FolderOpen />
                本机目录
              </DropdownMenuItem>
            )}
            {onOpenPlatformSettings && (
              <DropdownMenuItem onClick={onOpenPlatformSettings} title="自定义模型 (BYOK) 设置">
                <SlidersHorizontal />
                模型设置
              </DropdownMenuItem>
            )}
            {onOpenDeviceSettings && (
              <DropdownMenuItem onClick={onOpenDeviceSettings}>
                <Laptop />
                我的电脑
              </DropdownMenuItem>
            )}
            {onOpenAccountSettings && (
              <DropdownMenuItem onClick={onOpenAccountSettings} title="Cursor 账号连接与本地登录密码">
                <KeyRound />
                账号与连接
              </DropdownMenuItem>
            )}
            {isAdmin && onOpenAdminPanel && (
              <DropdownMenuItem onClick={onOpenAdminPanel} title="打开平台管理后台（用户、应用、内置 Bot 与公共技能）">
                <Shield />
                管理后台
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onOpenCommandPalette} title="全局命令面板">
              <Search />
              命令面板
              <DropdownMenuShortcut>⌘K</DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="outline"
          className="h-9 min-w-0 flex-1 justify-start rounded-full px-3.5 text-xs font-medium"
          disabled={!connected}
          onClick={onShowEcosystem}
          title={appsTitle}
        >
          <Blocks data-icon="inline-start" />
          <span className="min-w-0 flex-1 truncate text-left">连接应用</span>
          {connectedApps.length > 0 && (
            <span className="flex shrink-0 items-center" aria-hidden>
              {connectedApps.slice(0, 3).map((a, i) => (
                <i
                  key={a.id}
                  className={cn(
                    'relative flex size-5 items-center justify-center rounded-full bg-secondary text-2xs font-semibold not-italic text-secondary-foreground ring-2 ring-background',
                    i > 0 && '-ml-1.5',
                  )}
                >
                  {Array.from(a.name)[0]?.toUpperCase()}
                  {!a.ok && <b className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-destructive ring-1 ring-background" />}
                </i>
              ))}
            </span>
          )}
        </Button>
      </div>
    </aside>
  );
}
