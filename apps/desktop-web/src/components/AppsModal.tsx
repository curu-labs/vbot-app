/** Connecting an account and granting a teammate access are separate operations. */
import { useEffect, useEffectEvent, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronRight, ExternalLink, KeyRound, Loader2, Plug, Plus, Search, ShieldCheck, Unlink2, UsersRound } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Alert, AlertDescription } from '@vbot/ui/components/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@vbot/ui/components/dialog';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotGrantViewItem, BotSummary } from '../botClient.ts';
import { botsApi, integrationsApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';
import { AppMark } from './AppMark';
import { BotAvatar } from './BotAvatar.tsx';
import { botRoleLabel } from './botIdentity.ts';
import { ConfirmAction } from './ConfirmAction';
import { CustomMcpDialog } from './CustomMcpDialog.tsx';
import { connectionAccess, connectionIssue, effectiveToolMode, grantConfirmation, type GrantsByBot } from './appPermissions.ts';
import { resolveAppAuthCapabilities, watchOAuthCompletion } from './appAuthCapabilities.ts';
import { ToolPermDialog } from './ToolPermRow.tsx';

interface AppsModalProps {
  open: boolean;
  controller: CloudBotBridgeController;
  bots: BotSummary[];
  onClose: () => void;
  onChanged: () => void;
}

type CatalogApp = components['schemas']['CatalogApp'];
type AppConnection = components['schemas']['AppConnection'];
type DeviceFlowStatus = components['schemas']['DeviceFlowStatus'];
type RemoteMcpTool = components['schemas']['RemoteMcpTool'];

const row = 'flex w-full min-w-0 items-center gap-3 py-3.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';
const section = 'mb-2 text-sm font-medium text-muted-foreground';
/** 应用卡片：列表页一行两张，窄屏退回单列。 */
const tileGrid = 'grid gap-2 sm:grid-cols-2';
const tile = 'flex min-w-0 items-center gap-3 rounded-lg border px-3 py-3 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';
const note = 'text-sm leading-relaxed text-muted-foreground';
const names = (bots: BotSummary[], zh: boolean) => bots.map((b) => b.name).join(zh ? '、' : ', ');

function endpointLabel(url?: string) {
  if (!url) return '';
  try {
    // User-provided MCP URLs may contain credentials in the query or userinfo.
    const endpoint = new URL(url);
    return endpoint.host;
  } catch {
    return '';
  }
}

function ConnectForm({ controller, app, previousUpdatedAtMs, onConnected, zh }: {
  controller: CloudBotBridgeController;
  app: CatalogApp;
  previousUpdatedAtMs?: number;
  onConnected: (connectionId?: string) => void;
  zh: boolean;
}) {
  const caps = resolveAppAuthCapabilities(app);
  const [endpoint, setEndpoint] = useState(app.endpoint_url || '');
  const [token, setToken] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [device, setDevice] = useState<DeviceFlowStatus | null>(null);
  const [oauthStarted, setOAuthStarted] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const devicePending = device?.state === 'pending';
  const completed = useEffectEvent(onConnected);

  // 设备码轮询：按应用 slug（支持 github 与 github-mcp）自动完成连接。
  useEffect(() => {
    if (!devicePending) return;
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const status = await integrationsApi.getAppDeviceFlowStatus(controller.api, app.slug);
        if (!current) return;
        if (status.state === 'done') completed(status.connection_id);
        else if (status.state === 'pending') setDevice(status);
        else throw new Error(status.error || (zh ? '设备码已失效，请重新登录。' : 'Device code expired. Sign in again.'));
      } catch (e) {
        if (!current) return;
        setDevice(null);
        setError(errorMessageForUi(e));
      }
    }, 2000);
    return () => { current = false; window.clearTimeout(timer); };
  }, [controller, app.slug, device, devicePending, zh]);

  // 网页 OAuth 回调闭环：BroadcastChannel + 切回窗口自动刷新 + 2s 轮询，无需手动点「检查连接」。
  useEffect(() => {
    if (!oauthStarted) return;
    return watchOAuthCompletion({
      api: controller.api,
      slug: app.slug,
      previousUpdatedAtMs,
      onConnected: (connectionId) => completed(connectionId),
    });
  }, [controller, app.slug, oauthStarted, previousUpdatedAtMs]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError((zh ? '连接失败。' : 'Could not connect. ') + errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  const connect = () => run(async () => {
    const trimmedEndpoint = endpoint.trim();
    if (!trimmedEndpoint) throw new Error(zh ? '请填写服务地址。' : 'Enter the endpoint.');
    if (app.auth_type !== 'none' && !token.trim()) throw new Error(zh ? '请填写访问令牌。' : 'Enter an access token.');
    // 不传 botId：带 bot_id 连接会静默授权该同事，这里只连接账号。
    const result = await integrationsApi.connectCatalogApp(controller.api, app.slug, {
      endpointUrl: trimmedEndpoint, token: token.trim(),
    });
    if (!result.connection_id) throw new Error(zh ? '未收到账号连接结果，请刷新。' : 'No connection ID returned. Refresh to check.');
    onConnected(result.connection_id);
  });

  const startOAuth = () => run(async () => {
    const trimmedEndpoint = endpoint.trim();
    if (caps.needsUserClient && (!clientId.trim() || !clientSecret.trim())) {
      throw new Error(zh ? '请先填写 Client ID 和 Client Secret。' : 'Enter the client ID and client secret.');
    }
    const result = await integrationsApi.startAppOAuth(controller.api, app.slug, {
      ...(clientId.trim() ? { clientId: clientId.trim() } : {}),
      ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
      ...(trimmedEndpoint && trimmedEndpoint !== (app.endpoint_url || '') ? { endpointUrl: trimmedEndpoint } : {}),
    });
    setClientSecret('');
    if (!result.authorize_url) throw new Error(zh ? '未收到登录地址。' : 'Missing sign-in link.');
    window.open(result.authorize_url, '_blank', 'noopener,noreferrer');
    setOAuthStarted(true);
  });

  const startDevice = () => run(async () => {
    const status = await integrationsApi.startAppDeviceFlow(controller.api, {
      slug: app.slug,
      ...(clientId.trim() ? { client_id: clientId.trim() } : {}),
    });
    if (status.state === 'done') onConnected(status.connection_id);
    else if (status.state === 'pending') {
      setDevice(status);
      if (status.verification_uri) {
        window.open(status.verification_uri, '_blank', 'noopener,noreferrer');
      }
    } else {
      throw new Error(status.error || (zh ? '未收到设备码。' : 'Missing device code.'));
    }
  });

  const checkOAuth = () => run(async () => {
    const result = await integrationsApi.listEcosystemConnections(controller.api);
    const saved = result.connections.find(
      (c) =>
        c.slug.toLowerCase() === app.slug.toLowerCase() &&
        c.status === 'ok' &&
        (previousUpdatedAtMs === undefined || c.updated_at_ms > previousUpdatedAtMs),
    );
    if (!saved) throw new Error(zh ? '尚未检测到网页授权完成，请在浏览器同意后重试。' : 'Finish signing in on the web and try again.');
    onConnected(saved.connection_id);
  });

  const isOneClick =
    caps.mode === 'one_click_oauth' ||
    caps.mode === 'one_click_device' ||
    caps.mode === 'one_click_none';
  const showPrimaryPatForm = caps.mode === 'guided_pat' || caps.mode === 'manual';

  const deviceAlert = devicePending && device && (
    <Alert>
      <KeyRound />
      <AlertDescription className="space-y-2">
        <div className="wrap-anywhere">
          {zh ? '在浏览器打开 ' : 'Open '}
          <a href={device.verification_uri} target="_blank" rel="noreferrer" className="font-medium underline">
            {device.verification_uri}
          </a>
          {zh ? '，输入设备码 ' : ' and enter '}
          <strong className="font-mono select-all">{device.user_code}</strong>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void run(async () => {
            const result = await integrationsApi.cancelAppDeviceFlow(controller.api, app.slug);
            if (result.cancelled) setDevice(null);
          })}
        >
          {zh ? '取消设备码登录' : 'Cancel device sign-in'}
        </Button>
      </AlertDescription>
    </Alert>
  );

  const oauthWaitingBanner = oauthStarted && (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2.5">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
        <span>{zh ? '请在浏览器完成授权，完成后会自动接通…' : 'Complete authorization in your browser — connecting automatically…'}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void startOAuth()}>
          {zh ? '重新打开' : 'Reopen'}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void checkOAuth()}>
          {zh ? '立即检查' : 'Check now'}
        </Button>
      </div>
    </div>
  );

  const tokenCreateStep = app.token_create_url && (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2.5">
      <span className="text-sm text-foreground">
        {zh ? `① 前往 ${app.title} 创建访问令牌` : `1. Generate a token on ${app.title}`}
      </span>
      <a
        href={app.token_create_url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/15"
      >
        {zh ? '打开令牌生成页' : 'Open token page'}
        <ExternalLink className="size-3" />
      </a>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Tier 1: Zero-input one-click OAuth / MCP OAuth / Device Flow / No-auth */}
      {isOneClick && (
        <div className="space-y-3">
          <p className={note}>
            {caps.mode === 'one_click_oauth'
              ? (zh
                ? `点击下方按钮前往 ${app.title} 网页完成授权，授权后将自动连接并长期保持有效。`
                : `Click below to authorize with ${app.title} in your browser. Connection completes automatically.`)
              : caps.mode === 'one_click_device'
                ? (zh
                  ? `点击下方按钮生成一次性设备码，在浏览器确认后将自动完成 ${app.title} 连接。`
                  : `Click below to get a one-time device code and authorize ${app.title} in your browser.`)
                : (zh
                  ? `该服务已由平台配置完成且无需额外凭据，点击即可连接。`
                  : `This app is pre-configured and requires no extra credentials.`)}
          </p>
          {oauthWaitingBanner}
          {deviceAlert}
          <div className="flex flex-wrap items-center gap-2">
            {caps.mode === 'one_click_oauth' && (
              <Button type="button" className="flex-1 sm:flex-none" disabled={busy || devicePending} onClick={() => void startOAuth()}>
                {busy ? <Loader2 className="animate-spin" /> : <ExternalLink />}
                {zh ? `使用 ${app.title} 登录授权` : `Sign in with ${app.title}`}
              </Button>
            )}
            {caps.mode === 'one_click_device' && (
              <Button type="button" className="flex-1 sm:flex-none" disabled={busy || devicePending} onClick={() => void startDevice()}>
                {busy ? <Loader2 className="animate-spin" /> : <KeyRound />}
                {zh ? `使用设备码登录 ${app.title}` : `Sign in with ${app.title} device code`}
              </Button>
            )}
            {caps.mode === 'one_click_none' && (
              <Button type="button" className="flex-1 sm:flex-none" disabled={busy} onClick={() => void connect()}>
                {busy ? <Loader2 className="animate-spin" /> : <Check />}
                {zh ? `一键连接 ${app.title}` : `Connect ${app.title}`}
              </Button>
            )}
            {caps.mode === 'one_click_oauth' && caps.supportsDevice && !devicePending && (
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void startDevice()}>
                <KeyRound />{zh ? '设备码登录' : 'Device code'}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Tier 3: Static OAuth where admin hasn't preconfigured enterprise Client ID yet */}
      {caps.mode === 'oauth_user_client' && (
        <div className="space-y-3">
          <p className={note}>
            {zh
              ? '管理员在后台配置一次企业 OAuth 应用后，全员即可一键登录；当前也可填入应用的 Client ID 和 Client Secret 发起网页授权。'
              : 'Once an admin configures the OAuth app, teammates can sign in with one click. You can also enter a Client ID and Client Secret below.'}
          </p>
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="app-client-id">Client ID</FieldLabel>
              <Input id="app-client-id" value={clientId} onChange={(e) => setClientId(e.target.value)}
                disabled={busy} autoComplete="off" spellCheck={false} />
            </Field>
            <Field>
              <FieldLabel htmlFor="app-client-secret">Client Secret</FieldLabel>
              <Input id="app-client-secret" type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)}
                disabled={busy} autoComplete="off" />
            </Field>
          </FieldGroup>
          {oauthWaitingBanner}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={busy || !clientId.trim() || !clientSecret.trim()} onClick={() => void startOAuth()}>
              {busy ? <Loader2 className="animate-spin" /> : <ExternalLink />}
              {zh ? `使用 ${app.title} 网页授权` : `Sign in with ${app.title}`}
            </Button>
          </div>
        </div>
      )}

      {/* Tier 2 / Tier 4: Guided PAT or manual endpoint + token */}
      {showPrimaryPatForm && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
          {!caps.endpointReady && (
            <p className={note}>
              {zh
                ? '管理员可在管理后台统一配置默认服务地址；你也可以在此直接填写自己的实例地址。'
                : 'An admin can pre-configure the default endpoint in Admin Settings, or you can enter your instance URL below.'}
            </p>
          )}
          {tokenCreateStep}
          <FieldGroup className="gap-3">
            {!caps.hideEndpointByDefault && (
              <Field>
                <FieldLabel htmlFor="app-endpoint">{zh ? '服务地址' : 'Endpoint'}</FieldLabel>
                <Input id="app-endpoint" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} disabled={busy}
                  placeholder="https://..." autoComplete="off" spellCheck={false} />
              </Field>
            )}
            {app.auth_type !== 'none' && (
              <Field>
                <FieldLabel htmlFor="app-token">
                  {app.token_create_url ? (zh ? '② 粘贴访问令牌' : '2. Paste access token') : (zh ? '访问令牌' : 'Access token')}
                </FieldLabel>
                <Input id="app-token" type="password" value={token} onChange={(e) => setToken(e.target.value)}
                  disabled={busy} autoComplete="off" />
                {app.token_hint && <FieldDescription>{app.token_hint}</FieldDescription>}
              </Field>
            )}
          </FieldGroup>
          {deviceAlert}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {caps.supportsDevice && !devicePending && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void startDevice()}>
                <KeyRound />{zh ? '设备码登录' : 'Device code'}
              </Button>
            )}
            <Button className="ml-auto" type="submit" size="sm" disabled={busy || devicePending}>
              {busy ? (zh ? '验证中…' : 'Checking…') : (zh ? '连接账号' : 'Connect account')}
            </Button>
          </div>
        </form>
      )}

      {error && <p className="text-sm wrap-anywhere text-destructive" role="alert">{error}</p>}

      {/* Collapsible Advanced Options: custom endpoint override, custom OAuth client, or manual PAT fallback */}
      <div className="border-t pt-3">
        <button
          type="button"
          className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          onClick={() => setShowAdvanced((v) => !v)}
        >
          {showAdvanced ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          {zh ? '高级选项（自定义实例地址 / 手动令牌）' : 'Advanced options (custom endpoint / manual token)'}
        </button>

        {showAdvanced && (
          <form className="mt-3 space-y-3 rounded-lg border bg-muted/20 p-3" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
            <FieldGroup className="gap-3">
              {caps.hideEndpointByDefault && (
                <Field>
                  <FieldLabel htmlFor="app-adv-endpoint">{zh ? '自定义服务地址' : 'Custom endpoint'}</FieldLabel>
                  <Input id="app-adv-endpoint" value={endpoint} onChange={(e) => setEndpoint(e.target.value)}
                    disabled={busy} autoComplete="off" spellCheck={false} />
                </Field>
              )}
              {(caps.isOAuth || caps.supportsDevice) && !caps.needsUserClient && (
                <Field>
                  <FieldLabel htmlFor="app-adv-client-id">
                    {zh ? '自定义 OAuth Client ID（可选）' : 'Custom OAuth Client ID (optional)'}
                  </FieldLabel>
                  <Input id="app-adv-client-id" value={clientId} onChange={(e) => setClientId(e.target.value)}
                    disabled={busy} autoComplete="off" spellCheck={false} />
                </Field>
              )}
              {caps.isOAuth && !caps.needsUserClient && (
                <Field>
                  <FieldLabel htmlFor="app-adv-client-secret">
                    {zh ? '自定义 OAuth Client Secret（可选）' : 'Custom OAuth Client Secret (optional)'}
                  </FieldLabel>
                  <Input id="app-adv-client-secret" type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)}
                    disabled={busy} autoComplete="off" />
                </Field>
              )}
              {!showPrimaryPatForm && app.auth_type !== 'none' && (
                <>
                  {tokenCreateStep}
                  <Field>
                    <FieldLabel htmlFor="app-adv-token">{zh ? '改用访问令牌手动连接' : 'Or connect manually with a token'}</FieldLabel>
                    <Input id="app-adv-token" type="password" value={token} onChange={(e) => setToken(e.target.value)}
                      disabled={busy} autoComplete="off" />
                    {app.token_hint && <FieldDescription>{app.token_hint}</FieldDescription>}
                  </Field>
                </>
              )}
            </FieldGroup>
            {!showPrimaryPatForm && app.auth_type !== 'none' && (
              <div className="flex justify-end">
                <Button type="submit" size="sm" variant="secondary" disabled={busy || !token.trim() || !endpoint.trim()}>
                  {busy ? (zh ? '验证中…' : 'Checking…') : (zh ? '使用令牌连接' : 'Connect with token')}
                </Button>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

type View = { slug: string; id?: string; choose?: boolean; reconnect?: boolean };
type Action = { type: 'grant'; bot: BotSummary; grant: BotGrantViewItem } | { type: 'disconnect' };
type Directory = { apps: CatalogApp[]; connections: AppConnection[]; catalogError?: string };

export function AppsModal({ open, ...props }: AppsModalProps) {
  return open ? <AppConnections {...props} /> : null;
}

function AppConnections({ controller, bots, onClose, onChanged }: Omit<AppsModalProps, 'open'>) {
  const zh = useI18n().language.startsWith('zh');
  const [view, setView] = useState<View | null>(null);
  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [grants, setGrants] = useState<GrantsByBot>({});
  const [tools, setTools] = useState<RemoteMcpTool[]>();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [customOpen, setCustomOpen] = useState(false);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const roster = JSON.stringify(bots.map((b) => b.bot_id).sort());

  useEffect(() => {
    let current = true;
    void Promise.allSettled([
      integrationsApi.listAppsCatalog(controller.api),
      integrationsApi.listEcosystemConnections(controller.api),
    ]).then(([catalog, list]) => {
      if (!current) return;
      if (list.status === 'rejected' || !Array.isArray(list.value?.connections)) {
        setError((zh ? '无法读取账号连接。' : 'Could not load account connections. ') +
          (list.status === 'rejected' ? errorMessageForUi(list.reason) : ''));
        return;
      }
      const apps = catalog.status === 'fulfilled' && catalog.value?.apps;
      setDirectory({
        connections: list.value.connections,
        apps: Array.isArray(apps) ? apps : [],
        catalogError: Array.isArray(apps) ? undefined : (zh ? '无法读取应用目录。' : 'Could not load the catalog. ') +
          (catalog.status === 'rejected' ? errorMessageForUi(catalog.reason) : ''),
      });
    });
    return () => { current = false; };
  }, [controller, revision, zh]);

  useEffect(() => {
    if (!directory?.connections.length) return;
    let current = true;
    setGrants({});
    for (const id of JSON.parse(roster) as string[]) {
      void botsApi.listBotGrants(controller.api, id)
        .then((res) => {
          if (current) setGrants((prev) => ({ ...prev, [id]: Array.isArray(res?.grants) ? res.grants : null }));
        })
        .catch(() => {
          if (current) setGrants((prev) => ({ ...prev, [id]: null }));
        });
    }
    return () => { current = false; };
  }, [controller, roster, directory]);

  const loadingGrants = bots.some((bot) => grants[bot.bot_id] === undefined);
  const apps = directory?.apps ?? [];
  const connections = directory?.connections ?? [];
  const app = apps.find((a) => a.slug === view?.slug);
  const connection = view && connections.find((c) => view.id ? c.connection_id === view.id : c.slug === view.slug);
  const access = connection ? connectionAccess(connection.connection_id, bots, grants) : null;
  const bad = connection && connection.status !== 'ok';
  const title = connection?.name || app?.title || view?.slug || (zh ? '应用连接' : 'App connections');
  const description = !view ? (zh ? '连接账号后，只有你明确授权的同事才能使用。' : 'Only teammates you explicitly authorize can use a connected account.')
    : !connection ? (zh ? '只连接账号，暂不授权任何同事。' : 'Connecting an account will not grant any teammate access.')
    : bad ? connectionIssue(connection, zh)
    : (zh ? '账号已连接。可单独管理每位同事的权限。' : 'Account connected. Manage access for each teammate separately.');

  const go = (next: View | null) => {
    setView(next);
    setStatus('');
    setError('');
    setTools(undefined);
    setToolsOpen(false);
  };

  const reload = () => {
    setError('');
    setGrants({});
    setDirectory(null);
    setRevision((n) => n + 1);
  };

  const changed = (message: string, next: View | null) => {
    go(next);
    setStatus(message);
    reload();
    onChanged();
  };

  const run = async (label: string, task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    setConfirm(null);
    try {
      await task();
    } catch (e) {
      setError(label + errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  const saveGrant = (bot: BotSummary, grant: BotGrantViewItem) => run(
    zh ? '未能更新授权。' : 'Could not change access. ', async () => {
      const enabled = !grant.enabled;
      const result = await botsApi.saveBotGrant(controller.api, bot.bot_id, {
        connection_id: grant.connection.connection_id, enabled, tool_perms: grant.tool_perms ?? {},
      });
      if (!result.ok) throw new Error(zh ? '未收到确认，请重新检查。' : 'No confirmation. Refresh to check.');
      // Revocation clears automatic approvals on the server.
      setGrants({});
      setRevision((n) => n + 1);
      setStatus(enabled ? (zh ? `已授权 ${bot.name} 使用 ${title}。` : `${bot.name} can now use ${title}.`)
        : (zh ? `已撤销 ${bot.name} 的 ${title} 授权。` : `Revoked ${bot.name}’s access to ${title}.`));
      onChanged();
    });

  const disconnect = (id: string) => run(zh ? '断开连接失败。' : 'Could not disconnect. ', async () => {
    const result = await integrationsApi.deleteEcosystemConnection(controller.api, id);
    if (!result.deleted) throw new Error(zh ? '未收到确认，请重新检查。' : 'No confirmation. Refresh to check.');
    changed(zh ? `已断开 ${title} 并撤销相关授权。` : `Disconnected ${title} and revoked related grants.`, null);
  });

  const loadTools = (id: string) => run(zh ? '读取工具失败。' : 'Could not load tools. ', async () => {
    setTools(undefined);
    try {
      const result = await integrationsApi.listEcosystemConnectionTools(controller.api, id, { refresh: true });
      if (!Array.isArray(result.tools)) throw new Error(zh ? '未收到工具清单。' : 'Tool list missing.');
      setTools(result.tools);
    } finally {
      // A changed definition can revoke tool permissions for any teammate.
      setGrants({});
      setRevision((n) => n + 1);
      onChanged();
    }
  });

  const match = (...values: (string | undefined)[]) => values.some((s) => s?.toLowerCase().includes(query.trim().toLowerCase()));
  const connected = connections.filter((c) => match(c.name, c.slug, endpointLabel(c.endpoint_url)));
  const platformShared = apps.filter(
    (a) => a.scope === 'platform' && a.auth_ready && !connections.some((c) => c.slug === a.slug) && match(a.title, a.slug, a.description),
  );
  const available = apps.filter(
    (a) => a.scope !== 'platform' && !connections.some((c) => c.slug === a.slug) && match(a.title, a.slug, a.description),
  );
  const retry = <Button size="sm" variant="outline" disabled={busy} onClick={reload}>{zh ? '重试' : 'Retry'}</Button>;
  const catalog = (
    <>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8"
          placeholder={zh ? '搜索应用' : 'Search apps'} aria-label={zh ? '搜索应用' : 'Search apps'} />
      </div>
      {platformShared.length > 0 && (
        <section>
          <h3 className={section}>{zh ? '平台共享（全员可用）' : 'Shared by platform'}</h3>
          <div className={tileGrid}>
            {platformShared.map((a) => (
              <div key={a.slug} className={cn(tile, 'cursor-default hover:bg-transparent')}>
                <AppMark name={a.title || a.slug} slug={a.slug} icon={a.icon} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">{a.title || a.slug}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {a.description || endpointLabel(a.endpoint_url)}
                  </span>
                  <span className="block truncate text-xs text-success">
                    {zh ? '管理员已配置，所有 AI 同事自动可用' : 'Configured by admin · available to all teammates'}
                  </span>
                </span>
                <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden />
              </div>
            ))}
          </div>
        </section>
      )}
      <section>
        <h3 className={section}>{zh ? '已连接' : 'Connected'}</h3>
        {!connected.length && <p className={note}>{query ? (zh ? '没有匹配的连接。' : 'No matching connections.')
          : (zh ? '还没有连接应用。' : 'No accounts connected yet.')}</p>}
        <div className={tileGrid}>
          {connected.map((c) => {
            const item = apps.find((a) => a.slug === c.slug);
            const { granted, unknown } = connectionAccess(c.connection_id, bots, grants);
            const invalid = c.status !== 'ok';
            return (
              <button type="button" className={tile} key={c.connection_id} onClick={() => go({ id: c.connection_id, slug: c.slug })}>
                <AppMark name={c.name} slug={c.slug} icon={item?.icon} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">{c.name}</span>
                  <span className={cn('block truncate text-sm', invalid ? 'text-destructive' : 'text-muted-foreground')}>
                    {invalid ? connectionIssue(c, zh)
                      : endpointLabel(c.endpoint_url) || item?.description || (zh ? '账号已连接' : 'Account connected')}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {loadingGrants ? '…' : unknown.length ? (zh ? '授权待核对' : 'Check access')
                      : zh ? `${granted.length} 位同事` : `${granted.length} teammate${granted.length === 1 ? '' : 's'}`}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            );
          })}
        </div>
      </section>
      {available.length > 0 && (
        <section>
          <h3 className={section}>{zh ? '可连接' : 'Available'}</h3>
          <div className={tileGrid}>
            {available.map((a) => (
              <button key={a.slug} type="button" className={tile} onClick={() => go({ slug: a.slug })}>
                <AppMark name={a.title || a.slug} slug={a.slug} icon={a.icon} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">{a.title || a.slug}</span>
                  <span className="block truncate text-sm text-muted-foreground">{a.description || (zh ? '未连接' : 'Not connected')}</span>
                </span>
                <Plus className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="border-t pt-3">
        <Button variant="ghost" size="sm" onClick={() => setCustomOpen(true)}>
          <Plus />{zh ? '添加自定义 MCP' : 'Add custom MCP'}
        </Button>
      </div>
    </>
  );

  const details = view && connection && access && (
    <>
      <section>
        <h3 className={section}>{view.choose ? (zh ? '选择同事' : 'Choose teammates') : (zh ? '已授权同事' : 'Authorized teammates')}</h3>
        {loadingGrants && <p className={note}>{zh ? '正在检查授权…' : 'Checking access…'}</p>}
        {!loadingGrants && access.unknown.length > 0 && (
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs wrap-anywhere text-warning">
              {zh ? '无法核对以下同事的权限　' : 'Could not check access for '}{names(access.unknown, zh)}
            </p>
            {retry}
          </div>
        )}
        {!loadingGrants && !access.granted.length && !access.unknown.length && (!view.choose || !bots.length) && (
          <p className={note}>{zh ? '暂无已授权同事。' : 'No teammates have access.'}</p>
        )}
        <div className="divide-y divide-border">
          {access.members.map(({ bot, grant }) => grant && (view.choose || grant.enabled) && (
            <button key={bot.bot_id} type="button" className={row} disabled={busy || (!!bad && !grant.enabled)}
              onClick={() => setConfirm({ type: 'grant', bot, grant })}>
              <BotAvatar bot={bot} size={28} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold">{bot.name}</span>
                <span className={cn(note, 'block truncate')}>{botRoleLabel(bot, zh)}</span>
              </span>
              {grant.enabled
                ? <span className="flex items-center gap-1 text-sm text-muted-foreground"><Check className="size-3.5 text-success" />{zh ? '撤销授权' : 'Revoke access'}</span>
                : <span className="flex items-center gap-1 text-sm text-link"><Plus className="size-3.5" />{zh ? '授权' : 'Grant'}</span>}
            </button>
          ))}
        </div>
      </section>
      {!view.choose && connection.kind === 'mcp_http' && connection.status !== 'expired' && (
        <section>
          <Button variant="link" className="px-0" size="sm" disabled={busy} onClick={() => { setToolsOpen(true); void loadTools(connection.connection_id); }}>
            {zh ? '查看工具权限' : 'View tool permissions'}{tools ? ` (${tools.length})` : ''}
          </Button>
          <ToolPermDialog
            open={toolsOpen}
            onClose={() => setToolsOpen(false)}
            zh={zh}
            title={zh ? `${connection.name} 的工具权限` : `${connection.name} tool permissions`}
            description={zh ? '这个应用的全部工具及其默认权限。' : 'All tools of this app and their default permissions.'}
            hint={zh ? '这里显示默认权限；每位同事的权限在同事详情的“工具权限”里单独设置。' : 'Default permissions are shown here. Set each teammate’s permissions in their tool permissions.'}
            error={error}
            tools={tools}
            loading={busy}
            onRetry={() => void loadTools(connection.connection_id)}
            modeOf={(t) => effectiveToolMode(t)}
          />
        </section>
      )}

    </>
  );

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className={cn('flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop [&>[data-slot=dialog-close]]:top-3.5 [&>[data-slot=dialog-close]]:right-3', view ? 'sm:max-w-lg' : 'sm:max-w-2xl')}>
        <DialogHeader className="h-14 shrink-0 justify-center border-b px-5 pr-12">
          <div className="flex min-w-0 items-center gap-2">
            {view ? (
              <Button size="icon-sm" variant="ghost" aria-label={zh ? '返回' : 'Back'} disabled={busy}
                onClick={() => go(view.choose || view.reconnect ? { slug: view.slug, id: view.id } : null)}>
                <ArrowLeft />
              </Button>
            ) : <Plug className="size-4 text-muted-foreground" />}
            <DialogTitle className="truncate text-lg font-semibold">
              {view?.choose && (zh ? '授权给同事 · ' : 'Teammate access · ')}{title}
            </DialogTitle>
          </div>
          <DialogDescription className="sr-only">{description}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto p-5">
          {error && <p role="alert" className="wrap-anywhere text-destructive">{error}</p>}
          {directory?.catalogError && <div className="flex items-center justify-between gap-2">
            <p className="text-xs wrap-anywhere text-warning">{directory.catalogError}</p>{retry}
          </div>}
          {status && <p role="status" className="text-xs wrap-anywhere text-success">{status}</p>}
          {!directory ? error ? retry : <p className={note}>{zh ? '正在读取账号连接…' : 'Loading connections…'}</p> : (
            <>
              {view && (
                <div className="flex items-center gap-3">
                  <AppMark slug={view.slug} icon={app?.icon} name={title} />
                  <div className="min-w-0">
                    <h3 className="truncate font-medium">{title}</h3>
                    <p className={cn(note, 'wrap-anywhere')}>{endpointLabel(connection?.endpoint_url) || app?.description}</p>
                  </div>
                </div>
              )}
              <div className={cn('flex items-start gap-2 rounded-lg px-3 py-3 text-sm leading-relaxed', bad ? 'bg-warning/10' : 'bg-primary/10')}>
                <ShieldCheck className={cn('mt-0.5 size-4 shrink-0', bad ? 'text-warning' : 'text-link')} />
                {description}
              </div>
              {!view ? catalog : connection && !view.reconnect ? details : app ? (
                <ConnectForm key={app.slug} controller={controller} app={app}
                  previousUpdatedAtMs={view.reconnect ? connection?.updated_at_ms : undefined}
                  zh={zh}
                  onConnected={(id) => changed(zh ? `已连接 ${title}，未新增同事授权。` : `Connected ${title}. No new access granted.`, { slug: app.slug, id })} />
              ) : <p className={note}>{zh ? '这个应用已不可用。' : 'App unavailable.'}</p>}
            </>
          )}
        </div>
        {view && connection && access && !view.reconnect && (
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 border-t px-5 py-3">
            <Button variant="ghost" size="sm" disabled={busy || loadingGrants} onClick={() => setConfirm({ type: 'disconnect' })}>
              <Unlink2 />{zh ? '断开连接' : 'Disconnect'}
            </Button>
            {bad ? app && connection.status === 'expired' && <Button disabled={busy} onClick={() => go({ ...view, reconnect: true })}>{zh ? '重新连接' : 'Reconnect'}</Button>
              : view.choose ? <Button disabled={busy} onClick={() => go({ ...view, choose: false })}>{zh ? '完成' : 'Done'}</Button>
              : <Button disabled={busy || !bots.length} onClick={() => go({ ...view, choose: true })}>
                <UsersRound />{zh ? '选择同事' : 'Choose teammates'}
              </Button>}
          </div>
        )}
      </DialogContent>
      <CustomMcpDialog open={customOpen} controller={controller} bot={null}
        onClose={() => setCustomOpen(false)} onSaved={() => {
          setCustomOpen(false);
          setQuery('');
          changed(zh ? '已保存自定义 MCP，未新增同事授权。' : 'Custom MCP saved. No new access granted.', null);
        }} />
      {confirm?.type === 'grant' && (
        <ConfirmAction
          {...grantConfirmation(confirm.bot, confirm.grant, zh)}
          onClose={() => setConfirm(null)}
          onConfirm={() => void saveGrant(confirm.bot, confirm.grant)} />
      )}
      {confirm?.type === 'disconnect' && connection && access && (
        <ConfirmAction title={zh ? `断开 ${title} 连接？` : `Disconnect ${title}?`}
          description={[
            zh ? '这会撤销所有同事对该账号的授权。重新连接后需要重新授权。'
              : 'All access to this account will be revoked. Grant access again after reconnecting.',
            (zh ? '受影响的同事　' : 'Affected teammates · ') +
              (names(access.granted, zh) || (access.unknown.length ? (zh ? '待核对' : 'Unknown') : (zh ? '无' : 'None'))),
            access.unknown.length ? (zh ? '授权状态未知　' : 'Access unverified · ') + names(access.unknown, zh) : '',
          ].filter(Boolean).join('\n')}
          confirmLabel={zh ? '断开连接' : 'Disconnect'} onClose={() => setConfirm(null)}
          onConfirm={() => void disconnect(connection.connection_id)} />
      )}
    </Dialog>
  );
}
