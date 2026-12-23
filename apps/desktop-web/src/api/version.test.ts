import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fakeResponse, createFakeApi } from './testing.ts';
import { compareContractVersion, negotiateVersion } from './version.ts';
import { CONTRACT_VERSION } from './generated/contract.ts';

describe('compareContractVersion', () => {
  it('低于下限为不兼容', () => {
    assert.equal(compareContractVersion('3.0.0', '3.1.0').kind, 'incompatible');
    assert.equal(compareContractVersion('3.0.3', '3.0.4').kind, 'incompatible');
    assert.equal(compareContractVersion('2.9.0', '3.0.0').kind, 'incompatible');
  });
  it('等于或高于下限且未设上限为兼容', () => {
    assert.equal(compareContractVersion('3.1.0', '3.1.0').kind, 'compatible');
    assert.equal(compareContractVersion('4.0.0', '3.0.0').kind, 'compatible');
  });
  it('允许 v 前缀', () => assert.equal(compareContractVersion('3.0.0', 'v3.0.0').kind, 'compatible'));
  it('缺失或非法时跳过检查', () => {
    assert.equal(compareContractVersion('3.0.0', undefined).kind, 'unknown');
    assert.equal(compareContractVersion('3.0.0', 'dev').kind, 'unknown');
  });
});

describe('max_client_contract', () => {
  it('高于上限为 client_too_new', () => {
    assert.deepEqual(compareContractVersion('3.2.0', '3.0.0', '3.1.0'), { kind: 'client_too_new', client: '3.2.0', maxClient: '3.1.0' });
  });
  it('等于或低于上限为兼容', () => {
    assert.equal(compareContractVersion('3.1.0', '3.0.0', '3.1.0').kind, 'compatible');
    assert.equal(compareContractVersion('3.0.5', '3.0.0', '3.1.0').kind, 'compatible');
  });
  it('只有上限也能判定', () => {
    assert.equal(compareContractVersion('3.2.0', undefined, '3.1.0').kind, 'client_too_new');
    assert.equal(compareContractVersion('3.0.0', undefined, '3.1.0').kind, 'compatible');
  });
  it('低于下限优先判 incompatible', () => {
    assert.equal(compareContractVersion('2.0.0', '3.0.0', '2.5.0').kind, 'incompatible');
  });
  it('上限非法时忽略', () => {
    assert.equal(compareContractVersion('3.2.0', '3.0.0', 'x').kind, 'compatible');
  });
});

describe('negotiateVersion', () => {
  it('读取 /auth/config 的 min_client_contract', async () => {
    const { api } = createFakeApi({ 'GET /auth/config': () => ({ min_client_contract: '99.0.0' }) });
    const v = await negotiateVersion(api);
    assert.deepEqual(v, { kind: 'incompatible', client: CONTRACT_VERSION, minClient: '99.0.0' });
  });
  it('读取 /auth/config 的 max_client_contract', async () => {
    const { api } = createFakeApi({ 'GET /auth/config': () => ({ min_client_contract: '3.0.0', max_client_contract: '0.0.1' }) });
    const v = await negotiateVersion(api);
    assert.deepEqual(v, { kind: 'client_too_new', client: CONTRACT_VERSION, maxClient: '0.0.1' });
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
