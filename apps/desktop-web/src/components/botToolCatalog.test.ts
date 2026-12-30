import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_TOOLS, catalogSourceLabel, enabledToolNames, pluginToolSummary, toAllowlist, toolDisplayName, unknownToolNames } from './botToolCatalog.ts';

test('empty allowlist means every tool is on, and saves back as empty', () => {
  const on = enabledToolNames([]);
  assert.equal(on.size, ALL_TOOLS.length);
  assert.deepEqual(toAllowlist(on, []), []);
});

test('allowlist names match case-insensitively; unknown names are kept', () => {
  const list = ['read', 'GREP', 'my_custom_tool'];
  assert.deepEqual([...enabledToolNames(list)], ['Read', 'Grep']);
  assert.deepEqual(unknownToolNames(list), ['my_custom_tool']);
  assert.deepEqual(toAllowlist(enabledToolNames(list), unknownToolNames(list)), ['Read', 'Grep', 'my_custom_tool']);
});

test('turning one tool off writes an explicit list', () => {
  const on = enabledToolNames([]);
  on.delete('Bash');
  const list = toAllowlist(on, []);
  assert.equal(list.length, ALL_TOOLS.length - 1);
  assert.ok(!list.includes('Bash'));
});

test('catalog names are unique', () => {
  const names = ALL_TOOLS.map((t) => t.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test('plugin catalog entries show a source label, tool counts and the always-confirm tools', () => {
  const github = {
    kind: 'plugin', provider: 'vbot',
    tools: [
      { name: 'repo_list' }, { name: 'pr_list' }, { name: 'pr_fetch' },
      { name: 'pr_comment', write: true, always_confirm: true },
      { name: 'pr_resolve_thread', write: true, always_confirm: true },
    ],
  };
  assert.equal(catalogSourceLabel(github, true), '平台插件');
  assert.equal(catalogSourceLabel({ kind: 'plugin', provider: 'official' }, false), 'Official plugin');
  assert.equal(catalogSourceLabel({ kind: 'mcp_http' }, true), '官方 MCP');
  assert.equal(catalogSourceLabel({}, false), 'Official MCP');

  const summary = pluginToolSummary(github);
  assert.deepEqual(summary, { read: 3, write: 2, alwaysConfirm: ['pr_comment', 'pr_resolve_thread'] });
  assert.deepEqual(pluginToolSummary({ kind: 'plugin' }), { read: 0, write: 0, alwaysConfirm: [] });

  // 声明工具名映射到白名单目录的中文名；未知名字原样返回。
  assert.equal(toolDisplayName('pr_comment', true), '评论合并请求');
  assert.equal(toolDisplayName('pr_comment', false), 'Comment on pull request');
  assert.equal(toolDisplayName('issue_close', true), 'issue_close');
});
