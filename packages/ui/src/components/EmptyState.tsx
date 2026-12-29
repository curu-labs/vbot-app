/** 空状态（#empty-state）：问候 + 工作区路径 + 拖放提示 + 可插拔宿主引导区（onboardingSlot） */
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { postMessage } from '../bridge';
import { useI18n } from '../i18n/I18nProvider';
import { shallow } from '../store/createStore';
import { useStore } from '../store/useStore';
import { useUIHost } from '../context/UIHostContext';
import { HISTORY_PAGE_SIZE } from '../utils/groupSessionHistory';
import { AsciiJellyfish } from './AsciiJellyfish';
import { OceanRays } from './OceanRays';
import { BrandIcon } from './icons';
import { workspaceDisplayPath } from '../utils/pathUtils';

function greetingKey(h: number): string {
  if (h < 5) return 'V2.Empty.GreetingNight';
  if (h < 11) return 'V2.Empty.GreetingMorning';
  if (h < 14) return 'V2.Empty.GreetingNoon';
  if (h < 18) return 'V2.Empty.GreetingAfternoon';
  return 'V2.Empty.GreetingEvening';
}

export interface EmptyStateProps {
  /** 宿主自定义的底部引导插槽（例如桌面端 Getting Started 快捷卡） */
  onboardingSlot?: ReactNode;
  emblem?: ReactNode;
  heading?: string;
  subtitle?: string;
}

export function relativeTimeShort(iso: string, t: (key: string, ...args: unknown[]) => string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return t('V2.SessionHistory.MinutesAgo', Math.max(mins, 1));
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t('V2.SessionHistory.HoursAgo', hours);
  return t('V2.SessionHistory.DaysAgo', Math.floor(hours / 24));
}

/**
 * VS Code 空态直出最近 3 条对话：无框轻量列表，免去跑顶栏开抽屉的鼠标折返。
 */
function VsCodeRecentSessions() {
  const { workspaceRoot } = useUIHost();
  const requestedRef = useRef(false);
  const {
    historySessions,
    historyRequestId,
    pinnedSessionIds,
    beginHistoryRefresh,
    setSessionHistoryOpen,
  } = useStore(
    (s) => ({
      historySessions: s.historySessions,
      historyRequestId: s.historyRequestId,
      pinnedSessionIds: s.pinnedSessionIds,
      beginHistoryRefresh: s.beginHistoryRefresh,
      setSessionHistoryOpen: s.setSessionHistoryOpen,
    }),
    shallow,
  );

  useEffect(() => {
    if (requestedRef.current || !workspaceRoot || historySessions.length > 0 || historyRequestId) {
      return;
    }
    requestedRef.current = true;
    const requestId = beginHistoryRefresh();
    postMessage({ type: 'listHistory', offset: 0, limit: HISTORY_PAGE_SIZE, requestId });
  }, [workspaceRoot, historySessions.length, historyRequestId, beginHistoryRefresh]);

  const pinnedSet = useMemo(() => new Set(pinnedSessionIds), [pinnedSessionIds]);
  const recents = useMemo(() => {
    if (historySessions.length === 0) return [];
    const pinned = historySessions.filter((s) => pinnedSet.has(s.id));
    const rest = historySessions.filter((s) => !pinnedSet.has(s.id));
    return [...pinned, ...rest].slice(0, 3);
  }, [historySessions, pinnedSet]);

  if (recents.length === 0) return null;

  const openAllHistory = () => {
    const requestId = beginHistoryRefresh();
    setSessionHistoryOpen(true);
    postMessage({ type: 'listHistory', offset: 0, limit: HISTORY_PAGE_SIZE, requestId });
  };

  return (
    <RecentSessions
      sessions={recents}
      count={historySessions.length}
      onOpenAll={openAllHistory}
      isPinned={(id) => pinnedSet.has(id)}
      onOpen={(id) => postMessage({ type: 'loadHistory', sessionId: id })}
    />
  );
}

export function RecentSessions({ sessions, count, onOpen, onOpenAll, isPinned }: {
  sessions: readonly { id: string; title: string; updatedAt: string; tooltip?: string }[];
  count: number;
  onOpen: (id: string) => void;
  onOpenAll: () => void;
  isPinned?: (id: string) => boolean;
}) {
  const { t } = useI18n();
  return (
    <div
      data-slot="empty-recents"
      className="mt-6 flex w-full max-w-[340px] flex-col gap-0.5 text-left animate-rise-in"
    >
      <div className="mb-1 flex items-center justify-between px-2 text-xs font-semibold text-muted-foreground">
        <span>{t('V2.SessionHistory.RecentHeading')}</span>
        <button
          type="button"
          data-slot="empty-view-all-history"
          className="cursor-pointer rounded-md border-0 bg-transparent px-1 py-0.5 font-sans text-xs font-medium text-link transition-colors duration-120 hover:bg-primary/10"
          onClick={onOpenAll}
        >
          {t('V2.SessionHistory.ViewAllCount', { count })}
        </button>
      </div>
      {sessions.map((session) => {
        return (
          <button
            key={session.id}
            type="button"
            data-slot="empty-recent-item"
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left font-sans transition-colors duration-100 hover:bg-muted/70"
            title={session.tooltip}
            onClick={() => onOpen(session.id)}
          >
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">
              {isPinned?.(session.id) ? '📌 ' : ''}
              {session.title || session.id}
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {relativeTimeShort(session.updatedAt, t)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({ onboardingSlot, emblem, heading, subtitle }: EmptyStateProps = {}) {
  const { t } = useI18n();
  const host = useUIHost();
  const desktopWorkspaceState = useStore((s) => s.desktopWorkspaceState);
  const userName = host.userName;
  const root = desktopWorkspaceState?.workspaceRoot || host.workspaceRoot;
  const rootLabel = host.residentSession ? '' : workspaceDisplayPath(root, host.homeDir);
  const resolvedOnboardingSlot =
    onboardingSlot !== undefined
      ? onboardingSlot
      : host.hostType === 'desktop'
        ? null
        : <VsCodeRecentSessions />;

  return (
    <div
      id="empty-state"
      data-slot="empty-state"
      className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-5"
    >
      <OceanRays />
      <AsciiJellyfish />
      <div data-slot="empty-content" className="relative z-[1] my-auto flex w-full shrink-0 flex-col items-center py-5">
        <div
          data-slot="empty-logo"
          className="mb-3 flex size-[72px] items-center justify-center text-foreground animate-rise-in [&_svg]:block [&_svg]:size-full"
        >
          {emblem ?? <BrandIcon size={72} />}
        </div>
        <div
          id="empty-hi"
          data-slot="empty-greeting"
          className="mb-[3px] max-w-full truncate text-[length:calc(16px*var(--vc-font-scale,1))] leading-6 font-semibold animate-rise-in [animation-delay:70ms]"
        >
          {heading ?? t(greetingKey(new Date().getHours()))}{!heading && userName ? `，${userName}` : ''}
        </div>
        <div
          data-slot="empty-subtitle"
          title={rootLabel}
          className="mb-[22px] max-w-full truncate text-sm text-muted-foreground animate-rise-in [animation-delay:140ms]"
        >
          {subtitle ?? t(host.residentSession ? 'V2.Empty.AskBot' : 'V2.Empty.AskAnything')}{rootLabel ? ` · ${rootLabel}` : ''}
        </div>
        {!host.residentSession && <div
          data-slot="empty-drop-hint"
          className="mt-3.5 text-center text-xs text-muted-foreground animate-rise-in [animation-delay:550ms] [&_kbd]:rounded-[3px] [&_kbd]:border [&_kbd]:border-border [&_kbd]:bg-muted [&_kbd]:text-foreground [&_kbd]:px-1 [&_kbd]:font-mono [&_kbd]:text-xs"
        >
          {t('V2.Empty.DropHintBefore')}<kbd>Shift</kbd>{t('V2.Empty.DropHintAfter')}
        </div>}

        {resolvedOnboardingSlot}
      </div>
    </div>
  );
}
