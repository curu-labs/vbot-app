import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import { createServer } from 'vite';

test('changing the device folder keeps previews on the employee cloud runner and ignores late files', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { RustDesktopHostController } = await vite.ssrLoadModule('/src/rustDesktopBridge.ts') as typeof import('../rustDesktopBridge.ts');
  const status = { runner_id: 'local-pc', workspace_root: '/local/files' };
  const previews: string[] = [];
  const desktop = new RustDesktopHostController('http://localhost', {
    autoConnect: false,
    fetchImpl: async (url) => {
      if (String(url).endsWith('/select-workspace')) return Response.json({ selected: true, status });
      assert.equal(String(url), 'http://localhost/api/desktop/status');
      return Response.json(status);
    },
    emitToUi(message) {
      const wire = message as { type: string; data: { path: string } };
      if (wire.type === 'fileViewerContent') previews.push(wire.data.path);
    },
  });
  t.after(() => desktop.dispose());
  const bridge = desktop.cloud;
  bridge.setBotDirectory([
    { bot_id: 'a', session_id: 'sa', name: 'A', runner_id: 'cloud' },
    { bot_id: 'b', session_id: 'sb', name: 'B', runner_id: 'cloud' },
  ]);
  const reads: Record<string, unknown>[] = [];
  bridge.callCloudRpc = async <T>(method: string, params: Record<string, unknown> = {}) => {
    if (method === 'session.history' || method === 'session.subscribe') return { messages: [], last_seq: 1 } as T;
    if (method === 'workspace.read_file') {
      reads.push(params);
      return { path: params.path, content: 'weekly report' } as T;
    }
    throw new Error(method);
  };
  await bridge.openSession('sa');
  await desktop.chooseDeviceFolder();
  assert.equal(bridge.getSnapshot().activeSessionId, 'sa');
  const host = bridge.createHostBridgeApi();
  host.postMessage({ type: 'openFile', path: 'bots/b/private.md' });
  host.postMessage({ type: 'openFile', path: '/workspace/shared/report.md' });
  await setImmediate();
  assert.deepEqual(reads, [{ runner_id: 'cloud', path: 'shared/report.md' }]);
  host.postMessage({ type: 'openFile', path: 'bots/a/old.md' });
  await bridge.openSession('sb');
  await setImmediate();
  assert.deepEqual(previews, ['shared/report.md']);
});
