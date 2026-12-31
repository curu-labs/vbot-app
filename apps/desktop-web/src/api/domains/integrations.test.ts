import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFakeApi } from '../testing.ts';
import * as integrationsApi from './integrations.ts';
import * as coderApi from './coder.ts';

describe('channel API helpers', () => {
  it('routes existing Feishu helpers through /api/v1/channels/{channel} with channel="feishu"', async () => {
    const channelStatus = {
      channel_id: 'feishu',
      adapter_ready: true,
      configured: true,
      external_user_id: 'ou_1',
      bound_open_id: 'ou_1',
      away: false,
      push_enabled: true,
      push_delay_sec: 180,
      updated_at_ms: 1,
      app_id: 'cli_123',
      has_secret: true,
    };
    const fake = createFakeApi({
      'GET /api/v1/channels/{channel}': () => channelStatus,
      'PUT /api/v1/channels/{channel}': () => channelStatus,
      'POST /api/v1/channels/{channel}/bind-code': () => ({
        channel_id: 'feishu',
        code: 'abc123',
        instruction: '绑定 abc123',
        expires_in_sec: 600,
      }),
      'PUT /api/v1/channels/{channel}/away': () => ({ ...channelStatus, away: true }),
      'PUT /api/v1/channels/{channel}/push-policy': () => ({ ...channelStatus, push_delay_sec: 60 }),
      'POST /api/v1/channels/{channel}/scan': () => ({ status: 'pending', qr_url: 'https://open.feishu.cn/qr' }),
      'GET /api/v1/channels/{channel}/scan/{flowID}': () => ({ status: 'connected', app_id: 'cli_123' }),
    });

    await integrationsApi.getFeishuChannelStatus(fake.api);
    await integrationsApi.configureFeishuChannel(fake.api, { app_id: 'cli_123', app_secret: 'sec' });
    await integrationsApi.generateFeishuBindCode(fake.api);
    await integrationsApi.setFeishuAwayMode(fake.api, true);
    await integrationsApi.setFeishuPushPolicy(fake.api, { push_delay_sec: 60 });
    await integrationsApi.startFeishuScan(fake.api);
    await integrationsApi.getFeishuScanStatus(fake.api, 'current');

    assert.equal(fake.calls.length, 7);
    assert.ok(fake.calls.every((c) => c.pathParams.channel === 'feishu'));
    assert.equal(fake.calls[6]?.pathParams.flowID, 'current');
  });

  it('supports listing channels and addressing arbitrary channel adapters', async () => {
    const fake = createFakeApi({
      'GET /api/v1/channels': () => ({ channels: [] }),
      'GET /api/v1/channels/{channel}': ({ pathParams }) => ({
        channel_id: pathParams.channel,
        adapter_ready: true,
        configured: false,
        external_user_id: '',
        away: false,
        push_enabled: true,
        push_delay_sec: 180,
        updated_at_ms: 1,
      }),
    });

    const list = await integrationsApi.listChannels(fake.api);
    assert.deepEqual(list, { channels: [] });
    const slack = await integrationsApi.getChannelStatus(fake.api, 'slack');
    assert.equal(slack.channel_id, 'slack');
    assert.equal(fake.calls[1]?.pathParams.channel, 'slack');
  });
});

describe('remote-task and legacy coder API helpers', () => {
  it('supports both /api/v1/remote-* and legacy /api/v1/coder + /api/v1/vcoder endpoints', async () => {
    const fake = createFakeApi({
      'GET /api/v1/remote-workspaces': () => ({ workspaces: [], engine_ready: true, vcoder_cloud_ready: true }),
      'GET /api/v1/remote-tasks': () => ({ tasks: [], engine_ready: true, vcoder_cloud_ready: true }),
      'GET /api/v1/coder/workspaces': () => ({ workspaces: [], engine_ready: true, vcoder_cloud_ready: true }),
      'GET /api/v1/vcoder/tasks': () => ({ tasks: [], engine_ready: true, vcoder_cloud_ready: true }),
    });

    await coderApi.listRemoteWorkspaces(fake.api, { bot_id: 'b1', engine: 'default' });
    await coderApi.listRemoteTasks(fake.api, { engine: 'default' });
    await coderApi.listCoderWorkspaces(fake.api, { bot_id: 'b1' });
    await coderApi.listVCoderTasks(fake.api);

    assert.deepEqual(
      fake.calls.map((c) => `${c.method} ${c.path}`),
      [
        'GET /api/v1/remote-workspaces',
        'GET /api/v1/remote-tasks',
        'GET /api/v1/coder/workspaces',
        'GET /api/v1/vcoder/tasks',
      ],
    );
  });
});
