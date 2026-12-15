import { useEffect, useState } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';
import { cn } from '@vbot/ui/lib/utils';

type TauriInternals = { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };

function tauri(): TauriInternals | undefined {
  return (globalThis as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
}

/** True when running in the frameless Tauri window on Windows/Linux (macOS keeps native controls). */
function useCustomWindowControls(): boolean {
  return !!tauri() && !/Mac/i.test(navigator.userAgent);
}

const call = (cmd: string) => void tauri()?.invoke(`plugin:window|${cmd}`).catch(() => {});

const btn = 'inline-flex h-full w-[46px] items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-4 [&_svg]:stroke-[1.4]';

/**
 * Borderless drag strip with window buttons flush right, blending into the page.
 * Default: in-flow row at the top of a column. `floating`: full-width overlay for centered
 * full-page screens that have nothing in the top corner.
 * Renders nothing when the native frame is in use (macOS / plain browser).
 */
export function WindowControls({ floating = false }: { floating?: boolean }) {
  const enabled = useCustomWindowControls();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const t = tauri();
    if (!t || !enabled) return;
    const sync = () => void t.invoke('plugin:window|is_maximized').then((v) => setMaximized(!!v)).catch(() => {});
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      data-tauri-drag-region
      data-slot="window-controls"
      className={cn(
        'flex h-8 shrink-0 items-stretch justify-end',
        floating ? 'fixed inset-x-0 top-0 z-50' : 'bg-background',
      )}
    >
      <button type="button" className={btn} aria-label="Minimize" onClick={() => call('minimize')}><Minus /></button>
      <button type="button" className={btn} aria-label={maximized ? 'Restore' : 'Maximize'} onClick={() => call('toggle_maximize')}>
        {maximized ? <Copy className="scale-x-[-1] !size-3.5" /> : <Square className="!size-3.5" />}
      </button>
      <button type="button" className={`${btn} hover:!bg-red-600 hover:!text-white`} aria-label="Close" onClick={() => call('close')}><X /></button>
    </div>
  );
}
