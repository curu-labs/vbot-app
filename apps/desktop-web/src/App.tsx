/**
 * VBot Desktop App
 * Persistent AI Teammate workspace: Bot Roster + 1-on-1 Primary Session + Global Pending Inbox + Persistent Cloud Machine.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { useStore } from '@vbot/ui/store/useStore';
import { postMessage } from '@vbot/ui/bridge';
import { subscribeHostMessages } from '@vbot/ui/hostMessageBus';
import { useHostMessages } from '@vbot/ui/hooks/useHostMessages';
import { UIHostProvider } from '@vbot/ui/context/UIHostContext';
import { cn } from '@vbot/ui/lib/utils';
import { useBotWorkspace, type BotSummary, type BotDeliverable } from './botClient.ts';
import { integrationsApi } from './api/domains/index.ts';
import { loginUnavailable } from './cloudBotBridge.ts';
import { BotCreatorModal } from './components/BotCreatorModal.tsx';
import { BotDetailDrawer, type BotDetailTab } from './components/BotDetailDrawer.tsx';
import { AppsModal } from './components/AppsModal.tsx';
import { BotRosterSidebar } from './components/BotRosterSidebar.tsx';
import { DesktopChatStage } from './components/DesktopChatStage';
import { DesktopInspector, type InspectorTab } from './components/DesktopInspector';
import { WindowControls } from './components/WindowControls';
import { DesktopCommandPalette } from './components/DesktopCommandPalette';
import { DesktopTakeoverModal } from './components/DesktopTakeoverModal.tsx';
import { PendingInboxModal } from './components/PendingInboxModal.tsx';
import { DesktopUpdateDialog } from './components/DesktopUpdateDialog.tsx';
import { ReleaseNotesDialog } from './components/ReleaseNotesDialog.tsx';
import { ContractTooNewBanner } from './components/ContractTooNewBanner.tsx';
import { useDesktopUpdate } from './useDesktopUpdate.ts';
import { buildViewModel } from './desktopUpdateModel.ts';
import { PlatformSettingsModal, type PlatformSettingsTab } from './components/PlatformSettingsModal.tsx';
import {
  AdminConsolePage,
  adminPathForSection,
  adminSectionFromPath,
  isAdminRoutePath,
  type AdminPageSection,
} from './components/AdminConsolePage.tsx';
import { WorkBrief, useReturnWindow } from './components/WorkBrief';
import { TeamModal, type TeamTab } from './components/TeamModal.tsx';
import { RoutinesModal, type RoutineSeed } from './components/RoutinesModal';
import { DeliverableFile } from './components/DeliverableFile';
import { isOutgoing } from './chat/actionReview';
import { useDeliveryHistory } from './components/useDeliveryHistory';
import { DeliverablesModal } from './components/DeliverablesModal';
import { DesktopBotStatusPill, OPEN_CONNECTION_EVENT } from './components/DesktopBotStatusPill';
import { toggleDesktopTheme } from './desktopTheme';
import { useDesktopSidebar } from './useDesktopSidebar';

const DEFAULT_INSPECTOR_WIDTH = 360;

function App() {
  const { language } = useI18n();
  const zh = language === 'zh-CN';
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const {
    collapsed: sidebarCollapsed,
    toggle: toggleRoster,
    expand,
    compact,
    dismissCompact,
    reset: resetSidebar,
  } = useDesktopSidebar();
  const [inspectorTab, setInspectorTab] = useState<InspectorTab | null>(null);
  const [inspectorWidth, setInspectorWidth] = useState<number>(DEFAULT_INSPECTOR_WIDTH);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [inbox, setInbox] = useState<{ focus?: string } | null>(null);
  const [briefOpen, setBriefOpen] = useState(false);
  const [routines, setRoutines] = useState<{ seed?: RoutineSeed } | null>(null);
  const [preview, setPreview] = useState<BotDeliverable | null>(null);
  const [jump, setJump] = useState<{ botId: string; messageId: string }>();
  const openRoutines = useCallback((seed?: RoutineSeed) => {
    dismissCompact();
    setRoutines({ seed });
  }, [dismissCompact]);
  const openInbox = useCallback((focus?: string) => {
    dismissCompact();
    setInbox({ focus });
  }, [dismissCompact]);
  const [deliverablesOpen, setDeliverablesOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [platformSettingsOpen, setPlatformSettingsOpen] = useState(false);
  const [platformSettingsTab, setPlatformSettingsTab] = useState<PlatformSettingsTab>('byok');
  const [adminRoute, setAdminRoute] = useState<{ open: boolean; section: AdminPageSection }>(() => {
    const path = typeof window !== 'undefined' ? window.location.pathname : '/';
    return {
      open: isAdminRoutePath(path),
      section: adminSectionFromPath(path),
    };
  });
  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname;
      setAdminRoute({
        open: isAdminRoutePath(path),
        section: adminSectionFromPath(path),
      });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const navigateAdmin = useCallback((section: AdminPageSection) => {
    dismissCompact();
    setAdminRoute({ open: true, section });
    const nextPath = adminPathForSection(section);
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      try {
        window.history.pushState({}, '', nextPath);
      } catch {
        // ignore restricted history environments
      }
    }
  }, [dismissCompact]);
  const exitAdmin = useCallback(() => {
    setAdminRoute((prev) => ({ ...prev, open: false }));
    if (typeof window !== 'undefined' && isAdminRoutePath(window.location.pathname)) {
      try {
        window.history.pushState({}, '', '/');
      } catch {
        // ignore restricted history environments
      }
    }
  }, []);
  const [teamTab, setTeamTab] = useState<TeamTab | null>(null);
  const navigateTeam = useCallback((tab: TeamTab) => {
    dismissCompact();
    setTeamTab(tab);
  }, [dismissCompact]);
  const [botDetailOpen, setBotDetailOpen] = useState(false);
  const [botDetailTab, setBotDetailTab] = useState<BotDetailTab>('settings');
  const [appsOpen, setAppsOpen] = useState(false);
  // 连接应用弹窗里有变动时加一，让打开着的同事详情重新拉取授权列表。
  const [appsRev, setAppsRev] = useState(0);
  const bumpAppsRev = useCallback(() => setAppsRev((n) => n + 1), []);
  const [takeoverState, setTakeoverState] = useState<{
    open: boolean;
    botId?: string;
    targetUrl?: string;
    autoAcquire?: boolean;
  }>({ open: false });
  const viewer = useStore((s) => s.viewer);
  const setViewer = useStore((s) => s.setViewer);

  const {
    controller,
    failedSessionId,
    cloudSnap,
    bots,
    activeBot,
    templates,
    pendingItems,
    machineInfo,
    isAdmin,
    isBotUnread,
    refreshAll,
    refreshTemplates,
    selectBot,
    createBot,
    importBotSpec,
    importShareCode,
    importGrokLink,
    exportSessionMarkdown,
    updateBot,
    deleteBot,
    respondApproval,
    wakeMachine,
  } = useBotWorkspace();
  const paneOpen = inspectorTab !== null || (botDetailOpen && !!activeBot);
  const isDesktopHost = Boolean(cloudSnap.config.desktopMode);
  const incompatibleContract = cloudSnap.contractVersion?.kind === 'incompatible';
  const desktopUpdate = useDesktopUpdate(
    { url: cloudSnap.config.localDesktopApiUrl, token: cloudSnap.config.localDesktopApiToken },
    incompatibleContract,
  );
  const updateVm = buildViewModel(desktopUpdate.state, incompatibleContract);

  const closePanels = useCallback(() => {
    setInspectorTab(null);
    setBotDetailOpen(false);
  }, []);

  const toggleSidebar = useCallback(() => {
    if (focusMode) {
      setFocusMode(false);
      if (compact) expand();
    } else toggleRoster();
  }, [compact, expand, focusMode, toggleRoster]);

  const openConversation = useCallback((botId: string) => {
    dismissCompact();
    setJump(undefined);
    if (botId !== activeBot?.bot_id) {
      closePanels();
      setViewer(null);
    }
    void selectBot(botId);
  }, [activeBot?.bot_id, closePanels, dismissCompact, selectBot, setViewer]);

  const openTakeover = () =>
    setTakeoverState({ open: true, botId: activeBot?.bot_id, autoAcquire: false });

  const openConnection = () => {
    dismissCompact();
    if (isDesktopHost) window.dispatchEvent(new Event(OPEN_CONNECTION_EVENT));
    else if (cloudSnap.auth.ssoEnabled || cloudSnap.auth.devLoginEnabled) controller.loginWithSso();
    else controller.connect();
  };

  const openAccountSettings = () => {
    setPlatformSettingsTab('account');
    setPlatformSettingsOpen(true);
  };

  // 左下角「连接应用」按钮上叠放的已连接应用；连接应用弹窗有变动（appsRev）时重新拉取。
  const [connectedApps, setConnectedApps] = useState<Array<{ id: string; slug: string; name: string; ok: boolean }>>([]);
  const cloudConnected = cloudSnap.connectionStatus === 'connected';
  const scope = cloudConnected && bots.length
    ? JSON.stringify([cloudSnap.config.serverUrl, bots[0].user_id]) : '';
  const period = useReturnWindow(scope);
  const deliveries = useDeliveryHistory(controller, scope, activeBot, pendingItems);
  useEffect(() => {
    setPreview(null);
    setDeliverablesOpen(false);
    setCommandPaletteOpen(false);
    setInbox(null);
    setBriefOpen(false);
    setRoutines(null);
    setAppsOpen(false);
    setTeamTab(null);
    setJump(undefined);
  }, [scope]);
  useEffect(() => {
    if (!cloudConnected) {
      setConnectedApps([]);
      return;
    }
    let cancelled = false;
    integrationsApi
      .listEcosystemConnections(controller.api)
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.connections) ? res.connections : [];
        setConnectedApps(list.map((c) => ({ id: c.connection_id, slug: c.slug, name: c.name, ok: c.status === 'ok' })));
      })
      .catch(() => {
        // 拉取失败时保留旧列表，不影响主流程。
      });
    return () => {
      cancelled = true;
    };
  }, [controller, cloudConnected, appsRev]);

  // Host messages → store: shared message bus for transcript, streaming, approvals, and attachments.
  useHostMessages();

  useEffect(() => {
    if (viewer?.mode !== 'file') return;
    setBotDetailOpen(false);
    setInspectorTab('files');
  }, [viewer]);

  const toggleInspectorTab = useCallback((tab: InspectorTab) => {
    setBotDetailOpen(false);
    setInspectorTab((prev) => prev === tab ? null : tab);
  }, []);

  const selectInspectorTab = useCallback((tab: InspectorTab) => {
    setBotDetailOpen(false);
    setInspectorTab(tab);
  }, []);

  const handleOpenBotDetail = useCallback(
    (botId?: string, tab: BotDetailTab = 'settings') => {
      if (botId) openConversation(botId);
      setInspectorTab(null);
      setBotDetailTab(tab);
      setBotDetailOpen(true);
    },
    [openConversation],
  );

  const openFile = useCallback((item: BotDeliverable, bot: BotSummary) => {
    if (item.kind === 'file' && item.deliverable_id) setPreview(item);
    else handleOpenBotDetail(bot.bot_id, 'deliverables');
  }, [handleOpenBotDetail]);

  const executeDesktopAction = useCallback(
    (action: string) => {
      switch (action) {
        case 'toggleSidebar':
          toggleSidebar();
          break;
        case 'openWork':
        case 'openFiles':
          if (activeBot) selectInspectorTab(action === 'openWork' ? 'work' : 'files');
          break;
        case 'openDeliverables':
          setDeliverablesOpen(true);
          break;
        case 'openBrief':
          setBriefOpen(true);
          break;
        case 'openRoutines':
          openRoutines();
          break;
        case 'openSkills':
          if (activeBot) handleOpenBotDetail(undefined, 'skills');
          break;
        case 'newBot':
          setCreatorOpen(true);
          break;
        case 'openPendingInbox':
          openInbox();
          break;
        case 'openIntegrations':
          setAppsOpen(true);
          break;
        case 'commandPalette':
          setCommandPaletteOpen((prev) => !prev);
          break;
        case 'resetLayout':
          resetSidebar();
          setFocusMode(false);
          closePanels();
          setInspectorWidth(DEFAULT_INSPECTOR_WIDTH);
          break;
      }
    },
    [activeBot, closePanels, handleOpenBotDetail, openInbox, openRoutines, resetSidebar, selectInspectorTab, toggleSidebar],
  );

  useEffect(() => {
    return subscribeHostMessages((message) => {
      if (message.type === 'desktopMenuAction' && typeof message.action === 'string') {
        executeDesktopAction(message.action);
      }
    });
  }, [executeDesktopAction]);

  useEffect(() => {
    const onQuickAction = (event: Event) => {
      const action = (event as CustomEvent<{ action?: string }>).detail?.action;
      if (action) executeDesktopAction(action);
    };
    window.addEventListener('vcoder:desktopQuickAction', onQuickAction);
    return () => window.removeEventListener('vcoder:desktopQuickAction', onQuickAction);
  }, [executeDesktopAction]);

  // Escape dismisses the temporary layout before the transcript's stop shortcut.
  useEffect(() => {
    if (!focusMode && !(compact && !sidebarCollapsed)) return;
    const dismiss = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.shiftKey || e.isComposing || e.defaultPrevented ||
        document.querySelector('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')) return;
      e.preventDefault();
      dismissCompact();
      setFocusMode(false);
    };
    window.addEventListener('keydown', dismiss, true);
    return () => window.removeEventListener('keydown', dismiss, true);
  }, [compact, dismissCompact, focusMode, sidebarCollapsed]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      if ((e.target as HTMLElement | null)?.closest('[role="dialog"], [role="alertdialog"]')) return;
      if (activeBot && e.altKey && e.shiftKey && e.code === 'KeyF') {
        e.preventDefault();
        toggleInspectorTab('files');
      } else if (e.altKey && e.shiftKey && e.code === 'KeyI') {
        e.preventDefault();
        setInbox(prev => prev ? null : {});
      } else if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        (e.code === 'KeyK' || e.code === 'KeyP')
      ) {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.code === 'KeyB') {
        e.preventDefault();
        toggleSidebar();
      } else if (e.shiftKey && e.key === 'Escape' && (inspectorTab !== null || botDetailOpen)) {
        e.preventDefault();
        closePanels();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeBot, botDetailOpen, closePanels, inspectorTab, toggleInspectorTab, toggleSidebar]);

  useEffect(() => {
    postMessage({ type: 'listHistory' });
  }, []);

  const handleResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      dragCleanupRef.current?.();
      const startX = e.clientX;
      const startWidth = inspectorWidth;
      const onMove = (moveEvent: MouseEvent) => {
        const delta = startX - moveEvent.clientX;
        const maxWidth = Math.max(320, Math.floor(window.innerWidth * 0.6));
        const next = Math.min(maxWidth, Math.max(320, startWidth + delta));
        setInspectorWidth(next);
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      dragCleanupRef.current = onUp;
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [inspectorWidth],
  );

  useEffect(() => () => dragCleanupRef.current?.(), []);

  return (
    <UIHostProvider
      hostType="desktop"
      userName={cloudSnap.auth.displayName || cloudSnap.auth.username || cloudSnap.auth.userId || undefined}
      residentSession
      canRunShellInTerminal={false}
      onQuickAction={executeDesktopAction}
    >
      <ContractTooNewBanner
        maxClient={cloudSnap.contractVersion?.kind === 'client_too_new' ? cloudSnap.contractVersion.maxClient : null}
      />
      <div
        data-slot="desktop-app"
        className="flex h-full w-full flex-row overflow-hidden bg-background text-foreground [--vc-claude-content-max-width:900px] [--vc-content-gutter-x:clamp(12px,4cqw,28px)]"
      >
        {!cloudConnected && loginUnavailable(cloudSnap.auth) ? (
          <main className="m-auto flex flex-col items-center gap-2 p-6 text-center">
            <WindowControls floating />
            <h1 className="m-0 text-lg font-semibold">
              {adminRoute.open ? (zh ? 'VBot 管理后台' : 'VBot Admin Console') : 'VBot'}
            </h1>
            <p role="status" className="m-0 text-sm text-muted-foreground">
              {zh ? '本环境暂未开放登录。' : 'Sign-in is currently unavailable in this environment.'}
            </p>
            {isDesktopHost && <DesktopBotStatusPill />}
          </main>
        ) : adminRoute.open ? (
          <>
            {isDesktopHost && (
              <div className="hidden" aria-hidden>
                <DesktopBotStatusPill />
              </div>
            )}
            <AdminConsolePage
              controller={controller}
              connected={cloudConnected}
              isAdmin={isAdmin}
              isDesktopHost={isDesktopHost}
              localLoginEnabled={cloudSnap.auth.localLoginEnabled === true}
              ssoAvailable={cloudSnap.auth.ssoEnabled || cloudSnap.auth.devLoginEnabled}
              devLoginEnabled={cloudSnap.auth.devLoginEnabled}
              providerName={cloudSnap.auth.providerName}
              section={adminRoute.section}
              onSelectSection={navigateAdmin}
              onExitAdmin={exitAdmin}
              onOpenConnect={openConnection}
              onToggleTheme={toggleDesktopTheme}
              onTemplatesChanged={() => {
                void refreshTemplates();
              }}
            />
          </>
        ) : (
        <>
        {compact && !sidebarCollapsed && !focusMode && (
          <button
            type="button"
            aria-label={zh ? '收起工作台' : 'Collapse sidebar'}
            className="absolute inset-0 z-30 bg-black/25"
            onClick={dismissCompact}
          />
        )}
        <div
          hidden={focusMode}
          className={cn('shrink-0', compact && !sidebarCollapsed && 'absolute inset-y-0 left-0 z-40')}
        >
          <BotRosterSidebar
            onConnect={openConnection}
            onOpenDeliverables={() => { dismissCompact(); setDeliverablesOpen(true); }}
            onOpenRoutines={() => openRoutines()}
            onToggleTheme={toggleDesktopTheme}
            collapsed={sidebarCollapsed}
            onToggleCollapse={toggleSidebar}
            bots={bots}
            activeBot={activeBot}
            pendingItems={pendingItems}
            connectionStatus={cloudSnap.connectionStatus}
            connectedApps={connectedApps}
            authState={cloudSnap.auth}
            lastError={cloudSnap.lastError}
            isBotUnread={isBotUnread}
            onSelectBot={openConversation}
            onOpenBotDetail={(botId) => handleOpenBotDetail(botId, 'settings')}
            onOpenNewBot={() => setCreatorOpen(true)}
            onOpenPendingInbox={() => openInbox()}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            onShowEcosystem={() => { dismissCompact(); setAppsOpen(true); }}
            onOpenPlatformSettings={() => {
              setPlatformSettingsTab('byok');
              setPlatformSettingsOpen(true);
            }}
            onOpenTeam={() => navigateTeam('memory')}
            onOpenUsageSummary={() => {
              setPlatformSettingsTab('usage');
              setPlatformSettingsOpen(true);
            }}
            onOpenDeviceSettings={() => {
              setPlatformSettingsTab('devices');
              setPlatformSettingsOpen(true);
            }}
            onOpenAccountSettings={openAccountSettings}
            onOpenAppearanceSettings={() => {
              setPlatformSettingsTab('appearance');
              setPlatformSettingsOpen(true);
            }}
            onOpenAboutSettings={() => {
              setPlatformSettingsTab('about');
              setPlatformSettingsOpen(true);
            }}
            updateBadge={updateVm.badge}
            isAdmin={isAdmin}
            onOpenAdminPanel={() => navigateAdmin('overview')}
          />
        </div>

        <div
          data-slot="desktop-workspace"
          className="@container/workspace flex min-w-0 flex-1 flex-col"
        >
          <WindowControls />
          <div
            data-slot="desktop-workbench"
            className="relative flex min-h-0 flex-1 overflow-hidden"
          >
            <div
              data-slot="desktop-main"
              className="flex h-full min-w-0 flex-1 flex-col overflow-hidden @max-[760px]/workspace:min-h-[180px]"
            >
              <DesktopChatStage
                controller={controller}
                focusMode={focusMode}
                onToggleFocus={() => {
                  if (!focusMode) closePanels();
                  dismissCompact();
                  setFocusMode(!focusMode);
                }}
                onSelectBot={openConversation}
                onConnect={openConnection}
                onCreateBot={() => setCreatorOpen(true)}
                connected={cloudConnected}
                isBotUnread={isBotUnread}
                period={period}
                jump={jump}
                onJumped={() => setJump(undefined)}
                onOpenBrief={() => setBriefOpen(true)}
                onReview={openInbox}
                onOpenRoutines={openRoutines}
                deliveries={deliveries}
                appsRev={appsRev}
                onOpenWork={() => selectInspectorTab('work')}
                onOpenApps={() => setAppsOpen(true)}
                onExpandSidebar={toggleSidebar}
                activeInspectorTab={inspectorTab}
                onToggleInspectorTab={toggleInspectorTab}
                onOpenCommandPalette={() => setCommandPaletteOpen(true)}
                activeBot={activeBot}
                failedSessionId={failedSessionId}
                bots={bots}
                botDetailOpen={botDetailOpen}
                onToggleBotDetail={() => botDetailOpen ? setBotDetailOpen(false) : handleOpenBotDetail()}
                onOpenVaultIntegrations={() => handleOpenBotDetail(undefined, 'integrations')}
                onOpenTakeover={openTakeover}
                pendingItems={pendingItems}
                onOpenPendingInbox={() => openInbox()}
                onRespondApproval={async (item, decision, options) => {
                  await respondApproval(item, decision, options);
                  if (isOutgoing(item)) {
                    const matchedBot = bots.find((b) => b.session_id === item.session_id) ?? activeBot;
                    deliveries.record({
                      ...item,
                      bot_id: matchedBot?.bot_id ?? '',
                      bot_name: matchedBot?.name ?? '',
                      arguments: options?.modifiedArguments ?? item.arguments,
                    }, decision);
                  }
                }}
                onOnboardingCompleted={() => {
                  bumpAppsRev();
                  void refreshAll(false);
                }}
                onOpenPlatformSettings={() => {
                  setPlatformSettingsTab('byok');
                  setPlatformSettingsOpen(true);
                }}
                llmReady={cloudSnap.llmReady}
                onExportSessionMarkdown={exportSessionMarkdown}
                activityText={activeBot ? cloudSnap.activityBySession[activeBot.session_id] ?? null : null}
                takeovers={activeBot ? cloudSnap.takeoversBySession[activeBot.session_id] : undefined}
                onOpenTakeoverCard={(card) =>
                  setTakeoverState({ open: true, botId: card.botId, targetUrl: card.url, autoAcquire: true })
                }
              />
            </div>

            {paneOpen && (
              <div
                role="separator"
                aria-orientation="vertical"
                tabIndex={0}
                aria-valuenow={inspectorWidth}
                aria-valuemin={320}
                aria-valuemax={Math.max(320, Math.floor(window.innerWidth * 0.6))}
                data-slot="desktop-inspector-resizer"
                className="z-10 w-1 shrink-0 cursor-col-resize bg-transparent transition-colors duration-100 hover:bg-primary focus-visible:bg-primary focus-visible:outline-none active:bg-primary @max-[760px]/workspace:hidden"
                aria-label={
                  zh
                    ? '调整工作面板宽度，左右方向键调整，Home 恢复默认'
                    : 'Resize work pane; arrows adjust, Home resets'
                }
                onMouseDown={handleResizeStart}
                onDoubleClick={() => setInspectorWidth(DEFAULT_INSPECTOR_WIDTH)}
                onKeyDown={(event) => {
                  if (event.key === 'Home') {
                    event.preventDefault();
                    setInspectorWidth(DEFAULT_INSPECTOR_WIDTH);
                    return;
                  }
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                  event.preventDefault();
                  const step = event.key === 'ArrowLeft' ? 32 : -32;
                  setInspectorWidth((width) =>
                    Math.min(
                      Math.max(320, Math.floor(window.innerWidth * 0.6)),
                      Math.max(320, width + step),
                    ),
                  );
                }}
              />
            )}

            {paneOpen && (
              <button type="button" aria-label={zh ? '收起工作面板' : 'Close work pane'}
                onClick={closePanels}
                className="absolute inset-0 z-30 hidden bg-black/25 @max-[760px]/workspace:block" />
            )}
            <div
              data-slot="desktop-inspector-shell"
              data-open={paneOpen ? 'true' : 'false'}
              hidden={!paneOpen}
              className={cn(
                'flex h-full max-w-[min(60vw,calc(100%-360px))] min-w-80 shrink-0 flex-col overflow-hidden @max-[760px]/workspace:absolute @max-[760px]/workspace:inset-y-0 @max-[760px]/workspace:right-0 @max-[760px]/workspace:z-40 @max-[760px]/workspace:w-[min(25rem,100%)]! @max-[760px]/workspace:max-w-full @max-[760px]/workspace:min-w-0 @max-[760px]/workspace:shadow-xl',
                !paneOpen && 'hidden',
              )}
              style={{ width: `${inspectorWidth}px` }}
            >
              <DesktopInspector
                key={'work:' + activeBot?.bot_id}
                botId={activeBot?.bot_id}
                runnerId={activeBot?.runner_id}
                work={activeBot ? {
                  controller,
                  sessionId: activeBot.session_id,
                  connected: cloudConnected,
                  onOpenTakeover: openTakeover,
                  onOpenDeliverables: () => handleOpenBotDetail(undefined, 'deliverables'),
                  onOpenIntegrations: () => handleOpenBotDetail(undefined, 'integrations'),
                  side: cloudSnap.sessionDataBySession[activeBot.session_id],
                } : undefined}
                activeTab={inspectorTab}
                onSelectTab={selectInspectorTab}
                onClose={() => setInspectorTab(null)}
              />
              <BotDetailDrawer
                key={activeBot?.bot_id}
                onTabChange={setBotDetailTab}
                open={botDetailOpen}
                bot={activeBot}
                initialTab={botDetailTab}
                controller={controller}
                machineInfo={machineInfo}
                onOpenTakeover={openTakeover}
                onOpenFiles={(path) => {
                  if (path) setViewer({ mode: 'file', path });
                  selectInspectorTab('files');
                }}
                onWakeMachine={wakeMachine}
                appsRev={appsRev}
                onGrantsChanged={bumpAppsRev}
                onOpenRoutines={openRoutines}
                onOpenApps={() => setAppsOpen(true)}
                onOpenTeam={navigateTeam}
                canDelete={bots.length > 1}
                onClose={() => setBotDetailOpen(false)}
                onUpdateBot={updateBot}
                onDeleteBot={deleteBot}
              />
            </div>
          </div>

        </div>

        <WorkBrief
          open={briefOpen} onClose={() => setBriefOpen(false)}
          bots={bots} pendingItems={pendingItems} period={period} controller={controller}
          onOpenAction={openInbox} onOpenBot={openConversation} onOpenFile={openFile}
          isBotUnread={isBotUnread}
        />
        {routines && <RoutinesModal
          open onClose={() => setRoutines(null)}
          controller={controller} bots={bots} initial={routines.seed}
          onJumpToBot={openConversation}
        />}
        {preview && <DeliverableFile
          autoOpen id={preview.deliverable_id} controller={controller} name={preview.name || preview.target_ref}
          onClose={() => setPreview(null)}
        />}

        <DeliverablesModal
          open={deliverablesOpen}
          onOpenChange={setDeliverablesOpen}
          bots={bots}
          controller={controller}
          connected={cloudConnected}
          onOpenFile={openFile}
        />

        <PendingInboxModal
          bots={bots}
          key={'inbox:' + scope}
          open={!!inbox}
          controller={controller}
          focusActionId={inbox?.focus}
          onRefresh={() => { void refreshAll(false); }}
          items={pendingItems}
          onClose={() => setInbox(null)}
          onJumpToBot={(botId, sessionId) => {
            setInbox(null);
            const id = botId || bots.find((b) => b.session_id === sessionId)?.bot_id;
            if (id) {
              openConversation(id);
            } else if (sessionId) {
              void controller.openSession(sessionId);
            }
          }}
          onOpenTakeover={(botId, targetUrl) => {
            openConversation(botId);
            setTakeoverState({ open: true, botId, targetUrl, autoAcquire: true });
          }}
          onRespondApproval={async (item, decision, options) => {
            await respondApproval(item, decision, options);
            if (isOutgoing(item)) {
              deliveries.record({ ...item, arguments: options?.modifiedArguments ?? item.arguments }, decision);
            }
            // Return directly to the conversation after a single-item focused review; batch inbox stays open.
            setInbox(current => current?.focus === item.action_id ? null : current);
          }}
        />

        <DesktopTakeoverModal
          open={takeoverState.open}
          bot={bots.find((b) => b.bot_id === takeoverState.botId) ?? activeBot}
          initialTargetUrl={takeoverState.targetUrl}
          autoAcquire={takeoverState.autoAcquire}
          controller={controller}
          onClose={() => setTakeoverState({ open: false })}
          onReleased={() => {
            void refreshAll(false);
          }}
        />

        <BotCreatorModal
          bots={bots}
          open={creatorOpen}
          templates={templates}
          controller={controller}
          onClose={() => setCreatorOpen(false)}
          onRefreshTemplates={refreshTemplates}
          onCreate={createBot}
          onImportSpec={importBotSpec}
          onImportShareCode={importShareCode}
          onImportGrokLink={importGrokLink}
          onOpenCursorConnect={() => {
            setCreatorOpen(false);
            setPlatformSettingsTab('account');
            setPlatformSettingsOpen(true);
          }}
          onOpenApps={() => setAppsOpen(true)}
        />

        <TeamModal
          open={teamTab !== null}
          tab={teamTab ?? 'memory'}
          onSelectTab={setTeamTab}
          onClose={() => setTeamTab(null)}
          controller={controller}
          bots={bots}
          connected={cloudConnected}
          onOpenApps={() => setAppsOpen(true)}
          appsRev={appsRev}
        />

        <AppsModal
          open={appsOpen}
          controller={controller}
          key={'apps:' + scope}
          bots={bots}
          onClose={() => setAppsOpen(false)}
          onChanged={bumpAppsRev}
        />

        <PlatformSettingsModal
          open={platformSettingsOpen}
          initialTab={platformSettingsTab}
          controller={controller}
          bots={bots}
          update={desktopUpdate}
          onClose={() => setPlatformSettingsOpen(false)}
          onTemplatesChanged={() => {
            void refreshTemplates();
          }}
        />

        {desktopUpdate.state && (
          <DesktopUpdateDialog
            state={desktopUpdate.state}
            vm={updateVm}
            incompatible={incompatibleContract}
            error={desktopUpdate.error}
            onInstall={(v) => void desktopUpdate.install(v)}
            onPostpone={(v) => void desktopUpdate.dismiss(v)}
          />
        )}

        <ReleaseNotesDialog release={desktopUpdate.releaseNotes} onClose={desktopUpdate.closeReleaseNotes} />

        <DesktopCommandPalette
          controller={controller}
          onOpenFile={openFile}
          onOpenMessage={(botId, messageId) => {
            openConversation(botId);
            setJump({ botId, messageId });
          }}
          bots={cloudConnected ? bots : []}
          hasActiveBot={!!activeBot && cloudConnected}
          onSelectBot={openConversation}
          open={commandPaletteOpen}
          onClose={() => setCommandPaletteOpen(false)}
          onExecuteAction={executeDesktopAction}
        />
        </>
        )}
      </div>
    </UIHostProvider>
  );
}

export default App;
