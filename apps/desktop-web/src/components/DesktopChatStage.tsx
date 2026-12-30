import { useEffect, useMemo, useState } from 'react';
import { Activity, ShieldCheck, ChevronRight, Lock, Monitor, ShieldAlert, SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { useStore } from '@vbot/ui/store/useStore';
import { DeliveryStatus, type DeliveryControls } from './ChatDeliverable';
import { isOutgoing } from '../chat/actionReview';
import { TeammateStart } from './TeammateStart';
import type { useReturnWindow } from './WorkBrief';
import type { CloudBotBridgeController } from '../cloudBotBridge';
import { DesktopMessage } from './DesktopMessage';
import { BotAvatar } from './BotAvatar';
import { BotExportCard, useExportDrafts } from './BotExportCard';
import { botRoleLabel } from './botIdentity';
import {
  EmptyState,
  MessageStream,
  PermissionCard,
  approvalIdentityKey,
  Composer,
  ErrorLine,
  ErrorToasts,
  useChatStageController,
} from '@vbot/ui/index';
import type { BotSummary, PendingInboxItem } from '../botClient.ts';
import { onboardingSetupKind, type TakeoverCard } from '../chat/c2Chat.ts';
import type { InspectorTab } from './DesktopInspector';
import { DesktopStageHeader } from './DesktopStageHeader';
import { OnboardingSetupCard } from './OnboardingSetupCard';
import { ChatPendingActionCard, type InlineApprovalSubmit } from './ChatActionCards';
import { MemoryUpdateDialog, MemoryUpdateNotice, type MemoryUpdate } from './MemoryUpdateNotice.tsx';

const HIGH_ENTROPY_SECRET_RE =
  /\b(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{16,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,})\b/;

export interface DesktopChatStageProps extends DeliveryControls {
  controller: CloudBotBridgeController;
  onExpandSidebar: () => void;
  activeInspectorTab: InspectorTab | null;
  onToggleInspectorTab: (tab: InspectorTab) => void;
  onOpenCommandPalette: () => void;
  activeBot?: BotSummary | null;
  failedSessionId: string | null;
  bots: BotSummary[];
  period?: ReturnType<typeof useReturnWindow>;
  isBotUnread: (bot: BotSummary) => boolean;
  jump?: { botId: string; messageId: string };
  onJumped: () => void;
  onOpenBrief: () => void;
  onOpenApps: () => void;
  appsRev: number;
  connected: boolean;
  focusMode: boolean;
  onToggleFocus: () => void;
  onSelectBot: (id: string) => void;
  onConnect: () => void;
  onCreateBot: () => void;
  botDetailOpen?: boolean;
  onToggleBotDetail?: () => void;
  onOpenVaultIntegrations?: () => void;
  onOpenTakeover?: () => void;
  pendingItems: PendingInboxItem[];
  onOpenPendingInbox?: () => void;
  onRespondApproval?: InlineApprovalSubmit;
  onOnboardingCompleted?: () => void;
  onOpenPlatformSettings?: () => void;
  /** 平台模型或个人网关是否可用，null 表示未知。 */
  llmReady?: boolean | null;
  onExportSessionMarkdown?: (sessionId: string) => Promise<void>;
  /** 员工此刻在做什么（C2 activity），空闲时为 null。 */
  activityText?: string | null;
  /** 员工等待你接管云电脑的待办；只有 takeover.release 能完成它们。 */
  takeovers?: readonly TakeoverCard[];
  onOpenTakeoverCard?: (card: TakeoverCard) => void;
}

export function DesktopChatStage({
  controller,
  onExpandSidebar,
  activeInspectorTab,
  onToggleInspectorTab,
  onOpenCommandPalette,
  activeBot,
  failedSessionId,
  bots,
  botDetailOpen,
  onToggleBotDetail,
  onOpenVaultIntegrations,
  onOpenTakeover,
  pendingItems,
  onOpenPendingInbox,
  onRespondApproval,
  onOnboardingCompleted,
  onOpenPlatformSettings,
  llmReady,
  onExportSessionMarkdown,
  isBotUnread,
  period,
  jump,
  onJumped,
  onOpenBrief,
  onOpenApps,
  appsRev,
  deliveries,
  onReview,
  onOpenWork,
  onOpenRoutines,
  connected,
  focusMode,
  onToggleFocus,
  onSelectBot,
  onConnect,
  onCreateBot,
  activityText,
  takeovers,
  onOpenTakeoverCard,
}: DesktopChatStageProps) {
  const zh = useI18n().language === 'zh-CN';
  const controls = { deliveries, onReview, onOpenWork, onOpenRoutines };
  const [dismissed, setDismissed] = useState<string>();
  const loading = useStore((state) => state.isLoading);
  const currentSessionId = useStore((state) => state.currentSessionId);
  const [secretPasteWarn, setSecretPasteWarn] = useState(false);
  // 记忆更新提示：同 bot-lite，只在新增/改写后显示一行，点开看该作用域的记忆。
  const [memoryNotice, setMemoryNotice] = useState<(MemoryUpdate & { sessionId: string })>();
  const [memoryOpen, setMemoryOpen] = useState(false);
  const activeSessionId = activeBot?.session_id;
  useEffect(() => {
    if (!activeSessionId) return;
    const onMemoryChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ sessionId?: string; payload?: { scope?: string; memory_id?: string; action?: string } }>).detail;
      if (detail?.sessionId !== activeSessionId) return;
      const action = detail.payload?.action ?? '';
      if (action && action !== 'save' && action !== 'replace') return;
      setMemoryNotice({
        sessionId: activeSessionId,
        scope: detail.payload?.scope === 'team' ? 'team' : 'bot',
        memoryId: detail.payload?.memory_id ?? '',
      });
    };
    window.addEventListener('vbot:memory-changed', onMemoryChanged);
    return () => window.removeEventListener('vbot:memory-changed', onMemoryChanged);
  }, [activeSessionId]);
  useEffect(() => { setMemoryOpen(false); }, [activeSessionId]);
  const memoryPrompt = memoryNotice && memoryNotice.sessionId === activeSessionId ? memoryNotice : null;
  const {
    messages,
    subagentRuns,
    error,
    childToolCalls,
    visibleApproval,
  } = useChatStageController({ ignoreViewerOnEscape: true });

  const accountLabel = zh ? '连接云端' : 'Connect to cloud';
  const createLabel = zh ? '添加 AI 同事' : 'Add an AI teammate';
  const ready = connected && activeBot;
  const showWelcome = !activeBot || !messages.length;
  const permissions = zh ? '同事授权' : 'App access';
  const work = zh ? '查看工作记录' : 'View activity';
  const activity = activityText || ((loading || activeBot?.turn_status === 'running') && !visibleApproval && !takeovers?.length
    ? (zh ? '工作中…' : 'Working…') : null);
  const placeholder = !ready
    ? (connected ? createLabel : accountLabel)
    : (zh ? `给${activeBot.name}发消息…` : `Message ${activeBot.name}…`);
  const switching = !!ready && currentSessionId !== activeBot.session_id;
  const blocked = !ready ? placeholder
    : switching ? (zh ? '正在切换对话，请稍候。' : 'Switching conversations…')
    : llmReady === false ? (zh ? '请先配置模型，再发送消息。' : 'Configure a model before sending.')
    : undefined;

  const { prompts, files, lastReply } = useMemo(() => {
    const prompts = new Map<string, string>();
    const files = new Set<string>();
    let request = '';
    let lastReply = '';
    for (const m of messages) {
      if (m.role === 'user') request = m.content;
      if (m.role !== 'assistant') continue;
      lastReply = m.id;
      if (m.deliverables?.length) prompts.set(m.id, request);
      for (const f of m.deliverables ?? []) if (f.deliverable_id) files.add(f.deliverable_id);
    }
    return { prompts, files, lastReply };
  }, [messages]);
  // 分享卡片：每次 bot_export 的草稿挂在它之后的第一条同事回复下面，和 bot-lite 的 export_ready 一样留在对话流里
  const drafts = useExportDrafts(controller, connected ? activeBot : null);
  const draftsByMessage = useMemo(() => {
    const map = new Map<string, string[]>();
    const replies = messages.filter(m => m.role === 'assistant');
    for (const d of drafts) {
      const at = replies.find(m => m.timestamp && Date.parse(m.timestamp) >= d.at) ?? replies[replies.length - 1];
      if (at) map.set(at.id, [...(map.get(at.id) ?? []), d.id]);
    }
    return map;
  }, [messages, drafts]);
  const latestDraft = drafts[drafts.length - 1]?.id;
  const unread = bots.filter(b => b.bot_id !== activeBot?.bot_id && isBotUnread(b)).length;
  const summary = [
    pendingItems.length && (zh ? pendingItems.length + ' 件事等你处理' : 'Pending requests · ' + pendingItems.length),
    unread && (zh ? unread + ' 位同事有新进展' : 'Teammates with updates · ' + unread),
  ].filter(Boolean).join(zh ? '，' : ' · ');
  const brief = ready && (activeBot.is_primary || period?.returned) && summary ? (
    <aside className="mb-2 flex flex-wrap items-center gap-x-3 text-[length:calc(13.5px*var(--vc-font-scale,1))] leading-6 text-muted-foreground">
      {summary}
      <button type="button" onClick={onOpenBrief} className="inline-flex items-center gap-1 text-[length:calc(13px*var(--vc-font-scale,1))] text-link hover:underline">
        {zh ? '查看简报' : 'Team brief'}<ChevronRight size={13}/>
      </button>
    </aside>
  ) : null;
  const livePending = visibleApproval
    ? controller.getPendingAction(
        currentSessionId,
        visibleApproval.toolCallId,
        visibleApproval.confirmationId || visibleApproval.id,
      )
    : undefined;
  const approval = visibleApproval && pendingItems.find(item =>
    item.session_id === currentSessionId && item.action_id === (visibleApproval.confirmationId || visibleApproval.id));
  const activePendingAction = livePending ?? approval;
  const setupKind = onboardingSetupKind(activePendingAction);
  // Without a matching file ID the action belongs to the conversation, never
  // to an arbitrary nearby file. Keep outstanding actions visible after reload.
  // When an unlinked pending outgoing action is already rendered inline by
  // ChatPendingActionCard, avoid duplicating it as a separate DeliveryStatus bar.
  const inlineActionShown = Boolean(
    ready && visibleApproval && !switching && !setupKind
    && visibleApproval.type !== 'user_question'
    && activePendingAction && onRespondApproval,
  );
  const inlineOutgoingActionId = inlineActionShown && activePendingAction && isOutgoing(activePendingAction)
    ? activePendingAction.action_id
    : undefined;
  const unlinked = deliveries.rows.filter(row => row.actionId && !row.fileIds.some(id => files.has(id)));
  const pending = unlinked.filter(row => row.status === 'pending' && row.actionId !== inlineOutgoingActionId);
  const recent = unlinked.find(row => row.status !== 'pending');
  const standalone = pending.length ? pending : recent && recent.actionId !== dismissed ? [recent] : [];

  return (
    <div
      id="panel"
      data-slot="desktop-stage"
      className="@container/desktop-stage flex h-full w-full min-h-0 min-w-0 flex-col bg-background text-foreground"
    >
      <DesktopStageHeader
        focusMode={focusMode}
        onToggleFocus={onToggleFocus}
        onOpenBrief={connected ? onOpenBrief : onConnect}
        onOpenAccess={connected ? onOpenVaultIntegrations : undefined}
        onExpandSidebar={onExpandSidebar}
        activeInspectorTab={activeInspectorTab}
        onToggleInspectorTab={onToggleInspectorTab}
        onOpenCommandPalette={onOpenCommandPalette}
        activeBot={activeBot}
        botDetailOpen={botDetailOpen}
        onToggleBotDetail={onToggleBotDetail}
        onOpenTakeover={onOpenTakeover}
        pendingItems={pendingItems}
        onOpenPendingInbox={onOpenPendingInbox}
        onExportSessionMarkdown={onExportSessionMarkdown}
      />

      <div
        data-slot="desktop-stage-body"
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden [&_[data-slot=message-scroller-content]]:mx-auto [&_[data-slot=message-scroller-content]]:w-full [&_[data-slot=message-scroller-content]]:max-w-[802px] [&_[data-slot=message-scroller-viewport]]:px-[clamp(18px,5cqw,48px)] [&_[data-slot=message-scroller-viewport]]:pt-4.5 [&_[data-slot=message-scroller-viewport]]:pb-3"
      >
        {!lastReply && !switching && brief && <div className="mx-auto w-full max-w-[834px] px-4 pt-3">{brief}</div>}
        {switching ? (
          <div role="status" className="m-auto text-sm text-muted-foreground">
            {failedSessionId === activeBot.session_id ? (
              <>
                {zh ? '暂时无法加载对话。' : 'Unable to load this conversation.'}
                <button type="button" className="ml-2 text-link hover:underline" onClick={() => onSelectBot(activeBot.bot_id)}>
                  {zh ? '重试' : 'Retry'}
                </button>
              </>
            ) : blocked}
          </div>
        ) : showWelcome ? (
          <EmptyState
            emblem={ready ? <BotAvatar bot={activeBot} size={72} /> : undefined}
            heading={ready ? activeBot.name : 'VBot'}
            subtitle={ready ? botRoleLabel(activeBot, zh) : (zh ? '你的 AI 同事工作台' : 'Your AI team workspace')}
            onboardingSlot={
              !ready ? (
                <button
                  type="button"
                  className="mt-6 rounded-md px-3 py-1.5 text-sm text-link hover:bg-muted"
                  onClick={connected ? onCreateBot : onConnect}
                >
                  {connected ? createLabel : accountLabel} →
                </button>
              ) : (
                <TeammateStart key={activeBot.bot_id} bot={activeBot} controller={controller} appsRev={appsRev} onGrants={onOpenVaultIntegrations}/>
              )
            }
          />
        ) : (
          <MessageStream
            jumpTo={jump?.botId === activeBot?.bot_id ? jump : undefined}
            onJumped={onJumped}
            renderRow={activeBot && activeBot.session_id === currentSessionId ? (message, previous, body) => {
              const drafts = draftsByMessage.get(message.id);
              const showMemory = lastReply === message.id && memoryPrompt;
              return (
                <DesktopMessage
                  message={message}
                  controls={controls}
                  brief={lastReply === message.id ? brief : undefined}
                  task={prompts.get(message.id)}
                  extra={drafts?.length || showMemory ? (
                    <>
                      {drafts?.map(id => (
                        <BotExportCard key={id} draftId={id} controller={controller} bot={activeBot} superseded={id !== latestDraft} />
                      ))}
                      {showMemory && <MemoryUpdateNotice update={memoryPrompt} onOpen={() => setMemoryOpen(true)} />}
                    </>
                  ) : undefined}
                  previous={previous}
                  bot={activeBot}
                  controller={controller}
                  onOpenDetails={onToggleBotDetail}
                >
                  {body}
                </DesktopMessage>
              );
            } : undefined}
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
          className="mx-auto flex max-h-[75%] w-full max-w-[836px] shrink-0 flex-col overflow-y-auto pt-1.5 pb-3 [&>*]:shrink-0"
        >
          {activity && ready && !switching && (
            <button
              type="button"
              data-slot="bot-activity-line"
              title={work}
              aria-expanded={activeInspectorTab === 'work'}
              onClick={() => onToggleInspectorTab('work')}
              className="mx-3 mb-1.5 flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Activity className="size-3.5 shrink-0 text-primary motion-safe:animate-pulse" aria-hidden />
              <span className="min-w-0 flex-1 truncate" role="status">{activity}</span>
              <span className="shrink-0 text-link">{zh ? '查看详情' : 'Details'}</span>
              <ChevronRight className="size-3" />
            </button>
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
                  <div className="font-medium text-foreground">{zh ? '需要你接管云电脑' : 'Take over the cloud desktop'} · {card.reason}</div>
                  {card.url && <div className="truncate font-mono text-2xs text-muted-foreground">{card.url}</div>}
                </div>
              </div>
              {onOpenTakeoverCard && (
                <button
                  type="button"
                  onClick={() => onOpenTakeoverCard(card)}
                  className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border-0 bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-92"
                >
                  {zh ? '接管云桌面' : 'Take over'}
                </button>
              )}
            </div>
          ))}

          {secretPasteWarn && (
            <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-2 text-xs text-warning">
              <div className="flex items-center gap-2">
                <ShieldAlert className="size-4 shrink-0" />
                <span>
                  {zh ? '粘贴内容可能包含密钥，已拦截。请在应用连接中添加凭据。' : 'Paste blocked. This may contain a secret. Add credentials through Connections.'}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSecretPasteWarn(false);
                    onOpenApps();
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-warning/20 px-2.5 py-1 text-2xs font-medium hover:bg-warning/30"
                >
                  <Lock className="size-3" /> {zh ? '应用连接' : 'Connections'}
                </button>
                <button
                  type="button"
                  onClick={() => setSecretPasteWarn(false)}
                  className="rounded p-0.5 hover:bg-warning/20"
                  aria-label={zh ? '关闭提示' : 'Dismiss'}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
          )}

          {error && !error.recoverable && <ErrorLine error={error} />}

          {ready && llmReady === false && (
            <div
              data-slot="llm-not-ready-banner"
              className="mx-3 mb-2 flex items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-2 text-xs text-warning"
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="size-4 shrink-0" />
                <span>{zh ? '请先配置模型，再开始对话。' : 'Configure a model to start chatting.'}</span>
              </div>
              {onOpenPlatformSettings && (
                <button
                  type="button"
                  onClick={onOpenPlatformSettings}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-warning/20 px-2.5 py-1 text-2xs font-medium hover:bg-warning/30"
                >
                  <SlidersHorizontal className="size-3" /> {zh ? '去配置模型' : 'Configure'}
                </button>
              )}
            </div>
          )}

          {ready && !switching && standalone.map(row => (
            <div key={row.actionId} className="mx-3 mb-2 flex items-center rounded-xl border border-border bg-card [&>div]:flex-1">
              <DeliveryStatus {...controls} row={row}/>
              {row.status !== 'pending' && (
                <button type="button" className="mr-2 rounded p-1 text-muted-foreground hover:bg-muted"
                  aria-label={zh ? '收起发送状态' : 'Dismiss delivery status'} onClick={() => setDismissed(row.actionId)}>
                  <X size={14}/>
                </button>
              )}
            </div>
          ))}
          {ready && visibleApproval && !switching && setupKind && activePendingAction ? (
            <OnboardingSetupCard
              key={approvalIdentityKey(visibleApproval)}
              kind={setupKind}
              action={activePendingAction}
              botName={activeBot.name}
              controller={controller}
              onCompleted={onOnboardingCompleted}
            />
          ) : ready && visibleApproval && !switching && visibleApproval.type === 'user_question' ? (
            <PermissionCard
              key={approvalIdentityKey(visibleApproval)}
              approval={visibleApproval}
            />
          ) : inlineActionShown && activePendingAction && onRespondApproval ? (
            <ChatPendingActionCard
              key={approvalIdentityKey(visibleApproval!)}
              item={activePendingAction}
              controller={controller}
              onRespondApproval={onRespondApproval}
            />
          ) : ready && visibleApproval && !switching && (!approval || !isOutgoing(approval)) ? (
            <button type="button" onClick={() => approval ? onReview(approval.action_id) : onOpenPendingInbox?.()}
              className="mx-3 mb-2 flex min-w-0 items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-left text-[length:calc(13px*var(--vc-font-scale,1))] hover:bg-muted">
              <ShieldAlert className="shrink-0 text-warning" size={16}/>
              <span className="min-w-0 flex-1 truncate">{approval?.reason || visibleApproval.summary || visibleApproval.toolName}</span>
              <span className="shrink-0 text-link">{zh ? '核对请求' : 'Review request'}</span><ChevronRight size={14}/>
            </button>
          ) : null}

          {activeBot && <Composer
            placeholder={placeholder}
            footExtra={ready && (
              <button
                type="button"
                className="mr-1 inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={onOpenVaultIntegrations}
                title={permissions}
                aria-label={permissions}
              >
                <ShieldCheck size={15} strokeWidth={1.6} />
                <span className="@max-[360px]/desktop-stage:hidden">{permissions}</span>
              </button>
            )}
            sendBlockedReason={blocked}
          />}
        </div>
      </div>

      {activeBot && memoryNotice && memoryNotice.sessionId === activeSessionId && (
        <MemoryUpdateDialog
          update={memoryNotice}
          bot={activeBot}
          controller={controller}
          open={memoryOpen}
          onClose={() => setMemoryOpen(false)}
        />
      )}
    </div>
  );
}
