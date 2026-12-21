import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, ApiErrorCode } from '../api/errors.ts';
import {
  connectDesktop,
  DesktopNotReadyError,
  DesktopUrlError,
  isSessionLost,
  resolveDesktopUrl,
  sessionKey,
  type ConnectDeps,
  type DesktopPhase,
} from './desktopConnect.ts';

const notReady = () =>
  new ApiError({ status: 409, code: ApiErrorCode.Conflict, message: 'not ready', method: 'POST', path: '/x' });

function makeDeps(over: Partial<ConnectDeps> & { statuses?: (string | undefined)[] } = {}) {
  const phases: DesktopPhase[] = [];
  const calls = { wake: 0, session: 0, status: 0, sleep: 0 };
  const statuses = [...(over.statuses ?? ['ready'])];
  const deps: ConnectDeps = {
    getStatus: async () => {
      calls.status++;
      return statuses.length > 1 ? statuses.shift() : statuses[0];
    },
    wake: async () => {
      calls.wake++;
      return 'provisioning';
    },
    createSession: async () => {
      calls.session++;
      return '/api/v1/machine/desktop/launch?ticket=t';
    },
    sleep: async () => {
      calls.sleep++;
    },
    isCancelled: () => false,
    onPhase: (p) => phases.push(p),
    ...over,
  };
  return { deps, phases, calls };
}

test('ready machine skips waking and goes straight to the session', async () => {
  const { deps, phases, calls } = makeDeps();
  assert.equal(await connectDesktop(deps), '/api/v1/machine/desktop/launch?ticket=t');
  assert.deepEqual(phases, ['checking', 'connecting']);
  assert.equal(calls.wake, 0);
});

test('stopped machine is woken, then polled until ready', async () => {
  const { deps, phases, calls } = makeDeps({ statuses: ['stopped', 'provisioning', 'ready'] });
  assert.ok(await connectDesktop(deps));
  assert.deepEqual(phases, ['checking', 'waking', 'connecting']);
  assert.equal(calls.wake, 1);
  assert.equal(calls.sleep, 2);
});

test('a machine that never becomes ready fails with DesktopNotReadyError', async () => {
  const { deps, calls } = makeDeps({ statuses: ['provisioning'] });
  await assert.rejects(connectDesktop(deps, { maxPolls: 3 }), DesktopNotReadyError);
  assert.equal(calls.session, 0);
});

test('machine_not_ready on the session is retried, other errors are not', async () => {
  let n = 0;
  const flaky = makeDeps({
    createSession: async () => {
      if (++n < 3) throw notReady();
      return '/api/v1/machine/desktop/launch?ticket=ok';
    },
  });
  assert.equal(await connectDesktop(flaky.deps), '/api/v1/machine/desktop/launch?ticket=ok');
  assert.equal(n, 3);

  let m = 0;
  const hard = makeDeps({
    createSession: async () => {
      m++;
      throw new ApiError({ status: 403, code: ApiErrorCode.Forbidden, message: 'no', method: 'POST', path: '/x' });
    },
  });
  await assert.rejects(connectDesktop(hard.deps), ApiError);
  assert.equal(m, 1);
});

test('retries on machine_not_ready stop after the limit', async () => {
  let n = 0;
  const { deps } = makeDeps({
    createSession: async () => {
      n++;
      throw notReady();
    },
  });
  await assert.rejects(connectDesktop(deps, { sessionRetries: 2 }), ApiError);
  assert.equal(n, 3);
});

test('cancelling mid-flow returns undefined and never requests a session', async () => {
  let cancelled = false;
  const { deps, calls } = makeDeps({
    statuses: ['stopped'],
    sleep: async () => {
      cancelled = true;
    },
    isCancelled: () => cancelled,
  });
  assert.equal(await connectDesktop(deps), undefined);
  assert.equal(calls.session, 0);
});

test('resolveDesktopUrl joins the relative path onto the server origin', () => {
  assert.equal(
    resolveDesktopUrl('https://vbot.example.com/', '/api/v1/machine/desktop/launch?ticket=a%2Bb'),
    'https://vbot.example.com/api/v1/machine/desktop/launch?ticket=a%2Bb',
  );
  assert.equal(
    resolveDesktopUrl('wss://vbot.example.com', '/api/v1/machine/desktop/launch?ticket=t'),
    'https://vbot.example.com/api/v1/machine/desktop/launch?ticket=t',
  );
});

test('resolveDesktopUrl keeps a path prefix on the server URL', () => {
  assert.equal(
    resolveDesktopUrl('https://corp.example.com/vbot', '/api/v1/machine/desktop/launch?ticket=t'),
    'https://corp.example.com/vbot/api/v1/machine/desktop/launch?ticket=t',
  );
});

test('resolveDesktopUrl rejects other origins and paths', () => {
  const server = 'https://vbot.example.com';
  assert.throws(() => resolveDesktopUrl(server, 'https://evil.example.com/api/v1/machine/desktop/launch?ticket=t'), DesktopUrlError);
  assert.throws(() => resolveDesktopUrl(server, '/api/v1/bots'), DesktopUrlError);
  assert.throws(() => resolveDesktopUrl(server, '//evil.example.com/api/v1/machine/desktop/launch'), DesktopUrlError);
  assert.throws(() => resolveDesktopUrl(server, ''), DesktopUrlError);
  assert.throws(() => resolveDesktopUrl('', '/api/v1/machine/desktop/launch'), DesktopUrlError);
});

test('transient status errors while waking are tolerated, repeated ones are not', async () => {
  let n = 0;
  const flaky = makeDeps({
    statuses: ['stopped'],
    getStatus: async () => {
      n++;
      if (n === 1) return 'stopped';
      if (n <= 3) throw new Error('network');
      return 'ready';
    },
  });
  assert.ok(await connectDesktop(flaky.deps));

  const broken = makeDeps({
    getStatus: async () => {
      throw new Error('down');
    },
    wake: async () => 'provisioning',
  });
  // 首次检查就失败属于真实错误，直接抛出。
  await assert.rejects(connectDesktop(broken.deps), /down/);
});

// ---- 登录会话绑定：会话失效后，旧画面与旧连接流程都不能再生效 ----

const cfg = (serverUrl: string, authToken: string) => ({ serverUrl, authToken });
const snap = (connectionStatus: string, serverUrl = 'https://a.example', authToken = 'tok-1') => ({
  connectionStatus,
  config: cfg(serverUrl, authToken),
});

test('session key changes with server or token, and ignores URL whitespace', () => {
  const base = sessionKey(cfg('https://a.example', 'tok-1'));
  assert.equal(sessionKey(cfg(' https://a.example ', 'tok-1')), base);
  assert.notEqual(sessionKey(cfg('https://b.example', 'tok-1')), base);
  assert.notEqual(sessionKey(cfg('https://a.example', 'tok-2')), base);
});

test('session is lost on disconnect (incl. 401), account switch or server switch, but not on reconnecting', () => {
  const baseline = sessionKey(cfg('https://a.example', 'tok-1'));
  assert.equal(isSessionLost(baseline, snap('connected')), false);
  // 网络抖动：重连中不应把正在使用的桌面拆掉。
  assert.equal(isSessionLost(baseline, snap('reconnecting')), false);
  assert.equal(isSessionLost(baseline, snap('connecting')), false);
  // 401 之后控制器会进入 disconnected。
  assert.equal(isSessionLost(baseline, snap('disconnected')), true);
  // 换账号（令牌变了）、换服务端，即使仍是 connected 也属于另一个会话。
  assert.equal(isSessionLost(baseline, snap('connected', 'https://a.example', 'tok-2')), true);
  assert.equal(isSessionLost(baseline, snap('connected', 'https://b.example', 'tok-1')), true);
});

test('a ticket signed while the session changed is dropped, not returned', async () => {
  // 模拟：签票请求在途时用户切换了账号，签票返回时流程已被判定为取消。
  let switched = false;
  const { deps } = makeDeps({
    createSession: async () => {
      switched = true;
      return '/api/v1/machine/desktop/launch?ticket=old-account';
    },
    isCancelled: () => switched,
  });
  assert.equal(await connectDesktop(deps), undefined);
});

test('a flow cancelled while waking never requests a ticket', async () => {
  let cancelled = false;
  const { deps, calls } = makeDeps({
    statuses: ['stopped', 'stopped', 'ready'],
    sleep: async () => {
      cancelled = true; // 等待唤醒期间会话失效
    },
    isCancelled: () => cancelled,
  });
  assert.equal(await connectDesktop(deps, { pollMs: 1 }), undefined);
  assert.equal(calls.session, 0);
});

test('the real controller exposes a different session key after switching account', async (t) => {
  const { createServer } = await import('vite');
  const { fileURLToPath } = await import('node:url');
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { CloudBotBridgeController } = await vite.ssrLoadModule('/src/cloudBotBridge.ts') as typeof import('../cloudBotBridge.ts');
  const controller = new CloudBotBridgeController({
    autoConnect: false,
    persistConfig: false,
    initialConfig: { serverUrl: 'https://a.example', authToken: 'tok-1' },
  });
  t.after(() => controller.dispose());
  const baseline = sessionKey(controller.getSnapshot().config);
  assert.equal(sessionKey(controller.getSnapshot().config), baseline);
  controller.updateConfig({ authToken: 'tok-2' });
  assert.notEqual(sessionKey(controller.getSnapshot().config), baseline);
  assert.equal(isSessionLost(baseline, controller.getSnapshot()), true);
});
