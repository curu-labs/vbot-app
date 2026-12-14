import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BackgroundTaskView, StreamEntryView } from '../transport/c2.ts';
import { liveText, mergeEntries, mergeTasks } from './work.ts';

const task: BackgroundTaskView = {
  handle: 'h', title: 'Build', session_id: 's', kind: 'runner_tool', status: 'running', started_at_ms: 10,
};

test('task events cannot regress a confirmed or pending stop, or leak other employees', () => {
  const stopping = { ...task, cancel_requested: true };
  assert.deepEqual(mergeTasks('s', [stopping], [task]), [stopping]);
  const done = { ...task, status: 'cancelled', result: 'ok' } as const;
  const other = { ...task, session_id: 'another', handle: 'foreign' };
  assert.deepEqual(mergeTasks('s', [stopping], [done, task, other]), [done]);
  const active = { ...task, handle: 'live', started_at_ms: 1 };
  assert.deepEqual(mergeTasks('s', [done], [active, active]), [active, done]);
});

test('activity pages overlap and retain newest content in reverse order', () => {
  const entry: StreamEntryView = { seq: 2, role: 'user', kind: 'inbox', blocks: [], created_at_ms: 1 };
  const revised = { ...entry, created_at_ms: 2 };
  const first = { ...entry, seq: 1 };
  assert.deepEqual(mergeEntries([entry], [first, revised]), [revised, first]);
});

test('live output is bounded and cleared on termination', () => {
  const frame = { session_id: 's', turn_id: 't', seq: 2, timestamp_ms: 1, kind: 'tool_stream', payload: { chunk: 'done' } };
  const output = liveText('a'.repeat(9000), frame);
  assert.equal(output.length, 8000);
  assert.ok(output.endsWith('done'));
  for (const kind of ['tool_finished', 'turn_completed', 'turn_cancelled', 'turn_failed']) {
    assert.equal(liveText(output, { ...frame, kind }), '');
  }
});
