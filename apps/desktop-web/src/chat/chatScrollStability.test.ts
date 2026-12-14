import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

test('adopting an empty assistant draft keeps a stable renderKey and history loads bump historyLoadSeq', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());

  const { useStore } = await vite.ssrLoadModule('@vbot/ui/store/useStore') as typeof import('@vbot/ui/store/useStore');
  const state = useStore.getState;

  // 1. History snapshot increments historyLoadSeq so MessageScroller resets cleanly.
  const seq0 = state().historyLoadSeq;
  state().loadHistorySession(
    's1',
    [
      { id: 'u0', role: 'user', content: 'old question' },
      { id: 'a0', role: 'assistant', content: 'old answer', standalone: true },
    ],
    undefined,
    undefined,
    undefined,
    true,
  );
  const seq1 = state().historyLoadSeq;
  assert.equal(seq1, seq0 + 1);

  // 2. Composer sends a message + empty assistant draft, then server deltas adopt the draft.
  state().setCurrentSession('s1');
  state().addMessage({ id: 'u1', role: 'user', content: 'new question', isComplete: true }, 's1');
  state().addMessage({ id: 'local-draft-1', role: 'assistant', content: '', isComplete: false }, 's1');

  state().handleRuntimeEvent({
    type: 'chat_message_delta',
    sessionId: 's1',
    timestamp: Date.now(),
    messageId: 'srv-msg-1',
    text: 'Hello',
  });

  let last = state().messages.at(-1);
  assert.equal(last?.id, 'srv-msg-1');
  assert.equal(last?.renderKey, 'local-draft-1');
  assert.equal(last?.content, 'Hello');

  // Finalizing the same message preserves the stable renderKey.
  state().handleRuntimeEvent({
    type: 'chat_message',
    sessionId: 's1',
    timestamp: Date.now(),
    message: { id: 'srv-msg-1', role: 'assistant', content: 'Hello world' },
  });

  last = state().messages.at(-1);
  assert.equal(last?.id, 'srv-msg-1');
  assert.equal(last?.renderKey, 'local-draft-1');
  assert.equal(last?.content, 'Hello world');
  assert.equal(last?.isComplete, true);

  // 3. Direct chat_message adoption without prior deltas also preserves renderKey.
  state().addMessage({ id: 'u2', role: 'user', content: 'second question', isComplete: true }, 's1');
  state().addMessage({ id: 'local-draft-2', role: 'assistant', content: '', isComplete: false }, 's1');
  state().handleRuntimeEvent({
    type: 'chat_message',
    sessionId: 's1',
    timestamp: Date.now(),
    message: { id: 'srv-msg-2', role: 'assistant', content: 'Instant reply' },
  });

  last = state().messages.at(-1);
  assert.equal(last?.id, 'srv-msg-2');
  assert.equal(last?.renderKey, 'local-draft-2');

  // 4. context_compacted replacing an empty draft preserves its renderKey (same child count).
  state().addMessage({ id: 'local-draft-3', role: 'assistant', content: '', isComplete: false }, 's1');
  state().handleRuntimeEvent({
    type: 'context_compacted',
    sessionId: 's1',
    timestamp: Date.now(),
    messagesRemoved: 2,
    reason: 'manual',
  });

  last = state().messages.at(-1);
  assert.equal(last?.role, 'system');
  assert.equal(last?.renderKey, 'local-draft-3');
  assert.equal(state().historyLoadSeq, seq1);
});
