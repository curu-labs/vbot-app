import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  ExternalLink,
  GitPullRequest,
  MessageSquareCode,
  Monitor,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import type { PendingInboxItem } from '../botClient.ts';
import type { ApprovalDecision } from '../transport/c2.ts';

/**
 * The pending inbox (`pending.list`): three separate kinds keyed by `action_id`.
 * - approval → `approval.respond` here;
 * - question → answered on the card in the employee's chat;
 * - takeover → completed only by `takeover.release` from the takeover modal.
 */
interface PendingInboxModalProps {
  open: boolean;
  items: PendingInboxItem[];
  onClose: () => void;
  onJumpToBot: (botId?: string, sessionId?: string) => void;
  onOpenTakeover?: (botId: string, targetUrl?: string) => void;
  onRespondApproval: (
    item: PendingInboxItem,
    decision: ApprovalDecision,
    options?: { modifiedArguments?: Record<string, unknown>; feedback?: string },
  ) => Promise<void>;
}

export function PendingInboxModal({
  open,
  items,
  onClose,
  onJumpToBot,
  onOpenTakeover,
  onRespondApproval,
}: PendingInboxModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [prDraftBranch, setPrDraftBranch] = useState('');
  const [prDraftTitle, setPrDraftTitle] = useState('');
  const [prDraftBody, setPrDraftBody] = useState('');
  const [denyFeedback, setDenyFeedback] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const startEditing = (item: PendingInboxItem) => {
    setErrorMsg(null);
    setEditingId(item.action_id);
    if (item.tool_name === 'swe_propose_pr') {
      setPrDraftBranch(String(item.arguments?.branch_name ?? ''));
      setPrDraftTitle(String(item.arguments?.title ?? ''));
      setPrDraftBody(String(item.arguments?.body ?? ''));
      return;
    }
    if (item.tool_name === 'pr_comment') {
      setDraftText(String(item.arguments?.body ?? ''));
      return;
    }
    const isShellTool =
      item.tool_name === 'Bash' ||
      item.tool_name === 'bash.exec' ||
      item.tool_name === 'local__bash';
    const cmd =
      isShellTool && typeof item.arguments?.command === 'string'
        ? item.arguments.command
        : JSON.stringify(item.arguments ?? {}, null, 2);
    setDraftText(cmd);
  };

  const handleAction = async (
    item: PendingInboxItem,
    decision: ApprovalDecision,
  ) => {
    setErrorMsg(null);
    setBusyId(item.action_id);
    try {
      if (decision === 'allow_with_patch') {
        let patched: Record<string, unknown>;
        if (item.tool_name === 'swe_propose_pr') {
          patched = {
            ...(item.arguments ?? {}),
            branch_name: prDraftBranch.trim(),
            title: prDraftTitle.trim(),
            body: prDraftBody,
          };
        } else if (item.tool_name === 'pr_comment') {
          patched = { ...(item.arguments ?? {}), body: draftText };
        } else if (
          (item.tool_name === 'Bash' ||
            item.tool_name === 'bash.exec' ||
            item.tool_name === 'local__bash') &&
          typeof item.arguments?.command === 'string'
        ) {
          patched = { ...(item.arguments ?? {}), command: draftText };
        } else {
          patched = JSON.parse(draftText) as Record<string, unknown>;
        }
        await onRespondApproval(item, 'allow_with_patch', { modifiedArguments: patched });
        setEditingId(null);
      } else if (decision === 'deny') {
        await onRespondApproval(item, 'deny', { feedback: denyFeedback[item.action_id] });
      } else {
        await onRespondApproval(item, decision);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
    >
      <div
        className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="size-4 text-warning" />
            <h2 className="text-base font-semibold">待我处理收件箱（Pending Inbox）</h2>
            <span className="rounded-full bg-warning-subtle px-2 py-0.5 text-xs font-medium text-warning-subtle-foreground">
              {items.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {errorMsg && (
            <div className="rounded-lg border border-destructive/30 bg-destructive-subtle px-3 py-2 text-xs text-destructive-subtle-foreground">
              {errorMsg}
            </div>
          )}

          {items.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              当前没有挂起等待你拍板的事项，所有 AI 同事运行顺畅。
            </div>
          ) : (
            items.map((item) => {
              const isEditing = editingId === item.action_id;
              const isBusy = busyId === item.action_id;
              const isBash =
                (item.tool_name === 'Bash' ||
                  item.tool_name === 'bash.exec' ||
                  item.tool_name === 'local__bash') &&
                typeof item.arguments?.command === 'string';
              const isSWEPR = item.tool_name === 'swe_propose_pr';
              const isPRComment = item.tool_name === 'pr_comment';
              const args = item.arguments ?? {};
              const preview = item.preview;
              const isTainted = Boolean(item.tainted);
              const changedFiles = Array.isArray(args.changed_files) ? (args.changed_files as string[]) : [];
              const sensitiveFiles = Array.isArray(args.sensitive_files) ? (args.sensitive_files as string[]) : [];
              const diffPreview = typeof args.diff_preview === 'string' ? args.diff_preview : '';
              const canAllowAlways = !isTainted && preview?.can_remember !== false
                && (preview?.kind === 'mcp_call' || preview?.kind === 'device_call');
              const questions = preview?.questions ?? [];
              const takeoverUrl = preview?.target_url;

              return (
                <div
                  key={item.action_id}
                  className="rounded-xl border border-border bg-card p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-lg bg-muted text-base">
                        {item.bot_avatar || '🤖'}
                      </span>
                      <div>
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <span>{item.bot_name || '临时会话'}</span>
                          <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                            {isSWEPR && <GitPullRequest className="size-3 text-primary" />}
                            {isPRComment && <MessageSquareCode className="size-3 text-primary" />}
                            {item.tool_name}
                          </span>
                        </div>
                        {(item.reason || preview?.description) && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{item.reason || preview?.description}</p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onJumpToBot(item.bot_id, item.session_id);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      查看上下文 <ExternalLink className="size-3" />
                    </button>
                  </div>

                  {preview?.kind === 'device_call' && (
                    <p className="mt-2 break-all text-xs font-medium">
                      本机操作 · {preview.device_name || preview.device_runner_id} · {preview.device_runner_id}
                    </p>
                  )}
                  {isTainted && (
                    <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-2xs text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span>
                        <strong>外部污点防护（Tainted Turn）</strong>
                        ：本轮已摄入外部网页 / 搜索 / PR 数据，系统已自动禁用会话级免审，请仔细核对目标命令或外发参数以防间接提示词注入。
                      </span>
                    </div>
                  )}

                  {item.kind === 'question' ? (
                    <div className="mt-3 space-y-1.5 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
                      {questions.length > 0 && (
                        <ul className="m-0 list-disc space-y-0.5 pl-4 text-foreground">
                          {questions.map((q) => (
                            <li key={q.id}>{q.question}</li>
                          ))}
                        </ul>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span>该同事向你发起了提问，请在对话中的提问卡片里作答。</span>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            onJumpToBot(item.bot_id, item.session_id);
                            onClose();
                          }}
                        >
                          去对话中回答
                        </Button>
                      </div>
                    </div>
                  ) : item.kind === 'takeover' ? (
                    <div className="mt-3 space-y-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
                      <div className="flex items-center gap-2 font-medium text-foreground">
                        <Monitor className="size-4 text-primary" />
                        <span>需要你亲自接管云电脑桌面（如完成登录、人机验证或确认）</span>
                      </div>
                      {takeoverUrl && (
                        <div className="truncate font-mono text-2xs text-muted-foreground">
                          页面：{takeoverUrl}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-2xs text-muted-foreground">
                          在接管窗口中处理完后点「已完成并交还」，同事会自动继续。
                        </span>
                        {onOpenTakeover && (
                          <Button
                            size="sm"
                            onClick={() => {
                              onClose();
                              onOpenTakeover(item.bot_id, takeoverUrl);
                            }}
                          >
                            <Monitor className="mr-1 size-3.5" /> 打开云电脑接管处理
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Rich Single-Card SWE PR Proposal Preview */}
                      {isSWEPR && (
                        <div className="mt-3 space-y-2 rounded-xl border border-border bg-muted/30 p-3 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-foreground">
                              {String(args.repo ?? '')}
                            </span>
                            <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-2xs text-primary">
                              {String(args.branch_name ?? 'swe/*')}
                            </span>
                            <span className="text-muted-foreground">→</span>
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs">
                              {String(args.base_branch ?? 'main')}
                            </span>
                            <span className="ml-auto text-2xs text-emerald-500">
                              🔒 控制面盲注凭据推送（零密钥进沙箱）
                            </span>
                          </div>

                          {sensitiveFiles.length > 0 && (
                            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-destructive">
                              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                              <div>
                                <div className="font-semibold">检测到敏感路径变更，请严格核对：</div>
                                <div className="font-mono text-2xs">{sensitiveFiles.join(', ')}</div>
                              </div>
                            </div>
                          )}

                          {changedFiles.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {changedFiles.map((f) => (
                                <span
                                  key={f}
                                  className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-2xs text-muted-foreground"
                                >
                                  {f}
                                </span>
                              ))}
                            </div>
                          )}

                          {isEditing ? (
                            <div className="space-y-2 pt-1">
                              <div className="grid grid-cols-2 gap-2">
                                <label className="space-y-1">
                                  <span className="text-2xs text-muted-foreground">
                                    推送分支（自动补齐 swe/ 前缀）
                                  </span>
                                  <input
                                    type="text"
                                    value={prDraftBranch}
                                    onChange={(e) => setPrDraftBranch(e.target.value)}
                                    className="w-full rounded-md border border-input bg-background px-2 py-1 font-mono text-xs"
                                  />
                                </label>
                                <label className="space-y-1">
                                  <span className="text-2xs text-muted-foreground">PR 标题</span>
                                  <input
                                    type="text"
                                    value={prDraftTitle}
                                    onChange={(e) => setPrDraftTitle(e.target.value)}
                                    className="w-full rounded-md border border-input bg-background px-2 py-1 text-xs"
                                  />
                                </label>
                              </div>
                              <label className="block space-y-1">
                                <span className="text-2xs text-muted-foreground">PR 描述正文</span>
                                <textarea
                                  value={prDraftBody}
                                  onChange={(e) => setPrDraftBody(e.target.value)}
                                  rows={4}
                                  className="w-full rounded-md border border-input bg-background p-2 text-xs"
                                />
                              </label>
                            </div>
                          ) : (
                            <>
                              <div className="font-medium text-foreground">
                                {String(item.arguments?.title ?? '')}
                              </div>
                              {diffPreview && (
                                <pre className="max-h-44 overflow-auto rounded-lg bg-background p-2.5 font-mono text-2xs leading-relaxed text-foreground">
                                  {diffPreview}
                                </pre>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {/* Standard / PR Comment / MCP Preview & Editor */}
                      {!isSWEPR && (
                        <div className="mt-3">
                          {isEditing ? (
                            <div className="space-y-1.5">
                              <label className="block text-2xs font-medium text-muted-foreground">
                                {isBash
                                  ? '微调要执行的终端命令（Draft-and-Pause）：'
                                  : isPRComment
                                    ? '微调要发布到 PR 的代码评审正文：'
                                    : '微调工具 JSON 参数：'}
                              </label>
                              <textarea
                                value={draftText}
                                onChange={(e) => setDraftText(e.target.value)}
                                rows={isBash ? 3 : 6}
                                className="w-full rounded-lg border border-input bg-background p-2.5 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                              />
                            </div>
                          ) : (
                            <pre className="max-h-40 overflow-auto rounded-lg bg-muted/70 p-2.5 font-mono text-xs whitespace-pre-wrap text-foreground">
                              {isBash
                                ? String(item.arguments?.command)
                                : isPRComment
                                  ? `[${String(item.arguments?.repo)}#${String(item.arguments?.pr_number)}] (${String(item.arguments?.event ?? 'COMMENT')})\n\n${String(item.arguments?.body ?? '')}`
                                  : JSON.stringify(item.arguments ?? {}, null, 2)}
                            </pre>
                          )}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          value={denyFeedback[item.action_id] ?? ''}
                          onChange={(e) =>
                            setDenyFeedback((prev) => ({ ...prev, [item.action_id]: e.target.value }))
                          }
                          placeholder="可选：打回重改说明或补充指示…"
                          className="min-w-[180px] flex-1 rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                        />

                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => void handleAction(item, 'deny')}
                          >
                            拒绝
                          </Button>

                          {isEditing ? (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isBusy}
                                onClick={() => setEditingId(null)}
                              >
                                取消编辑
                              </Button>
                              <Button
                                size="sm"
                                disabled={isBusy}
                                onClick={() => void handleAction(item, 'allow_with_patch')}
                              >
                                <Check className="mr-1 size-3.5" />
                                {isSWEPR ? '修改并创建 PR' : '微调并放行'}
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={isBusy}
                                onClick={() => startEditing(item)}
                              >
                                <Edit3 className="mr-1 size-3.5" />
                                {isSWEPR ? '微调分支/描述' : '微调参数'}
                              </Button>
                              {canAllowAlways && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  title="以后该同事调用这个应用工具不再询问"
                                  onClick={() => void handleAction(item, 'allow_always')}
                                >
                                  {preview?.kind === 'device_call' ? '记住本机这项操作' : '始终允许'}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                disabled={isBusy}
                                onClick={() => void handleAction(item, 'allow_once')}
                              >
                                <Check className="mr-1 size-3.5" />
                                {isSWEPR ? '批准并创建 PR' : '批准执行'}
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
