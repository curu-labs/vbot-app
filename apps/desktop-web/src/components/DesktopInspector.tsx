import { Folder, ListChecks, X } from 'lucide-react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@vbot/ui/components/tabs';
import { DesktopFilesPane } from './inspector/DesktopFilesPane';
import { DesktopWorkPane, type WorkPaneProps } from './inspector/DesktopWorkPane';
import type { InspectorTab } from './inspector/inspectorUtils';

export type { InspectorTab } from './inspector/inspectorUtils';

export interface DesktopInspectorProps {
  work?: WorkPaneProps;
  botId?: string;
  runnerId?: string;
  activeTab: InspectorTab | null;
  onSelectTab: (tab: InspectorTab) => void;
  onClose: () => void;
}

export function DesktopInspector({
  work,
  botId,
  runnerId,
  activeTab,
  onSelectTab,
  onClose,
}: DesktopInspectorProps) {
  const { language, t } = useI18n();
  if (!activeTab) return null;
  const zh = language.startsWith('zh');
  const title = zh ? '工作空间' : 'Workspace';
  const running = work?.side?.tasks.filter((task) => task.status === 'running').length ?? 0;
  return (
    <aside
      data-slot="desktop-inspector"
      data-tab={activeTab}
      aria-label={title}
      className="flex h-full min-w-0 flex-col overflow-hidden border-l border-border bg-background text-foreground"
    >
      <Tabs
        value={activeTab}
        onValueChange={(value) => onSelectTab(value as InspectorTab)}
        className="min-h-0 flex-1 gap-0"
      >
        <div data-slot="inspector-header" className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3">
          <TabsList variant="line" aria-label={title} className="group-data-horizontal/tabs:h-full">
            <TabsTrigger value="work" data-slot="inspector-tab" data-tab="work" className="text-base after:bg-primary">
              <ListChecks className="size-3.5" />
              {zh ? '工作记录' : 'Activity'}
              {running > 0 && <span className="text-[length:calc(11px*var(--vc-font-scale,1))] tabular-nums">{running}</span>}
            </TabsTrigger>
            <TabsTrigger value="files" data-slot="inspector-tab" data-tab="files" className="text-base after:bg-primary">
              <Folder className="size-3.5" />
              {zh ? '云端文件' : 'Cloud files'}
            </TabsTrigger>
          </TabsList>
          <button
            type="button"
            data-slot="inspector-close"
            className="ml-auto flex size-[30px] shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={onClose}
            title={`${t('Common.Close')} (Shift+Esc)`}
            aria-label={t('Common.Close')}
          >
            <X size={15} />
          </button>
        </div>
        <TabsContent key={activeTab} value={activeTab} className="flex min-h-0 flex-col overflow-hidden">
          {!work ? (
            <p className="p-4 text-xs text-muted-foreground">{zh ? '请选择同事' : 'Select a colleague'}</p>
          ) : activeTab === 'work' ? (
            <DesktopWorkPane key={work.sessionId} {...work} />
          ) : (
            <DesktopFilesPane
              key={work.sessionId}
              controller={work.controller}
              connected={work.connected}
              botId={botId}
              runnerId={runnerId}
            />
          )}
        </TabsContent>
      </Tabs>
    </aside>
  );
}
