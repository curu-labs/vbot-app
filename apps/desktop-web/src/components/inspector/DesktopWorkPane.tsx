import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, Blocks, Check, ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleDashed, CircleX, Clock3, FileText,
  Folder, LoaderCircle, Monitor, RefreshCw, Square,
} from 'lucide-react';
import { useStore } from '@vbot/ui/store/useStore';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController, SessionSideData } from '../../cloudBotBridge.ts';
import type { BackgroundTaskView, SessionStreamResult } from '../../transport/c2.ts';
import { CodingGate } from '../CodingGate.tsx';
import type { BotDeliverable } from '../../botClient.ts';
import { DeliverableFile } from '../DeliverableFile.tsx';
import { chatSteps, describeAction, fileSteps, liveStep, mergeSteps, streamSteps, taskLabel, type WorkStep } from './workTimeline.ts';

export interface WorkPaneProps {
  controller: CloudBotBridgeController;
  sessionId: string;
  side?: SessionSideData;
  connected: boolean;
  onOpenTakeover?: () => void;
  onOpenDeliverables?: () => void;
  onOpenIntegrations?: () => void;
}

const button = 'inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50';
const heading = 'flex min-h-6 w-full cursor-pointer items-center gap-2 text-left text-sm font-semibold hover:text-link';
const output = 'max-h-56 overflow-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere';
const pageSize = 30;

function TaskStatusIcon({ task }: { task: BackgroundTaskView }) {
  switch (task.status) {
    case 'done':
      return <Check size={15} strokeWidth={3} className="rounded-full bg-success p-0.5 text-success-foreground" />;
    case 'failed':
      return <CircleAlert size={15} className="text-destructive" />;
    case 'running':
      return <LoaderCircle size={15} className="text-link motion-safe:animate-spin" />;
    case 'cancelled':
      return <CircleX size={15} />;
    case 'unknown':
      return <CircleDashed size={15} />;
  }
}

export function DesktopWorkPane(props: WorkPaneProps) {
  const { controller, sessionId, side, connected, onOpenDeliverables, onOpenIntegrations, onOpenTakeover } = props;
  const { language } = useI18n();
  const zh = language.startsWith('zh');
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
    } catch {
      setError(zh ? '暂时无法读取后台任务，请刷新重试。' : 'Could not load background tasks. Refresh to retry.');
    }
  }, [connected, controller, sessionId, zh]);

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
    } catch {
      setError(zh ? '未确认停止，请刷新核对。' : 'Stop unconfirmed. Refresh to check.');
    } finally {
      setStopping('');
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background px-4 text-sm [&>*]:shrink-0">
      {!connected && <p role="status" className="pt-4 text-muted-foreground">{zh ? '已离线，显示上次同步的记录' : 'Offline. Showing the last synced activity.'}</p>}
      <ActivityLog {...props} />
      <section className="relative border-b border-border py-4">
        <button className={button + ' absolute top-4 right-6 h-6'} disabled={!connected} onClick={refresh}
          aria-label={zh ? '刷新' : 'Refresh'} title={zh ? '刷新' : 'Refresh'}>
          <RefreshCw size={13} />
        </button>
        <details open className="group/tasks">
          <summary className={heading + ' group-open/tasks:mb-2 list-none [&::-webkit-details-marker]:hidden'}>
            {zh ? '后台任务' : 'Background tasks'}
            {!!tasks.length && <span className="rounded bg-muted px-1.5 text-[length:calc(11px*var(--vc-font-scale,1))] font-normal tabular-nums text-muted-foreground">
              {tasks.length}
            </span>}
            <ChevronDown size={15} className="ml-auto -rotate-90 text-muted-foreground group-open/tasks:rotate-0" />
          </summary>
          {error && <p role="alert" className="mb-2 break-words text-xs text-destructive">{error}</p>}
          {!tasks.length && <p className="text-muted-foreground">{zh ? '暂无后台任务' : 'No background tasks yet'}</p>}
          <ul className="space-y-3.5 pt-1 empty:hidden">
            {tasks.map((task) => (
              <li key={task.handle} className="relative space-y-2 pl-6 before:absolute before:top-5 before:bottom-[-11px] before:left-[7px] before:border-l before:border-dashed before:border-border last:before:hidden">
                <span aria-hidden className="absolute top-px left-0 text-muted-foreground">
                  <TaskStatusIcon task={task} />
                </span>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="wrap-anywhere font-medium">{taskLabel(task, zh)}</div>
                    <p className="mt-1 text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">
                      <span className={task.status === 'failed' ? 'text-destructive' : 'text-foreground'}>
                        {task.cancel_requested ? (zh ? '等待停止' : 'Stopping') : labels[task.status]}
                      </span>
                      {' · '}{task.kind === 'vcoder' ? 'VCoder' : 'Runner'} ·{' '}
                      <span className="whitespace-nowrap" title={new Date(task.started_at_ms).toLocaleString(language)}>
                        {new Date(task.started_at_ms).toLocaleString(language, {
                          month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
                        })}
                      </span>
                    </p>
                  </div>
                  {task.status === 'running' && !task.cancel_requested && (
                    <button className={button + ' shrink-0'} disabled={!connected || !!stopping}
                      onClick={() => void stop(task)} aria-label={(zh ? '停止 ' : 'Stop ') + taskLabel(task, zh)}>
                      <Square size={12} />{stopping === task.handle ? '…' : zh ? '停止' : 'Stop'}
                    </button>
                  )}
                </div>
                {task.kind === 'vcoder' && task.remote_id && task.status === 'running' && !task.cancel_requested && connected && (
                  <CodingGate key={task.remote_id} taskId={task.remote_id} controller={controller} refresh={refresh} />
                )}
                {task.result && <TaskOutput text={task.result} zh={zh} />}
              </li>
            ))}
          </ul>
        </details>
      </section>
      {onOpenDeliverables && (
        <button className={heading + ' border-b border-border py-4'} onClick={onOpenDeliverables}>
          <Folder size={15} className="text-muted-foreground" />
          {zh ? '交付物' : 'Deliverables'}
          <ChevronRight size={15} className="ml-auto text-muted-foreground" />
        </button>
      )}
      {onOpenIntegrations && (
        <button className={heading + ' border-b border-border py-4'} onClick={onOpenIntegrations}>
          <Blocks size={15} className="text-muted-foreground" />
          {zh ? '同事授权' : 'App access'}
          <ChevronRight size={15} className="ml-auto text-muted-foreground" />
        </button>
      )}
      <details open className="group/notes border-b border-border py-4">
        <summary className={heading + ' list-none [&::-webkit-details-marker]:hidden'}>
          {zh ? '工作笔记' : 'Working notes'}
          <ChevronDown size={15} className="ml-auto -rotate-90 text-muted-foreground group-open/notes:rotate-0" />
        </summary>
        <p className={`mt-2 leading-relaxed whitespace-pre-wrap wrap-anywhere ${side?.notes ? '' : 'text-muted-foreground'}`}>
          {side?.notes || (zh ? '暂无笔记' : 'No notes yet')}
        </p>
      </details>

      {onOpenTakeover && (
        <button onClick={onOpenTakeover}
          className="mt-4 mb-6 flex w-full items-center gap-2.5 rounded-md border border-border bg-muted/50 p-3.5 text-left text-[length:calc(12.5px*var(--vc-font-scale,1))] font-medium hover:bg-muted">
          <Monitor size={19} className="text-muted-foreground" />
          {zh ? '云桌面' : 'Cloud desktop'}
          <ArrowUpRight size={16} className="ml-auto text-muted-foreground" />
        </button>
      )}
    </div>
  );
}

function TaskOutput({ text, zh }: { text: string; zh: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <details onToggle={e => setShow(e.currentTarget.open)}>
      <summary className="cursor-pointer text-xs text-muted-foreground">{zh ? '查看输出' : 'Show output'}</summary>
      {show && <pre className={output}>{text}</pre>}
    </details>
  );
}

const statuses = {
  recorded: { Icon: CircleDashed, tone: 'text-muted-foreground', label: ['已记录', 'Recorded'] },
  running: { Icon: LoaderCircle, tone: 'text-link motion-safe:animate-spin', label: ['进行中', 'Running'] },
  returned: { Icon: CircleCheck, tone: 'text-success', label: ['已返回结果', 'Result received'] },
  failed: { Icon: CircleAlert, tone: 'text-destructive', label: ['执行失败', 'Failed'] },
  requested: { Icon: Clock3, tone: 'text-warning', label: ['已发起请求', 'Requested'] },
  denied: { Icon: CircleAlert, tone: 'text-destructive', label: ['已拒绝', 'Denied'] },
  cancelled: { Icon: CircleX, tone: 'text-muted-foreground', label: ['已取消', 'Cancelled'] },
  file: { Icon: FileText, tone: 'text-link', label: ['交付物', 'Deliverable'] },
} as const;

function ActivityLog({ controller, sessionId, connected }: WorkPaneProps) {
  const { language } = useI18n();
  const zh = language.startsWith('zh');
  const [steps, setSteps] = useState<WorkStep[]>([]);
  const [file, setFile] = useState<WorkStep['file']>();
  const [before, setBefore] = useState<number>();
  const [limit, setLimit] = useState(6);
  const [failedAt, setFailedAt] = useState<number>();
  const [loading, setLoading] = useState(connected);
  const request = useRef(0);
  const bot = controller.getSnapshot().sessions.find(row => row.session_id === sessionId)?.bot_id;
  const messages = useStore(s => s.currentSessionId === sessionId ? s.messages : undefined);
  const rows = useMemo(() => mergeSteps(steps, chatSteps(messages ?? [])), [steps, messages]);

  const load = useCallback(async (cursor?: number) => {
    if (!connected || !sessionId) return;
    const ticket = ++request.current;
    setLoading(true);
    try {
      const { entries } = await controller.callCloudRpc<SessionStreamResult>('session.stream', {
        session_id: sessionId, limit: pageSize, ...(cursor ? { before_seq: cursor } : {}),
      });
      if (ticket !== request.current) return;
      const page = streamSteps(entries);
      setSteps(old => mergeSteps(old, page));
      const oldest = entries.length === pageSize ? Math.min(...entries.map(row => row.seq)) : 0;
      setBefore(prev => cursor || prev === undefined ? oldest : prev);
      setFailedAt(undefined);
    } catch {
      if (ticket === request.current) setFailedAt(cursor ?? 0);
    } finally {
      if (ticket === request.current) setLoading(false);
    }
  }, [connected, controller, sessionId]);

  useEffect(() => {
    if (!connected || !bot) return;
    let active = true;
    void controller.callCloudRpc<{ deliverables: BotDeliverable[] }>('bot.deliverables.list', { bot_id: bot })
      .then(result => {
        if (!active) return;
        const files = fileSteps(result.deliverables, bot, sessionId);
        setSteps(old => mergeSteps(old, files));
      })
      .catch(() => { /* Chat attachments and tool events are still available. */ });
    return () => { active = false; };
  }, [bot, connected, controller, sessionId]);

  useEffect(() => {
    if (!connected || !sessionId) {
      setLoading(false);
      setSteps(old => old.map(row => row.status === 'running' ? { ...row, status: 'recorded' } : row));
      return;
    }
    void load();
    let timer: number | undefined;
    const off = controller.onSessionEvent(event => {
      if (event.session_id !== sessionId) return;
      const step = liveStep(event);
      if (step) setSteps(old => mergeSteps(old, [step]));
      if (['turn_completed', 'turn_failed', 'turn_cancelled'].includes(event.kind)) {
        const status = event.kind === 'turn_cancelled' ? 'cancelled' : 'recorded';
        setSteps(old => old.map(row => row.turn === event.turn_id && row.status === 'running' ? { ...row, status } : row));
        window.clearTimeout(timer);
        timer = window.setTimeout(() => void load(), 250);
      }
    });
    return () => { request.current++; off(); window.clearTimeout(timer); };
  }, [connected, controller, sessionId, load]);

  return (
    <details open className="group/timeline border-b border-border py-4" data-slot="work-timeline">
      <summary className={heading + ' list-none [&::-webkit-details-marker]:hidden'}>
        {zh ? '工作进展' : 'Work progress'}
        <ChevronDown size={15} className="ml-auto -rotate-90 text-muted-foreground group-open/timeline:rotate-0" />
      </summary>
      <ol aria-busy={loading} className="mt-3 empty:hidden">
        {rows.slice(0, limit).map(row => {
          const { Icon, tone, label: status } = statuses[row.file ? 'file' : row.status];
          const date = row.at > 0 && Number.isFinite(new Date(row.at).getTime()) ? new Date(row.at) : null;
          const label = describeAction(row.action, zh);
          return (
            <li key={row.key} className="relative flex items-start gap-3 pb-4 last:pb-0 before:absolute before:top-4 before:bottom-0 before:left-[7.5px] before:border-l before:border-border last:before:hidden">
              <Icon aria-hidden size={16} strokeWidth={1.75} className={'relative mt-px shrink-0 bg-background ' + tone} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 text-xs leading-[18px] text-muted-foreground">
                  {date && <time dateTime={date.toISOString()} title={date.toLocaleString(language)} className="tabular-nums">
                    {date.toLocaleString(language, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </time>}
                  {row.action !== 'inbox' && <span>{status[zh ? 0 : 1]}</span>}
                </div>
                {row.file ? (
                  <button type="button" disabled={!connected} onClick={() => setFile(row.file)}
                    className="mt-0.5 flex max-w-full items-center gap-1.5 text-left text-base font-medium text-link hover:underline disabled:opacity-60">
                    <span className="truncate">{row.file.name || label}</span><ChevronRight size={14} className="shrink-0" />
                  </button>
                ) : <p className="mt-0.5 text-base font-medium">{label}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      {!rows.length && failedAt === undefined && <p className="mt-2 text-muted-foreground">
        {loading ? (zh ? '正在读取工作记录…' : 'Loading activity…') : (zh ? '开始工作后，进展会显示在这里。' : 'Activity will appear here when work begins.')}
      </p>}
      {failedAt !== undefined && <p className="mt-2 text-muted-foreground" role="status">
        {zh ? '暂时无法读取工作进展。' : 'Could not load activity.'}
        <button className={button} disabled={!connected || loading} onClick={() => void load(failedAt)}>{zh ? '重试' : 'Retry'}</button>
      </p>}
      {(rows.length > limit || (!!before && before > 1 && connected && failedAt === undefined)) && (
        <button className="mt-3 inline-flex items-center gap-1 text-sm text-link hover:underline disabled:opacity-50"
          disabled={loading} onClick={() => {
            if (rows.length <= limit && before) void load(before);
            setLimit(n => n + 10);
          }}>
          <ChevronDown size={14} />{zh ? '查看更早记录' : 'Show earlier activity'}
        </button>
      )}
      {file && <DeliverableFile controller={controller} id={file.id} name={file.name || describeAction('file', zh)}
        downloadOnly={file.downloadOnly} autoOpen onClose={() => setFile(undefined)} />}
    </details>
  );
}
