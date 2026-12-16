import assert from 'node:assert/strict';
import test from 'node:test';
import { appearanceVars, DEFAULT_APPEARANCE, isValidFont, normalizeAppearance } from './desktopAppearance.ts';

test('defaults only set the 14px font scale', () => {
  assert.deepEqual(appearanceVars(DEFAULT_APPEARANCE), {
    '--vc-font-sans-user': null,
    '--vc-font-mono-user': null,
    '--vc-font-scale': String(14 / 13),
  });
});

test('fonts are quoted and end with a comma so the default stack stays as fallback', () => {
  const vars = appearanceVars({ uiFont: 'Microsoft YaHei, Segoe UI', codeFont: 'Fira Code', fontSize: 16 });
  assert.equal(vars['--vc-font-sans-user'], '"Microsoft YaHei","Segoe UI",');
  assert.equal(vars['--vc-font-mono-user'], '"Fira Code",');
  assert.equal(vars['--vc-font-scale'], String(16 / 13));
});

test('unsafe or out-of-range values fall back to defaults', () => {
  assert.equal(isValidFont('a;} body{display:none'), false);
  assert.equal(isValidFont('x'.repeat(101)), false);
  assert.equal(isValidFont('微软雅黑'), true);
  assert.deepEqual(
    normalizeAppearance({ uiFont: 'a"; x:y', codeFont: 'JetBrains Mono', fontSize: 40 }),
    { uiFont: '', codeFont: 'JetBrains Mono', fontSize: 14 },
  );
  assert.deepEqual(normalizeAppearance(null), DEFAULT_APPEARANCE);
});
