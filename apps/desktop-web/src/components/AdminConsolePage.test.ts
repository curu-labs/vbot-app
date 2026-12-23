import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createFakeApi } from '../api/testing.ts';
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
    fetchImpl: async (input) => {
      // 接口客户端以 Request 对象调用 fetch。
      assert.equal(input instanceof Request ? input.url : String(input), 'https://example.invalid/auth/config');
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

test('admin data loader loads every section and isolates a failing one', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { loadAdminConsoleData } = await vite.ssrLoadModule('/src/components/AdminConsolePage.tsx') as typeof import('./AdminConsolePage.tsx');
  const user = {
    org_id: 'o1', user_id: 'alice', bot_count: 1, session_count: 2, disabled: false, is_admin: false,
    has_byok: false, updated_at_ms: 1, machine_id: 'sbx-1', machine_status: 'ready',
  };
  const quotas = {
    max_tpm_per_org: 100000, max_tpm_per_user: 20000, max_turns_per_user: 4,
    allow_private_mcp: false, updated_by: 'root', updated_at_ms: 5,
  };
  const runtime = {
    started_at_ms: 1, uptime_sec: 60, db_driver: 'sqlite', redis_enabled: false, sandbox_driver: 'docker',
    sandbox_idle_ttl_sec: 600, max_sandboxes_per_user: 1, provider_kind: 'openai', llm_base_url: '',
    default_model: 'm', compact_model: 'm', memory_model: 'm', catalog_models: [],
    oidc_enabled: false, oidc_provider_name: '', dev_sso: false, single_org_id: '',
    websearch_enabled: false, allow_private_mcp: false, web_hosted: false,
  };
  const fake = createFakeApi({
    'GET /api/v1/admin/overview': () => ({
      self_org_id: 'o1', self_user_id: 'root', users: [user], catalog_apps: [], public_skills: [], market: [],
      hub_status: { configured: false, templates_updated: 0, skills_updated: 0, apps_updated: 0 },
    }),
    'GET /api/v1/admin/system/status': () => ({
      runtime, quotas, top_users: [],
      metrics: {
        total_users: 1, disabled_users: 0, admin_users: 1, total_bots: 0, total_sessions: 0, active_sessions: 0,
        online_runners: 0, online_cloud_vms: 0, online_desktops: 0, pending_actions: 0, running_tasks: 0,
        enabled_schedules: 0, today_tokens: 0, tokens_7d: 0, today_turns: 0,
      },
    }),
    'GET /api/v1/admin/machines': () => ({ driver: 'docker', machines: [], runners: [] }),
    'GET /api/v1/admin/settings': () => ({ quotas, runtime }),
    'GET /api/v1/admin/operations': () => ({ schedules: [], tasks: [], pending_actions: [] }),
    'GET /api/v1/admin/audit-logs': () => ({
      logs: [{
        id: 'a1', org_id: 'o1', actor_user_id: 'root', action: 'admin.settings.save',
        target_type: 'settings', target_id: 'o1', detail: {}, created_at_ms: 9,
      }],
    }),
  });

  const data = await loadAdminConsoleData(fake.api);

  // 概览照常可用，且用户的云电脑 ID 直接来自契约字段 machine_id。
  assert.equal(data.overview?.users[0]?.machine_id, 'sbx-1');
  // 六个数据块全部加载成功，没有任何分区报错。
  assert.deepEqual(data.errors, {});
  assert.equal(data.systemStatus?.quotas.max_turns_per_user, 4);
  assert.equal(data.machines?.driver, 'docker');
  assert.equal(data.settings?.quotas.max_tpm_per_org, 100000);
  assert.deepEqual(data.operations?.tasks, []);
  assert.equal(data.auditLogs[0]?.action, 'admin.settings.save');
  // 审计日志请求带上 limit=150。
  const auditCall = fake.calls.find((c) => c.path === '/api/v1/admin/audit-logs');
  assert.equal(auditCall?.query.limit, '150');
  assert.equal(fake.calls.length, 6);
});

test('admin data loader keeps other sections when one section fails', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { loadAdminConsoleData } = await vite.ssrLoadModule('/src/components/AdminConsolePage.tsx') as typeof import('./AdminConsolePage.tsx');
  // 只提供概览，其余接口没有 handler，会各自失败，但不影响概览。
  const fake = createFakeApi({
    'GET /api/v1/admin/overview': () => ({
      self_org_id: 'o1', self_user_id: 'root', users: [], catalog_apps: [], public_skills: [], market: [],
      hub_status: { configured: false, templates_updated: 0, skills_updated: 0, apps_updated: 0 },
    }),
  });

  const data = await loadAdminConsoleData(fake.api);

  assert.equal(data.overview?.self_user_id, 'root');
  assert.equal(data.errors.overview, undefined);
  for (const key of ['system', 'machines', 'settings', 'operations', 'audit'] as const) {
    assert.notEqual(data.errors[key], undefined, key);
  }
  assert.equal(data.systemStatus, null);
  assert.deepEqual(data.auditLogs, []);
});

test('hub card shows the live commit and last error from hub_status', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { AdminHubCard, hubVersionLabel, hubAutoPullPaused, isValidHubRepo } = await vite.ssrLoadModule('/src/components/AdminHubCard.tsx') as typeof import('./AdminHubCard.tsx');
  // 仓库必须是 组织/仓库：只填仓库名、多段路径、带空格都不合法。
  assert.equal(isValidHubRepo('curu-labs/vbot-hub'), true);
  for (const bad of ['vbot-hub', 'curu-labs/', '/vbot-hub', 'a/b/c', 'curu labs/vbot-hub', '']) assert.equal(isValidHubRepo(bad), false, bad);
  assert.equal(hubVersionLabel({ configured: false, templates_updated: 0, skills_updated: 0, apps_updated: 0 }), 'Not synced yet');
  const status = {
    configured: true, templates_updated: 1, skills_updated: 2, apps_updated: 3,
    synced_repo: 'curu-labs/vbot-hub', synced_ref: 'main', synced_commit: '3e01202355c866b0', synced_at_ms: 1,
    last_synced_at_ms: 2, last_error: '校验未通过: x',
  };
  // 已保存的仓库+分支与线上版本一致才自动拉取；换了分支但没手动同步过则暂停；间隔为 0 不算暂停。
  const settings = { repo: 'curu-labs/vbot-hub', ref: 'main', poll_interval_sec: 60, token_configured: false };
  assert.equal(hubAutoPullPaused(settings, status), false);
  assert.equal(hubAutoPullPaused({ ...settings, ref: 'core/syf' }, status), true);
  assert.equal(hubAutoPullPaused({ ...settings, ref: 'core/syf', poll_interval_sec: 0 }, status), false);
  assert.equal(hubAutoPullPaused({ ...settings, repo: '' }, undefined), false);
  const html = renderToStaticMarkup(createElement(AdminHubCard, {
    api: createFakeApi({}).api, status, busy: false, run() {},
  }));
  assert.match(html, /href="https:\/\/github.com\/curu-labs\/vbot-hub\/commit\/3e01202355c866b0"/);
  assert.match(html, /curu-labs\/vbot-hub@main · 3e01202/);
  assert.match(html, /校验未通过: x/);
  assert.match(html, /type="password"/);
});
