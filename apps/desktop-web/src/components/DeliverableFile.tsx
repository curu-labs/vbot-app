import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, ExternalLink, Eye, FileSpreadsheet, FileText, GitPullRequest, Link2, LoaderCircle } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { DeliverableMarkdown } from '@vbot/ui/components/DeliverableMarkdown';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@vbot/ui/components/dialog';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import cover from '../assets/report-cover.png';
import { canDownload, previewDeliverable, type SheetPreview } from './deliverablePreview';
import type { BotDeliverable } from '../botClient';
import type { CloudBotBridgeController } from '../cloudBotBridge';
import { botsApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';

type DeliverableContentInfo = components['schemas']['DeliverableContentJSON'];

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function saveFile(content: Pick<DeliverableContentInfo, 'name' | 'content_base64'>) {
  const raw = window.atob(content.content_base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const blob = new Blob([bytes], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = content.name || 'deliverable';
    anchor.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

const action = 'inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-1 focus-visible:outline-ring disabled:opacity-60';
/** 列表行里其他图标按钮（如“在文件夹中显示”）沿用同一外观。 */
export const deliverableAction = action;

interface FileProps {
  controller: CloudBotBridgeController;
  id: string;
  name: string;
  downloadOnly?: boolean;
  /** 从命令面板一次性打开文件，始终由用户手动触发下载。 */
  autoOpen?: boolean;
  onClose?: () => void;
  /** 对话中整张交付物卡片作为主操作，列表中使用图标。 */
  children?: ReactNode;
}

function Sheet({ sheet: { rows, truncated }, name, zh }: { sheet: SheetPreview; name: string; zh: boolean }) {
  const [headers, ...records] = rows;
  const cellClass = 'min-w-24 max-w-[22rem] border-b border-border px-2.5 py-2 whitespace-pre-wrap wrap-anywhere';
  return (
    <div className="px-5 pb-5">
      {truncated && (
        <p className="pt-3 text-muted-foreground">
          {zh ? '仅预览前 200 行数据、40 列。切换到原文可查看全部内容。'
            : 'Showing up to 200 records and 40 columns. View source for the full file.'}
        </p>
      )}
      <table aria-label={name} className="mt-5 w-full border-separate border-spacing-0 text-left text-base leading-relaxed tabular-nums">
        <thead>
          <tr>{headers.map((cell, i) => (
            <th key={i} scope="col" className={cn(cellClass, 'sticky top-0 bg-muted text-sm font-medium text-muted-foreground')}>{cell}</th>
          ))}</tr>
        </thead>
        <tbody>
          {records.map((record, i) => (
            <tr key={i} className="hover:bg-muted/40">
              {record.map((cell, j) => <td key={j} className={cellClass}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PreviewBody({ preview, title, source, zh }: {
  preview: ReturnType<typeof previewDeliverable>;
  title: string;
  source: boolean;
  zh: boolean;
}) {
  const [imageError, setImageError] = useState(false);
  if (preview.kind === 'download' || imageError) {
    return (
      <p className="px-5 py-9 text-center text-base leading-relaxed text-muted-foreground">
        {zh ? '此文件暂不支持在线预览，可下载后查看。' : 'Preview unavailable. Download the file to view it.'}
      </p>
    );
  }
  if (preview.kind === 'image') {
    return <img className="mx-auto max-h-[66dvh] max-w-full object-contain" alt={title} src={preview.src} onError={() => setImageError(true)} />;
  }
  if (preview.text === '') {
    return <p className="p-8 text-center text-base text-muted-foreground">{zh ? '文件内容为空。' : 'This file is empty.'}</p>;
  }
  if (source || preview.kind === 'text') {
    return <pre className="m-0 p-5 font-mono text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{preview.text}</pre>;
  }
  if (preview.kind === 'sheet') return <Sheet sheet={preview.sheet} name={title} zh={zh} />;
  return (
    <article>
      {/报告|周报|月报|日报|年报|report/i.test(title) &&
        <img className="block h-[115px] w-full object-cover object-right brightness-90 saturate-75" src={cover} alt="" />}
      <div className="p-5 sm:px-8 sm:py-6"><DeliverableMarkdown text={preview.text} /></div>
    </article>
  );
}

export function DeliverableFile(props: FileProps) {
  return <DeliverableFileInner key={props.id} {...props} />;
}

function DeliverableFileInner({ controller, id, name, children, downloadOnly = false, autoOpen = false, onClose }: FileProps) {
  const zh = useI18n().language.startsWith('zh');
  const [open, setOpen] = useState(autoOpen);
  const [busy, setBusy] = useState<'preview' | 'download' | null>(null);
  const [content, setContent] = useState<DeliverableContentInfo | null>(null);
  const [source, setSource] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<symbol | null>(null);
  const autoOpened = useRef(false);
  const title = content?.name || name;
  const download = zh ? `下载 ${name}` : `Download ${name}`;
  const view = zh ? `预览 ${name}` : `Preview ${name}`;
  const fileInfo = zh ? `文件详情 ${name}` : `File details for ${name}`;
  const skipPreview = downloadOnly || /\.pdf$/i.test(name);
  const preview = useMemo(() => skipPreview
    ? { kind: 'download' } as const
    : content && previewDeliverable(content, title), [content, title, skipPreview]);
  const Icon = preview?.kind === 'sheet' || /\.(csv|tsv)$/i.test(title) ? FileSpreadsheet : FileText;

  const load = useCallback(async (asDownload: boolean) => {
    if (request.current) return;
    const ticket = Symbol();
    request.current = ticket;
    setBusy(asDownload ? 'download' : 'preview');
    setError('');
    try {
      const result = asDownload && content ? content : await botsApi.getDeliverableContent(
        // 显式 format=json：同一路由也能返回原始字节流，这里需要带 base64 的 JSON 包装。
        controller.api, id, { format: 'json', download: asDownload },
      );
      // 契约同时声明了字节流响应；带 format=json 时只应拿到 JSON 包装，否则视为异常
      if (typeof result === 'string') throw new Error(zh ? '文件内容格式异常。' : 'Unexpected file content format.');
      if (request.current !== ticket) return;
      if (asDownload) {
        if (!canDownload(result)) throw new Error(zh ? '无法下载此文件，下载上限为 10 MB。' : 'Cannot download this file. The limit is 10 MB.');
        saveFile(result);
      } else {
        setContent(result);
      }
    } catch (err) {
      if (request.current !== ticket) return;
      setOpen(true);
      const label = asDownload
        ? (zh ? '下载失败' : 'Download failed')
        : (zh ? '无法预览文件' : 'Preview failed');
      setError(`${label} · ${errorMessageForUi(err)}`);
    } finally {
      if (request.current === ticket) {
        request.current = null;
        setBusy(null);
      }
    }
  }, [controller, id, zh, content]);

  useEffect(() => {
    if (!autoOpen || autoOpened.current) return;
    autoOpened.current = true;
    setOpen(true);
    if (!skipPreview) void load(false);
  }, [autoOpen, load, skipPreview]);

  function close() {
    request.current = null;
    setOpen(false);
    setBusy(null);
    setContent(null);
    setSource(false);
    setError('');
    onClose?.();
  }

  return (
    <>
      {!autoOpen && (
        <>
          {(children || !skipPreview) && (
            <button type="button" title={skipPreview ? fileInfo : view} aria-label={children ? undefined : view} disabled={!!busy}
              className={children ? 'group block w-full text-left focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-ring' : action}
              onClick={() => {
                setOpen(true);
                if (!skipPreview) void load(false);
              }}>
              {children ?? <Eye size={15} />}
            </button>
          )}
          <button type="button" title={download} aria-label={download} disabled={!!busy}
            className={cn(action, children && 'absolute right-3 bottom-3 size-8')}
            onClick={() => void load(true)}>
            {busy && !open ? <LoaderCircle size={16} className="motion-safe:animate-spin" /> : <Download size={children ? 17 : 15} strokeWidth={1.6} />}
          </button>
        </>
      )}
      {open && (
        <Dialog open disablePointerDismissal={false} onOpenChange={(value) => { if (!value) close(); }}>
          <DialogContent className="flex max-h-[min(90dvh,820px)] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop sm:max-w-[684px] [&_[data-slot=dialog-close]]:top-[18px] [&_[data-slot=dialog-close]]:right-3">
            {/* 标题栏：类型图标 + 文件名，下面一行写大小；大小不再挤在底栏里 */}
            <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border pr-12 pl-5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-link"><Icon size={18} strokeWidth={1.6} /></span>
              <div className="min-w-0">
                <DialogTitle title={title} className="m-0 truncate text-lg leading-5 font-semibold">{title}</DialogTitle>
                <DialogDescription className="m-0 text-sm text-muted-foreground tabular-nums">
                  {content ? formatFileSize(content.size) : zh ? '下载上限 10 MB' : '10 MB download limit'}
                </DialogDescription>
              </div>
            </header>
            <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
              {busy === 'preview' && (
                <p role="status" className="flex items-center justify-center gap-2 p-12 text-base text-muted-foreground">
                  <LoaderCircle size={16} className="motion-safe:animate-spin" />
                  {zh ? '正在读取文件…' : 'Loading file…'}
                </p>
              )}
              {preview && <PreviewBody preview={preview} title={title} source={source} zh={zh} />}
            </div>
            {error && (
              <div role="alert" className="flex shrink-0 items-start gap-3 border-t border-destructive/20 bg-destructive/5 px-5 py-3">
                <p className="m-0 max-h-24 min-w-0 flex-1 overflow-auto text-base wrap-anywhere text-destructive">{error}</p>
                {!preview && (
                  <Button type="button" size="sm" variant="outline" className="shrink-0" disabled={!!busy} onClick={() => void load(false)}>
                    {zh ? '重试预览' : 'Retry preview'}
                  </Button>
                )}
              </div>
            )}
            <footer className="flex shrink-0 items-center gap-2 border-t border-border px-5 py-3">
              {(preview?.kind === 'markdown' || preview?.kind === 'sheet') && preview.text && (
                <div role="group" aria-label={zh ? '查看方式' : 'View as'} className="inline-flex rounded-lg bg-muted p-0.5">
                  {([false, true] as const).map((asSource) => (
                    <button key={String(asSource)} type="button" aria-pressed={source === asSource} onClick={() => setSource(asSource)}
                      className={cn(
                        'cursor-pointer rounded-md border-0 px-3 py-1 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        source === asSource ? 'bg-background text-foreground shadow-2xs' : 'bg-transparent text-muted-foreground hover:text-foreground',
                      )}>
                      {asSource ? (zh ? '原文' : 'Source') : (zh ? '预览' : 'Preview')}
                    </button>
                  ))}
                </div>
              )}
              <Button type="button" className="ml-auto" disabled={!!busy} onClick={() => void load(true)}>
                {busy === 'download' ? <LoaderCircle className="motion-safe:animate-spin" /> : <Download />}
                {zh ? '下载' : 'Download'}
              </Button>
            </footer>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export function DeliverableIcon({ item, size }: { item: BotDeliverable; size: number }) {
  const Icon = item.kind === 'pr' ? GitPullRequest : item.kind === 'link' ? Link2
    : /\.(csv|tsv)$/i.test(item.name || item.target_ref) ? FileSpreadsheet : FileText;
  return <Icon size={size} strokeWidth={1.5} className="shrink-0 text-link" />;
}

export function DeliverableActions({ item, controller }: { item: BotDeliverable; controller: CloudBotBridgeController }) {
  const zh = useI18n().language.startsWith('zh');
  const name = item.name || item.target_ref;
  if (/^https?:\/\//i.test(item.target_ref)) {
    const title = zh ? `打开 ${name} 的外部链接` : `Open link for ${name}`;
    return (
      <a className={action} aria-label={title} title={title} href={item.target_ref} target="_blank" rel="noreferrer">
        <ExternalLink size={15} />
      </a>
    );
  }
  if (item.kind !== 'file' || !item.deliverable_id) return null;
  return <DeliverableFile controller={controller} id={item.deliverable_id} name={name} downloadOnly={/\.pdf$/i.test(name)} />;
}
