import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Eye, LoaderCircle } from 'lucide-react';
import type { Attachment } from '@vbot/shared';
import { ExtFileIcon } from '@vbot/ui/components/icons';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@vbot/ui/components/dialog';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge';
import { localFile, previewLocalFile, previewWorkspaceFile, type FilePreview } from '../chat/attachments.ts';
import { DeliverableFile, formatFileSize, saveFile } from './DeliverableFile';
import { readCloudFile, visibleWorkspacePath } from '../transport/cloudFiles.ts';

interface Props {
  item: Attachment;
  botId: string;
  runnerId: string;
  controller: CloudBotBridgeController;
}

/** Locally composed files stay in the bubble in memory. Replayed files use
 * the employee’s cloud runner. */
export function ChatAttachment({ item, botId, runnerId, controller }: Props) {
  const zh = useI18n().language.startsWith('zh');
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = item.name || item.path?.split('/').pop() || (zh ? '附件' : 'Attachment');
  const local = typeof item.content === 'string';
  // 本地发送的图片在内存里就有内容，直接出缩略图；历史图片按需向云电脑取一次。
  const localImage = useMemo(() => {
    if (!local) return null;
    try {
      const file = previewLocalFile(item);
      return file.kind === 'image' ? file.src : null;
    } catch {
      return null;
    }
  }, [item, local]);
  const remoteImage = !local && !item.deliverableId && (item.type === 'image' || item.mimeType?.startsWith('image/'))
    && Boolean(item.path && visibleWorkspacePath(item.path, botId));
  const thumb = localImage ?? (preview?.kind === 'image' ? preview.src : null);
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const meta = [
    ext.toUpperCase(),
    item.sizeBytes !== undefined ? formatFileSize(item.sizeBytes) : '',
  ].filter(Boolean).join(' · ');
  const fileLabel = (
    <>
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted">
        {busy ? <LoaderCircle size={18} className="motion-safe:animate-spin" /> : <ExtFileIcon ext={ext || undefined} size={20} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-5 font-medium">{name}</span>
        {meta && <span className="mt-0.5 block truncate text-xs leading-4 text-muted-foreground">{meta}</span>}
      </span>
    </>
  );
  const fileCard = 'mt-1.5 flex w-[19rem] max-w-full items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

  const loadPreview = useCallback(async (): Promise<FilePreview> => {
    if (!local && (!item.path || !visibleWorkspacePath(item.path, botId))) {
      throw new Error(zh ? '附件不在这位同事的工作区内。' : 'This file is outside your teammate’s workspace.');
    }
    return local ? previewLocalFile(item) : previewWorkspaceFile(
      item, runnerId, ({ runner_id, path }) => readCloudFile(controller, runner_id, path),
    );
  }, [botId, controller, item, local, runnerId, zh]);

  useEffect(() => {
    if (!remoteImage) return;
    let alive = true;
    void loadPreview()
      .then((file) => { if (alive && file.kind === 'image') setPreview(file); })
      .catch(() => { /* 取不到预览就保留文件卡片，点击时再报错。 */ });
    return () => { alive = false; };
  }, [loadPreview, remoteImage]);

  if (item.deliverableId) {
    return (
      <div className={`${fileCard} relative`}>
        <DeliverableFile controller={controller} id={item.deliverableId} name={name} downloadOnly={/\.pdf$/i.test(name)}>
          <span className="flex min-w-0 items-center gap-2.5 pr-9">{fileLabel}</span>
        </DeliverableFile>
      </div>
    );
  }

  async function openPreview() {
    setOpen(true);
    if (preview || busy) return;
    if (localImage) { setPreview({ kind: 'image', src: localImage }); return; }
    setBusy(true);
    setError('');
    try {
      setPreview(await loadPreview());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {thumb ? (
        <button type="button" data-slot="chat-image" title={zh ? `查看图片 ${name}` : `View image ${name}`}
          className="mt-1.5 block w-fit max-w-full cursor-zoom-in overflow-hidden rounded-xl border border-border bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          onClick={() => void openPreview()}>
          <img src={thumb} alt={name} loading="lazy" decoding="async"
            className="block max-h-[220px] w-auto max-w-[min(100%,320px)] object-contain" />
        </button>
      ) : (
        <button type="button" data-slot="chat-file" disabled={busy} className={fileCard}
          title={zh ? `查看附件 ${name}` : `View attachment ${name}`} onClick={() => void openPreview()}>
          {fileLabel}
          <Eye size={15} strokeWidth={1.6} aria-hidden className="shrink-0 text-muted-foreground" />
        </button>
      )}
      {open && (
        <Dialog open onOpenChange={(value) => { if (!value) { setOpen(false); setError(''); } }}>
          <DialogContent className="flex max-h-[82vh] flex-col gap-3 rounded-xl p-4 shadow-pop sm:max-w-2xl">
            <DialogTitle className="shrink-0 truncate pr-10">{name}</DialogTitle>
            <DialogDescription className="flex shrink-0 items-center gap-2 text-xs">
              <span className="min-w-0 truncate">{local ? (zh ? '本次发送的附件' : 'Local attachment') : item.path}</span>
              {local && preview && (
                <button type="button" className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-1 text-link hover:bg-muted"
                  onClick={() => saveFile({ name, content_base64: localFile(item).content })}>
                  <Download size={14} />{zh ? '下载' : 'Download'}
                </button>
              )}
            </DialogDescription>
            {error && <p role="alert" className="wrap-anywhere text-sm text-destructive">{error}</p>}
            {busy && !preview && (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle size={16} className="motion-safe:animate-spin" />{zh ? '正在读取…' : 'Loading…'}
              </p>
            )}
            {preview?.kind === 'image' && <img className="min-h-0 object-contain" alt={name} src={preview.src} />}
            {preview?.kind === 'text' && (preview.text
              ? <pre className="m-0 overflow-auto rounded-md bg-background p-3 font-mono text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{preview.text}</pre>
              : <p className="text-sm text-muted-foreground">{zh ? '文件为空' : 'Empty file'}</p>)}
            {preview?.kind === 'binary' && <p className="text-sm text-muted-foreground">
              {local
                ? (zh ? '此格式暂不支持预览，请下载查看。' : 'Download this file to view it.')
                : (zh ? '历史附件暂不支持预览此格式。请让同事将文件作为交付物发送，以便查看或下载。'
                  : 'This format has no history preview. Ask your teammate to send the file as a deliverable for preview or download.')}
            </p>}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
