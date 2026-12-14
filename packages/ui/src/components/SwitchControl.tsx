import { cn } from '../lib/utils';

export function SwitchControl({
  checked,
  disabled,
  slot,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  slot: string;
  /** 无障碍名称；行内已有文字标签的调用方可以不传。 */
  label?: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-slot={slot}
      disabled={disabled}
      className={cn(
        'inline-flex h-[18px] w-8 shrink-0 cursor-pointer items-center rounded-full border-0 p-0.5 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45',
        checked ? 'bg-primary' : 'bg-border',
      )}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <span
        className={cn(
          'size-3.5 rounded-full bg-white transition-transform duration-150',
          checked && 'translate-x-3.5',
        )}
      />
    </button>
  );
}
