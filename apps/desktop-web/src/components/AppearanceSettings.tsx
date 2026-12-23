import { useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import {
  DEFAULT_APPEARANCE, FONT_SIZE_MAX, FONT_SIZE_MIN, getDesktopAppearance, isValidFont, setDesktopAppearance,
  type Appearance,
} from '../desktopAppearance.ts';

type UiLanguage = ReturnType<typeof useI18n>['uiLanguage'];

const PRESET_FONTS = [
  'Segoe UI', 'Microsoft YaHei', 'PingFang SC', 'Inter', 'JetBrains Mono', 'Cascadia Code', 'Fira Code', 'Consolas',
];
const MAX_LISTED = 80;

// 仅 Chromium 系 webview（如 Windows WebView2）提供；不可用时只保留预设和手填。
type FontQuery = { queryLocalFonts?: () => Promise<{ family: string }[]> };

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      {title && <h3 className="px-1 text-xs font-medium text-muted-foreground">{title}</h3>}
      <div className="divide-y divide-border rounded-xl border border-border">{children}</div>
    </section>
  );
}

export function Row({ label, hint, children }: { label: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 px-4 py-2.5">
      <div className="min-w-0">
        <div className="text-sm">{label}</div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** 行内展开的字体选择：搜索、每项用自身字体预览、可直接使用输入的字体名。 */
function FontPicker({ label, hint, value, fonts, onOpen, onChange }: {
  label: string; hint: string; value: string; fonts: string[]; onOpen: () => void; onChange: (v: string) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim();
  const matches = fonts.filter((f) => f.toLowerCase().includes(q.toLowerCase()));
  const custom = q && isValidFont(q) && !fonts.some((f) => f.toLowerCase() === q.toLowerCase()) ? q : '';
  const options = [
    { value: '', text: t('Appearance.FontDefault') },
    ...(custom ? [{ value: custom, text: t('Appearance.FontUse', [custom]) }] : []),
    ...matches.slice(0, MAX_LISTED).map((f) => ({ value: f, text: f })),
  ];
  const pick = (v: string) => { onChange(v); setOpen(false); setQuery(''); };

  return (
    <div>
      <Row label={label} hint={hint}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => { if (!open) onOpen(); setOpen(!open); }}
          style={{ fontFamily: value || undefined }}
          className="flex h-8 w-52 items-center justify-between gap-2 rounded-lg border border-input bg-background px-2.5 text-sm hover:bg-muted"
        >
          <span className="truncate">{value || t('Appearance.FontDefault')}</span>
          <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </button>
      </Row>
      {open && (
        <div className="space-y-1.5 border-t border-border bg-muted/30 p-2">
          <Input
            autoFocus
            value={query}
            placeholder={t('Appearance.FontSearch')}
            aria-invalid={!!q && !isValidFont(q)}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && options[custom ? 1 : 0]) pick(options[custom ? 1 : 0].value);
              if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
            }}
          />
          {q && !isValidFont(q) && <p className="px-1 text-xs text-destructive">{t('Appearance.FontInvalid')}</p>}
          <div role="listbox" className="max-h-56 overflow-y-auto">
            {options.map((o) => (
              <button
                key={o.value || '__default'}
                type="button"
                role="option"
                aria-selected={o.value === value}
                style={{ fontFamily: o.value || undefined }}
                onClick={() => pick(o.value)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground"
              >
                <span className="truncate">{o.text}</span>
                {o.value === value && <Check className="size-4 shrink-0 text-primary" />}
              </button>
            ))}
            {q && isValidFont(q) && !custom && matches.length === 0 && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">{t('Appearance.FontNone')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function AppearanceSettings() {
  const { t, uiLanguage, setUiLanguage } = useI18n();
  const [appearance, setAppearance] = useState<Appearance>(getDesktopAppearance);
  const [fonts, setFonts] = useState(PRESET_FONTS);

  const update = (next: Appearance) => {
    setAppearance(next);
    setDesktopAppearance(next);
  };
  const loadSystemFonts = () => {
    void (window as unknown as FontQuery).queryLocalFonts?.()
      .then((list) => setFonts([...new Set(list.map((f) => f.family))].sort()))
      .catch(() => {}); // 权限被拒时保持预设列表
  };

  return (
    <div className="space-y-4">
      <Card>
        <Row label={t('Appearance.Language')}>
          <select
            aria-label={t('Appearance.Language')}
            className="h-8 w-52 rounded-lg border border-input bg-background px-2 text-sm"
            value={uiLanguage}
            onChange={(e) => setUiLanguage(e.target.value as UiLanguage)}
          >
            <option value="auto">{t('Appearance.LanguageAuto')}</option>
            <option value="zh-CN">简体中文</option>
            <option value="en-US">English</option>
          </select>
        </Row>
      </Card>

      <Card title={t('Appearance.SectionText')}>
        {/* 示意对话：直接用全局字体变量，拖动字号或换字体时同步变化 */}
        <div className="space-y-2 px-4 py-3 text-base">
          <p className="ml-auto w-fit max-w-[80%] rounded-2xl bg-primary px-3 py-1.5 text-primary-foreground">
            {t('Appearance.PreviewUser')}
          </p>
          <div className="w-fit max-w-[90%] space-y-1.5 rounded-2xl bg-muted px-3 py-2">
            <p>{t('Appearance.PreviewBot')}</p>
            <code className="block rounded-md bg-background px-2 py-1 font-mono text-sm">
              const data = await load();
            </code>
          </div>
        </div>
        <FontPicker
          label={t('Appearance.UiFont')} hint={t('Appearance.UiFontHint')} value={appearance.uiFont}
          fonts={fonts} onOpen={loadSystemFonts} onChange={(uiFont) => update({ ...appearance, uiFont })}
        />
        <FontPicker
          label={t('Appearance.CodeFont')} hint={t('Appearance.CodeFontHint')} value={appearance.codeFont}
          fonts={fonts} onOpen={loadSystemFonts} onChange={(codeFont) => update({ ...appearance, codeFont })}
        />
        <Row label={t('Appearance.FontSize')} hint={t('Appearance.FontSizeHint')}>
          <div className="flex w-52 items-center gap-3">
            <input
              type="range"
              aria-label={t('Appearance.FontSize')}
              className="h-6 min-w-0 flex-1 cursor-pointer accent-primary"
              min={FONT_SIZE_MIN}
              max={FONT_SIZE_MAX}
              step={1}
              value={appearance.fontSize}
              onChange={(e) => update({ ...appearance, fontSize: Number(e.target.value) })}
            />
            <output className="w-9 text-right text-sm tabular-nums">{appearance.fontSize}px</output>
          </div>
        </Row>
      </Card>

      <Button type="button" variant="outline" size="sm" onClick={() => update(DEFAULT_APPEARANCE)}>
        {t('Appearance.Reset')}
      </Button>
    </div>
  );
}
