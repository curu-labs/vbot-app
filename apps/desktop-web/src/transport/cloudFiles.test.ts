import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeApi } from '../api/testing.ts';
import { listCloudFiles, readCloudFile, visibleWorkspacePath } from './cloudFiles.ts';

test('云电脑快照包含目录和其他同事的文件，文件树只保留相关文件', async () => {
  const fake = createFakeApi({
    'GET /api/v1/workspaces/files': () => ({
      workspace_root: '/workspace',
      skills: [],
      top_files: [
        'bots/', 'bots/joe/', 'bots/joey/report.md', 'bots/joe/report.md', 'shared/summary.md',
        'uploads/notes.txt', 'uploads/notes.txt', 'README.md',
      ],
    }),
  });
  assert.deepEqual(await listCloudFiles(fake, 'cloud-a', 'joe'), [
    'bots/joe/report.md', 'shared/summary.md', 'uploads/notes.txt', 'README.md',
  ]);
  assert.deepEqual(fake.calls[0]!.query, { runner_id: 'cloud-a', max_files: '500' });
  assert.ok(!visibleWorkspacePath('/workspace/bots/joey/report.md', 'joe'));
  assert.ok(!visibleWorkspacePath('bots/joe/../joey/report.md', 'joe'));
  assert.ok(!visibleWorkspacePath('bots/joe/notes.txt'));
  assert.ok(visibleWorkspacePath('/workspace/bots/joe/report.md', 'joe'));
});

test('读取文件时使用指定的 Runner，并去掉 /workspace/ 前缀', async () => {
  const fake = createFakeApi({
    'GET /api/v1/workspaces/file': () => ({ path: 'weekly.md', content: '' }),
  });
  assert.deepEqual(await readCloudFile(fake, 'cloud-b', '/workspace/weekly.md'), { path: 'weekly.md', content: '' });
  assert.deepEqual(fake.calls[0]!.query, { runner_id: 'cloud-b', path: 'weekly.md' });
});

test('空快照保持为空，传输失败上报给文件面板', async () => {
  const empty = createFakeApi({ 'GET /api/v1/workspaces/files': () => ({ workspace_root: '', skills: [], top_files: [] }) });
  assert.deepEqual(await listCloudFiles(empty, 'cloud-a'), []);
  const offline = createFakeApi({}, { fetchImpl: (async () => { throw new TypeError('offline'); }) as typeof fetch, sleep: async () => undefined });
  await assert.rejects(listCloudFiles(offline, 'cloud-a'), (e: Error & { code?: string }) => e.code === 'network');
  await assert.rejects(readCloudFile(offline, 'cloud-a', 'weekly.md'), (e: Error & { code?: string }) => e.code === 'network');
});
