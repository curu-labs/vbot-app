import assert from 'node:assert/strict';
import { test } from 'node:test';
import { botRoleLabel, matchesBot, teammateStatus, seaAnimals, seaAvatar, suggestAvatar } from './botIdentity.ts';

test('the eight existing hub roles and legacy emoji resolve to the same eight distinct animals', () => {
  const templates = [
    ['chief', '👑', '🐳'], ['swe', '🛠️', '🐙'], ['plane', '📋', '🐬'], ['feishu', '📊', '🪼'],
    ['pr_review', '🔍', '🦈'], ['oncall', '📡', '🦀'], ['playtest', '🧭', '🦦'], ['committer', '⚡', '🐢'],
  ];
  assert.deepEqual(templates.map(([, , animal]) => animal), Object.keys(seaAnimals));
  for (const [role, avatar, animal] of templates) {
    assert.equal(seaAvatar({ role }), animal);
    assert.equal(seaAvatar({ avatar }), animal);
    assert.equal(seaAvatar({ avatar: '🤖', role }), animal);
    assert.equal(seaAvatar({ avatar: animal }), animal);
  }
});

test('explicit animal or custom avatar takes precedence over role and primary flag', () => {
  assert.equal(seaAvatar({ avatar: '🐢', role: 'chief', is_primary: true }), '🐢');
  assert.equal(seaAvatar({ avatar: '☀️', role: 'chief' }), undefined);
  assert.equal(seaAvatar({ avatar: 'dev' }), undefined);
  assert.equal(seaAvatar({ avatar: '🛠' }), '🐙');
  assert.equal(seaAvatar({ avatar: '', is_primary: true }), '🐳');
});

test('new bot prefers unused animals, including legacy assignments, and has a stable fallback', () => {
  assert.equal(suggestAvatar([]), '🦦');
  assert.equal(suggestAvatar([{ avatar: '🧭' }, { avatar: '🐢' }]), '🐙');
  assert.equal(suggestAvatar(Object.keys(seaAnimals).map((avatar) => ({ avatar }))), '🦦');
});

test('search matches name, native role, translated role and preview without changing custom labels', () => {
  const bot = { name: '阿码', role: 'swe', preview: '更新 PR 286' };
  for (const query of ['  阿码 ', 'SWE', '软件工程师', 'pr 286', '']) {
    assert.equal(matchesBot(bot, query), true);
  }
  assert.equal(matchesBot(bot, '首席'), false);
  assert.equal(botRoleLabel({ role: '文档编辑' }), '文档编辑');
});

test('teammate badges use the employee inbox, including mixed actions and status-only fallbacks', () => {
  const bot = { session_id: 'a', turn_status: 'awaiting_action', has_pending: true };
  const other = { session_id: 'b', kind: 'approval' };
  const question = { session_id: 'a', kind: 'question' };
  const takeover = { session_id: 'a', kind: 'takeover' };
  assert.equal(teammateStatus(bot, [other, question], true).label, '待回答');
  assert.equal(teammateStatus(bot, [{ ...other, session_id: 'a', tool_name: 'feishu.send_message' }]).label, '待确认');
  assert.equal(teammateStatus(bot, [takeover]).label, '待接管');
  assert.equal(teammateStatus(bot, [takeover, question]).label, '待处理');
  assert.equal(teammateStatus(bot, [other]).label, '待处理');
  assert.equal(teammateStatus({ ...bot, turn_status: 'awaiting_approval' }, []).label, '待审批');
  assert.equal(teammateStatus({ session_id: 'b' }, [], true).tone, 'unread');
});
