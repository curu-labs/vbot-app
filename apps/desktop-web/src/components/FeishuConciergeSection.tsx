/** 飞书外勤管家专属：飞书应用连接（扫码或 App ID）、私聊配对、外出模式与待办超时推送策略。 */
import { useCallback, useEffect, useState } from 'react';
import { Bell, ExternalLink, Moon, QrCode } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Field, FieldGroup, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { SwitchControl } from '@vbot/ui/components/SwitchControl';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { integrationsApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';

type ChannelStatus = components['schemas']['ChannelStatusView'];
type ChannelOnboardingStatus = components['schemas']['ChannelOnboardingStatus'];

function strField(obj: Record<string, unknown> | null | undefined, key: string): string {
  const v = obj?.[key];
  return typeof v === 'string' ? v : '';
}

/**
 * 接入引导状态接口路径里的默认 flowID（未返回具体 flow_id 时的兜底值）。
 */
export const FEISHU_SCAN_FLOW_ID = 'current';

const PUSH_DELAY_PRESETS = [
  { sec: 30, zh: '30 秒', en: '30s' },
  { sec: 60, zh: '1 分钟', en: '1 min' },
  { sec: 180, zh: '3 分钟', en: '3 min' },
  { sec: 300, zh: '5 分钟', en: '5 min' },
  { sec: 600, zh: '10 分钟', en: '10 min' },
  { sec: 0, zh: '立即', en: 'Immediate' },
] as const;

function formatPushDelay(sec: number, zh: boolean): string {
  if (sec <= 0) return zh ? '立即推送' : 'immediately';
  if (sec % 60 === 0) {
    const mins = sec / 60;
    return zh ? `${mins} 分钟` : `${mins} min`;
  }
  if (sec > 60) {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return zh ? `${mins} 分 ${rem} 秒` : `${mins}m ${rem}s`;
  }
  return zh ? `${sec} 秒` : `${sec}s`;
}

export interface FeishuPushPolicyControlsProps {
  controller: CloudBotBridgeController;
  info?: ChannelStatus | null;
  onUpdated?: (next: ChannelStatus) => void;
  onStatus?: (msg: string | null) => void;
  onError?: (msg: string | null) => void;
  standalone?: boolean;
}

/** 飞书待办超时推送策略：开关 + 可配置未响应超时时间（默认 3 分钟）。 */
export function FeishuPushPolicyControls({
  controller,
  info: externalInfo,
  onUpdated,
  onStatus,
  onError,
  standalone = false,
}: FeishuPushPolicyControlsProps) {
  const zh = useI18n().language.startsWith('zh');
  const [localInfo, setLocalInfo] = useState<ChannelStatus | null>(externalInfo ?? null);
  const info = externalInfo !== undefined ? externalInfo : localInfo;
  const pushEnabled = info?.push_enabled ?? true;
  const pushDelaySec = info?.push_delay_sec ?? 180;
  const [customSec, setCustomSec] = useState(String(pushDelaySec));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCustomSec(String(pushDelaySec));
  }, [pushDelaySec]);

  useEffect(() => {
    if (externalInfo !== undefined) return;
    let cancelled = false;
    void integrationsApi
      .getChannelStatus(controller.api, 'feishu')
      .then((st) => {
        if (!cancelled) setLocalInfo(st);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [controller, externalInfo]);

  const applyPolicy = async (patch: { push_enabled?: boolean; push_delay_sec?: number }) => {
    if (busy) return;
    setBusy(true);
    onError?.(null);
    try {
      const saved = await integrationsApi.setChannelPushPolicy(controller.api, 'feishu', patch);
      if (externalInfo === undefined) setLocalInfo(saved);
      onUpdated?.(saved);
      if (patch.push_enabled === false) {
        onStatus?.(zh ? '已关闭飞书消息推送' : 'Feishu push notifications disabled');
      } else if (patch.push_enabled === true) {
        onStatus?.(
          saved.push_delay_sec
            ? (zh ? `已开启飞书推送：未响应超过 ${formatPushDelay(saved.push_delay_sec, true)} 后推送` : `Feishu push enabled after ${formatPushDelay(saved.push_delay_sec, false)}`)
            : (zh ? '已开启飞书立即推送' : 'Feishu immediate push enabled'),
        );
      } else if (typeof patch.push_delay_sec === 'number') {
        onStatus?.(
          patch.push_delay_sec > 0
            ? (zh ? `飞书推送超时已设为 ${formatPushDelay(patch.push_delay_sec, true)}` : `Feishu push delay set to ${formatPushDelay(patch.push_delay_sec, false)}`)
            : (zh ? '已设为立即推送到飞书' : 'Set to push immediately to Feishu'),
        );
      }
    } catch (e) {
      onError?.(errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  const saveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(customSec.trim());
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 86400) {
      onError?.(zh ? '请输入 0 到 86400 之间的整数秒数' : 'Enter a whole number of seconds between 0 and 86400');
      return;
    }
    void applyPolicy({ push_delay_sec: parsed });
  };

  const connected = Boolean(info?.configured || info?.install_id || strField(info, 'app_id'));
  const bound = Boolean(info?.external_user_id || strField(info, 'bound_open_id'));

  const body = (
    <div className="space-y-2.5" data-slot="feishu-push-policy">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Bell className="size-3.5 text-muted-foreground" />
            <span>{zh ? '待办超时推送到飞书' : 'Push unanswered requests to Feishu'}</span>
          </div>
          <p className="m-0 text-2xs leading-relaxed text-muted-foreground">
            {!pushEnabled
              ? (zh ? '已关闭：待审批、提问、接管与外出通知均不再主动推送到飞书。' : 'Off: approvals, questions, takeovers and away updates will not push to Feishu.')
              : pushDelaySec > 0
                ? (zh
                  ? `在 App 端待办超过 ${formatPushDelay(pushDelaySec, true)} 未响应时自动推送到飞书；外出模式下立即推送。`
                  : `Pushes to Feishu if unanswered in the app after ${formatPushDelay(pushDelaySec, false)}. Immediate when away.`)
                : (zh ? '有新的审批、提问或接管请求时立即推送到飞书。' : 'Pushes new approvals, questions and takeovers to Feishu immediately.')}
          </p>
        </div>
        <SwitchControl
          checked={pushEnabled}
          disabled={busy}
          slot="feishu-push-enabled-switch"
          label={zh ? '开关飞书消息推送' : 'Toggle Feishu push notifications'}
          onToggle={() => void applyPolicy({ push_enabled: !pushEnabled })}
        />
      </div>

      {pushEnabled && (
        <div className="space-y-2 rounded-lg bg-muted/40 p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-2xs text-muted-foreground">
              {zh ? '未响应等待时间：' : 'Wait before pushing:'}
            </span>
            {PUSH_DELAY_PRESETS.map((preset) => {
              const active = pushDelaySec === preset.sec;
              return (
                <button
                  key={preset.sec}
                  type="button"
                  disabled={busy}
                  aria-pressed={active}
                  onClick={() => void applyPolicy({ push_delay_sec: preset.sec })}
                  className={cn(
                    'rounded-md px-2 py-0.5 text-2xs font-medium transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-background text-muted-foreground hover:text-foreground',
                  )}
                >
                  {zh ? preset.zh : preset.en}
                </button>
              );
            })}
          </div>
          <form onSubmit={saveCustom} className="flex items-center gap-2">
            <label htmlFor={standalone ? 'feishu-push-delay-global' : 'feishu-push-delay-drawer'} className="shrink-0 text-2xs text-muted-foreground">
              {zh ? '自定义（秒）' : 'Custom (sec)'}
            </label>
            <Input
              id={standalone ? 'feishu-push-delay-global' : 'feishu-push-delay-drawer'}
              type="number"
              min={0}
              max={86400}
              step={1}
              value={customSec}
              disabled={busy}
              onChange={(e) => setCustomSec(e.target.value)}
              className="h-7 w-24 text-xs"
            />
            <Button
              type="submit"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
              disabled={busy || customSec.trim() === String(pushDelaySec)}
            >
              {zh ? '应用' : 'Apply'}
            </Button>
          </form>
        </div>
      )}

      {standalone && !bound && (
        <p className="m-0 text-2xs text-muted-foreground">
          {connected
            ? (zh ? '飞书应用已连接，绑定飞书私聊后生效（在「飞书外勤管家」详情中配对）。' : 'Feishu app connected; pair your Feishu DM in Feishu assistant details.')
            : (zh ? '尚未连接飞书应用；完成「飞书外勤管家」接入后按此策略生效。' : 'Connect Feishu via the Feishu assistant to activate pushes.')}
        </p>
      )}
    </div>
  );

  if (standalone) {
    return (
      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="font-medium text-foreground">{zh ? '飞书消息推送' : 'Feishu notifications'}</div>
          <span className="flex items-center gap-1.5 text-2xs text-muted-foreground">
            <i className={cn('size-2 rounded-full', bound ? 'bg-success' : connected ? 'bg-warning' : 'bg-muted-foreground/40')} aria-hidden />
            {bound ? (zh ? '已绑定飞书' : 'Bound') : connected ? (zh ? '待绑定私聊' : 'Unpaired') : (zh ? '未连接' : 'Not connected')}
          </span>
        </div>
        {body}
      </div>
    );
  }

  return <div className="border-t border-border pt-3">{body}</div>;
}

/** 服务端以 role 为 feishu 识别飞书外勤管家（见 controld 的 BotFeishuOnboardingToolSpecs）。 */
export const isFeishuConcierge = (bot: { role?: string } | null | undefined) => bot?.role === 'feishu';

interface FeishuConciergeSectionProps {
  controller: CloudBotBridgeController;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export function FeishuConciergeSection({ controller, onStatus, onError }: FeishuConciergeSectionProps) {
  const zh = useI18n().language.startsWith('zh');
  const [info, setInfo] = useState<ChannelStatus | null>(null);
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [bindInstruction, setBindInstruction] = useState<string | null>(null);
  const [scan, setScan] = useState<ChannelOnboardingStatus | null>(null);
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const st = await integrationsApi.getChannelStatus(controller.api, 'feishu');
      setInfo(st);
      const id = strField(st, 'app_id') || st.install_id || '';
      if (id) setAppId(id);
    } catch (e) {
      onError(errorMessageForUi(e));
    }
  }, [controller, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  // 扫码创建应用：轮询到完成为止
  useEffect(() => {
    if (scan?.status !== 'pending') return;
    const flowId = scan.flow_id || FEISHU_SCAN_FLOW_ID;
    const t = setInterval(() => {
      void integrationsApi
        .getChannelOnboardingStatus(controller.api, 'feishu', flowId)
        .then(async (st) => {
          setScan(st);
          if (st.status === 'connected') {
            const connectedAppId = strField(st, 'app_id') || st.install_id || '';
            onStatus(zh ? `飞书应用已创建并连接（App ID：${connectedAppId}）` : `Feishu app created and connected (App ID: ${connectedAppId})`);
            await load();
          }
        })
        .catch(() => {});
    }, 2000);
    return () => clearInterval(t);
  }, [controller, load, onStatus, scan?.flow_id, scan?.status, zh]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    onError(null);
    try {
      await task();
    } catch (e) {
      onError(errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  const startScan = () =>
    run(async () => {
      setScan(await integrationsApi.startChannelOnboarding(controller.api, 'feishu'));
    });

  const saveManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!appId.trim()) return;
    void run(async () => {
      const saved = await integrationsApi.configureChannel(controller.api, 'feishu', {
        app_id: appId.trim(),
        ...(appSecret.trim() ? { app_secret: appSecret.trim() } : {}),
      });
      setInfo(saved);
      setAppSecret('');
      setManual(false);
      onStatus(zh ? '飞书应用配置已加密保存' : 'Feishu app settings saved (encrypted)');
    });
  };

  const genBindCode = () =>
    run(async () => {
      const res = await integrationsApi.generateChannelBindCode(controller.api, 'feishu');
      setBindInstruction(res.instruction);
    });

  const toggleAway = () =>
    run(async () => {
      const next = !info?.away;
      await integrationsApi.setChannelAwayMode(controller.api, 'feishu', next);
      onStatus(next
        ? (zh ? '已开启外出模式：审批与进展会推送到飞书，回到桌面发消息后自动关闭' : 'Away mode on: approvals and progress will be pushed to Feishu. It turns off automatically when you send a message from the desktop.')
        : (zh ? '已关闭外出模式' : 'Away mode off'));
      await load();
    });

  const secretMask = strField(info, 'secret_mask');
  const connected = Boolean(info?.configured || info?.install_id || strField(info, 'app_id'));
  const bound = Boolean(info?.external_user_id || strField(info, 'bound_open_id'));

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-3" aria-label={zh ? '飞书接入' : 'Feishu integration'}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-xs font-semibold text-foreground">{zh ? '飞书接入' : 'Feishu integration'}</h3>
        <span className="flex items-center gap-1.5 text-2xs text-muted-foreground">
          <i className={cn('size-2 rounded-full', bound ? 'bg-success' : connected ? 'bg-warning' : 'bg-muted-foreground/40')} aria-hidden />
          {bound ? (zh ? '已绑定飞书账号' : 'Feishu account bound') : connected ? (zh ? '应用已连接，待绑定账号' : 'App connected; account not bound') : (zh ? '未连接' : 'Not connected')}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={connected ? 'outline' : 'default'} disabled={busy} onClick={() => void startScan()}>
          <QrCode data-icon="inline-start" />
          {connected ? (zh ? '扫码更换应用' : 'Scan to replace app') : (zh ? '扫码创建应用' : 'Scan to create app')}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setManual((v) => !v)} aria-expanded={manual}>
          {zh ? '用 App ID 连接' : 'Connect with App ID'}
        </Button>
        {scan?.status === 'pending' && scan.qr_url && (
          <a href={scan.qr_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-2xs text-primary underline">
            {zh ? '在飞书里打开扫码页' : 'Open scan page in Feishu'} <ExternalLink className="size-2.5" />
          </a>
        )}
      </div>

      {manual && (
        <form onSubmit={saveManual} className="space-y-3 rounded-lg bg-muted/40 p-3">
          <FieldGroup className="gap-3">
            <Field data-disabled={busy || undefined}>
              <FieldLabel htmlFor="feishu-app-id">App ID</FieldLabel>
              <Input id="feishu-app-id" value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="cli_xxx" disabled={busy} autoComplete="off" spellCheck={false} />
            </Field>
            <Field data-disabled={busy || undefined}>
              <FieldLabel htmlFor="feishu-app-secret">App Secret</FieldLabel>
              <Input
                id="feishu-app-secret"
                type="password"
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
                placeholder={secretMask ? (zh ? `已保存（${secretMask}），留空保持不变` : `Saved (${secretMask}); leave blank to keep`) : undefined}
                disabled={busy}
                autoComplete="off"
              />
            </Field>
          </FieldGroup>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setManual(false)}>
              {zh ? '取消' : 'Cancel'}
            </Button>
            <Button type="submit" size="sm" disabled={busy || !appId.trim()}>
              {zh ? '保存' : 'Save'}
            </Button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <Button size="sm" variant="secondary" disabled={busy || !connected} onClick={() => void genBindCode()}>
          {zh ? '生成一次性配对码' : 'Generate one-time pairing code'}
        </Button>
        <Button size="sm" variant={info?.away ? 'default' : 'outline'} disabled={busy || !connected} aria-pressed={Boolean(info?.away)} onClick={() => void toggleAway()} title={zh ? '离开电脑时开启，回到桌面发消息自动关闭' : 'Turn on when away from your computer; turns off when you send a message from the desktop'}>
          <Moon data-icon="inline-start" />
          {info?.away ? (zh ? '外出模式已开启' : 'Away mode on') : (zh ? '开启外出模式' : 'Turn on away mode')}
        </Button>
      </div>

      {bindInstruction && (
        <p className="m-0 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-2 font-mono text-2xs text-foreground [overflow-wrap:anywhere]">{bindInstruction}</p>
      )}

      <FeishuPushPolicyControls
        controller={controller}
        info={info}
        onUpdated={setInfo}
        onStatus={onStatus}
        onError={onError}
      />
    </section>
  );
}
