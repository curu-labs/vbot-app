import { useCallback, useEffect, useRef, useState } from 'react';
import { nextIncompatibleAction, pollIntervalMs, POLL_DOWNLOADING_MS, type DesktopUpdateState } from './desktopUpdateModel.ts';

interface LocalApi {
  url?: string;
  token?: string;
}

async function call(api: LocalApi, path: string, body?: unknown): Promise<DesktopUpdateState> {
  const res = await fetch(`${api.url}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'X-VCoder-Desktop-Token': api.token ?? '' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as DesktopUpdateState;
}

/** 轮询 Rust 侧更新状态（下载中 1s，其余 30s），并在 incompatible 时联动检查/下载。 */
export function useDesktopUpdate(api: LocalApi, incompatible: boolean) {
  const [state, setState] = useState<DesktopUpdateState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastCheckAt = useRef<number | null>(null);
  const enabled = Boolean(api.url && api.token);

  const run = useCallback(
    async (path: string, body?: unknown) => {
      if (!enabled) return;
      try {
        let next = await call(api, path, body);
        setState(next);
        setError(null);
        // 检查/下载在 Rust 侧后台进行：每秒跟进到结束，否则要等 30 秒的空闲轮询才看到结果和错误是否消失。
        while (next.status === 'checking' || next.status === 'downloading') {
          await new Promise((resolve) => setTimeout(resolve, POLL_DOWNLOADING_MS));
          next = await call(api, '/api/desktop/update/state');
          setState(next);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [api.url, api.token, enabled], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      let next: DesktopUpdateState | null = null;
      try {
        next = await call(api, '/api/desktop/update/state');
        if (!stopped) setState(next);
      } catch { /* 浏览器开发或主机暂不可用 */ }
      if (!stopped) timer = setTimeout(tick, pollIntervalMs(next));
    };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [api.url, api.token, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!incompatible) { lastCheckAt.current = null; return; }
    const action = nextIncompatibleAction(state, lastCheckAt.current, Date.now());
    if (action === 'check') {
      lastCheckAt.current = Date.now();
      void run('/api/desktop/update/check', {});
    } else if (action === 'download') {
      void run('/api/desktop/update/download', {});
    }
  }, [incompatible, state, run]);

  return {
    state,
    error,
    check: () => run('/api/desktop/update/check', {}),
    download: () => run('/api/desktop/update/download', {}),
    dismiss: (version: string) => run('/api/desktop/update/dismiss', { version }),
    setAutoUpdate: (autoUpdate: boolean) => run('/api/desktop/update/preferences', { autoUpdate }),
    install: async (version: string) => {
      try {
        await call(api, '/api/desktop/update/install', { version });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
  };
}
