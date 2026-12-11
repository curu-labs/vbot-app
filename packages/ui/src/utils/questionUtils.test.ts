import assert from 'node:assert/strict';
import test from 'node:test';

import { formatIsoDate, isIsoDate, normalizeQuestion, normalizeQuestionSource, parseIsoDate } from './questionUtils.ts';

test('parse/format round-trip uses local calendar fields, not UTC', () => {
  // 本地午夜在 UTC+8 会落到前一天的 UTC 日期；若用 toISOString 这里会少一天。
  for (const iso of ['2026-12-10', '2026-01-01', '2028-02-29', '2026-12-31']) {
    const date = parseIsoDate(iso);
    assert.ok(date, iso);
    assert.equal(formatIsoDate(date), iso);
  }
  assert.equal(formatIsoDate(new Date(2026, 0, 5)), '2026-01-05'); // 月、日补零
  assert.equal(parseIsoDate('2026-02-30'), undefined);
});


test('isIsoDate accepts only real YYYY-MM-DD dates', () => {
  assert.equal(isIsoDate('2026-12-10'), true);
  assert.equal(isIsoDate('2028-02-29'), true); // 闰年
  for (const bad of ['', '2026-2-3', '2026/12/10', '2026-02-30', '2027-02-29', '2026-13-01', '12345-01-01', '2026-12-10T00:00']) {
    assert.equal(isIsoDate(bad), false, bad);
  }
});

test('date questions are detected with or without preset options', () => {
  for (const question of ['截止日期是哪天？', '项目开始日期？', 'What is the deadline?', 'Pick a due date']) {
    assert.equal(normalizeQuestion({ question })?.inputType, 'date', question);
  }
  assert.equal(normalizeQuestion({ question: '任务名称？', header: '截止日期' })?.inputType, 'date');
  // Plane 项目经理的真实形态：带「本周五 / 暂不设置」等选项，选项原样保留。
  const withOptions = normalizeQuestion({
    question: '截止日期（target_date）怎么设？',
    options: ['本周五', '下周五', '暂不设置'],
  });
  assert.equal(withOptions?.inputType, 'date');
  assert.equal(withOptions?.options.length, 3);
});

test('unrelated questions are not treated as dates', () => {
  assert.equal(normalizeQuestion({ question: '你想用哪个技术栈？', options: ['React', 'Vue'] })?.inputType, undefined);
  assert.equal(normalizeQuestion({ question: '你想用哪个技术栈？' })?.inputType, undefined);
});

test('legacy single-question payload is detected too', () => {
  assert.equal(normalizeQuestionSource({ question: '截止日期？' })[0].inputType, 'date');
  assert.equal(normalizeQuestionSource({ question: '截止日期？', questionOptions: ['明天'] })[0].inputType, 'date');
});
