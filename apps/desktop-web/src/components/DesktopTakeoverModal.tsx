import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, Eye, Hand, Monitor, X } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { cn } from '@vbot/ui/lib/utils';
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

  const isController = Boolean(lease?.active && lease.conn_id === connIdRef.current);
  // This window took the latest lease: it can hand back even after the lease
  // lapsed while idle (C2 takeover.release).
  const canHandBack = Boolean(lease && lease.conn_id === connIdRef.current);
  const lapsed = canHandBack && !isController;

  const fetchStatus = useCallback(async () => {
    if (!bot) return;
    try {
      const res = await controller.callCloudRpc<TakeoverLeaseInfo>('takeover.status', {
        bot_id: bot.bot_id,
      });
      setLease(res);
    } catch {
      // ignore transient poll error
    }
  }, [bot, controller]);

  const acquireControl = useCallback(async () => {
    if (!bot) return;
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await controller.callCloudRpc<TakeoverLeaseInfo>('takeover.acquire', {
        bot_id: bot.bot_id,
        conn_id: connIdRef.current,
        target_url: initialTargetUrl ?? '',
      });
      setLease(res);
      lastTouchRef.current = Date.now();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [bot, controller, initialTargetUrl]);

  const releaseControl = useCallback(
    async (closeAfter = false) => {
      if (!bot) return;
      setBusy(true);
      setErrMsg(null);
      try {
        const res = await controller.callCloudRpc<{ released: boolean; resolved_action_ids: string[] }>('takeover.release', {
          bot_id: bot.bot_id,
          conn_id: connIdRef.current,
          ...(releaseNote.trim() ? { note: releaseNote.trim() } : {}),
        });
        if (!res?.released) {
          // Another window took the desktop since: nothing was handed back.
          setErrMsg('交还没有生效：这个窗口已不再持有接管（可能已在其他窗口接管）。请重新接管后再交还。');
          void fetchStatus();
          return;
        }
        setReleaseNote('');
        setLease({
          bot_id: bot.bot_id,
          conn_id: '',
          active: false,
          taken_at_ms: 0,
          last_touch_ms: 0,
        });
        onReleased?.();
        if (closeAfter) onClose();
      } catch (e) {
        setErrMsg(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [bot, controller, fetchStatus, onClose, onReleased, releaseNote],
  );

  useEffect(() => {
    if (!open || !bot) return;
    void fetchStatus();
    if (autoAcquire) {
      void acquireControl();
    }
    const timer = setInterval(() => {
      void fetchStatus();
    }, 3000);
    // desktop_taken / desktop_released / takeover_resolved change the lease at once.
    const off = controller.onSessionEvent((evt) => {
      if (evt.kind !== 'desktop_taken' && evt.kind !== 'desktop_released' && evt.kind !== 'takeover_resolved') return;
      if (evt.payload?.bot_id === bot.bot_id) void fetchStatus();
    });
    return () => {
      clearInterval(timer);
      off();
    };
  }, [open, bot, autoAcquire, acquireControl, controller, fetchStatus]);

  const handleUserInteraction = useCallback(() => {
    if (!isController || !bot) return;
    const now = Date.now();
    if (now - lastTouchRef.current < 15_000) return;
    lastTouchRef.current = now;
    void controller
      .callCloudRpc<{ ok: boolean; lease_until_ms: number }>('takeover.touch', {
        bot_id: bot.bot_id,
        conn_id: connIdRef.current,
      })
      .then((res) => {
        if (res?.ok) return;
        // The lease ended (expired or taken elsewhere): back to watching.
        setErrMsg('接管已超时或已在其他入口交还，请重新接管。');
        void fetchStatus();
      })
      .catch(() => undefined);
  }, [bot, controller, fetchStatus, isController]);

  if (!open || !bot) return null;

  const targetPage = initialTargetUrl || lease?.target_url || '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex h-[84vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-pop"
        onClick={(e) => e.stopPropagation()}
        onMouseMove={handleUserInteraction}
        onKeyDown={handleUserInteraction}
      >
        {/* Top Control Banner (`0007` §2.1 - §2.3) */}
        <div
          className={cn(
            'flex items-center justify-between border-b px-5 py-3 transition-colors',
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
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span>{bot.name} 的持久云电脑桌面</span>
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
                      <Hand className="size-3" /> 你正在亲自操作（AI 屏幕指令已暂停避让）
                    </>
                  ) : lapsed ? (
                    <>
                      <Hand className="size-3" /> 接管因闲置已暂停，可交还或重新接管
                    </>
                  ) : (
                    <>
                      <Eye className="size-3" /> 观看中（只读模式）
                    </>
                  )}
                </span>
              </div>
              <div className="text-2xs text-muted-foreground">
                接管期间仅暂停该同事的浏览器屏幕指令（browser_*），终端与记忆整理不受影响；3 分钟无操作会暂停接管（不算交还），点「交还」后同事才会继续。
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingVnc((v) => !v)}
              className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              noVNC 地址
            </button>

            {canHandBack && (
              <input
                type="text"
                value={releaseNote}
                onChange={(e) => setReleaseNote(e.target.value)}
                placeholder="交还说明（可选）"
                aria-label="交还说明"
                className="h-7 w-40 rounded-md border border-border bg-background px-2 text-xs"
              />
            )}
            {lapsed && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void acquireControl()}>
                <Hand className="mr-1 size-3.5" />
                重新接管
              </Button>
            )}
            {canHandBack ? (
              <Button
                size="sm"
                variant="default"
                disabled={busy}
                onClick={() => void releaseControl(true)}
              >
                <CheckCircle2 className="mr-1 size-3.5" />
                已完成并交还给 {bot.name}
              </Button>
            ) : (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void acquireControl()}>
                <Hand className="mr-1 size-3.5" />
                接管操作
              </Button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isController) {
                  void releaseControl(true);
                } else {
                  onClose();
                }
              }}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="关闭云电脑桌面"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {editingVnc && (
          <div className="flex items-center gap-2 border-b border-border bg-muted/20 px-5 py-2 text-xs">
            <span className="text-muted-foreground">云电脑 noVNC Web 地址：</span>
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
              placeholder="例如 http://127.0.0.1:6080/vnc.html?autoconnect=true"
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
                    当前为只看模式，点击右上角「接管操作」即可输入账号或完成验证
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-lg space-y-4 p-8 text-center">
              <Monitor className="mx-auto size-10 text-zinc-400" />
              <h3 className="m-0 text-base font-semibold text-white">
                {isController ? '已进入人工接管保护态' : '持久云电脑远程桌面视图'}
              </h3>
              <p className="m-0 text-xs leading-relaxed text-zinc-400">
                在容器化云电脑镜像（<code>deploy/machine.Dockerfile</code>）中，<code>Xvnc :10</code> 与{' '}
                <code>noVNC</code> 提供完整图形浏览器画面；在本地轻量 Runner 模式下，可直接在本机浏览器完成目标站点登录或验证，然后点击右上角「已完成并交还」让{' '}
                {bot.name} 自动恢复执行。
              </p>
              {targetPage && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-xs">
                  <div className="mb-1 text-zinc-400">待处理目标页面：</div>
                  <a
                    href={targetPage}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-primary hover:underline"
                  >
                    <span>{targetPage}</span>
                    <ExternalLink className="size-3" />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
