import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppConnectionItem, BotGrantViewItem, BotSummary, RemoteMcpToolItem } from '../botClient.ts';
import { connectionAccess, connectionIssue, connectionPayload, effectiveToolMode, grantConfirmation, grantPayload, hasMcpTools, withToolMode } from './appPermissions.ts';

const bots = ['whale', 'turtle', 'shark'].map((bot_id) => ({ bot_id, name: bot_id } as BotSummary));
// 测试只关心与权限判断相关的字段，其余契约必填字段省略。
const connection = {
  connection_id: 'account-a', name: 'Tasks', slug: 'tasks', endpoint_url: 'https://example.com',
  has_secret: true, kind: 'mcp_http', status: 'ok',
} as AppConnectionItem;
const active: BotGrantViewItem = { connection, enabled: true, tool_perms: { send: 'ask', remove: 'deny' } };
const inactive = { ...active, enabled: false };
const other = { ...active, connection: { ...connection, connection_id: 'account-b' } };

test('connecting an account sends only catalog parameters and cannot grant a teammate', () => {
  assert.deepEqual(connectionPayload('tasks', '  https://example.com ', ' secret '), {
    slug: 'tasks', endpoint_url: 'https://example.com', token: 'secret',
  });
});

test('granting or revoking affects the selected teammate and preserves tool restrictions', () => {
  assert.deepEqual(grantPayload(inactive, true), {
    connection_id: 'account-a', enabled: true, tool_perms: active.tool_perms,
  });
  assert.deepEqual(grantPayload(active, false), {
    connection_id: 'account-a', enabled: false, tool_perms: active.tool_perms,
  });
});

test('disconnect impact excludes disabled grants and other accounts with the same slug', () => {
  const byBot = { whale: [active], turtle: [inactive, other], shark: [other, active] };
  const result = connectionAccess('account-a', bots, byBot);
  assert.deepEqual(result.granted, [bots[0], bots[2]]);
  assert.deepEqual(result.unknown, []);
  assert.equal(result.members[1].grant, inactive);
});

test('pending, failed or incomplete reads never appear as a confirmed zero count', () => {
  const result = connectionAccess('account-a', bots, { turtle: null, shark: [other] });
  assert.deepEqual(result.unknown, bots);
  assert.equal(result.members.every(({ grant }) => !grant), true);
});

test('confirmation identifies the recipient and account, warning about explicit exemptions only', () => {
  const copy = grantConfirmation(bots[0], { ...inactive, tool_perms: { publish: 'allow', send: 'ask' } }, true);
  assert.match(copy.description, /whale/);
  assert.match(copy.description, /Tasks/);
  assert.match(copy.description, /publish/);
  assert.doesNotMatch(copy.description, /send/);
  assert.equal(copy.destructive, false);
  assert.equal(grantConfirmation(bots[0], active, false).destructive, true);
});

test('MCP modes prefer the teammate grant, then the platform policy, never a read-only hint', () => {
  const tool: RemoteMcpToolItem = { name: 'send', exposed_name: 'mcp__demo__send', description: '', read_only: true };
  assert.equal(effectiveToolMode(tool), 'ask');
  assert.equal(effectiveToolMode({ ...tool, effective_mode: 'unknown' }), 'ask');
  assert.equal(effectiveToolMode({ ...tool, effective_mode: 'deny' }), 'deny');
  assert.equal(effectiveToolMode({ ...tool, effective_mode: 'allow', read_only: false }), 'allow');
  assert.equal(effectiveToolMode({ ...tool, effective_mode: 'allow' }, active), 'ask');
  assert.equal(effectiveToolMode({ ...tool, name: 'remove', effective_mode: 'allow' }, active), 'deny');
});

test('switching to ask is explicit and unrelated denials survive edits', () => {
  const perms = withToolMode(active, 'remove', 'ask');
  assert.deepEqual(grantPayload(active, true, perms).tool_perms, { send: 'ask', remove: 'ask' });
  assert.deepEqual(withToolMode(active, 'send', 'ask'), { send: 'ask', remove: 'deny' });
  assert.equal(active.tool_perms?.remove, 'deny');
});

test('a failed discovery suggests refresh, expired credentials suggest reconnection', () => {
  assert.match(connectionIssue({ ...connection, status: 'error' }, true), /刷新/);
  assert.doesNotMatch(connectionIssue({ ...connection, status: 'error' }, true), /重新连接/);
  assert.match(connectionIssue({ ...connection, status: 'expired' }, false), /Reconnect/);
  assert.equal(connectionIssue(connection, true), '');
});

test('GitHub/Gitea connections on an MCP address expose MCP tools, legacy REST addresses do not', () => {
  const has = (kind: AppConnectionItem['kind'], endpoint_url: string) => hasMcpTools({ kind, endpoint_url });
  assert.equal(has('mcp_http', 'https://tracker.example.com/rpc'), true);
  assert.equal(has('github', 'https://api.githubcopilot.com/mcp/'), true);
  assert.equal(has('github', 'https://api.githubcopilot.com/mcp/readonly'), true);
  assert.equal(has('gitea', 'https://gitea.example.com/mcp'), true);
  assert.equal(has('github', 'https://api.github.com'), false);
  assert.equal(has('gitea', 'https://gitea.example.com/mcpx'), false);
  assert.equal(has('coder', 'https://coder.example.com/mcp'), false);
  assert.equal(has('gitea', ''), false);
});
