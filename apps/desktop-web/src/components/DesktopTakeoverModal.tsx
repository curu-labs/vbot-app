import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, Hand, Loader2, Monitor, RefreshCw, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@vbot/ui/components/dialog';
import { Button } from '@vbot/ui/components/button';
import { cn } from '@vbot/ui/lib/utils';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary } from '../botClient.ts';
import { accountApi, botsApi } from '../api/domains/index.ts';
import { errorMessageForUi, isApiError } from '../api/errors.ts';
import type { components } from '../api/types.ts';
import {
  connectDesktop,
  DesktopNotReadyError,
  DesktopUrlError,
  isSessionLost,
  resolveDesktopUrl,
  sessionKey,
  type DesktopPhase,
} from './desktopConnect.ts';

type TakeoverLeaseInfo = components['schemas']['TakeoverLeaseView'];

interface DesktopTakeoverModalProps {
  open: boolean;
  bot: BotSummary | null;
  initialTargetUrl?: string;
  autoAcquire?: boolean;
  controller: CloudBotBridgeController;
  onClose: () => void;
  onReleased?: () => void;
}

/** 旧版让用户手填 noVNC 地址时存的键，现在由服务端签发，启动时清掉残留。 */
const LEGACY_VNC_URL_KEY = 'vbot.desktopVncUrl.v1';

type DesktopState =
  | { phase: 'idle' }
  | { phase: DesktopPhase }
  | { phase: 'ready'; url: string }
  | { phase: 'error'; message: string };

function desktopErrorMessage(err: unknown, zh: boolean): string {
  if (err instanceof DesktopNotReadyError) {
    return zh ? '云电脑启动较慢，暂时还没准备好，请稍后重试。' : 'The cloud computer is taking a while to start. Please try again shortly.';
  }
  if (err instanceof DesktopUrlError) {
    return zh ? '服务端返回的桌面地址无效，请联系管理员。' : 'The server returned an invalid desktop address. Contact your administrator.';
  }
  if (isApiError(err) && (err.isNotFound || err.isUnsupported)) {
    return zh ? '当前服务端暂不支持云电脑桌面，请联系管理员升级服务端。' : 'This server does not support the cloud desktop yet. Ask your administrator to upgrade it.';
  }
  return errorMessageForUi(err);
}

const PHASE_TEXT: Record<DesktopPhase, { zh: string; en: string }> = {
  checking: { zh: '正在检查云电脑状态…', en: 'Checking the cloud computer…' },
  waking: { zh: '正在唤醒云电脑，首次可能需要一分钟左右…', en: 'Waking the cloud computer. This may take about a minute…' },
  connecting: { zh: '正在连接云电脑画面…', en: 'Connecting to the cloud computer screen…' },
};

/**
 * Remote desktop of an employee's cloud computer. A takeover the employee asked
 * for (pending action kind "takeover") is completed only by `takeover.release`,
 * which returns the control and resolves those actions (`resolved_action_ids`).
 */

export function DesktopTakeoverModal({
  open,
  bot,
  initialTargetUrl,
  autoAcquire = false,
  controller,
  onClose,
  onReleased,
}: DesktopTakeoverModalProps) {
  const zh = useI18n().language.startsWith('zh');
  const botId = bot?.bot_id;
  const autoAcquired = useRef<string | null>(null);
  const version = useRef(0);
  const connIdRef = useRef<string>(`desk_${Math.random().toString(36).slice(2, 10)}`);
  const lastTouchRef = useRef<number>(0);
  const [lease, setLease] = useState<TakeoverLeaseInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [desk, setDesk] = useState<DesktopState>({ phase: 'idle' });
  const flowRef = useRef(0);
  // 切换语言不应让画面重新连接，所以语言放在 ref 里，不进 connect 的依赖。
  const zhRef = useRef(zh);
  zhRef.current = zh;
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [releaseNote, setReleaseNote] = useState('');

  useEffect(() => {
    if (!open) autoAcquired.current = null;
    setLease(null);
    setErrMsg(null);
    setReleaseNote('');
    return () => { version.current++; };
  }, [open, botId]);

  useEffect(() => {
    try { localStorage.removeItem(LEGACY_VNC_URL_KEY); } catch { /* storage may be disabled */ }
  }, []);

  // 登录会话失效（401 / 断开 / 切换账号或服务端）：立刻卸载画面、清空租约、作废所有在途请求，并关闭弹窗。
  // 不能留着旧 iframe 和“接管中”状态：它们属于已经失效的会话。
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dropSession = useCallback(() => {
    flowRef.current++;
    version.current++;
    setDesk({ phase: 'idle' });
    setLease(null);
    setBusy(false);
    setErrMsg(null);
    setReleaseNote('');
    onCloseRef.current();
  }, []);

  useEffect(() => {
    if (!open) return;
    const baseline = sessionKey(controller.getSnapshot().config);
    return controller.subscribe(() => {
      if (isSessionLost(baseline, controller.getSnapshot())) dropSession();
    });
  }, [open, controller, dropSession]);

  // 打开弹窗自动连接：必要时唤醒云电脑，再向服务端申请启动地址。
  const connect = useCallback(async () => {
    const flow = ++flowRef.current;
    // 记下发起时的登录会话：中途换了账号或服务端，旧响应一律丢弃，也不能拿新服务端地址去拼旧票据。
    const startSnap = controller.getSnapshot();
    const baseline = sessionKey(startSnap.config);
    const serverUrl = startSnap.config.serverUrl;
    const cancelled = () => flow !== flowRef.current || isSessionLost(baseline, controller.getSnapshot());
    setDesk({ phase: 'checking' });
    try {
      const vncUrl = await connectDesktop({
        getStatus: async () => (await accountApi.getMachineStatus(controller.api)).machine?.status,
        wake: async () => (await accountApi.wakeMachine(controller.api)).status,
        createSession: async () => (await accountApi.createDesktopSession(controller.api)).vnc_url,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        isCancelled: cancelled,
        onPhase: (phase) => { if (!cancelled()) setDesk({ phase }); },
      });
      if (vncUrl === undefined || cancelled()) return;
      setDesk({ phase: 'ready', url: resolveDesktopUrl(serverUrl, vncUrl) });
    } catch (e) {
      if (cancelled()) return;
      if (isApiError(e) && e.isUnauthorized) { dropSession(); return; }
      setDesk({ phase: 'error', message: desktopErrorMessage(e, zhRef.current) });
    }
  }, [controller, dropSession]);

  useEffect(() => {
    // 先清掉上一次的画面，避免重新打开时旧 iframe 带着过期 ticket 闪一下。
    setDesk({ phase: 'idle' });
    if (!open || !botId) return;
    void connect();
    return () => { flowRef.current++; };
  }, [open, botId, connect]);

  const isController = Boolean(lease?.active && lease.bot_id === botId && lease.conn_id === connIdRef.current);
  // This window took the latest lease: it can hand back even after the lease
  // lapsed while idle (C2 takeover.release).
  const canHandBack = Boolean(lease && lease.bot_id === botId && lease.conn_id === connIdRef.current);
  const lapsed = canHandBack && !isController;

  // 只读时让画面整体不可交互（pointer-events 只挡鼠标，inert 同时挡键盘焦点）。
  useEffect(() => {
    iframeRef.current?.toggleAttribute('inert', !isController);
  }, [isController, desk.phase]);

  const fetchStatus = useCallback(async () => {
    if (!botId) return;
    const request = version.current;
    try {
      const res = await botsApi.getTakeoverStatus(controller.api, botId);
      if (request === version.current) setLease(res);
    } catch (e) {
      // 登录失效不是“偶发轮询错误”：旧租约不能继续留着显示。
      if (request === version.current && isApiError(e) && e.isUnauthorized) dropSession();
      // 其余错误是偶发的，下一轮轮询会重试。
    }
  }, [botId, controller, dropSession]);

  const acquireControl = useCallback(async () => {
    if (!botId) return;
    const request = version.current;
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await botsApi.acquireTakeover(controller.api, botId, {
        conn_id: connIdRef.current,
        target_url: initialTargetUrl ?? '',
      });
      if (request !== version.current) return;
      setLease(res);
      lastTouchRef.current = Date.now();
    } catch (e) {
      if (request !== version.current) return;
      if (isApiError(e) && e.isUnauthorized) dropSession();
      else setErrMsg(errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  }, [botId, controller, dropSession, initialTargetUrl]);

  const releaseControl = useCallback(
    async () => {
      if (!botId || !canHandBack) return;
      const request = version.current;
      setBusy(true);
      setErrMsg(null);
      try {
        const res = await botsApi.releaseTakeover(controller.api, botId, connIdRef.current, releaseNote.trim());
        if (request !== version.current) return;
        if (!res?.released) {
          // Another window took the desktop since: nothing was handed back.
          setErrMsg(zh
            ? '交还没有生效：这个窗口已不再持有接管（可能已在其他窗口接管）。请重新接管后再交还。'
            : 'Hand-back failed: this window no longer holds the takeover (it may have been taken over in another window). Take over again, then hand back.');
          void fetchStatus();
          return;
        }
        setReleaseNote('');
        setLease({
          bot_id: botId,
          conn_id: '',
          active: false,
          taken_at_ms: 0,
          last_touch_ms: 0,
          lease_until_ms: 0,
        });
        onReleased?.();
        onClose();
      } catch (e) {
        if (request !== version.current) return;
        if (isApiError(e) && e.isUnauthorized) dropSession();
        else setErrMsg(errorMessageForUi(e));
      } finally {
        setBusy(false);
      }
    },
    [botId, canHandBack, controller, dropSession, fetchStatus, onClose, onReleased, releaseNote, zh],
  );

  useEffect(() => {
    if (!open || !botId) return;
    // A roster refresh replaces the bot object. Never take the lease a second time.
    if (autoAcquire && autoAcquired.current !== botId) {
      autoAcquired.current = botId;
      void acquireControl();
    } else {
      void fetchStatus();
    }
    const timer = setInterval(() => {
      void fetchStatus();
    }, 3000);
    // desktop_taken / desktop_released / takeover_resolved change the lease at once.
    const off = controller.onSessionEvent((evt) => {
      if (evt.kind !== 'desktop_taken' && evt.kind !== 'desktop_released' && evt.kind !== 'takeover_resolved') return;
      if (evt.payload?.bot_id === botId) void fetchStatus();
    });
    return () => {
      clearInterval(timer);
      off();
    };
  }, [open, botId, autoAcquire, acquireControl, controller, fetchStatus]);

  const handleUserInteraction = useCallback(() => {
    if (!isController || !botId) return;
    const now = Date.now();
    if (now - lastTouchRef.current < 15_000) return;
    lastTouchRef.current = now;
    void botsApi
      .touchTakeover(controller.api, botId, connIdRef.current)
      .then((res) => {
        if (res?.ok) return;
        // The lease ended (expired or taken elsewhere): back to watching.
        setErrMsg(zh ? '接管已超时或已在其他入口交还，请重新接管。' : 'The takeover timed out or was handed back elsewhere. Take over again.');
        void fetchStatus();
      })
      .catch(() => undefined);
  }, [botId, controller, fetchStatus, isController, zh]);

  if (!open || !bot) return null;

  const targetPage = initialTargetUrl || lease?.target_url || '';

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[84vh] flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-pop sm:max-w-[min(1024px,94vw)]"
        onMouseMove={handleUserInteraction}
        onKeyDown={handleUserInteraction}
      >
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 transition-colors',
            isController
              ? 'border-emerald-500/30 bg-emerald-500/12'
              : 'border-border bg-muted/40',
          )}
        >
          <div className="flex items-center gap-3">
            <Monitor
              className={cn('size-4', isController ? 'text-emerald-500' : 'text-muted-foreground')}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                <DialogTitle className="text-sm">{zh ? `${bot.name} 的云电脑` : `${bot.name}'s cloud computer`}</DialogTitle>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-medium',
                    isController
                      ? 'bg-emerald-500 text-white'
                      : 'bg-muted text-muted-foreground',
                  )}
                >
                  {isController ? (
                    <>
                      <Hand className="size-3" /> {zh ? '正在接管' : 'In control'}
                    </>
                  ) : lapsed ? (
                    <>
                      <Hand className="size-3" /> {zh ? '接管已暂停' : 'Takeover paused'}
                    </>
                  ) : (
                    <>
                      <Eye className="size-3" /> {zh ? '只读' : 'View only'}
                    </>
                  )}
                </span>
              </div>
              <div className="text-2xs text-muted-foreground">
                {zh
                  ? `关闭窗口会保留待办。确认交还后，${bot.name} 的所有接管待办将一并完成。`
                  : `Closing this window keeps the to-dos. Once you confirm the hand-back, all of ${bot.name}'s takeover to-dos will be completed.`}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void connect()}
              disabled={desk.phase === 'checking' || desk.phase === 'waking' || desk.phase === 'connecting'}
              title={zh ? '画面卡住或断开时重新连接' : 'Reconnect if the screen is stuck or disconnected'}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw className="size-3" />
              {zh ? '重新连接' : 'Reconnect'}
            </button>

            {canHandBack && (
              <input
                type="text"
                value={releaseNote}
                onChange={(e) => setReleaseNote(e.target.value)}
                placeholder={zh ? '交还说明（可选）' : 'Hand-back note (optional)'}
                aria-label={zh ? '交还说明' : 'Hand-back note'}
                className="h-7 w-40 rounded-md border border-border bg-background px-2 text-xs"
              />
            )}
            {lapsed && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void acquireControl()}>
                <Hand className="mr-1 size-3.5" />
                {zh ? '重新接管' : 'Take over again'}
              </Button>
            )}
            {canHandBack ? (
              <Button
                size="sm"
                variant="default"
                disabled={busy}
                onClick={() => void releaseControl()}
              >
                <CheckCircle2 className="mr-1 size-3.5" />
                {zh ? '已完成并交还' : 'Done, hand back'}
              </Button>
            ) : (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void acquireControl()}>
                <Hand className="mr-1 size-3.5" />
                {zh ? '接管操作' : 'Take over'}
              </Button>
            )}

            <button
              type="button"
              onClick={onClose}
              title={zh ? '仅关闭窗口，保留待办' : 'Close window only; keep to-dos'}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={zh ? '关闭云电脑桌面，保留待办' : 'Close cloud computer desktop; keep to-dos'}
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {errMsg && (
          <div className="mx-5 mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errMsg}
          </div>
        )}

        {/* Viewport Body */}
        <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-zinc-950 text-zinc-200">
          {desk.phase === 'ready' ? (
            <div className="relative h-full w-full">
              <iframe
                ref={iframeRef}
                title={`${bot.name} remote desktop`}
                src={desk.url}
                className="h-full w-full border-0"
              />
              {!isController && (
                <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
                  <span className="rounded-full bg-black/75 px-3.5 py-1.5 text-xs text-zinc-200">
                    {zh
                      ? '当前为只看模式，点击右上角「接管操作」即可输入账号或完成验证'
                      : 'View-only mode. Click "Take over" at the top right to enter credentials or complete verification.'}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-lg space-y-4 p-8 text-center">
              <Monitor className="mx-auto size-10 text-zinc-400" />
              {desk.phase === 'error' ? (
                <>
                  <h3 className="m-0 text-base font-semibold text-white">
                    {zh ? '无法连接到云电脑画面' : 'Could not connect to the cloud computer screen'}
                  </h3>
                  <p role="alert" className="m-0 text-xs leading-relaxed text-zinc-400">{desk.message}</p>
                  <Button size="sm" variant="secondary" onClick={() => void connect()}>
                    <RefreshCw className="mr-1 size-3.5" />
                    {zh ? '重试' : 'Retry'}
                  </Button>
                </>
              ) : (
                <p role="status" className="m-0 flex items-center justify-center gap-2 text-sm text-zinc-300">
                  <Loader2 className="size-4 animate-spin" />
                  {desk.phase === 'idle' ? '' : (zh ? PHASE_TEXT[desk.phase].zh : PHASE_TEXT[desk.phase].en)}
                </p>
              )}
              {targetPage && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-xs">
                  <div className="mb-1 text-zinc-400">{zh ? '云电脑中的目标页面' : 'Target page on the cloud computer'}</div>
                  <div className="break-all font-mono">{targetPage}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
