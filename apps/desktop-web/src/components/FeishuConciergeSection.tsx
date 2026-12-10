/** 飞书外勤管家专属：飞书应用连接（扫码或 App ID）、私聊配对、外出模式。其他同事没有这些能力，不显示。 */
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Moon, QrCode } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Field, FieldGroup, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { FeishuScanStatusInfo, FeishuStatusInfo } from '../botClient.ts';

/** 服务端以 role 为 feishu 识别飞书外勤管家（见 controld 的 BotFeishuOnboardingToolSpecs）。 */
export const isFeishuConcierge = (bot: { role?: string } | null | undefined) => bot?.role === 'feishu';

interface FeishuConciergeSectionProps {
  controller: CloudBotBridgeController;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

const errMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function FeishuConciergeSection({ controller, onStatus, onError }: FeishuConciergeSectionProps) {
  const [info, setInfo] = useState<FeishuStatusInfo | null>(null);
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [bindInstruction, setBindInstruction] = useState<string | null>(null);
  const [scan, setScan] = useState<FeishuScanStatusInfo | null>(null);
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const st = await controller.callCloudRpc<FeishuStatusInfo>('channel.feishu.status', {});
      setInfo(st);
      if (st?.app_id) setAppId(st.app_id);
    } catch (e) {
      onError(errMessage(e));
    }
  }, [controller, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  // 扫码创建应用：轮询到完成为止
  useEffect(() => {
    if (scan?.status !== 'pending') return;
    const t = setInterval(() => {
      void controller
        .callCloudRpc<FeishuScanStatusInfo>('channel.feishu.scan.status', {})
        .then(async (st) => {
          setScan(st);
          if (st.status === 'connected') {
            onStatus(`飞书应用已创建并连接（App ID：${st.app_id ?? ''}）`);
            await load();
          }
        })
        .catch(() => {});
    }, 2000);
    return () => clearInterval(t);
  }, [controller, load, onStatus, scan?.status]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    onError(null);
    try {
      await task();
    } catch (e) {
      onError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const startScan = () =>
    run(async () => {
      setScan(await controller.callCloudRpc<FeishuScanStatusInfo>('channel.feishu.scan.start', {}));
    });

  const saveManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!appId.trim()) return;
    void run(async () => {
      const saved = await controller.callCloudRpc<FeishuStatusInfo>('channel.feishu.configure', {
        app_id: appId.trim(),
        ...(appSecret.trim() ? { app_secret: appSecret.trim() } : {}),
      });
      setInfo(saved);
      setAppSecret('');
      setManual(false);
      onStatus('飞书应用配置已加密保存');
    });
  };

  const genBindCode = () =>
    run(async () => {
      const res = await controller.callCloudRpc<{ instruction: string }>('channel.feishu.bind_code', {});
      setBindInstruction(res.instruction);
    });

  const toggleAway = () =>
    run(async () => {
      const next = !info?.away;
      await controller.callCloudRpc('channel.feishu.set_away', { away: next });
      onStatus(next ? '已开启外出模式：审批与进展会推送到飞书，回到桌面发消息后自动关闭' : '已关闭外出模式');
      await load();
    });

  const connected = Boolean(info?.app_id);
  const bound = Boolean(info?.bound_open_id);

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-3" aria-label="飞书接入">
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-xs font-semibold text-foreground">飞书接入</h3>
        <span className="flex items-center gap-1.5 text-2xs text-muted-foreground">
          <i className={cn('size-2 rounded-full', bound ? 'bg-success' : connected ? 'bg-warning' : 'bg-muted-foreground/40')} aria-hidden />
          {bound ? '已绑定飞书账号' : connected ? '应用已连接，待绑定账号' : '未连接'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={connected ? 'outline' : 'default'} disabled={busy} onClick={() => void startScan()}>
          <QrCode data-icon="inline-start" />
          {connected ? '扫码更换应用' : '扫码创建应用'}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setManual((v) => !v)} aria-expanded={manual}>
          用 App ID 连接
        </Button>
        {scan?.status === 'pending' && scan.qr_url && (
          <a href={scan.qr_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-2xs text-primary underline">
            在飞书里打开扫码页 <ExternalLink className="size-2.5" />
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
                placeholder={info?.secret_mask ? `已保存（${info.secret_mask}），留空保持不变` : undefined}
                disabled={busy}
                autoComplete="off"
              />
            </Field>
          </FieldGroup>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setManual(false)}>
              取消
            </Button>
            <Button type="submit" size="sm" disabled={busy || !appId.trim()}>
              保存
            </Button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <Button size="sm" variant="secondary" disabled={busy || !connected} onClick={() => void genBindCode()}>
          生成一次性配对码
        </Button>
        <Button size="sm" variant={info?.away ? 'default' : 'outline'} disabled={busy || !connected} aria-pressed={Boolean(info?.away)} onClick={() => void toggleAway()} title="离开电脑时开启，回到桌面发消息自动关闭">
          <Moon data-icon="inline-start" />
          {info?.away ? '外出模式已开启' : '开启外出模式'}
        </Button>
      </div>

      {bindInstruction && (
        <p className="m-0 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-2 font-mono text-2xs text-foreground [overflow-wrap:anywhere]">{bindInstruction}</p>
      )}
    </section>
  );
}
