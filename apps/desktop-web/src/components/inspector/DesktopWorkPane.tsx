import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, NotebookText, RefreshCw, Square, Workflow } from 'lucide-react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController, SessionSideData } from '../../cloudBotBridge.ts';
import type { BackgroundTaskView, SessionStreamResult, StreamEntryView } from '../../transport/c2.ts';
import { CodingGate } from '../CodingGate.tsx';
import { liveText, mergeEntries } from '../../chat/work.ts';

export interface WorkPaneProps {
  controller: CloudBotBridgeController;
  sessionId: string;
  side?: SessionSideData;
  connected: boolean;
}

const button = 'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50';
const output = 'max-h-56 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere';
const pageSize = 30;

export function DesktopWorkPane(props: WorkPaneProps) {
  const { controller, sessionId, side, connected } = props;
  const zh = useI18n().language === 'zh-CN';
  const [expanded, setExpanded] = useState(false);
  const [stopping, setStopping] = useState('');
  const [error, setError] = useState('');
  const tasks = side?.tasks ?? [];
  const active = tasks.some((task) => task.status === 'running');
  const labels = zh
    ? { running: '运行中', done: '已完成', failed: '失败', cancelled: '已取消', unknown: '结果未知' }
    : { running: 'Running', done: 'Completed', failed: 'Failed', cancelled: 'Cancelled', unknown: 'Unknown' };

  const refresh = useCallback(async () => {
    if (!connected) return;
    try {
      await controller.listTasks(sessionId);
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }, [connected, controller, sessionId]);

  useEffect(() => {
    if (!connected) return;
    void refresh();
    const timer = active ? window.setInterval(refresh, 5000) : undefined;
    const off = controller.onSessionEvent((event) => {
      if (event.session_id === sessionId && event.kind === 'task_finished') void refresh();
    });
    return () => { off(); window.clearInterval(timer); };
  }, [active, connected, controller, sessionId, refresh]);

  const stop = async (task: BackgroundTaskView) => {
    if (stopping || task.cancel_requested) return;
    setStopping(task.handle);
    setError('');
    try {
      await controller.cancelTask(sessionId, task.handle);
    } catch (e) {
      setError((zh ? '未确认停止，请刷新核对。' : 'Stop unconfirmed. Refresh to check. ') + String(e));
    } finally {
      setStopping('');
    }
  };

  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-background p-4 text-sm">
      {!connected && <p role="status">{zh ? '已离线，显示上次同步的记录' : 'Offline. Showing the last synced activity.'}</p>}
      <section>
        <header className="mb-2 flex items-center justify-between">
          <h3 className="font-semibold">{zh ? '后台任务' : 'Background tasks'}</h3>
          <button className={button} disabled={!connected} onClick={refresh}>
            <RefreshCw size={13} />{zh ? '刷新' : 'Refresh'}
          </button>
        </header>
        {error && <p role="alert" className="mb-2 break-words text-xs text-destructive">{error}</p>}
        {!tasks.length && <p className="text-muted-foreground">{zh ? '暂无后台任务' : 'No background tasks yet'}</p>}
        <ul className="divide-y divide-border">
          {tasks.map((task) => (
            <li key={task.handle} className="space-y-2 py-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="wrap-anywhere font-medium">{task.title || task.handle}</div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    <span className={task.status === 'failed' ? 'text-destructive' : 'text-foreground'}>
                      {task.cancel_requested ? (zh ? '等待停止' : 'Stopping') : labels[task.status]}
                    </span>
                    {' · '}{task.kind === 'vcoder' ? 'VCoder' : 'Runner'} · {new Date(task.started_at_ms).toLocaleString()}
                  </p>
                </div>
                {task.status === 'running' && !task.cancel_requested && (
                  <button className={button + ' shrink-0'} disabled={!connected || !!stopping}
                    onClick={() => void stop(task)} aria-label={(zh ? '停止 ' : 'Stop ') + task.title}>
                    <Square size={12} />{stopping === task.handle ? '…' : zh ? '停止' : 'Stop'}
                  </button>
                )}
              </div>
              {task.kind === 'vcoder' && task.remote_id && task.status === 'running' && !task.cancel_requested && connected && (
                <CodingGate key={task.remote_id} taskId={task.remote_id} controller={controller} refresh={refresh} />
              )}
              {task.result && (
                <details>
                  <summary className="cursor-pointer text-xs text-muted-foreground">{zh ? '查看输出' : 'Show output'}</summary>
                  <pre className={output}>{task.result}</pre>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="border-t border-border pt-4">
        <h3 className="mb-2 flex items-center gap-2 font-semibold">
          <NotebookText size={15} />{zh ? '工作笔记' : 'Working notes'}
        </h3>
        <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">
          {side?.notes || (zh ? '暂无笔记' : 'No notes yet')}
        </p>
      </section>
      <section className="border-t border-border pt-3">
        <button className="flex w-full items-center gap-2 py-1 text-left font-semibold"
          aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <Workflow size={15} />{zh ? '工作过程' : 'Activity log'}
          <ChevronDown size={15} className={expanded ? 'ml-auto rotate-180' : 'ml-auto'} />
        </button>
        {expanded && <ActivityLog {...props} />}
      </section>
    </div>
  );
}

function ActivityLog({ controller, sessionId, connected }: WorkPaneProps) {
  const zh = useI18n().language === 'zh-CN';
  const [entries, setEntries] = useState<StreamEntryView[]>([]);
  const [more, setMore] = useState(false);
  const [live, setLive] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (before?: number) => {
    if (!connected) return;
    setLoading(true);
    try {
      const page = await controller.callCloudRpc<SessionStreamResult>('session.stream', {
        session_id: sessionId, limit: pageSize, ...(before ? { before_seq: before } : {}),
      });
      setEntries((old) => mergeEntries(old, page.entries));
      setMore((prev) => before ? page.entries.length === pageSize : prev || page.entries.length === pageSize);
      setError('');
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [connected, controller, sessionId]);

  useEffect(() => {
    if (!connected) return;
    void load();
    let timer: number | undefined;
    const off = controller.onSessionEvent((event) => {
      if (event.session_id !== sessionId) return;
      setLive((text) => liveText(text, event));
      if (['tool_finished', 'turn_completed', 'turn_failed', 'turn_cancelled', 'thought'].includes(event.kind)) {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => void load(), 250);
      }
    });
    return () => { off(); window.clearTimeout(timer); };
  }, [connected, controller, sessionId, load]);

  const kinds = zh
    ? { inbox: '收到消息', assistant: '员工操作', tool_result: '工具结果', system: '系统' }
    : { inbox: 'Inbox', assistant: 'Employee', tool_result: 'Tool result', system: 'System' };
  return (
    <div className="mt-3 space-y-3" aria-busy={loading}>
      {error && <button className={button} onClick={() => void load()}>{zh ? '重试' : 'Retry'} · {error}</button>}
      {live && <pre className={output}>{live}</pre>}
      {!entries.length && !live && !error && <p className="text-muted-foreground">
        {loading ? '…' : zh ? '暂无记录' : 'No activity yet'}
      </p>}
      {entries.map((entry) => (
        <article key={entry.seq} className="space-y-1.5 border-l-2 border-border pl-3">
          <header className="text-xs text-muted-foreground">
            {kinds[entry.kind]} · {new Date(entry.created_at_ms).toLocaleString()}
          </header>
          {entry.thinking && <pre className={output}>{entry.thinking}</pre>}
          {entry.blocks?.map((block, i) => (
            <div key={i} className={block.is_error ? 'text-destructive' : ''}>
              {block.tool_name && <code className="wrap-anywhere">{block.tool_name}</code>}
              <pre className={output}>{block.type === 'tool_use'
                ? JSON.stringify(block.input, null, 2) : block.content ?? block.text}</pre>
            </div>
          ))}
        </article>
      ))}
      {more && <button className={button} disabled={!connected || loading}
        onClick={() => void load(entries.at(-1)?.seq)}>{zh ? '加载更早的记录' : 'Load earlier activity'}</button>}
    </div>
  );
}
