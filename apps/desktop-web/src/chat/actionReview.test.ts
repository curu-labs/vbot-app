import test from 'node:test';
import assert from 'node:assert/strict';
import type { PendingActionView } from '../transport/c2.ts';
import { isComment, isOutgoing, isPluginCall, isPreviewedReference, patchReview, reviewAttachments, reviewFields, reviewTarget } from './actionReview.ts';

const request = (tool: string, args: Record<string, unknown>): PendingActionView => ({
  kind: 'approval', action_id: 'review', session_id: 's', created_at_ms: 10,
  tool_name: tool, tool_call_id: 'c', arguments: args,
});

test('declarative plugin write approvals render through the same review path as native tools', () => {
  // 插件工具名保持原名：pr_comment 的 plugin_call 预览仍走评论卡，正文可编辑。
  const comment = { ...request('pr_comment', { repo: 'a/b', pr_number: 7, event: 'COMMENT', body: 'LGTM' }),
    preview: { kind: 'plugin_call' as const, plugin: 'GitHub 代码评审', tool_name: 'pr_comment', write: true } };
  assert.equal(isPluginCall(comment), true);
  assert.equal(isComment(comment), true);
  assert.equal(reviewFields(comment).body?.text, 'LGTM');
  // 非评论类插件工具按通用审批卡处理。
  const other = { ...request('issue_close', { repo: 'a/b', number: 3 }),
    preview: { kind: 'plugin_call' as const, plugin: 'GitHub 代码评审', tool_name: 'issue_close', write: true } };
  assert.equal(isPluginCall(other), true);
  assert.equal(isComment(other), false);
  assert.equal(isPluginCall(request('pr_comment', {})), false);
});

test('editing a message only changes the outbound body, keeping account, target and exact file references', () => {
  const args = { account: 'account-1', channel: '研发群', text: '原文', attachments: [
    { deliverable_id: 'report-1', name: '研发周报.md' }, { path: '/workspace/任务.csv' },
  ] };
  const item = request('feishu.send_message', args);
  assert.equal(isOutgoing(item), true);
  assert.equal(reviewTarget(item), '研发群');
  assert.deepEqual(reviewAttachments(item), [{ id: 'report-1', name: '研发周报.md' }, { name: '/workspace/任务.csv' }]);
  assert.equal(reviewFields(item).body?.text, '原文');
  assert.equal(isPreviewedReference({ key: 'attachments', value: [args.attachments[0]] }), true);
  assert.equal(isPreviewedReference({ key: 'attachments', value: args.attachments }), false);
  assert.equal(isPreviewedReference({ key: 'file', value: { deliverable_id: 'report-1', permissions: 'write' } }), false);
  assert.deepEqual(patchReview(item, '改后的正文', true), { ...args, text: '改后的正文' });
  assert.equal(args.text, '原文');
  assert.throws(() => patchReview(item, '   ', true), /内容/);
  assert.equal(reviewTarget(request('notify_feishu', { message: '摘要' })), '已绑定的飞书私聊');
});

test('MCP IM requests keep their envelope and encoding when a plain-text message is edited', () => {
  const args = {
    data: { receive_id: 'oc_123', msg_type: 'text', content: '{"text":"draft"}', uuid: 'same-id' },
    params: { receive_id_type: 'chat_id' },
  };
  const item = request('mcp__lark__im_v1_message_create', args);
  assert.equal(isOutgoing(item), true);
  assert.equal(reviewTarget(item), 'oc_123');
  assert.equal(reviewFields(item).body?.text, 'draft');
  assert.deepEqual(patchReview(item, 'updated', false), {
    ...args, data: { ...args.data, content: '{"text":"updated"}' },
  });
  assert.equal(reviewFields(request('send_message', { message: 'first', text: 'second' })).body, undefined);
  assert.equal(reviewFields(request('send_message', { content: '{"text":"draft","meta":{}}' })).body, undefined);
});

test('PR comments show repository, review verdict and line comments alongside the editable review', () => {
  const args = { repo: 'org/repo', pr_number: 286, event: 'REQUEST_CHANGES', comments: [{ path: 'file.ts', line: 2, body: 'fix' }], body: 'summary' };
  const item = request('pr_comment', args);
  assert.equal(isOutgoing(item), false);
  assert.equal(isComment(item), true);
  assert.deepEqual(reviewFields(item).metadata.map(e => e.key), ['repo', 'pr_number', 'event', 'comments']);
  assert.deepEqual(patchReview(item, 'new summary', false), { ...args, body: 'new summary' });
  assert.equal(isComment(request('github.comment', { pr: 286, body: 'review' })), true);
  assert.equal(isComment(request('document.comment', { body: 'feedback' })), false);
});

test('unknown operations never borrow message controls or silently lose their parameters', () => {
  const item = request('my_send_message_history', { message: 'query', custom: 4 });
  assert.equal(isOutgoing(item), false);
  assert.equal(reviewFields(item).body, undefined);
  assert.equal(reviewTarget(item), '');
  assert.throws(() => patchReview(item, 'invalid', false), /valid/);
  for (const invalid of ['[]', '{}', 'null']) assert.throws(() => patchReview(item, invalid, false), /nonempty/);
  assert.deepEqual(patchReview(item, '{"custom":1}', false), { custom: 1 });
});
