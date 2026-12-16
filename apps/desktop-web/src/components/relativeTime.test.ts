import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ago } from './relativeTime.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const before = (ms: number) => Date.now() - ms;

test('under a minute reads as just now', () => {
  assert.equal(ago(before(5_000), true), '刚刚');
  assert.equal(ago(before(59_000), false), 'just now');
  // 时钟略有偏差时，未来的时间也不能出现负数文案
  assert.equal(ago(Date.now() + 30_000, true), '刚刚');
});

test('minutes, hours and days use the locale\'s relative wording', () => {
  assert.match(ago(before(5 * MIN), true), /5\s*分钟前/);
  assert.equal(ago(before(5 * MIN), false), '5 minutes ago');
  assert.match(ago(before(3 * HOUR), true), /3\s*小时前/);
  assert.equal(ago(before(3 * HOUR), false), '3 hours ago');
  assert.equal(ago(before(DAY), false), 'yesterday');
  assert.equal(ago(before(2 * DAY), false), '2 days ago');
});

test('a month or older falls back to a calendar date', () => {
  const ms = before(45 * DAY);
  assert.equal(ago(ms, true), new Date(ms).toLocaleDateString('zh-CN'));
  assert.equal(ago(ms, false), new Date(ms).toLocaleDateString('en'));
});
