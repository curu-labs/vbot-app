// 用契约的 golden vectors 校验客户端消费的数据形状（C2 v3：REST 示例 + SSE 事件示例）。
// 运行：node --experimental-strip-types --test src/transport/c2.test.ts
// VBOT_C2_GOLDEN 可覆盖向量文件路径（默认取同级的 vbot-controld 检出）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONTRACT_VERSION } from '../api/generated/contract.ts';
import { C2_SHAPES, shapeErrors, type ShapeSpec } from './c2.ts';

const goldenPath =
  process.env.VBOT_C2_GOLDEN ??
  fileURLToPath(new URL('../../../../../vbot-controld/api/golden_vectors.json', import.meta.url));

interface Golden {
  contract: string;
  version: string;
  /** 请求示例带 method/path/body；响应示例带 status/body。 */
  rest_examples: Record<string, { method?: string; path?: string; status?: number; body?: unknown }>;
  sse_event_examples: Record<string, { event: string; data: { kind: string; payload: unknown } }>;
}

const golden = JSON.parse(readFileSync(goldenPath, 'utf8')) as Golden;

/**
 * REST 示例 → 客户端形状：params 对应请求体，result 对应响应体；请求示例同时校验路由。
 * pathField：v3 中改由路径携带的标识字段，校验请求体时从形状中剔除。
 */
const restByExample: Record<string, {
  shape: keyof typeof C2_SHAPES.rpc;
  part: 'params' | 'result';
  route?: string;
  pathField?: string;
}> = {
  turn_submit_request: { shape: 'turn.submit', part: 'params', route: 'POST /api/v1/sessions/{id}/turns', pathField: 'session_id' },
  turn_submit_response: { shape: 'turn.submit', part: 'result' },
  session_history_response: { shape: 'session.history', part: 'result' },
  session_stream_response: { shape: 'session.stream', part: 'result' },
  takeover_acquire_response: { shape: 'takeover.acquire', part: 'result' },
  device_set_grant_request: { shape: 'device.set_grant', part: 'params', route: 'PUT /api/v1/devices/{runnerID}/grant', pathField: 'runner_id' },
  device_set_grant_response: { shape: 'device.set_grant', part: 'result' },
  approval_respond_request: { shape: 'approval.respond', part: 'params', route: 'POST /api/v1/actions/{actionID}/approve', pathField: 'action_id' },
  question_respond_request: { shape: 'question.respond', part: 'params', route: 'POST /api/v1/actions/{actionID}/answer', pathField: 'action_id' },
  takeover_release_request: { shape: 'takeover.release', part: 'params', route: 'POST /api/v1/bots/{botID}/takeover/release', pathField: 'bot_id' },
};

/** 具体路径与契约模板比较：每个 {param} 匹配一个路径段。 */
function matchesRoute(example: { method?: string; path?: string }, route: string): boolean {
  const [method, template] = route.split(' ') as [string, string];
  const pattern = new RegExp(`^${template.replace(/\{[^}]+\}/g, '[^/]+')}$`);
  return example.method === method && pattern.test(example.path ?? '');
}

test('golden vectors 与客户端生成所用的契约版本一致', () => {
  assert.equal(golden.contract, 'vbot-client-api-c2');
  assert.equal(golden.version, CONTRACT_VERSION);
});

test('每个 REST 示例都符合客户端的形状', () => {
  for (const [name, example] of Object.entries(golden.rest_examples)) {
    const ref = restByExample[name];
    assert.ok(ref, `REST 示例 ${name} 没有对应的客户端形状`);
    const shape = (C2_SHAPES.rpc[ref.shape] as Partial<Record<'params' | 'result', ShapeSpec>>)[ref.part];
    assert.ok(shape, `${ref.shape} 缺少 ${ref.part} 形状`);
    if (ref.route) assert.ok(matchesRoute(example, ref.route), `${name} 的路由应为 ${ref.route}`);
    else assert.equal(example.status, 200, name);
    const { [ref.pathField ?? '']: _inPath, ...bodyShape } = shape;
    assert.deepEqual(shapeErrors(example.body, bodyShape), [], name);
  }
});

test('每个 SSE 事件示例都符合其载荷形状', () => {
  for (const [name, frame] of Object.entries(golden.sse_event_examples)) {
    assert.equal(frame.event, 'session.event', name);
    const shape = (C2_SHAPES.events as Record<string, ShapeSpec>)[frame.data.kind];
    assert.ok(shape, `SSE 事件 ${name}（${frame.data.kind}）没有对应的客户端形状`);
    assert.deepEqual(shapeErrors(frame.data.payload, shape), [], name);
  }
});
