import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_TOOLS, enabledToolNames, toAllowlist, unknownToolNames } from './botToolCatalog.ts';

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

test('generic channel and remote-task tools are cataloged and retired legacy tools are absent', () => {
  const names = new Set(ALL_TOOLS.map((t) => t.name));
  for (const tool of [
    'notify_channel',
    'channel_connect',
    'channel_pair',
    'remote_workspaces_list',
    'remote_workspace_wake',
    'remote_task_dispatch',
    'remote_task_status',
    'remote_task_steer',
    'remote_task_cancel',
  ]) {
    assert.ok(names.has(tool), `expected ${tool} in ALL_TOOLS`);
  }
  for (const retired of [
    'notify_feishu',
    'request_feishu_connect',
    'request_feishu_pair_code',
    'coder_workspaces_list',
    'coder_workspace_wake',
    'vcoder_task_dispatch',
    'vcoder_task_status',
    'vcoder_task_steer',
    'vcoder_task_cancel',
  ]) {
    assert.ok(!names.has(retired), `expected retired tool ${retired} to be absent`);
  }
});
