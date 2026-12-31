import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFakeApi } from '../testing.ts';
import * as integrationsApi from './integrations.ts';
import * as coderApi from './coder.ts';

describe('channel API helpers', () => {
  it('calls generic /api/v1/channels and /api/v1/channels/{channel}/* including onboarding endpoints', async () => {
    const channelStatus = {
      channel_id: 'feishu',
      adapter_ready: true,
      configured: true,
      install_id: 'cli_123',
      external_user_id: 'ou_1',
      away: false,
      push_enabled: true,
      push_delay_sec: 180,
      updated_at_ms: 1,
    };
    const fake = createFakeApi({
      'GET /api/v1/channels': () => ({ channels: [channelStatus] }),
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
      'POST /api/v1/channels/{channel}/onboarding/start': () => ({
        flow_id: 'flow_1',
        status: 'pending',
        qr_url: 'https://open.feishu.cn/qr',
      }),
      'GET /api/v1/channels/{channel}/onboarding/{flowID}': () => ({
        flow_id: 'flow_1',
        status: 'connected',
        install_id: 'cli_123',
      }),
    });

    const list = await integrationsApi.listChannels(fake.api);
    assert.equal(list.channels.length, 1);
    await integrationsApi.getChannelStatus(fake.api, 'feishu');
    await integrationsApi.configureChannel(fake.api, 'feishu', { app_id: 'cli_123', app_secret: 'sec' });
    await integrationsApi.generateChannelBindCode(fake.api, 'feishu');
    await integrationsApi.setChannelAwayMode(fake.api, 'feishu', true);
    await integrationsApi.setChannelPushPolicy(fake.api, 'feishu', { push_delay_sec: 60 });
    await integrationsApi.startChannelOnboarding(fake.api, 'feishu');
    await integrationsApi.getChannelOnboardingStatus(fake.api, 'feishu', 'flow_1');

    assert.equal(fake.calls.length, 8);
    assert.deepEqual(
      fake.calls.map((c) => `${c.method} ${c.path}`),
      [
        'GET /api/v1/channels',
        'GET /api/v1/channels/{channel}',
        'PUT /api/v1/channels/{channel}',
        'POST /api/v1/channels/{channel}/bind-code',
        'PUT /api/v1/channels/{channel}/away',
        'PUT /api/v1/channels/{channel}/push-policy',
        'POST /api/v1/channels/{channel}/onboarding/start',
        'GET /api/v1/channels/{channel}/onboarding/{flowID}',
      ],
    );
    assert.ok(fake.calls.slice(1).every((c) => c.pathParams.channel === 'feishu'));
    assert.equal(fake.calls[7]?.pathParams.flowID, 'flow_1');
  });

  it('addresses arbitrary channel adapters by slug', async () => {
    const fake = createFakeApi({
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

    const slack = await integrationsApi.getChannelStatus(fake.api, 'slack');
    assert.equal(slack.channel_id, 'slack');
    assert.equal(fake.calls[0]?.pathParams.channel, 'slack');
  });
});

describe('remote-task API helpers', () => {
  it('uses /api/v1/remote-workspaces* and /api/v1/remote-tasks* with engine_ready', async () => {
    const fake = createFakeApi({
      'GET /api/v1/remote-workspaces': () => ({ workspaces: [], engine_ready: true }),
      'POST /api/v1/remote-workspaces/{id}/wake': () => ({
        workspace: { id: 'w1', name: 'dev', owner_name: 'alice', status: 'running', runner_online: true },
        woke_from_sleep: true,
      }),
      'GET /api/v1/remote-tasks': () => ({ tasks: [], engine_ready: true }),
      'GET /api/v1/remote-tasks/{id}': () => ({
        task: { task_id: 't1', user_id: 'u1', status: 'running' },
      }),
      'POST /api/v1/remote-tasks/{id}/approve': () => ({ ok: true }),
      'POST /api/v1/remote-tasks/{id}/cancel': () => ({ ok: true }),
    });

    const ws = await coderApi.listRemoteWorkspaces(fake.api, { bot_id: 'b1', engine: 'default' });
    assert.equal(ws.engine_ready, true);
    await coderApi.wakeRemoteWorkspace(fake.api, 'dev', { bot_id: 'b1' });
    const tasks = await coderApi.listRemoteTasks(fake.api, { engine: 'default' });
    assert.equal(tasks.engine_ready, true);
    await coderApi.getRemoteTask(fake.api, 't1');
    await coderApi.approveRemoteTask(fake.api, 't1', { gate_id: 'g1', decision: 'allow_once' });
    await coderApi.cancelRemoteTask(fake.api, 't1');

    assert.deepEqual(
      fake.calls.map((c) => `${c.method} ${c.path}`),
      [
        'GET /api/v1/remote-workspaces',
        'POST /api/v1/remote-workspaces/{id}/wake',
        'GET /api/v1/remote-tasks',
        'GET /api/v1/remote-tasks/{id}',
        'POST /api/v1/remote-tasks/{id}/approve',
        'POST /api/v1/remote-tasks/{id}/cancel',
      ],
    );
  });
});
