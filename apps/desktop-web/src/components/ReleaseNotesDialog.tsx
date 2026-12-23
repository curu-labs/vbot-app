import { Dialog, DialogContent, DialogTitle } from '@vbot/ui/components/dialog';
import { Button } from '@vbot/ui/components/button';
import { MarkdownContent } from '@vbot/ui/components/MarkdownContent';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { openReleases, pickReleaseNotes, RELEASES_URL, type ReleaseNotes } from '../desktopUpdateModel.ts';

interface Props {
  release: ReleaseNotes | null;
  onClose: () => void;
}

/** 更新完成并重启后的首次启动：展示本次更新内容，关闭即结束（Rust 侧已在读取时清除）。 */
export function ReleaseNotesDialog({ release, onClose }: Props) {
  const zh = useI18n().language.startsWith('zh');
  return (
    <Dialog open={release !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="gap-3 p-5 sm:max-w-[min(520px,92vw)]">
        <DialogTitle className="text-sm font-semibold">
          {zh ? `已更新到 ${release?.version ?? ''}` : `Updated to ${release?.version ?? ''}`}
        </DialogTitle>
        <div className="max-h-[50vh] overflow-y-auto text-sm">
          <MarkdownContent content={release ? pickReleaseNotes(release.notes, zh) : ''} />
        </div>
        <a href={RELEASES_URL} onClick={openReleases} className="text-xs text-muted-foreground underline">
          {zh ? '查看完整更新日志' : 'View full changelog'}
        </a>
        <div className="flex justify-end">
          <Button size="sm" onClick={onClose}>{zh ? '知道了' : 'Got it'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
