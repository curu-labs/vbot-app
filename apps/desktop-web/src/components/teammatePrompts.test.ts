import assert from 'node:assert/strict';
import { test } from 'node:test';
import { teammatePrompts } from './teammatePrompts.ts';

test('Feishu starts with pasted content, even for the primary bot', () => {
  const zh = teammatePrompts('feishu', true, true);
  const en = teammatePrompts('feishu', true, false);
  assert.match(zh[0], /贴.*群聊.*回复.*拟答/);
  assert.match(en[0], /paste.*group chat.*draft/);
  assert.doesNotMatch(zh.join(''), /今天|日程|提到我|群发/);
});

test('Plane can start with meeting notes or a draft without a live connection', () => {
  const [risk, draft] = teammatePrompts('plane', false, true);
  assert.match(risk, /计划.*纪要.*延期/);
  assert.match(draft, /草稿.*别提交/);
});

test('all positions have distinct localized starters and unknown roles fall back safely', () => {
  const roles = ['chief', 'swe', 'plane', 'feishu', 'pr_review', 'oncall', 'playtest', 'committer', 'general'];
  for (const zh of [true, false]) {
    const examples = roles.flatMap(role => teammatePrompts(role, false, zh));
    assert.equal(new Set(examples).size, roles.length * 2);
    for (const text of examples) assert.equal(/\p{Script=Han}/u.test(text), zh);
    assert.deepEqual(teammatePrompts('custom', false, zh), teammatePrompts('general', false, zh));
    assert.deepEqual(teammatePrompts('constructor', true, zh), teammatePrompts('chief', true, zh));
  }
});
