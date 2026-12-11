/** 「连接应用」：账号级的应用连接中心。目录 → 应用详情；目录 → 已连接 → 应用详情。授权给哪个同事在同事详情里设置。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, ExternalLink, KeyRound, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Alert, AlertDescription } from '@vbot/ui/components/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@vbot/ui/components/dialog';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type {
  AppConnectionItem,
  BotSummary,
  CatalogAppItem,
  DeviceFlowStatusInfo,
  RemoteMcpToolItem,
} from '../botClient.ts';
import { CustomMcpDialog } from './CustomMcpDialog.tsx';

interface AppsModalProps {
  open: boolean;
  controller: CloudBotBridgeController;
  /** 当前同事：新连接的应用会自动授权给它；为空则只连接不授权。 */
  bot: BotSummary | null;
  onClose: () => void;
  /** 连接、删除等变动后通知外部刷新。 */
  onChanged: () => void;
}

type View = { page: 'catalog' } | { page: 'connected' } | { page: 'app'; slug: string; from: 'catalog' | 'connected' };

const errMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 应用图标：有内嵌 SVG 就显示图片（浅色底，深色 logo 在深色主题下也看得见），没有或加载失败回退首字母；失效的叠一个红点。 */
function AppMark({ name, icon, size = 'md', alert }: { name: string; icon?: string; size?: 'md' | 'lg'; alert?: boolean }) {
  const [failed, setFailed] = useState(false);
  // icon 换了（例如 hub 更新了 logo）要重新尝试加载。
  useEffect(() => setFailed(false), [icon]);
  const showImage = !!icon && !failed;
  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-lg font-semibold',
        showImage ? 'bg-white p-1.5 ring-1 ring-border' : 'bg-secondary text-secondary-foreground',
        size === 'lg' ? 'size-12 text-lg' : 'size-9 text-sm',
      )}
    >
      {showImage ? (
        <img src={icon} alt="" draggable={false} className="size-full object-contain" onError={() => setFailed(true)} />
      ) : (
        Array.from(name)[0]?.toUpperCase()
      )}
      {alert && <i className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-destructive ring-2 ring-popover" />}
    </span>
  );
}

export function AppsModal({ open, controller, bot, onClose, onChanged }: AppsModalProps) {
  const [view, setView] = useState<View>({ page: 'catalog' });
  const [catalog, setCatalog] = useState<CatalogAppItem[]>([]);
  const [connections, setConnections] = useState<AppConnectionItem[]>([]);
  const [toolsByConn, setToolsByConn] = useState<Record<string, RemoteMcpToolItem[]>>({});
  const [query, setQuery] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);

  // 目录应用的凭据表单
  const [formFor, setFormFor] = useState<string | null>(null);
  const [endpoint, setEndpoint] = useState('');
  const [token, setToken] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [device, setDevice] = useState<DeviceFlowStatusInfo | null>(null);

  const reload = useCallback(async () => {
    try {
      const [cat, list] = await Promise.all([
        controller.callCloudRpc<{ apps: CatalogAppItem[] }>('apps.catalog.list', {}),
        controller.callCloudRpc<{ connections: AppConnectionItem[] }>('ecosystem.connections.list', {}),
      ]);
      setCatalog(Array.isArray(cat?.apps) ? cat.apps : []);
      setConnections(Array.isArray(list?.connections) ? list.connections : []);
    } catch (e) {
      setErrMsg(errMessage(e));
    } finally {
      setLoaded(true);
    }
    onChanged();
  }, [controller, onChanged]);

  useEffect(() => {
    if (!open) return;
    setView({ page: 'catalog' });
    setQuery('');
    setFormFor(null);
    setStatusMsg(null);
    setErrMsg(null);
    setDevice(null);
    void reload();
    // 只在打开时重置并拉取；reload 依赖的 onChanged 不应触发重复拉取。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, controller]);

  // GitHub 设备码登录：轮询到完成为止
  useEffect(() => {
    if (device?.state !== 'pending') return;
    const t = setInterval(() => {
      void controller
        .callCloudRpc<DeviceFlowStatusInfo>('apps.device.status', { slug: 'github' })
        .then(async (st) => {
          setDevice(st);
          if (st.state === 'done') {
            setStatusMsg('GitHub 登录成功，凭据已加密保存');
            await reload();
          }
        })
        .catch(() => {});
    }, 2000);
    return () => clearInterval(t);
  }, [controller, device?.state, reload]);

  const customConnections = useMemo(() => {
    const catalogIds = new Set(catalog.map((c) => c.connected?.connection_id).filter(Boolean));
    return connections.filter((c) => !catalogIds.has(c.connection_id));
  }, [catalog, connections]);
  // 「已连接」列表项自己没有图标，按 slug 去目录里取。
  const iconBySlug = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of catalog) if (a.icon) m.set(a.slug.toLowerCase(), a.icon);
    return m;
  }, [catalog]);
  const connectedCount = connections.length;

  const go = (next: View) => {
    setErrMsg(null);
    setStatusMsg(null);
    setFormFor(null);
    setView(next);
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setErrMsg(null);
    try {
      await task();
    } catch (e) {
      setErrMsg(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const openForm = (app: CatalogAppItem) => {
    setFormFor(app.slug);
    setEndpoint(app.endpoint_url || '');
    setToken('');
    setClientId('');
    setClientSecret('');
  };

  const connectApp = (app: CatalogAppItem) =>
    run(async () => {
      const url = endpoint.trim();
      const tok = token.trim();
      if (!url) throw new Error('请填写服务地址');
      if (app.auth_type === 'token' && !tok) throw new Error(`请填写 ${app.title} 的访问令牌`);
      if (app.auth_type === 'oauth' && !tok) throw new Error('请先点「网页授权」完成授权，或直接填写访问令牌');
      await controller.callCloudRpc('apps.catalog.connect', {
        slug: app.slug,
        token: tok,
        endpoint_url: url,
        bot_id: bot?.bot_id || undefined,
      });
      setToken('');
      setFormFor(null);
      setStatusMsg(`已连接 ${app.title}${bot ? `，并授权给 ${bot.name}` : ''}`);
      await reload();
    });

  const startOAuth = (app: CatalogAppItem) =>
    run(async () => {
      const needsClient = app.needs_user_client ?? !app.oauth_client_id;
      if (needsClient && (!clientId.trim() || !clientSecret.trim())) {
        throw new Error('请先填写 Client ID 与 Client Secret');
      }
      const res = await controller.callCloudRpc<{ authorize_url: string }>('apps.oauth.start', {
        slug: app.slug,
        ...(clientId.trim() ? { client_id: clientId.trim() } : {}),
        ...(clientSecret.trim() ? { client_secret: clientSecret.trim() } : {}),
        return_origin: window.location.origin,
      });
      setClientSecret('');
      if (res?.authorize_url) window.open(res.authorize_url, '_blank', 'noopener,noreferrer');
    });

  const startDevice = () =>
    run(async () => {
      setDevice(await controller.callCloudRpc<DeviceFlowStatusInfo>('apps.device.start', {}));
    });

  const removeConnection = (c: AppConnectionItem) => {
    if (!window.confirm(`断开「${c.name}」？授权给同事的也会一并取消。`)) return;
    void run(async () => {
      await controller.callCloudRpc('ecosystem.connections.delete', { connection_id: c.connection_id });
      setStatusMsg(`已断开 ${c.name}`);
      await reload();
    });
  };

  const loadTools = (connId: string) =>
    run(async () => {
      const res = await controller.callCloudRpc<{ tools: RemoteMcpToolItem[] }>('ecosystem.connections.tools', {
        connection_id: connId,
        refresh: true,
      });
      setToolsByConn((prev) => ({ ...prev, [connId]: Array.isArray(res?.tools) ? res.tools : [] }));
    });

  // ---- 页面片段 ----

  const rowStatus = (app: CatalogAppItem) => {
    const c = app.connected;
    if (!c) return app.description;
    return c.status === 'ok' ? '已连接' : '连接已失效，需要重新连接';
  };

  const appCard = (app: CatalogAppItem) => {
    const c = app.connected;
    const bad = !!c && c.status !== 'ok';
    return (
      <li key={app.slug} className="flex items-center gap-2 rounded-xl border border-border bg-card p-2">
        <button
          type="button"
          onClick={() => go({ page: 'app', slug: app.slug, from: 'catalog' })}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <AppMark name={app.title} icon={app.icon} alert={bad} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{app.title}</span>
            <span className={cn('block truncate text-xs', bad ? 'text-destructive' : 'text-muted-foreground')} title={rowStatus(app)}>
              {rowStatus(app)}
            </span>
          </span>
        </button>
        {c && !bad ? (
          <span className="inline-flex shrink-0 items-center gap-1 pr-2 text-xs text-success">
            <Check className="size-3.5" />
            已连接
          </span>
        ) : (
          <Button
            size="sm"
            variant={bad ? 'destructive-subtle' : 'secondary'}
            onClick={() => {
              go({ page: 'app', slug: app.slug, from: 'catalog' });
              openForm(app);
            }}
          >
            {bad ? '重新连接' : '连接'}
          </Button>
        )}
      </li>
    );
  };

  const connectionRow = (c: AppConnectionItem) => {
    const ok = c.status === 'ok';
    const tools = toolsByConn[c.connection_id];
    return (
      <li key={c.connection_id} className="space-y-2 rounded-xl border border-border bg-card p-2.5">
        <div className="flex items-center gap-3">
          <AppMark name={c.name} icon={iconBySlug.get(c.slug.toLowerCase())} alert={!ok} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{c.name}</div>
            <div className={cn('truncate text-xs', ok ? 'text-muted-foreground' : 'text-destructive')}>
              {ok ? c.endpoint_url : '连接已失效，需要重新连接'}
            </div>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label={`断开 ${c.name}`} title="断开" disabled={busy} onClick={() => removeConnection(c)}>
            <Trash2 />
          </Button>
        </div>
        {c.kind === 'mcp_http' && (
          <div className="border-t border-border pt-2">
            <Button variant="link" size="xs" disabled={busy} onClick={() => void loadTools(c.connection_id)}>
              {tools ? `刷新工具清单（${tools.length}）` : '查看工具清单'}
            </Button>
            {tools && tools.length > 0 && (
              <ul className="m-0 mt-1.5 list-none space-y-1 p-0">
                {tools.map((t) => (
                  <li key={t.name} className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-2 py-1 text-xs">
                    <span className="truncate font-mono">{t.name}</span>
                    <span className={cn('shrink-0', t.read_only ? 'text-success' : 'text-warning')}>
                      {t.read_only ? '只读' : '会修改数据'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </li>
    );
  };

  const kw = query.trim().toLowerCase();
  const found = catalog.filter((a) => !kw || [a.slug, a.title, a.description].some((x) => (x || '').toLowerCase().includes(kw)));

  const back = (to: View, label: string) => (
    <Button variant="ghost" size="icon-sm" aria-label={label} onClick={() => go(to)}>
      <ArrowLeft />
    </Button>
  );

  let title = '连接应用';
  let description = '连接一次，之后在每位同事的详情里选择授权给谁。凭据加密保存，不会进入云电脑或本地终端。';
  let leading: React.ReactNode = null;
  let body: React.ReactNode;

  if (view.page === 'app') {
    const app = catalog.find((a) => a.slug === view.slug);
    leading = back({ page: view.from === 'connected' ? 'connected' : 'catalog' }, '返回');
    if (!app) {
      title = '连接应用';
      description = '';
      body = <p className="m-0 py-6 text-center text-sm text-muted-foreground">这个应用已下架。</p>;
    } else {
      const c = app.connected;
      const bad = !!c && c.status !== 'ok';
      title = app.title;
      description = '';
      const needsClient = app.auth_type === 'oauth' && (app.needs_user_client ?? !app.oauth_client_id);
      body = (
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <AppMark name={app.title} icon={app.icon} size="lg" />
            <p className="m-0 text-sm leading-relaxed text-muted-foreground">{app.description || '尚未填写简介。'}</p>
          </div>

          <section className="space-y-3" aria-label="连接状态">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5">
              <span className="flex items-center gap-2 text-sm">
                <i className={cn('size-2 rounded-full', c ? (bad ? 'bg-destructive' : 'bg-success') : 'bg-muted-foreground/40')} aria-hidden />
                {!c ? '未连接' : bad ? '连接已失效，需要重新连接' : '已连接'}
              </span>
              <span className="flex items-center gap-1.5">
                {c && (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => removeConnection(c)}>
                    断开
                  </Button>
                )}
                {formFor !== app.slug && (!c || bad) && (
                  <Button size="sm" disabled={busy} onClick={() => openForm(app)}>
                    {bad ? '重新连接' : '连接'}
                  </Button>
                )}
              </span>
            </div>

            {formFor === app.slug && (
              <form
                className="space-y-3 rounded-xl border border-border bg-muted/30 p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void connectApp(app);
                }}
              >
                <FieldGroup className="gap-3">
                  <Field data-disabled={busy || undefined}>
                    <FieldLabel htmlFor="app-endpoint">服务地址</FieldLabel>
                    <Input id="app-endpoint" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} disabled={busy} autoComplete="off" spellCheck={false} />
                  </Field>
                  {needsClient && (
                    <>
                      <Field data-disabled={busy || undefined}>
                        <FieldLabel htmlFor="app-client-id">Client ID</FieldLabel>
                        <Input id="app-client-id" value={clientId} onChange={(e) => setClientId(e.target.value)} disabled={busy} autoComplete="off" spellCheck={false} />
                      </Field>
                      <Field data-disabled={busy || undefined}>
                        <FieldLabel htmlFor="app-client-secret">Client Secret</FieldLabel>
                        <Input id="app-client-secret" type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} disabled={busy} autoComplete="off" />
                      </Field>
                    </>
                  )}
                  {app.auth_type !== 'none' && (
                    <Field data-disabled={busy || undefined}>
                      <FieldLabel htmlFor="app-token">{app.auth_type === 'oauth' ? '访问令牌（已有时直接填写）' : '访问令牌'}</FieldLabel>
                      <Input id="app-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} disabled={busy} autoComplete="off" />
                      {app.token_hint && <FieldDescription>{app.token_hint}</FieldDescription>}
                    </Field>
                  )}
                </FieldGroup>

                {device?.state === 'pending' && (
                  <Alert>
                    <KeyRound />
                    <AlertDescription>
                      在浏览器打开{' '}
                      <a href={device.verification_uri} target="_blank" rel="noreferrer">
                        {device.verification_uri}
                      </a>
                      ，输入设备码 <strong className="font-mono">{device.user_code}</strong>。完成后这里会自动更新。
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    {app.slug === 'github' && (
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void startDevice()}>
                        <KeyRound data-icon="inline-start" />
                        设备码登录
                      </Button>
                    )}
                    {app.auth_type === 'oauth' && (
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void startOAuth(app)}>
                        <ExternalLink data-icon="inline-start" />
                        网页授权
                      </Button>
                    )}
                  </span>
                  <span className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setFormFor(null)}>
                      取消
                    </Button>
                    <Button type="submit" size="sm" disabled={busy}>
                      {busy ? '校验中…' : app.auth_type === 'oauth' ? '用令牌连接' : '验证并连接'}
                    </Button>
                  </span>
                </div>
              </form>
            )}
          </section>
        </div>
      );
    }
  } else if (view.page === 'connected') {
    title = '已连接';
    description = '';
    leading = back({ page: 'catalog' }, '返回目录');
    body =
      connectedCount === 0 ? (
        <p className="m-0 py-6 text-center text-sm text-muted-foreground">还没有连接任何应用。</p>
      ) : (
        <ul className="m-0 list-none space-y-2 p-0">{connections.map(connectionRow)}</ul>
      );
  } else {
    body = (
      <div className="space-y-5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索应用" aria-label="搜索应用" className="pl-8" />
          </div>
          <Button variant="outline" disabled={connectedCount === 0} onClick={() => go({ page: 'connected' })}>
            已连接 {connectedCount}
            <ChevronRight data-icon="inline-end" />
          </Button>
        </div>

        {loaded && found.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted-foreground">
            {catalog.length === 0 ? '管理员还没有上架任何应用。' : '没有匹配的应用。'}
          </p>
        ) : (
          <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">{found.map(appCard)}</ul>
        )}

        <section className="space-y-2" aria-label="自定义 MCP">
          <div className="flex items-center justify-between">
            <h3 className="m-0 text-sm font-medium">自定义 MCP</h3>
            <Button size="sm" variant="outline" onClick={() => setCustomOpen(true)}>
              <Plus data-icon="inline-start" />
              添加自定义 MCP
            </Button>
          </div>
          {customConnections.length === 0 ? (
            <p className="m-0 text-xs text-muted-foreground">还没有自定义 MCP。可以添加自己的远程 MCP 服务，只有你的同事能用。</p>
          ) : (
            <ul className="m-0 list-none space-y-2 p-0">{customConnections.map(connectionRow)}</ul>
          )}
        </section>
      </div>
    );
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[88vh] gap-3 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="px-4 pt-4 pr-12">
          <div className="flex items-center gap-1.5">
            {leading}
            <DialogTitle className="text-base">{title}</DialogTitle>
          </div>
          {description ? <DialogDescription>{description}</DialogDescription> : <DialogDescription className="sr-only">{title}</DialogDescription>}
        </DialogHeader>
        <div className="max-h-[calc(88vh-6rem)] space-y-3 overflow-y-auto px-4 pb-4">
          {errMsg && (
            <Alert variant="destructive">
              <AlertDescription className="[overflow-wrap:anywhere]">{errMsg}</AlertDescription>
            </Alert>
          )}
          {statusMsg && (
            <p role="status" className="m-0 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
              {statusMsg}
            </p>
          )}
          {body}
        </div>
      </DialogContent>
      </Dialog>
      <CustomMcpDialog
        open={customOpen}
        controller={controller}
        bot={bot}
        onClose={() => setCustomOpen(false)}
        onSaved={() => {
          setStatusMsg('已保存自定义 MCP');
          void reload();
        }}
      />
    </>
  );
}
