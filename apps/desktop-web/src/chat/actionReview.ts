import type { PendingActionView } from '../transport/c2.ts';

type Args = Record<string, unknown>;
type Field = { key: string; value: unknown; group?: string };
type EditableField = Field & { text: string; encoded?: boolean };
export type ReviewAttachment = { id?: string; name: string };

const destinations = ['to', 'channel', 'recipient', 'recipients', 'receive_id', 'chat_id', 'target_id', 'channel_id', 'user_id', 'email'];
const files = new Set(['attachment', 'attachments', 'file', 'files', 'deliverable_id', 'deliverable_ids']);
const isRecord = (value: unknown): value is Args => !!value && typeof value === 'object' && !Array.isArray(value);

type ActionName = { kind: string; tool_name?: string; preview?: { kind?: string; tool_name?: string } };

function operation(item: ActionName) {
  return (item.preview?.tool_name || item.tool_name || '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
}

export function isOutgoing(item: ActionName) {
  return item.kind === 'approval' && /(^|[._-])(notify_feishu|send_message|post_message|send_mail|send_email|im_v1_message_create|im_v1_message_reply)$/.test(operation(item));
}

export function isComment(item: PendingActionView) {
  if (item.kind !== 'approval') return false;
  const op = operation(item);
  return /(^|[._-])pr_comment$/.test(op) ||
    (/(^|[._-])comment$/.test(op) && (item.arguments?.pr != null || item.arguments?.pr_number != null));
}

export type ScheduleActionKind = 'create' | 'update' | 'delete';
export type SkillActionKind = 'save' | 'delete';

export function scheduleActionKind(item: ActionName | null | undefined): ScheduleActionKind | null {
  if (!item || item.kind !== 'approval') return null;
  const kind = item.preview?.kind;
  if (kind === 'schedule_create') return 'create';
  if (kind === 'schedule_update') return 'update';
  if (kind === 'schedule_delete') return 'delete';
  const op = operation(item);
  if (op === 'schedule_create') return 'create';
  if (op === 'schedule_update') return 'update';
  if (op === 'schedule_delete') return 'delete';
  return null;
}

export function isScheduleCreate(item: ActionName) {
  return scheduleActionKind(item) === 'create';
}

export function skillActionKind(item: ActionName | null | undefined): SkillActionKind | null {
  if (!item || item.kind !== 'approval') return null;
  const kind = item.preview?.kind;
  if (kind === 'skill_save') return 'save';
  if (kind === 'skill_delete') return 'delete';
  const op = operation(item);
  if (op === 'skill_save') return 'save';
  if (op === 'skill_delete') return 'delete';
  return null;
}

export function isPrResolveThread(item: ActionName | null | undefined): boolean {
  if (!item || item.kind !== 'approval') return false;
  return operation(item) === 'pr_resolve_thread';
}

/** MCP servers may wrap request fields under data/params, e.g. im_v1_message_create. */
function fields(item: PendingActionView): Field[] {
  const result: Field[] = [];
  for (const [key, value] of Object.entries(item.arguments ?? {})) {
    if (['data', 'params', 'payload', 'body'].includes(key) && isRecord(value)) {
      for (const [child, v] of Object.entries(value)) result.push({ group: key, key: child, value: v });
    } else {
      result.push({ key, value });
    }
  }
  return result;
}

export function reviewTarget(item: PendingActionView, zh = true): string {
  if (item.tool_name === 'notify_feishu') return zh ? '已绑定的飞书私聊' : 'Linked Feishu DM';
  const target = fields(item).filter(({ key }) => destinations.includes(key))
    .flatMap(({ value }) => Array.isArray(value) ? value : [value])
    .filter((v) => (typeof v === 'string' && v.trim()) || typeof v === 'number');
  return [...new Set(target)].join(' · ');
}

export function reviewAttachments(item: PendingActionView): ReviewAttachment[] {
  const result: ReviewAttachment[] = [];
  for (const { key, value } of fields(item)) {
    if (!files.has(key)) continue;
    const byId = key === 'deliverable_id' || key === 'deliverable_ids';
    for (const file of Array.isArray(value) ? value : [value]) {
      if (typeof file === 'string' && file.trim()) {
        result.push(byId ? { id: file, name: file } : { name: file });
      } else if (isRecord(file)) {
        const id = typeof file.deliverable_id === 'string' ? file.deliverable_id : undefined;
        const name = file.name || file.file_name || file.path || id;
        if (typeof name === 'string') result.push(id ? { id, name } : { name });
      }
    }
  }
  return result;
}

// Only omit the duplicate row for references already represented by a preview.
// Extra fields such as paths, links or permissions must remain in the review.
export function isPreviewedReference({ key, value }: Field): boolean {
  if (!files.has(key)) return false;
  const refs = Array.isArray(value) ? value : [value];
  return refs.length > 0 && refs.every(ref => {
    if (typeof ref === 'string') return !!ref.trim() && (key === 'deliverable_id' || key === 'deliverable_ids');
    return isRecord(ref) && typeof ref.deliverable_id === 'string' && !!ref.deliverable_id.trim() &&
      Object.entries(ref).every(([k, v]) => ['deliverable_id', 'name', 'file_name'].includes(k) && typeof v === 'string');
  });
}

function editableField(item: PendingActionView, entries: Field[]): EditableField | undefined {
  const sched = scheduleActionKind(item);
  const skill = skillActionKind(item);
  const keys = isOutgoing(item) ? ['text', 'message', 'content', 'body']
    : isComment(item) ? ['body']
    : (sched === 'create' || sched === 'update') ? ['prompt']
    : skill === 'save' ? ['body']
    : ['bash', 'bash.exec', 'local__bash'].includes(operation(item)) ? ['command'] : [];
  const candidates = entries.filter((e) => keys.includes(e.key) && typeof e.value === 'string');
  // Never pick a field to patch if more than one candidate could be the message.
  if (candidates.length !== 1) return;
  const field = candidates[0];
  const text = field.value as string;
  if (field.key === 'content' && text.trim().startsWith('{')) {
    try {
      const content: unknown = JSON.parse(text);
      if (!isRecord(content) || Object.keys(content).length !== 1 || typeof content.text !== 'string') return;
      return { ...field, text: content.text, encoded: true };
    } catch {
      // Plain text may start with a brace.
    }
  }
  return { ...field, text };
}

export function reviewFields(item: PendingActionView) {
  const entries = fields(item);
  const body = editableField(item, entries);
  // Keep every other argument visible, notably account, recipients and PR review verdict.
  const metadata = entries.filter(e => e.key !== body?.key || e.group !== body?.group);
  return { body, metadata };
}

export function patchReview(item: PendingActionView, text: string, zh: boolean): Args {
  const { body } = reviewFields(item);
  if (body) {
    if (!text.trim()) throw new Error(zh ? '请填写修改后的内容。' : 'Enter the revised content.');
    const args = item.arguments ?? {};
    const value = body.encoded ? JSON.stringify({ text }) : text;
    if (body.group) return { ...args, [body.group]: { ...args[body.group] as Args, [body.key]: value } };
    return { ...args, [body.key]: value };
  }
  let updated: unknown;
  try {
    updated = JSON.parse(text);
  } catch {
    throw new Error(zh ? '请填写有效的 JSON 对象。' : 'Enter a valid JSON object.');
  }
  if (!isRecord(updated) || !Object.keys(updated).length) {
    throw new Error(zh ? '参数需要是非空的 JSON 对象。' : 'Arguments must be a nonempty JSON object.');
  }
  return updated;
}
