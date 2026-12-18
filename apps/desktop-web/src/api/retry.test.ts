import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backoffMs, MAX_RETRIES, parseRetryAfter, shouldRetry, type AttemptOutcome } from './retry.ts';

describe('shouldRetry', () => {
  const cases: Array<[string, AttemptOutcome, { method: string; retryable: boolean; attempt: number }, boolean]> = [
    ['策略关闭重试', { kind: 'network' }, { method: 'GET', retryable: false, attempt: 0 }, false],
    ['已达最大次数', { kind: 'network' }, { method: 'GET', retryable: true, attempt: MAX_RETRIES }, false],
    ['用户取消', { kind: 'aborted' }, { method: 'GET', retryable: true, attempt: 0 }, false],
    ['网络错误', { kind: 'network' }, { method: 'POST', retryable: true, attempt: 0 }, true],
    ['GET 超时', { kind: 'timeout' }, { method: 'GET', retryable: true, attempt: 1 }, true],
    ['POST 超时', { kind: 'timeout' }, { method: 'POST', retryable: true, attempt: 0 }, false],
    ['502', { kind: 'status', status: 502 }, { method: 'GET', retryable: true, attempt: 0 }, true],
    ['503', { kind: 'status', status: 503 }, { method: 'GET', retryable: true, attempt: 0 }, true],
    ['504', { kind: 'status', status: 504 }, { method: 'GET', retryable: true, attempt: 0 }, true],
    ['500', { kind: 'status', status: 500 }, { method: 'GET', retryable: true, attempt: 0 }, false],
    ['401', { kind: 'status', status: 401 }, { method: 'GET', retryable: true, attempt: 0 }, false],
    ['409', { kind: 'status', status: 409 }, { method: 'GET', retryable: true, attempt: 0 }, false],
    ['200', { kind: 'status', status: 200 }, { method: 'GET', retryable: true, attempt: 0 }, false],
  ];
  for (const [name, outcome, ctx, expected] of cases) {
    it(name, () => assert.equal(shouldRetry(outcome, ctx), expected));
  }
});

describe('parseRetryAfter', () => {
  it('秒数', () => assert.equal(parseRetryAfter('3'), 3000));
  it('HTTP 日期', () => {
    const now = Date.parse('2026-12-17T00:00:00Z');
    assert.equal(parseRetryAfter('Thu, 17 Dec 2026 00:00:05 GMT', now), 5000);
  });
  it('无效值', () => {
    assert.equal(parseRetryAfter('abc'), undefined);
    assert.equal(parseRetryAfter(null), undefined);
  });
});

describe('backoffMs', () => {
  it('指数增长并带 ±25% 抖动', () => {
    assert.equal(backoffMs(0, undefined, () => 0.5), 500);
    assert.equal(backoffMs(1, undefined, () => 0.5), 1500);
    assert.equal(backoffMs(0, undefined, () => 0), 375);
    assert.equal(backoffMs(0, undefined, () => 1), 625);
  });
  it('封顶 5 秒', () => assert.equal(backoffMs(10, undefined, () => 0.5), 5000));
  it('优先 Retry-After，且最多 10 秒', () => {
    assert.equal(backoffMs(0, 2000), 2000);
    assert.equal(backoffMs(0, 60_000), 10_000);
  });
});
