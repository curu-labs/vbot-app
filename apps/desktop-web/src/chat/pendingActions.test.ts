import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { RuntimeEvent } from '@vbot/shared';
import type { PendingActionView } from '../transport/c2.ts';
import { fixedApprovalReview, patchReview } from './actionReview.ts';
import { canRememberAction, missingRequiredAnswer, submitPendingAction } from './pendingActions.ts';
import { ApiError } from '../api/errors.ts';
import { createFakeApi, fakeResponse } from '../api/testing.ts';
import I18n from '@vbot/ui/i18n/index.ts';

I18n.init('zh-CN');

const approval: PendingActionView = {
  action_id: 'a', kind: 'approval', session_id: 's', tool_call_id: 'c', tool_name: 'local__edit',
  created_at_ms: 123, preview: { kind: 'device_call', can_remember: true },
};
const question: PendingActionView = {
  ...approval, kind: 'question', action_id: 'q', tool_name: 'AskUserQuestion',
  preview: { kind: 'questions', questions: [{ id: 'day', question: '请选择日期', input_type: 'date', required: true }] },
};

test('a failed conflict check must never imply that the pending item was resolved', async () => {
  const offline = new ApiError({ status: 409, code: 'conflict', message: '电脑已离线', method: 'POST', path: '/api/v1/actions/{actionID}/approve' });
  const reject = async () => { throw offline; };
  await assert.rejects(submitPendingAction('a', reject, reject), offline);
  await assert.rejects(submitPendingAction('a', reject, async () => ({ items: [approval] })), offline);
  assert.equal(await submitPendingAction('a', reject, async () => ({ items: [question] })), 'alreadyHandled');
});

test('permanent approvals require an eligible action and required questions need their own non-empty answers', () => {
  assert.equal(canRememberAction(approval), true);
  assert.equal(canRememberAction({ ...approval, tainted: true }), false);
  assert.equal(canRememberAction({ ...approval, tool_name: 'feishu.send_message', preview: { kind: 'mcp_call', can_remember: true } }), false);
  assert.equal(canRememberAction({ ...approval, preview: { kind: 'mcp_call', can_remember: false } }), false);
  assert.equal(missingRequiredAnswer(question, { wrong: 'ok', day: '  ' }), true);
  assert.equal(missingRequiredAnswer(question, { day: '2026-12-15' }), false);
  assert.equal(missingRequiredAnswer({ ...question, questions: [{ id: 'm', question: '?', input_type: 'multi_select', required: true }] }, { m: '[]' }), true);
});

test('component and managed MCP approvals bind their arguments even with a stale remember flag', () => {
  const definition = { name: 'counts', description: 'Count issues' };
  const item = { ...approval, tool_name: 'component_create', arguments: { definition, keep: true } };
  const review = fixedApprovalReview(item, false);
  assert.deepEqual(review?.fields, [['Component', definition.name], ['Purpose', definition.description]]);
  for (const tool_name of ['component_create', 'component_delete', 'mcp_search', 'mcp_deploy', 'mcp_disable', 'managed__weather__012345abcdef']) {
    assert.equal(canRememberAction({ ...item, tool_name }), false);
    assert.throws(() => patchReview({ ...item, tool_name }, '{"name":"other"}', false), /cannot be edited/);
  }
  const mcp: PendingActionView = {
    ...approval, tool_name: 'mcp__custom__component_create',
    preview: { kind: 'mcp_call', tool_name: 'component_create', can_remember: true },
  };
  assert.equal(fixedApprovalReview(mcp, false), undefined);
  assert.equal(canRememberAction(mcp), true);
  assert.deepEqual(patchReview(mcp, '{"custom":1}', false), { custom: 1 });
});

test('managed approvals do not intercept unapproved build/status or unrelated MCP tools', () => {
  for (const tool_name of ['mcp_build', 'mcp_status', 'mcp__external__mcp_search', 'mcp__external__managed__weather__012345abcdef']) {
    assert.equal(fixedApprovalReview({ ...approval, tool_name }, false), undefined);
  }
  assert.equal(fixedApprovalReview({ ...question, tool_name: 'mcp_search' }, false), undefined);
  const search = fixedApprovalReview({ ...approval, tool_name: 'mcp_search', arguments: { query: 'air quality' } }, false);
  assert.ok(search?.fields.some(([, value]) => value === 'air quality'));
});

test('managed calls use the trusted title prefix for transport, while unknown previews warn about possible changes', () => {
  const item = { ...approval, tool_name: 'managed__catalog__012345abcdef' };
  const preview = { title: '调用远程 MCP · 公开 HTTPS GET', description: 'HTTP GET example' };
  for (const zh of [false, true]) {
    const remote = fixedApprovalReview({ ...item, preview }, zh);
    assert.match(remote!.impact, /tools\/call/);
    assert.doesNotMatch(remote!.impact, /只读|read.only|HTTP GET/i);
    const unknown = fixedApprovalReview({ ...item, preview: { ...preview, title: 'Other transport' } }, zh);
    assert.match(unknown!.impact, /可能修改外部数据|may change external data/);
    assert.doesNotMatch(unknown!.impact, /只读|read.only|HTTP GET/i);
    const temporary = fixedApprovalReview({ ...item, tool_name: 'mcp_deploy', arguments: { keep: false } }, zh);
    assert.ok(temporary?.fields.some(([, value]) => /1 小时|1 hour/.test(value)));
  }
});

// Exercise the actual bridge, store and card renderer. Vite resolves the same
// workspace imports as the app without starting a network listener.
const vite = await createServer({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
(await vite.ssrLoadModule('@vbot/ui/i18n/index') as typeof import('@vbot/ui/i18n/index')).default.init('zh-CN');
const { CloudBotBridgeController } = await vite.ssrLoadModule('/src/cloudBotBridge.ts') as typeof import('../cloudBotBridge.ts');
let items: PendingActionView[] = [];
let offline = false;
const calls: string[] = [];
// 假服务端：历史与待办列表直接返回当前 items；审批 / 回答在“离线”时返回 409。
const respond = (kind: string) => ({ pathParams }: { pathParams: Record<string, string> }) => {
  calls.push(kind);
  if (offline) return fakeResponse(409, { code: 'conflict', message: '电脑已离线' });
  return { ok: true, action_id: pathParams.actionID, status: kind === 'approve' ? 'approved' : 'answered' };
};
const server = createFakeApi({
  'GET /api/v1/sessions/{id}/history': () => ({ pending_actions: items, messages: [], session: { session_id: 's' } }),
  'GET /api/v1/pending': () => ({ items }),
  'POST /api/v1/actions/{actionID}/approve': respond('approve'),
  'POST /api/v1/actions/{actionID}/answer': respond('answer'),
});
const bridge = new CloudBotBridgeController({
  autoConnect: false, persistConfig: false,
  initialConfig: { serverUrl: server.baseUrl },
  fetchImpl: server.fetchImpl,
  emitToUi(message) {
    const m = message as { type: string; data: { event: RuntimeEvent } };
    if (m.type === 'runtimeEvent') useStore.getState().handleRuntimeEvent(m.data.event);
  },
});
const host = bridge.createHostBridgeApi();
const { registerHostBridge } = await vite.ssrLoadModule('@vbot/ui/bridge') as typeof import('@vbot/ui/bridge');
registerHostBridge(host);
const { useStore } = await vite.ssrLoadModule('@vbot/ui/store/useStore') as typeof import('@vbot/ui/store/useStore');
const { QuestionCard } = await vite.ssrLoadModule('@vbot/ui/components/QuestionCard') as typeof import('@vbot/ui/components/QuestionCard');
const pending = () => useStore.getState().pendingApprovals;

test('chat and inbox keep offline approvals, close on acknowledgement and ignore late answers', async () => {
  items = [approval];
  await bridge.openSession('s');
  assert.equal(pending()[0].toolName, 'local__edit');
  assert.equal(pending()[0].type, 'file_write');
  offline = true;
  useStore.getState().confirmTool('c', true, undefined, 's');
  assert.equal(pending()[0].response?.submitting, true);
  useStore.getState().confirmTool('c', true, undefined, 's');
  await setImmediate();
  assert.deepEqual(calls.splice(0), ['approve']);
  assert.match(pending()[0].response?.error ?? '', /离线/);
  await assert.rejects(bridge.respondAction(approval, { decision: 'allow_once' }), /离线/);
  assert.equal(pending().length, 1);
  offline = false;
  await bridge.respondAction(approval, { decision: 'allow_once' });
  assert.equal(pending().length, 0);
  calls.length = 0;
  items = [question];
  await bridge.openSession('s');
  host.postMessage({ type: 'confirmTool', toolCallId: 'c', confirmed: true, confirmationId: 'a', sessionId: 's' });
  await setImmediate();
  assert.equal(calls.length, 0);
  assert.equal(pending()[0].id, 'q');
});

test('required questions stay open on skip and resolve on a successful answer only', async () => {
  items = [question];
  await bridge.openSession('s');
  calls.length = 0;
  const html = renderToStaticMarkup(createElement(QuestionCard, { approval: pending()[0] }));
  assert.doesNotMatch(html, /question-skip-btn|Esc skips|Esc 跳过/);
  useStore.getState().answerQuestion('c', '', 's');
  await setImmediate();
  assert.match(pending()[0].response?.error ?? '', /必答/);
  assert.equal(calls.length, 0);
  useStore.getState().answerQuestion('c', '{"day":"2026-12-15"}', 's');
  await setImmediate();
  assert.deepEqual(calls, ['answer']);
  assert.equal(pending().length, 0);
});

test('optional questions can be skipped and takeovers cannot pass through either card RPC', async () => {
  const optional: PendingActionView = {
    ...question, action_id: 'optional',
    preview: { kind: 'questions', questions: [{ id: 'note', question: '补充说明' }] },
  };
  const takeover: PendingActionView = { ...approval, kind: 'takeover', action_id: 't', tool_call_id: 't' };
  items = [optional, takeover];
  await bridge.openSession('s');
  calls.length = 0;
  assert.equal(pending().length, 1);
  const html = renderToStaticMarkup(createElement(QuestionCard, { approval: pending()[0] }));
  assert.match(html, /question-skip-btn/);
  await assert.rejects(bridge.respondAction(takeover, { decision: 'allow_once' }), /待办类型/);
  await assert.rejects(bridge.respondAction(takeover, { answers: {} }), /待办类型/);
  useStore.getState().answerQuestion('c', '', 's');
  await setImmediate();
  assert.deepEqual(calls, ['answer']);
  assert.equal(pending().length, 0);
  assert.equal(bridge.getSnapshot().takeoversBySession.s?.length, 1);
});

test('the inbox offers date answers directly and cannot skip a required question', async () => {
  const { InboxQuestions } = await vite.ssrLoadModule('/src/components/InboxQuestions.tsx') as typeof import('../components/InboxQuestions.tsx');
  const html = renderToStaticMarkup(createElement(InboxQuestions, {
    item: { ...question, bot_id: 'b', bot_name: '小鲨' }, drafts: new Map(), update() {}, onAnswer() {}, onJump() {},
  }));
  assert.match(html, /请选择日期/);
  assert.match(html, /date-picker-trigger/);
  assert.match(html, /今天|Today/);
  assert.doesNotMatch(html, /跳过|Skip/);
});

test('an outgoing request shows the exact target and message and offers only a single approval', async () => {
  const { ApprovalReview } = await vite.ssrLoadModule('/src/components/ApprovalReview.tsx') as typeof import('../components/ApprovalReview.tsx');
  const html = renderToStaticMarkup(createElement(ApprovalReview, {
    item: { ...approval, bot_id: 'b', bot_name: '小鲸', tool_name: 'feishu.send_message', tainted: true,
      arguments: { channel: '研发群', account: 'kwean', text: '本周已完成' } },
    controller: bridge, draft: {}, update() {}, submit() {}, async onRespondApproval() {},
  }));
  assert.match(html, /研发群/);
  assert.match(html, /kwean/);
  assert.match(html, /<textarea[^>]*>本周已完成<\/textarea>/);
  assert.match(html, /确认发送|Confirm send/);
  assert.match(html, /外部内容|external content/);
  assert.doesNotMatch(html, /记住本机规则|Remember device rule|Always allow tool|始终允许此工具/);
});

test('schedule_create approval renders friendly schedule fields and editable prompt', async () => {
  const { ApprovalReview } = await vite.ssrLoadModule('/src/components/ApprovalReview.tsx') as typeof import('../components/ApprovalReview.tsx');
  const html = renderToStaticMarkup(createElement(ApprovalReview, {
    item: {
      ...approval,
      bot_id: 'b',
      bot_name: '首席助理',
      tool_name: 'schedule_create',
      preview: { kind: 'schedule_create' },
      arguments: { name: '问候提醒', after_minutes: 5, prompt: '对用户说你好' },
    },
    controller: bridge, draft: {}, update() {}, submit() {}, async onRespondApproval() {},
  }));
  assert.match(html, /问候提醒/);
  assert.match(html, /5 分钟后|In 5 min/);
  assert.match(html, /<textarea[^>]*>对用户说你好<\/textarea>/);
  assert.match(html, /确认创建|Create task/);
});

test('chat and inbox show the complete component or MCP approval scope in both languages without editable JSON', async () => {
  const { ApprovalReview } = await vite.ssrLoadModule('/src/components/ApprovalReview.tsx') as typeof import('../components/ApprovalReview.tsx');
  const { ChatPendingActionCard } = await vite.ssrLoadModule('/src/components/ChatActionCards.tsx') as typeof import('../components/ChatActionCards.tsx');
  const { default: I18n } = await vite.ssrLoadModule('@vbot/ui/i18n/index') as typeof import('@vbot/ui/i18n/index');
  const original = I18n.getCurrentLanguage();
  const definition = { name: 'backlog', description: 'Group open issues', sample: { rows: [{ topic: 'raw-only' }] } };
  const source = { repo: 'org/repo', max_pages: 3, connection_id: 'c', operation: 'github.open_issues' };
  const version = '012345abcdef'.repeat(5) + 'cafe';
  const managed = { name: 'weather', version };
  const openapi_url = 'https://weather.example.org/openapi.json';
  const endpoint = `https://weather.example.org/data?region=${'East'.repeat(72)}&units=metric`;
  const mcp_url = 'https://catalog.example.org/mcp';
  const cases: {
    tool: string; args: Record<string, unknown>; reason: string; title?: string; description?: string;
    zh: RegExp; en: RegExp; impact: RegExp;
  }[] = [
    { tool: 'component_create', args: { definition, source }, reason: 'GitHub Enterprise · v123',
      zh: /仅允许本次读取/, en: /Allow one read/, impact: /最多 3 页|up to 3 pages/ },
    { tool: 'component_create', args: { definition, keep: true }, reason: '保存 · v123',
      zh: /确认保存/, en: /Save component/, impact: /定义和测试样本|definition and test sample/ },
    { tool: 'component_delete', args: { name: definition.name }, reason: '删除 · v123',
      zh: /确认删除/, en: /Delete component/, impact: /已有会话记录会保留|chat history will remain/ },
    { tool: 'mcp_search', args: { query: 'weather service' }, reason: 'External search', title: 'MCP Registry',
      description: 'https://registry.example.org/?q=weather%20service', zh: /仅允许本次检索/, en: /Allow one search/, impact: /weather service/ },
    { tool: 'mcp_search', args: { openapi_url }, reason: 'External document', title: 'OpenAPI',
      description: openapi_url, zh: /仅允许本次读取/, en: /Allow one fetch/, impact: /不会部署|No service will be deployed/ },
    { tool: 'mcp_search', args: { mcp_url }, reason: 'Anonymous discovery', title: 'Remote MCP',
      description: 'Inspect the service', zh: /仅查看工具列表/, en: /List tools once/, impact: /tools\/list/ },
    { tool: 'mcp_deploy', args: managed, reason: 'Version switch', title: managed.name,
      description: 'Use the previous tested version', zh: /确认临时部署/, en: /Deploy temporarily/, impact: /回滚|rolls back/ },
    { tool: 'mcp_deploy', args: { ...managed, keep: true }, reason: 'Keep this version', title: managed.name,
      description: 'Enable for later use', zh: /确认长期部署/, en: /Deploy and keep/, impact: /长期保留|available for future requests/ },
    { tool: 'mcp_disable', args: managed, reason: 'Disable access', title: managed.name,
      description: 'Stop new requests', zh: /确认停用/, en: /Disable version/, impact: /无法再通过此版本|no longer be able/ },
    { tool: 'managed__weather__012345abcdef', args: { path: 'raw-only', command: 'raw-only' },
      title: '公开 HTTPS GET · Weather station', description: endpoint, reason: 'Outbound request', zh: /仅允许本次请求/, en: /Allow one request/, impact: /HTTP GET/ },
    { tool: 'managed__catalog__012345abcdef', args: { input: { sku: 'a-123' } }, reason: 'External change',
      title: `调用远程 MCP · ${'catalog'.repeat(30)}\nupdate`, description: `${mcp_url}\nupdate · ${version}\nsku=a-123`,
      zh: /仅允许本次调用/, en: /Allow one call/, impact: /tools\/call/ },
  ];
  try {
    for (const language of ['zh-CN', 'en-US'] as const) {
      I18n.init(language);
      for (const scenario of cases) {
        const item = {
          ...approval, bot_id: 'b', bot_name: '小鲸', tool_name: scenario.tool, arguments: scenario.args,
          preview: { title: scenario.title || definition.name, description: scenario.description || definition.description },
          reason: scenario.reason,
        };
        const props = { item, controller: bridge, async onRespondApproval() {} };
        const chat = renderToStaticMarkup(createElement(ChatPendingActionCard, props));
        const inbox = renderToStaticMarkup(createElement(ApprovalReview, {
          ...props, draft: { text: 'stale edit', confirm: 'remember' }, update() {}, submit() {},
        }));
        for (const html of [chat, inbox.replace(/<details[\s\S]*?<\/details>/, '')]) {
          assert.ok(html.includes(item.preview.title));
          assert.ok(html.includes(item.preview.description.replaceAll('&', '&amp;')));
          const wrapped = [...html.matchAll(/<dd class="[^"]*whitespace-pre-wrap wrap-anywhere[^"]*">([^<]*)<\/dd>/g)].map(match => match[1]);
          assert.ok(wrapped.includes(item.preview.title));
          assert.ok(wrapped.includes(item.preview.description.replaceAll('&', '&amp;')));
          if ('version' in scenario.args) assert.ok(html.includes(version));
          if ('mcp_url' in scenario.args) {
            assert.ok(html.includes(mcp_url));
            assert.match(html, /不会调用工具|No tools will run/);
            assert.doesNotMatch(html, /tools\/call/);
          }
          if (scenario.tool === 'mcp_deploy') {
            if (scenario.args.keep) assert.doesNotMatch(html, /1 小时|1 hour/);
            else {
              assert.match(html, /1 小时|1 hour/);
              assert.match(html, /下一条用户消息|your next message/);
            }
          }
          if (item.preview.title.startsWith('调用远程 MCP')) {
            assert.match(html, /可能修改数据|may change data/);
            assert.doesNotMatch(html, /只读|read.only|HTTP GET/i);
          }
          assert.ok(html.includes(scenario.reason));
          assert.match(html, scenario.impact);
          assert.match(html, language === 'zh-CN' ? scenario.zh : scenario.en);
          assert.doesNotMatch(html, /raw-only|<textarea|编辑|修改参数|>Edit|始终允许|Always allow|批准并记住|Approve and remember/);
        }
        assert.match(chat, /附言|Note/);
        assert.match(chat, /<header[^>]*>[\s\S]*?whitespace-pre-wrap wrap-anywhere">[^<]+<\/span><\/header>/);
        assert.match(chat, /参数|Raw/);
        assert.match(inbox, /原始请求|Original request/);
        if ('definition' in scenario.args || 'path' in scenario.args) assert.match(inbox, /raw-only/);
        const decline = renderToStaticMarkup(createElement(ApprovalReview, {
          ...props, draft: { confirm: 'deny' }, update() {}, submit() {},
        }));
        assert.match(decline, /拒绝原因|Reason for declining/);
      }
    }
  } finally {
    I18n.init(original);
  }
});

test('ChatPendingActionCard separates schedule, skill, and real tool permission cards inline', async () => {
  const { ChatPendingActionCard } = await vite.ssrLoadModule('/src/components/ChatActionCards.tsx') as typeof import('../components/ChatActionCards.tsx');

  const schedDeleteHtml = renderToStaticMarkup(createElement(ChatPendingActionCard, {
    item: {
      ...approval,
      tool_name: 'schedule_delete',
      preview: { kind: 'schedule_delete', title: '巡检 cpp_sort', description: '每 10 分钟' },
      arguments: { schedule_id: 'sched_abc' },
    },
    controller: bridge,
    async onRespondApproval() {},
  }));
  assert.match(schedDeleteHtml, /data-slot="schedule-action-card"/);
  assert.match(schedDeleteHtml, /删除定时任务|Delete scheduled task/);
  assert.match(schedDeleteHtml, /巡检 cpp_sort/);
  assert.match(schedDeleteHtml, /确认删除|Delete task/);
  assert.doesNotMatch(schedDeleteHtml, /data-slot="inline-permission-card"/);
  assert.doesNotMatch(schedDeleteHtml, /原始请求/);

  const skillSaveHtml = renderToStaticMarkup(createElement(ChatPendingActionCard, {
    item: {
      ...approval,
      tool_name: 'skill_save',
      preview: { kind: 'skill_save', title: 'release-check', description: '发布前检查清单' },
      arguments: { name: 'release-check', description: '发布前检查清单', body: '# Steps' },
    },
    controller: bridge,
    async onRespondApproval() {},
  }));
  assert.match(skillSaveHtml, /data-slot="skill-action-card"/);
  assert.match(skillSaveHtml, /保存云端技能|Save cloud skill/);
  assert.match(skillSaveHtml, /release-check/);

  const bashHtml = renderToStaticMarkup(createElement(ChatPendingActionCard, {
    item: {
      ...approval,
      tool_name: 'local__bash',
      preview: { kind: 'device_call', tool_name: 'local__bash', device_name: 'MacBook', can_remember: true },
      arguments: { command: 'ls -la ~/cpp_sort', description: '检查本地目录' },
    },
    controller: bridge,
    async onRespondApproval() {},
  }));
  assert.match(bashHtml, /data-slot="inline-permission-card"/);
  assert.match(bashHtml, /在本机执行命令|Run command on your device/);
  assert.match(bashHtml, /ls -la ~\/cpp_sort/);
  assert.match(bashHtml, /记住本机规则|Remember device/);
  assert.match(bashHtml, /允许|Allow/);
});
