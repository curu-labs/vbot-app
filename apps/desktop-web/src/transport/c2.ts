/**
 * VBot client API, contract C2 v3.0.0 (HTTP REST + SSE).
 *
 * The single source is `vbot-controld/api/` (README.md + golden_vectors.json);
 * these are its TypeScript wire shapes. `c2.test.ts` checks the shapes below
 * against the golden vectors, and the `Shape<T>` annotations make the compiler
 * keep each shape and its interface in step.
 */

export const C2_VERSION = '3.0.0';

// ── Errors (C2 v3: `{ code, message, request_id }` with an HTTP status) ─────────────────────────────────────────────────────────

export const C2ErrorCode = {
  InvalidArgument: 'invalid_argument',
  Unauthorized: 'unauthorized',
  Forbidden: 'forbidden',
  NotFound: 'not_found',
  Conflict: 'conflict',
  QuotaExceeded: 'quota_exceeded',
  InternalError: 'internal_error',
} as const;
export type C2ErrorCodeValue = (typeof C2ErrorCode)[keyof typeof C2ErrorCode];

// ── RPC shapes (C2 §2, §3) ───────────────────────────────────────────────────

export type SessionTurnStatus = 'idle' | 'running' | 'awaiting_action';

export interface SessionView {
  session_id: string;
  bot_id: string;
  runner_id: string;
  turn_status: SessionTurnStatus;
  active_turn_id?: string;
  notes_version: number;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface AttachmentView {
  kind: 'file' | 'deliverable' | 'link';
  name: string;
  path?: string;
  deliverable_id?: string;
  url?: string;
  mime_type?: string;
  size_bytes?: number;
}

export type AttachmentInput = Partial<AttachmentView>;

export interface ChatMessageView {
  id: string;
  session_id: string;
  direction: 'in' | 'out';
  peer: string;
  peer_name?: string;
  text: string;
  attachments?: AttachmentView[];
  created_at_ms: number;
}

export type PendingActionKind = 'approval' | 'question' | 'takeover';

export interface QuestionOptionSpec {
  label: string;
  value?: string;
  description?: string;
  recommended?: boolean;
}

export type QuestionInputType = 'single_select' | 'multi_select' | 'text' | 'date' | 'datetime';

export interface QuestionSpec {
  id: string;
  question: string;
  input_type?: QuestionInputType;
  options?: QuestionOptionSpec[];
  placeholder?: string;
  required?: boolean;
}

export interface ActionPreview {
  kind?:
    | 'mcp_call'
    | 'app_connect'
    | 'app_grant'
    | 'feishu_connect'
    | 'feishu_pair'
    | 'schedule_create'
    | 'schedule_update'
    | 'schedule_delete'
    | 'skill_save'
    | 'skill_delete'
    | 'web_search'
    | 'device_call'
    | 'questions'
    | 'takeover';
  server_name?: string;
  tool_name?: string;
  description?: string;
  app_id?: string;
  slug?: string;
  title?: string;
  auth_type?: string;
  endpoint_url?: string;
  token_hint?: string;
  needs_user_client?: boolean;
  bot_id?: string;
  code?: string;
  instruction?: string;
  expires_in_min?: number;
  can_remember?: boolean;
  device_revision?: string;
  device_runner_id?: string;
  device_name?: string;
  questions?: QuestionSpec[];
  target_url?: string;
}

export interface PendingActionView {
  action_id: string;
  kind: PendingActionKind;
  session_id: string;
  turn_id?: string;
  tool_call_id: string;
  tool_name: string;
  arguments?: Record<string, unknown>;
  reason?: string;
  tainted?: boolean;
  preview?: ActionPreview;
  created_at_ms: number;
}

export interface PendingActionItem extends PendingActionView {
  bot_id: string;
  bot_name: string;
  bot_avatar?: string;
}

export interface QueuedInboxView {
  inbox_id: string;
  prompt: string;
  created_at_ms: number;
}

export interface ReminderView {
  inbox_id: string;
  note: string;
  deliver_at_ms: number;
  promise_to?: string;
  created_at_ms: number;
}

export type BackgroundTaskKind = 'runner_tool' | 'vcoder';
export type BackgroundTaskStatus = 'running' | 'done' | 'failed' | 'unknown' | 'cancelled';

export interface BackgroundTaskView {
  handle: string;
  session_id: string;
  kind: BackgroundTaskKind;
  title: string;
  remote_id?: string;
  status: BackgroundTaskStatus;
  cancel_requested?: boolean;
  result?: string;
  started_at_ms: number;
  ended_at_ms?: number;
}

export type ActivityPhase =
  | 'working'
  | 'waiting_approval'
  | 'waiting_question'
  | 'waiting_takeover'
  | 'idle';

export interface InflightActivity {
  turn_id: string;
  step?: string;
  phase: ActivityPhase;
}

export interface StreamingMessage {
  message_id: string;
  text: string;
}

export interface Inflight {
  turn_id: string;
  activity?: InflightActivity;
  streaming_message?: StreamingMessage;
}

export interface SessionHistoryResult {
  session: SessionView;
  messages: ChatMessageView[];
  last_seq: number;
  pending_actions: PendingActionView[];
  queue: QueuedInboxView[];
  reminders: ReminderView[];
  notes: string;
  notes_version: number;
  tasks: BackgroundTaskView[];
  inflight?: Inflight;
}

export interface ContentBlockView {
  type: 'text' | 'tool_use' | 'tool_result';
  text?: string;
  tool_call_id?: string;
  tool_name?: string;
  input?: unknown;
  content?: string;
  is_error?: boolean;
}

export interface StreamEntryView {
  seq: number;
  turn_id?: string;
  role: 'user' | 'assistant' | 'system';
  kind: 'inbox' | 'assistant' | 'tool_result' | 'system';
  blocks: ContentBlockView[];
  thinking?: string;
  created_at_ms: number;
}

export interface SessionStreamResult {
  entries: StreamEntryView[];
  tasks: BackgroundTaskView[];
  window_start_seq: number;
}

/** A desktop takeover lease (C2 §3.1b), the result of takeover.acquire. */
export interface TakeoverLeaseView {
  bot_id: string;
  conn_id: string;
  target_url?: string;
  active: boolean;
  taken_at_ms: number;
  last_touch_ms: number;
  lease_until_ms: number;
}

export type DeviceGrant = 'never' | 'ask' | 'edit' | 'all';

export interface DeviceView {
  runner_id: string;
  name: string;
  hostname: string;
  os: string;
  arch: string;
  online: boolean;
  grant: DeviceGrant;
  allow_rules: string[];
  last_seen_ms: number;
}

// Params and results of the RPCs the golden vectors cover.

export interface TurnSubmitParams {
  session_id: string;
  prompt: string;
  attachments?: AttachmentInput[];
  client_message_id?: string;
}

export interface TurnSubmitResult {
  inbox_id: string;
  message_id: string;
  queued: true;
}

export type ApprovalDecision = 'allow_once' | 'allow_with_patch' | 'allow_always' | 'deny';

export interface ApprovalRespondParams {
  action_id: string;
  decision: ApprovalDecision;
  modified_arguments?: Record<string, unknown>;
  feedback?: string;
  remember_scope?: 'bot_authorization' | 'device_rule';
}

export interface QuestionRespondParams {
  action_id: string;
  answers: Record<string, string>;
  feedback?: string;
}

export interface ActionRespondResult {
  ok: true;
  action_id: string;
  status: 'approved' | 'denied' | 'answered';
}

export interface TakeoverReleaseParams {
  bot_id: string;
  conn_id: string;
  note?: string;
}

export interface DeviceSetGrantParams {
  runner_id: string;
  grant: DeviceGrant;
  name?: string;
}

export interface DeviceSetGrantResult {
  device: DeviceView;
}

// ── session.event (C2 §4) ────────────────────────────────────────────────────

export interface SessionEventFrame<K extends string = string, P = unknown> {
  session_id: string;
  turn_id: string;
  seq: number;
  timestamp_ms: number;
  kind: K;
  payload: P;
}

export interface MessageDeltaPayload {
  message_id: string;
  delta: string;
}

export interface MessagePayload {
  id: string;
  inbox_id?: string;
  direction: 'in' | 'out';
  peer: string;
  peer_name?: string;
  text: string;
  attachments?: AttachmentView[];
  created_at_ms: number;
}

export interface ActivityPayload {
  turn_id: string;
  step?: string;
  phase: ActivityPhase;
}

export interface TurnStartedPayload {
  turn_id: string;
}

export interface TurnCompletedPayload {
  turn_id: string;
  spoke: boolean;
  usage?: { input_tokens: number; output_tokens: number; cache_read_tokens?: number };
}

export interface TurnCancelledPayload {
  turn_id: string;
  reason: string;
}

export interface TurnFailedPayload {
  turn_id: string;
  code?: string;
  error: string;
  retry_after_ms?: number;
}

export interface ApprovalResolvedPayload {
  action_id: string;
  tool_call_id: string;
  decision: string;
  via: 'desktop' | 'feishu' | 'system';
}

export interface QuestionRequestedPayload {
  action_id: string;
  kind: 'question';
  tool_call_id: string;
  questions: QuestionSpec[];
  created_at_ms: number;
}

export interface QuestionAnsweredPayload {
  action_id: string;
  tool_call_id: string;
  answers?: Record<string, string>;
  decision?: 'answered' | 'expired';
  via: string;
}

export interface TakeoverRequestedPayload {
  action_id: string;
  kind: 'takeover';
  tool_call_id: string;
  bot_id: string;
  reason: string;
  url?: string;
  created_at_ms: number;
}

export interface TakeoverResolvedPayload {
  action_id: string;
  tool_call_id: string;
  bot_id: string;
  decision: 'released' | 'expired';
  via: string;
}

export interface DesktopTakeoverPayload {
  bot_id: string;
  conn_id?: string;
  reason?: string;
}

export interface InboxUpdatedPayload {
  inbox_id: string;
  prompt: string;
}

export interface MessagesCancelledPayload {
  inbox_ids: string[];
}

export interface NotesUpdatedPayload {
  notes_version: number;
  reason: 'tool' | 'window';
}

export interface TaskStartedPayload {
  handle: string;
  kind: BackgroundTaskKind;
  title: string;
  tool_call_id?: string;
  remote_id?: string;
}

export interface TaskFinishedPayload {
  handle: string;
  kind: BackgroundTaskKind;
  title: string;
  status: Exclude<BackgroundTaskStatus, 'running'>;
}

export interface DeliverableAddedPayload {
  deliverable_id: string;
  kind: 'file' | 'link' | 'pr';
  name: string;
  target_ref: string;
  note?: string;
}

export interface MachineWokenPayload {
  runner_id: string;
}

export interface MemoryChangedPayload {
  bot_id?: string;
  scope?: string;
}

/** Payload of every session.event kind the chat view consumes. */
export interface C2EventPayloads {
  message_delta: MessageDeltaPayload;
  message: MessagePayload;
  activity: ActivityPayload;
  turn_started: TurnStartedPayload;
  turn_completed: TurnCompletedPayload;
  turn_cancelled: TurnCancelledPayload;
  turn_failed: TurnFailedPayload;
  approval_requested: PendingActionView;
  approval_resolved: ApprovalResolvedPayload;
  question_requested: QuestionRequestedPayload;
  question_answered: QuestionAnsweredPayload;
  takeover_requested: TakeoverRequestedPayload;
  takeover_resolved: TakeoverResolvedPayload;
  desktop_taken: DesktopTakeoverPayload;
  desktop_released: DesktopTakeoverPayload;
  inbox_updated: InboxUpdatedPayload;
  messages_cancelled: MessagesCancelledPayload;
  reminder_set: ReminderView;
  notes_updated: NotesUpdatedPayload;
  task_started: TaskStartedPayload;
  task_finished: TaskFinishedPayload;
  deliverable_added: DeliverableAddedPayload;
  machine_woken: MachineWokenPayload;
  memory_changed: MemoryChangedPayload;
}

export type C2EventKind = keyof C2EventPayloads;

/** Stream-detail kinds: the chat view ignores them; the expanded stream view shows them. */
export const STREAM_DETAIL_KINDS = [
  'thinking_delta',
  'thought',
  'tool_started',
  'tool_stream',
  'tool_finished',
  'model_retry',
] as const;

export type C2Event = {
  [K in C2EventKind]: SessionEventFrame<K, C2EventPayloads[K]>;
}[C2EventKind];

export function isStreamDetailKind(kind: string): boolean {
  return (STREAM_DETAIL_KINDS as readonly string[]).includes(kind);
}

// ── Shapes (compile-time tied to the interfaces; checked against golden) ────

type Req = 'req';
type Opt = 'opt';
/** A field: required or optional, optionally with the shape of its object / array items. */
export type FieldSpec = Req | Opt | readonly [Req | Opt, ShapeSpec];
export type ShapeSpec = { readonly [key: string]: FieldSpec };

type Flag<T, K extends keyof T> = undefined extends T[K] ? Opt : Req;
type Elem<V> = V extends readonly (infer E)[] ? E : V;
/** Exactly the keys of T, each marked with T's optionality. */
export type Shape<T> = {
  readonly [K in keyof Required<T>]: Flag<T, K> | readonly [Flag<T, K>, Shape<NonNullable<Elem<T[K]>>>];
};

const attachmentView: Shape<AttachmentView> = {
  kind: 'req', name: 'req', path: 'opt', deliverable_id: 'opt', url: 'opt', mime_type: 'opt', size_bytes: 'opt',
};
const attachmentInput: Shape<AttachmentInput> = {
  kind: 'opt', name: 'opt', path: 'opt', deliverable_id: 'opt', url: 'opt', mime_type: 'opt', size_bytes: 'opt',
};
const questionSpec: Shape<QuestionSpec> = {
  id: 'req', question: 'req', input_type: 'opt',
  options: ['opt', { label: 'req', value: 'opt', description: 'opt', recommended: 'opt' }],
  placeholder: 'opt', required: 'opt',
};
const actionPreview: Shape<ActionPreview> = {
  kind: 'opt', server_name: 'opt', tool_name: 'opt', description: 'opt', app_id: 'opt',
  slug: 'opt', title: 'opt', auth_type: 'opt', endpoint_url: 'opt', token_hint: 'opt', needs_user_client: 'opt',
  bot_id: 'opt', code: 'opt', instruction: 'opt', expires_in_min: 'opt',
  can_remember: 'opt', device_revision: 'opt', device_runner_id: 'opt', device_name: 'opt', questions: ['opt', questionSpec], target_url: 'opt',
};
const sessionView: Shape<SessionView> = {
  session_id: 'req', bot_id: 'req', runner_id: 'req', turn_status: 'req', active_turn_id: 'opt',
  notes_version: 'req', created_at_ms: 'req', updated_at_ms: 'req',
};
const pendingActionView: Shape<PendingActionView> = {
  action_id: 'req', kind: 'req', session_id: 'req', turn_id: 'opt', tool_call_id: 'req', tool_name: 'req',
  arguments: 'opt', reason: 'opt', tainted: 'opt', preview: ['opt', actionPreview], created_at_ms: 'req',
};
const deviceView: Shape<DeviceView> = {
  runner_id: 'req', name: 'req', hostname: 'req', os: 'req', arch: 'req', online: 'req', grant: 'req',
  allow_rules: 'req', last_seen_ms: 'req',
};
const backgroundTaskView: Shape<BackgroundTaskView> = {
  handle: 'req', session_id: 'req', kind: 'req', title: 'req', remote_id: 'opt', status: 'req',
  result: 'opt', cancel_requested: 'opt', started_at_ms: 'req', ended_at_ms: 'opt',
};

export const C2_SHAPES = {
  // Request shapes omit the parameters that travel in the URL path.
  rest: {
    'turn.submit': {
      params: { prompt: 'req', attachments: ['opt', attachmentInput], client_message_id: 'opt' } satisfies Shape<Omit<TurnSubmitParams, 'session_id'>>,
      result: { inbox_id: 'req', message_id: 'req', queued: 'req' } satisfies Shape<TurnSubmitResult>,
    },
    'session.history': {
      result: {
        session: ['req', sessionView],
        messages: ['req', {
          id: 'req', session_id: 'req', direction: 'req', peer: 'req', peer_name: 'opt', text: 'req',
          attachments: ['opt', attachmentView], created_at_ms: 'req',
        } satisfies Shape<ChatMessageView>],
        last_seq: 'req',
        pending_actions: ['req', pendingActionView],
        queue: ['req', { inbox_id: 'req', prompt: 'req', created_at_ms: 'req' } satisfies Shape<QueuedInboxView>],
        reminders: ['req', { inbox_id: 'req', note: 'req', deliver_at_ms: 'req', promise_to: 'opt', created_at_ms: 'req' } satisfies Shape<ReminderView>],
        notes: 'req',
        notes_version: 'req',
        tasks: ['req', backgroundTaskView],
        inflight: ['opt', {
          turn_id: 'req',
          activity: ['opt', { turn_id: 'req', step: 'opt', phase: 'req' }],
          streaming_message: ['opt', { message_id: 'req', text: 'req' }],
        } satisfies Shape<Inflight>],
      } satisfies Shape<SessionHistoryResult>,
    },
    'session.stream': {
      result: {
        entries: ['req', {
          seq: 'req', turn_id: 'opt', role: 'req', kind: 'req',
          blocks: ['req', {
            type: 'req', text: 'opt', tool_call_id: 'opt', tool_name: 'opt', input: 'opt', content: 'opt', is_error: 'opt',
          } satisfies Shape<ContentBlockView>],
          thinking: 'opt', created_at_ms: 'req',
        } satisfies Shape<StreamEntryView>],
        tasks: ['req', backgroundTaskView],
        window_start_seq: 'req',
      } satisfies Shape<SessionStreamResult>,
    },
    'device.set_grant': {
      params: { grant: 'req', name: 'opt' } satisfies Shape<Omit<DeviceSetGrantParams, 'runner_id'>>,
      result: { device: ['req', deviceView] } satisfies Shape<DeviceSetGrantResult>,
    },
    'approval.respond': {
      params: { decision: 'req', modified_arguments: 'opt', feedback: 'opt', remember_scope: 'opt' } satisfies Shape<Omit<ApprovalRespondParams, 'action_id'>>,
    },
    'question.respond': {
      params: { answers: 'req', feedback: 'opt' } satisfies Shape<Omit<QuestionRespondParams, 'action_id'>>,
    },
    'takeover.release': {
      params: { conn_id: 'req', note: 'opt' } satisfies Shape<Omit<TakeoverReleaseParams, 'bot_id'>>,
    },
    'takeover.acquire': {
      result: {
        bot_id: 'req', conn_id: 'req', target_url: 'opt', active: 'req', taken_at_ms: 'req', last_touch_ms: 'req', lease_until_ms: 'req',
      } satisfies Shape<TakeoverLeaseView>,
    },
  },
  events: {
    message_delta: { message_id: 'req', delta: 'req' } satisfies Shape<MessageDeltaPayload>,
    message: {
      id: 'req', inbox_id: 'opt', direction: 'req', peer: 'req', peer_name: 'opt', text: 'req',
      attachments: ['opt', attachmentView], created_at_ms: 'req',
    } satisfies Shape<MessagePayload>,
    activity: { turn_id: 'req', step: 'opt', phase: 'req' } satisfies Shape<ActivityPayload>,
    question_requested: {
      action_id: 'req', kind: 'req', tool_call_id: 'req', questions: ['req', questionSpec], created_at_ms: 'req',
    } satisfies Shape<QuestionRequestedPayload>,
    takeover_requested: {
      action_id: 'req', kind: 'req', tool_call_id: 'req', bot_id: 'req', reason: 'req', url: 'opt', created_at_ms: 'req',
    } satisfies Shape<TakeoverRequestedPayload>,
    task_started: {
      handle: 'req', kind: 'req', title: 'req', tool_call_id: 'opt', remote_id: 'opt',
    } satisfies Shape<TaskStartedPayload>,
    approval_requested: pendingActionView,
  },
} as const;

/** Lists the ways value departs from shape (unknown keys, missing required keys). */
export function shapeErrors(value: unknown, shape: ShapeSpec, path = '$'): string[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return [`${path}: expected an object`];
  }
  const obj = value as Record<string, unknown>;
  const errs: string[] = [];
  for (const key of Object.keys(obj)) {
    if (!(key in shape)) errs.push(`${path}.${key}: not in the contract`);
  }
  for (const [key, spec] of Object.entries(shape)) {
    const flag = typeof spec === 'string' ? spec : spec[0];
    const v = obj[key];
    if (v === undefined) {
      if (flag === 'req') errs.push(`${path}.${key}: required`);
      continue;
    }
    if (typeof spec === 'string') continue;
    const nested = spec[1];
    if (Array.isArray(v)) v.forEach((item, i) => errs.push(...shapeErrors(item, nested, `${path}.${key}[${i}]`)));
    else errs.push(...shapeErrors(v, nested, `${path}.${key}`));
  }
  return errs;
}
