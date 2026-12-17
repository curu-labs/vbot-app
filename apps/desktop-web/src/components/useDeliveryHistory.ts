import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '@vbot/ui/store/useStore';
import type { BotSummary, PendingInboxItem } from '../botClient';
import type { CloudBotBridgeController } from '../cloudBotBridge';
import { sessionApi } from '../api/domains/index.ts';
import type { ApprovalDecision } from '../transport/c2';
import { deliveryFromAction, deliveryLedger, type Delivery } from '../chat/deliveryHistory';
import { isOutgoing } from '../chat/actionReview';

type Decision = { scope: string; session: string; row: Delivery };
type Result = { scope: string; session: string; rows: Delivery[]; failed: boolean };

export function useDeliveryHistory(controller: CloudBotBridgeController, scope: string, active: BotSummary | null, pending: PendingInboxItem[]) {
  const session = active?.session_id ?? '';
  const [submitted, setSubmitted] = useState<Decision[]>([]);
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(r => r + 1), []);
  const hasFile = useStore(s => s.currentSessionId === session && s.messages.some(m => !!m.deliverables?.length));
  const actions = useMemo(() => pending.filter(a => a.session_id === session && isOutgoing(a)), [pending, session]);
  const decisions = useMemo(() => submitted.filter(d => d.scope === scope && d.session === session).map(d => d.row),
    [submitted, scope, session]);
  useEffect(() => { setSubmitted([]); setResult(undefined); }, [scope]);
  const record = (item: PendingInboxItem, decision: ApprovalDecision) => {
    const row = deliveryFromAction(item, decision);
    setSubmitted(items => [{ scope, session: item.session_id, row }, ...items].slice(0, 64));
  };
  const shouldLoad = Boolean(scope && session && (hasFile || decisions.length || actions.length));
  const seq = active?.last_finished_seq;
  useEffect(() => {
    if (!shouldLoad) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async (retry: boolean) => {
      setBusy(true);
      try {
        const data = await sessionApi.getSessionStream(controller.api, session, { limit: 100 });
        if (!live) return;
        // Retain only matching delivery metadata, never the raw working stream.
        const rows = deliveryLedger(data.entries ?? [], decisions, []);
        setResult({ scope, session, rows, failed: false });
        // A delayed check must not race the first request or downgrade a
        // confirmed response when the same session advances beyond this page.
        if (retry && rows.some(d => d.status === 'approved')) {
          timer = setTimeout(() => void read(false), 2500);
        }
        const completed = rows.filter(r => r.actionId && (r.status === 'verified' || r.status === 'error'));
        if (completed.length) {
          setSubmitted(items => {
            let changed = false;
            const updated = items.map(d => {
              if (d.scope !== scope || d.session !== session) return d;
              const match = completed.find(row => row.actionId === d.row.actionId);
              if (!match || match.status === d.row.status) return d;
              changed = true;
              return { ...d, row: match };
            });
            return changed ? updated : items;
          });
        }
      } catch {
        if (live) setResult(old => ({ scope, session, failed: true,
          rows: old?.scope === scope && old.session === session ? old.rows : [] }));
      } finally {
        if (live) setBusy(false);
      }
    };
    void read(true);
    return () => { live = false; clearTimeout(timer); };
  }, [controller, scope, session, shouldLoad, decisions, seq, revision]);
  const snapshot = result?.session === session && result.scope === scope ? result : undefined;
  const rows = useMemo(() => {
    const saved = snapshot?.rows ?? [];
    const fresh = decisions.filter(d => !saved.some(r => r.actionId === d.actionId));
    return deliveryLedger([], [...saved, ...fresh], actions);
  }, [snapshot, actions, decisions]);
  return { rows, busy: busy && shouldLoad, failed: !!snapshot?.failed, refresh, record };
}
export type DeliveryHistory = ReturnType<typeof useDeliveryHistory>;
