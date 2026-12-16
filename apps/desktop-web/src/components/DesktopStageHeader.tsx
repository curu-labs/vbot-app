import {
  BookOpen, ChevronRight, Contact, Download, Ellipsis, Folder, History, Inbox,
  Maximize, Minimize2, Monitor, PanelLeft, Search, ShieldCheck,
} from 'lucide-react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@vbot/ui/components/dropdown-menu';
import { cn } from '@vbot/ui/lib/utils';
import type { BotSummary, PendingInboxItem } from '../botClient';
import type { InspectorTab } from './DesktopInspector';
import { DesktopBotStatusPill } from './DesktopBotStatusPill';
import { BotAvatar } from './BotAvatar';
import { botRoleLabel, teammateStatus } from './botIdentity';

interface DesktopStageHeaderProps {
  onExpandSidebar: () => void;
  activeInspectorTab: InspectorTab | null;
  onToggleInspectorTab: (tab: InspectorTab) => void;
  onOpenCommandPalette: () => void;
  onOpenBrief: () => void;
  onOpenAccess?: () => void;
  focusMode: boolean;
  onToggleFocus: () => void;
  activeBot?: BotSummary | null;
  botDetailOpen?: boolean;
  onToggleBotDetail?: () => void;
  onOpenTakeover?: () => void;
  pendingItems: PendingInboxItem[];
  onOpenPendingInbox?: () => void;
  onExportSessionMarkdown?: (sessionId: string) => Promise<void>;
}

const toolClass = 'relative inline-flex size-[30px] shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground aria-pressed:bg-muted aria-pressed:text-link aria-expanded:bg-muted aria-expanded:text-foreground focus-visible:outline-1 focus-visible:outline-ring [&_svg]:size-4 [&_svg]:stroke-[1.6]';

export function DesktopStageHeader({
  onExpandSidebar, activeInspectorTab, onToggleInspectorTab,
  onOpenCommandPalette, onOpenBrief, onOpenAccess, focusMode, onToggleFocus, activeBot,
  botDetailOpen, onToggleBotDetail, onOpenTakeover, pendingItems, onOpenPendingInbox, onExportSessionMarkdown,
}: DesktopStageHeaderProps) {
  const zh = useI18n().language.startsWith('zh');
  const status = activeBot && teammateStatus(activeBot, pendingItems, false, zh);
  const expand = zh ? '展开团队侧栏' : 'Show team';
  const details = zh ? '同事详情' : 'Teammate details';
  const work = zh ? '工作记录' : 'Activity';
  const more = zh ? '更多操作' : 'More actions';
  const focus = focusMode ? (zh ? '退出专注模式' : 'Exit focus mode') : (zh ? '专注模式' : 'Focus mode');
  const pending = zh ? '待我处理' : 'Pending inbox';

  return (
    <header
      data-slot="desktop-stage-header"
      data-testid="desktop-stage-header"
      className="grid h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 border-b border-border px-5 @max-[670px]/desktop-stage:px-3 @max-[500px]/desktop-stage:gap-px @max-[500px]/desktop-stage:px-2"
    >
      <div className="flex min-w-0 items-center gap-1 @max-[500px]/desktop-stage:gap-0">
        <button type="button" className={cn(toolClass, !focusMode && 'min-[806px]:hidden')}
          onClick={onExpandSidebar} title={expand} aria-label={expand}>
          <PanelLeft />
          {pendingItems.length > 0 && !focusMode && (
            <span aria-hidden className="absolute top-0 right-0 size-1.5 rounded-full bg-primary" />
          )}
        </button>
        <DesktopBotStatusPill />
        {focusMode && (
          <button type="button" className={cn(toolClass, '@max-[495px]/desktop-stage:hidden')} onClick={onOpenPendingInbox} title={pending} aria-label={pending}>
            <Inbox />
            {pendingItems.length > 0 && <span className="absolute top-0 right-0 size-1.5 rounded-full bg-primary" />}
          </button>
        )}
      </div>
      {activeBot && status ? (
        <button
          type="button"
          data-slot="employee-pill"
          onClick={onToggleBotDetail}
          aria-expanded={botDetailOpen}
          title={details + ' · ' + botRoleLabel(activeBot, zh) + ' · ' + status.label}
          className="inline-flex h-9 min-w-0 max-w-[44cqw] items-center gap-2 rounded-full border border-input bg-muted/65 pr-[11px] pl-2 text-base transition-colors hover:bg-accent aria-expanded:border-primary/50 @max-[500px]/desktop-stage:max-w-[57cqw] @max-[500px]/desktop-stage:gap-[5px] @max-[500px]/desktop-stage:px-[7px]"
        >
          <BotAvatar bot={activeBot} size={24} />
          <span className="truncate font-semibold dark:text-neutral-200">{activeBot.name}</span>
          <span className={cn(
            'inline-flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground',
            status.tone === 'warning' && 'text-warning',
            status.tone === 'running' && 'text-success',
          )}>
            <i className="size-1.5 rounded-full bg-current" />
            <span className={cn(!zh && '@max-[450px]/desktop-stage:sr-only')}>{status.label}</span>
          </span>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      ) : <h1 className="mx-auto text-sm font-medium text-muted-foreground">VBot</h1>}
      <div className="ml-auto flex items-center gap-1.5 @max-[670px]/desktop-stage:gap-0.5 @max-[500px]/desktop-stage:gap-0">
        {activeBot && (
          <button type="button" className={cn(toolClass, 'w-auto gap-1.5 px-2 text-[length:calc(12.5px*var(--vc-font-scale,1))] @max-[500px]/desktop-stage:w-[30px] @max-[500px]/desktop-stage:px-0')}
            onClick={() => onToggleInspectorTab('work')} title={work} aria-label={work} aria-pressed={activeInspectorTab === 'work'}>
            <History />
            <span className="@max-[500px]/desktop-stage:hidden">{work}</span>
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger className={toolClass} title={more} aria-label={more}><Ellipsis /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            {activeBot && (
              <>
                <DropdownMenuItem onClick={onToggleBotDetail}><Contact />{details}</DropdownMenuItem>
                {onOpenAccess && (
                  <DropdownMenuItem onClick={onOpenAccess}><ShieldCheck />{zh ? '同事授权' : 'App access'}</DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => onToggleInspectorTab('files')}><Folder />{zh ? '云端文件' : 'Cloud files'}</DropdownMenuItem>
                <DropdownMenuItem onClick={onOpenTakeover}><Monitor />{zh ? '云电脑桌面' : 'Cloud desktop'}</DropdownMenuItem>
                {onExportSessionMarkdown && (
                  <DropdownMenuItem onClick={() => void onExportSessionMarkdown(activeBot.session_id)}>
                    <Download />{zh ? '导出对话' : 'Export chat'}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onClick={onOpenPendingInbox}><Inbox />{pending} ({pendingItems.length})</DropdownMenuItem>
            <DropdownMenuItem onClick={onOpenBrief}><BookOpen />{zh ? '工作简报' : 'Team brief'}</DropdownMenuItem>
            <DropdownMenuItem onClick={onOpenCommandPalette}><Search />{zh ? '搜索与操作' : 'Search and actions'}</DropdownMenuItem>
            <DropdownMenuItem onClick={onToggleFocus}>{focusMode ? <Minimize2 /> : <Maximize />}{focus}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
