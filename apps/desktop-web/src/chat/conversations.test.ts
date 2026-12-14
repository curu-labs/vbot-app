import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BotSummary } from '../botClient.ts';
import type { SessionView } from '../transport/c2.ts';
import { conversations, resumeTeammate } from './conversations.ts';

function bot(id: string, extra: Partial<BotSummary> = {}): BotSummary {
  return {
    bot_id: id, org_id: 'org', user_id: 'user', session_id: `session-${id}`,
    name: id, role: 'general', avatar: '', runner_id: 'cloud', instructions: '',
    tools_allowlist: [], require_rules: [], allow_rules: [], is_primary: false,
    last_finished_seq: 0, last_quiet_seq: 0, created_at_ms: 1, updated_at_ms: 1,
    ...extra,
  };
}

test('recent conversations skip unused resident sessions but include work in progress', () => {
  const items = conversations([
    bot('unused', { preview: '   ' }), bot('running', { turn_status: 'running' }),
    bot('approval', { has_pending: true }), bot('done', { last_finished_seq: 42 }),
    bot('no-session', { session_id: '', preview: 'gone' }),
  ], []);
  assert.deepEqual(items.map(({ id }) => id), ['running', 'approval', 'done']);
  assert.equal(items[0].title, 'running');
});

test('join history by session, sort by newest event, and navigate by teammate ID', () => {
  const bots = [bot('a', { preview: ' A ' }), bot('b', { preview: 'B', updated_at_ms: 20 })];
  const session: SessionView = {
    ...bots[0], turn_status: 'idle', notes_version: 1, updated_at_ms: 30,
  };
  const result = conversations(bots, [session, { ...session, session_id: 'session-b', updated_at_ms: 10 }]);
  assert.deepEqual(result.map(({ id, title, updatedAt }) => [id, title, Date.parse(updatedAt)]),
    [['a', 'A', 30], ['b', 'B', 20]]);
  assert.equal(result[0].tooltip, 'a · A');
  assert.equal(conversations(bots, [])[0].id, 'b');
  assert.equal(bots[0].bot_id, 'a');
});

test('first visit opens the chief, returning users resume their teammate, reconnects keep the live session', () => {
  const team = [bot('ops'), bot('chief', { is_primary: true }), bot('sales')];
  assert.equal(resumeTeammate(team, null, null)?.bot_id, 'chief');
  assert.equal(resumeTeammate(team, null, 'ops')?.bot_id, 'ops');
  assert.equal(resumeTeammate(team, null, 'gone')?.bot_id, 'chief');
  assert.equal(resumeTeammate(team, 'session-sales', 'ops')?.bot_id, 'sales');
  assert.equal(resumeTeammate([], null, null), undefined);
});
