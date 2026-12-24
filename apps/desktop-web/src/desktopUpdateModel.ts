/** 自动更新的纯函数：状态 -> 视图模型，以及 incompatible 联动规则。 */
export type UpdateStatus = 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'installing' | 'failed';

export interface DesktopUpdateState {
  supported: boolean;
  status: UpdateStatus;
  /** 实际运行的版本：安装包版本与界面热更新包版本中较新的一个。 */
  currentVersion: string;
  /** 安装包（壳）版本，排查用。 */
  shellVersion?: string | null;
  /** 通过 web 通道更新的界面包版本；使用内置界面时为 null。 */
  webVersion?: string | null;
  newVersion: string | null;
  /** newVersion 的 Release body（中英双段，见 pickReleaseNotes）。 */
  notes: string | null;
  progress: { downloaded: number; total: number | null };
  runningTerminals: number;
  autoUpdate: boolean;
  shouldPrompt: boolean;
  lastError: string | null;
  /** Rust 侧对 lastError 的分类：timeout | dns | tls | network | server | signature | install | web_rollback | unknown。 */
  lastErrorKind: string | null;
}

export const INCOMPATIBLE_RECHECK_MS = 5 * 60 * 1000;
export const POLL_DOWNLOADING_MS = 1000;
export const POLL_IDLE_MS = 30_000;
export const RELEASES_URL = 'https://github.com/curu-labs/vbot-app/releases/latest';

/** webview 内 <a target="_blank"> 不一定被宿主接管，统一走 window.open（外壳的 on_new_window 会交给系统浏览器）。 */
export function openReleases(event: { preventDefault(): void }) {
  event.preventDefault();
  window.open(RELEASES_URL, '_blank', 'noopener,noreferrer');
}

export interface ReleaseNotes {
  version: string;
  notes: string;
}

/**
 * Release body 约定为 `## 中文` + `## English` 两段（见 release-notes/）。按界面语言取一段，取不到就给全文。
 * shortcut: 只认这两个固定标题，加第三种语言时在此扩展，并同步 scripts/check-release-notes.mjs。
 */
export function pickReleaseNotes(body: string, zh: boolean): string {
  const parts = body.split(/^## (中文|English)[ \t]*$/m); // [前言, 标题, 正文, 标题, 正文…]
  const want = zh ? '中文' : 'English';
  for (let i = 1; i < parts.length; i += 2) {
    if (parts[i] === want && parts[i + 1].trim()) return parts[i + 1].trim();
  }
  return body.trim();
}

export interface UpdateViewModel {
  showDialog: boolean;
  canPostpone: boolean;
  canInstall: boolean;
  interruptCount: number;
  showManualDownload: boolean;
  badge: boolean;
}

export function pollIntervalMs(state: DesktopUpdateState | null): number {
  return state?.status === 'downloading' ? POLL_DOWNLOADING_MS : POLL_IDLE_MS;
}

export function buildViewModel(state: DesktopUpdateState | null, incompatible: boolean): UpdateViewModel {
  const hidden = { showDialog: false, canPostpone: false, canInstall: false, interruptCount: 0, showManualDownload: false, badge: false };
  if (!state || !state.supported) return hidden;
  const hasUpdate = state.newVersion !== null && ['available', 'downloading', 'downloaded', 'failed'].includes(state.status);
  const downloaded = state.status === 'downloaded';
  return {
    // 强制更新时不受"同一次运行只弹一次"限制
    showDialog: (downloaded && (incompatible || state.shouldPrompt)) || (incompatible && hasUpdate),
    canPostpone: !incompatible,
    canInstall: downloaded,
    interruptCount: state.runningTerminals,
    showManualDownload: incompatible,
    badge: hasUpdate,
  };
}

const ERROR_TEXT: Record<string, [string, string]> = {
  timeout: ['连接更新服务器超时。请检查网络或代理后重试。', 'The update server did not respond in time. Check your network or proxy and try again.'],
  dns: ['无法解析更新服务器的地址。请检查网络或 DNS 设置后重试。', 'Could not look up the update server. Check your network or DNS settings and try again.'],
  tls: ['与更新服务器的加密连接失败。请检查系统时间；公司网络可能拦截了加密连接，请联系管理员。', 'Could not make a secure connection to the update server. Check your system clock; a company network may be intercepting it.'],
  network: ['无法连接更新服务器。请检查网络后重试。', 'Could not reach the update server. Check your network and try again.'],
  server: ['更新服务器没有返回可用的版本信息。请稍后重试；如果一直如此，说明新版本尚未发布。', 'The update server did not return version information. Try again later; if it keeps happening, the release may not be published yet.'],
  signature: ['更新包签名校验失败，已停止更新。请从发布页手动下载安装包。', 'The update package failed its signature check and was not installed. Download the installer from the releases page.'],
  web_rollback: ['新的界面版本没能正常启动，已自动恢复到之前的版本。', 'The new interface version failed to start and was rolled back automatically.'],
  install: ['更新安装失败，已恢复为当前版本。请重试，或从发布页手动下载安装包。', 'The update could not be installed and the current version was restored. Try again or download the installer from the releases page.'],
};

/** 面向用户的失败原因：已知类别用固定说明，未知类别保留原始信息以便排查。 */
export function updateErrorText(state: Pick<DesktopUpdateState, 'lastError' | 'lastErrorKind'> | null, zh: boolean): string | null {
  if (!state?.lastError) return null;
  const known = state.lastErrorKind ? ERROR_TEXT[state.lastErrorKind] : undefined;
  return known ? known[zh ? 0 : 1] : state.lastError;
}

export type AboutButton = 'check' | 'download' | 'restart' | null;

/** 「关于与更新」页的更新行：说明文字（[中文, English]）和唯一的主操作。checked = 本次已手动检查过。 */
export function aboutRow(state: DesktopUpdateState, checked: boolean): { hint: [string, string] | null; button: AboutButton } {
  const v = state.newVersion ?? '';
  switch (state.status) {
    case 'checking': return { hint: ['正在检查更新…', 'Checking for updates…'], button: null };
    case 'available': return { hint: [`${v} 可更新`, `${v} is available`], button: 'download' };
    case 'downloading': return { hint: [`正在下载 ${v}…`, `Downloading ${v}…`], button: null };
    case 'downloaded': return { hint: [`${v} 已下载，重启后生效`, `${v} is ready and applies after restart`], button: 'restart' };
    case 'installing': return { hint: ['正在更新…', 'Updating…'], button: null };
    case 'failed': return { hint: ['更新没有完成', 'The update did not finish'], button: 'check' };
    default: return { hint: checked ? ['已是最新版本', 'You’re up to date'] : null, button: 'check' };
  }
}

export type IncompatibleAction = 'check' | 'download' | 'none';

/** incompatible 期间：available 即下载（无视自动更新开关）；无更新时每 5 分钟重查。 */
export function nextIncompatibleAction(
  state: DesktopUpdateState | null,
  lastCheckAt: number | null,
  now: number,
): IncompatibleAction {
  if (!state || !state.supported) return 'none';
  if (state.status === 'available') return 'download';
  if (state.status === 'idle' || state.status === 'failed') {
    if (lastCheckAt === null || now - lastCheckAt >= INCOMPATIBLE_RECHECK_MS) return 'check';
  }
  return 'none';
}
