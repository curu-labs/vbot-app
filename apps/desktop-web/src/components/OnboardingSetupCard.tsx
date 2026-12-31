/**
 * 内置同事首次引导设置卡（[data-slot="onboarding-setup-card"]）：
 * 与通用权限审批卡彻底分离，专门承接内置 Bot 初始化引导中的四类交互设置：
 * - channel_connect（消息渠道连接配置 / 扫码创建或手动填写凭据）
 * - channel_pair（消息渠道私聊一次性配对码绑定）
 * - app_connect（外部应用 Token / OAuth / GitHub Device Code 连接）
 * - app_grant（授权当前同事使用已连接的外部应用）
 *
 * 凭据直接走专用加密接口，不经过工具参数与聊天记录；连接/绑定完成后由服务端自动放行并续跑引导。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Alert, AlertDescription } from '@vbot/ui/components/alert';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { integrationsApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';
import { extractFeishuPairCode, type OnboardingSetupKind } from '../chat/c2Chat.ts';
import { pendingActionError, type PendingCard } from '../chat/pendingActions.ts';
import { AppMark } from './AppMark.tsx';
import { resolveAppAuthCapabilities, watchOAuthCompletion } from './appAuthCapabilities.ts';
import { FEISHU_SCAN_FLOW_ID } from './FeishuConciergeSection.tsx';

export interface OnboardingSetupCardProps {
  kind: OnboardingSetupKind;
  action: PendingCard;
  botName?: string;
  controller: CloudBotBridgeController;
  onCompleted?: () => void;
}

type Schemas = components['schemas'];

function argAppOf(action: PendingCard): string {
  const raw = action.arguments?.app;
  return typeof raw === 'string' ? raw.trim() : '';
}

function channelIdOf(action: PendingCard): string {
  const fromPreview = action.preview?.channel_id;
  if (typeof fromPreview === 'string' && fromPreview.trim()) return fromPreview.trim();
  const fromArgs = action.arguments?.channel;
  if (typeof fromArgs === 'string' && fromArgs.trim()) return fromArgs.trim();
  return 'feishu';
}

function strField(obj: Record<string, unknown> | null | undefined, key: string): string {
  const v = obj?.[key];
  return typeof v === 'string' ? v : '';
}

function boolField(obj: Record<string, unknown> | null | undefined, key: string): boolean {
  return obj?.[key] === true;
}

function isAlreadyHandled(err: unknown): boolean {
  const msg = errorMessageForUi(err);
  return msg.includes('已在其他入口处理') || msg.includes('already handled');
}

function SetupCardShell({
  slug,
  appName,
  icon,
  badge,
  title,
  subtitle,
  children,
}: {
  slug: string;
  appName: string;
  icon?: string;
  badge: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      data-slot="onboarding-setup-card"
      className="mx-3 mb-3 overflow-hidden rounded-3xl border border-primary/25 bg-card shadow-card animate-rise-in motion-reduce:animate-none"
    >
      <header
        data-slot="onboarding-setup-header"
        className="flex min-w-0 items-center gap-3 border-b border-border/70 bg-muted/40 px-4 py-3"
      >
        <AppMark slug={slug} name={appName} icon={icon} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-[length:calc(11px*var(--vc-font-scale,1))] font-medium text-primary">
              <Sparkles className="size-3" />
              {badge}
            </span>
            <h3 className="m-0 min-w-0 truncate text-sm font-semibold text-foreground">{title}</h3>
          </div>
          {subtitle && (
            <p className="mt-0.5 mb-0 text-xs leading-relaxed text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </header>
      <div className="space-y-3 px-4 py-3.5 text-sm">{children}</div>
    </section>
  );
}

function FeishuConnectCard({
  action,
  controller,
  zh,
  onCompleted,
}: {
  action: PendingCard;
  controller: CloudBotBridgeController;
  zh: boolean;
  onCompleted?: () => void;
}) {
  const channel = channelIdOf(action);
  const isFeishu = channel === 'feishu';
  const channelLabel = isFeishu ? (zh ? '飞书' : 'Feishu') : (action.preview?.title || channel);
  const [status, setStatus] = useState<Schemas['ChannelStatusView'] | null>(null);
  const [manual, setManual] = useState(false);
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [scan, setScan] = useState<Schemas['ChannelOnboardingStatus'] | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void integrationsApi
      .getChannelStatus(controller.api, channel)
      .then((st) => {
        if (!active) return;
        setStatus(st);
        const existingAppId = strField(st, 'app_id') || st.install_id || '';
        if (existingAppId) setAppId((prev) => prev || existingAppId);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [channel, controller]);

  useEffect(() => {
    if (scan?.status !== 'pending') return;
    let active = true;
    const flowId = scan.flow_id || FEISHU_SCAN_FLOW_ID;
    const timer = window.setInterval(() => {
      void integrationsApi
        .getChannelOnboardingStatus(controller.api, channel, flowId)
        .then((st) => {
          if (!active) return;
          setScan(st);
          if (st.status === 'connected') {
            const connectedId = strField(st, 'app_id') || st.install_id || '';
            setNotice(
              zh
                ? `${channelLabel}应用已连接（App ID：${connectedId}），正在继续引导…`
                : `${channelLabel} connected (${connectedId}), continuing setup…`,
            );
            onCompleted?.();
          } else if (st.status === 'error' || st.status === 'expired' || st.status === 'denied') {
            setError(
              st.error ||
                (zh ? '扫码未完成或已过期，请重试或改用手动填写。' : 'QR setup expired or failed. Try again or enter credentials manually.'),
            );
          }
        })
        .catch(() => {});
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [channel, channelLabel, controller, onCompleted, scan?.flow_id, scan?.status, zh]);

  const startScan = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await integrationsApi.startChannelOnboarding(controller.api, channel);
      setScan(res);
      if (res.qr_url) {
        window.open(res.qr_url, '_blank', 'noopener,noreferrer');
      }
    } catch (e) {
      setError(errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  const copyQrUrl = async () => {
    if (!scan?.qr_url) return;
    try {
      await navigator.clipboard.writeText(scan.qr_url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const saveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmedId = appId.trim();
    const trimmedSecret = appSecret.trim();
    if (!trimmedId) {
      setError(zh ? '请填写飞书应用的 App ID（以 cli_ 开头）。' : 'Enter the Feishu App ID.');
      return;
    }
    if (!trimmedSecret && !hasSecret) {
      setError(zh ? '请填写飞书应用的 App Secret。' : 'Enter the Feishu App Secret.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await integrationsApi.configureChannel(controller.api, channel, {
        app_id: trimmedId,
        ...(trimmedSecret ? { app_secret: trimmedSecret } : {}),
      });
      setAppSecret('');
      setNotice(zh ? `${channelLabel}凭据已加密保存，正在继续引导…` : `${channelLabel} credentials saved, continuing setup…`);
      onCompleted?.();
    } catch (err) {
      setError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await controller.respondAction(action, {
        decision: 'deny',
        feedback: zh ? '用户暂不连接飞书应用' : 'User skipped Feishu connection for now',
      });
      onCompleted?.();
    } catch (err) {
      if (isAlreadyHandled(err)) {
        onCompleted?.();
      } else {
        setError(pendingActionError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const hasSecret = Boolean(status?.configured || boolField(status, 'has_secret'));
  const secretMask = strField(status, 'secret_mask');
  const scanning = scan?.status === 'pending';

  return (
    <SetupCardShell
      slug={channel}
      appName={channelLabel}
      badge={zh ? '引导设置' : 'Setup'}
      title={isFeishu ? (zh ? '连接飞书自建应用' : 'Connect Feishu app') : (zh ? `连接 ${channelLabel}` : `Connect ${channelLabel}`)}
      subtitle={
        zh
          ? '凭据仅加密存储在云端，不会发送给对话模型。支持扫码一键创建，或填写已有应用的 App ID / App Secret。'
          : 'Credentials are stored encrypted in the cloud and never sent to the model.'
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void startScan()}>
          {scanning ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <QrCode data-icon="inline-start" />}
          {scanning
            ? zh ? '重新发起扫码' : 'Restart QR setup'
            : zh ? '扫码一键创建应用' : 'Scan QR to create app'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={manual ? 'secondary' : 'outline'}
          disabled={busy}
          onClick={() => {
            setManual((v) => !v);
            setError('');
          }}
        >
          {zh ? '手动填写 App ID / Secret' : 'Enter App ID / Secret'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ml-auto text-muted-foreground"
          disabled={busy}
          onClick={() => void dismiss()}
        >
          {zh ? '暂不连接' : 'Later'}
        </Button>
      </div>

      {scanning && scan?.qr_url && (
        <Alert>
          <QrCode />
          <AlertDescription className="space-y-2">
            <div className="text-xs text-foreground">
              {zh
                ? '请在打开的飞书页面中用手机飞书扫码确认创建应用，完成后这里会自动继续。'
                : 'Scan the QR code in Feishu to create and connect the app. Setup resumes automatically.'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={scan.qr_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/15"
              >
                {zh ? '打开飞书扫码页' : 'Open QR page'}
                <ExternalLink className="size-3" />
              </a>
              <Button type="button" size="sm" variant="ghost" onClick={() => void copyQrUrl()}>
                {copiedUrl ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
                {copiedUrl ? (zh ? '已复制链接' : 'Copied') : (zh ? '复制链接' : 'Copy link')}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {manual && (
        <form onSubmit={(e) => void saveManual(e)} className="space-y-3 rounded-2xl border border-border/80 bg-muted/30 p-3">
          <FieldGroup className="gap-2.5">
            <Field data-disabled={busy || undefined}>
              <FieldLabel htmlFor="onboarding-feishu-app-id">App ID</FieldLabel>
              <Input
                id="onboarding-feishu-app-id"
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                placeholder="cli_xxxxxxxxxxxxxxxx"
                disabled={busy}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field data-disabled={busy || undefined}>
              <FieldLabel htmlFor="onboarding-feishu-app-secret">App Secret</FieldLabel>
              <Input
                id="onboarding-feishu-app-secret"
                type="password"
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
                placeholder={
                  secretMask
                    ? zh
                      ? `已保存（${secretMask}），留空保持不变`
                      : `Saved (${secretMask}), leave blank to keep`
                    : zh
                      ? '粘贴飞书应用的 App Secret'
                      : 'Paste App Secret'
                }
                disabled={busy}
                autoComplete="off"
              />
            </Field>
          </FieldGroup>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setManual(false)}>
              {zh ? '收起' : 'Cancel'}
            </Button>
            <Button type="submit" size="sm" disabled={busy || !appId.trim() || (!appSecret.trim() && !hasSecret)}>
              {busy && <Loader2 className="animate-spin" data-icon="inline-start" />}
              {zh ? '保存并继续' : 'Save & continue'}
            </Button>
          </div>
        </form>
      )}

      {notice && (
        <div role="status" className="flex items-center gap-1.5 text-xs text-primary">
          <Check className="size-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs wrap-anywhere text-destructive">
          {error}
        </div>
      )}
    </SetupCardShell>
  );
}

function FeishuPairCard({
  action,
  controller,
  zh,
  onCompleted,
}: {
  action: PendingCard;
  controller: CloudBotBridgeController;
  zh: boolean;
  onCompleted?: () => void;
}) {
  const channel = channelIdOf(action);
  const isFeishu = channel === 'feishu';
  const channelLabel = isFeishu ? (zh ? '飞书' : 'Feishu') : (action.preview?.title || channel);
  const [code, setCode] = useState(() => extractFeishuPairCode(action));
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const resolvingRef = useRef(false);

  const commandText = code ? `绑定 ${code}` : '';
  const expiresMin = action.preview?.expires_in_min || 10;

  const confirmBound = useCallback(async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true;
    try {
      await controller.respondAction(action, { decision: 'allow_once' });
      onCompleted?.();
    } catch (err) {
      if (isAlreadyHandled(err)) {
        onCompleted?.();
      } else {
        setError(pendingActionError(err));
      }
    } finally {
      resolvingRef.current = false;
    }
  }, [action, controller, onCompleted]);

  // 自动轮询绑定状态：用户在渠道发送配对码后即可自动继续
  useEffect(() => {
    let active = true;
    const timer = window.setInterval(() => {
      void integrationsApi
        .getChannelStatus(controller.api, channel)
        .then((st) => {
          if (!active || !(st.external_user_id || strField(st, 'bound_open_id'))) return;
          setNotice(zh ? `检测到${channelLabel}私聊已绑定，正在继续引导…` : `${channelLabel} account paired, continuing…`);
          void confirmBound();
        })
        .catch(() => {});
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [channel, channelLabel, confirmBound, controller, zh]);

  const copyCommand = async () => {
    if (!commandText) return;
    try {
      await navigator.clipboard.writeText(commandText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const checkBinding = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const st = await integrationsApi.getChannelStatus(controller.api, channel);
      if (st.external_user_id || strField(st, 'bound_open_id')) {
        setNotice(zh ? `${channelLabel}私聊已绑定，正在继续引导…` : `${channelLabel} account paired, continuing…`);
        await confirmBound();
      } else {
        setError(
          zh
            ? `尚未检测到绑定记录，请先在${channelLabel}机器人私聊中发送「${commandText || '绑定 <配对码>'}」，并确认应用已发布且开启接收消息事件。`
            : `No ${channelLabel} pairing detected yet. Send the bind command to the bot in ${channelLabel} DM first.`,
        );
      }
    } catch (err) {
      setError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const regenerateCode = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await integrationsApi.generateChannelBindCode(controller.api, channel);
      if (res.code) {
        setCode(res.code);
        setNotice(zh ? `已重新生成配对码，请在${channelLabel}私聊发送新指令。` : 'Generated a new pairing code.');
      }
    } catch (err) {
      setError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await controller.respondAction(action, {
        decision: 'deny',
        feedback: zh ? '用户暂不绑定飞书私聊' : 'User skipped Feishu pairing for now',
      });
      onCompleted?.();
    } catch (err) {
      if (isAlreadyHandled(err)) {
        onCompleted?.();
      } else {
        setError(pendingActionError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupCardShell
      slug={channel}
      appName={channelLabel}
      badge={zh ? '引导设置' : 'Setup'}
      title={isFeishu ? (zh ? '绑定飞书私聊账号' : 'Pair Feishu direct message') : (zh ? `绑定 ${channelLabel} 私聊账号` : `Pair ${channelLabel} direct message`)}
      subtitle={
        zh
          ? `打开飞书找到刚创建的机器人，在私聊窗口发送下方指令（约 ${expiresMin} 分钟内有效），发送后会自动识别。`
          : `Send the command below to your Feishu bot in DM (valid for ~${expiresMin} min).`
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-muted/40 px-3.5 py-2.5">
        <code className="font-mono text-base font-semibold tracking-wide text-foreground select-all">
          {commandText || (zh ? '请点击重新生成配对码' : 'Click regenerate to create a code')}
        </code>
        <div className="flex items-center gap-1.5">
          {commandText && (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void copyCommand()}>
              {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
              {copied ? (zh ? '已复制' : 'Copied') : (zh ? '复制指令' : 'Copy')}
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void regenerateCode()}>
            <RefreshCw data-icon="inline-start" />
            {zh ? '换一个' : 'Regenerate'}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void checkBinding()}>
          {busy && <Loader2 className="animate-spin" data-icon="inline-start" />}
          {zh ? '我已发送，检查绑定' : 'I sent it, verify'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ml-auto text-muted-foreground"
          disabled={busy}
          onClick={() => void dismiss()}
        >
          {zh ? '稍后再说' : 'Later'}
        </Button>
      </div>

      {notice && (
        <div role="status" className="flex items-center gap-1.5 text-xs text-primary">
          <Check className="size-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs wrap-anywhere text-destructive">
          {error}
        </div>
      )}
    </SetupCardShell>
  );
}

function AppConnectCard({
  action,
  controller,
  zh,
  onCompleted,
}: {
  action: PendingCard;
  controller: CloudBotBridgeController;
  zh: boolean;
  onCompleted?: () => void;
}) {
  const preview = action.preview;
  const fallbackSlug = preview?.slug || argAppOf(action) || preview?.app_id || '';
  const [catalog, setCatalog] = useState<Schemas['CatalogApp'] | null>(null);
  const [endpoint, setEndpoint] = useState(preview?.endpoint_url || '');
  const endpointEditedRef = useRef(false);
  const [token, setToken] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [oauthStarted, setOAuthStarted] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [device, setDevice] = useState<Schemas['DeviceFlowStatus'] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void integrationsApi
      .listAppsCatalog(controller.api)
      .then((res) => {
        if (!active || !res.apps.length) return;
        const target = fallbackSlug.toLowerCase();
        const appId = (preview?.app_id || '').toLowerCase();
        const found = res.apps.find(
          (a) =>
            (target && (a.slug.toLowerCase() === target || a.app_id.toLowerCase() === target)) ||
            (appId && a.app_id.toLowerCase() === appId),
        );
        if (!found) return;
        setCatalog(found);
        if (found.endpoint_url && !endpointEditedRef.current) {
          setEndpoint((prev) => prev || found.endpoint_url);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [controller, fallbackSlug, preview?.app_id]);

  const slug = catalog?.slug || fallbackSlug;
  const title = catalog?.title || preview?.title || slug || (zh ? '外部应用' : 'External app');
  const description = catalog?.description || preview?.description;
  const authType = catalog?.auth_type || preview?.auth_type || 'token';
  const tokenHint = catalog?.token_hint || preview?.token_hint;
  const tokenCreateUrl = catalog?.token_create_url || preview?.token_create_url;
  const caps = resolveAppAuthCapabilities(
    catalog ?? {
      slug,
      auth_type: (authType === 'oauth' || authType === 'none' ? authType : 'token') as Schemas['CatalogApp']['auth_type'],
      endpoint_url: preview?.endpoint_url || endpoint,
      endpoint_ready: preview?.endpoint_ready,
      auth_ready: preview?.auth_ready,
      needs_user_client: preview?.needs_user_client,
      supports_device_flow: preview?.supports_device_flow,
    },
  );
  const devicePending = device?.state === 'pending';

  // GitHub Device Code 轮询
  useEffect(() => {
    if (!devicePending || !slug) return;
    let active = true;
    const timer = window.setInterval(() => {
      // 服务端按应用 slug 记录设备码流程，flowID 即 slug。
      void integrationsApi
        .getAppDeviceFlowStatus(controller.api, slug)
        .then((st) => {
          if (!active) return;
          if (st.state === 'done') {
            setDevice(st);
            setNotice(zh ? `已连接「${title}」，正在继续引导…` : `Connected ${title}, continuing…`);
            onCompleted?.();
          } else if (st.state === 'pending') {
            setDevice(st);
          } else {
            setDevice(null);
            setError(st.error || (zh ? '设备码已失效，请重试。' : 'Device code expired. Try again.'));
          }
        })
        .catch(() => {});
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [controller, devicePending, onCompleted, slug, title, zh]);

  // OAuth 网页授权后自动检测连接（BroadcastChannel + 切回聚焦 + 2s 轮询）
  useEffect(() => {
    if (!oauthStarted || !slug) return;
    return watchOAuthCompletion({
      api: controller.api,
      slug,
      onConnected: () => {
        setNotice(zh ? `已连接「${title}」，正在继续引导…` : `Connected ${title}, continuing…`);
        onCompleted?.();
      },
    });
  }, [controller, oauthStarted, onCompleted, slug, title, zh]);

  const connectWithToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !slug) return;
    if (!endpoint.trim()) {
      setError(zh ? '请填写服务地址。' : 'Enter the service endpoint.');
      return;
    }
    if (authType !== 'none' && !token.trim()) {
      setError(zh ? '请填写访问令牌 / API Key。' : 'Enter an access token.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // 不传 botId：带 bot_id 连接会静默授权该同事，授权由 app_grant 卡片单独确认。
      await integrationsApi.connectCatalogApp(controller.api, slug, {
        endpointUrl: endpoint.trim(),
        token: token.trim(),
      });
      setToken('');
      setNotice(zh ? `已连接「${title}」，正在继续引导…` : `Connected ${title}, continuing…`);
      onCompleted?.();
    } catch (err) {
      setError((zh ? '连接失败：' : 'Connection failed: ') + errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const startOAuth = async () => {
    if (busy || !slug) return;
    if (caps.needsUserClient && (!clientId.trim() || !clientSecret.trim())) {
      setError(zh ? '请先填写 Client ID 和 Client Secret。' : 'Enter Client ID and Client Secret first.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const trimmedEndpoint = endpoint.trim();
      const res = await integrationsApi.startAppOAuth(controller.api, slug, {
        ...(clientId.trim() ? { clientId: clientId.trim() } : {}),
        ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
        ...(trimmedEndpoint && trimmedEndpoint !== (catalog?.endpoint_url || preview?.endpoint_url || '')
          ? { endpointUrl: trimmedEndpoint }
          : {}),
      });
      setClientSecret('');
      if (!res.authorize_url) throw new Error(zh ? '未收到网页登录地址。' : 'Missing authorization link.');
      window.open(res.authorize_url, '_blank', 'noopener,noreferrer');
      setOAuthStarted(true);
    } catch (err) {
      setError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const checkOAuth = async () => {
    if (busy || !slug) return;
    setBusy(true);
    setError('');
    try {
      const res = await integrationsApi.listEcosystemConnections(controller.api);
      const saved = res.connections.find((c) => c.slug.toLowerCase() === slug.toLowerCase() && c.status === 'ok');
      if (!saved) {
        setError(zh ? '尚未完成网页授权，请在浏览器确认后再点检查。' : 'Web authorization not completed yet.');
        return;
      }
      setNotice(zh ? `已连接「${title}」，正在继续引导…` : `Connected ${title}, continuing…`);
      onCompleted?.();
    } catch (err) {
      setError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const startDeviceFlow = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const st = await integrationsApi.startAppDeviceFlow(controller.api, {
        ...(slug ? { slug } : {}),
        ...(clientId.trim() ? { client_id: clientId.trim() } : {}),
      });
      setDevice(st);
      if (st.verification_uri) {
        window.open(st.verification_uri, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  };

  const cancelDeviceFlow = async () => {
    if (!slug) return;
    try {
      await integrationsApi.cancelAppDeviceFlow(controller.api, slug);
    } catch {
      // ignore cancel errors
    }
    setDevice(null);
  };

  const dismiss = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await controller.respondAction(action, {
        decision: 'deny',
        feedback: zh ? `用户暂不连接「${title}」` : `User skipped connecting ${title}`,
      });
      onCompleted?.();
    } catch (err) {
      if (isAlreadyHandled(err)) {
        onCompleted?.();
      } else {
        setError(pendingActionError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupCardShell
      slug={slug || 'app'}
      appName={title}
      icon={catalog?.icon}
      badge={zh ? '引导设置' : 'Setup'}
      title={zh ? `连接「${title}」` : `Connect ${title}`}
      subtitle={
        description ||
        (zh
          ? '凭据仅加密保存在云端，不会发送给对话模型；连接成功后将自动继续引导。'
          : 'Credentials are stored encrypted in the cloud; setup resumes automatically.')
      }
    >
      {(caps.canOneClickOAuth || caps.canOneClickDevice) && (
        <div className="flex flex-wrap items-center gap-2">
          {caps.canOneClickOAuth && (
            <Button type="button" size="sm" disabled={busy || devicePending} onClick={() => void startOAuth()}>
              {busy ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <ExternalLink data-icon="inline-start" />}
              {zh ? `使用 ${title} 登录授权` : `Sign in with ${title}`}
            </Button>
          )}
          {caps.canOneClickDevice && !caps.canOneClickOAuth && !devicePending && (
            <Button type="button" size="sm" disabled={busy} onClick={() => void startDeviceFlow()}>
              {busy ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <KeyRound data-icon="inline-start" />}
              {zh ? `使用设备码登录 ${title}` : `Device code sign-in`}
            </Button>
          )}
          {caps.canOneClickOAuth && caps.supportsDevice && !devicePending && (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void startDeviceFlow()}>
              <KeyRound data-icon="inline-start" />
              {zh ? '设备码登录' : 'Device code sign-in'}
            </Button>
          )}
          {oauthStarted && (
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void checkOAuth()}>
              <Loader2 className="animate-spin" data-icon="inline-start" />
              {zh ? '等待授权中（点击立即检查）' : 'Waiting… (check now)'}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ml-auto text-muted-foreground"
            disabled={busy}
            onClick={() => void dismiss()}
          >
            {zh ? '暂不连接' : 'Later'}
          </Button>
        </div>
      )}

      {devicePending && device && (
        <Alert>
          <KeyRound />
          <AlertDescription className="space-y-2">
            <div className="text-xs wrap-anywhere">
              {zh ? '在浏览器打开 ' : 'Open '}
              <a
                href={device.verification_uri}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-primary underline"
              >
                {device.verification_uri}
              </a>
              {zh ? '，输入设备码 ' : ' and enter '}
              <strong className="font-mono text-sm select-all">{device.user_code}</strong>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => void cancelDeviceFlow()}>
              {zh ? '取消设备码' : 'Cancel device code'}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {(caps.canOneClickOAuth || caps.canOneClickDevice) && (
        <button
          type="button"
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setShowAdvanced((v) => !v)}
        >
          {showAdvanced ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          {zh ? '高级选项（自定义地址 / 手动令牌）' : 'Advanced options (custom endpoint / manual token)'}
        </button>
      )}

      {(!(caps.canOneClickOAuth || caps.canOneClickDevice) || showAdvanced) && (
        <form onSubmit={(e) => void connectWithToken(e)} className="space-y-3">
          {tokenCreateUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/30 px-3 py-2">
              <span className="text-xs text-foreground">
                {zh ? `① 前往 ${title} 生成访问令牌` : `1. Generate a token on ${title}`}
              </span>
              <a
                href={tokenCreateUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary hover:bg-primary/15"
              >
                {zh ? '打开令牌生成页' : 'Open token page'}
                <ExternalLink className="size-3" />
              </a>
            </div>
          )}

          <FieldGroup className="gap-2.5">
            {(!caps.hideEndpointByDefault || showAdvanced) && (
              <Field data-disabled={busy || undefined}>
                <FieldLabel htmlFor="onboarding-app-endpoint">{zh ? '服务地址' : 'Endpoint'}</FieldLabel>
                <Input
                  id="onboarding-app-endpoint"
                  value={endpoint}
                  onChange={(e) => {
                    endpointEditedRef.current = true;
                    setEndpoint(e.target.value);
                  }}
                  placeholder="https://..."
                  disabled={busy}
                  autoComplete="off"
                  spellCheck={false}
                />
              </Field>
            )}

            {caps.needsUserClient && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field data-disabled={busy || undefined}>
                  <FieldLabel htmlFor="onboarding-app-client-id">Client ID</FieldLabel>
                  <Input
                    id="onboarding-app-client-id"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    disabled={busy}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </Field>
                <Field data-disabled={busy || undefined}>
                  <FieldLabel htmlFor="onboarding-app-client-secret">Client Secret</FieldLabel>
                  <Input
                    id="onboarding-app-client-secret"
                    type="password"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    disabled={busy}
                    autoComplete="off"
                  />
                </Field>
              </div>
            )}

            {authType !== 'none' && (
              <Field data-disabled={busy || undefined}>
                <FieldLabel htmlFor="onboarding-app-token">
                  {tokenCreateUrl
                    ? (zh ? '② 粘贴访问令牌' : '2. Paste access token')
                    : (zh ? '访问令牌 / API Key' : 'Access token / API Key')}
                </FieldLabel>
                <Input
                  id="onboarding-app-token"
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder={zh ? '粘贴个人访问令牌（不会出现在聊天记录中）' : 'Paste access token'}
                  disabled={busy}
                  autoComplete="off"
                />
                {tokenHint && <FieldDescription>{tokenHint}</FieldDescription>}
              </Field>
            )}
          </FieldGroup>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {caps.needsUserClient && (
              <Button
                type="button"
                size="sm"
                disabled={busy || !clientId.trim() || !clientSecret.trim()}
                onClick={() => void startOAuth()}
              >
                <ExternalLink data-icon="inline-start" />
                {zh ? `使用 ${title} 网页授权` : `Sign in with ${title}`}
              </Button>
            )}
            <Button
              type="submit"
              size="sm"
              variant={caps.needsUserClient ? 'outline' : 'default'}
              disabled={busy || !slug || !endpoint.trim() || (authType !== 'none' && !token.trim())}
            >
              {busy && <Loader2 className="animate-spin" data-icon="inline-start" />}
              {zh ? '连接并继续' : 'Connect & continue'}
            </Button>
            {caps.supportsDevice && !caps.canOneClickOAuth && !caps.canOneClickDevice && !devicePending && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void startDeviceFlow()}>
                <KeyRound data-icon="inline-start" />
                {zh ? '设备码登录' : 'Device code'}
              </Button>
            )}
            {!(caps.canOneClickOAuth || caps.canOneClickDevice) && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="ml-auto text-muted-foreground"
                disabled={busy}
                onClick={() => void dismiss()}
              >
                {zh ? '暂不连接' : 'Later'}
              </Button>
            )}
          </div>
        </form>
      )}

      {notice && (
        <div role="status" className="flex items-center gap-1.5 text-xs text-primary">
          <Check className="size-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs wrap-anywhere text-destructive">
          {error}
        </div>
      )}
    </SetupCardShell>
  );
}

function AppGrantCard({
  action,
  botName,
  controller,
  zh,
  onCompleted,
}: {
  action: PendingCard;
  botName?: string;
  controller: CloudBotBridgeController;
  zh: boolean;
  onCompleted?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const slug = action.preview?.slug || argAppOf(action) || 'app';
  const appTitle = action.preview?.title || action.preview?.slug || argAppOf(action) || (zh ? '外部应用' : 'External app');
  const colleague = botName || (zh ? '当前同事' : 'this teammate');

  const respond = async (decision: 'allow_once' | 'deny') => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await controller.respondAction(action, {
        decision,
        ...(decision === 'deny'
          ? { feedback: zh ? `用户暂不授权使用「${appTitle}」` : `User declined granting ${appTitle}` }
          : {}),
      });
      onCompleted?.();
    } catch (err) {
      if (isAlreadyHandled(err)) {
        onCompleted?.();
      } else {
        setError(pendingActionError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupCardShell
      slug={slug}
      appName={appTitle}
      badge={zh ? '应用授权' : 'App access'}
      title={zh ? `授权「${colleague}」使用「${appTitle}」` : `Grant ${colleague} access to ${appTitle}`}
      subtitle={
        zh
          ? `授权后，${colleague} 可按你的权限调用「${appTitle}」工具；写操作仍会按安全规则单独确认，且随时可在同事设置中撤销。`
          : `${colleague} will be able to use ${appTitle} with your permissions. Write actions still ask for confirmation.`
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void respond('allow_once')}>
          {busy ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <ShieldCheck data-icon="inline-start" />}
          {zh ? '授权并继续' : 'Grant & continue'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ml-auto text-muted-foreground"
          disabled={busy}
          onClick={() => void respond('deny')}
        >
          {zh ? '暂不授权' : 'Not now'}
        </Button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs wrap-anywhere text-destructive">
          {error}
        </div>
      )}
    </SetupCardShell>
  );
}

export function OnboardingSetupCard({
  kind,
  action,
  botName,
  controller,
  onCompleted,
}: OnboardingSetupCardProps) {
  const zh = useI18n().language === 'zh-CN';
  switch (kind) {
    case 'channel_connect':
      return <FeishuConnectCard action={action} controller={controller} zh={zh} onCompleted={onCompleted} />;
    case 'channel_pair':
      return <FeishuPairCard action={action} controller={controller} zh={zh} onCompleted={onCompleted} />;
    case 'app_connect':
      return <AppConnectCard action={action} controller={controller} zh={zh} onCompleted={onCompleted} />;
    case 'app_grant':
      return <AppGrantCard action={action} botName={botName} controller={controller} zh={zh} onCompleted={onCompleted} />;
  }
}
