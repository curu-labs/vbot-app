import { useState } from 'react';
import { cn } from '@vbot/ui/lib/utils';

const icons = import.meta.glob<string>('../assets/apps/*.svg', { eager: true, import: 'default' });

export function AppMark({ slug, name, icon }: { slug: string; name: string; icon?: string }) {
  const [failed, setFailed] = useState('');
  const bundled = icons[`../assets/apps/${slug}.svg`];
  const src = bundled || icon;
  return src && failed !== src ? (
    <img alt="" src={src} draggable={false} onError={() => setFailed(src)}
      className={cn('size-6 shrink-0 object-contain', !bundled ? 'rounded bg-white p-0.5' :
        (slug === 'github' || slug === 'plane') && 'dark:invert-75')} />
  ) : (
    <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-md bg-muted font-semibold">
      {Array.from(name)[0]?.toUpperCase()}
    </span>
  );
}
