import { useState, type ComponentProps } from 'react';
import { CalendarIcon } from 'lucide-react';
import { enUS, zhCN } from 'react-day-picker/locale';
import { cn } from 'cn';
import { Calendar } from '@vbot/ui/components/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@vbot/ui/components/popover';
import { useI18n } from '../i18n/I18nProvider';
import { formatIsoDate, parseIsoDate } from '../utils/questionUtils';

interface DatePickerProps {
  /** YYYY-MM-DD；空串表示未选。 */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  'aria-label'?: string;
  className?: string;
  /** 选中日期后触发（用于选完直接提交等场景）。 */
  onPicked?: (value: string) => void;
  /** 不可选的日期（如起止日期互相约束）。 */
  disabled?: ComponentProps<typeof Calendar>['disabled'];
}

/** 日期选择：触发按钮 + Calendar 弹层。value / onChange 始终是 YYYY-MM-DD 字符串。 */
export function DatePicker({ value, onChange, onPicked, placeholder, className, disabled, ...rest }: DatePickerProps) {
  const { language, t } = useI18n();
  const [open, setOpen] = useState(false);
  const selected = parseIsoDate(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={rest['aria-label']}
        data-slot="date-picker-trigger"
        className={cn(
          'flex h-9 w-full items-center gap-2 rounded-xl border border-border bg-background px-2.5 text-left font-sans text-sm outline-none transition-colors',
          'hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-accent',
          className,
        )}
      >
        <CalendarIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className={cn('min-w-0 flex-1 truncate font-mono', !selected && 'font-sans text-muted-foreground')}>
          {selected ? value : (placeholder ?? t('Agent.QuestionDate'))}
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          locale={language === 'zh-CN' ? zhCN : enUS}
          selected={selected}
          disabled={disabled}
          defaultMonth={selected}
          onSelect={(date) => {
            // 再次点击已选日期会得到 undefined：保持原值，不清空。
            if (!date) return;
            const next = formatIsoDate(date);
            onChange(next);
            onPicked?.(next);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
