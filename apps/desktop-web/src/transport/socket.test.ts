import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClientWsUrl, clientWsProtocols, RpcError } from './socket.ts';

test('ws url carries no credentials', () => {
  assert.equal(buildClientWsUrl('http://127.0.0.1:8787/'), 'ws://127.0.0.1:8787/ws/client');
  assert.equal(buildClientWsUrl('https://vbot.example.com'), 'wss://vbot.example.com/ws/client');
  assert.equal(buildClientWsUrl('wss://vbot.example.com/ws/client'), 'wss://vbot.example.com/ws/client');
});

test('jwt travels as a subprotocol', () => {
  assert.deepEqual(clientWsProtocols(' a.b-c_d.e '), ['vbot.v2', 'vbot.jwt.a.b-c_d.e']);
  assert.deepEqual(clientWsProtocols(''), ['vbot.v2']);
});

test('rpc errors keep their code', () => {
  const e = new RpcError('session.fork', -32601, 'session.fork');
  assert.equal(e.code, -32601);
  assert.ok(e.isMethodNotFound);
});
