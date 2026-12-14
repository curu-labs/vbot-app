import assert from 'node:assert/strict';
import { test } from 'node:test';
import { botDetailPage, botDetailPages, routineFromMessage } from './botDetailPages.ts';

test('each of the six existing detail links has exactly one page and retains a direct target', () => {
  assert.deepEqual(botDetailPages.flatMap(({ sections }) => [...sections]).sort(), [
    'deliverables', 'integrations', 'memory', 'routines', 'settings', 'skills',
  ]);
  assert.equal(botDetailPage('settings'), botDetailPage('routines'));
  assert.equal(botDetailPage('integrations'), botDetailPage('skills'));
  assert.equal(botDetailPage('integrations'), botDetailPage('memory'));
  assert.deepEqual(botDetailPages.map(({ sections }) => sections[0]), ['settings', 'integrations', 'deliverables']);
});

test('routine drafts keep the original request and ask for an exception report without legacy tools', () => {
  assert.equal(routineFromMessage('  '), '');
  assert.match(routineFromMessage('Watch alerts', false), /Watch alerts\n\nStay quiet/);
  assert.equal(routineFromMessage('  跟进每周风险\n并汇总  '), '跟进每周风险\n并汇总\n\n无新增异常时保持静默。有重要变化时，请简明汇报。');
});
