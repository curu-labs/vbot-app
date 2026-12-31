import { useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Inbox, Monitor, Send } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@vbot/ui/components/dialog';
import { Button } from '@vbot/ui/components/button';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import { useStore } from '@vbot/ui/store/useStore';
import { BotAvatar } from './BotAvatar.tsx';
import { ApprovalReview, type ApprovalDraft, type ApprovalSubmit } from './ApprovalReview.tsx';
import { ScheduleActionCard, SkillActionCard } from './ChatActionCards.tsx';
import { InboxQuestions, type AnswerDrafts } from './InboxQuestions.tsx';
import { pendingActionError } from '../chat/pendingActions.ts';
import { fixedApprovalReview, isComment, isOutgoing, isPrResolveThread, scheduleActionKind, skillActionKind } from '../chat/actionReview.ts';
import { onboardingSetupKind } from '../chat/c2Chat.ts';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary, PendingInboxItem } from '../botClient.ts';
import type { PendingActionKind } from '../transport/c2.ts';

interface PendingInboxModalProps {
  open: boolean;
  bots: BotSummary[];
  items: PendingInboxItem[];
  focusActionId?: string | null;
  controller: CloudBotBridgeController;
  onClose: () => void;
  onJumpToBot: (botId?: string, sessionId?: string) => void;
  onOpenTakeover?: (botId: string, targetUrl?: string) => void;
  onRespondApproval: ApprovalSubmit;
  onRefresh: () => void;
}

type Filter = 'all' | PendingActionKind;
const filters: Filter[] = ['all', 'approval', 'question', 'takeover'];
interface Draft extends ApprovalDraft {
  answers?: AnswerDrafts;
  busy?: boolean;
  error?: string;
  handled?: boolean;
}

export function PendingInboxModal({
  open, bots, items, focusActionId, controller, onClose, onJumpToBot, onOpenTakeover, onRespondApproval, onRefresh,
}: PendingInboxModalProps) {
  const { language } = useI18n();
  const zh = language.startsWith('zh');
  const labels = zh
    ? { all: '全部', approval: '待审批', question: '待回答', takeover: '待接管' }
    : { all: 'All', approval: 'Approvals', question: 'Questions', takeover: 'Takeovers' };
  const [filter, setFilter] = useState<Filter>('all');
  const [drafts, setDrafts] = useState(new Map<string, Draft>());
  const [notice, setNotice] = useState('');
  const inFlight = useRef(new Set<string>());
  const session = useRef(0);

  // Keep edits in memory across filters, polling and opening the same action
  // from chat. Discard them once the server removes the corresponding action.
  useEffect(() => {
    const active = new Set(items.map(item => item.action_id));
    setDrafts(prev => [...prev.keys()].some(id => !active.has(id))
      ? new Map([...prev].filter(([id]) => active.has(id))) : prev);
  }, [items]);
  useEffect(() => {
    session.current++;
    setFilter('all');
    setNotice('');
  }, [open, focusActionId]);

  const pending = items.filter(i => !drafts.get(i.action_id)?.handled);
  const focused = focusActionId ? pending.find(i => i.action_id === focusActionId) : undefined;
  const count = (key: Filter) => key === 'all' ? pending.length : pending.filter(i => i.kind === key).length;
  const showFilters = !focusActionId && (pending.length > 3 || filter !== 'all');
  const displayed = focusActionId
    ? focused ? [focused] : []
    : pending.filter(i => filter === 'all' || i.kind === filter).sort((a, b) => b.created_at_ms - a.created_at_ms);
  const outgoing = focused && isOutgoing(focused);
  const focusedScheduleKind = scheduleActionKind(focused);
  const focusedSkillKind = skillActionKind(focused);
  const focusedSetupKind = onboardingSetupKind(focused);

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent
        data-slot="pending-inbox"
        className="flex max-h-[min(94dvh,820px)] flex-col gap-0 overflow-hidden rounded-[15px] p-0 shadow-pop sm:max-w-[min(512px,92vw)]"
      >
        <DialogTitle className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border py-3 pr-12 pl-5 text-[length:calc(15px*var(--vc-font-scale,1))] font-medium">
          {outgoing ? <Send className="size-4 text-muted-foreground" /> : <Inbox className="size-4 text-muted-foreground" />}
          {outgoing ? (zh ? '核对并发送' : 'Review and send')
            : focusedScheduleKind === 'create' ? (zh ? '新建定时任务' : 'New scheduled task')
            : focusedScheduleKind === 'update' ? (zh ? '修改定时任务' : 'Update scheduled task')
            : focusedScheduleKind === 'delete' ? (zh ? '删除定时任务' : 'Delete scheduled task')
            : focusedSkillKind === 'save' ? (zh ? '保存云端技能' : 'Save cloud skill')
            : focusedSkillKind === 'delete' ? (zh ? '删除云端技能' : 'Delete cloud skill')
            : focusedSetupKind === 'app_grant' ? (zh ? '应用授权' : 'App access')
            : focusedSetupKind ? (zh ? '引导设置' : 'Setup')
            : focused ? labels[focused.kind] : (zh ? '待我处理' : 'Pending inbox')}
          {!focusActionId && pending.length > 0 && <span className="tabular-nums">· {pending.length}</span>}
        </DialogTitle>
        {showFilters && (
          <div role="group" aria-label={zh ? '筛选待办' : 'Filter requests'} className="flex shrink-0 flex-wrap gap-x-4 border-b border-border px-5 pt-2">
            {filters.map(kind => (
              <button
                type="button" key={kind} aria-pressed={filter === kind}
                className={cn(
                  'shrink-0 border-b-2 py-2 text-sm hover:text-foreground',
                  filter === kind ? 'border-link text-foreground' : 'border-transparent text-muted-foreground',
                )}
                onClick={() => { setFilter(kind); setNotice(''); }}
              >
                {labels[kind]} <span className="tabular-nums">{count(kind)}</span>
              </button>
            ))}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-5">
          {notice && (
            <div role="status" className="my-4 flex items-start gap-2 rounded-lg bg-muted px-3 py-2.5 text-base">
              <Check className="mt-0.5 size-4 shrink-0 text-link" />{notice}
            </div>
          )}
          {!displayed.length && !notice && (
            <div role="status" className="py-10 text-center text-base text-muted-foreground">
              {focusActionId ? (zh ? '此事项已不在待办列表中，请在对话里核对结果。' : 'This request is no longer pending. Check the chat for updates.')
                : filter === 'all' ? (zh ? '暂无待处理事项' : 'All caught up')
                : (zh ? '暂无' + labels[filter] + '事项' : 'No matching requests')}
            </div>
          )}
          {displayed.map(item => {
            const id = item.action_id;
            const draft = drafts.get(id) ?? {};
            const employee = bots.find(bot => bot.bot_id === item.bot_id || bot.session_id === item.session_id);
            const preview = item.preview;
            const setupKind = onboardingSetupKind(item);
            const schedKind = scheduleActionKind(item);
            const skKind = skillActionKind(item);
            const fixed = fixedApprovalReview(item, zh);
            const reason = fixed ? undefined : item.reason || preview?.description;
            const setupHeading = setupKind === 'channel_connect' || setupKind === 'feishu_connect'
              ? (zh ? '连接飞书应用' : 'Connect Feishu')
              : setupKind === 'channel_pair' || setupKind === 'feishu_pair'
                ? (zh ? '绑定飞书私聊' : 'Pair Feishu DM')
                : setupKind === 'app_connect'
                  ? (zh ? '连接外部应用' : 'Connect app')
                  : setupKind === 'app_grant'
                    ? (zh ? '授权使用应用' : 'Grant app access')
                    : '';
            const heading = fixed ? fixed.title
              : isOutgoing(item) ? (zh ? '发送消息' : 'Send message')
              : isComment(item) ? (zh ? '提交评审意见' : 'Post review')
              : isPrResolveThread(item) ? (zh ? '标记评审已解决' : 'Resolve review thread')
              : schedKind === 'create' ? (zh ? '新建定时任务' : 'New scheduled task')
              : schedKind === 'update' ? (zh ? '修改定时任务' : 'Update scheduled task')
              : schedKind === 'delete' ? (zh ? '删除定时任务' : 'Delete scheduled task')
              : skKind === 'save' ? (zh ? '保存云端技能' : 'Save cloud skill')
              : skKind === 'delete' ? (zh ? '删除云端技能' : 'Delete cloud skill')
              : setupHeading || labels[item.kind];
            function jump() {
              useStore.setState({ preferredApprovalId: item.action_id });
              onClose();
              onJumpToBot(item.bot_id, item.session_id);
            }
            function update(change: Draft) {
              setDrafts(prev => new Map(prev).set(id, { ...prev.get(id), ...change }));
            }
            async function submit(perform: () => Promise<void>, success: string) {
              if (draft.handled || inFlight.current.has(id)) return;
              const origin = session.current;
              inFlight.current.add(id);
              update({ busy: true, error: '' });
              setNotice('');
              try {
                await perform();
                update({ handled: true, busy: false });
                if (focusActionId && id === focusActionId) {
                  onClose();
                } else if (origin === session.current) {
                  setNotice(success);
                }
              } catch (error) {
                update({ error: pendingActionError(error), busy: false });
              } finally {
                inFlight.current.delete(id);
                if (item.kind === 'question') onRefresh();
              }
            }
            return (
              <article
                key={id} data-action-id={id}
                className="space-y-3 border-b border-border py-5 last:border-b-0"
              >
                <header className="flex min-w-0 items-center gap-2">
                  <BotAvatar bot={employee ?? { avatar: item.bot_avatar }} size={27} />
                  <span className={cn('min-w-0 flex-1 text-base font-medium', fixed ? 'whitespace-pre-wrap wrap-anywhere' : 'truncate')}>
                    {employee?.name || item.bot_name || (zh ? '同事' : 'Teammate')} · {heading}
                  </span>
                  {item.created_at_ms > 0 && (
                    <time className="shrink-0 text-sm text-muted-foreground tabular-nums"
                      title={new Date(item.created_at_ms).toLocaleString(language)}>
                      {new Date(item.created_at_ms).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hour12: false })}
                    </time>
                  )}
                  <Button variant="ghost" size="icon-xs" className="text-muted-foreground"
                    aria-label={zh ? '查看对话' : 'View chat'} title={zh ? '查看对话' : 'View chat'} onClick={jump}>
                    <ExternalLink />
                  </Button>
                </header>
                {reason && reason !== heading && <p className="text-base leading-relaxed wrap-anywhere">{reason}</p>}
                <fieldset disabled={draft.busy} aria-busy={draft.busy} className="m-0 min-w-0 border-0 p-0">
                  {item.kind === 'question' ? (
                    <InboxQuestions
                      item={item} drafts={draft.answers ?? new Map()} update={answers => update({ answers })}
                      onJump={jump}
                      onAnswer={answers => {
                        const skipped = !Object.keys(answers).length;
                        void submit(
                          () => controller.respondAction(item, { answers, ...(skipped ? { feedback: zh ? '用户跳过了提问' : 'Question skipped' } : {}) }),
                          skipped ? (zh ? '已跳过问题。' : 'Question skipped.') : (zh ? '已回复' + item.bot_name + '。' : 'Reply sent.'),
                        );
                      }}
                    />
                  ) : item.kind === 'takeover' ? (
                    <div className="space-y-3">
                      {preview?.target_url && <div className="font-mono text-sm break-all text-muted-foreground">{preview.target_url}</div>}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm text-muted-foreground">
                          {zh ? '在云电脑中完成操作后，再选择「已完成并交还」。' : 'When finished, select “Done and hand back” in the cloud desktop.'}
                        </span>
                        {onOpenTakeover && (
                          <Button onClick={() => {
                            onClose();
                            onOpenTakeover(item.bot_id, preview?.target_url);
                          }}><Monitor />{zh ? '接管云电脑' : 'Take over'}</Button>
                        )}
                      </div>
                    </div>
                  ) : setupKind === 'channel_connect' || setupKind === 'channel_pair' || setupKind === 'feishu_connect' || setupKind === 'feishu_pair' || setupKind === 'app_connect' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm text-muted-foreground">
                        {setupKind === 'channel_connect' || setupKind === 'feishu_connect'
                          ? (zh ? '请在对话中的飞书引导卡片里扫码创建或填写凭据。' : 'Complete Feishu setup in the chat setup card.')
                          : setupKind === 'channel_pair' || setupKind === 'feishu_pair'
                            ? (zh ? '请在对话中的配对卡片里复制指令并完成绑定。' : 'Complete Feishu DM pairing in the chat setup card.')
                            : (zh ? '请在对话中的应用连接卡片里安全填写凭据或网页登录。' : 'Connect the app in the chat setup card.')}
                      </span>
                      <Button onClick={jump}>{zh ? '前往对话完成设置' : 'Open setup card'}</Button>
                    </div>
                  ) : setupKind === 'app_grant' ? (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => void submit(
                          () => onRespondApproval(item, 'deny', { feedback: zh ? '用户暂不授权使用该应用' : 'User declined app access' }),
                          zh ? '已拒绝本次应用授权。' : 'App access declined.',
                        )}
                      >
                        {zh ? '暂不授权' : 'Not now'}
                      </Button>
                      <Button
                        type="button"
                        onClick={() => void submit(
                          () => onRespondApproval(item, 'allow_once'),
                          zh ? '已授权同事使用该应用。' : 'App access granted.',
                        )}
                      >
                        {zh ? '授权使用' : 'Grant access'}
                      </Button>
                    </div>
                  ) : schedKind ? (
                    <ScheduleActionCard
                      embedded
                      item={item}
                      controller={controller}
                      onRespondApproval={async (_action, decision, options) => {
                        await submit(
                          () => onRespondApproval(item, decision, options),
                          decision === 'deny'
                            ? (zh ? '已取消定时任务操作。' : 'Schedule change cancelled.')
                            : (zh ? '已完成定时任务变更。' : 'Schedule updated.'),
                        );
                      }}
                    />
                  ) : skKind ? (
                    <SkillActionCard
                      embedded
                      item={item}
                      controller={controller}
                      onRespondApproval={async (_action, decision, options) => {
                        await submit(
                          () => onRespondApproval(item, decision, options),
                          decision === 'deny'
                            ? (zh ? '已取消技能操作。' : 'Skill change cancelled.')
                            : (zh ? '已完成云端技能变更。' : 'Skill updated.'),
                        );
                      }}
                    />
                  ) : (
                    <ApprovalReview item={item} controller={controller} draft={draft} update={update}
                      submit={submit} onRespondApproval={onRespondApproval} />
                  )}
                </fieldset>
                {draft.error && <div role="alert" className="rounded-lg bg-warning-subtle px-3 py-2 text-sm break-words text-warning-subtle-foreground">{draft.error}</div>}
                {draft.busy && <div role="status" className="text-sm text-muted-foreground">{zh ? '正在提交…' : 'Submitting…'}</div>}
              </article>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
