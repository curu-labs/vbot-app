import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import type { RuntimeEvent } from '@vbot/shared';
import { createFakeApi, fakeResponse } from '../api/testing.ts';

/** 等待异步发送链路（上传 → 提交）走完。 */
async function until(cond: () => boolean, timeoutMs = 1000) {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('等待条件超时');
    await setImmediate();
  }
}

test('attachment sends keep their destination and recover a failed upload in the original draft', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { CloudBotBridgeController } = await vite.ssrLoadModule('/src/cloudBotBridge.ts') as typeof import('../cloudBotBridge.ts');
  let fail = false;
  const server = createFakeApi({
    'POST /api/v1/bots/{botID}/upload': () => {
      // 上传期间用户切换到其他会话：发送仍应落到原会话。
      state().setCurrentSession('b');
      return fail ? fakeResponse(400, { code: 'invalid_argument', message: 'offline' }) : { path: 'uploads/a.txt', size: 3 };
    },
    'POST /api/v1/sessions/{id}/turns': () => ({ inbox_id: 'inbox', message_id: 'server-msg', queued: true }),
  });
  const calls = server.calls;
  const bridge = new CloudBotBridgeController({
    autoConnect: false, persistConfig: false,
    initialConfig: { serverUrl: server.baseUrl },
    fetchImpl: server.fetchImpl,
    emitToUi(message) {
      const wire = message as { type: string; data: { event: RuntimeEvent } };
      if (wire.type === 'runtimeEvent') useStore.getState().handleRuntimeEvent(wire.data.event);
    },
  });
  const host = bridge.createHostBridgeApi();
  const { registerHostBridge } = await vite.ssrLoadModule('@vbot/ui/bridge') as typeof import('@vbot/ui/bridge');
  registerHostBridge(host);
  const { useStore } = await vite.ssrLoadModule('@vbot/ui/store/useStore') as typeof import('@vbot/ui/store/useStore');
  const state = useStore.getState;
  bridge.setBotDirectory([{ bot_id: 'bot-a', session_id: 'a', name: 'Alice' }]);
  const UPLOAD = '/api/v1/bots/{botID}/upload';
  const TURN = '/api/v1/sessions/{id}/turns';
  const bodyOf = (i: number) => calls[i]!.body as Record<string, unknown>;
  const attachments = [{ type: 'file' as const, name: 'a.txt', content: 'data:text/plain;base64,YWJj' }];
  const send = { type: 'send' as const, content: '看一下', attachments, messageId: 'local', resumeSessionId: 'a' };
  state().setCurrentSession('a');
  host.postMessage(send);
  await until(() => calls.length === 2);
  assert.deepEqual(calls.map((c) => c.path), [UPLOAD, TURN]);
  assert.equal(calls[0]!.pathParams.botID, 'bot-a');
  assert.equal(bodyOf(0).content_base64, 'YWJj');
  assert.equal(calls[1]!.pathParams.id, 'a');
  assert.deepEqual(bodyOf(1), {
    prompt: '看一下', client_message_id: 'local',
    attachments: [{ kind: 'file', name: 'a.txt', path: 'uploads/a.txt', mime_type: 'text/plain', size_bytes: 3 }],
  });
  calls.length = 0;
  host.postMessage({ ...send, messageId: 'file-only', content: '' });
  await until(() => calls.length === 2);
  assert.equal(bodyOf(1).prompt, '[a.txt]');

  fail = true;
  calls.length = 0;
  state().setCurrentSession('a');
  state().addMessage({ id: 'failed', role: 'user', content: send.content, attachments, isComplete: true });
  state().addMessage({ id: 'reply', role: 'assistant', content: '', isComplete: false });
  host.postMessage({ ...send, messageId: 'failed' });
  const session = () => state().sessionStates.get('a');
  await until(() => Boolean(session()?.messages.at(-1)?.error));
  assert.deepEqual(calls.map((c) => c.path), [UPLOAD]);
  assert.equal(state().currentSessionId, 'b');
  assert.deepEqual(session()?.composerDraft, { text: send.content, attachments });
  assert.match(session()?.messages.at(-1)?.error?.message ?? '', /a\.txt.*offline/);
  state().updateComposerDraft('a', { text: 'another draft', attachments: [] });
  host.postMessage({ ...send, messageId: 'failed' });
  await until(() => calls.length === 2);
  await setImmediate();
  assert.deepEqual(session()?.composerDraft, { text: 'another draft', attachments: [] });
});
