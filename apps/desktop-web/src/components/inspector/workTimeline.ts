import type { ChatMessage } from '@vbot/ui/types';
import type { BotDeliverable } from '../../botClient.ts';
import type { BackgroundTaskView, SessionEventFrame, StreamEntryView } from '../../transport/c2.ts';

// Descriptions come from a closed vocabulary. In particular, neither activity.step
// nor runner task titles are safe labels: both may include shell arguments.
const descriptions = {
  inbox: ['收到消息', 'Message received'],
  read: ['读取文件', 'Read files'],
  find: ['查找文件和内容', 'Search files'],
  write: ['编写文件', 'Write files'],
  edit: ['更新文件', 'Edit files'],
  command: ['运行命令', 'Run a command'],
  web: ['搜索网页', 'Search the web'],
  browser: ['操作浏览器', 'Use the browser'],
  history: ['查阅历史消息', 'Review message history'],
  notes: ['整理工作笔记', 'Update notes'],
  memory: ['处理记忆', 'Manage memory'],
  send: ['处理消息', 'Process a message'],
  feishu: ['调用飞书', 'Use Feishu'],
  channel: ['调用消息渠道', 'Use a channel'],
  github: ['调用 GitHub', 'Use GitHub'],
  plane: ['调用 Plane', 'Use Plane'],
  app: ['调用关联应用', 'Use a connected app'],
  question: ['请求补充信息', 'Request information'],
  takeover: ['申请接管云桌面', 'Request desktop takeover'],
  schedule: ['设置例行工作', 'Schedule a routine'],
  remind: ['设置提醒', 'Set a reminder'],
  tasks: ['管理后台任务', 'Manage background tasks'],
  coding: ['处理编程任务', 'Work on a coding task'],
  repo: ['查看代码仓库', 'Check repositories'],
  review: ['处理代码评审', 'Review code'],
  deliver: ['登记交付物', 'Register a deliverable'],
  file: ['交付文件', 'Delivered file'],
  tool: ['调用工具', 'Tool call'],
  background: ['后台任务', 'Background task'],
} as const;

type Action = keyof typeof descriptions;
type Status = 'recorded' | 'running' | 'returned' | 'failed' | 'requested' | 'denied' | 'cancelled';

export interface WorkStep {
  key: string;
  at: number;
  action: Action;
  status: Status;
  turn?: string;
  file?: { id: string; name: string; downloadOnly: boolean };
}

export function describeAction(action: Action, zh: boolean) {
  return descriptions[action][zh ? 0 : 1];
}

const actions = new Map<string, Action>([
  ['read', 'read'], ['fs.read', 'read'], ['write', 'write'], ['fs.write', 'write'],
  ['edit', 'edit'], ['fs.edit', 'edit'], ['glob', 'find'], ['grep', 'find'],
  ['search.glob', 'find'], ['search.grep', 'find'], ['bash', 'command'], ['bash.exec', 'command'],
  ['deliver_file', 'deliver'], ['web_search', 'web'], ['history', 'history'], ['notes_update', 'notes'],
  ['send', 'send'], ['tasks', 'tasks'], ['askuserquestion', 'question'], ['request_takeover', 'takeover'],
  ['remind_me', 'remind'], ['schedule_create', 'schedule'], ['notify_feishu', 'feishu'],
  ['notify_channel', 'channel'], ['channel_connect', 'channel'], ['channel_pair', 'channel'],
  ['repo_list', 'repo'],
]);

function toolAction(value: unknown): Action {
  if (typeof value !== 'string') return 'tool';
  const name = value.toLowerCase();
  if (/^(mcp__)?(feishu|lark)_/.test(name)) return 'feishu';
  if (/^mcp__github_/.test(name)) return 'github';
  if (/^mcp__plane_/.test(name)) return 'plane';
  if (/^(app_|mcp__|mcp_discover_tools$|mcp_call_tool$)/.test(name)) return 'app';
  if (name.startsWith('browser_')) return 'browser';
  if (name.startsWith('memory_')) return 'memory';
  if (name.startsWith('pr_')) return 'review';
  if (name.startsWith('vcoder_') || name.startsWith('coder_workspace') || name.startsWith('remote_task_') || name.startsWith('remote_workspace')) return 'coding';
  return actions.get(name) ?? 'tool';
}

export function taskLabel(task: Pick<BackgroundTaskView, 'kind' | 'title'>, zh: boolean) {
  if (task.kind === 'vcoder' || task.kind === 'remote_task') return describeAction('coding', zh);
  const action = task.title?.startsWith('Running ') ? 'command'
    : task.title?.startsWith('Reading ') ? 'read'
    : task.title?.startsWith('Writing ') ? 'write'
    : task.title?.startsWith('Editing ') ? 'edit'
    : toolAction(task.title);
  return describeAction(action === 'tool' ? 'background' : action, zh);
}

function toolKey(turn: string | undefined, call: unknown, fallback: string) {
  return typeof call === 'string' && call ? JSON.stringify([turn ?? '', call]) : fallback;
}

// Dedicated projections discard all input, output, thinking and message bodies
// before any stream content reaches React state.
export function streamSteps(entries: StreamEntryView[]): WorkStep[] {
  const steps: WorkStep[] = [];
  for (const entry of entries) {
    const at = entry.created_at_ms;
    const turn = entry.turn_id;
    if (entry.kind === 'inbox') {
      steps.push({ key: 'inbox:' + entry.seq, at, turn, action: 'inbox', status: 'returned' });
    }
    for (const [i, block] of (entry.blocks ?? []).entries()) {
      const use = entry.kind === 'assistant' && block.type === 'tool_use';
      const result = entry.kind === 'tool_result' && block.type === 'tool_result';
      if (!use && !result) continue;
      steps.push({
        key: toolKey(turn, block.tool_call_id, `stream:${entry.seq}:${i}`),
        turn, at, action: toolAction(block.tool_name),
        status: use ? 'recorded' : block.is_error ? 'failed' : 'returned',
      });
    }
  }
  return steps;
}

function fileStep(id: string, name: string, at: number, downloadOnly = false): WorkStep {
  const leaf = name.split(/[?#]/, 1)[0].split(/[\\/]/).pop()?.trim() ?? '';
  return {
    key: 'file:' + id, at: Number.isFinite(at) ? at : 0, action: 'file', status: 'returned',
    file: { id, name: leaf.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ''), downloadOnly },
  };
}

export function fileSteps(rows: BotDeliverable[], bot: string, session: string): WorkStep[] {
  return rows.filter(row => row.kind === 'file' && row.bot_id === bot && row.session_id === session && row.deliverable_id)
    .map(row => fileStep(row.deliverable_id, row.name || '', row.updated_at_ms));
}

export function chatSteps(messages: Pick<ChatMessage, 'role' | 'timestamp' | 'deliverables'>[]): WorkStep[] {
  return messages.flatMap(message => message.role !== 'assistant' ? [] : (message.deliverables ?? [])
    .filter(file => file.kind === 'deliverable' && file.deliverable_id)
    .map(file => fileStep(file.deliverable_id, file.name || '', Date.parse(message.timestamp || ''),
      file.mime_type === 'application/pdf' || (file.size_bytes ?? 0) > 1024 * 1024)));
}

export function liveStep(event: SessionEventFrame<string, Record<string, unknown>>): WorkStep | undefined {
  const { payload: p, turn_id: turn, timestamp_ms: at, kind } = event;
  if (kind === 'deliverable_added' && p.kind === 'file' && typeof p.deliverable_id === 'string' && p.deliverable_id) {
    return fileStep(p.deliverable_id, typeof p.name === 'string' ? p.name : '', at);
  }
  if (kind !== 'tool_started' && kind !== 'tool_finished') return;
  const key = toolKey(turn, p.tool_call_id || p.execution_id, 'event:' + event.seq);
  const status = kind === 'tool_started' ? 'running'
    : p.status === 'denied' ? 'denied'
    : p.status === 'cancelled' ? 'cancelled'
    : p.status === 'pending_approval' || p.status === 'pending_question' ? 'requested'
    : p.status === 'error' ? 'failed'
    : p.status === 'ok' ? 'returned' : 'recorded';
  return { key, turn, at, status, action: toolAction(p.tool_name) };
}

// Match results even when the corresponding call is on an older page. A
// non-error result only means the tool responded, never that a message was sent.
export function mergeSteps(steps: WorkStep[], incoming: WorkStep[]) {
  const byKey = new Map(steps.map(step => [step.key, step]));
  for (const next of incoming) {
    const old = byKey.get(next.key);
    if (!old) {
      byKey.set(next.key, next);
    } else if (next.file) {
      if (next.at >= old.at) byKey.set(next.key, next);
    } else {
      const latest = next.status === 'recorded' || (old.status !== 'recorded' && old.at > next.at) ||
        (old.status === 'requested' && next.status === 'returned' && next.action === 'tool') ? old : next;
      byKey.set(next.key, { ...latest, action: next.action === 'tool' ? old.action : next.action });
    }
  }
  return [...byKey.values()].sort((a, b) => (b.at || 0) - (a.at || 0));
}
