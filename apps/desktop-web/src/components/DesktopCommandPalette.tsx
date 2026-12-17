import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { cn } from '@vbot/ui/lib/utils';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import {
  Activity, Blocks, BookOpen, CalendarClock, ChevronLeft, FileBox, FileText, Folder, Inbox, Link2,
  Puzzle, RefreshCw, UserPlus, type LucideIcon,
} from 'lucide-react';
import {
  Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut,
} from '@vbot/ui/components/command';
import type { BotDeliverable, BotSummary } from '../botClient.ts';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { loadSearchHistory, searchExcerpt, type SearchMember, type SearchMessage } from '../chat/teamSearch.ts';
import { sessionApi } from '../api/domains/index.ts';
import { BotAvatar } from './BotAvatar.tsx';
import { botRoleLabel } from './botIdentity.ts';
import { useDeliverables } from './useDeliverables';

export interface DesktopCommandPaletteProps {
  open: boolean;
  bots: BotSummary[];
  controller: CloudBotBridgeController;
  hasActiveBot: boolean;
  onSelectBot: (botId: string) => void;
  onOpenMessage: (botId: string, messageId: string) => void;
  onOpenFile: (item: BotDeliverable, bot: BotSummary) => void;
  onClose: () => void;
  onExecuteAction: (action: string) => void;
}

const sections = ['Messages', 'Files', 'Bots', 'Actions'] as const;
const filters = ['All', ...sections] as const;
type Filter = typeof filters[number];
type Category = typeof sections[number];
interface Entry {
  id: string;
  label: string;
  subtitle?: string;
  shortcut?: string;
  onSelect: () => void;
  bot?: BotSummary;
  icon?: LucideIcon;
}

// Opening a search owns one in-memory index. Five-second roster polls should
// not refetch every conversation; closing, reconnecting or changing users resets it.
export function DesktopCommandPalette(props: DesktopCommandPaletteProps) {
  if (!props.open) return null;
  const { config, auth, connectionStatus } = props.controller.getSnapshot();
  const scope = JSON.stringify([config.serverUrl, auth.orgId, auth.userId, connectionStatus, props.bots[0]?.org_id, props.bots[0]?.user_id]);
  return <SearchDialog key={scope} {...props} />;
}

function useSearchHistory(controller: CloudBotBridgeController, bots: BotSummary[]) {
  const roster = JSON.stringify(bots.filter(b => b.session_id).map(({ bot_id, session_id }) => ({ bot_id, session_id }))
    .sort((a, b) => a.session_id.localeCompare(b.session_id)));
  const [pages, setPages] = useState(new Map<string, SearchMessage[] | null>());
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    const members: SearchMember[] = JSON.parse(roster);
    setPages(new Map());
    const timer = setTimeout(() => {
      void loadSearchHistory(members,
        session_id => sessionApi.getSessionHistory(controller.api, session_id, abort.signal),
        abort.signal,
        (id, rows) => setPages(prev => new Map(prev).set(id, rows)));
    }, 200);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [controller, roster, retry]);

  const members = bots.filter(b => b.session_id);
  return {
    pages,
    pending: members.some(b => !pages.has(b.session_id)),
    failed: members.filter(b => pages.get(b.session_id) === null),
    retry: () => setRetry(v => v + 1),
  };
}

function SearchDialog({
  bots, controller, hasActiveBot, onSelectBot, onOpenMessage, onOpenFile, onClose, onExecuteAction,
}: DesktopCommandPaletteProps) {
  const { language } = useI18n();
  const zh = language.startsWith('zh');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const [selectedId, setSelectedId] = useState('');
  const [limit, setLimit] = useState(50);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const history = useSearchHistory(controller, bots);
  const files = useDeliverables(controller, bots, true);
  const q = query.trim().toLowerCase();
  const labels = zh
    ? { All: '全部', Messages: '对话', Files: '交付物', Bots: '同事', Actions: '操作' }
    : { All: 'All', Messages: 'Chats', Files: 'Files', Bots: 'Team', Actions: 'Actions' };
  const showChats = filter === 'All' || filter === 'Messages';
  const showFiles = filter === 'All' || filter === 'Files';
  const pending = (showChats && history.pending) || (showFiles && files.pending);
  const failedHistory = showChats && history.failed.length > 0;
  const failedFiles = showFiles && files.failed.length > 0;

  useEffect(() => {
    inputRef.current?.focus();
    setSelectedId('');
    setLimit(50);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [query, filter]);

  // The file list also changes as results arrive. Avoid re-scanning every
  // message on a file update or when the user moves between results.
  const messages = useMemo(() => {
    if (!showChats) return [];
    return bots.flatMap(bot => {
      const byName = !q || bot.name.toLowerCase().includes(q);
      return (history.pages.get(bot.session_id) ?? [])
        .filter(m => byName || m.text.toLowerCase().includes(q)).map(m => ({ bot, m }));
    }).sort((a, b) => b.m.at - a.m.at);
  }, [q, showChats, bots, history.pages]);
  const max = filter === 'All' ? (q ? 6 : 4) : limit;
  const groups = useMemo(() => {
    const result: Record<Category, Entry[]> = { Messages: [], Files: [], Bots: [], Actions: [] };
    const formatter = new Intl.DateTimeFormat(language, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const when = (time: number) => Number.isFinite(time) && time > 0 ? ' · ' + formatter.format(time) : '';
    const hits = (...parts: string[]) => !q || parts.some(part => part?.toLowerCase().includes(q));

    result.Messages = messages.slice(0, max).map(({ bot, m }) => ({
      id: 'message:' + bot.session_id + ':' + m.id, bot,
      label: searchExcerpt(m.text, q),
      subtitle: bot.name + (m.fromUser ? (zh ? ' · 我发送的' : ' · From me') : '') + when(m.at),
      onSelect: () => onOpenMessage(bot.bot_id, m.id),
    }));
    if (showFiles) {
      for (const { item, bot } of files.rows) {
        const title = item.name || item.target_ref;
        if (!hits(title, item.note, bot.name)) continue;
        result.Files.push({
          id: 'file:' + bot.bot_id + ':' + item.deliverable_id,
          label: title, subtitle: bot.name + when(item.updated_at_ms),
          icon: item.kind === 'file' ? FileText : Link2,
          onSelect: () => onOpenFile(item, bot),
        });
      }
    }
    for (const bot of bots) {
      const role = botRoleLabel(bot, zh);
      if (!hits(bot.name, role, bot.role, botRoleLabel(bot, !zh))) continue;
      result.Bots.push({
        id: 'bot:' + bot.bot_id, bot, label: bot.name, subtitle: role === bot.name ? undefined : role,
        onSelect: () => onSelectBot(bot.bot_id),
      });
    }

    function action(id: string, icon: LucideIcon, label: string, shortcut?: string) {
      if (!hits(label, id)) return;
      result.Actions.push({ id: 'action:' + id, label, icon, shortcut, onSelect: () => onExecuteAction(id) });
    }
    action('openBrief', BookOpen, zh ? '工作简报' : 'Work brief');
    action('openPendingInbox', Inbox, zh ? '待我处理' : 'Pending inbox', '⌥⇧I');
    action('openDeliverables', FileBox, zh ? '交付物' : 'Deliverables');
    if (hasActiveBot) {
      action('openWork', Activity, zh ? '工作记录' : 'Activity');
      action('openFiles', Folder, zh ? '云端文件' : 'Cloud files', '⌥⇧F');
      action('openRoutines', CalendarClock, zh ? '例行工作' : 'Routines');
      action('openSkills', Puzzle, zh ? '应用、技能与记忆' : 'Apps, skills and memory');
    }
    action('newBot', UserPlus, zh ? '添加 AI 同事' : 'Add AI teammate');
    action('openIntegrations', Blocks, zh ? '应用连接' : 'App connections');
    action('toggleSidebar', ChevronLeft, zh ? '展开 / 收起侧栏' : 'Toggle sidebar', '⌘B');
    action('resetLayout', RefreshCw, zh ? '恢复默认布局' : 'Reset layout');
    return result;
  }, [q, bots, messages, max, files.rows, language, zh, showFiles,
    hasActiveBot, onSelectBot, onExecuteAction, onOpenMessage, onOpenFile]);

  const order: readonly Category[] = filter === 'All' ? sections : [filter];
  const visible = order.map(category => {
    const entries = groups[category];
    const total = category === 'Messages' ? messages.length : entries.length;
    return { category, entries: entries.slice(0, max), total };
  }).filter(group => group.entries.length);
  const entries = visible.flatMap(group => group.entries);
  // Keep the highlighted result stable while another teammate's results arrive.
  const selectedIndex = Math.max(0, entries.findIndex(item => item.id === selectedId));
  const selected = entries[selectedIndex]?.id;
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected, selectedIndex]);

  const choose = (item: Entry | undefined) => {
    if (!item) return;
    onClose();
    item.onSelect();
  };
  const placeholder = zh ? '搜索对话、交付物、同事或操作…' : 'Search chats, files, teammates or actions…';

  return (
    <CommandDialog
      open
      onOpenChange={next => { if (!next) onClose(); }}
      label={zh ? '搜索与命令' : 'Search and commands'}
      backdropClassName="fixed inset-0 z-[1200] flex items-start justify-center bg-black/45 pt-[10dvh] backdrop-blur-[2px]"
      backdropTestId="desktop-command-palette"
      className="flex max-h-[80dvh] w-[min(580px,94vw)] flex-col overflow-hidden rounded-[15px] border border-border bg-popover text-foreground shadow-pop"
    >
      <Command
        value={query}
        onValueChange={setQuery}
        selectedIndex={selectedIndex}
        onSelectedIndexChange={next => setSelectedId(entries[typeof next === 'function' ? next(selectedIndex) : next]?.id ?? '')}
        itemCount={entries.length}
        onSelectIndex={idx => choose(entries[idx])}
        onKeyDown={event => {
          if (event.target instanceof HTMLButtonElement && event.key === 'Enter') {
            event.preventDefault();
            event.target.click();
          }
        }}
      >
        <CommandInput
          ref={inputRef}
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={selected && listId + '-' + encodeURIComponent(selected)}
          aria-autocomplete="list"
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) event.stopPropagation();
          }}
          wrapperClassName="shrink-0 border-b-0 px-5 py-2 [&>svg]:size-4 [&>svg]:text-muted-foreground"
          className="min-w-0 flex-1 border-none bg-transparent font-sans text-[length:calc(13.5px*var(--vc-font-scale,1))] text-foreground outline-none placeholder:text-muted-foreground"
          data-testid="command-palette-input"
          placeholder={placeholder} aria-label={placeholder}
          onClose={onClose}
        />
        <div role="group" aria-label={zh ? '搜索范围' : 'Search in'} className="flex shrink-0 flex-wrap gap-x-4 border-b border-border px-4">
          {filters.map(key => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
              className={cn('border-b-2 py-2 text-base hover:text-foreground', filter === key ? 'border-link text-foreground' : 'border-transparent text-muted-foreground')}>
              {labels[key]}
            </button>
          ))}
        </div>
        {(pending || failedHistory || failedFiles) && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 px-5 pt-2 text-sm text-muted-foreground" role="status">
            {pending && <span>{zh ? '正在查找…' : 'Searching…'}</span>}
            {(failedHistory || failedFiles) && (
              <>
                <span>{zh ? '部分内容加载失败' : 'Some results are unavailable'}</span>
                <button type="button" className="inline-flex items-center gap-1 py-1 text-link" onClick={() => {
                  if (failedHistory) history.retry();
                  if (failedFiles) files.retry();
                }}><RefreshCw className="size-3" />{zh ? '重试' : 'Retry'}</button>
              </>
            )}
          </div>
        )}
        <CommandList id={listId} ref={listRef} aria-label={zh ? '搜索结果' : 'Search results'} className="min-h-0 flex-1 overflow-y-auto p-2">
          {!entries.length && !pending && !failedHistory && !failedFiles && (
            <CommandEmpty className="py-10 text-center text-base text-muted-foreground">
              {q ? (zh ? '没有匹配的结果' : 'No matching results') : (zh ? '暂无内容' : 'Nothing here yet')}
            </CommandEmpty>
          )}
          {visible.map(({ category, entries: rows, total }) => (
            <CommandGroup key={category}
              heading={filter === 'All' ? labels[category] : undefined}
              headingClassName="px-2 pt-1.5 pb-1 text-sm font-medium text-muted-foreground">
              {rows.map(item => (
                <CommandItem
                  key={item.id}
                  id={listId + '-' + encodeURIComponent(item.id)}
                  selected={selected === item.id}
                  data-testid="command-palette-item"
                  className="gap-3 rounded-md px-2 py-2 font-sans hover:bg-transparent data-[selected=true]:bg-[var(--vc-sidebar-accent)]"
                  onMouseMove={() => setSelectedId(item.id)}
                  onSelect={() => choose(item)}
                >
                  {item.bot ? <BotAvatar bot={item.bot} size={27} /> : item.icon && <item.icon className="size-4 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1">
                    <span data-slot="command-palette-item-label" className="block truncate text-base">{item.label}</span>
                    {item.subtitle && <span data-slot="command-palette-item-sub" className="mt-0.5 block truncate text-sm text-muted-foreground">{item.subtitle}</span>}
                  </span>
                  {item.shortcut && <CommandShortcut>{item.shortcut}</CommandShortcut>}
                </CommandItem>
              ))}
              {total > rows.length && (
                <button type="button" className="w-full px-2 py-1.5 text-left text-sm text-link hover:underline"
                  onClick={() => filter === 'All' ? setFilter(category) : setLimit(v => v + 50)}>
                  {zh ? '查看更多' : 'Show more'} · {total}
                </button>
              )}
            </CommandGroup>
          ))}
        </CommandList>
        {showChats && (
          <p data-slot="command-palette-scope" className="m-0 shrink-0 border-t border-border px-5 py-2.5 text-sm text-muted-foreground">
            {zh ? '搜索范围包含每位同事最近 300 条对话消息。' : 'Search covers the latest 300 chat messages per teammate.'}
          </p>
        )}
      </Command>
    </CommandDialog>
  );
}
