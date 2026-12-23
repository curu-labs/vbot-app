import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fakeResponse, createFakeApi } from './testing.ts';
import { compareContractVersion, negotiateVersion } from './version.ts';
import { CONTRACT_VERSION } from './generated/contract.ts';

describe('compareContractVersion', () => {
  it('相同版本', () => assert.equal(compareContractVersion('3.0.0', '3.0.4').kind, 'compatible'));
  it('主版本不同即不兼容', () => {
    assert.equal(compareContractVersion('3.0.0', '4.0.0').kind, 'incompatible');
    assert.equal(compareContractVersion('3.2.0', '2.9.0').kind, 'incompatible');
  });
  it('服务端次版本更高', () => assert.equal(compareContractVersion('3.0.0', '3.1.0').kind, 'server_newer'));
  it('服务端次版本更低', () => assert.equal(compareContractVersion('3.2.0', '3.1.9').kind, 'server_older'));
  it('允许 v 前缀', () => assert.equal(compareContractVersion('3.0.0', 'v3.0.0').kind, 'compatible'));
  it('缺失或非法时跳过检查', () => {
    assert.equal(compareContractVersion('3.0.0', undefined).kind, 'unknown');
    assert.equal(compareContractVersion('3.0.0', 'dev').kind, 'unknown');
  });
});

describe('negotiateVersion', () => {
  it('读取 /auth/config 的 c2_version', async () => {
    const { api } = createFakeApi({ 'GET /auth/config': () => ({ c2_version: '4.0.0' }) });
    const v = await negotiateVersion(api);
    assert.deepEqual(v, { kind: 'incompatible', client: CONTRACT_VERSION, server: '4.0.0' });
  });
  it('服务端未提供字段时为 unknown', async () => {
    const { api } = createFakeApi({ 'GET /auth/config': () => ({ sso_enabled: false }) });
    assert.equal((await negotiateVersion(api)).kind, 'unknown');
  });
  it('请求失败时为 unknown，不阻塞', async () => {
    const { api } = createFakeApi({ 'GET /auth/config': () => fakeResponse(500, { code: 'internal_error', message: 'x' }) });
    assert.equal((await negotiateVersion(api)).kind, 'unknown');
  });
});
