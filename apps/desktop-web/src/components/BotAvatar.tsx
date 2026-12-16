import { cn } from '@vbot/ui/lib/utils';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import whale from '../assets/avatars/whale.svg';
import octopus from '../assets/avatars/octopus.svg';
import dolphin from '../assets/avatars/dolphin.svg';
import jellyfish from '../assets/avatars/jellyfish.svg';
import shark from '../assets/avatars/shark.svg';
import crab from '../assets/avatars/crab.svg';
import otter from '../assets/avatars/otter.svg';
import turtle from '../assets/avatars/turtle.svg';
import { seaAnimals, seaAvatar, type BotIdentity, type SeaAnimal } from './botIdentity.ts';

const sprites: Record<SeaAnimal, string> = {
  '🐳': whale, '🐙': octopus, '🐬': dolphin, '🪼': jellyfish,
  '🦈': shark, '🦀': crab, '🦦': otter, '🐢': turtle,
};

const seaAnimalsEn: Record<SeaAnimal, string> = {
  '🐳': 'Whale', '🐙': 'Octopus', '🐬': 'Dolphin', '🪼': 'Jellyfish',
  '🦈': 'Shark', '🦀': 'Crab', '🦦': 'Otter', '🐢': 'Turtle',
};

interface BotAvatarProps {
  bot: BotIdentity;
  size?: number;
  className?: string;
}

export function BotAvatar({ bot, size = 32, className }: BotAvatarProps) {
  const zh = useI18n().language.startsWith('zh');
  const avatar = seaAvatar(bot);
  if (!avatar) {
    return (
      <span
        className={cn('inline-flex shrink-0 items-center justify-center overflow-hidden whitespace-nowrap', className)}
        style={{ width: size, height: size, fontSize: size * 0.7 }}
      >
        {bot.avatar}
      </span>
    );
  }
  return (
    <img
      draggable={false}
      src={sprites[avatar]}
      alt={zh ? seaAnimals[avatar] : seaAnimalsEn[avatar]}
      width={size}
      height={size}
      className={cn('shrink-0 object-contain [image-rendering:pixelated]', className)}
    />
  );
}

interface BotAvatarPickerProps {
  value?: SeaAnimal;
  onChange: (avatar: SeaAnimal) => void;
  compact?: boolean;
}

export function BotAvatarPicker({ value, onChange, compact = false }: BotAvatarPickerProps) {
  const zh = useI18n().language.startsWith('zh');
  return (
    <div role="group" aria-label={zh ? '海洋头像' : 'Sea animal avatar'} className={cn('grid grid-cols-4', compact ? 'gap-1' : 'gap-2')}>
      {(Object.keys(seaAnimals) as SeaAnimal[]).map((animal) => (
        <button
          type="button"
          key={animal}
          aria-label={zh ? seaAnimals[animal] : seaAnimalsEn[animal]}
          aria-pressed={animal === value}
          onClick={() => onChange(animal)}
          className={cn(
            'group flex flex-col items-center justify-center gap-1 rounded-lg border py-1.5 text-[length:calc(11.5px*var(--vc-font-scale,1))]',
            animal === value
              ? 'border-link bg-[var(--vc-sidebar-accent)] text-link'
              : 'border-border text-foreground hover:bg-accent/60',
          )}
        >
          <BotAvatar
            bot={{ avatar: animal }}
            size={compact ? 32 : 40}
            className="motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5"
          />
          {zh ? seaAnimals[animal] : seaAnimalsEn[animal]}
        </button>
      ))}
    </div>
  );
}
