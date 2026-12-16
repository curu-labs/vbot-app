// Checks the C2 wire shapes and REST routes against the contract's golden vectors.
// Run: node --test src/transport/c2.test.ts
// VBOT_C2_GOLDEN overrides the vectors path (default: the sibling vbot-controld checkout).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { C2_SHAPES, C2_VERSION, shapeErrors, type ShapeSpec } from './c2.ts';
import { resolveRestRequest } from './restRoutes.ts';

const goldenPath =
  process.env.VBOT_C2_GOLDEN ??
  fileURLToPath(new URL('../../../../../vbot-controld/api/golden_vectors.json', import.meta.url));

interface Golden {
  contract: string;
  version: string;
  rest_examples: Record<string, { method?: string; path?: string; status?: number; body?: unknown }>;
  sse_event_examples: Record<string, { event: string; data: { kind: string; payload: unknown } }>;
}

const golden = JSON.parse(readFileSync(goldenPath, 'utf8')) as Golden;

type Ref = { method: keyof typeof C2_SHAPES.rest; part: 'params' | 'result'; pathParams?: Record<string, string> };
const restByExample: Record<string, Ref> = {
  turn_submit_request: { method: 'turn.submit', part: 'params', pathParams: { session_id: 'sess_chief_01' } },
  turn_submit_response: { method: 'turn.submit', part: 'result' },
  session_history_response: { method: 'session.history', part: 'result' },
  session_stream_response: { method: 'session.stream', part: 'result' },
  takeover_acquire_response: { method: 'takeover.acquire', part: 'result' },
  device_set_grant_request: { method: 'device.set_grant', part: 'params', pathParams: { runner_id: 'desktop:user_01:macbook' } },
  device_set_grant_response: { method: 'device.set_grant', part: 'result' },
  approval_respond_request: { method: 'approval.respond', part: 'params', pathParams: { action_id: 'act_appr_01' } },
  question_respond_request: { method: 'question.respond', part: 'params', pathParams: { action_id: 'act_q_01' } },
  takeover_release_request: { method: 'takeover.release', part: 'params', pathParams: { bot_id: 'bot_chief_01' } },
};

test('golden vectors are the C2 version this client implements', () => {
  assert.equal(golden.contract, 'vbot-client-api-c2');
  assert.equal(golden.version, C2_VERSION);
});

test('every golden REST example matches its shape', () => {
  for (const [name, frame] of Object.entries(golden.rest_examples)) {
    const ref = restByExample[name];
    assert.ok(ref, `golden rest example ${name} has no TS shape`);
    const shapes = C2_SHAPES.rest[ref.method] as Partial<Record<'params' | 'result', ShapeSpec>>;
    const shape = shapes[ref.part];
    assert.ok(shape, `${ref.method} has no ${ref.part} shape`);
    assert.deepEqual(shapeErrors(frame.body, shape), [], name);
  }
});

test('every golden REST request is what resolveRestRequest produces', () => {
  for (const [name, frame] of Object.entries(golden.rest_examples)) {
    if (!frame.method) continue;
    const ref = restByExample[name];
    const spec = resolveRestRequest(ref.method, { ...ref.pathParams, ...(frame.body as Record<string, unknown>) });
    assert.equal(spec.httpMethod, frame.method, name);
    // Path segments are URL-encoded (`:` becomes %3A); the server decodes them.
    assert.equal(decodeURIComponent(spec.path), frame.path, name);
    assert.deepEqual(spec.body, frame.body, name);
  }
});

test('every golden SSE event example matches its payload shape', () => {
  for (const [name, frame] of Object.entries(golden.sse_event_examples)) {
    assert.equal(frame.event, 'session.event', name);
    const shape = (C2_SHAPES.events as Record<string, ShapeSpec>)[frame.data.kind];
    assert.ok(shape, `golden event ${name} (${frame.data.kind}) has no TS shape`);
    assert.deepEqual(shapeErrors(frame.data.payload, shape), [], name);
  }
});

test('shapeErrors reports unknown and missing keys', () => {
  const shape = C2_SHAPES.events.message_delta;
  assert.deepEqual(shapeErrors({ message_id: 'm', delta: 'd' }, shape), []);
  assert.deepEqual(shapeErrors({ message_id: 'm', text: 'd' }, shape), ['$.text: not in the contract', '$.delta: required']);
});
