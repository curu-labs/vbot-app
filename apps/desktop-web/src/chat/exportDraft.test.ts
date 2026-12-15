import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StreamEntryView } from '../transport/c2.ts';
import { exportDrafts } from './exportDraft.ts';

const result = (seq: number, content: string, is_error = false): StreamEntryView => ({
  seq, turn_id: `t${seq}`, role: 'user', kind: 'tool_result', created_at_ms: seq * 1000,
  blocks: [{ type: 'tool_result', tool_call_id: `c${seq}`, content, is_error }],
});
const reply = (seq: number): StreamEntryView => ({
  seq, turn_id: `t${seq}`, role: 'assistant', kind: 'assistant', created_at_ms: seq * 1000, blocks: [{ type: 'text', text: 'done' }],
});
const exported = (id: string) => `已生成岗位导出草稿（Draft ID: ${id}），用户可在抽屉一键下载 JSON 或生成 XXXX-XXXX 分享码。`;

test('lists every export in order with its time, regardless of later turns', () => {
  const entries = [result(8, exported('drf_bbb')), reply(9), result(2, exported('drf_aaa')), reply(10)];
  assert.deepEqual(exportDrafts(entries), [{ id: 'drf_aaa', at: 2000 }, { id: 'drf_bbb', at: 8000 }]);
});

test('same draft reported twice is listed once', () => {
  assert.equal(exportDrafts([result(2, exported('drf_aaa')), result(3, exported('drf_aaa'))]).length, 1);
});

test('ignores failed results, unrelated tool output and empty streams', () => {
  assert.deepEqual(exportDrafts([result(2, exported('drf_aaa'), true), reply(3)]), []);
  assert.deepEqual(exportDrafts([result(2, '{"ok":true}'), reply(3)]), []);
  assert.deepEqual(exportDrafts([]), []);
});
