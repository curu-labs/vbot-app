import { ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@vbot/ui/components/dropdown-menu';
import { BrandIcon, modelBrand } from '@vbot/ui/components/modelBrand';
import { cn } from '@vbot/ui/lib/utils';

interface ModelPickerProps {
  models: string[];
  value: string;
  onChange: (model: string) => void;
  /** 额外的空值选项（如“平台默认”），选中时 value 为 ''。 */
  emptyLabel?: string;
}

// 菜单项的 value 不能是空串，用哨兵值代表“空值选项”。
const EMPTY = '__empty__';

export function ModelPicker({ models, value, onChange, emptyLabel }: ModelPickerProps) {
  // value 不在列表里（如手输的 ID）时仍如实显示。
  const shown = value || emptyLabel || '选择模型';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="默认模型"
        className={cn(
          'flex h-9 w-full items-center gap-2 rounded-lg border border-input bg-transparent px-2.5 text-left text-xs outline-none transition-colors',
          'hover:bg-muted/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted/60 dark:bg-input/30',
        )}
      >
        <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground">
          {value ? <BrandIcon brand={modelBrand('', value)} size={14} /> : null}
        </span>
        <span className={cn('min-w-0 flex-1 truncate', value && 'font-mono')}>{shown}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-64">
        <DropdownMenuRadioGroup
          value={value || (emptyLabel ? EMPTY : '')}
          onValueChange={(v) => onChange(v === EMPTY ? '' : v)}
        >
          {emptyLabel && (
            <DropdownMenuRadioItem value={EMPTY} closeOnClick>
              {emptyLabel}
            </DropdownMenuRadioItem>
          )}
          {models.map((m) => (
            <DropdownMenuRadioItem key={m} value={m} closeOnClick className="font-mono text-xs">
              <BrandIcon brand={modelBrand('', m)} size={14} />
              <span className="truncate">{m}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
