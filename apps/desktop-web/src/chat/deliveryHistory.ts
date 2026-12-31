import { isOutgoing, reviewAttachments, reviewTarget } from './actionReview.ts';
import I18n from '@vbot/ui/i18n/index.ts';
import type { ApprovalDecision, PendingActionView, StreamEntryView } from '../transport/c2.ts';

export type Delivery = {
  callId: string;
  turnId?: string;
  privateFeishu?: boolean;
  actionId?: string;
  fileIds: string[];
  service: string;
  target: string;
  status: 'pending' | 'approved' | 'declined' | 'verified' | 'error' | 'unknown';
  time: number;
  reference?: string;
};

export function deliveryFromAction(item: PendingActionView, decision?: ApprovalDecision): Delivery {
  return {
    callId: item.tool_call_id, turnId: item.turn_id, actionId: item.action_id,
    fileIds: reviewAttachments(item).flatMap(a => a.id ? [a.id] : []),
    privateFeishu: item.tool_name === 'notify_feishu' || (item.tool_name === 'notify_channel' && (!item.arguments?.channel || item.arguments.channel === 'feishu')),
    target: reviewTarget(item),
    service: item.preview?.server_name || item.preview?.app_id ||
      (/feishu|lark/i.test(item.tool_name) ? (I18n.isZh() ? '飞书' : 'Feishu') : ''),
    status: !decision ? 'pending' : decision === 'deny' ? 'declined' : 'approved',
    time: item.created_at_ms,
  };
}

function receiptId(content: string): string | undefined {
  try {
    const result = JSON.parse(content);
    if (!result || typeof result !== 'object') return;
    for (const value of [result, result.data]) {
      if (value && (value.error || value.isError || value.is_error || value.success === false ||
        value.ok === false || (value.code != null && value.code !== 0))) return;
    }
    const ref = result.message_id ?? result.data?.message_id;
    if (typeof ref === 'string' && ref.length < 256 && ref.trim()) return ref.trim();
  } catch { /* Free text is not a receipt. */ }
}

/** Approval only releases a tool. Match the result by turn + call, never by
 * proximity, a filename, an assistant's narrative or successful turn completion. */
export function deliveryLedger(entries: StreamEntryView[], submitted: Delivery[], pending: PendingActionView[]) {
  const key = (turn: string | undefined, call: string) => JSON.stringify([turn, call]);
  const calls = new Map<string, Delivery>();
  const issuedAt = new Map<string, number>();
  for (const e of entries) {
    if (e.kind !== 'assistant') continue;
    for (const b of e.blocks ?? []) {
      if (b.type !== 'tool_use' || !b.tool_call_id || !b.tool_name) continue;
      const item: PendingActionView = {
        kind: 'approval', session_id: '', turn_id: e.turn_id, tool_call_id: b.tool_call_id, tool_name: b.tool_name,
        action_id: '', created_at_ms: e.created_at_ms,
        arguments: b.input && typeof b.input === 'object' ? b.input as Record<string, unknown> : undefined,
      };
      if (!isOutgoing(item)) continue;
      const k = key(e.turn_id, b.tool_call_id);
      issuedAt.set(k, e.seq);
      calls.set(k, { ...deliveryFromAction(item), status: 'unknown' });
    }
  }
  for (const item of submitted) calls.set(key(item.turnId, item.callId), item);
  for (const e of entries) {
    if (e.kind !== 'tool_result' || !e.turn_id) continue;
    for (const b of e.blocks ?? []) {
      if (b.type !== 'tool_result' || !b.tool_call_id) continue;
      const k = key(e.turn_id, b.tool_call_id);
      const call = calls.get(k);
      if (!call || call.status === 'declined' || call.status === 'verified' || (issuedAt.get(k) ?? -1) >= e.seq) continue;
      const reference = receiptId(b.content ?? '');
      calls.set(k, { ...call, time: e.created_at_ms, reference: b.is_error ? undefined : reference,
        status: b.is_error ? 'error' : reference ? 'verified' : 'unknown' });
    }
  }
  for (const item of pending) {
    if (!isOutgoing(item) || submitted.some(row => row.actionId === item.action_id)) continue;
    calls.set(key(item.turn_id, item.tool_call_id), deliveryFromAction(item));
  }
  return [...calls.values()].sort((a, b) => b.time - a.time);
}
