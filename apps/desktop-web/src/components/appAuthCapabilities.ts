/**
 * Shared authentication capability resolver and OAuth callback watcher for catalog apps.
 *
 * Separates enterprise admin configuration from end-user zero-friction authentication:
 * - Tier 1: One-click OAuth / MCP OAuth 2.1 / pre-configured GitHub Device Flow (0 manual fields)
 * - Tier 2: Guided 2-step PAT flow (endpoint hidden behind Advanced Options when ready)
 * - Tier 3: Static OAuth awaiting admin or user Client ID/Secret
 * - Tier 4: Manual endpoint + credential form when endpoint is still a hub placeholder
 */
import type { ApiClient } from '../api/client.ts';
import { integrationsApi } from '../api/domains/index.ts';
import type { components } from '../api/types.ts';

type CatalogApp = components['schemas']['CatalogApp'];

export type AppAuthMode =
  | 'one_click_oauth'
  | 'one_click_device'
  | 'one_click_none'
  | 'oauth_user_client'
  | 'guided_pat'
  | 'manual';

export interface AppAuthCapabilities {
  mode: AppAuthMode;
  endpointReady: boolean;
  isPlatformShared: boolean;
  isMcpOAuth: boolean;
  isStaticOAuth: boolean;
  isOAuth: boolean;
  needsUserClient: boolean;
  supportsDevice: boolean;
  canOneClickOAuth: boolean;
  canOneClickDevice: boolean;
  hideEndpointByDefault: boolean;
}

export function isLikelyReadyEndpoint(raw?: string): boolean {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (!host) return false;
    if (
      host === 'example.com' ||
      host.endsWith('.example.com') ||
      host.endsWith('.invalid') ||
      host.endsWith('.test')
    ) {
      return false;
    }
    if (!host.includes('.') && host !== 'localhost' && !/^[\d:.]+$/.test(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function resolveAppAuthCapabilities(app: Partial<CatalogApp> & { slug?: string }): AppAuthCapabilities {
  const authType = app.auth_type ?? 'token';
  const isPlatformShared = app.scope === 'platform';
  const hasStaticOAuth = Boolean(
    app.oauth_authorize_url || app.oauth_token_url || app.oauth_authorize_path || app.oauth_token_path,
  );
  const isMcpOAuth = authType === 'oauth' && (!app.kind || app.kind === 'mcp_http') && !hasStaticOAuth;
  const isStaticOAuth = authType === 'oauth' && !isMcpOAuth;
  const isOAuth = authType === 'oauth';
  const endpointReady = app.endpoint_ready ?? isLikelyReadyEndpoint(app.endpoint_url);
  const needsUserClient = isStaticOAuth && (app.needs_user_client ?? !app.oauth_client_id);
  const supportsDevice = Boolean(app.supports_device_flow || app.device_flow?.device_code_url);
  const canOneClickOAuth = endpointReady && (isMcpOAuth || (isStaticOAuth && !needsUserClient));
  const hasPreconfiguredDeviceClient = Boolean(app.oauth_client_id) || Boolean(app.auth_ready && !canOneClickOAuth);
  const canOneClickDevice = supportsDevice && endpointReady && hasPreconfiguredDeviceClient;

  let mode: AppAuthMode;
  if (canOneClickOAuth) {
    mode = 'one_click_oauth';
  } else if (authType === 'none' && endpointReady) {
    mode = 'one_click_none';
  } else if (canOneClickDevice) {
    mode = 'one_click_device';
  } else if (isStaticOAuth && needsUserClient) {
    mode = 'oauth_user_client';
  } else if (endpointReady) {
    mode = 'guided_pat';
  } else {
    mode = 'manual';
  }

  return {
    mode,
    endpointReady,
    isPlatformShared,
    isMcpOAuth,
    isStaticOAuth,
    isOAuth,
    needsUserClient,
    supportsDevice,
    canOneClickOAuth,
    canOneClickDevice,
    hideEndpointByDefault: endpointReady,
  };
}

/**
 * Watches for OAuth callback completion via BroadcastChannel, window.postMessage,
 * window focus/visibility return (desktop Tauri -> browser -> Tauri), and 2s polling.
 */
export function watchOAuthCompletion(opts: {
  api: ApiClient;
  slug: string;
  previousUpdatedAtMs?: number;
  onConnected: (connectionId: string) => void;
}): () => void {
  const targetSlug = opts.slug.trim().toLowerCase();
  let stopped = false;
  let checking = false;

  const done = (connectionId: string) => {
    if (stopped) return;
    stopped = true;
    opts.onConnected(connectionId);
  };

  const checkConnections = async () => {
    if (stopped || checking || !targetSlug) return;
    checking = true;
    try {
      const res = await integrationsApi.listEcosystemConnections(opts.api);
      if (stopped) return;
      const saved = res.connections.find(
        (c) =>
          c.slug.toLowerCase() === targetSlug &&
          c.status === 'ok' &&
          (opts.previousUpdatedAtMs === undefined || c.updated_at_ms > opts.previousUpdatedAtMs),
      );
      if (saved) done(saved.connection_id);
    } catch {
      // ignore transient network errors during background poll
    } finally {
      checking = false;
    }
  };

  const handlePayload = (data: unknown) => {
    if (!data || typeof data !== 'object') return;
    const rec = data as Record<string, unknown>;
    if (rec.type !== 'vbot:oauth_connected') return;
    const payloadSlug = typeof rec.slug === 'string' ? rec.slug.toLowerCase() : '';
    const connId = typeof rec.connection_id === 'string' ? rec.connection_id : '';
    if (payloadSlug === targetSlug && connId) {
      done(connId);
    } else {
      void checkConnections();
    }
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel('vbot-oauth');
      channel.onmessage = (ev) => handlePayload(ev.data);
    } catch {
      channel = null;
    }
  }

  const onMessage = (ev: MessageEvent) => handlePayload(ev.data);
  const onFocus = () => {
    void checkConnections();
  };
  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void checkConnections();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('message', onMessage);
    window.addEventListener('focus', onFocus);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  const timer = globalThis.setInterval(() => {
    void checkConnections();
  }, 2000);

  return () => {
    stopped = true;
    globalThis.clearInterval(timer);
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignore close errors
      }
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('focus', onFocus);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}
