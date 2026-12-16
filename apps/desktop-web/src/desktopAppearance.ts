const appearanceKey = 'vbot.desktop.appearance';

export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 20;
/** 与 globals.css 中 --vc-text-base 的 13px 对应，字号 / 此值 = --vc-font-scale。 */
const FONT_SIZE_BASE = 13;
export const FONT_SIZE_DEFAULT = 14;

export interface Appearance {
  /** 空串表示使用内置默认字体栈。 */
  uiFont: string;
  codeFont: string;
  fontSize: number;
}

export const DEFAULT_APPEARANCE: Appearance = { uiFont: '', codeFont: '', fontSize: FONT_SIZE_DEFAULT };

// 字体名会拼进 CSS 变量：只放行字母数字、空格、连字符和逗号，引号由 fontStack 统一加。
export function isValidFont(value: string): boolean {
  return /^[\p{L}\p{N} ,-]{0,100}$/u.test(value);
}

export function normalizeAppearance(raw: unknown): Appearance {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const font = (v: unknown) => (typeof v === 'string' && isValidFont(v.trim()) ? v.trim() : '');
  const size = Number(o.fontSize);
  return {
    uiFont: font(o.uiFont),
    codeFont: font(o.codeFont),
    fontSize: Number.isInteger(size) && size >= FONT_SIZE_MIN && size <= FONT_SIZE_MAX ? size : FONT_SIZE_DEFAULT,
  };
}

/** `A B, C` -> `"A B","C",`；结尾逗号让后面紧跟内置默认字体栈作为兜底。 */
function fontStack(value: string): string | null {
  const names = value.split(',').map((n) => n.trim()).filter(Boolean);
  return names.length ? `${names.map((n) => `"${n}"`).join(',')},` : null;
}

/** null 表示移除该变量，回到样式表默认值。 */
export function appearanceVars(a: Appearance): Record<string, string | null> {
  return {
    '--vc-font-sans-user': fontStack(a.uiFont),
    '--vc-font-mono-user': fontStack(a.codeFont),
    '--vc-font-scale': String(a.fontSize / FONT_SIZE_BASE),
  };
}

function applyAppearance(a: Appearance) {
  const style = document.documentElement.style;
  for (const [name, value] of Object.entries(appearanceVars(a))) {
    if (value === null) style.removeProperty(name);
    else style.setProperty(name, value);
  }
}

export function getDesktopAppearance(): Appearance {
  try {
    return normalizeAppearance(JSON.parse(localStorage.getItem(appearanceKey) ?? 'null'));
  } catch {
    // Storage may be disabled in a webview, or hold corrupt JSON.
    return DEFAULT_APPEARANCE;
  }
}

export function initDesktopAppearance() {
  applyAppearance(getDesktopAppearance());
}

export function setDesktopAppearance(next: Appearance) {
  const a = normalizeAppearance(next);
  applyAppearance(a);
  try {
    localStorage.setItem(appearanceKey, JSON.stringify(a));
  } catch {
    // Keep the selection for this window.
  }
}
