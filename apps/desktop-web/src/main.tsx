import './index.css';
import { registerHostBridge } from '@vbot/ui/bridge';
import { initDesktopAppearance } from './desktopAppearance.ts';
import { initDesktopTheme } from './desktopTheme.ts';

initDesktopTheme();
initDesktopAppearance();

async function bootstrapDesktopWebview(): Promise<void> {
  if (typeof window !== 'undefined') {
    await (window as Window & { __VCODER_DESKTOP_BOOTSTRAP__?: Promise<void> })
      .__VCODER_DESKTOP_BOOTSTRAP__;
  }
  const { installRustDesktopBridgeIfPresent } = await import('./rustDesktopBridge.ts');
  const desktop = installRustDesktopBridgeIfPresent();
  const cloud = desktop?.cloud ?? (await import('./cloudBotBridge.ts')).getCloudBotBridge();
  registerHostBridge(cloud.createHostBridgeApi());

  const { mountDesktopWebview } = await import('./mountDesktopWebview.tsx');
  mountDesktopWebview();
}

void bootstrapDesktopWebview();
