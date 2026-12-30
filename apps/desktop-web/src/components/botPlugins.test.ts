import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmedToolPerms, parseSpecPlugins, selectAllPlugins, selectedPlugins, togglePluginTool } from './botPlugins.ts';

test('imported specs only yield well-formed plugin refs; malformed entries are dropped, not fatal', () => {
  assert.deepEqual(parseSpecPlugins(null), []);
  assert.deepEqual(parseSpecPlugins({ plugins: 'x' }), []);
  assert.deepEqual(parseSpecPlugins({
    plugins: [
      { app: 'github', tools: ['repo_list', 'pr_comment'] },
      { app: '', tools: ['x'] },
      { app: 'gitea', tools: ['repo_list'] },
      { app: 'gitlab', tools: 'repo_list' },
      { app: 'bitbucket' },
      'junk',
      { app: 'plane', tools: [1, ' '] },
    ],
  }), [
    { app: 'github', tools: ['repo_list', 'pr_comment'] },
    { app: 'gitea', tools: ['repo_list'] },
  ]);
});

test('template plugin tools start fully selected and can be unchecked per tool', () => {
  const plugins = [{ app: 'github', tools: ['repo_list', 'pr_comment'] }];
  const sel = selectAllPlugins(plugins);
  assert.deepEqual(selectedPlugins(plugins, sel), plugins);
  const off = togglePluginTool(sel, 'github', 'pr_comment');
  assert.deepEqual(selectedPlugins(plugins, off), [{ app: 'github', tools: ['repo_list'] }]);
  assert.deepEqual(selectedPlugins(plugins, togglePluginTool(off, 'github', 'repo_list')), []);
  // 来回切换恢复原状。
  assert.deepEqual(togglePluginTool(off, 'github', 'pr_comment'), sel);
});

test('confirmed grants allow checked tools and deny the rest of the plugin declaration', () => {
  const perms = confirmedToolPerms(['pr_comment'], [
    { name: 'repo_list' }, { name: 'pr_comment', write: true, always_confirm: true },
  ]);
  assert.deepEqual(perms, { pr_comment: 'allow', repo_list: 'deny' });
  // 没有目录声明时只写 allow。
  assert.deepEqual(confirmedToolPerms(['repo_list'], undefined), { repo_list: 'allow' });
});
