import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  Edit3,
  FilePen,
  FileText,
  Laptop,
  MessageSquare,
  Plug,
  Send,
  ShieldAlert,
  Sparkles,
  SquareTerminal,
  Trash2,
} from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { ApprovalDecision, PendingActionView } from '../transport/c2.ts';
import {
  fixedApprovalReview,
  isComment,
  isOutgoing,
  isPluginCall,
  isPrResolveThread,
  isPreviewedReference,
  patchReview,
  reviewAttachments,
  reviewFields,
  reviewTarget,
  scheduleActionKind,
  skillActionKind,
} from '../chat/actionReview.ts';
import { canRememberAction, pendingActionError } from '../chat/pendingActions.ts';
import { FixedApprovalDetails } from './ApprovalReview.tsx';
import { DeliverableFile } from './DeliverableFile.tsx';
import feishu from '../assets/apps/feishu.svg';

export type InlineApprovalSubmit = (
  item: PendingActionView,
  decision: ApprovalDecision,
  options?: { modifiedArguments?: Record<string, unknown>; feedback?: string },
) => Promise<void>;

interface BaseCardProps {
  item: PendingActionView;
  controller: CloudBotBridgeController;
  onRespondApproval: InlineApprovalSubmit;
  /** When embedded inside PendingInboxModal, omit the outer card chrome and header. */
  embedded?: boolean;
}

const textAreaClass =
  'block w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm leading-relaxed text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring';

const fieldLabels = new Map(Object.entries({
  path: '路径',
  file_path: '文件',
  channel: '频道',
  recipient: '收件人',
  to: '发至',
  subject: '主题',
  body: '正文',
  content: '内容',
  text: '消息',
  message: '消息',
  command: '命令',
  description: '说明',
  pr: '合并请求',
  url: '链接',
  repo: '仓库',
  owner: '所有者',
  pr_number: '合并请求',
  event: '评审结论',
  comments: '行内评审',
  thread_id: '评审线程',
  receive_id: '接收方 ID',
  chat_id: '会话 ID',
  recipients: '收件人',
  account: '发送账号',
  name: '名称',
  cron_expr: '执行周期',
  interval_minutes: '执行间隔',
  once_at: '执行时间',
  after_minutes: '延迟执行',
  once_at_ms: '执行时间',
  prompt: '工作指令',
  query: '查询内容',
  old_string: '原文',
  new_string: '替换为',
}));

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function labelFor(key: string, zh: boolean): string {
  return zh ? fieldLabels.get(key) || key : key.replaceAll('_', ' ');
}

function displayArgValue(key: string, value: unknown, zh: boolean, depth = 0): string {
  if (key === 'interval_minutes' && typeof value === 'number' && Number.isFinite(value)) {
    return zh ? `每 ${value} 分钟` : `Every ${value} min`;
  }
  if (key === 'after_minutes' && typeof value === 'number' && Number.isFinite(value)) {
    return zh ? `${value} 分钟后` : `In ${value} min`;
  }
  if (key === 'once_at_ms' && typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date(value).toLocaleString();
  }
  if (typeof value === 'string') return value || '""';
  if (!value || typeof value !== 'object' || depth > 2 || !Object.keys(value).length) return JSON.stringify(value);
  if (Array.isArray(value)) return value.map((v) => displayArgValue('', v, zh, depth + 1)).join('\n');
  return Object.entries(value)
    .map(([k, v]) => `${labelFor(k, zh)}: ${displayArgValue(k, v, zh, depth + 1)}`)
    .join('\n');
}

function scheduleCadenceSummary(item: PendingActionView, zh: boolean): string {
  if (item.preview?.description) return item.preview.description;
  const args = item.arguments ?? {};
  const cron = str(args.cron_expr);
  if (cron) return `Cron · ${cron}`;
  const interval = num(args.interval_minutes);
  if (interval && interval > 0) return zh ? `每 ${interval} 分钟` : `Every ${interval} min`;
  const after = num(args.after_minutes);
  if (after && after > 0) return zh ? `${after} 分钟后（仅一次）` : `In ${after} min (once)`;
  const onceAt = str(args.once_at);
  if (onceAt) return (zh ? '仅一次 · ' : 'Once · ') + onceAt;
  const onceMs = num(args.once_at_ms);
  if (onceMs && onceMs > 0) return (zh ? '仅一次 · ' : 'Once · ') + new Date(onceMs).toLocaleString();
  if (typeof args.enabled === 'boolean') {
    return args.enabled ? (zh ? '恢复启用' : 'Resume') : (zh ? '暂停执行' : 'Pause');
  }
  return '';
}

function CardShell({
  slot,
  icon,
  title,
  wrapTitle,
  badge,
  tainted,
  embedded,
  children,
}: {
  slot: string;
  icon: ReactNode;
  title: string;
  wrapTitle?: boolean;
  badge?: string;
  tainted?: boolean;
  embedded?: boolean;
  children: ReactNode;
}) {
  const zh = useI18n().language.startsWith('zh');
  if (embedded) {
    return (
      <div data-slot={slot} className="space-y-3">
        {tainted && (
          <div className="flex items-start gap-2 rounded-lg bg-warning-subtle px-3 py-2 text-xs leading-relaxed text-warning-subtle-foreground">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>{zh ? '本次请求受外部内容影响，请核对后再确认。' : 'Triggered after external content. Review before confirming.'}</span>
          </div>
        )}
        {children}
      </div>
    );
  }
  return (
    <section
      data-slot={slot}
      className="mx-3 mb-2.5 overflow-hidden rounded-2xl border border-border bg-card shadow-card animate-rise-in motion-reduce:animate-none"
    >
      <header className="flex min-h-10 items-center gap-2 border-b border-border/70 bg-muted/35 px-4 py-2">
        <span className="flex shrink-0 items-center">{icon}</span>
        <span className={'min-w-0 text-[length:calc(13px*var(--vc-font-scale,1))] font-semibold text-foreground ' + (wrapTitle ? 'whitespace-pre-wrap wrap-anywhere' : 'truncate')}>{title}</span>
        {badge && (
          <span className="ml-auto max-w-[48%] shrink-0 truncate rounded-md bg-background/80 px-2 py-0.5 text-[length:calc(11px*var(--vc-font-scale,1))] font-medium text-muted-foreground ring-1 ring-border/70">
            {badge}
          </span>
        )}
      </header>
      <div className="space-y-3 px-4 py-3">
        {tainted && (
          <div className="flex items-start gap-2 rounded-lg bg-warning-subtle px-3 py-2 text-xs leading-relaxed text-warning-subtle-foreground">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>{zh ? '本次请求受外部内容影响，请核对后再确认。' : 'Triggered after external content. Review before confirming.'}</span>
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

/**
 * Dedicated inline card for schedule_create / schedule_update / schedule_delete.
 * Never mixes routine task management into the security permission template.
 */
export function ScheduleActionCard({ item, onRespondApproval, embedded }: BaseCardProps) {
  const zh = useI18n().language.startsWith('zh');
  const kind = scheduleActionKind(item) ?? 'create';
  const args = item.arguments ?? {};
  const isReminder = kind === 'delete' && (
    !!str(args.reminder_id) || !!str(args.inbox_id) || str(args.schedule_id).startsWith('in_')
  );
  const taskName = str(args.name) || str(item.preview?.title) || (isReminder ? (zh ? '一次性提醒' : 'One-time reminder') : (zh ? '定时任务' : 'Scheduled task'));
  const cadence = scheduleCadenceSummary(item, zh);
  const initialPrompt = str(args.prompt);
  const hasPromptField = (kind === 'create' || kind === 'update') && typeof args.prompt === 'string';
  const [promptDraft, setPromptDraft] = useState(initialPrompt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const edited = hasPromptField && promptDraft.trim() !== initialPrompt;

  const title = kind === 'create'
    ? (zh ? '新建定时任务' : 'New scheduled task')
    : kind === 'update'
      ? (zh ? '修改定时任务' : 'Update scheduled task')
      : isReminder
        ? (zh ? '取消一次性提醒' : 'Cancel reminder')
        : (zh ? '删除定时任务' : 'Delete scheduled task');

  const run = async (decision: ApprovalDecision, options?: { modifiedArguments?: Record<string, unknown>; feedback?: string }) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onRespondApproval(item, decision, options);
    } catch (e) {
      setError(pendingActionError(e));
      setBusy(false);
    }
  };

  const confirm = () => {
    if (edited) {
      return void run('allow_with_patch', { modifiedArguments: { ...args, prompt: promptDraft.trim() } });
    }
    return void run('allow_once');
  };

  return (
    <CardShell
      slot="schedule-action-card"
      icon={<CalendarClock className={kind === 'delete' ? 'size-4 text-destructive' : 'size-4 text-primary'} />}
      title={title}
      badge={cadence || undefined}
      tainted={item.tainted}
      embedded={embedded}
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-sm font-medium text-foreground wrap-anywhere">{taskName}</div>
          {embedded && cadence && (
            <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{cadence}</span>
          )}
        </div>

        {kind === 'delete' ? (
          <p className="m-0 text-xs leading-relaxed text-muted-foreground">
            {isReminder
              ? (zh ? '确认后将取消这条待触发提醒，不会再按时提醒。' : 'This upcoming reminder will be cancelled.')
              : (zh ? '确认后将删除该定时任务，停止后续自动执行。已生成的历史记录会保留。' : 'This scheduled task will be removed and will no longer run automatically.')}
          </p>
        ) : (
          <>
            {kind === 'update' && typeof args.enabled === 'boolean' && (
              <div className="text-xs text-muted-foreground">
                {args.enabled
                  ? (zh ? '状态变更：恢复启用' : 'Status: Resume')
                  : (zh ? '状态变更：暂停执行' : 'Status: Pause')}
              </div>
            )}
            {hasPromptField ? (
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                <span>{zh ? '到点执行指令' : 'Task instructions'}</span>
                <textarea
                  rows={Math.min(5, Math.max(2, promptDraft.split('\n').length))}
                  disabled={busy}
                  className={textAreaClass}
                  value={promptDraft}
                  onChange={(e) => setPromptDraft(e.target.value)}
                />
              </label>
            ) : (
              item.reason && (
                <p className="m-0 text-xs leading-relaxed text-muted-foreground wrap-anywhere">{item.reason}</p>
              )
            )}
          </>
        )}

        {error && (
          <div role="alert" className="rounded-lg bg-warning-subtle px-3 py-2 text-xs text-warning-subtle-foreground">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            className="mr-auto text-muted-foreground"
            onClick={() => void run('deny', { feedback: zh ? '用户取消了此次定时任务操作' : 'User cancelled schedule change' })}
          >
            {zh ? '取消' : 'Cancel'}
          </Button>
          {edited && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setPromptDraft(initialPrompt)}>
              {zh ? '还原' : 'Reset'}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant={kind === 'delete' ? 'destructive' : 'default'}
            disabled={busy || (hasPromptField && !promptDraft.trim())}
            onClick={confirm}
          >
            {kind === 'delete' ? <Trash2 className="size-3.5" /> : <Check className="size-3.5" />}
            {busy
              ? (zh ? '处理中…' : 'Working…')
              : kind === 'create'
                ? (edited ? (zh ? '修改并创建' : 'Save & create') : (zh ? '确认创建' : 'Create task'))
                : kind === 'update'
                  ? (zh ? '确认修改' : 'Save changes')
                  : isReminder
                    ? (zh ? '确认取消提醒' : 'Cancel reminder')
                    : (zh ? '确认删除' : 'Delete task')}
          </Button>
        </div>
      </div>
    </CardShell>
  );
}

/**
 * Dedicated inline card for skill_save / skill_delete.
 */
export function SkillActionCard({ item, onRespondApproval, embedded }: BaseCardProps) {
  const zh = useI18n().language.startsWith('zh');
  const kind = skillActionKind(item) ?? 'save';
  const args = item.arguments ?? {};
  const name = str(args.name) || str(item.preview?.title) || 'skill';
  const desc = str(args.description) || str(item.preview?.description);
  const initialBody = str(args.body);
  const [bodyDraft, setBodyDraft] = useState(initialBody);
  const [showBody, setShowBody] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const edited = kind === 'save' && bodyDraft.trim() !== initialBody;

  const run = async (decision: ApprovalDecision, options?: { modifiedArguments?: Record<string, unknown>; feedback?: string }) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onRespondApproval(item, decision, options);
    } catch (e) {
      setError(pendingActionError(e));
      setBusy(false);
    }
  };

  return (
    <CardShell
      slot="skill-action-card"
      icon={<Sparkles className={kind === 'delete' ? 'size-4 text-destructive' : 'size-4 text-primary'} />}
      title={kind === 'save' ? (zh ? '保存云端技能' : 'Save cloud skill') : (zh ? '删除云端技能' : 'Delete cloud skill')}
      badge={name}
      tainted={item.tainted}
      embedded={embedded}
    >
      <div className="space-y-2.5">
        {desc && <p className="m-0 text-sm text-foreground wrap-anywhere">{desc}</p>}
        {kind === 'delete' ? (
          <p className="m-0 text-xs text-muted-foreground">
            {zh ? `确认后将删除自建技能「${name}」。` : `This will remove your custom skill “${name}”.`}
          </p>
        ) : initialBody && (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setShowBody((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-link hover:underline"
            >
              <span>{showBody ? (zh ? '收起技能正文' : 'Hide skill content') : (zh ? '查看或编辑技能正文' : 'Preview or edit skill content')}</span>
              <ChevronDown className={`size-3.5 transition-transform ${showBody ? 'rotate-180' : ''}`} />
            </button>
            {showBody && (
              <textarea
                rows={6}
                disabled={busy}
                className={textAreaClass + ' font-mono text-xs'}
                value={bodyDraft}
                onChange={(e) => setBodyDraft(e.target.value)}
              />
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg bg-warning-subtle px-3 py-2 text-xs text-warning-subtle-foreground">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            className="mr-auto text-muted-foreground"
            onClick={() => void run('deny', { feedback: zh ? '用户取消了技能变更' : 'User cancelled skill change' })}
          >
            {zh ? '取消' : 'Cancel'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={kind === 'delete' ? 'destructive' : 'default'}
            disabled={busy || (kind === 'save' && !bodyDraft.trim())}
            onClick={() => void (edited
              ? run('allow_with_patch', { modifiedArguments: { ...args, body: bodyDraft.trim() } })
              : run('allow_once'))}
          >
            {kind === 'delete' ? <Trash2 className="size-3.5" /> : <Check className="size-3.5" />}
            {busy
              ? (zh ? '处理中…' : 'Working…')
              : kind === 'save'
                ? (zh ? '保存技能' : 'Save skill')
                : (zh ? '确认删除' : 'Delete skill')}
          </Button>
        </div>
      </div>
    </CardShell>
  );
}

/**
 * Dedicated inline card for outgoing messages, PR review comments, and PR thread resolution.
 */
export function DraftActionCard({ item, controller, onRespondApproval, embedded }: BaseCardProps) {
  const zh = useI18n().language.startsWith('zh');
  const outgoing = isOutgoing(item);
  const comment = isComment(item);
  const resolveThread = isPrResolveThread(item);
  const { body, metadata } = reviewFields(item);
  const attachments = reviewAttachments(item);
  const target = reviewTarget(item, zh);
  const args = item.arguments ?? {};
  const isFeishu = /feishu|lark|飞书/i.test((item.preview?.server_name || item.preview?.app_id || item.tool_name));
  const initialText = body?.text ?? '';
  const [textDraft, setTextDraft] = useState(initialText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const edited = !!body && textDraft !== initialText;

  const title = outgoing
    ? (zh ? '确认发送消息' : 'Confirm message')
    : comment
      ? (zh ? '提交评审意见' : 'Post review comment')
      : resolveThread
        ? (zh ? '标记评审已解决' : 'Resolve review thread')
        : (zh ? '确认外发草稿' : 'Confirm draft');

  const badge = target || (str(args.repo) && args.pr_number ? `${str(args.repo)}#${args.pr_number}` : '');

  const run = async (decision: ApprovalDecision, options?: { modifiedArguments?: Record<string, unknown>; feedback?: string }) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onRespondApproval(item, decision, options);
    } catch (e) {
      setError(pendingActionError(e));
      setBusy(false);
    }
  };

  return (
    <CardShell
      slot="draft-action-card"
      icon={outgoing
        ? (isFeishu ? <img src={feishu} alt="" className="size-4 shrink-0 object-contain" /> : <Send className="size-4 text-primary" />)
        : <MessageSquare className="size-4 text-primary" />}
      title={title}
      badge={badge || undefined}
      tainted={item.tainted}
      embedded={embedded}
    >
      <div className="space-y-2.5">
        {metadata.filter((entry) => !isPreviewedReference(entry)).length > 0 && (
          <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
            {metadata
              .filter((entry) => !isPreviewedReference(entry))
              .slice(0, 5)
              .map(({ key, value, group }) => (
                <div key={`${group ?? ''}:${key}`} className="contents">
                  <dt className="text-muted-foreground">{labelFor(key, zh)}</dt>
                  <dd className="m-0 truncate text-foreground">{displayArgValue(key, value, zh)}</dd>
                </div>
              ))}
          </dl>
        )}

        {body && (
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            <span>{outgoing ? (zh ? '发送内容' : 'Message') : (zh ? '评审内容' : 'Review comment')}</span>
            <textarea
              rows={Math.min(7, Math.max(2, textDraft.split('\n').length))}
              disabled={busy}
              className={textAreaClass}
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
            />
          </label>
        )}

        {attachments.map(({ id, name }, idx) => id && (
          <div key={idx} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs">
            <FileText className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
            <DeliverableFile controller={controller} id={id} name={name} downloadOnly={/\.pdf$/i.test(name)} />
          </div>
        ))}

        {error && (
          <div role="alert" className="rounded-lg bg-warning-subtle px-3 py-2 text-xs text-warning-subtle-foreground">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            className="mr-auto text-muted-foreground"
            onClick={() => void run('deny', { feedback: outgoing ? (zh ? '用户取消了发送' : 'User cancelled send') : (zh ? '用户取消了提交' : 'User cancelled submission') })}
          >
            {outgoing ? (zh ? '取消发送' : 'Cancel send') : (zh ? '取消' : 'Cancel')}
          </Button>
          {edited && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setTextDraft(initialText)}>
              {zh ? '还原' : 'Reset'}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={busy || (!!body && !textDraft.trim())}
            onClick={() => void (edited
              ? run('allow_with_patch', { modifiedArguments: patchReview(item, textDraft, zh) })
              : run('allow_once'))}
          >
            {outgoing ? <Send className="size-3.5" /> : <Check className="size-3.5" />}
            {busy
              ? (zh ? '提交中…' : 'Submitting…')
              : outgoing
                ? (zh ? '确认发送' : 'Send')
                : comment
                  ? (zh ? '提交评审' : 'Post review')
                  : (zh ? '确认' : 'Confirm')}
          </Button>
        </div>
      </div>
    </CardShell>
  );
}

/**
 * Clean, direct inline permission approval card for real tool execution approvals
 * (Bash / local__bash / Write / Edit / MCP write tools).
 * Replaces the old "核对请求 >" bar + modal round-trip with 1-click inline actions.
 */
export function InlinePermissionCard({ item, onRespondApproval, embedded }: BaseCardProps) {
  const zh = useI18n().language.startsWith('zh');
  const fixed = fixedApprovalReview(item, zh);
  const args = item.arguments ?? {};
  const preview = item.preview;
  const isDevice = preview?.kind === 'device_call';
  const isPlugin = isPluginCall(item);
  const isMcp = preview?.kind === 'mcp_call' || item.tool_name.startsWith('mcp__');
  const toolOp = (preview?.tool_name || item.tool_name || '').toLowerCase();
  const isBash = toolOp === 'bash' || toolOp === 'local__bash' || toolOp === 'bash.exec';
  const isFileEdit = toolOp === 'write' || toolOp === 'edit' || toolOp === 'local__write' || toolOp === 'local__edit' || toolOp === 'fs.write' || toolOp === 'fs.edit';

  const command = fixed ? '' : str(args.command);
  const filePath = fixed ? '' : str(args.file_path) || str(args.path);
  const intent = str(args.description) || (isMcp || isPlugin ? str(preview?.description) : '');
  const { body, metadata } = reviewFields(item);

  const [editOpen, setEditing] = useState(false);
  const editing = !fixed && editOpen;
  const [editText, setEditText] = useState(() => body?.text ?? JSON.stringify(args, null, 2));
  const [showRaw, setShowRaw] = useState(false);
  const [showDenyNote, setShowDenyNote] = useState(false);
  const [denyNote, setDenyNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const source = body?.text ?? JSON.stringify(args, null, 2);
  const edited = editing && editText !== source;
  const canRemember = canRememberAction(item) && !edited;

  const title = isDevice && isBash
    ? (zh ? '在本机执行命令' : 'Run command on your device')
    : isDevice && isFileEdit
      ? (zh ? '修改本机文件' : 'Edit file on your device')
      : isDevice
        ? (zh ? '本机操作权限' : 'Device permission')
        : isBash
          ? (zh ? '执行终端命令' : 'Run shell command')
          : isFileEdit
            ? (zh ? '修改工作区文件' : 'Edit workspace file')
            : isPlugin
              ? (zh ? `调用插件工具 · ${preview?.plugin || '插件'}` : `Run plugin tool · ${preview?.plugin || 'plugin'}`)
      : isMcp
        ? (zh ? `调用应用工具 · ${preview?.server_name || 'MCP'}` : `Run app tool · ${preview?.server_name || 'MCP'}`)
        : (zh ? '请求操作权限' : 'Permission required');

  const badge = isDevice
    ? (preview?.device_name || preview?.device_runner_id || (zh ? '我的电脑' : 'My device'))
    : isMcp || isPlugin
      ? (preview?.tool_name || item.tool_name)
      : filePath || item.tool_name;

  const icon = isDevice
    ? <Laptop className="size-4 text-primary" />
    : isBash
      ? <SquareTerminal className="size-4 text-primary" />
      : isFileEdit
        ? <FilePen className="size-4 text-primary" />
        : isMcp || isPlugin
          ? <Plug className="size-4 text-primary" />
          : <ShieldAlert className="size-4 text-warning" />;

  const run = async (decision: ApprovalDecision, options?: { modifiedArguments?: Record<string, unknown>; feedback?: string }) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onRespondApproval(item, decision, options);
    } catch (e) {
      setError(pendingActionError(e));
      setBusy(false);
    }
  };

  const approve = () => {
    if (edited) {
      try {
        const modifiedArguments = patchReview(item, editText, zh);
        return void run('allow_with_patch', { modifiedArguments });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    return void run('allow_once');
  };

  const visibleMeta = metadata.filter((e) => e.key !== 'description' && e.key !== 'command' && e.key !== 'file_path' && e.key !== 'path');

  return (
    <CardShell
      slot="inline-permission-card"
      icon={icon}
      title={fixed?.title ?? title}
      wrapTitle={!!fixed}
      badge={fixed ? undefined : badge || undefined}
      tainted={item.tainted}
      embedded={embedded}
    >
      <div className="space-y-2.5">
        {fixed ? <FixedApprovalDetails review={fixed} /> : intent ? (
          <div className="text-sm font-medium text-foreground wrap-anywhere">{intent}</div>
        ) : item.reason && !isBash && (
          <div className="text-sm text-foreground wrap-anywhere">{item.reason}</div>
        )}

        {!editing && command && (
          <pre className="m-0 max-h-36 overflow-auto rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all text-foreground">
            {command}
          </pre>
        )}

        {!editing && !command && filePath && (
          <div className="space-y-1.5">
            <div className="truncate rounded-lg bg-muted/60 px-2.5 py-1 font-mono text-xs text-foreground" title={filePath}>
              {filePath}
            </div>
            {str(args.old_string) && (
              <div className="grid gap-1 font-mono text-xs">
                <pre className="m-0 max-h-20 overflow-auto rounded-lg bg-destructive/10 px-2.5 py-1.5 whitespace-pre-wrap break-all text-destructive">
                  - {str(args.old_string)}
                </pre>
                <pre className="m-0 max-h-20 overflow-auto rounded-lg bg-primary/10 px-2.5 py-1.5 whitespace-pre-wrap break-all text-foreground">
                  + {str(args.new_string)}
                </pre>
              </div>
            )}
            {!str(args.old_string) && str(args.content) && (
              <pre className="m-0 max-h-28 overflow-auto rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all text-muted-foreground">
                {str(args.content).slice(0, 600)}
                {str(args.content).length > 600 ? '\n…' : ''}
              </pre>
            )}
          </div>
        )}

        {!fixed && !editing && !command && !filePath && visibleMeta.length > 0 && (
          <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-xl border border-border/70 bg-background px-3 py-2 text-xs">
            {visibleMeta.slice(0, 6).map(({ key, value, group }) => (
              <div key={`${group ?? ''}:${key}`} className="contents">
                <dt className="text-muted-foreground">{labelFor(key, zh)}</dt>
                <dd className="m-0 max-h-24 overflow-auto whitespace-pre-wrap break-words text-foreground">
                  {displayArgValue(key, value, zh)}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {editing && (
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            <span>{body?.key === 'command' ? (zh ? '修改命令' : 'Edit command') : (zh ? '修改参数 (JSON)' : 'Edit arguments (JSON)')}</span>
            <textarea
              rows={Math.min(7, Math.max(3, editText.split('\n').length))}
              disabled={busy}
              className={textAreaClass + ' font-mono text-xs'}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
            />
          </label>
        )}

        {showRaw && !editing && (
          <pre className="m-0 max-h-36 overflow-auto rounded-lg bg-muted p-2.5 font-mono text-[length:calc(11px*var(--vc-font-scale,1))] whitespace-pre-wrap break-all text-muted-foreground">
            {JSON.stringify(args, null, 2)}
          </pre>
        )}

        {showDenyNote && (
          <div className="flex items-center gap-2">
            <input
              type="text"
              disabled={busy}
              aria-label={zh ? '拒绝原因' : 'Reason for declining'}
              placeholder={zh ? '说明拒绝原因（回车发送）' : 'Optional reason (Enter to decline)'}
              className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={denyNote}
              onChange={(e) => setDenyNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void run('deny', { feedback: denyNote.trim() || undefined });
                }
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={busy}
              onClick={() => void run('deny', { feedback: denyNote.trim() || undefined })}
            >
              {zh ? '发送拒绝' : 'Decline'}
            </Button>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg bg-warning-subtle px-3 py-2 text-xs text-warning-subtle-foreground">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
          <div className="mr-auto flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              className="text-muted-foreground hover:text-destructive"
              onClick={() => void run('deny')}
            >
              {zh ? '拒绝' : 'Decline'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              className="px-2 text-xs text-muted-foreground"
              onClick={() => setShowDenyNote((v) => !v)}
            >
              {zh ? '附言' : 'Note'}
            </Button>
          </div>

          {!fixed && (!editing ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              className="px-2 text-xs text-muted-foreground"
              onClick={() => {
                setEditText(source);
                setEditing(true);
              }}
            >
              <Edit3 className="size-3.5" />
              {zh ? '编辑' : 'Edit'}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              className="px-2 text-xs text-muted-foreground"
              onClick={() => {
                setEditing(false);
                setEditText(source);
              }}
            >
              {zh ? '取消编辑' : 'Cancel edit'}
            </Button>
          ))}

          {!editing && !isBash && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              className="px-2 text-xs text-muted-foreground"
              onClick={() => setShowRaw((v) => !v)}
            >
              {showRaw ? (zh ? '收起参数' : 'Hide raw') : (zh ? '参数' : 'Raw')}
            </Button>
          )}

          {canRemember && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              title={isDevice
                ? (zh ? '允许后续匹配本机规则的操作免确认' : 'Remember matching actions on this device')
                : (zh ? '允许这位同事后续直接调用此工具' : 'Allow this teammate to use this tool without asking')}
              onClick={() => void run('allow_always')}
            >
              {isDevice ? (zh ? '记住本机规则' : 'Remember device') : (zh ? '始终允许' : 'Always allow')}
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant={fixed?.destructive ? 'destructive' : 'default'}
            disabled={busy || (editing && !editText.trim())}
            onClick={approve}
          >
            <Check className="size-3.5" />
            {busy
              ? (zh ? '执行中…' : 'Running…')
              : fixed ? fixed.approve
              : edited
                ? (zh ? '修改并允许' : 'Allow edited')
                : (zh ? '允许' : 'Allow')}
          </Button>
        </div>
      </div>
    </CardShell>
  );
}

/**
 * Routes any non-onboarding, non-question pending action to the right dedicated card.
 */
export function ChatPendingActionCard(props: BaseCardProps) {
  const { item } = props;
  if (scheduleActionKind(item)) {
    return <ScheduleActionCard {...props} />;
  }
  if (skillActionKind(item)) {
    return <SkillActionCard {...props} />;
  }
  if (isOutgoing(item) || isComment(item) || isPrResolveThread(item)) {
    return <DraftActionCard {...props} />;
  }
  return <InlinePermissionCard {...props} />;
}
