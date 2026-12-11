/**
 * DesktopChatStage —— 桌面端专属中央工作区舞台（组件级复用 @vbot/ui，告别插件端单栏整页照搬）。
 *
 * 与 VSCode 插件端 ChatView 的核心区别：
 * 1. 顶部以会话标题与真实工作区上下文为主，集中提供命令和面板入口。
 * 2. 按需组合 @vbot/ui 的核心领域组件（MessageStream / Composer / PermissionCard / TodoWidget 等），
 *    剔除插件端冗余的侧滑历史 Drawer 与全屏遮罩 FileViewerPanel。
 * 3. 当右侧 Changes 审查抽屉已展开时，自动隐藏输入框上方重复的 PendingChangesBar。
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Activity, Lock, Monitor, ShieldAlert, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import {
  EmptyState,
  DesktopGettingStarted,
  MessageStream,
  PermissionCard,
  approvalIdentityKey,
  Composer,
  PendingChangesBar,
  CompactSuggestion,
  ErrorLine,
  ErrorToasts,
  SubagentSubView,
  useChatStageController,
} from '@vbot/ui/index';
import { cn } from '@vbot/ui/lib/utils';
import type { BotSummary } from '../botClient.ts';
import type { TakeoverCard } from '../chat/c2Chat.ts';
import type { InspectorTab } from './DesktopInspector';
import { DesktopStageHeader } from './DesktopStageHeader';

const HIGH_ENTROPY_SECRET_RE =
  /\b(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{16,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,})\b/;

export interface DesktopChatStageProps {
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  activeInspectorTab: InspectorTab | null;
  terminalOpen?: boolean;
  onToggleInspectorTab: (tab: InspectorTab) => void;
  onOpenCommandPalette: () => void;
  activeBot?: BotSummary | null;
  bots?: BotSummary[];
  botDetailOpen?: boolean;
  onToggleBotDetail?: () => void;
  onOpenVaultIntegrations?: () => void;
  onOpenTakeover?: () => void;
  pendingCount?: number;
  onOpenPendingInbox?: () => void;
  desktopMode?: boolean;
  onOpenPlatformSettings?: () => void;
  onStartOnboarding?: (botId: string) => Promise<void>;
  onExportSessionMarkdown?: (sessionId: string) => Promise<void>;
  /** 输入框底栏的宿主控件。 */
  composerFootExtra?: ReactNode;
  /** 员工此刻在做什么（C2 activity），空闲时为 null。 */
  activityText?: string | null;
  /** 员工等待你接管云电脑的待办；只有 takeover.release 能完成它们。 */
  takeovers?: readonly TakeoverCard[];
  onOpenTakeoverCard?: (card: TakeoverCard) => void;
}

export function DesktopChatStage({
  sidebarCollapsed,
  onExpandSidebar,
  activeInspectorTab,
  terminalOpen,
  onToggleInspectorTab,
  onOpenCommandPalette,
  activeBot,
  bots,
  botDetailOpen,
  onToggleBotDetail,
  onOpenVaultIntegrations,
  onOpenTakeover,
  pendingCount,
  onOpenPendingInbox,
  desktopMode = false,
  onOpenPlatformSettings,
  onStartOnboarding,
  onExportSessionMarkdown,
  composerFootExtra,
  activityText,
  takeovers,
  onOpenTakeoverCard,
}: DesktopChatStageProps) {
  const [secretPasteWarn, setSecretPasteWarn] = useState(false);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const {
    messages,
    subagentRuns,
    error,
    mgmtOpen,
    teamsOpen,
    usageOpen,
    setMgmtOpen,
    setTeamsOpen,
    setUsageOpen,
    childToolCalls,
    visibleApproval,
    subagentViewOpen,
    selectedSubagentId,
    setSelectedSubagentId,
    closeSubagentView,
  } = useChatStageController({ ignoreViewerOnEscape: true });

  useEffect(() => {
    if (mgmtOpen || usageOpen || teamsOpen) {
      setMgmtOpen(false);
      setUsageOpen(false);
      setTeamsOpen(false);
      onOpenPlatformSettings?.();
    }
  }, [mgmtOpen, usageOpen, teamsOpen, setMgmtOpen, setUsageOpen, setTeamsOpen, onOpenPlatformSettings]);

  return (
    <div
      id="panel"
      data-slot="desktop-stage"
      className="@container/desktop-stage flex h-full w-full min-h-0 min-w-0 flex-col bg-background text-foreground"
    >
      <DesktopStageHeader
        sidebarCollapsed={sidebarCollapsed}
        onExpandSidebar={onExpandSidebar}
        activeInspectorTab={activeInspectorTab}
        terminalOpen={terminalOpen}
        onToggleInspectorTab={onToggleInspectorTab}
        onOpenCommandPalette={onOpenCommandPalette}
        activeBot={activeBot}
        bots={bots}
        botDetailOpen={botDetailOpen}
        onToggleBotDetail={onToggleBotDetail}
        onOpenTakeover={onOpenTakeover}
        pendingCount={pendingCount}
        onOpenPendingInbox={onOpenPendingInbox}
        desktopMode={desktopMode}
        onOpenPlatformSettings={onOpenPlatformSettings}
        onExportSessionMarkdown={onExportSessionMarkdown}
      />

      {subagentViewOpen && (
        <SubagentSubView
          selectedRunId={selectedSubagentId}
          onSelectRun={setSelectedSubagentId}
          onBack={closeSubagentView}
          childToolCalls={childToolCalls}
        />
      )}

      <div
        data-slot="desktop-stage-body"
        className={cn(
          'relative flex min-h-0 flex-1 flex-col overflow-hidden [&_[data-slot=message-scroller-content]]:mx-auto [&_[data-slot=message-scroller-content]]:w-full [&_[data-slot=message-scroller-content]]:max-w-[940px] [&_[data-slot=message-scroller-viewport]]:px-[clamp(18px,5cqw,48px)] [&_[data-slot=message-scroller-viewport]]:pt-4.5 [&_[data-slot=message-scroller-viewport]]:pb-3',
          subagentViewOpen && 'hidden',
        )}
      >
        {messages.length === 0 ? (
          <EmptyState
            onboardingSlot={
              activeBot ? (
                <div
                  data-slot="bot-empty-onboarding"
                  className="mt-4 flex w-full max-w-[520px] flex-col items-center gap-3 rounded-xl border border-border bg-card/85 px-5 py-4 text-center"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <span className="text-lg">{activeBot.avatar || '🤖'}</span>
                    <span>{activeBot.name}</span>
                  </div>
                  <p className="m-0 text-xs leading-relaxed text-muted-foreground">
                    {activeBot.turn_status === 'running'
                      ? '正在为你准备首次引导开场，请稍候…'
                      : '新同事已就位。点击下方按钮开始首次角色引导，或直接在输入框交代具体任务。'}
                  </p>
                  {activeBot.turn_status !== 'running' && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {onStartOnboarding && (
                        <button
                          type="button"
                          disabled={onboardingBusy}
                          onClick={async () => {
                            setOnboardingBusy(true);
                            try {
                              await onStartOnboarding(activeBot.bot_id);
                            } finally {
                              setOnboardingBusy(false);
                            }
                          }}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Sparkles className="size-3.5" />
                          <span>{onboardingBusy ? '启动引导中…' : '开始角色引导'}</span>
                        </button>
                      )}
                      {onOpenPlatformSettings && (
                        <button
                          type="button"
                          onClick={onOpenPlatformSettings}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-secondary-foreground hover:bg-muted hover:text-foreground"
                        >
                          <SlidersHorizontal className="size-3.5" />
                          <span>模型设置</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <DesktopGettingStarted />
              )
            }
          />
        ) : (
          <MessageStream
            messages={messages}
            subagentRuns={subagentRuns}
            childToolCalls={childToolCalls}
          />
        )}

        <ErrorToasts />

        <div
          data-slot="desktop-stage-dock"
          onPasteCapture={(e) => {
            const pasted = e.clipboardData?.getData('text') ?? '';
            if (HIGH_ENTROPY_SECRET_RE.test(pasted)) {
              e.preventDefault();
              setSecretPasteWarn(true);
            }
          }}
          className="mx-auto flex w-full max-w-[964px] shrink-0 flex-col px-[clamp(6px,calc(5cqw-12px),36px)] [&_#composer]:rounded-[18px] [&_#composer]:shadow-none [&_#composer:focus-within]:shadow-[0_0_0_1px_var(--vc-border)]"
        >
          {activityText && (
            <div
              data-slot="bot-activity-line"
              role="status"
              aria-live="polite"
              className="mb-1.5 flex min-w-0 items-center gap-1.5 px-2 text-xs text-muted-foreground"
            >
              <Activity className="size-3.5 shrink-0 animate-pulse text-primary" aria-hidden />
              <span className="min-w-0 truncate">
                {activeBot ? `${activeBot.name}：` : ''}
                {activityText}
              </span>
            </div>
          )}

          {(takeovers ?? []).map((card) => (
            <div
              key={card.actionId}
              data-slot="takeover-card"
              className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5 text-xs"
            >
              <div className="flex min-w-0 items-start gap-2">
                <Monitor className="mt-0.5 size-4 shrink-0 text-primary" />
                <div className="min-w-0">
                  <div className="font-medium text-foreground">需要你接管云电脑：{card.reason}</div>
                  {card.url && <div className="truncate font-mono text-2xs text-muted-foreground">{card.url}</div>}
                </div>
              </div>
              {onOpenTakeoverCard && (
                <button
                  type="button"
                  onClick={() => onOpenTakeoverCard(card)}
                  className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border-0 bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-92"
                >
                  打开云桌面接管
                </button>
              )}
            </div>
          ))}

          {secretPasteWarn && (
            <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-700 dark:text-amber-300">
              <div className="flex items-center gap-2">
                <ShieldAlert className="size-4 shrink-0" />
                <span>
                  检测到高熵密钥（Token / API Key / JWT）粘贴操作！为防止明文进入聊天记录与模型上下文，已自动拦截，请存入控制面加密凭据库。
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {onOpenVaultIntegrations && (
                  <button
                    type="button"
                    onClick={() => {
                      setSecretPasteWarn(false);
                      onOpenVaultIntegrations();
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2.5 py-1 text-2xs font-medium hover:bg-amber-500/30"
                  >
                    <Lock className="size-3" /> 打开连接授权加密保管
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSecretPasteWarn(false)}
                  className="rounded p-0.5 hover:bg-amber-500/20"
                  aria-label="关闭提示"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
          )}

          {error && !error.recoverable && <ErrorLine error={error} />}

          {visibleApproval ? (
            <PermissionCard
              key={approvalIdentityKey(visibleApproval)}
              approval={visibleApproval}
            />
          ) : null}

          {/* 当右侧 Changes 抽屉未打开时才展示底部待审折叠条，避免双处重复 */}
          {activeInspectorTab !== 'changes' && <PendingChangesBar />}
          <CompactSuggestion />
          <Composer footExtra={composerFootExtra} />
        </div>
      </div>
    </div>
  );
}
