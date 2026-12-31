// Run: node --test src/chat/c2Chat.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OpenDrafts,
  SessionInbox,
  activityText,
  approvalDecision,
  bubbleFromMessage,
  confirmationFor,
  extractFeishuPairCode,
  historyToChatMessages,
  onboardingSetupKind,
  questionAnswers,
  questionSpecToUserQuestion,
  takeoverFromEvent,
  turnFailedCode,
  turnFailedText,
} from './c2Chat.ts';
import type { ChatMessageView, PendingActionView } from '../transport/c2.ts';
import I18n from '@vbot/ui/i18n/index.ts';

I18n.init('zh-CN');

const msg = (over: Partial<ChatMessageView>): ChatMessageView => ({
  id: 'm1',
  session_id: 's',
  direction: 'in',
  peer: 'user',
  text: 'hi',
  created_at_ms: 1765435200000,
  ...over,
});

test('history: in → user, out → assistant; colleague traffic is dropped', () => {
  const out = historyToChatMessages([
    msg({ id: 'a', direction: 'in', text: '帮我检查' }),
    msg({ id: 'b', direction: 'out', peer: 'bot_2', text: '同事间消息' }),
    msg({
      id: 'c',
      direction: 'out',
      text: '收到',
      attachments: [{ kind: 'deliverable', name: 'r.md', deliverable_id: 'd1' }, { kind: 'link', name: 'PR', url: 'https://x/pr/1' }],
    }),
  ]);
  assert.deepEqual(out.map((m) => [m.id, m.role]), [['a', 'user'], ['c', 'assistant']]);
  assert.equal(out[0].timestamp, new Date(1765435200000).toISOString());
  assert.match(out[1].content, /^收到/);
  assert.doesNotMatch(out[1].content, /r[.]md/);
  assert.equal(out[1].deliverables?.[0].deliverable_id, 'd1');
  assert.equal(out[1].standalone, true);
  assert.match(out[1].content, /\[PR\]\(https:\/\/x\/pr\/1\)/);
});

test('message events become bubbles under their own id', () => {
  const b = bubbleFromMessage({ id: 'msg_out', direction: 'out', peer: 'user', text: 'ok', created_at_ms: 1 });
  assert.deepEqual([b.id, b.role, b.content], ['msg_out', 'assistant', 'ok']);
});

test('a send made while idle is echoed by its turn.submit ids', () => {
  const inbox = new SessionInbox();
  inbox.submit('local1', '帮我检查', false);
  assert.equal(inbox.rows().length, 0);
  inbox.accepted('local1', { inbox_id: 'in_1', message_id: 'msg_in_1' });
  assert.deepEqual(inbox.inboundUser({ id: 'msg_in_1', text: '帮我检查' }), { kind: 'local', localId: 'local1', wasQueued: false });
  // A second identical message is someone else's.
  assert.deepEqual(inbox.inboundUser({ id: 'msg_in_2', text: '帮我检查' }), { kind: 'remote' });
});

test('an echo that beats the turn.submit answer is matched by its prompt', () => {
  const inbox = new SessionInbox();
  inbox.submit('local1', '你好', false);
  assert.deepEqual(inbox.inboundUser({ id: 'msg_in_9', inbox_id: 'in_9', text: '你好' }), { kind: 'local', localId: 'local1', wasQueued: false });
  assert.equal(inbox.accepted('local1', { inbox_id: 'in_9', message_id: 'msg_in_9' }), false);
});

test('a send made while busy is a queue row until it is claimed', () => {
  const inbox = new SessionInbox();
  inbox.submit('local1', '再看下这个', true);
  assert.deepEqual(inbox.rows(), [{ id: 'local1', text: '再看下这个' }]);
  inbox.accepted('local1', { inbox_id: 'in_1', message_id: 'msg_in_1' });
  assert.equal(inbox.inboxIdOf('local1'), 'in_1');
  assert.equal(inbox.inboxUpdated('in_1', '再看下这个吧'), true);
  assert.equal(inbox.rows()[0].text, '再看下这个吧');
  assert.deepEqual(inbox.inboundUser({ id: 'msg_in_1', inbox_id: 'in_1', text: '再看下这个吧' }), { kind: 'local', localId: 'local1', wasQueued: true });
  assert.equal(inbox.rows().length, 0);
});

test('messages queued elsewhere show as rows and leave when claimed or cancelled', () => {
  const inbox = new SessionInbox();
  inbox.restore([{ inbox_id: 'in_a', prompt: 'A', created_at_ms: 1 }]);
  assert.equal(inbox.inboxUpdated('in_b', 'B'), true);
  assert.deepEqual(inbox.rows().map((r) => r.id), ['in_a', 'in_b']);
  assert.deepEqual(inbox.inboundUser({ id: 'm', inbox_id: 'in_a', text: 'A' }), { kind: 'remote', dequeuedRowId: 'in_a' });
  assert.equal(inbox.cancelled(['in_b']), true);
  assert.equal(inbox.rows().length, 0);
});

test('inbox_updated for an own idle send adds no row', () => {
  const inbox = new SessionInbox();
  inbox.submit('local1', 'X', false);
  assert.equal(inbox.inboxUpdated('in_1', 'X'), false);
  assert.equal(inbox.rows().length, 0);
});

test('history restore keeps the local id of an own queued send', () => {
  const inbox = new SessionInbox();
  inbox.submit('local1', 'Q', true);
  inbox.accepted('local1', { inbox_id: 'in_1', message_id: 'msg_in_1' });
  inbox.restore([{ inbox_id: 'in_1', prompt: 'Q', created_at_ms: 1 }]);
  assert.deepEqual(inbox.rows(), [{ id: 'local1', inboxId: 'in_1', text: 'Q' }]);
});

test('a failed send leaves no row behind', () => {
  const inbox = new SessionInbox();
  inbox.submit('local1', 'Q', true);
  inbox.rejected('local1');
  assert.equal(inbox.rows().length, 0);
});

test('approval decisions map the old card choices onto C2', () => {
  assert.deepEqual(approvalDecision(false, undefined), { decision: 'deny' });
  assert.deepEqual(approvalDecision(true, undefined), { decision: 'allow_once' });
  assert.deepEqual(approvalDecision(true, { trustAlways: true }, { kind: 'device_call', can_remember: false }), { decision: 'allow_once' });
  assert.deepEqual(approvalDecision(true, { remember: 'session' }), { decision: 'allow_once' });
  assert.deepEqual(approvalDecision(true, { alwaysAllowTool: true }, { kind: 'mcp_call' }), { decision: 'allow_always', remember_scope: 'bot_authorization' });
  assert.deepEqual(approvalDecision(true, { trust: { duration: 'persist' } }, { kind: 'device_call' }), {
    decision: 'allow_always',
    remember_scope: 'device_rule',
  });
});

test('question answers: card JSON passes through, composer text keys by the single question id', () => {
  const qs = [{ id: 'review_time', question: '何时？', input_type: 'datetime' as const }];
  assert.deepEqual(questionAnswers('{"review_time":"2026-12-14T10:00"}', qs), { review_time: '2026-12-14T10:00' });
  assert.deepEqual(questionAnswers('{"tags":["a","b"]}', qs), { tags: '["a","b"]' });
  assert.deepEqual(questionAnswers('下周一上午', qs), { review_time: '下周一上午' });
  assert.deepEqual(questionAnswers('', qs), {});
  assert.deepEqual(questionAnswers('{not json', qs), { review_time: '{not json' });
});

test('question specs keep id, widget and option metadata', () => {
  const q = questionSpecToUserQuestion({
    id: 'stack',
    question: '技术栈？',
    input_type: 'multi_select',
    required: true,
    options: [{ label: 'React', value: 'react', recommended: true }],
  });
  assert.deepEqual(q, {
    id: 'stack',
    question: '技术栈？',
    inputType: 'multi_select',
    multiSelect: true,
    required: true,
    options: [{ label: 'React', value: 'react', recommended: true }],
  });
});

test('pending actions become cards; questions come from the preview in history', () => {
  const base: PendingActionView = {
    action_id: 'act_q_01',
    kind: 'question',
    session_id: 's',
    tool_call_id: 'call_ask_01',
    tool_name: 'AskUserQuestion',
    created_at_ms: 1,
    preview: { kind: 'questions', questions: [{ id: 'review_time', question: '请选择复盘提醒日期与时间', input_type: 'datetime', required: true }] },
  };
  const card = confirmationFor(base);
  assert.equal(card.confirmationType, 'user_question');
  assert.equal(card.summary, '请选择复盘提醒日期与时间');
  assert.equal(card.details.questions?.[0].inputType, 'datetime');

  const mcp = confirmationFor({
    ...base,
    kind: 'approval',
    tool_name: 'mcp__gh__create_issue',
    tainted: true,
    preview: { kind: 'mcp_call', server_name: 'gh', tool_name: 'create_issue', description: '建 issue' },
  });
  assert.equal(mcp.confirmationType, 'mcp');
  assert.deepEqual(mcp.details.mcpCall, { serverName: 'gh', toolName: 'create_issue', description: '建 issue' });
  assert.equal(mcp.details.tainted, true);

  const bash = confirmationFor({ ...base, kind: 'approval', tool_name: 'bash', arguments: { command: 'ls' }, preview: undefined });
  assert.equal(bash.confirmationType, 'bash');
  assert.equal(bash.details.command, 'ls');
});

test('takeover cards keep the action id the release resolves', () => {
  const card = takeoverFromEvent({
    action_id: 'act_tk_01',
    kind: 'takeover',
    tool_call_id: 'call_tk_01',
    bot_id: 'bot_chief_01',
    reason: 'SSO 登录',
    url: 'https://sso.corp.example.com/login',
    created_at_ms: 1,
  });
  assert.equal(card.actionId, 'act_tk_01');
  assert.equal(card.url, 'https://sso.corp.example.com/login');
});

test('status line and failure banner', () => {
  assert.equal(activityText({ phase: 'waiting_question', step: '等待用户确认问题' }), '等待用户确认问题');
  assert.equal(activityText({ phase: 'working' }), '正在工作…');
  assert.equal(activityText({ phase: 'idle', step: 'x' }), null);
  assert.equal(activityText(null), null);
  assert.equal(turnFailedText({ error: '超出预算', retry_after_ms: 1500 }), '超出预算（约 2 秒后自动重试）');
  assert.equal(turnFailedText({ error: '模型不可用', retry_after_ms: 120_000 }), '模型不可用（约 2 分钟后自动重试）');
  assert.equal(turnFailedText({ error: '' }), '这一步执行失败了');
});

test('the server code identifies rate limits independently of retry timing', () => {
  assert.equal(turnFailedCode('RATE_LIMITED'), 'RATE_LIMITED');
  assert.equal(turnFailedCode(undefined), 'MODEL_ERROR');
  assert.equal(turnFailedCode('unknown'), 'MODEL_ERROR');
  assert.equal(turnFailedText({ code: 'RATE_LIMITED', error: '请求过多', retry_after_ms: 60_000 }), '请求过多（约 1 分钟后自动重试）');
});

test('blocked requests and exhausted retries never promise automatic retries', () => {
  const blocked = { code: 'NETWORK_BLOCKED', error: '模型请求被网络安全策略拦截' };
  assert.equal(turnFailedCode(blocked.code), 'NETWORK_BLOCKED');
  assert.equal(turnFailedText(blocked), blocked.error);
  assert.equal(turnFailedText({ ...blocked, retry_after_ms: 60_000 }), blocked.error);
  assert.equal(turnFailedText({ code: 'retry_exhausted', error: '停止重试', retry_after_ms: 60_000 }), '停止重试');
});

test('drafts the turn did not close are dropped when it ends', () => {
  const drafts = new OpenDrafts();
  drafts.opened('m_ok');
  drafts.opened('m_ok');
  drafts.opened('m_lost');
  drafts.closed('m_ok');
  assert.deepEqual(drafts.turnEnded(), ['m_lost']);
  assert.deepEqual(drafts.turnEnded(), []);
  drafts.opened('m_before_reconnect');
  drafts.reset(['m_inflight']);
  assert.deepEqual(drafts.turnEnded(), ['m_inflight']);
});

test('report cards survive reconnect without swallowing other files or merging replies', () => {
  const report = msg({ id: 'report', direction: 'out', peer: 'user', text: '', attachments: [
    { kind: 'deliverable', name: 'weekly.pdf', deliverable_id: 'd1', size_bytes: 400 },
    { kind: 'deliverable', name: 'notes.txt' },
    { kind: 'file', name: 'table.csv' },
  ] });
  const history = historyToChatMessages([report, { ...report, id: 'next' }]);
  assert.deepEqual(history.map((row) => row.id), ['report', 'next']);
  assert.ok(history.every((row) => row.standalone));
  assert.deepEqual(history[0].deliverables, bubbleFromMessage(report).deliverables);
  assert.equal(history[0].deliverables?.[0].size_bytes, 400);
  assert.match(history[0].content, /notes[.]txt/);
  assert.match(history[0].content, /table[.]csv/);
  assert.doesNotMatch(history[0].content, /weekly[.]pdf/);
  assert.equal(bubbleFromMessage({ ...report, direction: 'in' }).deliverables, undefined);
});

test('onboardingSetupKind separates setup actions from generic permission approvals', () => {
  const mk = (over: Partial<PendingActionView>): PendingActionView => ({
    action_id: 'act_setup',
    kind: 'approval',
    session_id: 's1',
    tool_call_id: 'call_1',
    tool_name: 'Bash',
    created_at_ms: 1,
    ...over,
  });

  assert.equal(onboardingSetupKind(mk({ tool_name: 'channel_connect', preview: { kind: 'channel_connect' } })), 'channel_connect');
  assert.equal(onboardingSetupKind(mk({ tool_name: 'channel_connect', preview: undefined })), 'channel_connect');
  assert.equal(onboardingSetupKind(mk({ tool_name: 'channel_pair', preview: { kind: 'channel_pair', code: 'cd34ef' } })), 'channel_pair');
  assert.equal(onboardingSetupKind(mk({ tool_name: 'channel_pair', preview: undefined })), 'channel_pair');
  assert.equal(onboardingSetupKind(mk({ tool_name: 'request_feishu_connect', preview: { kind: 'feishu_connect' } })), 'feishu_connect');
  assert.equal(onboardingSetupKind(mk({ tool_name: 'request_feishu_connect', preview: undefined })), 'feishu_connect');
  assert.equal(onboardingSetupKind(mk({ tool_name: 'request_feishu_pair_code', preview: { kind: 'feishu_pair', code: 'ab12cd' } })), 'feishu_pair');
  assert.equal(onboardingSetupKind(mk({ tool_name: 'app_connect', preview: { kind: 'app_connect', slug: 'plane' } })), 'app_connect');
  assert.equal(onboardingSetupKind(mk({ tool_name: 'app_grant', preview: { kind: 'app_grant', slug: 'plane', title: 'Plane' } })), 'app_grant');
  assert.equal(onboardingSetupKind(mk({ tool_name: 'app_grant', preview: undefined })), 'app_grant');

  // Non-onboarding tools and non-approval kinds stay on their dedicated flows.
  assert.equal(onboardingSetupKind(mk({ tool_name: 'Bash' })), null);
  assert.equal(onboardingSetupKind(mk({ tool_name: 'pr_comment' })), null);
  assert.equal(onboardingSetupKind(mk({ tool_name: 'mcp__plane__create', preview: { kind: 'mcp_call', server_name: 'plane', tool_name: 'create' } })), null);
  assert.equal(onboardingSetupKind(mk({ kind: 'question', tool_name: 'AskUserQuestion' })), null);
  assert.equal(onboardingSetupKind(mk({ kind: 'takeover', tool_name: 'request_takeover' })), null);
});

test('extractFeishuPairCode and enriched app_connect confirmationFor', () => {
  assert.equal(
    extractFeishuPairCode({ preview: { kind: 'channel_pair', code: 'a1b2c3' }, reason: 'old text' }),
    'a1b2c3',
  );
  assert.equal(
    extractFeishuPairCode({ preview: { kind: 'feishu_pair', code: 'f1e2d3' }, reason: 'old text' }),
    'f1e2d3',
  );
  assert.equal(
    extractFeishuPairCode({ preview: { kind: 'feishu_pair', instruction: '向飞书机器人私聊发送：绑定 9a8b7c' } }),
    '9a8b7c',
  );
  assert.equal(
    extractFeishuPairCode({ preview: undefined, reason: '飞书私聊配对码：cafe01（发送「绑定 cafe01」完成后点击确认）' }),
    'cafe01',
  );

  const card = confirmationFor({
    action_id: 'act_plane_1',
    kind: 'approval',
    session_id: 's1',
    tool_call_id: 'call_plane_1',
    tool_name: 'app_connect',
    arguments: { app: 'plane' },
    preview: {
      kind: 'app_connect',
      app_id: 'builtin-plane',
      slug: 'plane',
      title: 'Plane',
      auth_type: 'token',
      endpoint_url: 'https://mcp.plane.so/mcp',
      token_hint: '在 Plane API Tokens 获取',
      description: 'Plane 项目管理',
    },
    created_at_ms: 1,
  });
  assert.deepEqual(card.details.appConnect, {
    slug: 'plane',
    title: 'Plane',
    authType: 'token',
    description: 'Plane 项目管理',
    endpointUrl: 'https://mcp.plane.so/mcp',
    tokenHint: '在 Plane API Tokens 获取',
  });
});

test('status and failure text follow the UI language', () => {
  I18n.init('en-US');
  try {
    assert.equal(activityText({ phase: 'waiting_approval' }), 'Waiting for your approval');
    assert.equal(turnFailedText({ code: 'RATE_LIMITED', error: '', retry_after_ms: 90_000 }), 'This step failed (retrying automatically in about 2 min)');
  } finally {
    I18n.init('zh-CN');
  }
});
