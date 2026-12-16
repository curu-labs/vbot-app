import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { BrandIcon, modelBrand } from '@vbot/ui/components/modelBrand';
import { Popover, PopoverContent, PopoverTrigger } from '@vbot/ui/components/popover';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
const menuClass = 'max-h-[min(357px,70dvh,var(--available-height,357px))] w-[min(380px,calc(100vw-32px))] gap-0 overflow-hidden rounded-2xl border border-border p-1 shadow-pop backdrop-blur-[20px] backdrop-saturate-125';

interface ModelSearchProps {
  models: string[];
  value?: string;
  emptyLabel?: string;
  onPick: (id: string) => void;
}

function ModelSearch({ models, value, emptyLabel, onPick }: ModelSearchProps) {
  const { language, t } = useI18n();
  const zh = language === 'zh-CN';
  const id = useId();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState<number | null>(null);
  const active = useRef<HTMLButtonElement>(null);
  const term = query.trim().toLowerCase();
  const results = term
    ? models.filter((m) => m.toLowerCase().includes(term))
    : emptyLabel ? ['', ...models] : models;
  const selected = value === undefined ? -1 : results.indexOf(value);
  const index = cursor === null ? selected : Math.min(cursor, results.length - 1);

  useLayoutEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' });
  }, [index, query]);

  return (
    <>
      <label className="flex h-[42px] shrink-0 items-center gap-[9px] px-4 pt-1 text-muted-foreground">
        <Search size={15} aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-label={zh ? '搜索模型' : 'Search models'}
          aria-controls={id}
          aria-expanded
          aria-autocomplete="list"
          aria-activedescendant={index >= 0 ? `${id}-${index}` : undefined}
          placeholder={zh ? '搜索模型' : 'Search models'}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(event.target.value.trim() ? 0 : null);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              event.stopPropagation();
              if (results.length) onPick(results[Math.max(0, index)]);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              event.stopPropagation();
              const n = results.length;
              if (n) setCursor(event.key === 'ArrowDown' ? (index + 1) % n : (index <= 0 ? n : index) - 1);
            }
          }}
          className="min-w-0 flex-1 border-0 bg-transparent text-[length:calc(14px*var(--vc-font-scale,1))] leading-5 text-foreground caret-primary outline-none placeholder:text-muted-foreground"
        />
      </label>
      <div id={id} role="listbox" aria-label={zh ? '模型' : 'Models'} className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:none]">
        {results.map((model, i) => {
          const current = model === value;
          return (
            <button
              type="button"
              key={model}
              role="option"
              tabIndex={-1}
              id={`${id}-${i}`}
              ref={i === index ? active : undefined}
              aria-selected={current}
              title={model}
              onClick={() => onPick(model)}
              className={cn(
                'group flex h-[38px] w-full cursor-pointer items-center gap-2.5 px-3.5 text-left text-[length:calc(13px*var(--vc-font-scale,1))] text-foreground transition-colors hover:bg-accent max-[360px]:gap-1.5 max-[360px]:px-2',
                i === index && 'bg-accent',
              )}
            >
              <span className="grid size-5 shrink-0 place-items-center">
                {model && <BrandIcon brand={modelBrand('', model)} size={15} />}
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className="truncate">{model || emptyLabel}</span>
                {current && <Check className="size-3.5 shrink-0 text-primary" aria-hidden />}
              </span>
            </button>
          );
        })}
        {!results.length && (
          <div role="status" className="px-2 py-[18px] text-center text-[length:calc(12px*var(--vc-font-scale,1))] text-muted-foreground">
            {term ? (zh ? '未找到匹配的模型' : 'No matching models') : t('V2.Composer.NoModels')}
          </div>
        )}
      </div>
    </>
  );
}

interface ModelPickerProps {
  models: string[];
  value: string;
  onChange: (model: string) => void;
  emptyLabel?: string;
}

/** The account form owns the pending choice and explicitly saves it with user.llm.save. */
export function ModelPicker({ models, value, onChange, emptyLabel }: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const { t, language } = useI18n();
  const label = language === 'zh-CN' ? '默认模型' : 'Default model';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        aria-label={label}
        className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-input bg-transparent px-2.5 text-left text-xs outline-none transition-colors hover:bg-muted/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted/60 dark:bg-input/30"
      >
        {value && <BrandIcon brand={modelBrand('', value)} size={14} />}
        <span className="min-w-0 flex-1 truncate">{value || emptyLabel || t('Common.SelectModel')}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      </PopoverTrigger>
      <PopoverContent className={menuClass} aria-label={label} align="start">
        <ModelSearch models={models} value={value} emptyLabel={emptyLabel} onPick={(model) => {
          onChange(model);
          setOpen(false);
        }} />
      </PopoverContent>
    </Popover>
  );
}
