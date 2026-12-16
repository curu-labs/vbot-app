import enUS from './locales/en-US.ts';
import zhCN from './locales/zh-CN.ts';
import type { SupportedLanguage } from './resolveLanguage.ts';

export { resolveLanguage } from './resolveLanguage.ts';
export type { SupportedLanguage, UiLanguage } from './resolveLanguage.ts';

const resources: Record<SupportedLanguage, unknown> = {
  'en-US': enUS,
  'zh-CN': zhCN,
};

function getByPath(obj: unknown, path: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined;
  return path.split('.').reduce<unknown>((acc, key) => {
    if (!acc || typeof acc !== 'object') return undefined;
    return (acc as Record<string, unknown>)[key];
  }, obj);
}

function format(str: string, args: unknown[] | Record<string, unknown>): string {
  if (Array.isArray(args)) {
    return str.replace(/{(\d+)}/g, (match, number) => {
      const idx = Number(number);
      return typeof args[idx] !== 'undefined' ? String(args[idx]) : match;
    });
  }

  return str.replace(/{(\w+)}/g, (match, key) => {
    return typeof args[key] !== 'undefined' ? String(args[key]) : match;
  });
}

export default class I18n {
  private static language: SupportedLanguage = 'en-US';

  private constructor() {}

  static init(language: SupportedLanguage): void {
    I18n.language = language;
  }

  static getCurrentLanguage(): SupportedLanguage {
    return I18n.language;
  }

  /** 给非组件代码（工具函数、抛出的错误）按当前语言选中/英文文案；组件里用 useI18n().language。 */
  static isZh(): boolean {
    return I18n.language.startsWith('zh');
  }

  static t(key: string, ...args: unknown[]): string {
    return I18n.tIn(I18n.language, key, ...args);
  }

  /** 按指定语言翻译，不依赖当前 UI 语言（服务端文案固定中文的卡片用）。 */
  static tIn(language: SupportedLanguage, key: string, ...args: unknown[]): string {
    const raw = getByPath(resources[language], key);
    const text = typeof raw === 'string' ? raw : key;

    if (args.length === 0) return text;
    // Single array argument → treat as positional parameters
    if (args.length === 1 && Array.isArray(args[0])) {
      return format(text, args[0] as unknown[]);
    }
    // Single object argument → treat as named parameters
    if (args.length === 1 && args[0] && typeof args[0] === 'object') {
      return format(text, args[0] as Record<string, unknown>);
    }
    return format(text, args as unknown[]);
  }
}

