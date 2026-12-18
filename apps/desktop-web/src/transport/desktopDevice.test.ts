import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { setImmediate } from 'node:timers/promises';
import { createServer } from 'vite';
import { createFakeApi } from '../api/testing.ts';

/** 等待异步链路走完。 */
async function until(cond: () => boolean, timeoutMs = 1000) {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('等待条件超时');
    await setImmediate();
  }
}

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
  // 云端接口走假服务端；本机桌面服务的请求由下面的分支处理。
  const cloud = createFakeApi({
    'GET /api/v1/sessions/{id}/history': () => ({ messages: [], last_seq: 1 }),
    'GET /api/v1/workspaces/file': ({ query }) => ({ path: query.path, content: 'weekly report' }),
  });
  const reads = () => cloud.calls.filter((c) => c.path === '/api/v1/workspaces/file').map((c) => c.query);
  const desktop = new RustDesktopHostController('http://localhost', {
    autoConnect: false,
    initialConfig: { serverUrl: cloud.baseUrl },
    fetchImpl: async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith(cloud.baseUrl)) return cloud.fetchImpl(input, init);
      if (url.endsWith('/select-workspace')) return Response.json({ selected: true, status });
      assert.equal(url, 'http://localhost/api/desktop/status');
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
  await bridge.openSession('sa');
  await desktop.chooseDeviceFolder();
  assert.equal(bridge.getSnapshot().activeSessionId, 'sa');
  const host = bridge.createHostBridgeApi();
  host.postMessage({ type: 'openFile', path: 'bots/b/private.md' });
  host.postMessage({ type: 'openFile', path: '/workspace/shared/report.md' });
  await until(() => previews.length === 1);
  assert.deepEqual(reads(), [{ runner_id: 'cloud', path: 'shared/report.md' }]);
  host.postMessage({ type: 'openFile', path: 'bots/a/old.md' });
  await bridge.openSession('sb');
  await until(() => reads().length === 2);
  await setImmediate();
  assert.deepEqual(previews, ['shared/report.md']);
});
