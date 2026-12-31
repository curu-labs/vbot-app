import { AlertTriangle, Check, ChevronDown, Edit3, FileText, Send, UsersRound } from 'lucide-react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { Button } from '@vbot/ui/components/button';
import type { PendingInboxItem } from '../botClient.ts';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { ApprovalDecision } from '../transport/c2.ts';
import { type FixedApproval, fixedApprovalReview, isComment, isOutgoing, isPreviewedReference, isScheduleCreate, patchReview, reviewAttachments, reviewFields, reviewTarget } from '../chat/actionReview.ts';
import { canRememberAction } from '../chat/pendingActions.ts';
import { DeliverableFile } from './DeliverableFile.tsx';
import feishu from '../assets/apps/feishu.svg';

export type ApprovalSubmit = (
  item: PendingInboxItem,
  decision: ApprovalDecision,
  options?: { modifiedArguments?: Record<string, unknown>; feedback?: string },
) => Promise<void>;

export interface ApprovalDraft {
  text?: string;
  feedback?: string;
  confirm?: 'deny' | 'remember';
}

const labels = new Map(Object.entries({
  path: '路径', file_path: '文件', channel: '频道', recipient: '收件人', to: '发至', subject: '主题',
  body: '正文', content: '内容', text: '消息', message: '消息', command: '命令', pr: '合并请求', url: '链接',
  repo: '仓库', owner: '所有者', pr_number: '合并请求', event: '评审结论', comments: '行内评审',
  receive_id: '接收方 ID', receive_id_type: '接收方类型', chat_id: '会话 ID', recipients: '收件人',
  connection_id: '应用连接', account: '发送账号', sender: '发送人', from: '发件人', cc: '抄送', bcc: '密送',
  account_id: '账号 ID', msg_type: '消息类型', file: '文件', files: '文件', attachments: '附件',
  attachment: '附件', deliverable_id: '交付物', deliverable_ids: '交付物', name: '名称',
  cron_expr: '执行周期', interval_minutes: '执行间隔', once_at: '执行时间', after_minutes: '延迟执行', once_at_ms: '执行时间',
  prompt: '工作指令', query: '查询内容', old_string: '原文', new_string: '替换为',
}));

const inputClass = 'block w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-base leading-relaxed focus-visible:outline-1 focus-visible:outline-ring';
const rowClass = 'grid min-w-0 grid-cols-[77px_minmax(0,1fr)] items-start gap-2';
const keyClass = 'text-sm leading-6 text-muted-foreground wrap-anywhere';

function argumentLabel(key: string, zh: boolean) {
  return zh ? labels.get(key) || key : key.replaceAll('_', ' ');
}

// Keep nested payloads (e.g. line comments) legible, without hiding secondary targets.
function displayValue(value: unknown, zh: boolean, depth = 0): string {
  if (typeof value === 'string') return value || '""';
  if (!value || typeof value !== 'object' || depth > 3 || !Object.keys(value).length) return JSON.stringify(value);
  if (Array.isArray(value)) return value.map(v => displayValue(v, zh, depth + 1)).join('\n');
  return Object.entries(value).map(([key, v]) => argumentLabel(key, zh) + ' · ' + displayValue(v, zh, depth + 1)).join('\n');
}

function formatArgumentValue(key: string, value: unknown, zh: boolean): string {
  if (key === 'interval_minutes' && typeof value === 'number' && Number.isFinite(value)) {
    return zh ? `每 ${value} 分钟` : `Every ${value} min`;
  }
  if (key === 'after_minutes' && typeof value === 'number' && Number.isFinite(value)) {
    return zh ? `${value} 分钟后` : `In ${value} min`;
  }
  if (key === 'once_at_ms' && typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date(value).toLocaleString();
  }
  return displayValue(value, zh);
}

export function FixedApprovalDetails({ review }: { review: FixedApproval }) {
  const zh = useI18n().language.startsWith('zh');
  return (
    <dl className="m-0 space-y-2 text-sm leading-6">
      {[
        ...review.fields,
        [zh ? '审批请求' : 'Request', review.reason],
        [zh ? '影响' : 'Impact', review.impact],
      ].map(([label, value]) => value && (
        <div key={label} className={rowClass}>
          <dt className={keyClass}>{label}</dt>
          <dd className="m-0 min-w-0 whitespace-pre-wrap wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ApprovalDetails({ item }: { item: PendingInboxItem }) {
  const zh = useI18n().language.startsWith('zh');
  const { metadata } = reviewFields(item);
  const outgoing = isOutgoing(item);
  const service = item.preview?.server_name || item.preview?.app_id;
  const isFeishu = /feishu|lark|飞书/i.test(service || item.tool_name);
  const accountSpecified = metadata.some(e => ['from', 'account', 'sender', 'account_id'].includes(e.key) && !!e.value);
  const sender = outgoing ? metadata.find(e => e.key === 'account' && typeof e.value === 'string' && e.value.trim()) : undefined;
  const channel = outgoing ? metadata.find(e => e.key === 'channel' && typeof e.value === 'string' && e.value.trim()) : undefined;
  const appName = service || (isFeishu ? (zh ? '飞书' : 'Feishu') : '');
  const device = item.preview?.device_name || item.preview?.device_runner_id;

  return (
    <>
      <dl className="space-y-2.5 text-base leading-6">
        {item.preview?.kind === 'device_call' && (
          <div className={rowClass}>
            <dt className={keyClass}>{zh ? '我的电脑' : 'My device'}</dt>
            <dd className="m-0 wrap-anywhere">{device || '—'}</dd>
          </div>
        )}
        {(appName || sender) && (
          <div className={rowClass}>
            <dt className={keyClass}>{sender ? (zh ? '发送账号' : 'Sender') : (zh ? '应用' : 'App')}</dt>
            <dd className="m-0 flex items-center gap-2 wrap-anywhere">
              {isFeishu && <img src={feishu} alt="" className="size-4 shrink-0 object-contain" />}
              {[appName, sender?.value].filter(Boolean).join(' · ')}
            </dd>
          </div>
        )}
        {outgoing && !accountSpecified && (
          <div className={rowClass}>
            <dt className={keyClass}>{zh ? '发送账号' : 'Sender'}</dt>
            <dd className="m-0 text-muted-foreground">{zh ? '应用未提供账号信息' : 'Not provided by the app'}</dd>
          </div>
        )}
        {(item.tool_name === 'notify_feishu' || item.tool_name === 'notify_channel') && !channel && (
          <div className={rowClass}>
            <dt className={keyClass}>{zh ? '发至' : 'To'}</dt>
            <dd className="m-0">{reviewTarget(item, zh)}</dd>
          </div>
        )}
        {channel && (
          <div className={rowClass}>
            <dt className={keyClass}>{zh ? '发至' : 'To'}</dt>
            <dd className="m-0 flex items-center gap-2 font-medium wrap-anywhere">
              <UsersRound className="size-4 shrink-0 text-muted-foreground" />
              {String(channel.value)}
            </dd>
          </div>
        )}
        {metadata.filter(entry => entry !== sender && entry !== channel && !isPreviewedReference(entry)).map(({ key, value, group }) => (
          <div key={JSON.stringify([group, key])} className={rowClass}>
            <dt className={keyClass} title={group ? group + '.' + key : key}>
              {argumentLabel(key, zh)}
            </dt>
            <dd className="m-0 max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere">
              {formatArgumentValue(key, value, zh)}
            </dd>
          </div>
        ))}
      </dl>
      {outgoing && !reviewTarget(item, zh) && (
        <div className="rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning-subtle-foreground">
          {zh ? '未识别到接收方，请先核对完整参数。' : 'Recipient unknown. Check the full request before approving.'}
        </div>
      )}
    </>
  );
}

export function ApprovalReview({ item, controller, draft, update, submit, onRespondApproval }: {
  item: PendingInboxItem;
  controller: CloudBotBridgeController;
  draft: ApprovalDraft;
  update: (next: ApprovalDraft) => void;
  submit: (perform: () => Promise<void>, notice: string) => void;
  onRespondApproval: ApprovalSubmit;
}) {
  const zh = useI18n().language.startsWith('zh');
  const outgoing = isOutgoing(item);
  const schedule = isScheduleCreate(item);
  const fixed = fixedApprovalReview(item, zh);
  const { body, metadata } = reviewFields(item);
  const attachments = fixed ? [] : reviewAttachments(item);
  const source = body?.text ?? JSON.stringify(item.arguments ?? {}, null, 2);
  const text = draft.text ?? source;
  const edited = !fixed && text !== source;
  const canRemember = canRememberAction(item) && !edited;
  const bodyLabel = !body ? (zh ? '修改 JSON 参数' : 'Edit JSON arguments')
    : body.key === 'command' ? (zh ? '命令' : 'Command')
    : schedule ? (zh ? '工作指令' : 'Task instructions')
    : outgoing && metadata.some(entry => entry.key === 'channel') ? (zh ? '群消息正文' : 'Group message')
    : outgoing ? (zh ? '消息正文' : 'Message')
    : (zh ? '评审内容' : 'Review comment');

  const approve = () => submit(
    () => edited
      ? onRespondApproval(item, 'allow_with_patch', { modifiedArguments: patchReview(item, text, zh) })
      : onRespondApproval(item, 'allow_once'),
    outgoing
      ? (zh ? '已批准本次发送。请在对话中查看发送结果。' : 'Send approved. Check the chat for delivery status.')
      : schedule
        ? (zh ? '已批准创建定时任务。可在「例行工作」中查看。' : 'Scheduled task approved. View it in Routines.')
        : (zh ? '已批准本次操作。请在对话中查看执行结果。' : 'Approved. Check the chat for the result.'),
  );

  return (
    <div data-slot="approval-review" className="space-y-3">
      {item.tainted && (
        <div className="flex gap-2 rounded-lg bg-warning-subtle px-3 py-2 text-sm leading-relaxed text-warning-subtle-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          {zh ? '本次操作使用了外部内容，请核对操作对象和参数。无法设置长期授权。'
            : 'This action uses external content. Check its target and arguments. Lasting access is unavailable.'}
        </div>
      )}
      {!fixed && !outgoing && !isComment(item) && !schedule && (
        <div className="text-base font-medium wrap-anywhere">{item.tool_name}</div>
      )}
      {fixed ? <FixedApprovalDetails review={fixed} /> : <ApprovalDetails item={item} />}
      {!fixed && (body || draft.text !== undefined) && (
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          <span>{bodyLabel}</span>
          <textarea
            rows={body ? Math.min(9, Math.max(3, text.split('\n').length)) : 7}
            className={inputClass + ' field-sizing-content max-h-[min(50dvh,18rem)] min-h-20 text-foreground' + (!body || body.key === 'command' ? ' font-mono' : '')}
            value={text}
            onChange={e => update({ text: e.target.value })}
          />
        </label>
      )}
      {attachments.map(({ id, name }, index) => id && (
        <div key={index} className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-base">
          <FileText className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
          <DeliverableFile controller={controller} id={id} name={name} downloadOnly={/\.pdf$/i.test(name)} />
        </div>
      ))}
      <details className="text-sm text-muted-foreground">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1 hover:text-foreground">
          {zh ? '原始请求' : 'Original request'} <ChevronDown className="size-3.5" />
        </summary>
        <div className="mt-2 break-all">{item.tool_name}</div>
        <pre className="my-1 max-h-56 overflow-auto rounded-md bg-muted p-2 whitespace-pre-wrap wrap-anywhere">
          {JSON.stringify(item.arguments ?? {}, null, 2)}
        </pre>
      </details>
      {outgoing && <p className="mt-0 text-sm text-muted-foreground">
        {zh ? (attachments.length ? '仅批准本次正文和附件。' : '确认仅对本次发送生效。') : 'Confirmation applies to this message only.'}
      </p>}
      {draft.confirm === 'deny' ? (
        <div className="space-y-2">
          <input
            type="text"
            aria-label={zh ? '拒绝原因' : 'Reason for declining'}
            placeholder={zh ? '拒绝原因（可选）' : 'Reason for declining (optional)'}
            className={inputClass}
            value={draft.feedback ?? ''}
            onChange={e => update({ feedback: e.target.value })}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => update({ confirm: undefined })}>{zh ? '继续核对' : 'Keep reviewing'}</Button>
            <Button variant="destructive" onClick={() => submit(
              () => onRespondApproval(item, 'deny', { feedback: draft.feedback?.trim() }),
              outgoing ? (zh ? '已取消本次发送。' : 'Send cancelled.') : (zh ? '已拒绝本次操作。' : 'Request declined.'),
            )}>
              {outgoing ? (zh ? '确认不发送' : 'Do not send') : (zh ? '确认拒绝' : 'Decline')}
            </Button>
          </div>
        </div>
      ) : draft.confirm === 'remember' && canRemember ? (
        <div className="space-y-2">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {item.preview?.kind === 'device_call'
              ? (zh ? '后续符合本机规则的操作可免审批执行。' : 'Matching actions on this device may run without asking again.')
              : (zh ? '这位同事后续使用此工具时可免审批执行。' : 'This teammate may use this tool again without asking.')}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => update({ confirm: undefined })}>{zh ? '返回' : 'Back'}</Button>
            <Button onClick={() => submit(() => onRespondApproval(item, 'allow_always'), zh ? '已批准并记住授权。' : 'Approved and remembered.')}>
              {zh ? '批准并记住' : 'Approve and remember'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <Button variant="ghost" className="mr-auto text-muted-foreground" onClick={() => update({ confirm: 'deny' })}>
            {outgoing ? (zh ? '取消本次发送' : 'Cancel this send') : (zh ? '拒绝' : 'Decline')}
          </Button>
          {!fixed && (edited || (!body && draft.text !== undefined) ? (
            <Button variant="ghost" onClick={() => update({ text: undefined })}>{zh ? '还原' : 'Revert'}</Button>
          ) : !body && (
            <Button variant="ghost" onClick={() => update({ text: source })}><Edit3 />{zh ? '修改参数' : 'Edit arguments'}</Button>
          ))}
          {canRemember && (
            <Button variant="outline" onClick={() => update({ confirm: 'remember' })}>
              {item.preview?.kind === 'device_call' ? (zh ? '记住本机规则' : 'Remember device rule') : (zh ? '始终允许此工具' : 'Always allow tool')}
            </Button>
          )}
          <Button variant={fixed?.destructive ? 'destructive' : 'default'} disabled={!!body && !text.trim()} onClick={approve}>
            {outgoing ? <Send /> : <Check />}
            {fixed ? fixed.approve
              : outgoing ? (zh ? '确认发送' : 'Confirm send')
              : schedule ? (edited ? (zh ? '修改并创建' : 'Save & create') : (zh ? '确认创建' : 'Create task'))
              : edited ? (zh ? '修改并批准' : 'Approve changes')
              : (zh ? '仅批准这次' : 'Approve once')}
          </Button>
        </div>
      )}
    </div>
  );
}
