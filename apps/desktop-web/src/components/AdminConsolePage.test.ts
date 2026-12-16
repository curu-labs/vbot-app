import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import {
  adminPathForSection,
  adminSectionFromPath,
  isAdminRoutePath,
} from './adminRoute.ts';

test('admin route helpers parse /admin paths and sections cleanly', () => {
  assert.equal(isAdminRoutePath('/'), false);
  assert.equal(isAdminRoutePath('/chat'), false);
  assert.equal(isAdminRoutePath('/administrator'), false);
  assert.equal(isAdminRoutePath('/admin'), true);
  assert.equal(isAdminRoutePath('/admin/'), true);
  assert.equal(isAdminRoutePath('/admin/machines'), true);
  assert.equal(isAdminRoutePath('/admin/settings'), true);

  assert.equal(adminSectionFromPath('/admin'), 'overview');
  assert.equal(adminSectionFromPath('/admin/'), 'overview');
  assert.equal(adminSectionFromPath('/admin/unknown'), 'overview');
  assert.equal(adminSectionFromPath('/admin/machines'), 'machines');
  assert.equal(adminSectionFromPath('/admin/settings'), 'settings');
  assert.equal(adminSectionFromPath('/admin/operations'), 'operations');
  assert.equal(adminSectionFromPath('/admin/users'), 'users');
  assert.equal(adminSectionFromPath('/admin/apps'), 'apps');
  assert.equal(adminSectionFromPath('/admin/bots'), 'bots');
  assert.equal(adminSectionFromPath('/admin/skills'), 'skills');

  assert.equal(adminPathForSection('overview'), '/admin');
  assert.equal(adminPathForSection('machines'), '/admin/machines');
  assert.equal(adminPathForSection('operations'), '/admin/operations');
});

test('login options follow /auth/config without exposing a password form during discovery', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { CloudBotBridgeController, loginUnavailable } = await vite.ssrLoadModule('/src/cloudBotBridge.ts') as typeof import('../cloudBotBridge.ts');
  const { AdminConsolePage } = await vite.ssrLoadModule('/src/components/AdminConsolePage.tsx') as typeof import('./AdminConsolePage.tsx');
  let options: Record<string, boolean> = {};
  const controller = new CloudBotBridgeController({
    autoConnect: false,
    persistConfig: false,
    initialConfig: { serverUrl: 'https://example.invalid' },
    fetchImpl: async (url) => {
      assert.equal(url, 'https://example.invalid/auth/config');
      return Response.json({ auth_required: true, provider_name: 'Example IAM', ...options });
    },
  });
  t.after(() => controller.dispose());
  const renderAdmin = () => {
    const { auth } = controller.getSnapshot();
    return renderToStaticMarkup(createElement(AdminConsolePage, {
      controller, connected: false, isAdmin: false, section: 'overview',
      localLoginEnabled: auth.localLoginEnabled === true,
      ssoAvailable: auth.ssoEnabled || auth.devLoginEnabled,
      devLoginEnabled: auth.devLoginEnabled, providerName: auth.providerName,
      onSelectSection() {}, onExitAdmin() {}, onOpenConnect() {}, onToggleTheme() {},
    }));
  };
  assert.doesNotMatch(renderAdmin(), /type="password"/);
  await controller.fetchServerAuthConfig();
  assert.match(renderAdmin(), /type="password"/);
  options = { local_login_enabled: false };
  await controller.fetchServerAuthConfig();
  assert.equal(loginUnavailable(controller.getSnapshot().auth), true);
  assert.doesNotMatch(renderAdmin(), /<form|type="password"|Example IAM/);
  controller.connect();
  assert.match(controller.getSnapshot().lastError ?? '', /本环境暂未开放登录。|Sign-in is not available/);
  for (const method of ['sso_enabled', 'dev_login_enabled']) {
    options = { local_login_enabled: false, [method]: true };
    await controller.fetchServerAuthConfig();
    assert.equal(loginUnavailable(controller.getSnapshot().auth), false);
    const html = renderAdmin();
    assert.doesNotMatch(html, /<form|type="password"/);
    assert.match(html, method === 'sso_enabled' ? /Example IAM/ : /Dev SSO|Developer SSO/);
  }
});
