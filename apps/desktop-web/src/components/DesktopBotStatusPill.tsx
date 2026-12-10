/**
 * DesktopBotStatusPill —— Rust 桌面端顶部标题栏右上角的「云端连接」状态图标。
 * 只管云端服务的连接与登录；执行环境在输入框底栏切换，持久云电脑在同事详情里设置。
 *
 * 在 Electron 宿主下同步返回 `null` 且不触发懒加载 chunk，保持正式版 Electron 主包零体积增长与零副作用。
 */
import { Suspense, lazy } from 'react';

/** 左侧「未连接」卡片等入口通过此事件唤起右上角连接弹层。 */
export const OPEN_CONNECTION_EVENT = 'vbot:open-connection';

const LazyDesktopBotStatusPill = lazy(() => import('./DesktopBotStatusPillInner.tsx'));

export function DesktopBotStatusPill() {
  const isRustHost =
    typeof window !== 'undefined' &&
    Boolean((window as Window & { __VCODER_RUST_DESKTOP__?: unknown }).__VCODER_RUST_DESKTOP__);

  if (!isRustHost) return null;

  return (
    <Suspense fallback={null}>
      <LazyDesktopBotStatusPill />
    </Suspense>
  );
}
