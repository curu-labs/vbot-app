import { useState } from 'react';
import { ChevronRight, Folder, RefreshCw, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@vbot/ui/components/dialog';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { useDeliverables } from './useDeliverables';
import type { BotSummary, BotDeliverable } from '../botClient.ts';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { BotAvatar } from './BotAvatar.tsx';
import { DeliverableActions, DeliverableIcon } from './DeliverableFile';

interface DeliverablesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  controller: CloudBotBridgeController;
  connected: boolean;
  bots: BotSummary[];
  onOpenFile: (file: BotDeliverable, bot: BotSummary) => void;
}

export function DeliverablesModal({
  open, onOpenChange, controller, connected, bots, onOpenFile,
}: DeliverablesModalProps) {
  const zh = useI18n().language.startsWith('zh');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[80vh] flex-col gap-0 overflow-hidden rounded-[15px] p-0 shadow-pop sm:max-w-[520px]">
        <DialogTitle className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3.5 text-[length:calc(14px*var(--vc-font-scale,1))] font-semibold">
          <Folder size={16} className="text-muted-foreground" />
          {zh ? '交付物' : 'Deliverables'}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {zh ? '选择交付物查看详情。' : 'Choose a deliverable to view details.'}
        </DialogDescription>
        {open && (connected ? (
          <DeliverablesList
            controller={controller}
            bots={bots}
            onOpenFile={(item, bot) => {
              onOpenChange(false);
              onOpenFile(item, bot);
            }}
          />
        ) : (
          <p role="status" className="px-4 py-12 text-center text-muted-foreground">
            {zh ? '连接云端后即可查看交付物' : 'Connect to the cloud to see deliverables.'}
          </p>
        ))}
      </DialogContent>
    </Dialog>
  );
}

type ListProps = Pick<DeliverablesModalProps, 'bots' | 'controller' | 'onOpenFile'>;

function DeliverablesList({ controller, bots, onOpenFile }: ListProps) {
  const { language } = useI18n();
  const zh = language.startsWith('zh');
  const [query, setQuery] = useState('');
  const { rows: files, pending, failed, retry } = useDeliverables(controller, bots, true);
  const search = query.trim().toLowerCase();
  const rows = files.filter(({ item, bot }) => !search ||
    [item.name, item.note, bot.name].join(' ').toLowerCase().includes(search));
  const searchLabel = zh ? '搜索交付物或同事' : 'Search deliverables or teammates';
  const format = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <>
      <label className="mx-4 mt-3 flex h-8 shrink-0 items-center gap-2 rounded-md border border-border bg-muted/60 px-2 text-muted-foreground focus-within:border-ring">
        <Search size={14} />
        <input type="search" className="min-w-0 flex-1 text-base text-foreground outline-none placeholder:text-muted-foreground"
          value={query} onChange={(e) => setQuery(e.target.value)} placeholder={searchLabel} aria-label={searchLabel} />
      </label>
      <div className="min-h-0 overflow-y-auto px-2 py-2" aria-busy={pending}>
        {failed.length > 0 && (
          <div role="alert" className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1 wrap-anywhere">
              {zh ? '未能加载' : 'Could not load'} {failed.map((bot) => bot.name).join(zh ? '、' : ', ')}
            </span>
            <button type="button" className="inline-flex shrink-0 items-center gap-1 rounded-sm p-1 text-link hover:bg-muted"
              onClick={retry}>
              <RefreshCw size={13} />{zh ? '重试' : 'Retry'}
            </button>
          </div>
        )}
        {pending && <p role="status" className="px-2 py-3 text-xs text-muted-foreground">{zh ? '正在加载…' : 'Loading…'}</p>}
        {!pending && !failed.length && !rows.length && (
          <p role="status" className="py-10 text-center text-muted-foreground">
            {search ? (zh ? '没有匹配的交付物' : 'No matching deliverables') : (zh ? '暂无交付物' : 'No deliverables yet')}
          </p>
        )}
        {rows.map(({ item, bot }) => {
          const name = item.name || item.target_ref;
          return (
            <div key={item.deliverable_id} className="flex items-center gap-1 rounded-md pr-1 hover:bg-muted/60">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-2.5 text-left focus-visible:bg-muted focus-visible:outline-1 focus-visible:outline-ring"
                title={name}
                onClick={() => onOpenFile(item, bot)}
              >
                <DeliverableIcon item={item} size={20} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-medium">{name}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <BotAvatar bot={bot} size={16} />
                    <span className="max-w-[50%] shrink-0 truncate">{bot.name}</span>
                    <ChevronRight size={12} className="shrink-0" />
                    {Number.isFinite(item.updated_at_ms) && (
                      <span className="truncate">{format.format(item.updated_at_ms)}</span>
                    )}
                  </span>
                </span>
              </button>
              <DeliverableActions item={item} controller={controller} />
            </div>
          );
        })}
      </div>
    </>
  );
}
