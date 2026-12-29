import { useMemo, useState } from 'react';
import {
  BarChart3, CalendarClock, ChevronDown, ChevronRight, Crown, Ellipsis, FolderClosed,
  Inbox, KeyRound, Laptop, Moon, PanelLeftClose, PanelLeftOpen, Palette, Plug, PlugZap, Plus,
  RefreshCw, Search, Shield, SlidersHorizontal, Sun, Users,
} from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { useThemeMode } from '@vbot/ui/hooks/useThemeMode';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuShortcut, DropdownMenuTrigger,
} from '@vbot/ui/components/dropdown-menu';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotSnapshot, ConnectionStatus } from '../cloudBotBridge.ts';
import type { BotSummary, PendingInboxItem } from '../botClient.ts';
import { BotAvatar } from './BotAvatar.tsx';
import { botRoleLabel, teammateStatus } from './botIdentity.ts';

const appIcons = import.meta.glob<string>('../assets/apps/*.svg', { eager: true, import: 'default' });

export interface BotRosterSidebarProps {
  onConnect: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  bots: BotSummary[];
  activeBot: BotSummary | null;
  pendingItems: PendingInboxItem[];
  connectionStatus: ConnectionStatus;
  connectedApps?: Array<{ id: string; slug: string; name: string; ok: boolean }>;
  authState?: CloudBotSnapshot['auth'];
  lastError: string | null;
  isBotUnread: (bot: BotSummary) => boolean;
  onSelectBot: (botId: string) => void;
  onOpenBotDetail: (botId: string) => void;
  onOpenNewBot: () => void;
  onOpenPendingInbox: () => void;
  onOpenDeliverables: () => void;
  onOpenRoutines: () => void;
  onToggleTheme: () => void;
  onOpenCommandPalette: () => void;
  onShowEcosystem: () => void;
  onOpenPlatformSettings?: () => void;
  onOpenTeam?: () => void;
  onOpenUsageSummary?: () => void;
  onOpenDeviceSettings?: () => void;
  onOpenAccountSettings?: () => void;
  onOpenAppearanceSettings?: () => void;
  onOpenAboutSettings?: () => void;
  updateBadge?: boolean;
  isAdmin?: boolean;
  onOpenAdminPanel?: () => void;
}

const iconButton = 'inline-flex size-[30px] shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/6 hover:text-foreground focus-visible:outline-1 focus-visible:outline-ring disabled:opacity-40 [&>svg]:size-4 [&>svg]:stroke-[1.65]';

export function BotRosterSidebar({
  onConnect, collapsed, onToggleCollapse, bots, activeBot, pendingItems, connectionStatus,
  connectedApps = [], authState, lastError, isBotUnread, onSelectBot, onOpenBotDetail,
  onOpenNewBot, onOpenPendingInbox, onOpenDeliverables, onOpenRoutines, onToggleTheme,
  onOpenCommandPalette, onShowEcosystem, onOpenPlatformSettings, onOpenTeam, onOpenUsageSummary,
  onOpenDeviceSettings, onOpenAccountSettings, onOpenAppearanceSettings, onOpenAboutSettings, updateBadge = false, isAdmin = false, onOpenAdminPanel,
}: BotRosterSidebarProps) {
  const [teamOpen, setTeamOpen] = useState(true);
  const zh = useI18n().language.startsWith('zh');
  const theme = useThemeMode();
  const pendingCount = pendingItems.length;
  const themeLabel = theme === 'dark'
    ? (zh ? '切换至浅色' : 'Switch to light mode')
    : (zh ? '切换至深色' : 'Switch to dark mode');
  const roster = useMemo(
    () => [...bots].sort((a, b) => Number(b.is_primary) - Number(a.is_primary)),
    [bots],
  );
  const connected = connectionStatus === 'connected';
  const userLabel = (authState?.displayName || authState?.username || authState?.userId || '').trim() || (zh ? '我' : 'Me');
  const userInitial = Array.from(userLabel)[0]?.toUpperCase() || '?';
  const userAvatar = (
    <span aria-hidden className="grid size-[26px] shrink-0 place-items-center rounded-full bg-[var(--vc-user-avatar)] text-sm font-medium text-[var(--vc-user-avatar-foreground)]">
      {userInitial}
    </span>
  );
  const appsBroken = connectedApps.some((a) => !a.ok);
  const appsTitle = !connected
    ? (zh ? '连接云端后才能连接应用' : 'Connect to the cloud to manage apps')
    : connectedApps.length === 0
      ? (zh ? '连接外部账号，再选择要授权的同事' : 'Connect accounts, then grant access to teammates')
      : (zh
        ? `已连接 ${connectedApps.length} 个应用${appsBroken ? '，有连接待检查' : ''}`
        : `Connections: ${connectedApps.length}${appsBroken ? ' · Some need attention' : ''}`);
  const navButton = cn(
    'relative flex h-9 w-full items-center gap-[11px] rounded-md text-[length:calc(13.5px*var(--vc-font-scale,1))] hover:bg-foreground/6 disabled:opacity-50 [&>svg]:size-[17px] [&>svg]:stroke-[1.65] [&>svg]:text-muted-foreground',
    collapsed ? 'justify-center' : 'px-2.5',
  );
  const toggleLabel = collapsed ? (zh ? '展开侧栏' : 'Expand sidebar') : (zh ? '收起侧栏' : 'Collapse sidebar');
  const addLabel = zh ? '添加 AI 同事' : 'Add teammate';
  const connectLabel = zh ? '配置云端连接' : 'Configure cloud connection';
  const nav = [
    { name: zh ? '待我处理' : 'Pending inbox', Icon: Inbox, open: onOpenPendingInbox, inbox: true },
    { name: zh ? '交付物' : 'Deliverables', Icon: FolderClosed, open: onOpenDeliverables },
    { name: zh ? '例行工作' : 'Routines', Icon: CalendarClock, open: onOpenRoutines },
  ];
  const search = zh ? '搜索对话与交付物' : 'Search chats & files';

  return (
    <aside
      data-slot={collapsed ? 'bot-roster-rail' : 'bot-roster-sidebar'}
      data-testid="bot-roster-sidebar"
      aria-label={zh ? '我的团队' : 'My team'}
      className={cn(
        'flex h-full shrink-0 flex-col border-r border-border bg-sidebar text-foreground select-none',
        collapsed ? 'w-[54px] px-1.5 max-[806px]:hidden' : 'w-[clamp(226px,19.2vw,270px)] px-[11px] max-[806px]:w-[min(90vw,282px)] max-[806px]:shadow-pop',
      )}
    >
      <div className={cn('flex h-14 shrink-0 items-center', collapsed ? 'justify-center' : 'gap-[7px] pr-0.5 pl-[9px]')}>
        {!collapsed && (
          <>
            {/* The same whale fluke as the native VBot application icon. */}
            <svg viewBox="212 240 600 544" className="h-[25px] w-[22px] fill-current text-link dark:text-[#8cced1]" aria-hidden>
              <path d="M236 326C347 297 443 346 512 432C581 346 677 297 788 326C774 440 695 501 592 525C573 584 545 648 512 704C479 648 451 584 432 525C329 501 250 440 236 326Z" />
            </svg>
            <span className="mr-auto text-xl font-semibold tracking-[-.2px] dark:text-neutral-200">VBot</span>
          </>
        )}
        <button
          type="button" className={iconButton} onClick={onToggleCollapse}
          title={`${toggleLabel} (⌘B)`} aria-label={toggleLabel}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </button>
      </div>

      <button
        type="button" onClick={onOpenCommandPalette} aria-label={search} title={`${search} (⌘K)`}
        className={cn(
          'flex h-[33px] shrink-0 items-center gap-2 rounded-md text-left text-[length:calc(12.5px*var(--vc-font-scale,1))] text-muted-foreground hover:bg-foreground/6 hover:text-foreground',
          collapsed ? 'justify-center' : 'border border-border bg-muted/70 px-[9px]',
        )}
      >
        <Search size={16} strokeWidth={1.65} className="shrink-0" />
        {!collapsed && <><span className="flex-1 truncate">{search}</span><kbd className="text-sm">⌘ K</kbd></>}
      </button>

      <nav aria-label={zh ? '团队工作' : 'Team work'} className="mt-[13px] mb-2 grid shrink-0 gap-px border-b border-border pb-[15px]">
        {nav.map(({ name, Icon, open, inbox }) => {
          const label = inbox ? `${name} (${pendingCount})` : name;
          return (
            <button key={name} type="button" data-testid={inbox ? 'open-pending-inbox-btn' : undefined}
              onClick={open} className={navButton} title={label} aria-label={label}>
              <Icon />
              {!collapsed && <span>{name}</span>}
              {inbox && pendingCount > 0 && (
                <span className={cn(
                  'min-w-[19px] rounded-[7px] bg-primary/15 px-1.5 text-center text-[length:calc(11.5px*var(--vc-font-scale,1))] leading-[19px] font-semibold text-link tabular-nums dark:bg-primary/30',
                  collapsed ? 'absolute -top-0.5 -right-1' : 'ml-auto',
                )}>
                  {pendingCount > 99 ? '99+' : pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className={cn('flex h-[34px] shrink-0 items-center', collapsed ? 'justify-center' : 'justify-between pr-px pl-[9px]')}>
        {!collapsed && (
          <button
            type="button" onClick={() => setTeamOpen((open) => !open)}
            aria-expanded={teamOpen || !connected} disabled={!connected} aria-controls="bot-roster"
            className="flex h-7 items-center gap-1.5 rounded-sm pr-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            {teamOpen || !connected ? <ChevronDown size={14} strokeWidth={1.6} /> : <ChevronRight size={14} strokeWidth={1.6} />}
            {zh ? 'AI 同事' : 'AI teammates'}
          </button>
        )}
        <button
          type="button" className={iconButton} onClick={onOpenNewBot} disabled={!connected}
          title={connected ? addLabel : (zh ? '请先连接云端' : 'Connect to the cloud first')} aria-label={addLabel}
        >
          <Plus />
        </button>
      </div>

      <div id="bot-roster" className="min-h-0 flex-1 overflow-y-auto pt-[3px] pb-3" hidden={!collapsed && !teamOpen && connected}>
        {!connected ? (
          <div className={cn('text-sm text-muted-foreground', collapsed ? 'flex justify-center' : 'space-y-2.5 px-2.5 py-3')}>
            {!collapsed && (
              <>
                <p>{connectionStatus === 'disconnected'
                  ? (zh ? '连接云端后即可使用 AI 同事。' : 'Connect to start working with your team.')
                  : (zh ? '正在连接云端…' : 'Connecting to the cloud…')}</p>
                {lastError && <p className="break-words text-destructive">{lastError}</p>}
              </>
            )}
            <Button size={collapsed ? 'icon-sm' : 'sm'} variant="outline" onClick={onConnect}
              aria-label={connectLabel} title={connectLabel}>
              <PlugZap />
              {!collapsed && connectLabel}
            </Button>
          </div>
        ) : roster.length === 0 && !collapsed ? (
          <button type="button" onClick={onOpenNewBot} className="w-full px-3 py-3 text-left text-sm text-muted-foreground hover:text-foreground">
            {zh ? '从岗位模板添加同事' : 'Add a teammate from a role template'}
          </button>
        ) : (
          roster.map((bot) => {
            const selected = activeBot?.bot_id === bot.bot_id;
            const status = teammateStatus(bot, pendingItems, isBotUnread(bot), zh);
            const role = botRoleLabel(bot, zh);
            const label = `${bot.name} · ${role} · ${status.label}`;
            return (
              <div
                key={bot.bot_id}
                className={cn(
                  'group relative my-px flex items-center rounded-lg',
                  collapsed ? 'h-[42px]' : 'h-[clamp(47px,6vh,56px)]',
                  selected ? 'bg-sidebar-accent' : 'hover:bg-foreground/6',
                )}
              >
                <button
                  type="button" onClick={() => onSelectBot(bot.bot_id)} aria-label={label} aria-pressed={selected}
                  title={bot.preview ? `${label}\n${bot.preview}` : label}
                  className={cn(
                    'flex h-full min-w-0 flex-1 items-center gap-[11px] rounded-lg text-left focus-visible:-outline-offset-2',
                    collapsed ? 'justify-center' : 'pr-2.5 pl-2',
                  )}
                >
                  <BotAvatar bot={bot} className={selected ? undefined : 'saturate-[.78] group-hover:filter-none'} />
                  {!collapsed && (
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-[5px] text-[length:calc(13.5px*var(--vc-font-scale,1))] font-medium dark:text-neutral-200">
                        <span className="truncate">{bot.name}</span>
                        {bot.is_primary && <Crown size={13} strokeWidth={1.6} className="shrink-0 text-warning" aria-label={zh ? '首席同事' : 'Chief assistant'} />}
                      </span>
                      <span className="mt-px block truncate text-[length:calc(11.5px*var(--vc-font-scale,1))] leading-[1.45] text-muted-foreground">{role}</span>
                    </span>
                  )}
                  {status.tone !== 'idle' && (
                    <span
                      className={cn(
                        'flex max-w-[46%] shrink-0 items-center gap-1.5 text-[length:calc(11.5px*var(--vc-font-scale,1))]',
                        collapsed ? 'absolute right-0.5 bottom-1.5' : 'group-hover:hidden group-has-[:focus-visible]:hidden',
                        status.tone === 'warning' ? 'text-warning' : status.tone === 'running' ? 'text-success' : 'text-link',
                      )}
                      aria-hidden
                    >
                      <i className="size-1.5 shrink-0 rounded-full bg-current" />
                      {!collapsed && <span className="truncate">{status.label}</span>}
                    </span>
                  )}
                </button>
                {!collapsed && (
                  <button
                    type="button" onClick={() => onOpenBotDetail(bot.bot_id)}
                    aria-label={zh ? `${bot.name} 设定` : `Settings for ${bot.name}`}
                    title={zh ? '岗位设定、记忆与巡检' : 'Role, memory and routines'}
                    className={cn(iconButton, 'mr-1 hidden group-hover:inline-flex group-has-[:focus-visible]:inline-flex')}
                  >
                    <SlidersHorizontal />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="mt-auto shrink-0 pb-2">
        <button
          type="button" className={cn(navButton, 'mb-[7px]')} disabled={!connected}
          onClick={onShowEcosystem} title={appsTitle} aria-label={zh ? '应用连接' : 'App connections'}
        >
          <Plug />
          {!collapsed && (
            <>
              <span className="flex-1 truncate text-left">{zh ? '应用连接' : 'App connections'}</span>
              <span className="flex items-center gap-[7px]" aria-hidden>
                {connectedApps.slice(0, 3).map((app) => {
                  const icon = appIcons[`../assets/apps/${app.slug}.svg`];
                  return icon ? (
                    <img key={app.id} src={icon} title={app.name} alt="" draggable={false}
                      className={cn('size-[15px] object-contain',
                        app.slug === 'github' || app.slug === 'plane' ? 'dark:invert-75' : 'saturate-90')} />
                  ) : (
                    <span key={app.id} title={app.name} className="grid size-4 place-items-center rounded bg-foreground/10 text-xs font-medium">
                      {Array.from(app.name)[0]?.toUpperCase()}
                    </span>
                  );
                })}
              </span>
            </>
          )}
          {appsBroken && <span className="absolute top-1 right-1.5 size-1.5 rounded-full bg-destructive" aria-hidden />}
        </button>
        <div className={cn('flex items-center gap-1.5 border-t border-border', collapsed ? 'flex-col pt-1.5' : 'pt-3 pr-[3px] pb-1 pl-[9px]')}>
          {!collapsed && (
            <>
              {userAvatar}
              <span className="min-w-0 flex-1 truncate text-base" title={userLabel}>{userLabel}</span>
            </>
          )}
          <button type="button" className={iconButton} onClick={onToggleTheme} aria-label={themeLabel} title={themeLabel}>
            {theme === 'dark' ? <Sun /> : <Moon />}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(iconButton, 'relative')}
              title={userLabel}
              aria-label={(zh ? '个人菜单' : 'Account menu') + (updateBadge ? (zh ? '（有可用更新）' : ' (update available)') : '')}
            >
              {collapsed ? userAvatar : <Ellipsis />}
              {updateBadge && <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-primary ring-2 ring-sidebar" aria-hidden />}
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-64 rounded-xl p-1">
              <div className="flex items-baseline justify-between gap-2 px-2.5 pt-1.5 pb-2">
                <span className="truncate text-sm font-semibold" title={userLabel}>{userLabel}</span>
                <span className="shrink-0 text-2xs text-muted-foreground">{isAdmin ? (zh ? '管理员' : 'Admin') : (zh ? '成员' : 'Member')}</span>
              </div>
              {onOpenUsageSummary && (
                <DropdownMenuItem disabled={!connected} onClick={onOpenUsageSummary} title={zh ? '查看所有同事的 Token 用量汇总与趋势' : 'View team token usage'}>
                  <BarChart3 />{zh ? '用量' : 'Usage'}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              {onOpenTeam && (
                <DropdownMenuItem disabled={!connected} onClick={onOpenTeam} title={zh ? '所有同事共享的记忆、技能、工具与应用连接' : 'Memory, skills, tools and apps shared by all teammates'}>
                  <Users />{zh ? '团队' : 'Team'}
                </DropdownMenuItem>
              )}
              {onOpenPlatformSettings && (
                <DropdownMenuItem onClick={onOpenPlatformSettings} title={zh ? '自定义模型 (BYOK) 设置' : 'Bring your own key (BYOK)'}>
                  <SlidersHorizontal />{zh ? '模型设置' : 'Model settings'}
                </DropdownMenuItem>
              )}
              {onOpenDeviceSettings && (
                <DropdownMenuItem onClick={onOpenDeviceSettings}>
                  <Laptop />{zh ? '我的电脑' : 'My computer'}
                </DropdownMenuItem>
              )}
              {onOpenAccountSettings && (
                <DropdownMenuItem onClick={onOpenAccountSettings}>
                  <KeyRound />{zh ? '账号与连接' : 'Account & connections'}
                </DropdownMenuItem>
              )}
              {onOpenAppearanceSettings && (
                <DropdownMenuItem onClick={onOpenAppearanceSettings}>
                  <Palette />{zh ? '外观与语言' : 'Appearance & language'}
                </DropdownMenuItem>
              )}
              {onOpenAboutSettings && (
                <DropdownMenuItem onClick={onOpenAboutSettings}>
                  <RefreshCw />{zh ? '关于与更新' : 'About & updates'}
                  {updateBadge && <span className="ml-auto size-1.5 rounded-full bg-primary" />}
                </DropdownMenuItem>
              )}
              {isAdmin && onOpenAdminPanel && (
                <DropdownMenuItem onClick={onOpenAdminPanel}>
                  <Shield />{zh ? '管理后台' : 'Admin console'}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onOpenCommandPalette}>
                <Search />
                {zh ? '命令面板' : 'Command palette'}
                <DropdownMenuShortcut>⌘K</DropdownMenuShortcut>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </aside>
  );
}
