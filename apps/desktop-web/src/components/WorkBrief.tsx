import { useEffect, useState } from 'react';
import { BookOpen, ChevronRight, RefreshCw } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@vbot/ui/components/dialog';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { BotSummary, BotDeliverable, PendingInboxItem } from '../botClient';
import type { CloudBotBridgeController } from '../cloudBotBridge';
import { BotAvatar } from './BotAvatar';
import { DeliverableIcon } from './DeliverableFile';
import { useDeliverables } from './useDeliverables';
import { teammateStatus } from './botIdentity';

// Only persist a timestamp per workspace. A background poll must not move the
// boundary while the user is away or consume a pending action.
export function useReturnWindow(scope: string) {
  const [period, setPeriod] = useState<{ scope: string; since: number; returned: boolean }>();
  useEffect(() => {
    if (!scope) return;
    const key = 'vbot.lastVisible.' + scope;
    const now = Date.now();
    let last = 0;
    try { last = Number(localStorage.getItem(key)); } catch { /* Private browsing */ }
    const returned = last > 0 && now - last >= 60000;
    setPeriod({ scope, since: returned ? last : now - 86400000, returned });
    function save() {
      try { localStorage.setItem(key, String(Date.now())); } catch { /* Optional */ }
    }
    let hiddenSince = document.hidden ? now : 0;
    const visibility = () => {
      if (document.hidden) {
        hiddenSince = Date.now();
      } else {
        if (hiddenSince && Date.now() - hiddenSince >= 60000) {
          setPeriod({ scope, since: hiddenSince, returned: true });
        }
        hiddenSince = 0;
      }
      save();
    };
    // Defer the first write so remounting effects in StrictMode read the
    // same original boundary. A reconnect must not consume an absence.
    const initial = setTimeout(() => { if (!document.hidden) save(); }, 0);
    const timer = setInterval(() => { if (!document.hidden) save(); }, 30000);
    const leave = () => { if (!document.hidden) save(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', leave);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', leave);
    };
  }, [scope]);
  return period?.scope === scope && scope ? period : undefined;
}

type BriefProps = {
  open: boolean;
  onClose: () => void;
  bots: BotSummary[];
  pendingItems: PendingInboxItem[];
  controller: CloudBotBridgeController;
  period?: ReturnType<typeof useReturnWindow>;
  onOpenAction: (id: string) => void;
  onOpenBot: (id: string) => void;
  onOpenFile: (item: BotDeliverable, bot: BotSummary) => void;
  isBotUnread: (bot: BotSummary) => boolean;
};

export function WorkBrief({ open, onClose, bots, controller, pendingItems, period, onOpenAction, onOpenBot, onOpenFile, isBotUnread }: BriefProps) {
  const { language } = useI18n();
  const zh = language.startsWith('zh');
  const { rows, pending, failed, retry } = useDeliverables(controller, bots, open);
  const recent = rows.filter(({ item }) => item.updated_at_ms >= (period?.since ?? 0));
  const others = bots.filter(b => b.turn_status === 'running' ||
    (isBotUnread(b) && !recent.some(row => row.bot.bot_id === b.bot_id)));
  const format = new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const rowClass = 'flex w-full min-w-0 items-center gap-3 border-b border-border px-1 py-3 text-left text-[length:calc(13.5px*var(--vc-font-scale,1))] last:border-0 hover:bg-muted';
  const tag = 'mt-5 mb-1 text-xs font-medium text-muted-foreground';
  const go = (cb: () => void) => { onClose(); cb(); };
  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent data-slot="work-brief" className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-[15px] p-0 sm:max-w-[512px]">
        <DialogTitle className="flex min-h-14 items-center gap-2 border-b border-border px-5 pr-12 text-[length:calc(15px*var(--vc-font-scale,1))]">
          <BookOpen size={17} />{zh ? '工作简报' : 'Team brief'}
        </DialogTitle>
        <div className="min-h-0 overflow-auto px-5 pt-4 pb-6">
          <div className="text-xs text-muted-foreground">
            {period?.returned ? (zh ? '离开期间及返回后的进展' : 'Updates since you left') : (zh ? '团队近期进展' : 'Recent team updates')}
            {period && ' · ' + format.format(period.since) + (zh ? ' 至今' : ' – now')}
          </div>
          <h3 className={tag}>{zh ? '待我处理' : 'Needs you'} · {pendingItems.length}</h3>
          {!pendingItems.length && <p className="py-2 text-sm">{zh ? '当前没有待办' : 'Nothing pending'}</p>}
          {pendingItems.map(item => {
            const bot = bots.find(b => b.session_id === item.session_id);
            const status = teammateStatus({ session_id: item.session_id }, [item], false, zh);
            return (
              <button className={rowClass} key={item.action_id} onClick={() => go(() => onOpenAction(item.action_id))}>
                <BotAvatar bot={bot ?? { avatar: item.bot_avatar }} size={29}/>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.preview?.questions?.[0]?.question || item.reason || item.preview?.description || item.tool_name || status.label}</span>
                  <span className="text-xs text-muted-foreground">{bot?.name || item.bot_name} · {format.format(item.created_at_ms)}</span>
                </span>
                <span className="text-xs text-warning">{status.label}</span><ChevronRight size={14}/>
              </button>
            );
          })}
          <h3 className={tag}>{zh ? '团队交付' : 'Deliverables'} · {recent.length}</h3>
          {failed.length > 0 && <button className="flex items-center gap-2 text-xs text-warning" onClick={retry}>
            <RefreshCw size={13}/>{zh ? '部分交付物未加载，重试' : 'Some files could not load. Retry'}
          </button>}
          {pending && <div role="status" className="py-2 text-sm">{zh ? '正在加载…' : 'Loading…'}</div>}
          {!pending && !recent.length && !failed.length && <p className="py-2 text-sm">{zh ? '没有新交付物' : 'No new files'}</p>}
          {recent.map(({ bot, item }) => (
            <button className={rowClass} key={item.deliverable_id} onClick={() => go(() => onOpenFile(item, bot))}>
              <DeliverableIcon item={item} size={20}/>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.name || item.target_ref}</span>
                <span className="text-xs text-muted-foreground">{bot.name} · {format.format(item.updated_at_ms)}</span>
              </span>
              <ChevronRight size={14}/>
            </button>
          ))}
          {!!others.length && <h3 className={tag}>{zh ? '其他进展' : 'Other updates'}</h3>}
          {others.map(bot => (
            <button className={rowClass} key={bot.bot_id} onClick={() => go(() => onOpenBot(bot.bot_id))}>
              <BotAvatar bot={bot} size={29}/><span className="min-w-0 flex-1">
                <span className="block truncate">{bot.name} · {teammateStatus(bot, pendingItems, isBotUnread(bot), zh).label}</span>
                {bot.preview && <span className="block truncate text-xs text-muted-foreground">{bot.preview}</span>}
              </span><ChevronRight size={14}/>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
