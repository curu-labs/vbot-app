import { useState } from 'react';
import { Download, FileImage, FileText, LoaderCircle } from 'lucide-react';
import type { Attachment } from '@vbot/shared';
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = item.name || item.path?.split('/').pop() || (zh ? '附件' : 'Attachment');
  const local = typeof item.content === 'string';
  const Icon = item.type === 'image' ? FileImage : FileText;
  const label = (
    <span className="flex min-w-0 items-center gap-2 px-2.5 py-2 text-sm">
      {busy ? <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" /> : <Icon className="size-4 shrink-0 text-link" />}
      <span className="min-w-0 truncate">{name}</span>
      {item.sizeBytes !== undefined && (
        <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(item.sizeBytes)}</span>
      )}
    </span>
  );
  const card = 'relative mt-1.5 block w-fit max-w-full rounded-lg border border-border bg-muted/30 hover:bg-muted';
  if (item.deliverableId) {
    return (
      <div className={`${card} [&>button:first-child>span]:min-h-14 [&>button:first-child>span]:pr-14`}>
        <DeliverableFile controller={controller} id={item.deliverableId} name={name} downloadOnly={/\.pdf$/i.test(name)}>
          {label}
        </DeliverableFile>
      </div>
    );
  }

  async function openPreview() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!local && (!item.path || !visibleWorkspacePath(item.path, botId))) {
        throw new Error(zh ? '附件不在这位同事的工作区内。' : 'This file is outside your teammate’s workspace.');
      }
      const file = local ? previewLocalFile(item) : await previewWorkspaceFile(
        item, runnerId, ({ runner_id, path }) => readCloudFile(controller, runner_id, path),
      );
      setPreview(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" data-slot="chat-file" disabled={busy} className={card}
        title={zh ? `查看附件 ${name}` : `View attachment ${name}`} onClick={() => void openPreview()}>
        {label}
      </button>
      {(preview || error) && (
        <Dialog open onOpenChange={(open) => { if (!open) { setPreview(null); setError(''); } }}>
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
