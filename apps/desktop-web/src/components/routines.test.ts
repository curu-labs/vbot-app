import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BotSchedule } from '../botClient.ts';
import { editRoutine, existingRoutine, newRoutine, routinePayload, togglePayload, weeklyTime } from './routines.ts';

const seed = { botId: 'bot-1', title: '研发周报', task: '跟进研发进展，发到飞书研发群。' };
const item: BotSchedule = {
  bot_id: seed.botId, schedule_id: 'sched-a', name: seed.title, enabled: true,
  prompt: seed.task, next_run_ms: 0, last_run_ms: 0, last_status: '', created_at_ms: 0,
};

test('weekly starts with a chat-only instruction and no assumed schedule ID or outbound permissions', () => {
  const payload = routinePayload(newRoutine(seed), true);
  assert.deepEqual(Object.keys(payload).sort(), ['bot_id', 'cron_expr', 'enabled', 'name', 'prompt']);
  assert.match(payload.prompt, /不要向外部应用发送任何内容/);
  assert.deepEqual(weeklyTime('cron_expr' in payload ? payload.cron_expr : ''), { day: 1, time: '09:00' });
  assert.equal(weeklyTime('10 9 * * 1-5'), null);
  assert.deepEqual(weeklyTime('5 0 * * 7'), { day: 0, time: '00:05' });
});

test('a draft recipient and per-occurrence request round-trip in either language without accumulating instructions', () => {
  for (const zh of [true, false]) {
    const form = newRoutine(seed);
    form.delivery = 'draft';
    assert.throws(() => routinePayload(form, zh));
    form.destination = '飞书研发群';
    const saved = { ...item, ...routinePayload(form, zh) };
    assert.match(saved.prompt, zh ? /每次发送前先向我确认/ : /Ask me before each send/);
    const reopened = editRoutine(saved);
    assert.equal(reopened.destination, '飞书研发群');
    assert.equal(reopened.task, seed.task);
    assert.equal(reopened.delivery, 'draft');
    const update = routinePayload(reopened, zh);
    assert.equal(update.prompt, saved.prompt);
    assert.equal(update.schedule_id, saved.schedule_id);
    assert.equal(existingRoutine(seed, [saved]), saved);
    assert.equal(existingRoutine({ ...seed, botId: 'bot-2' }, [saved]), undefined);
    assert.equal(existingRoutine({ ...seed, task: '其他委托' }, [saved]), undefined);
  }
});

test('existing cron and interval schedules keep advanced instructions and paused state', () => {
  for (const configured of [{ cron_expr: '*/15 8-19 * * 1-5' }, { interval_minutes: 5 }]) {
    const legacy = { ...item, ...configured, enabled: false };
    const draft = editRoutine(legacy);
    assert.equal(draft.delivery, 'custom');
    assert.deepEqual(routinePayload(draft, true), {
      bot_id: seed.botId, schedule_id: 'sched-a', prompt: seed.task, name: seed.title, enabled: false, ...configured,
    });
    assert.equal(togglePayload(legacy).enabled, true);
    assert.equal(togglePayload(legacy).prompt, legacy.prompt);
    assert.equal(existingRoutine(seed, [legacy]), undefined);
  }
});

test('a one-off schedule keeps its original instant across pause/resume and cannot be resaved in the past', () => {
  const once_at_ms = Date.parse('2026-12-14T09:30:44.352+08:00');
  const once = { ...item, once_at_ms };
  assert.equal(togglePayload(once).once_at_ms, once_at_ms);
  const form = editRoutine(once);
  assert.equal(form.mode, 'once');
  const payload = routinePayload(form, true, once_at_ms - 1);
  assert.equal('once_at_ms' in payload && payload.once_at_ms, once_at_ms);
  assert.throws(() => routinePayload(form, true, once_at_ms));
});

test('invalid schedules are rejected before making a request', () => {
  const form = newRoutine(seed);
  assert.throws(() => routinePayload({ ...form, task: ' ' }, true));
  assert.throws(() => routinePayload({ ...form, day: 7 }, true));
  assert.throws(() => routinePayload({ ...form, time: '24:00' }, true));
  assert.throws(() => routinePayload({ ...form, mode: 'interval', interval: '2' }, true));
  assert.throws(() => routinePayload({ ...form, mode: 'interval', interval: '3.5' }, true));
  assert.throws(() => routinePayload({ ...form, mode: 'cron', cron: '* * *' }, true));
});

test('weekly quick action does not overwrite a different cadence with the same prompt', () => {
  const daily = { ...item, ...routinePayload({ ...newRoutine(seed), mode: 'interval', interval: '1440' }, true) };
  assert.equal(existingRoutine(seed, [daily]), undefined);
});
