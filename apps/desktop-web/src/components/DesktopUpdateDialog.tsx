import { Dialog, DialogContent, DialogTitle } from '@vbot/ui/components/dialog';
import { Button } from '@vbot/ui/components/button';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { MarkdownContent } from '@vbot/ui/components/MarkdownContent';
import { openReleases, pickReleaseNotes, RELEASES_URL, updateErrorText, type DesktopUpdateState, type UpdateViewModel } from '../desktopUpdateModel.ts';

interface Props {
  state: DesktopUpdateState;
  vm: UpdateViewModel;
  incompatible: boolean;
  error: string | null;
  onInstall: (version: string) => void;
  onPostpone: (version: string) => void;
}

export function DesktopUpdateDialog({ state, vm, incompatible, error, onInstall, onPostpone }: Props) {
  const zh = useI18n().language.startsWith('zh');
  const version = state.newVersion ?? '';
  const downloading = state.status === 'downloading';
  const pct = state.progress.total ? Math.min(100, Math.round((state.progress.downloaded / state.progress.total) * 100)) : null;
  const installing = state.status === 'installing';
  const message = error ?? updateErrorText(state, zh);
  return (
    <Dialog open={vm.showDialog} onOpenChange={(open) => { if (!open && vm.canPostpone) onPostpone(version); }}>
      <DialogContent className="gap-3 p-5 sm:max-w-[min(440px,92vw)]" showCloseButton={vm.canPostpone}>
        <DialogTitle className="text-sm font-semibold">
          {zh ? `发现新版本 ${version}` : `Version ${version} is available`}
        </DialogTitle>
        <div className="space-y-2 text-xs text-muted-foreground">
          {incompatible && (
            <p>{zh ? '当前版本与服务不兼容，需要更新后才能继续使用。' : 'This version is incompatible with the service. Update to continue.'}</p>
          )}
          {downloading && <p>{zh ? `正在下载…${pct === null ? '' : ` ${pct}%`}` : `Downloading…${pct === null ? '' : ` ${pct}%`}`}</p>}
          {vm.canInstall && (
            <p>{zh ? '更新已下载完成，重启后生效。' : 'The update is ready and applies after restart.'}</p>
          )}
          {vm.canInstall && vm.interruptCount > 0 && (
            <p className="text-destructive">
              {zh ? `重启会中断 ${vm.interruptCount} 个正在运行的终端/任务。` : `Restarting will interrupt ${vm.interruptCount} running terminal(s)/task(s).`}
            </p>
          )}
          {message && <p role="alert" className="text-destructive">{message}</p>}
          {state.notes && (
            <div className="max-h-[40vh] overflow-y-auto text-foreground">
              <MarkdownContent content={pickReleaseNotes(state.notes, zh)} />
            </div>
          )}
          <a href={RELEASES_URL} onClick={openReleases} className="underline">
            {vm.showManualDownload ? (zh ? '下载失败？手动下载安装包' : 'Download failed? Get the installer manually') : (zh ? '查看更新内容' : 'View release notes')}
          </a>
        </div>
        <div className="flex justify-end gap-2">
          {vm.canPostpone && (
            <Button variant="outline" size="sm" onClick={() => onPostpone(version)}>{zh ? '以后再说' : 'Later'}</Button>
          )}
          <Button size="sm" disabled={!vm.canInstall || installing} onClick={() => onInstall(version)}>
            {installing ? (zh ? '更新中…' : 'Updating…') : (zh ? '现在重启更新' : 'Restart & update')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
