import { useState } from 'react';
import { History, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@vbot/ui/components/dialog';
import { relativeTimeShort } from '@vbot/ui/components/EmptyState';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { conversations } from '../chat/conversations';
import { BotAvatar } from './BotAvatar';
import { matchesBot } from './botIdentity';

interface ConversationHistoryProps {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  items: ReturnType<typeof conversations>;
  onSelectBot: (id: string) => void;
}

export function ConversationHistory({ open, onOpenChange, items, onSelectBot }: ConversationHistoryProps) {
  const { t, language } = useI18n();
  const zh = language === 'zh-CN';
  const [query, setQuery] = useState('');
  const filtered = items.filter(({ bot }) => matchesBot(bot, query));
  const search = zh ? '搜索同事或最近消息' : 'Search teammates or latest messages';
  const choose = (id: string) => {
    onOpenChange(false);
    onSelectBot(id);
  };
  return (
    <Dialog
      open={open}
      disablePointerDismissal={false}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(next) => { if (!next) setQuery(''); }}
    >
      <DialogContent className="flex max-h-[80vh] flex-col gap-0 overflow-hidden rounded-[15px] p-0 shadow-pop sm:max-w-[490px]">
        <DialogTitle className="flex items-center gap-2 px-4 pt-3.5 text-[length:calc(14px*var(--vc-font-scale,1))] font-semibold">
          <History size={16} className="text-muted-foreground" />
          {zh ? '对话记录' : 'History'}
        </DialogTitle>
        <label className="mx-2 mt-2 flex shrink-0 items-center gap-2 border-b border-border px-2 py-2.5 text-muted-foreground">
          <Search size={15} />
          <input
            autoFocus
            type="search"
            value={query}
            className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none"
            placeholder={search}
            aria-label={search}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && filtered.length) choose(filtered[0].id);
            }}
          />
        </label>
        <div className="min-h-0 overflow-y-auto p-2">
          {filtered.map(({ id, bot, title, updatedAt, tooltip }) => (
            <button type="button" key={id} onClick={() => choose(id)} title={tooltip}
              className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted focus-visible:bg-accent">
              <BotAvatar bot={bot} size={28} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base">{bot.name}</span>
                {bot.name !== title && <span className="block truncate text-sm text-muted-foreground">{title}</span>}
              </span>
              <time dateTime={updatedAt} className="shrink-0 text-xs text-muted-foreground">
                {relativeTimeShort(updatedAt, t)}
              </time>
            </button>
          ))}
          {!filtered.length && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {query ? (zh ? '没有匹配的对话' : 'No matching conversations') : (zh ? '暂无对话记录' : 'No conversations yet')}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
