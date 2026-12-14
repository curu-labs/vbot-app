import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listCloudFiles, readCloudFile, visibleWorkspacePath } from './cloudFiles.ts';

test('the cloud computer snapshot includes folders and other employees, but the tree only offers relevant files', async () => {
  const controller = {
    async callCloudRpc<T>(method: string, params?: Record<string, unknown>) {
      assert.equal(method, 'workspace.files');
      assert.deepEqual(params, { runner_id: 'cloud-a', max_files: 500 });
      return { top_files: [
        'bots/', 'bots/joe/', 'bots/joey/report.md', 'bots/joe/report.md', 'shared/summary.md',
        'uploads/notes.txt', 'uploads/notes.txt', 'README.md',
      ] } as T;
    },
  };
  assert.deepEqual(await listCloudFiles(controller, 'cloud-a', 'joe'), [
    'bots/joe/report.md', 'shared/summary.md', 'uploads/notes.txt', 'README.md',
  ]);
  assert.ok(!visibleWorkspacePath('/workspace/bots/joey/report.md', 'joe'));
  assert.ok(!visibleWorkspacePath('bots/joe/../joey/report.md', 'joe'));
  assert.ok(!visibleWorkspacePath('bots/joe/notes.txt'));
  assert.ok(visibleWorkspacePath('/workspace/bots/joe/report.md', 'joe'));
});

test('alternate files responses and text previews use the supplied cloud runner', async () => {
  const controller = {
    async callCloudRpc<T>(method: string, params?: Record<string, unknown>) {
      if (method === 'workspace.files') return { files: ['weekly.md'] } as T;
      assert.equal(method, 'workspace.read_file');
      assert.deepEqual(params, { runner_id: 'cloud-b', path: 'weekly.md' });
      return { path: 'weekly.md', content: '' } as T;
    },
  };
  assert.deepEqual(await listCloudFiles(controller, 'cloud-b'), ['weekly.md']);
  assert.deepEqual(await readCloudFile(controller, 'cloud-b', 'weekly.md'), { path: 'weekly.md', content: '' });
});

test('an empty cloud snapshot stays empty and transport failures are reported to the pane', async () => {
  assert.deepEqual(await listCloudFiles({ callCloudRpc: async <T>() => ({} as T) }, 'cloud-a'), []);
  const offline = { callCloudRpc: async () => { throw new Error('offline'); } };
  await assert.rejects(listCloudFiles(offline, 'cloud-a'), /offline/);
  await assert.rejects(readCloudFile(offline, 'cloud-a', 'weekly.md'), /offline/);
});
