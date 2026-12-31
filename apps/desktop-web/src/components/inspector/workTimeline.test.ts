import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BotDeliverable } from '../../botClient.ts';
import type { StreamEntryView } from '../../transport/c2.ts';
import { chatSteps, describeAction, fileSteps, liveStep, mergeSteps, streamSteps, taskLabel } from './workTimeline.ts';

const call: StreamEntryView = {
  seq: 12, turn_id: 't', role: 'assistant', kind: 'assistant', created_at_ms: 100,
  thinking: 'secret thinking',
  blocks: [{ type: 'text', text: 'secret narrative' },
    { type: 'tool_use', tool_name: 'Bash', tool_call_id: 'same', input: { command: 'cat secret' } }],
};
const result: StreamEntryView = {
  seq: 13, turn_id: 't', role: 'user', kind: 'tool_result', created_at_ms: 110,
  blocks: [{ type: 'tool_result', tool_call_id: 'same', content: 'secret output', is_error: true }],
};
const event = {
  session_id: 's', turn_id: 't', seq: 16, timestamp_ms: 105, kind: 'tool_started',
  payload: { tool_name: 'Bash', tool_call_id: 'same', arguments: 'secret input', output: 'secret output' },
};

test('only real work records appear and raw tool data never appears in the timeline', () => {
  const hidden = { ...call, blocks: [{ type: 'text' as const, text: 'secret' }] };
  assert.deepEqual(streamSteps([hidden]), []);
  assert.equal(liveStep({ ...event, kind: 'thinking_delta' }), undefined);
  assert.equal(liveStep({ ...event, kind: 'tool_stream' }), undefined);
  const steps = streamSteps([call, result, { ...hidden, kind: 'inbox' }]);
  assert.deepEqual(steps.map(r => r.action), ['command', 'tool', 'inbox']);
  assert.doesNotMatch(JSON.stringify(steps), /secret/);
  assert.equal(taskLabel({ kind: 'runner_tool', title: 'Running curl -H secret' }, true), '运行命令');
  assert.equal(taskLabel({ kind: 'runner_tool', title: 'secret' }, false), 'Background task');
  assert.equal(taskLabel({ kind: 'vcoder', title: 'secret' }, true), '处理编程任务');
  assert.equal(taskLabel({ kind: 'remote_task', title: 'secret' }, true), '处理编程任务');
  assert.equal(taskLabel({ kind: 'remote_task', title: 'secret' }, false), 'Work on a coding task');
});

test('a tool result on a newer page pairs with its exact call, never an adjacent turn', () => {
  const a = streamSteps([result]);
  const b = streamSteps([call, { ...call, turn_id: 'other', seq: 8 }]);
  const rows = mergeSteps(a, b);
  assert.deepEqual(rows.map(r => [r.turn, r.at, r.action, r.status]),
    [['t', 110, 'command', 'failed'], ['other', 100, 'command', 'recorded']]);
  assert.deepEqual(mergeSteps(b, a), rows);
  assert.deepEqual(mergeSteps(rows, [...a, ...b]), rows);
});

test('a live start does not stay active after completion and an approval request is not a receipt', () => {
  const live = liveStep(event)!;
  const ended = liveStep({ ...event, kind: 'tool_finished', timestamp_ms: 106,
    payload: { ...event.payload, status: 'pending_approval' } })!;
  assert.doesNotMatch(JSON.stringify([live, ended]), /secret/);
  assert.equal(live.status, 'running');
  const rows = mergeSteps([live], [ended]);
  const history = streamSteps([call, { ...result, blocks: [{ type: 'tool_result', tool_call_id: 'same' }] }]);
  assert.equal(mergeSteps(rows, history)[0].status, 'requested');
  assert.equal(mergeSteps([], history)[0].status, 'returned');
  assert.equal(mergeSteps(rows, [live])[0].status, 'requested');
});

test('unknown tools cannot inject display text and service labels are localized', () => {
  const action = (tool_name: string) => liveStep({ ...event, payload: { ...event.payload, tool_name } })!.action;
  assert.equal(describeAction(action('mcp__feishu__secret'), true), '调用飞书');
  assert.equal(describeAction(action('mcp__github__secret'), false), 'Use GitHub');
  assert.equal(describeAction(action('mcp_discover_tools'), true), '调用关联应用');
  assert.equal(describeAction(action('mcp_call_tool'), false), 'Use a connected app');
  assert.equal(describeAction(action('web_search'), true), '搜索网页');
  assert.equal(describeAction(action('notify_channel'), true), '调用消息渠道');
  assert.equal(describeAction(action('channel_connect'), false), 'Use a channel');
  assert.equal(describeAction(action('channel_pair'), true), '调用消息渠道');
  assert.equal(describeAction(action('remote_workspaces_list'), true), '处理编程任务');
  assert.equal(describeAction(action('remote_workspace_wake'), false), 'Work on a coding task');
  assert.equal(describeAction(action('remote_task_dispatch'), true), '处理编程任务');
  assert.equal(describeAction(action('remote_task_status'), false), 'Work on a coding task');
  assert.equal(describeAction(action('__proto__'), false), 'Tool call');
  assert.equal(describeAction(action('secret command --token'), false), 'Tool call');
});

test('deliverables are distinct current-session files and chat copies do not duplicate them', () => {
  const file: BotDeliverable = {
    kind: 'file', deliverable_id: 'd', name: '/secret/path/周报.md?token=secret', bot_id: 'b', session_id: 's',
    updated_at_ms: 125, note: 'secret', target_ref: '/secret',
  };
  const rows = fileSteps([file, { ...file, session_id: 'other' }, { ...file, bot_id: 'other' },
    { ...file, kind: 'link' }], 'b', 's');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].file?.name, '周报.md');
  assert.doesNotMatch(JSON.stringify(rows), /secret/);
  const chat = { role: 'assistant' as const, timestamp: new Date(126).toISOString(),
    deliverables: [{ kind: 'deliverable' as const, deliverable_id: 'd', name: '周报.md' }] };
  const copies = chatSteps([chat, { ...chat, role: 'user' }]);
  assert.equal(copies.length, 1);
  const added = liveStep({ ...event, kind: 'deliverable_added', payload: { ...file } })!;
  assert.equal(mergeSteps(rows, [added, ...copies]).length, 1);
  assert.equal(mergeSteps(rows, [added, ...copies])[0].at, 126);
});
