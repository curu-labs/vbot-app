import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppConnectionItem, BotGrantViewItem, BotSummary } from '../botClient.ts';
import { connectionAccess, connectionPayload, grantConfirmation, grantPayload } from './appPermissions.ts';

const bots = ['whale', 'turtle', 'shark'].map((bot_id) => ({ bot_id, name: bot_id } as BotSummary));
const connection: AppConnectionItem = {
  connection_id: 'account-a', name: 'Tasks', slug: 'tasks', endpoint_url: 'https://example.com',
  has_secret: true, kind: 'mcp_http', status: 'ok',
};
const active: BotGrantViewItem = { connection, enabled: true, tool_perms: { send: 'ask', remove: 'deny' } };
const inactive = { ...active, enabled: false };
const other = { ...active, connection: { ...connection, connection_id: 'account-b' } };

test('connecting an account sends only catalog parameters and cannot grant a teammate', () => {
  assert.deepEqual(connectionPayload('tasks', '  https://example.com ', ' secret '), {
    slug: 'tasks', endpoint_url: 'https://example.com', token: 'secret',
  });
});

test('granting or revoking affects the selected teammate and preserves tool restrictions', () => {
  assert.deepEqual(grantPayload('turtle', inactive, true), {
    bot_id: 'turtle', connection_id: 'account-a', enabled: true, tool_perms: active.tool_perms,
  });
  assert.deepEqual(grantPayload('whale', active, false), {
    bot_id: 'whale', connection_id: 'account-a', enabled: false, tool_perms: active.tool_perms,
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
