import type { BackgroundTaskView, SessionEventFrame, StreamEntryView } from '../transport/c2.ts';

export function mergeTasks(
  session: string,
  current: readonly BackgroundTaskView[],
  incoming: readonly BackgroundTaskView[],
): BackgroundTaskView[] {
  const tasks = new Map<string, BackgroundTaskView>();
  for (const row of [...current, ...incoming]) {
    if (row.session_id !== session) continue;
    const prev = tasks.get(row.handle);
    if (prev?.status && prev.status !== 'running' && prev.status !== row.status) continue;
    if (prev?.cancel_requested && row.status === 'running' && !row.cancel_requested) continue;
    tasks.set(row.handle, row);
  }
  return [...tasks.values()].sort((a, b) =>
    Number(b.status === 'running') - Number(a.status === 'running') || b.started_at_ms - a.started_at_ms,
  ).slice(0, 50);
}

export function mergeEntries(current: StreamEntryView[], page: StreamEntryView[]) {
  const entries = new Map([...current, ...page].map((row) => [row.seq, row]));
  return [...entries.values()].sort((a, b) => b.seq - a.seq);
}

// Raw tool output stays in the mounted inspector, never in the chat or local storage.
export function liveText(current: string, event: SessionEventFrame<string, Record<string, unknown>>) {
  const p = event.payload;
  switch (event.kind) {
    case 'tool_started': return String(p.tool_name ?? '');
    case 'tool_stream': return (current + String(p.chunk ?? '')).slice(-8000);
    case 'thinking_delta': return (current + String(p.delta ?? '')).slice(-8000);
    case 'thought': return String(p.text ?? '').slice(-8000);
    case 'model_retry': return String(p.reason ?? p.message ?? '');
    case 'tool_finished':
    case 'turn_cancelled':
    case 'turn_failed':
    case 'turn_completed': return '';
    default: return current;
  }
}
