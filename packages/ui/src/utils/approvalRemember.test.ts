import assert from 'node:assert/strict';
import test from 'node:test';

import { canRemember, DEVICE_REASON_RE } from './approvalRemember.ts';
import type { PendingApproval } from '../types';

const base = { id: 'a1', toolCallId: 'c1', toolName: 'Write', type: 'file_write', summary: '' } as PendingApproval;
const deviceEdit = "file modification on the user's computer requires confirmation";

test('device file edit can be remembered; tainted turn cannot', () => {
  assert.equal(canRemember({ ...base, summary: deviceEdit }), true);
  assert.equal(canRemember({ ...base, summary: deviceEdit, tainted: true }), false);
});

test('sandbox, sensitive-file and hard-confirm file edits cannot be remembered', () => {
  for (const summary of [
    '',
    'Write reaches outside the sandbox and requires confirmation',
    'modifying sensitive configuration file requires confirmation: .env',
    "this action on the user's computer always requires confirmation",
  ]) {
    assert.equal(canRemember({ ...base, summary }), false, summary);
  }
});

test('bash, outbound and other tools are one-time only', () => {
  const cmd = "shell command on the user's computer requires confirmation: git status";
  assert.equal(canRemember({ ...base, type: 'bash', toolName: 'Bash', summary: cmd }), false);
  assert.equal(canRemember({ ...base, type: 'dangerous', toolName: 'WebFetch' }), false);
});

test('MCP can be remembered only with a parsed call; grant and connect never', () => {
  const mcpCall = { serverName: 's', toolName: 't' };
  assert.equal(canRemember({ ...base, type: 'mcp', toolName: 'mcp__s__t', mcpCall } as PendingApproval), true);
  assert.equal(canRemember({ ...base, type: 'mcp', toolName: 'mcp__s__t' }), false);
  assert.equal(canRemember({ ...base, type: 'dangerous', toolName: 'app_grant' }), false);
});

test('device reason pattern matches edit and shell reasons only', () => {
  assert.equal(DEVICE_REASON_RE.test(deviceEdit), true);
  assert.equal(DEVICE_REASON_RE.test("running commands on the user's computer requires confirmation"), true);
  assert.equal(DEVICE_REASON_RE.test('Edit src/a.ts'), false);
});

test('explicit device approval metadata takes precedence over localized summaries', () => {
  assert.equal(canRemember({ ...base, summary: '在我的电脑上修改文件', canRemember: true }), true);
  assert.equal(canRemember({ ...base, summary: deviceEdit, canRemember: false }), false);
  assert.equal(canRemember({ ...base, canRemember: true, tainted: true }), false);
});
