import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PendingActionView, StreamEntryView } from '../transport/c2.ts';
import { deliveryFromAction, deliveryLedger } from './deliveryHistory.ts';
import I18n from '@vbot/ui/i18n/index.ts';

I18n.init('zh-CN');

const action: PendingActionView = {
  kind: 'approval', action_id: 'review', turn_id: 'turn', tool_call_id: 'call',
  session_id: 'session', created_at_ms: 10, tool_name: 'feishu.send_message',
  arguments: { channel: '工程群', text: 'private draft', attachments: [{ deliverable_id: 'D1', name: 'Report.md' }] },
};
const approved = deliveryFromAction(action, 'allow_with_patch');
const tool: StreamEntryView = {
  seq: 1, turn_id: 'turn', role: 'assistant', kind: 'assistant', created_at_ms: 9,
  blocks: [{ type: 'tool_use', tool_call_id: 'call', tool_name: action.tool_name, input: action.arguments }],
};
const receipt = (body: unknown, overrides: Partial<StreamEntryView> = {}): StreamEntryView => ({
  seq: 2, turn_id: 'turn', role: 'user', kind: 'tool_result', created_at_ms: 23,
  blocks: [{ type: 'tool_result', tool_call_id: 'call', content: JSON.stringify(body) }],
  ...overrides,
});

test('file references are explicit and never derived from a matching filename', () => {
  assert.deepEqual(deliveryFromAction(action).fileIds, ['D1']);
  const plain = deliveryFromAction({ ...action, arguments: { files: ['Report.md', { name: 'Report.md' }] } });
  assert.deepEqual(plain.fileIds, []);
  assert.equal(plain.status, 'pending');
  assert.equal(JSON.stringify(approved).includes('private draft'), false);
});

test('pending, approved and tool completion are separate states, including when pending list is stale', () => {
  assert.equal(deliveryLedger([tool], [], [action])[0].status, 'pending');
  assert.equal(deliveryLedger([tool], [approved], [action])[0].status, 'approved');
  assert.equal(deliveryLedger([tool, receipt({ success: true })], [approved], [])[0].status, 'unknown');
  const denied = deliveryFromAction(action, 'deny');
  assert.equal(deliveryLedger([receipt({ message_id: 'later' })], [denied], [])[0].status, 'declined');
});

test('both a live decision and a historic send can be matched to the app receipt', () => {
  for (const body of [{ message_id: 'ref' }, { code: 0, data: { message_id: 'ref' } }]) {
    const result = receipt(body);
    for (const [row] of [deliveryLedger([tool, result], [], []), deliveryLedger([result], [approved], [])]) {
      assert.equal(row.status, 'verified');
      assert.equal(row.target, '工程群');
      assert.equal(row.reference, 'ref');
      assert.deepEqual(row.fileIds, ['D1']);
      assert.equal(row.time, 23);
    }
  }
});

test('a result from another turn, missing turn, call or a different tool is never a receipt', () => {
  const foreign = receipt({ message_id: 'other' });
  assert.deepEqual(deliveryLedger([foreign], [], []), []);
  assert.deepEqual(deliveryLedger([{ ...tool, blocks: [{ ...tool.blocks[0], tool_name: 'read' }] }, foreign], [], []), []);
  for (const wrong of [
    { ...foreign, turn_id: 'other' },
    { ...foreign, turn_id: undefined },
    { ...foreign, blocks: [{ ...foreign.blocks[0], tool_call_id: 'other' }] },
    { ...foreign, seq: 0 },
  ]) {
    assert.equal(deliveryLedger([tool, wrong], [], [])[0].status, 'unknown');
  }
  assert.equal(deliveryLedger([{ ...tool, turn_id: undefined }, { ...foreign, turn_id: undefined }], [], [])[0]?.status, 'unknown');
});

test('free text, empty IDs and explicit errors cannot report success', () => {
  for (const body of [
    '已发送', 'message_id: some id', { message_id: '    ' },
    { message_id: 'ref', code: 403 }, { message_id: 'ref', success: false },
    { message_id: 'ref', is_error: true }, { message_id: 'ref', error: 'failure' },
    { data: { message_id: 'ref', success: false } },
  ]) {
    const [row] = deliveryLedger([tool, receipt(body)], [], []);
    assert.notEqual(row.status, 'verified');
    assert.equal(row.reference, undefined);
  }
  const failure = receipt({ message_id: 'ref' });
  failure.blocks[0].is_error = true;
  const [row] = deliveryLedger([failure], [approved], []);
  assert.equal(row.status, 'error');
  assert.equal(row.reference, undefined);
});

test('only the requested action changes when another message uses the same call id in a different turn', () => {
  const second = { ...action, action_id: 'two', turn_id: 'two', arguments: { deliverable_id: 'D2' } };
  const rows = deliveryLedger([receipt({ message_id: 'ref' })], [approved], [second]);
  assert.deepEqual(rows.map(r => [r.fileIds, r.status]), [[['D1'], 'verified'], [['D2'], 'pending']]);
});
