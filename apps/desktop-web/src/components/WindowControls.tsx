import { useEffect, useState } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';

type TauriInternals = { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };

function tauri(): TauriInternals | undefined {
  return (globalThis as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
}

/** True when running in the frameless Tauri window on Windows/Linux (macOS keeps native controls). */
export function useCustomWindowControls(): boolean {
  return !!tauri() && !/Mac/i.test(navigator.userAgent);
}

const call = (cmd: string) => void tauri()?.invoke(`plugin:window|${cmd}`).catch(() => {});

const btn = 'inline-flex h-full w-[46px] items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-4 [&_svg]:stroke-[1.4]';

/** Borderless drag strip at the top of the workspace column (right of the sidebar): window buttons sit flush right and blend into the page. */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const t = tauri();
    if (!t) return;
    const sync = () => void t.invoke('plugin:window|is_maximized').then((v) => setMaximized(!!v)).catch(() => {});
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  return (
    <div
      data-tauri-drag-region
      data-slot="window-controls"
      className="flex h-8 shrink-0 items-stretch justify-end bg-background"
    >
      <button type="button" className={btn} aria-label="Minimize" onClick={() => call('minimize')}><Minus /></button>
      <button type="button" className={btn} aria-label={maximized ? 'Restore' : 'Maximize'} onClick={() => call('toggle_maximize')}>
        {maximized ? <Copy className="scale-x-[-1] !size-3.5" /> : <Square className="!size-3.5" />}
      </button>
      <button type="button" className={`${btn} hover:!bg-red-600 hover:!text-white`} aria-label="Close" onClick={() => call('close')}><X /></button>
    </div>
  );
}
