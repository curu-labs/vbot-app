import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, Hand, Monitor, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@vbot/ui/components/dialog';
import { Button } from '@vbot/ui/components/button';
import { cn } from '@vbot/ui/lib/utils';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary, TakeoverLeaseInfo } from '../botClient.ts';

interface DesktopTakeoverModalProps {
  open: boolean;
  bot: BotSummary | null;
  initialTargetUrl?: string;
  autoAcquire?: boolean;
  controller: CloudBotBridgeController;
  onClose: () => void;
  onReleased?: () => void;
}

const VNC_URL_STORAGE_KEY = 'vbot.desktopVncUrl.v1';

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
  const [vncUrl, setVncUrl] = useState<string>(() => {
    if (typeof localStorage === 'undefined') return '';
    return localStorage.getItem(VNC_URL_STORAGE_KEY) ?? '';
  });
  const [editingVnc, setEditingVnc] = useState(false);
  const [releaseNote, setReleaseNote] = useState('');

  useEffect(() => {
    if (!open) autoAcquired.current = null;
    setLease(null);
    setErrMsg(null);
    setReleaseNote('');
    setEditingVnc(false);
    return () => { version.current++; };
  }, [open, botId]);

  const isController = Boolean(lease?.active && lease.bot_id === botId && lease.conn_id === connIdRef.current);
  // This window took the latest lease: it can hand back even after the lease
  // lapsed while idle (C2 takeover.release).
  const canHandBack = Boolean(lease && lease.bot_id === botId && lease.conn_id === connIdRef.current);
  const lapsed = canHandBack && !isController;

  const fetchStatus = useCallback(async () => {
    if (!botId) return;
    const request = version.current;
    try {
      const res = await controller.callCloudRpc<TakeoverLeaseInfo>('takeover.status', {
        bot_id: botId,
      });
      if (request === version.current) setLease(res);
    } catch {
      // ignore transient poll error
    }
  }, [botId, controller]);

  const acquireControl = useCallback(async () => {
    if (!botId) return;
    const request = version.current;
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await controller.callCloudRpc<TakeoverLeaseInfo>('takeover.acquire', {
        bot_id: botId,
        conn_id: connIdRef.current,
        target_url: initialTargetUrl ?? '',
      });
      if (request !== version.current) return;
      setLease(res);
      lastTouchRef.current = Date.now();
    } catch (e) {
      if (request === version.current) setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [botId, controller, initialTargetUrl]);

  const releaseControl = useCallback(
    async () => {
      if (!botId || !canHandBack) return;
      const request = version.current;
      setBusy(true);
      setErrMsg(null);
      try {
        const res = await controller.callCloudRpc<{ released: boolean; resolved_action_ids: string[] }>('takeover.release', {
          bot_id: botId,
          conn_id: connIdRef.current,
          ...(releaseNote.trim() ? { note: releaseNote.trim() } : {}),
        });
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
        });
        onReleased?.();
        onClose();
      } catch (e) {
        if (request === version.current) setErrMsg(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [botId, canHandBack, controller, fetchStatus, onClose, onReleased, releaseNote, zh],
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
    void controller
      .callCloudRpc<{ ok: boolean; lease_until_ms: number }>('takeover.touch', {
        bot_id: botId,
        conn_id: connIdRef.current,
      })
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
              onClick={() => setEditingVnc((v) => !v)}
              className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {zh ? '桌面连接设置' : 'Desktop connection settings'}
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

        {editingVnc && (
          <div className="flex items-center gap-2 border-b border-border bg-muted/20 px-5 py-2 text-xs">
            <span className="text-muted-foreground">{zh ? '云电脑 noVNC Web 地址：' : 'Cloud computer noVNC web URL:'}</span>
            <input
              type="text"
              value={vncUrl}
              onChange={(e) => {
                setVncUrl(e.target.value);
                try {
                  localStorage.setItem(VNC_URL_STORAGE_KEY, e.target.value.trim());
                } catch {
                  // ignore quota
                }
              }}
              placeholder={`${zh ? '例如 ' : 'e.g. '}http://127.0.0.1:6080/vnc.html?autoconnect=true`}
              className="flex-1 rounded-md border border-border bg-background px-2.5 py-1 font-mono text-xs"
            />
          </div>
        )}

        {errMsg && (
          <div className="mx-5 mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errMsg}
          </div>
        )}

        {/* Viewport Body */}
        <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-zinc-950 text-zinc-200">
          {vncUrl.trim() ? (
            <div className="relative h-full w-full">
              <iframe
                title={`${bot.name} remote desktop`}
                src={vncUrl.trim()}
                className={cn('h-full w-full border-0', !isController && 'pointer-events-none')}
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
              <h3 className="m-0 text-base font-semibold text-white">
                {zh ? '尚未连接到云电脑画面' : 'Not connected to the cloud computer screen'}
              </h3>
              <p className="m-0 text-xs leading-relaxed text-zinc-400">
                {zh
                  ? '请在「桌面连接设置」中填写云电脑的 noVNC 地址，在云电脑内完成登录或验证。也可以关闭窗口，稍后从待办继续。'
                  : 'Enter the cloud computer\'s noVNC URL in "Desktop connection settings", then sign in or verify on the cloud computer. You can also close this window and continue later from your to-dos.'}
              </p>
              <Button size="sm" variant="secondary" onClick={() => setEditingVnc(true)}>{zh ? '设置桌面连接' : 'Set up desktop connection'}</Button>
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
