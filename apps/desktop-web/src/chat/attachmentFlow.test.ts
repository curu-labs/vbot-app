import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import type { RuntimeEvent } from '@vbot/shared';

test('attachment sends keep their destination and recover a failed upload in the original draft', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { CloudBotBridgeController } = await vite.ssrLoadModule('/src/cloudBotBridge.ts') as typeof import('../cloudBotBridge.ts');
  const bridge = new CloudBotBridgeController({
    autoConnect: false, persistConfig: false,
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
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  let fail = false;
  bridge.callCloudRpc = async <T>(method: string, params: Record<string, unknown> = {}) => {
    calls.push({ method, params });
    if (method === 'workspace.upload_file') {
      state().setCurrentSession('b');
      if (fail) throw new Error('offline');
      return { path: 'uploads/a.txt', size: 3 } as T;
    }
    if (method === 'turn.submit') return { inbox_id: 'inbox', message_id: 'server-msg', queued: true } as T;
    throw new Error(method);
  };
  const attachments = [{ type: 'file' as const, name: 'a.txt', content: 'data:text/plain;base64,YWJj' }];
  const send = { type: 'send' as const, content: '看一下', attachments, messageId: 'local', resumeSessionId: 'a' };
  state().setCurrentSession('a');
  host.postMessage(send);
  await setImmediate();
  assert.deepEqual(calls.map((c) => c.method), ['workspace.upload_file', 'turn.submit']);
  assert.equal(calls[0].params.bot_id, 'bot-a');
  assert.equal(calls[0].params.content_base64, 'YWJj');
  assert.deepEqual(calls[1].params, {
    session_id: 'a', prompt: '看一下', client_message_id: 'local',
    attachments: [{ kind: 'file', name: 'a.txt', path: 'uploads/a.txt', mime_type: 'text/plain', size_bytes: 3 }],
  });
  calls.length = 0;
  host.postMessage({ ...send, messageId: 'file-only', content: '' });
  await setImmediate();
  assert.equal(calls[1].params.prompt, '[a.txt]');

  fail = true;
  calls.length = 0;
  state().setCurrentSession('a');
  state().addMessage({ id: 'failed', role: 'user', content: send.content, attachments, isComplete: true });
  state().addMessage({ id: 'reply', role: 'assistant', content: '', isComplete: false });
  host.postMessage({ ...send, messageId: 'failed' });
  await setImmediate();
  assert.deepEqual(calls.map((c) => c.method), ['workspace.upload_file']);
  const session = () => state().sessionStates.get('a');
  assert.equal(state().currentSessionId, 'b');
  assert.deepEqual(session()?.composerDraft, { text: send.content, attachments });
  assert.match(session()?.messages.at(-1)?.error?.message ?? '', /a\.txt.*offline/);
  state().updateComposerDraft('a', { text: 'another draft', attachments: [] });
  host.postMessage({ ...send, messageId: 'failed' });
  await setImmediate();
  assert.deepEqual(session()?.composerDraft, { text: 'another draft', attachments: [] });
});
