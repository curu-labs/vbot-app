import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, ApiErrorCode } from '../api/errors.ts';
import {
  connectDesktop,
  DesktopNotReadyError,
  DesktopUrlError,
  resolveDesktopUrl,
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
