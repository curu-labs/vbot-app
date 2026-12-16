import type { ActionRespondResult, PendingActionView, QuestionSpec } from '../transport/c2.ts';
import { RpcError } from '../transport/socket.ts';
import I18n from '@vbot/ui/i18n/index.ts';
import { fixedApprovalKind, isOutgoing } from './actionReview.ts';

export type PendingCard = PendingActionView & { questions?: QuestionSpec[] };

export function canRememberAction(item: PendingActionView): boolean {
  return item.kind === 'approval' && !fixedApprovalKind(item) && !isOutgoing(item) && !item.tainted && item.preview?.can_remember !== false
    && (item.preview?.kind === 'device_call' || item.preview?.kind === 'mcp_call');
}

export function missingRequiredAnswer(item: PendingCard, answers: Record<string, string>): boolean {
  const questions = item.questions ?? item.preview?.questions ?? [];
  return questions.some((q) => q.required && (!Object.hasOwn(answers, q.id) || !answers[q.id]?.trim()
    || (q.input_type === 'multi_select' && answers[q.id].trim() === '[]')));
}

/** A conflict may mean the computer is offline. Only a fresh list can confirm removal. */
export async function submitPendingAction(
  actionId: string,
  submit: () => Promise<ActionRespondResult>,
  list: () => Promise<{ items: PendingActionView[] }>,
): Promise<'answered' | 'alreadyHandled'> {
  try {
    const result = await submit();
    if (result?.ok !== true || result.action_id !== actionId) throw new Error(I18n.isZh() ? '未收到此待办的处理结果，请重试。' : 'No result was received for this item. Please try again.');
    return 'answered';
  } catch (error) {
    if (error instanceof RpcError && error.isConflict) {
      const fresh = await list().catch(() => undefined);
      if (Array.isArray(fresh?.items) && !fresh.items.some((item) => item.action_id === actionId)) {
        return 'alreadyHandled';
      }
    }
    throw error;
  }
}

export function pendingActionError(error: unknown): string {
  if (error instanceof RpcError) return error.message.replace(/^\[[^\]]+\]\s*/, '');
  return error instanceof Error ? error.message : I18n.isZh() ? '提交失败，请重试。' : 'Submission failed. Please try again.';
}
