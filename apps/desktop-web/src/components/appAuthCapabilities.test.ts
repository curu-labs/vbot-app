import assert from 'node:assert/strict';
import test from 'node:test';
import { isLikelyReadyEndpoint, resolveAppAuthCapabilities } from './appAuthCapabilities.ts';

test('isLikelyReadyEndpoint rejects placeholders and bare container hostnames', () => {
  assert.equal(isLikelyReadyEndpoint('https://coder.example.com'), false);
  assert.equal(isLikelyReadyEndpoint('https://rancher.example.com/mcp'), false);
  assert.equal(isLikelyReadyEndpoint('http://jira-mcp/mcp'), false);
  assert.equal(isLikelyReadyEndpoint(''), false);

  assert.equal(isLikelyReadyEndpoint('https://api.githubcopilot.com/mcp/'), true);
  assert.equal(isLikelyReadyEndpoint('https://mcp.atlassian.com/v1/mcp'), true);
  assert.equal(isLikelyReadyEndpoint('http://localhost:8080/mcp'), true);
  assert.equal(isLikelyReadyEndpoint('http://10.0.1.5:8080/mcp'), true);
});

test('resolveAppAuthCapabilities selects one-click MCP OAuth for SaaS MCP apps', () => {
  const caps = resolveAppAuthCapabilities({
    slug: 'github',
    kind: 'mcp_http',
    auth_type: 'oauth',
    endpoint_url: 'https://api.githubcopilot.com/mcp/',
    endpoint_ready: true,
    auth_ready: true,
    supports_device_flow: true,
  });
  assert.equal(caps.mode, 'one_click_oauth');
  assert.equal(caps.isMcpOAuth, true);
  assert.equal(caps.canOneClickOAuth, true);
  assert.equal(caps.hideEndpointByDefault, true);
  assert.equal(caps.supportsDevice, true);
});

test('resolveAppAuthCapabilities separates admin-configured OAuth from unconfigured OAuth', () => {
  const adminConfigured = resolveAppAuthCapabilities({
    slug: 'feishu',
    kind: 'mcp_http',
    auth_type: 'oauth',
    endpoint_url: 'https://mcp.feishu.cn/mcp',
    oauth_authorize_url: 'https://accounts.feishu.cn/open-apis/authen/v1/authorize',
    oauth_token_url: 'https://open.feishu.cn/open-apis/authen/v2/oauth/token',
    endpoint_ready: true,
    oauth_client_id: 'cli_corp',
    needs_user_client: false,
    auth_ready: true,
  });
  assert.equal(adminConfigured.mode, 'one_click_oauth');
  assert.equal(adminConfigured.isStaticOAuth, true);
  assert.equal(adminConfigured.hideEndpointByDefault, true);

  const unconfigured = resolveAppAuthCapabilities({
    slug: 'feishu',
    kind: 'mcp_http',
    auth_type: 'oauth',
    endpoint_url: 'https://mcp.feishu.cn/mcp',
    oauth_authorize_url: 'https://accounts.feishu.cn/open-apis/authen/v1/authorize',
    oauth_token_url: 'https://open.feishu.cn/open-apis/authen/v2/oauth/token',
    endpoint_ready: true,
    needs_user_client: true,
  });
  assert.equal(unconfigured.mode, 'oauth_user_client');
  assert.equal(unconfigured.hideEndpointByDefault, true);
});

test('resolveAppAuthCapabilities selects one-click device flow when declared in catalog', () => {
  const ready = resolveAppAuthCapabilities({
    slug: 'github',
    kind: 'mcp_http',
    auth_type: 'token',
    endpoint_url: 'https://api.githubcopilot.com/mcp/',
    endpoint_ready: true,
    supports_device_flow: true,
    auth_ready: true,
  });
  assert.equal(ready.mode, 'one_click_device');
  assert.equal(ready.canOneClickDevice, true);
  assert.equal(ready.hideEndpointByDefault, true);

  const noClient = resolveAppAuthCapabilities({
    slug: 'github',
    kind: 'mcp_http',
    auth_type: 'token',
    endpoint_url: 'https://api.githubcopilot.com/mcp/',
    endpoint_ready: true,
    supports_device_flow: true,
    auth_ready: false,
  });
  assert.equal(noClient.mode, 'guided_pat');
  assert.equal(noClient.hideEndpointByDefault, true);
});

test('resolveAppAuthCapabilities recognizes platform-shared MCP and placeholder fallbacks', () => {
  const shared = resolveAppAuthCapabilities({
    slug: 'tavily-search',
    kind: 'mcp_http',
    auth_type: 'token',
    scope: 'platform',
    endpoint_url: 'https://mcp.tavily.com/mcp/',
    endpoint_ready: true,
    auth_ready: true,
  });
  assert.equal(shared.isPlatformShared, true);

  const rancher = resolveAppAuthCapabilities({
    slug: 'rancher',
    auth_type: 'token',
    endpoint_url: 'https://rancher.example.com/mcp',
    endpoint_ready: false,
  });
  assert.equal(rancher.mode, 'manual');
  assert.equal(rancher.hideEndpointByDefault, false);
});
