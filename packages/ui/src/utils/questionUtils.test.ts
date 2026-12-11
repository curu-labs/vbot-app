import assert from 'node:assert/strict';
import test from 'node:test';

import {
  displayQuestionAnswer,
  encodeQuestionAnswer,
  formatIsoDate,
  isComposerAnsweredQuestionSet,
  isIsoDate,
  isIsoDateTime,
  joinIsoDateTime,
  normalizeQuestion,
  normalizeQuestionSource,
  parseIsoDate,
  splitIsoDateTime,
  type NormalizedQuestion,
} from './questionUtils.ts';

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

test('the widget comes from the explicit input type, never from the question text', () => {
  for (const inputType of ['single_select', 'multi_select', 'text', 'date', 'datetime'] as const) {
    assert.equal(normalizeQuestion({ question: '随便问点什么？', inputType, options: ['A'] })?.inputType, inputType);
  }
  // 题干里有“日期”也不再猜成日期题。
  assert.equal(normalizeQuestion({ question: '截止日期是哪天？' })?.inputType, 'text');
  assert.equal(normalizeQuestion({ question: '截止日期？', options: ['本周五'] })?.inputType, 'single_select');
  assert.equal(normalizeQuestionSource({ question: '截止日期？' })[0].inputType, 'text');
});

test('questions without an input type are inferred from their options', () => {
  assert.equal(normalizeQuestion({ question: '技术栈？', options: ['React', 'Vue'] })?.inputType, 'single_select');
  assert.equal(normalizeQuestion({ question: '技术栈？', options: ['React'], multiSelect: true })?.inputType, 'multi_select');
  assert.equal(normalizeQuestion({ question: '技术栈？' })?.inputType, 'text');
  // 只有未声明题型的旧题保留“其他”自由输入。
  assert.equal(normalizeQuestion({ question: '技术栈？', options: ['React'] })?.allowOther, true);
  assert.equal(normalizeQuestion({ question: '技术栈？', options: ['React'], inputType: 'single_select' })?.allowOther, false);
});

test('answers are keyed by the question id and carry the option metadata', () => {
  const q = normalizeQuestion({
    id: 'stack',
    question: '技术栈？',
    inputType: 'single_select',
    required: true,
    options: [{ label: 'React 19', value: 'react', description: '推荐', recommended: true }, { label: 'Vue' }],
  })!;
  assert.equal(q.key, 'stack');
  assert.equal(q.required, true);
  assert.deepEqual(q.options[0], { label: 'React 19', value: 'react', description: '推荐', recommended: true });
  assert.equal(q.options[1].value, 'Vue'); // 无 value 时用 label
  assert.equal(normalizeQuestion({ question: '无 id 的题' })?.key, '无 id 的题');
});

test('answers are encoded the way question.respond expects', () => {
  const q = (inputType: NormalizedQuestion['inputType']) =>
    normalizeQuestion({ id: 'x', question: 'Q', inputType, options: inputType === 'text' ? [] : ['a', 'b'] })!;
  assert.equal(encodeQuestionAnswer(q('single_select'), ['b'], ''), 'b');
  assert.equal(encodeQuestionAnswer(q('single_select'), [], ''), '');
  assert.equal(encodeQuestionAnswer(q('multi_select'), ['a', 'b'], ''), '["a","b"]');
  assert.equal(encodeQuestionAnswer(q('multi_select'), [], ''), '');
  assert.equal(encodeQuestionAnswer(q('text'), [], '  hello '), 'hello');
  assert.equal(encodeQuestionAnswer(q('date'), [], '2026-12-14'), '2026-12-14');
  assert.equal(encodeQuestionAnswer(q('date'), [], '2026-12-1'), '');
  assert.equal(encodeQuestionAnswer(q('date'), ['a'], ''), 'a'); // 预设选项
  // golden: question_respond_request.answers.review_time
  assert.equal(encodeQuestionAnswer(q('datetime'), [], joinIsoDateTime('2026-12-14', '10:00')), '2026-12-14T10:00');
  assert.equal(encodeQuestionAnswer(q('datetime'), [], '2026-12-14'), '');
});

test('multi-select answers display by label', () => {
  const q = normalizeQuestion({ question: 'Q', inputType: 'multi_select', options: [{ label: 'Alpha', value: 'a' }, 'b'] })!;
  assert.equal(displayQuestionAnswer(q, '["a","b"]'), 'Alpha, b');
  assert.equal(displayQuestionAnswer(q, ''), '');
});

test('datetime helpers', () => {
  assert.equal(joinIsoDateTime('2026-12-14', '10:00'), '2026-12-14T10:00');
  assert.equal(joinIsoDateTime('2026-12-14', ''), '');
  assert.equal(joinIsoDateTime('', '10:00'), '');
  assert.deepEqual(splitIsoDateTime('2026-12-14T10:00'), { date: '2026-12-14', time: '10:00' });
  assert.deepEqual(splitIsoDateTime('2026-12-14'), { date: '2026-12-14', time: '' });
  assert.equal(isIsoDateTime('2026-12-14T10:00'), true);
  for (const bad of ['2026-12-14', '2026-12-14T24:00', '2026-12-14T10:00:00', '2026-02-30T10:00', '2026-12-14 10:00']) {
    assert.equal(isIsoDateTime(bad), false, bad);
  }
});

test('only a single text question is answered in the composer', () => {
  assert.equal(isComposerAnsweredQuestionSet(normalizeQuestionSource({ questions: [{ question: '名字？' }] })), true);
  assert.equal(isComposerAnsweredQuestionSet(normalizeQuestionSource({ questions: [{ question: '哪天？', inputType: 'date' }] })), false);
  assert.equal(isComposerAnsweredQuestionSet(normalizeQuestionSource({ questions: [{ question: 'A' }, { question: 'B' }] })), false);
});
