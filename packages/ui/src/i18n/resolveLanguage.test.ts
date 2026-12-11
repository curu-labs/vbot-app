import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveLanguage } from './resolveLanguage.ts';

test('explicit UI language wins over host and browser language', () => {
  assert.equal(resolveLanguage('zh-cn', 'en-US'), 'en-US');
  assert.equal(resolveLanguage('en', 'zh-CN'), 'zh-CN');
});

test('auto follows the host language when the host provides one', () => {
  assert.equal(resolveLanguage('zh-cn', 'auto'), 'zh-CN');
  assert.equal(resolveLanguage('en-gb', 'auto'), 'en-US');
});

test('auto without host language follows the browser language', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const setNav = (language: string) =>
    Object.defineProperty(globalThis, 'navigator', { value: { language }, configurable: true });
  try {
    for (const lang of ['zh-CN', 'zh-Hans-CN', 'zh-TW', 'zh']) {
      setNav(lang);
      assert.equal(resolveLanguage(undefined, 'auto'), 'zh-CN', lang);
    }
    for (const lang of ['en-US', 'fr-FR', '']) {
      setNav(lang);
      assert.equal(resolveLanguage(undefined, 'auto'), 'en-US', lang);
    }
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete (globalThis as { navigator?: unknown }).navigator;
  }
});
