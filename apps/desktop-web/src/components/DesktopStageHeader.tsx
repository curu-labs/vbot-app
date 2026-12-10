/**
 * 会话标题与工作区上下文；文件、变更、终端统一从这里打开。
 * 面板承载位置由 Desktop Shell 决定，标题栏不持有会话或终端状态。
 */
import { ArrowRightLeft, ArrowUp, ChevronRight, Crown, Diff, Download, Ellipsis, Folder, GitBranch, GitFork, Inbox, Monitor, Search, Settings, Terminal } from 'lucide-react';
import { useMemo } from 'react';
import { useStore } from '@vbot/ui/store/useStore';
import { shallow } from '@vbot/ui/store/createStore';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { postMessage } from '@vbot/ui/bridge';
import { selectCurrentReviewDraftComments } from '@vbot/ui/utils/reviewDraftScope';
import { sanitizeSessionTitle } from '@vbot/ui/utils/sanitizeTitle';
import { cn } from '@vbot/ui/lib/utils';
import { Button } from '@vbot/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@vbot/ui/components/dropdown-menu';
import type { BotSummary } from '../botClient.ts';
import type { InspectorTab } from './DesktopInspector';
import { DesktopBotStatusPill } from './DesktopBotStatusPill';

export interface DesktopStageHeaderProps {
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  activeInspectorTab: InspectorTab | null;
  /** 独立底部终端的展开状态；未传时兼容原 Inspector 终端。 */
  terminalOpen?: boolean;
  onToggleInspectorTab: (tab: InspectorTab) => void;
  onOpenCommandPalette: () => void;
  activeBot?: BotSummary | null;
  bots?: BotSummary[];
  botDetailOpen?: boolean;
  onToggleBotDetail?: () => void;
  onOpenTakeover?: () => void;
  onHandoffToBot?: (toBotId: string) => void;
  pendingCount?: number;
  onOpenPendingInbox?: () => void;
  desktopMode?: boolean;
  onOpenPlatformSettings?: () => void;
  onExportSessionMarkdown?: (sessionId: string) => Promise<void>;
}

export function DesktopStageHeader({
  sidebarCollapsed,
  onExpandSidebar,
  activeInspectorTab,
  terminalOpen,
  onToggleInspectorTab,
  onOpenCommandPalette,
  activeBot,
  bots = [],
  botDetailOpen = false,
  onToggleBotDetail,
  onOpenTakeover,
  onHandoffToBot,
  pendingCount = 0,
  onOpenPendingInbox,
  desktopMode = false,
  onOpenPlatformSettings,
  onExportSessionMarkdown,
}: DesktopStageHeaderProps) {
  const { t, language } = useI18n();
  const zh = language.startsWith('zh');
  const {
    pendingFileChanges,
    setMgmtOpen,
    setMgmtTab,
    currentWorktree,
    currentSessionId,
    historySessions,
    desktopWorkspaceState,
    changeLedgerBySession,
    reviewDraftComments,
    submitReviewDraftComments,
  } = useStore(
    (s) => ({
      pendingFileChanges: s.pendingFileChanges,
      setMgmtOpen: s.setMgmtOpen,
      setMgmtTab: s.setMgmtTab,
      currentWorktree: s.currentWorktree,
      currentSessionId: s.currentSessionId,
      historySessions: s.historySessions,
      desktopWorkspaceState: s.desktopWorkspaceState,
      changeLedgerBySession: s.changeLedgerBySession,
      reviewDraftComments: selectCurrentReviewDraftComments(s),
      submitReviewDraftComments: s.submitReviewDraftComments,
    }),
    shallow,
  );

  const workspaceName = desktopWorkspaceState?.workspaceName || 'VBot';
  const activeBranch = currentWorktree?.branch || desktopWorkspaceState?.gitBranch || null;
  const activeSessionTitle = useMemo(() => {
    if (!currentSessionId) return t('Common.NewChat');
    const found = historySessions.find((s) => s.id === currentSessionId);
    return found ? sanitizeSessionTitle(found.title, found.id) : t('Common.NewChat');
  }, [currentSessionId, historySessions, t]);

  const sessionLedgerCount = currentSessionId
    ? (changeLedgerBySession[currentSessionId]?.length ?? 0)
    : 0;
  const gitChangesCount = desktopWorkspaceState?.gitChanges?.length ?? 0;
  const changesBadgeCount = pendingFileChanges.length || sessionLedgerCount || gitChangesCount;
  const terminalVisible = terminalOpen ?? (activeInspectorTab === 'terminal');
  const labels = {
    commands: zh ? '搜索会话、文件与命令' : 'Search conversations, files and commands',
    panels: zh ? '会话工作区面板' : 'Conversation workspace panels',
    changes: zh ? '变更' : 'Changes',
    files: zh ? '文件' : 'Files',
    terminal: zh ? '终端' : 'Terminal',
    review: zh ? '发送审查意见' : 'Submit Review',
    more: zh ? '更多' : 'More',
  };
  const reviewLabel = `${labels.review} (${reviewDraftComments.length})`;
  const settingsLabel = zh ? '模型 (BYOK) 与平台管理' : t('Common.Settings');

  // 参照 bot-lite：左侧「头像 + 名字」药丸，右侧圆形图标按钮，低频入口收进「更多」菜单。
  const paneBtn = (active: boolean) => cn('relative rounded-full', active && 'bg-accent text-foreground');

  return (
    <header
      data-slot="desktop-stage-header"
      data-testid="desktop-stage-header"
      className="flex min-h-14 shrink-0 items-center justify-between gap-3 bg-background px-4 py-2.5 @max-[720px]/desktop-stage:gap-2 @max-[720px]/desktop-stage:px-2.5 @max-[420px]/desktop-stage:flex-wrap"
    >
      <div
        data-slot="desktop-stage-heading"
        className="flex min-w-0 flex-1 items-center gap-2.5 @max-[420px]/desktop-stage:basis-full"
      >
        {sidebarCollapsed && (
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full"
            data-slot="desktop-stage-expand-sidebar"
            onClick={onExpandSidebar}
            title={t('Common.ExpandSidebar')}
            aria-label={t('Common.ExpandSidebar')}
          >
            <ChevronRight />
          </Button>
        )}
        {activeBot ? (
          <Button
            variant="outline"
            data-slot="desktop-stage-title-block"
            className={cn('h-9 max-w-full min-w-0 gap-2 rounded-full bg-card py-0 pr-2.5 pl-1.5', botDetailOpen && 'bg-accent')}
            onClick={onToggleBotDetail}
            aria-pressed={botDetailOpen}
            title={`${activeBot.name} · ${activeSessionTitle}`}
          >
            <span className="relative flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-sm">
              {activeBot.avatar || '🤖'}
              {activeBot.is_primary && <Crown className="absolute -top-1 -right-1 size-3 text-amber-500" />}
            </span>
            <h1 data-slot="desktop-stage-title" className="m-0 truncate font-sans text-sm leading-5 font-medium">
              {activeBot.name}
            </h1>
            {activeBot.is_primary && (
              <span className="shrink-0 rounded-full bg-muted px-1.5 text-2xs font-normal text-muted-foreground">
                {zh ? '首席' : 'Lead'}
              </span>
            )}
            <ChevronRight className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', botDetailOpen && 'rotate-180')} />
          </Button>
        ) : (
          <h1 data-slot="desktop-stage-title" className="m-0 truncate font-sans text-sm font-medium" title={activeSessionTitle}>
            {activeSessionTitle}
          </h1>
        )}
        <div
          data-slot="desktop-stage-context"
          className="flex min-w-0 items-center gap-2.5 overflow-hidden text-xs leading-4 text-muted-foreground @max-[720px]/desktop-stage:hidden"
        >
          {activeBot?.role && <span className="truncate font-medium text-secondary-foreground">{activeBot.role}</span>}
          <span
            data-slot="desktop-stage-workspace"
            className="inline-flex max-w-[45%] min-w-0 items-center gap-1 [&_svg]:size-[11px] [&_svg]:shrink-0"
            title={desktopWorkspaceState?.workspaceRoot || workspaceName}
          >
            <Folder />
            <span className="truncate">{workspaceName}</span>
          </span>
          {activeBranch && (
            <span
              data-slot="desktop-stage-branch"
              data-worktree={currentWorktree ? 'true' : undefined}
              className="inline-flex min-w-0 items-center gap-1 font-mono [&_svg]:size-[11px] [&_svg]:shrink-0"
              title={
                currentWorktree
                  ? `${zh ? '独立 Worktree' : 'Isolated Worktree'}: ${currentWorktree.path}`
                  : `${zh ? '分支' : 'Branch'}: ${activeBranch}`
              }
            >
              <GitBranch />
              <span className="truncate">{activeBranch}</span>
              {currentWorktree && (
                <span data-slot="desktop-stage-isolation" className="shrink-0 text-2xs text-primary">
                  worktree
                </span>
              )}
            </span>
          )}
        </div>
      </div>

      <div
        data-slot="desktop-stage-actions"
        className="flex shrink-0 items-center gap-1 @max-[420px]/desktop-stage:w-full @max-[420px]/desktop-stage:justify-end"
      >
        <DesktopBotStatusPill />
        {onOpenPendingInbox && pendingCount > 0 && (
          <Button
            variant="warning-subtle"
            className="h-8 rounded-full px-2.5 text-xs"
            onClick={onOpenPendingInbox}
            title="打开待我处理收件箱 (⌥⇧I)"
          >
            <Inbox className="size-3.5" />
            <span className="@max-[720px]/desktop-stage:hidden">待办</span>
            <span className="rounded-full bg-warning px-1.5 text-2xs font-bold text-white">{pendingCount}</span>
          </Button>
        )}
        {reviewDraftComments.length > 0 && (
          <Button
            data-slot="desktop-stage-review-submit"
            data-testid="stage-submit-review-btn"
            className="rounded-full"
            onClick={() => submitReviewDraftComments(true)}
            title={reviewLabel}
            aria-label={reviewLabel}
          >
            <ArrowUp />
            <span data-slot="desktop-stage-action-label" className="@max-[720px]/desktop-stage:hidden">
              {labels.review}
            </span>
            <span>({reviewDraftComments.length})</span>
          </Button>
        )}
        <div
          data-slot="desktop-stage-inspector-group"
          className="flex shrink-0 items-center gap-0.5"
          role="group"
          aria-label={labels.panels}
        >
          <Button
            variant="ghost"
            size="icon"
            data-slot="desktop-stage-pane-btn"
            data-pane="files"
            data-active={activeInspectorTab === 'files' ? 'true' : 'false'}
            data-testid="stage-toggle-files"
            className={paneBtn(activeInspectorTab === 'files')}
            onClick={() => onToggleInspectorTab('files')}
            title={labels.files}
            aria-label={labels.files}
            aria-pressed={activeInspectorTab === 'files'}
          >
            <Folder />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            data-slot="desktop-stage-pane-btn"
            data-pane="changes"
            data-active={activeInspectorTab === 'changes' ? 'true' : 'false'}
            data-testid="stage-toggle-changes"
            className={paneBtn(activeInspectorTab === 'changes')}
            onClick={() => onToggleInspectorTab('changes')}
            title={labels.changes}
            aria-label={changesBadgeCount > 0 ? `${labels.changes} (${changesBadgeCount})` : labels.changes}
            aria-pressed={activeInspectorTab === 'changes'}
          >
            <Diff />
            {changesBadgeCount > 0 && (
              <strong
                data-slot="desktop-stage-pane-badge"
                className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-2xs leading-4 text-primary-foreground"
              >
                {changesBadgeCount}
              </strong>
            )}
          </Button>
          {desktopMode && (
            <Button
              variant="ghost"
              size="icon"
              data-slot="desktop-stage-pane-btn"
              data-pane="terminal"
              data-active={terminalVisible ? 'true' : 'false'}
              data-testid="stage-toggle-terminal"
              className={paneBtn(terminalVisible)}
              onClick={() => onToggleInspectorTab('terminal')}
              title={labels.terminal}
              aria-label={labels.terminal}
              aria-pressed={terminalVisible}
            >
              <Terminal />
            </Button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full"
          data-slot="desktop-stage-icon-btn"
          data-testid="stage-command-palette-trigger"
          onClick={onOpenCommandPalette}
          title={labels.commands}
          aria-label={labels.commands}
        >
          <Search />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="rounded-full"
                title={labels.more}
                aria-label={labels.more}
              />
            }
          >
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-48 rounded-xl p-1">
            {activeBot && onOpenTakeover && (
              <DropdownMenuItem onClick={onOpenTakeover} title="打开持久云电脑远程桌面（登录 / 验证码人工接管）">
                <Monitor />
                云桌面
              </DropdownMenuItem>
            )}
            {activeBot && onHandoffToBot && bots.length > 1 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger title="将当前对话上下文一键转交给专职同事继续推进（Handoff Fork）">
                  <ArrowRightLeft />
                  移交同事
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-auto min-w-44 rounded-xl p-1">
                  {bots
                    .filter((b) => b.bot_id !== activeBot.bot_id)
                    .map((b) => (
                      <DropdownMenuItem key={b.bot_id} onClick={() => onHandoffToBot(b.bot_id)}>
                        <span>{b.avatar || '🤖'}</span>
                        <span className="truncate">{b.name}</span>
                      </DropdownMenuItem>
                    ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {currentSessionId && onExportSessionMarkdown && (
              <DropdownMenuItem
                data-testid="stage-export-markdown-btn"
                onClick={() => {
                  void onExportSessionMarkdown(currentSessionId);
                }}
              >
                <Download />
                {zh ? '导出为 Markdown' : 'Export as Markdown'}
              </DropdownMenuItem>
            )}
            {currentSessionId && (
              <DropdownMenuItem
                data-testid="stage-fork-thread-btn"
                title={zh ? '按住 Shift 同时创建独立 Worktree' : 'Shift+Click to fork into an isolated worktree'}
                onClick={(e) => {
                  postMessage({
                    type: 'forkThread',
                    sourceSessionId: currentSessionId,
                    createWorktree: Boolean(currentWorktree) || e.shiftKey,
                  });
                }}
              >
                <GitFork />
                {zh ? '分叉当前线程' : 'Fork thread'}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                if (onOpenPlatformSettings) {
                  onOpenPlatformSettings();
                } else {
                  setMgmtTab('providers');
                  setMgmtOpen(true);
                }
              }}
            >
              <Settings />
              {settingsLabel}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
