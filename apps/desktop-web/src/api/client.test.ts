import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { describe, it } from 'node:test';
import { ApiError } from './errors.ts';
import { createFakeApi, fakeResponse } from './testing.ts';

/** 永不返回、只响应取消信号的 fetch（与真实 fetch 一样，信号已中止时立即失败）。 */
function hangingFetch(onCall: () => void = () => undefined): typeof fetch {
  return ((req: Request) => {
    onCall();
    return new Promise<Response>((_, reject) => {
      if (req.signal.aborted) return reject(req.signal.reason);
      req.signal.addEventListener('abort', () => reject(req.signal.reason));
    });
  }) as unknown as typeof fetch;
}

describe('createApiClient', () => {
  it('注入 Bearer，路径参数编码，query 序列化', async () => {
    const fake = createFakeApi({ 'GET /api/v1/bots/{botID}/memories': () => ({ memories: [] }) });
    await fake.api.unwrap(
      fake.api.GET('/api/v1/bots/{botID}/memories', {
        params: { path: { botID: '团队/a:b' }, query: { include_archived: '1' } as never },
      }),
    );
    const call = fake.calls[0]!;
    assert.equal(call.headers.authorization, 'Bearer test-token');
    assert.equal(call.pathParams.botID, '团队/a:b');
    assert.deepEqual(call.query, { include_archived: '1' });
  });

  it('没有令牌时不带 Authorization', async () => {
    const fake = createFakeApi({ 'GET /api/v1/bots': () => ({ bots: [] }) }, { getToken: () => undefined });
    await fake.api.unwrap(fake.api.GET('/api/v1/bots'));
    assert.equal(fake.calls[0]!.headers.authorization, undefined);
  });

  it('204 返回 undefined', async () => {
    const fake = createFakeApi({ 'DELETE /api/v1/bots/{botID}': () => fakeResponse(204) });
    assert.equal(await fake.api.unwrap(fake.api.DELETE('/api/v1/bots/{botID}', { params: { path: { botID: 'b1' } } })), undefined);
  });

  it('错误体转换为 ApiError，保留 code、message、request_id 与路径模板', async () => {
    const fake = createFakeApi({
      'POST /api/v1/sessions/{id}/turns/cancel': () =>
        fakeResponse(409, { code: 'conflict', message: '状态冲突', request_id: 'req_1' }),
    });
    await assert.rejects(
      fake.api.unwrap(fake.api.POST('/api/v1/sessions/{id}/turns/cancel', { params: { path: { id: 's1' } } })),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.code, 'conflict');
        assert.equal(err.message, '状态冲突');
        assert.equal(err.requestId, 'req_1');
        assert.equal(err.path, '/api/v1/sessions/{id}/turns/cancel');
        assert.ok(err.isConflict);
        return true;
      },
    );
  });

  it('非 JSON 错误体按状态码兜底，请求编号取响应头', async () => {
    const fake = createFakeApi({
      'GET /api/v1/bots': () => new Response('boom', { status: 429, headers: { 'X-Request-ID': 'req_h' } }),
    });
    await assert.rejects(fake.api.unwrap(fake.api.GET('/api/v1/bots')), (err: ApiError) => {
      assert.ok(err.isQuotaExceeded);
      assert.equal(err.message, 'boom');
      assert.equal(err.requestId, 'req_h');
      return true;
    });
  });

  it('未知错误码原样保留', async () => {
    const fake = createFakeApi({ 'GET /api/v1/bots': () => fakeResponse(400, { code: 'brand_new', message: 'x' }) });
    await assert.rejects(fake.api.unwrap(fake.api.GET('/api/v1/bots')), (err: ApiError) => err.code === 'brand_new');
  });

  it('401 通知连接管理且不重试', async () => {
    let unauthorized = 0;
    const fake = createFakeApi(
      { 'GET /api/v1/bots': () => fakeResponse(401, { code: 'unauthorized', message: 'x' }) },
      { onUnauthorized: () => unauthorized++ },
    );
    await assert.rejects(fake.api.unwrap(fake.api.GET('/api/v1/bots')), (err: ApiError) => err.isUnauthorized);
    assert.equal(unauthorized, 1);
    assert.equal(fake.calls.length, 1);
  });

  it('GET 遇到 503 重试，成功后返回', async () => {
    let n = 0;
    const fake = createFakeApi({
      'GET /api/v1/bots': () => (++n < 3 ? fakeResponse(503, { code: 'internal_error', message: 'busy' }) : { bots: [] }),
    });
    assert.deepEqual(await fake.api.unwrap(fake.api.GET('/api/v1/bots')), { bots: [] });
    assert.equal(fake.calls.length, 3);
  });

  it('GET 最多重试 2 次', async () => {
    const fake = createFakeApi({ 'GET /api/v1/bots': () => fakeResponse(503, { code: 'internal_error', message: 'busy' }) });
    await assert.rejects(fake.api.unwrap(fake.api.GET('/api/v1/bots')), (err: ApiError) => err.status === 503);
    assert.equal(fake.calls.length, 3);
  });

  it('普通写操作不重试', async () => {
    const fake = createFakeApi({
      'POST /api/v1/sessions/{id}/turns/cancel': () => fakeResponse(503, { code: 'internal_error', message: 'busy' }),
    });
    await assert.rejects(
      fake.api.unwrap(fake.api.POST('/api/v1/sessions/{id}/turns/cancel', { params: { path: { id: 's1' } } })),
    );
    assert.equal(fake.calls.length, 1);
  });

  it('发消息可重试，且每次请求体相同（服务端按 client_message_id 去重）', async () => {
    let n = 0;
    const fake = createFakeApi({
      'POST /api/v1/sessions/{id}/turns': () =>
        ++n < 2 ? fakeResponse(502) : { inbox_id: 'i1', message_id: 'm1', queued: true },
    });
    const body = { prompt: '你好', client_message_id: 'c1' };
    await fake.api.unwrap(fake.api.POST('/api/v1/sessions/{id}/turns', { params: { path: { id: 's1' } }, body }));
    assert.equal(fake.calls.length, 2);
    assert.deepEqual(fake.calls[0]!.body, body);
    assert.deepEqual(fake.calls[1]!.body, body);
  });

  it('冷启动接口不重试', async () => {
    const fake = createFakeApi({ 'POST /api/v1/machine/wake': () => fakeResponse(503) });
    await assert.rejects(fake.api.unwrap(fake.api.POST('/api/v1/machine/wake')));
    assert.equal(fake.calls.length, 1);
  });

  it('网络错误包装为 network 并重试', async () => {
    let n = 0;
    const fake = createFakeApi(
      {},
      {
        fetchImpl: (async () => {
          n++;
          throw new TypeError('fetch failed');
        }) as typeof fetch,
      },
    );
    await assert.rejects(fake.api.unwrap(fake.api.GET('/api/v1/bots')), (err: ApiError) => err.code === 'network');
    assert.equal(n, 3);
  });

  it('超时包装为 timeout；with() 可在调用处覆盖策略', async () => {
    const hang = hangingFetch();
    const fake = createFakeApi({}, { fetchImpl: hang });
    const api = fake.api.with({ timeoutMs: 10, retry: false });
    await assert.rejects(api.unwrap(api.POST('/api/v1/machine/wake')), (err: ApiError) => err.code === 'timeout');
  });

  it('外部取消包装为 aborted 且不重试', async () => {
    let n = 0;
    const hang = hangingFetch(() => n++);
    const fake = createFakeApi({}, { fetchImpl: hang });
    const ac = new AbortController();
    const pending = fake.api.unwrap(fake.api.GET('/api/v1/bots', { signal: ac.signal }));
    ac.abort();
    await assert.rejects(pending, (err: ApiError) => err.code === 'aborted');
    assert.equal(n, 1);
  });

  it('连接级信号中止所有请求', async () => {
    const conn = new AbortController();
    conn.abort();
    const fake = createFakeApi({ 'GET /api/v1/bots': () => ({ bots: [] }) }, { signal: conn.signal });
    await assert.rejects(fake.api.unwrap(fake.api.GET('/api/v1/bots')), (err: ApiError) => err.code === 'aborted');
  });

  it('请求结束后移除连接级信号上的监听（成功、失败、重试都不累积）', async () => {
    const conn = new AbortController();
    let n = 0;
    const fake = createFakeApi(
      {
        'GET /api/v1/bots': () => (++n % 2 ? fakeResponse(503) : { bots: [] }),
        'POST /api/v1/sessions/{id}/turns/cancel': () => fakeResponse(409, { code: 'conflict', message: 'x' }),
      },
      { signal: conn.signal },
    );
    for (let i = 0; i < 20; i++) {
      await fake.api.unwrap(fake.api.GET('/api/v1/bots'));
      await fake.api.unwrap(fake.api.POST('/api/v1/sessions/{id}/turns/cancel', { params: { path: { id: 's1' } } })).catch(() => undefined);
    }
    assert.equal(getEventListeners(conn.signal, 'abort').length, 0);
  });

  it('流式请求的监听保留到调用方关闭流为止', async () => {
    const conn = new AbortController();
    const fake = createFakeApi(
      { 'GET /api/v1/sessions/{id}/events': () => new Response('', { headers: { 'Content-Type': 'text/event-stream' } }) },
      { signal: conn.signal },
    );
    const stream = new AbortController();
    await fake.api.GET('/api/v1/sessions/{id}/events', {
      params: { path: { id: 's1' } },
      headers: { Accept: 'text/event-stream' },
      parseAs: 'stream',
      signal: stream.signal,
    });
    assert.equal(getEventListeners(conn.signal, 'abort').length, 1);
    stream.abort();
    assert.equal(getEventListeners(conn.signal, 'abort').length, 0);
  });

  it('重试退避期间断开连接会立即中止，不必等退避结束', async () => {
    const conn = new AbortController();
    const fake = createFakeApi(
      { 'GET /api/v1/bots': () => fakeResponse(503) },
      {
        signal: conn.signal,
        // 模拟真实退避：只能靠取消信号提前结束。
        sleep: (_ms, signal) =>
          new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true })),
      },
    );
    const pending = fake.api.unwrap(fake.api.GET('/api/v1/bots'));
    await new Promise((r) => setTimeout(r, 10));
    conn.abort();
    await assert.rejects(pending, (err: ApiError) => err.code === 'aborted');
    assert.equal(fake.calls.length, 1);
  });
});
