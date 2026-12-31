/**
 * Pure pieces of the C2 main chat: history → bubbles, the employee's inbox as
 * seen by this client (local echo + queue rows), pending-action cards and
 * answer encoding. No React / DOM here, so node:test runs it directly.
 *
 * The main chat shows only what the employee and the user said to each other
 * (`peer === "user"`), a one-line activity status and the pending actions;
 * tool calls and thinking are stream detail for the expanded view.
 */
import type {
  ActionPreview,
  ActivityPayload,
  ApprovalRespondParams,
  AttachmentView,
  ChatMessageView,
  InflightActivity,
  MessagePayload,
  PendingActionView,
  QuestionSpec,
  QueuedInboxView,
  TakeoverRequestedPayload,
  TurnFailedPayload,
  TurnSubmitResult,
} from '../transport/c2.ts';
import type { AppConnectRequest, ChatMessageEvent, ConfirmationType, HistoryChatMessage, UserQuestion } from '@vbot/shared';
import I18n from '@vbot/ui/i18n/index.ts';

/** The peer of the main chat; messages with other peers are colleague traffic. */
export const USER_PEER = 'user';

export function isMainChatMessage(message: Pick<ChatMessageView, 'peer'>): boolean {
  return message.peer === USER_PEER;
}

/** Markdown for a message's attachments, appended to its bubble. */
export function attachmentsMarkdown(attachments: readonly AttachmentView[] | undefined): string {
  if (!attachments || attachments.length === 0) return '';
  const lines = attachments.map((a) => {
    const name = a.name || a.path || a.url || (I18n.isZh() ? '附件' : 'Attachment');
    if (a.url && (a.kind === 'link' || !a.deliverable_id)) return `- 🔗 [${name}](${a.url})`;
    if (a.kind === 'deliverable') return `- 📎 ${name}${I18n.isZh() ? '（交付物）' : ' (deliverable)'}`;
    return a.path && a.path !== name ? `- 📎 ${name} \`${a.path}\`` : `- 📎 ${name}`;
  });
  return `\n\n${lines.join('\n')}`;
}

/** Text of a bubble: the message text plus its attachments. */
export function bubbleText(message: Pick<ChatMessageView, 'text' | 'attachments'>): string {
  return `${message.text}${attachmentsMarkdown(message.attachments)}`.trim();
}

function isoTime(ms: number | undefined): string {
  return new Date(typeof ms === 'number' && ms > 0 ? ms : Date.now()).toISOString();
}

/** `session.history` messages → chat bubbles: in → user, out → assistant; colleague traffic dropped. */
export function historyToChatMessages(messages: readonly ChatMessageView[]): HistoryChatMessage[] {
  return messages.filter(isMainChatMessage).map((m) => ({
    ...bubbleFromMessage(m),
    standalone: true,
  }));
}

/** Project live and replayed messages identically. Keep a text fallback when
 * there is neither a workspace file nor a deliverable to open. */
export function bubbleFromMessage(message: MessagePayload): ChatMessageEvent['message'] {
  const deliverables: NonNullable<HistoryChatMessage['deliverables']> = [];
  const files: NonNullable<ChatMessageEvent['message']['attachments']> = [];
  const attachments = message.attachments?.filter((item) => {
    if ((item.kind === 'file' && (item.path || item.deliverable_id)) ||
        (message.direction === 'in' && item.kind === 'deliverable' && item.deliverable_id)) {
      files.push({
        type: item.mime_type?.startsWith('image/') ? 'image' : 'file',
        name: item.name || item.path?.split('/').pop() || (I18n.isZh() ? '附件' : 'Attachment'),
        path: item.path,
        mimeType: item.mime_type,
        sizeBytes: item.size_bytes,
        deliverableId: item.deliverable_id,
      });
      return false;
    }
    if (message.direction !== 'out' || item.kind !== 'deliverable' || !item.deliverable_id) return true;
    deliverables.push({
      kind: 'deliverable',
      deliverable_id: item.deliverable_id,
      name: item.name || item.path || (I18n.isZh() ? '交付物' : 'Deliverable'),
      mime_type: item.mime_type,
      size_bytes: item.size_bytes,
    });
    return false;
  });
  return {
    id: message.id,
    role: message.direction === 'in' ? 'user' : 'assistant',
    content: bubbleText({ text: message.text, attachments }),
    timestamp: isoTime(message.created_at_ms),
    ...(files.length ? { attachments: files } : {}),
    ...(deliverables.length ? { deliverables } : {}),
  };
}

// ── The employee's inbox as seen by this client ─────────────────────────────

/** A row of the queued-messages strip. `id` is the local id for this client's own sends. */
export interface QueueRow {
  id: string;
  inboxId?: string;
  text: string;
}

interface LocalSubmit {
  localId: string;
  prompt: string;
  queued: boolean;
  inboxId?: string;
  messageId?: string;
}

export type InboundUserMessage =
  /** This client's own send: its bubble (`localId`) is already shown unless it was queued. */
  | { kind: 'local'; localId: string; wasQueued: boolean }
  /** From another entry point (or a reload); `dequeuedRowId` is the queue row it leaves. */
  | { kind: 'remote'; dequeuedRowId?: string };

/**
 * One session's inbox from this client's view: its own sends awaiting their
 * `message` echo, and the queue rows (unclaimed user messages). A send is
 * matched to its echo by the ids `turn.submit` answered with, or — while that
 * answer is still in flight — by its prompt.
 */
export class SessionInbox {
  private submits: LocalSubmit[] = [];
  private queueRows: QueueRow[] = [];

  rows(): readonly QueueRow[] {
    return this.queueRows;
  }

  /** Records a send; a send made while the employee is busy also shows as a queue row. */
  submit(localId: string, prompt: string, queued: boolean): void {
    this.submits.push({ localId, prompt, queued });
    if (queued && !this.queueRows.some((r) => r.id === localId)) {
      this.queueRows.push({ id: localId, text: prompt });
    }
  }

  /** `turn.submit` answered. Returns false when the send was already echoed. */
  accepted(localId: string, result: Pick<TurnSubmitResult, 'inbox_id' | 'message_id'>): boolean {
    const row = this.queueRows.find((r) => r.id === localId);
    if (row) row.inboxId = result.inbox_id;
    const send = this.submits.find((s) => s.localId === localId);
    if (!send) return false;
    send.inboxId = result.inbox_id;
    send.messageId = result.message_id;
    return true;
  }

  /** `turn.submit` failed: forget the send and its row. */
  rejected(localId: string): void {
    this.submits = this.submits.filter((s) => s.localId !== localId);
    this.queueRows = this.queueRows.filter((r) => r.id !== localId);
  }

  /** Replaces the rows with the history snapshot, keeping this client's ids for its own sends. */
  restore(queue: readonly QueuedInboxView[]): void {
    this.queueRows = queue.map((q) => {
      const own = this.submits.find((s) => s.inboxId === q.inbox_id);
      return { id: own?.localId ?? q.inbox_id, inboxId: q.inbox_id, text: q.prompt };
    });
  }

  /** A `message` with direction "in" from the user: which bubble it is. */
  inboundUser(message: Pick<MessagePayload, 'id' | 'inbox_id' | 'text'>): InboundUserMessage {
    const index = this.submits.findIndex((s) =>
      (s.messageId !== undefined && s.messageId === message.id)
      || (message.inbox_id !== undefined && s.inboxId === message.inbox_id)
      || (s.inboxId === undefined && s.prompt === message.text));
    if (index >= 0) {
      const [send] = this.submits.splice(index, 1);
      this.queueRows = this.queueRows.filter((r) => r.id !== send.localId);
      return { kind: 'local', localId: send.localId, wasQueued: send.queued };
    }
    const row = message.inbox_id ? this.queueRows.find((r) => r.inboxId === message.inbox_id) : undefined;
    if (row) this.queueRows = this.queueRows.filter((r) => r !== row);
    return { kind: 'remote', ...(row ? { dequeuedRowId: row.id } : {}) };
  }

  /**
   * `inbox_updated`: a queued message's text, or a message queued elsewhere.
   * Returns whether the rows changed. A send of this client that is not shown
   * as a row (sent while the employee was idle) stays a bubble only.
   */
  inboxUpdated(inboxId: string, prompt: string): boolean {
    const row = this.queueRows.find((r) => r.inboxId === inboxId);
    if (row) {
      if (row.text === prompt) return false;
      row.text = prompt;
      return true;
    }
    const own = this.submits.find((s) => s.inboxId === inboxId || (s.inboxId === undefined && s.prompt === prompt));
    if (own) {
      own.inboxId = inboxId;
      const ownRow = this.queueRows.find((r) => r.id === own.localId);
      if (ownRow) ownRow.inboxId = inboxId;
      return false;
    }
    this.queueRows.push({ id: inboxId, inboxId, text: prompt });
    return true;
  }

  /** `messages_cancelled`: drops the rows and sends of those inbox ids. */
  cancelled(inboxIds: readonly string[]): boolean {
    const ids = new Set(inboxIds);
    const before = this.queueRows.length;
    this.queueRows = this.queueRows.filter((r) => !r.inboxId || !ids.has(r.inboxId));
    this.submits = this.submits.filter((s) => !s.inboxId || !ids.has(s.inboxId));
    return this.queueRows.length !== before;
  }

  inboxIdOf(rowId: string): string | undefined {
    return this.queueRows.find((r) => r.id === rowId)?.inboxId;
  }

  removeRow(rowId: string): QueueRow | undefined {
    const row = this.queueRows.find((r) => r.id === rowId);
    if (row) {
      this.queueRows = this.queueRows.filter((r) => r !== row);
      this.submits = this.submits.filter((s) => s.localId !== rowId);
    }
    return row;
  }

  updateRow(rowId: string, text: string): void {
    const row = this.queueRows.find((r) => r.id === rowId);
    if (row) row.text = text;
  }

  clearRows(): void {
    const ids = new Set(this.queueRows.map((r) => r.id));
    this.queueRows = [];
    this.submits = this.submits.filter((s) => !ids.has(s.localId));
  }
}

// ── Pending actions ─────────────────────────────────────────────────────────

/** QuestionSpec → the UI question (answers keyed by `id`, widget by `inputType`). */
export function questionSpecToUserQuestion(spec: QuestionSpec): UserQuestion {
  return {
    id: spec.id,
    question: spec.question,
    ...(spec.input_type ? { inputType: spec.input_type } : {}),
    multiSelect: spec.input_type === 'multi_select',
    ...(spec.required !== undefined ? { required: spec.required } : {}),
    ...(spec.placeholder ? { placeholder: spec.placeholder } : {}),
    options: (spec.options ?? []).map((o) => ({
      label: o.label,
      ...(o.value !== undefined ? { value: o.value } : {}),
      ...(o.description ? { description: o.description } : {}),
      ...(o.recommended ? { recommended: true } : {}),
    })),
  };
}

/** The questions of a pending question action (the event carries them, history has them in the preview). */
export function questionsOf(action: Pick<PendingActionView, 'preview'> & { questions?: QuestionSpec[] }): QuestionSpec[] {
  return action.questions ?? action.preview?.questions ?? [];
}

function confirmationTypeFor(toolName: string, preview: ActionPreview | undefined): ConfirmationType {
  if (preview?.kind === 'mcp_call' || toolName.startsWith('mcp__')) return 'mcp';
  switch (toolName) {
    case 'Bash':
    case 'bash':
    case 'local__bash':
    case 'bash.exec':
      return 'bash';
    case 'Write':
    case 'Edit':
    case 'local__write':
    case 'local__edit':
    case 'fs.write':
    case 'fs.edit':
      return 'file_write';
    default:
      return 'dangerous';
  }
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v : undefined;
}

export type OnboardingSetupKind =
  | 'channel_connect'
  | 'channel_pair'
  | 'feishu_connect'
  | 'feishu_pair'
  | 'app_connect'
  | 'app_grant';

/** Classifies built-in onboarding / setup prompts that must render as dedicated setup cards instead of permission approvals. */
export function onboardingSetupKind(
  action: Pick<PendingActionView, 'kind' | 'tool_name' | 'preview'> | null | undefined,
): OnboardingSetupKind | null {
  if (!action || action.kind !== 'approval') return null;
  const kind = action.preview?.kind;
  if (
    kind === 'channel_connect' ||
    kind === 'channel_pair' ||
    kind === 'feishu_connect' ||
    kind === 'feishu_pair' ||
    kind === 'app_connect' ||
    kind === 'app_grant'
  ) {
    return kind;
  }
  switch (action.tool_name) {
    case 'channel_connect':
      return 'channel_connect';
    case 'channel_pair':
      return 'channel_pair';
    case 'request_feishu_connect':
      return 'feishu_connect';
    case 'request_feishu_pair_code':
      return 'feishu_pair';
    case 'app_connect':
      return 'app_connect';
    case 'app_grant':
      return 'app_grant';
    default:
      return null;
  }
}

/** Extracts the Feishu pairing code from preview.code, or falls back to instruction / reason text. */
export function extractFeishuPairCode(action: Pick<PendingActionView, 'preview' | 'reason'>): string {
  const fromPreview = str(action.preview?.code);
  if (fromPreview) return fromPreview;
  const sources = [action.preview?.instruction, action.reason];
  for (const text of sources) {
    if (!text) continue;
    const m = text.match(/绑定\s+([A-Za-z0-9_-]{4,16})/) ?? text.match(/配对码[：:]\s*([A-Za-z0-9_-]{4,16})/);
    if (m?.[1]) return m[1];
  }
  return '';
}

function appAuthType(raw: string | undefined): AppConnectRequest['authType'] {
  return raw === 'oauth' || raw === 'none' || raw === 'token' ? raw : 'token';
}

export interface ConfirmationRequestData {
  confirmationType: ConfirmationType;
  summary: string;
  details: {
    command?: string;
    filePath?: string;
    riskLevel?: 'low' | 'medium' | 'high';
    tainted?: boolean;
    mcpCall?: { serverName: string; toolName: string; description?: string };
    appConnect?: AppConnectRequest;
    question?: string;
    questions?: UserQuestion[];
  };
}

/** The card of a pending approval or question action. Takeovers are not cards here. */
export function confirmationFor(action: PendingActionView & { questions?: QuestionSpec[] }): ConfirmationRequestData {
  if (action.kind === 'question') {
    const questions = questionsOf(action).map(questionSpecToUserQuestion);
    const first = questions[0]?.question ?? action.reason ?? (I18n.isZh() ? '请回答以下问题以继续' : 'Answer the following questions to continue');
    return { confirmationType: 'user_question', summary: first, details: { question: first, questions } };
  }
  const preview = action.preview;
  const args = action.arguments ?? {};
  const command = str(args.command);
  const toolName = preview?.tool_name ?? action.tool_name;
  const deviceLine = preview?.kind === 'device_call'
    ? (I18n.isZh()
      ? `在「${preview.device_name || preview.device_runner_id || '我的电脑'}」上执行 ${toolName}`
      : `Run ${toolName} on "${preview.device_name || preview.device_runner_id || 'My computer'}"`)
    : undefined;
  const summary = deviceLine || action.reason || preview?.description || (I18n.isZh() ? `批准执行 ${toolName}` : `Approve running ${toolName}`);
  return {
    confirmationType: confirmationTypeFor(action.tool_name, preview),
    summary,
    details: {
      ...(command ? { command } : {}),
      ...(str(args.file_path) ?? str(args.path) ? { filePath: str(args.file_path) ?? str(args.path) } : {}),
      riskLevel: command ? 'medium' : 'low',
      ...(action.tainted ? { tainted: true } : {}),
      ...(preview?.kind === 'mcp_call' && preview.server_name && preview.tool_name
        ? {
            mcpCall: {
              serverName: preview.server_name,
              toolName: preview.tool_name,
              ...(preview.description ? { description: preview.description } : {}),
            },
          }
        : {}),
      ...(preview?.kind === 'app_connect' && (preview.slug || preview.app_id || str(args.app))
        ? {
            appConnect: {
              slug: preview.slug || str(args.app) || preview.app_id || '',
              title: preview.title || preview.slug || str(args.app) || preview.app_id || '',
              authType: appAuthType(preview.auth_type),
              ...(preview.description ? { description: preview.description } : {}),
              ...(preview.endpoint_url ? { endpointUrl: preview.endpoint_url } : {}),
              ...(preview.token_hint ? { tokenHint: preview.token_hint } : {}),
              ...(preview.token_create_url ? { tokenCreateUrl: preview.token_create_url } : {}),
              ...(preview.endpoint_ready !== undefined ? { endpointReady: preview.endpoint_ready } : {}),
              ...(preview.auth_ready !== undefined ? { authReady: preview.auth_ready } : {}),
              ...(preview.supports_device_flow ? { supportsDeviceFlow: true } : {}),
              ...(preview.needs_user_client ? { needsUserClient: true } : {}),
            },
          }
        : {}),
    },
  };
}

/** A takeover the employee waits on; completed only by `takeover.release`. */
export interface TakeoverCard {
  actionId: string;
  toolCallId: string;
  botId: string;
  reason: string;
  url?: string;
  createdAtMs: number;
}

export function takeoverFromEvent(p: TakeoverRequestedPayload): TakeoverCard {
  return {
    actionId: p.action_id,
    toolCallId: p.tool_call_id,
    botId: p.bot_id,
    reason: p.reason,
    ...(p.url ? { url: p.url } : {}),
    createdAtMs: p.created_at_ms,
  };
}

/** A takeover from `session.history` pending_actions (the bot is the session's). */
export function takeoverFromPending(action: PendingActionView, botId: string): TakeoverCard {
  const url = action.preview?.target_url;
  return {
    actionId: action.action_id,
    toolCallId: action.tool_call_id,
    botId,
    reason: action.reason || action.preview?.description || (I18n.isZh() ? '需要你接管云电脑完成操作' : 'Your help is needed to take over the cloud computer'),
    ...(url ? { url } : {}),
    createdAtMs: action.created_at_ms,
  };
}

// ── Answers ─────────────────────────────────────────────────────────────────

/** What the approval card chose (`confirmTool` options of @vbot/ui). */
export interface ConfirmChoice {
  remember?: string;
  trustAlways?: boolean;
  alwaysAllowTool?: boolean;
  trust?: { duration?: string };
}

/** Session-only choices must never create a permanent grant. */
export function approvalDecision(
  confirmed: boolean,
  choice: ConfirmChoice | undefined,
  preview?: ActionPreview,
): Pick<ApprovalRespondParams, 'decision' | 'remember_scope'> {
  if (!confirmed) return { decision: 'deny' };
  const always = choice?.alwaysAllowTool || choice?.trustAlways
    || choice?.remember === 'global' || choice?.trust?.duration === 'persist';
  if (!always || preview?.can_remember === false) return { decision: 'allow_once' };
  if (preview?.kind === 'device_call') return { decision: 'allow_always', remember_scope: 'device_rule' };
  if (preview?.kind === 'mcp_call') return { decision: 'allow_always', remember_scope: 'bot_authorization' };
  return { decision: 'allow_once' };
}

/**
 * The `question.respond` answers of a card answer. The card sends a JSON object
 * keyed by question id with encoded values (see @vbot/ui encodeQuestionAnswer);
 * the composer's answer strip sends the plain text of the single question.
 */
export function questionAnswers(raw: string, questions: readonly QuestionSpec[]): Record<string, string> {
  const text = raw.trim();
  if (!text) return {};
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        const out: Record<string, string> = {};
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (value === undefined || value === null) continue;
          out[key] = typeof value === 'string'
            ? value
            : Array.isArray(value) ? JSON.stringify(value.map(String)) : String(value);
        }
        return out;
      }
    } catch {
      // plain text that happens to start with "{"
    }
  }
  return { [questions[0]?.id ?? 'answer']: raw };
}

// ── Streamed drafts ─────────────────────────────────────────────────────────

/**
 * Drafts of one session shown from `message_delta` that their `message` has
 * not closed yet. A draft still open when its turn ends never gets its message
 * (the send failed) and is dropped (C2 §4).
 */
export class OpenDrafts {
  private ids = new Set<string>();

  opened(messageId: string): void {
    this.ids.add(messageId);
  }

  closed(messageId: string): void {
    this.ids.delete(messageId);
  }

  /** The turn ended: returns the drafts to drop. */
  turnEnded(): string[] {
    const out = [...this.ids];
    this.ids.clear();
    return out;
  }

  /** History was reloaded: only its in-flight draft (if any) is open. */
  reset(messageIds: readonly string[] = []): void {
    this.ids = new Set(messageIds);
  }
}

// ── Status line ─────────────────────────────────────────────────────────────

/** One-line status of the employee, or null when idle. */
export function activityText(activity: Pick<ActivityPayload, 'phase' | 'step'> | InflightActivity | null | undefined): string | null {
  if (!activity) return null;
  const step = activity.step?.trim();
  switch (activity.phase) {
    case 'working':
      return step || (I18n.isZh() ? '正在工作…' : 'Working…');
    case 'waiting_approval':
      return step || (I18n.isZh() ? '等待你审批' : 'Waiting for your approval');
    case 'waiting_question':
      return step || (I18n.isZh() ? '等待你回答问题' : 'Waiting for your answer');
    case 'waiting_takeover':
      return step || (I18n.isZh() ? '等待你接管云电脑' : 'Waiting for you to take over the cloud computer');
    case 'idle':
      return null;
  }
}

/** Backoff is shared by several failures. Only an explicit code identifies a rate limit. */
export function turnFailedCode(code: TurnFailedPayload['code']) {
  return code === 'RATE_LIMITED' || code === 'NETWORK_BLOCKED' ? code : 'MODEL_ERROR';
}

/** The server schedules retries. Never promise a retry for a terminal failure. */
export function turnFailedText(p: Pick<TurnFailedPayload, 'code' | 'error' | 'retry_after_ms'>): string {
  const base = p.error?.trim() || (I18n.isZh() ? '这一步执行失败了' : 'This step failed');
  if (p.code === 'NETWORK_BLOCKED' || p.code === 'retry_exhausted') return base;
  if (typeof p.retry_after_ms === 'number' && p.retry_after_ms > 0) {
    const seconds = Math.ceil(p.retry_after_ms / 1000);
    const zh = I18n.isZh();
    const wait = seconds < 60 ? `${seconds} ${zh ? '秒' : 'sec'}` : `${Math.round(seconds / 60)} ${zh ? '分钟' : 'min'}`;
    return zh ? `${base}（约 ${wait}后自动重试）` : `${base} (retrying automatically in about ${wait})`;
  }
  return base;
}
