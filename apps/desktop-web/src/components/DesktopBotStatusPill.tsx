/** Top-left cloud status. Native credentials remain isolated to the Rust host. */
import { Suspense, lazy } from 'react';

/** 云端入口通过此事件打开连接面板。 */
export const OPEN_CONNECTION_EVENT = 'vbot:open-connection';

const LazyDesktopBotStatusPill = lazy(() => import('./DesktopBotStatusPillInner.tsx'));

export function DesktopBotStatusPill() {
  return (
    <Suspense fallback={null}>
      <LazyDesktopBotStatusPill />
    </Suspense>
  );
}
