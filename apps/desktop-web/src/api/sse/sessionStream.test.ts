import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFakeApi, fakeResponse } from '../testing.ts';
import type { SessionEvent } from '../types.ts';
import { openSessionStream, type SessionStreamState } from './sessionStream.ts';

const enc = new TextEncoder();

/** 可手动推送字节的 SSE 响应。 */
function controllableStream() {
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctrl = c) });
  return {
    response: new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    push: (text: string) => ctrl.enqueue(enc.encode(text)),
    pushBytes: (bytes: Uint8Array) => ctrl.enqueue(bytes),
    end: () => ctrl.close(),
  };
}

const frame = (e: Partial<SessionEvent>, withId = true) =>
  `${withId && e.seq ? `id: ${e.seq}\n` : ''}event: session.event\ndata: ${JSON.stringify({ session_id: 's1', timestamp_ms: 0, kind: 'message', seq: 0, ...e })}\n\n`;

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

async function until(cond: () => boolean, timeoutMs = 1000) {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('等待条件超时');
    await tick();
  }
}

describe('openSessionStream', () => {
  it('无进度时用 mode=live，有进度时发 Last-Event-ID', async () => {
    const streams = [controllableStream(), controllableStream()];
    let i = 0;
    const fake = createFakeApi({ 'GET /api/v1/sessions/{id}/events': () => streams[i++]!.response });

    const live = openSessionStream({ api: fake.api, sessionId: 's1', startSeq: 0, onEvent: () => undefined });
    await until(() => fake.calls.length === 1);
    assert.deepEqual(fake.calls[0]!.query, { mode: 'live' });
    assert.equal(fake.calls[0]!.headers['last-event-id'], undefined);
    live.close();

    const resume = openSessionStream({ api: fake.api, sessionId: 's1', startSeq: 42, onEvent: () => undefined });
    await until(() => fake.calls.length === 2);
    assert.deepEqual(fake.calls[1]!.query, {});
    assert.equal(fake.calls[1]!.headers['last-event-id'], '42');
    resume.close();
  });

  it('解析分片与多字节中文、跳过心跳、按 seq 去重、瞬态事件不推进进度', async () => {
    const s = controllableStream();
    const fake = createFakeApi({ 'GET /api/v1/sessions/{id}/events': () => s.response });
    const got: SessionEvent[] = [];
    const h = openSessionStream({ api: fake.api, sessionId: 's1', startSeq: 5, onEvent: (e) => got.push(e) });
    await until(() => fake.calls.length === 1);

    s.push(': ping\n\n');
    s.push(frame({ seq: 5, kind: 'message' })); // 已处理过，丢弃
    s.push(frame({ seq: 0, kind: 'message_delta', payload: { delta: 'a' } }, false));
    // 把“你好”的 UTF-8 字节拆成两块推送
    const bytes = enc.encode(frame({ seq: 6, kind: 'message', payload: { text: '你好' } }));
    const cut = bytes.indexOf(0xe4) + 1;
    s.pushBytes(bytes.slice(0, cut));
    await tick();
    s.pushBytes(bytes.slice(cut));
    s.push(frame({ seq: 6, kind: 'message' })); // 重复，丢弃

    await until(() => got.length === 2);
    await tick(20);
    assert.deepEqual(got.map((e) => [e.kind, e.seq]), [['message_delta', 0], ['message', 6]]);
    assert.deepEqual(got[1]!.payload, { text: '你好' });
    assert.equal(h.lastSeq, 6);
    h.close();
  });

  it('流结束后退避重连，重连前调用 onGap 并用新进度续传', async () => {
    const streams = [controllableStream(), controllableStream()];
    let i = 0;
    const fake = createFakeApi({ 'GET /api/v1/sessions/{id}/events': () => streams[i++]!.response });
    const states: SessionStreamState[] = [];
    let gaps = 0;
    const h = openSessionStream({
      api: fake.api,
      sessionId: 's1',
      startSeq: 3,
      onEvent: () => undefined,
      onState: (st) => states.push(st),
      onGap: async () => {
        gaps++;
        return 10;
      },
      sleep: async () => undefined,
    });
    await until(() => fake.calls.length === 1);
    streams[0]!.end();
    await until(() => fake.calls.length === 2);
    assert.equal(gaps, 1);
    assert.equal(fake.calls[1]!.headers['last-event-id'], '10');
    assert.ok(states.includes('reconnecting'));
    h.close();
  });

  it('心跳超时后主动重连', async () => {
    const streams = [controllableStream(), controllableStream()];
    let i = 0;
    const fake = createFakeApi({ 'GET /api/v1/sessions/{id}/events': () => streams[i++]!.response });
    const h = openSessionStream({
      api: fake.api,
      sessionId: 's1',
      startSeq: 1,
      onEvent: () => undefined,
      heartbeatTimeoutMs: 30,
      sleep: async () => undefined,
    });
    await until(() => fake.calls.length === 2);
    h.close();
  });

  for (const status of [401, 403, 404]) {
    it(`${status} 停止重连并上报`, async () => {
      const fake = createFakeApi({
        'GET /api/v1/sessions/{id}/events': () => fakeResponse(status, { code: 'x', message: 'stop' }),
      });
      let fatal: unknown;
      const states: SessionStreamState[] = [];
      openSessionStream({
        api: fake.api,
        sessionId: 's1',
        startSeq: 0,
        onEvent: () => undefined,
        onFatal: (e) => (fatal = e),
        onState: (st) => states.push(st),
        sleep: async () => undefined,
      });
      await until(() => fatal !== undefined);
      await tick(20);
      assert.equal(fake.calls.length, 1);
      assert.equal(states.at(-1), 'stopped');
    });
  }

  it('close() 后不再回调、不再重连', async () => {
    const s = controllableStream();
    const fake = createFakeApi({ 'GET /api/v1/sessions/{id}/events': () => s.response });
    const got: SessionEvent[] = [];
    const h = openSessionStream({
      api: fake.api,
      sessionId: 's1',
      startSeq: 0,
      onEvent: (e) => got.push(e),
      sleep: async () => undefined,
    });
    await until(() => fake.calls.length === 1);
    h.close();
    await tick(20);
    assert.equal(fake.calls.length, 1);
    assert.equal(got.length, 0);
  });
});
