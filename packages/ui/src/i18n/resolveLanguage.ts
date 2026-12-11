export type SupportedLanguage = 'en-US' | 'zh-CN';
export type UiLanguage = 'auto' | SupportedLanguage;

// VS Code display language -> supported language mapping
const languageMap: Record<string, SupportedLanguage> = {
  en: 'en-US',
  'en-us': 'en-US',
  'en-gb': 'en-US',
  'zh-cn': 'zh-CN',
  'zh-hans': 'zh-CN',
  zh: 'zh-CN',
};

export function resolveLanguage(vscodeDisplayLanguage: string | undefined, uiLanguage: UiLanguage): SupportedLanguage {
  if (uiLanguage !== 'auto') return uiLanguage;
  // 桌面壳不注入 __vscodeLanguage，回退到浏览器语言；否则 auto 永远是英文
  const browser = typeof navigator !== 'undefined' ? navigator.language : '';
  const normalized = (vscodeDisplayLanguage || browser || '').toLowerCase();
  // shortcut: 只区分中文与英文，zh-TW 等繁体也落到简体，待有繁体语言包再拆
  return languageMap[normalized] ?? (normalized.startsWith('zh') ? 'zh-CN' : 'en-US');
}
