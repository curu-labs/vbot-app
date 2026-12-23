import assert from 'node:assert/strict';
import test from 'node:test';

import { TEMPLATE, validateNotes } from './check-release-notes.mjs';

test('validateNotes accepts both sections with content (CRLF too)', () => {
  assert.deepEqual(validateNotes('## 中文\r\n- 修复\r\n\r\n## English\r\n- Fix\r\n'), []);
});

test('validateNotes rejects missing/empty sections and the untouched template', () => {
  assert.equal(validateNotes('- only plain text').length, 2);
  assert.equal(validateNotes('## 中文\n- 修复\n\n## English\n\n').length, 1);
  assert.ok(validateNotes(TEMPLATE).length > 0);
});
