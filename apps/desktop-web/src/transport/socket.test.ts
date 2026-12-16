import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudRpcTimeoutMs, restCall, RpcError } from './socket.ts';
import { resolveRestRequest } from './restRoutes.ts';
import { streamSessionEvents } from './sse.ts';

test('only RPCs that can start a machine wait for a cold start', () => {
  for (const method of ['machine.wake', 'bot.create', 'bot.spec.import', 'bot.share.import', 'market.templates.import', 'grok.import']) {
    assert.equal(cloudRpcTimeoutMs(method, {}), 240_000);
  }
  assert.equal(cloudRpcTimeoutMs('admin.machines.control', { action: 'start' }), 240_000);
  assert.equal(cloudRpcTimeoutMs('admin.machines.control', { action: 'stop' }), 20_000);
  assert.equal(cloudRpcTimeoutMs('bot.list', { auto_bootstrap: true }), 240_000);
  assert.equal(cloudRpcTimeoutMs('bot.list', {}), 20_000);
  assert.equal(cloudRpcTimeoutMs('machine.status', {}), 20_000);
});

test('rpc errors keep their code and status', () => {
  const e = new RpcError('session.fork', 'not_found', 'gone', 404, 'req_1');
  assert.equal(e.message, '[not_found] gone');
  assert.equal(e.requestId, 'req_1');
  assert.ok(e.isMethodNotFound);
  assert.ok(new RpcError('m', 'conflict', 'x', 409).isConflict);
  assert.ok(new RpcError('m', 'quota_exceeded', 'x', 429).isQuotaExceeded);
  assert.ok(new RpcError('m', 'http_401', 'x', 401).isUnauthorized);
});

const route = (method: string, params: Record<string, unknown> = {}) => {
  const { httpMethod, path, query, body } = resolveRestRequest(method, params);
  return { httpMethod, path, query, body };
};

test('memories go to the bot or to the team scope', () => {
  assert.deepEqual(route('bot.memories.list', { bot_id: 'b1', scope: 'bot', include_archived: true }),
    { httpMethod: 'GET', path: '/api/v1/bots/b1/memories', query: { include_archived: '1' }, body: undefined });
  assert.equal(route('bot.memories.list', { bot_id: 'b1', scope: 'team' }).path, '/api/v1/team-memories');
  assert.deepEqual(route('bot.memories.save', { bot_id: 'b1', scope: 'team', content: 'c' }),
    { httpMethod: 'POST', path: '/api/v1/team-memories', query: undefined, body: { content: 'c' } });
  assert.deepEqual(route('bot.memories.replace', { bot_id: 'b1', scope: 'bot', memory_id: 'm/1', content: 'c' }),
    { httpMethod: 'PATCH', path: '/api/v1/bots/b1/memories/m%2F1', query: undefined, body: { content: 'c' } });
  assert.equal(route('bot.memories.delete', { scope: 'team', memory_id: 'm1' }).path, '/api/v1/team-memories/m1');
  assert.equal(route('bot.memories.journal', { bot_id: 'b1', limit: 40 }).path, '/api/v1/bots/b1/memories/journal');
  assert.equal(route('bot.memories.undo', { journal_id: 'j1' }).path, '/api/v1/memory-journal/j1/undo');
  assert.equal(route('bot.memories.tidy', { bot_id: 'b1' }).path, '/api/v1/bots/b1/memories/tidy');
});

test('content, export and upload routes', () => {
  assert.deepEqual(route('session.export_markdown', { session_id: 's1' }),
    { httpMethod: 'GET', path: '/api/v1/sessions/s1/export', query: { format: 'json' }, body: undefined });
  assert.deepEqual(route('bot.deliverables.content', { deliverable_id: 'd1', download: true }).query, { format: 'json', download: '1' });
  assert.deepEqual(route('bot.deliverables.delete', { deliverable_id: 'd1', bot_id: 'b1' }),
    { httpMethod: 'DELETE', path: '/api/v1/deliverables/d1', query: { bot_id: 'b1' }, body: undefined });
  assert.deepEqual(route('workspace.upload_file', { bot_id: 'b1', file_name: 'a.txt', content_base64: 'YQ==' }),
    { httpMethod: 'POST', path: '/api/v1/bots/b1/upload', query: undefined, body: { file_name: 'a.txt', content_base64: 'YQ==' } });
  assert.deepEqual(route('workspace.files', { runner_id: 'r1', max_files: 50 }).query, { runner_id: 'r1', max_files: '50' });
  assert.deepEqual(route('workspace.read_file', { runner_id: 'r1', path: 'a b.txt' }).query, { runner_id: 'r1', path: 'a b.txt' });
});

test('device, ecosystem, apps, feishu and admin routes', () => {
  assert.deepEqual(route('device.rules.delete', { runner_id: 'r1', rule: 'exact:ls' }),
    { httpMethod: 'DELETE', path: '/api/v1/devices/r1/rules', query: { rule: 'exact:ls' }, body: undefined });
  assert.equal(route('ecosystem.connections.test', { connection_id: 'c1', name: 'n' }).path, '/api/v1/ecosystem/connections/c1/test');
  assert.deepEqual(route('ecosystem.connections.test', { name: 'n' }).body, { name: 'n' });
  assert.equal(route('ecosystem.connections.test', { name: 'n' }).path, '/api/v1/ecosystem/connections/test');
  assert.deepEqual(route('ecosystem.connections.tools', { connection_id: 'c1', refresh: true }),
    { httpMethod: 'GET', path: '/api/v1/ecosystem/connections/c1/tools', query: { refresh: '1' }, body: undefined });
  assert.equal(route('apps.catalog.connect', { slug: 'github', token: 't' }).path, '/api/v1/apps/catalog/github/connect');
  assert.equal(route('apps.device.status', { slug: 'github' }).path, '/api/v1/apps/device/github');
  assert.equal(route('apps.device.cancel', { flow_id: 'f1', slug: 'github' }).path, '/api/v1/apps/device/f1/cancel');
  assert.equal(route('channel.feishu.scan.status').path, '/api/v1/channels/feishu/scan/current');
  assert.equal(route('channel.feishu.scan.status', { flow_id: 'f1' }).path, '/api/v1/channels/feishu/scan/f1');
  assert.equal(route('bot.export_draft.get', { draft_id: 'd1' }).path, '/api/v1/bots/_/export-draft');
  assert.deepEqual(route('bot.export_draft.get', { draft_id: 'd1' }).query, { draft_id: 'd1' });
  assert.equal(route('coder.workspaces.wake', { workspace_name: 'w1', bot_id: 'b1' }).path, '/api/v1/coder/workspaces/w1/wake');
  assert.deepEqual(route('admin.machines.control', { machine_id: 'm1', org_id: 'o', action: 'stop' }),
    { httpMethod: 'POST', path: '/api/v1/admin/machines/m1/control', query: undefined, body: { org_id: 'o', action: 'stop' } });
});

test('unknown methods are not found and missing path parameters are rejected', () => {
  for (const method of ['admin.system.status', 'admin.machines.list', 'admin.settings.get', 'session.subscribe']) {
    assert.throws(() => resolveRestRequest(method, {}), (e: unknown) => e instanceof RpcError && e.isMethodNotFound && e.status === 404);
  }
  assert.throws(() => resolveRestRequest('turn.submit', { prompt: 'x' }), (e: unknown) => e instanceof RpcError && e.code === 'invalid_argument');
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

test('restCall sends a Bearer token and accepts 200 and 201', async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return init.method === 'POST' ? jsonResponse(201, { id: 'm1' }) : new Response('', { status: 200 });
  }) as unknown as typeof fetch;

  const created = await restCall<{ id: string }>(fetchImpl, 'http://h', ' tok ', 'bot.memories.save', { bot_id: 'b1', content: 'c' }, 1000);
  assert.deepEqual(created, { id: 'm1' });
  assert.equal(seen[0].url, 'http://h/api/v1/bots/b1/memories');
  assert.equal((seen[0].init.headers as Record<string, string>).Authorization, 'Bearer tok');
  assert.equal(seen[0].init.body, JSON.stringify({ content: 'c' }));

  assert.deepEqual(await restCall(fetchImpl, 'http://h', 'tok', 'bot.list', { auto_bootstrap: true }, 1000), {});
  assert.equal(seen[1].url, 'http://h/api/v1/bots?auto_bootstrap=1');
});

test('restCall maps error bodies to RpcError', async () => {
  const fail = (status: number, code: string) => (async () => jsonResponse(status, { code, message: 'nope', request_id: 'r1' })) as unknown as typeof fetch;
  const call = (status: number, code: string) => restCall(fail(status, code), 'http://h', 't', 'machine.status', {}, 1000);
  await assert.rejects(call(409, 'conflict'), (e: unknown) => e instanceof RpcError && e.isConflict && e.requestId === 'r1' && e.serverMessage === 'nope');
  await assert.rejects(call(429, 'quota_exceeded'), (e: unknown) => e instanceof RpcError && e.isQuotaExceeded);
  await assert.rejects(call(401, 'unauthorized'), (e: unknown) => e instanceof RpcError && e.isUnauthorized);
  await assert.rejects(call(500, 'internal_error'), (e: unknown) => e instanceof RpcError && e.status === 500 && !e.isUnauthorized);
});

test('restCall times out and honours the caller abort', async () => {
  const hang = ((_: string, init: RequestInit) => new Promise((_, reject) => {
    init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  })) as unknown as typeof fetch;
  await assert.rejects(restCall(hang, 'http://h', 't', 'machine.status', {}, 10), /timed out after 10ms/);
  const ctl = new AbortController();
  const pending = restCall(hang, 'http://h', 't', 'machine.status', {}, 5000, ctl.signal);
  ctl.abort();
  await assert.rejects(pending, (e: unknown) => e instanceof DOMException && e.name === 'AbortError');
});

function sseResponse(chunks: Uint8Array[], status = 200): Response {
  return new Response(new ReadableStream({
    start(c) { chunks.forEach((x) => c.enqueue(x)); c.close(); },
  }), { status, headers: { 'Content-Type': 'text/event-stream' } });
}

async function collect(response: Response, afterSeq = 0, signal = new AbortController().signal) {
  const out: { evt: unknown; id?: string }[] = [];
  let opened = 0;
  let request: { url: string; init: RequestInit } | undefined;
  const fetchImpl = (async (url: string, init: RequestInit) => { request = { url, init }; return response; }) as unknown as typeof fetch;
  await streamSessionEvents({
    fetchImpl, baseUrl: 'http://h', authToken: 'tok', sessionId: 's/1', afterSeq, signal,
    onOpen: () => { opened += 1; },
    onEvent: (evt, id) => out.push({ evt, id }),
  });
  return { out, opened, request: request! };
}

test('sse: persistent frames carry ids, transient ones do not, heartbeats are ignored', async () => {
  const enc = new TextEncoder();
  const raw = enc.encode(
    ': ping\n\nevent: session.event\ndata: {"seq":0,"kind":"message_delta"}\n\n' +
    'id: 21\r\nevent: session.event\r\ndata: {"seq":21,\ndata: "kind":"message","t":"你好"}\r\n\r\n',
  );
  // Split inside the multi-byte "你" to prove the decoder streams.
  const cut = raw.indexOf(0xe4) + 1;
  const { out, opened, request } = await collect(sseResponse([raw.slice(0, cut), raw.slice(cut)]));
  assert.equal(opened, 1);
  assert.deepEqual(out, [
    { evt: { seq: 0, kind: 'message_delta' }, id: undefined },
    { evt: { seq: 21, kind: 'message', t: '你好' }, id: '21' },
  ]);
  assert.equal(request.url, 'http://h/api/v1/sessions/s%2F1/events?mode=live');
  const headers = request.init.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer tok');
  assert.equal(headers.Accept, 'text/event-stream');
  assert.equal(headers['Last-Event-ID'], undefined);
});

test('sse resumes with Last-Event-ID and never asks for "latest" by number', async () => {
  const { request } = await collect(sseResponse([]), 24);
  assert.equal(request.url, 'http://h/api/v1/sessions/s%2F1/events');
  assert.equal((request.init.headers as Record<string, string>)['Last-Event-ID'], '24');
});

test('sse rejects non-2xx with an RpcError and stops quietly on abort', async () => {
  await assert.rejects(
    collect(jsonResponse(401, { code: 'unauthorized', message: 'expired' })),
    (e: unknown) => e instanceof RpcError && e.isUnauthorized,
  );
  const ctl = new AbortController();
  const hang = (async (_: string, init: RequestInit) => new Promise<Response>((_, reject) => {
    init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  })) as unknown as typeof fetch;
  const done = streamSessionEvents({ fetchImpl: hang, baseUrl: 'http://h', authToken: '', sessionId: 's', afterSeq: 0, signal: ctl.signal, onEvent: () => {} });
  ctl.abort();
  await done;
});
