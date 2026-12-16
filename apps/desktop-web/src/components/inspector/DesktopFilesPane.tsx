import { ChevronDown, ChevronRight, ChevronUp, File, Folder, RefreshCw, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '@vbot/ui/store/useStore';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../../cloudBotBridge.ts';
import { parseWorkspacePreview } from '../../chat/attachments.ts';
import { listCloudFiles, readCloudFile, visibleWorkspacePath } from '../../transport/cloudFiles.ts';
import { buildFileTree, flattenFileTree } from './inspectorUtils';

interface DesktopFilesPaneProps {
  controller: CloudBotBridgeController;
  connected: boolean;
  botId?: string;
  runnerId?: string;
}

const iconButton = 'inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50';

export function DesktopFilesPane({ controller, connected, botId, runnerId }: DesktopFilesPaneProps) {
  const { t, language } = useI18n();
  const zh = language.startsWith('zh');
  const viewer = useStore((s) => s.viewer);
  const setViewer = useStore((s) => s.setViewer);
  const current = viewer?.mode === 'file' && visibleWorkspacePath(viewer.path, botId) ? viewer : null;
  const preview = useMemo(() => {
    if (current?.content === undefined) return null;
    try {
      return parseWorkspacePreview(current.content);
    } catch (err) {
      return { kind: 'error', detail: String(err) } as const;
    }
  }, [current?.content]);
  const [files, setFiles] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState('');
  const [showTree, setShowTree] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!connected || !runnerId) return;
    let active = true;
    setLoading(true);
    setError('');
    listCloudFiles(controller, runnerId, botId)
      .then((items) => { if (active) setFiles(items); })
      .catch((err) => { if (active) setError(String(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [controller, connected, runnerId, botId, refresh]);

  // 对话里的文件链接已经带有正文。只读取用户从目录选中、尚未加载的文件。
  useEffect(() => {
    if (!connected || !runnerId || !current || current.content !== undefined || current.error) return;
    let active = true;
    readCloudFile(controller, runnerId, current.path)
      .then(({ content }) => {
        if (active && useStore.getState().viewer === current) setViewer({ ...current, content });
      })
      .catch((err) => {
        if (active && useStore.getState().viewer === current) {
          setViewer({ ...current, error: 'readFailed', errorDetail: String(err) });
        }
      });
    return () => { active = false; };
  }, [controller, connected, runnerId, current, setViewer]);

  const nodes = useMemo(() => flattenFileTree(
    buildFileTree(files, filter), collapsed, Boolean(filter.trim()),
  ), [files, filter, collapsed]);

  const unavailable = !connected ? (zh ? '已离线，重新连接后可查看云端文件。' : 'Reconnect to browse cloud files.')
    : !runnerId ? (zh ? '云电脑尚未就绪。' : 'The cloud computer is not ready yet.') : '';
  const loadingText = zh ? '正在加载…' : 'Loading…';
  const empty = !files.length ? (zh ? '云端目录快照中暂无文件。' : 'No files in the current snapshot.')
    : t('FilePicker.NoMatch');
  const toggleLabel = showTree ? (zh ? '收起目录' : 'Hide files') : (zh ? '展开目录' : 'Show files');

  return (
    <div data-slot="inspector-files-pane" className="flex min-h-0 flex-1 flex-col overflow-hidden text-xs">
      <div data-slot="inspector-subbar" className="flex shrink-0 items-center gap-1 border-b border-border px-3 py-2">
        <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-sm border border-border bg-muted/40 px-2 text-muted-foreground focus-within:border-ring">
          <Search size={13} className="shrink-0" />
          <input
            type="search"
            placeholder={zh ? '筛选云端文件' : 'Filter cloud files'}
            aria-label={zh ? '筛选云端文件' : 'Filter cloud files'}
            value={filter}
            onChange={(e) => { setFilter(e.target.value); setShowTree(true); }}
            className="min-w-0 flex-1 bg-transparent text-foreground outline-none"
          />
        </label>
        {current && (
          <button type="button" className={iconButton} aria-label={toggleLabel} title={toggleLabel}
            aria-expanded={showTree} onClick={() => setShowTree(!showTree)}>
            {showTree ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
        <button type="button" data-slot="files-refresh-btn" className={iconButton}
          disabled={!!unavailable || loading} onClick={() => { setRefresh((n) => n + 1); setShowTree(true); }}
          title={t('Common.Refresh')} aria-label={t('Common.Refresh')}>
          <RefreshCw size={13} className={loading && !unavailable ? 'motion-safe:animate-spin' : ''} />
        </button>
      </div>
      {(showTree || !current) && (
        <div
          data-slot="files-tree"
          data-testid="inspector-file-tree"
          className={cn('min-h-0 overflow-y-auto py-1', current ? 'max-h-[40%] shrink' : 'flex-1')}
        >
          {unavailable || error || loading || !nodes.length ? (
            <p role={!unavailable && error ? 'alert' : 'status'} className="break-words px-4 py-3 text-muted-foreground">
              {unavailable || error || (loading ? loadingText : empty)}
            </p>
          ) : nodes.map((node) => {
            const folder = node.kind === 'folder';
            const selected = !folder && node.path === current?.path;
            return (
              <button
                key={node.path}
                type="button"
                data-slot={folder ? 'files-tree-folder' : 'files-tree-file'}
                aria-expanded={folder ? !node.isCollapsed : undefined}
                aria-current={selected || undefined}
                title={node.path}
                className={cn(
                  'flex h-6 w-full items-center gap-1.5 pr-2 text-left hover:bg-muted [&_svg]:size-3.5 [&_svg]:shrink-0',
                  selected ? 'bg-primary/10 text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
                style={{ paddingLeft: 12 + node.depth * 14 + (folder ? 0 : 20) }}
                onClick={() => {
                  if (folder) {
                    setCollapsed((prev) => {
                      const next = new Set(prev);
                      if (!next.delete(node.path)) next.add(node.path);
                      return next;
                    });
                  } else {
                    setViewer({ mode: 'file', path: node.path });
                  }
                }}
              >
                {folder ? <>{node.isCollapsed ? <ChevronRight /> : <ChevronDown />}<Folder /></> : <File />}
                <span className="truncate">{node.name}</span>
              </button>
            );
          })}
        </div>
      )}
      {current && (
        <section data-slot="inspector-viewer-pane" className="flex min-h-0 flex-1 flex-col border-t border-border">
          <div className="flex shrink-0 items-center gap-1.5 bg-muted/30 px-3 py-1.5">
            <File size={13} className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate" title={current.path}>{current.path}</span>
            <button type="button" className={iconButton} onClick={() => setViewer(null)}
              aria-label={zh ? '关闭文件预览' : 'Close file preview'} title={t('Common.Close')}>
              <X size={14} />
            </button>
          </div>
          {current.error || preview?.kind === 'error' ? (
            <p role="alert" className="p-3 text-destructive wrap-anywhere">
              {preview?.kind === 'error' ? preview.detail : current.errorDetail || (zh ? '无法预览此文件。' : 'Preview unavailable.')}
            </p>
          ) : preview?.kind === 'image' ? (
            <div className="min-h-0 flex-1 overflow-auto p-3">
              <img className="mx-auto max-w-full" alt={current.path} src={preview.src} />
            </div>
          ) : preview?.kind === 'binary' ? (
            <p className="p-3 text-muted-foreground">{zh ? '此格式暂不支持预览。' : 'Unsupported preview format.'}</p>
          ) : preview?.text ? (
            <pre key={current.path} className="min-h-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere">
              {preview.text}
            </pre>
          ) : (
            <p role="status" className="p-3 text-muted-foreground">
              {preview ? (zh ? '文件内容为空。' : 'Empty file.') : unavailable || loadingText}
            </p>
          )}
        </section>
      )}
      {!unavailable && (
        <p className="shrink-0 border-t border-border px-3 py-1.5 text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">
          {zh ? '目录快照 · 最多 3 层、500 项' : 'Snapshot · Up to 3 levels and 500 entries'}
        </p>
      )}
    </div>
  );
}
