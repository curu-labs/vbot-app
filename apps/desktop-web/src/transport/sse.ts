/**
 * Reads `GET /api/v1/sessions/:id/events` (C2 v3 SSE) with `fetch`: `EventSource`
 * cannot send the `Authorization` header.
 */
import type { SessionEventFrame } from './c2.ts';
import { errorFromResponse } from './socket.ts';

export interface SseStreamOptions {
  fetchImpl: typeof fetch;
  baseUrl: string;
  authToken: string;
  sessionId: string;
  /** Last persistent seq already applied; 0 starts at the live tail. */
  afterSeq: number;
  signal: AbortSignal;
  /** The response headers arrived (the server flushes them on connect). */
  onOpen?: () => void;
  onEvent: (event: SessionEventFrame, eventId?: string) => void;
}

/**
 * Resolves when the stream ends or `signal` aborts; rejects on a non-2xx answer
 * (an `RpcError`) or a network failure.
 */
export async function streamSessionEvents(o: SseStreamOptions): Promise<void> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  const token = o.authToken.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  // Never send a "latest" sentinel as a seq: `mode=live` is the tail.
  if (o.afterSeq > 0) headers['Last-Event-ID'] = String(o.afterSeq);
  const url = `${o.baseUrl}/api/v1/sessions/${encodeURIComponent(o.sessionId)}/events${o.afterSeq > 0 ? '' : '?mode=live'}`;

  try {
    const res = await o.fetchImpl(url, { headers, signal: o.signal });
    if (!res.ok) throw await errorFromResponse('session.events', res);
    if (!res.body) throw new Error('streaming unsupported');
    o.onOpen?.();

    const decoder = new TextDecoder('utf-8');
    const reader = res.body.getReader();
    let buffer = '';
    let id: string | undefined;
    let event = '';
    let data: string[] = [];

    const dispatch = () => {
      const type = event || 'message';
      const payload = data.join('\n');
      const eventId = id;
      id = undefined; // only persistent frames carry an id; do not leak it onto the next one
      event = '';
      data = [];
      if (!payload || (type !== 'session.event' && type !== 'message')) return;
      try {
        o.onEvent(JSON.parse(payload) as SessionEventFrame, eventId);
      } catch (err) {
        if (!(err instanceof SyntaxError)) throw err;
      }
    };
    const line = (text: string) => {
      if (text === '') return dispatch();
      if (text.startsWith(':')) return; // comment, e.g. the `: ping` heartbeat
      const i = text.indexOf(':');
      const field = i < 0 ? text : text.slice(0, i);
      const value = i < 0 ? '' : text.slice(i + 1).replace(/^ /, '');
      if (field === 'data') data.push(value);
      else if (field === 'event') event = value;
      else if (field === 'id') id = value;
    };

    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split(/\r\n|\n|\r/);
      buffer = lines.pop() ?? '';
      lines.forEach(line);
      if (done) break;
    }
  } catch (err) {
    if (!o.signal.aborted) throw err;
  }
}
