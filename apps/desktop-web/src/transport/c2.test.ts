// Checks the C2 wire shapes against the contract's golden vectors.
// Run: node --test src/transport/c2.test.ts
// VBOT_C2_GOLDEN overrides the vectors path (default: the sibling vbot-controld checkout).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { C2_SHAPES, C2_VERSION, shapeErrors, type ShapeSpec } from './c2.ts';

const goldenPath =
  process.env.VBOT_C2_GOLDEN ??
  fileURLToPath(new URL('../../../../../vbot-controld/api/golden_vectors.json', import.meta.url));

interface Golden {
  contract: string;
  version: string;
  rpc_examples: Record<string, { method?: string; params?: unknown; result?: unknown }>;
  event_examples: Record<string, { method: string; params: { kind: string; payload: unknown } }>;
}

const golden = JSON.parse(readFileSync(goldenPath, 'utf8')) as Golden;

const rpcByExample: Record<string, { method: keyof typeof C2_SHAPES.rpc; part: 'params' | 'result' }> = {
  turn_submit_request: { method: 'turn.submit', part: 'params' },
  turn_submit_response: { method: 'turn.submit', part: 'result' },
  session_history_response: { method: 'session.history', part: 'result' },
  session_stream_response: { method: 'session.stream', part: 'result' },
  takeover_acquire_response: { method: 'takeover.acquire', part: 'result' },
  device_set_grant_request: { method: 'device.set_grant', part: 'params' },
  device_set_grant_response: { method: 'device.set_grant', part: 'result' },
  approval_respond_request: { method: 'approval.respond', part: 'params' },
  question_respond_request: { method: 'question.respond', part: 'params' },
  takeover_release_request: { method: 'takeover.release', part: 'params' },
};

test('golden vectors are the C2 version this client implements', () => {
  assert.equal(golden.contract, 'vbot-client-api-c2');
  assert.equal(golden.version, C2_VERSION);
});

test('every golden RPC example matches its shape', () => {
  for (const [name, frame] of Object.entries(golden.rpc_examples)) {
    const ref = rpcByExample[name];
    assert.ok(ref, `golden rpc example ${name} has no TS shape`);
    const shapes = C2_SHAPES.rpc[ref.method] as Partial<Record<'params' | 'result', ShapeSpec>>;
    const shape = shapes[ref.part];
    assert.ok(shape, `${ref.method} has no ${ref.part} shape`);
    if (ref.part === 'params') assert.equal(frame.method, ref.method, name);
    assert.deepEqual(shapeErrors(frame[ref.part], shape), [], name);
  }
});

test('every golden event example matches its payload shape', () => {
  for (const [name, frame] of Object.entries(golden.event_examples)) {
    assert.equal(frame.method, 'session.event', name);
    const shape = (C2_SHAPES.events as Record<string, ShapeSpec>)[frame.params.kind];
    assert.ok(shape, `golden event ${name} (${frame.params.kind}) has no TS shape`);
    assert.deepEqual(shapeErrors(frame.params.payload, shape), [], name);
  }
});

test('shapeErrors reports unknown and missing keys', () => {
  const shape = C2_SHAPES.events.message_delta;
  assert.deepEqual(shapeErrors({ message_id: 'm', delta: 'd' }, shape), []);
  assert.deepEqual(shapeErrors({ message_id: 'm', text: 'd' }, shape), ['$.text: not in the contract', '$.delta: required']);
});
