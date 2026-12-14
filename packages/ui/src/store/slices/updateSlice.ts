import type { SliceCreator, UpdateSlice, ToolCall, Task, SubagentRunUpdate, ErrorUpdate } from './types';
import type { ConfirmationType } from '@vbot/shared';
import { mutateMessages, createSessionState, migratePreSessionState, queueTextUpdate, flushTextBuffer, cleanupAllTextBuffers, queueThoughtUpdate, flushThoughtBuffer, cleanupAllThoughtBuffers, debugSessionTrace } from './helpers';
import type { AppState } from './types';
import type { ChatMessage } from '../../types';
import { admitEventGeneration, resetSessionGenerations } from '../sessionGenerations';
import { stripEditorContext } from '../../utils/sanitizeTitle';


const STREAM_ACTIVITY_THROTTLE_MS = 1000;
const lastStreamActivityUpdateBySession = new Map<string, number>();

/**
 * Runtime event types that prove a turn is actually in flight for the session.
 *
 * `sessionStatus: 'active'` is consumed as "this session is running" (it drives
 * isLoading when switching sessions, and protects live messages from being
 * clobbered by a history payload), so it must not be set by events that also
 * arrive while the session sits completely idle:
 *  - `session_bound` fires inside the host's `newSession()` — i.e. BEFORE the
 *    `currentSession` message — so marking it active made every brand-new chat
 *    open in a fake running state (spinner + Stop button on an empty session).
 *  - `context_detail` / `cost_detail` arrive from the 5s usage poll.
 *  - `slash_commands` / `skill_items` / `settings_changed` are config pushes.
 *  - `file_change` is re-emitted by accept/reject of a pending diff, which the
 *    user usually does after the turn already finished.
 *  - `context_compacted` also fires for a manual `/compact` on an idle session.
 *  - `idle_warning` and `state_change: 'idle'` mean the opposite of running.
 *
 * In-turn coverage does not suffer from excluding those: a real turn always
 * opens with `state_change: 'thinking'` (mapped from the SDK's `request_start`)
 * and carries deltas / tool events throughout.
 */
const RUNNING_EVENT_TYPES = new Set([
    'text_delta',
    'chat_message_delta',
    'thinking_delta',
    'tool_use',
    'tool_result',
    'token_usage',
    'permission_request',
    'confirmation_request',
    'mcp_call',
    'task_list',
    'subagent_run',
    'execution_summary',
    'team_update',
]);

/** An assistant placeholder nothing has been written to yet (Composer / delivery echo). */
function isEmptyAssistantDraft(msg: ChatMessage | undefined): boolean {
    return msg?.role === 'assistant' && !msg.isComplete && !msg.content
        && !msg.contentBlocks?.length && !msg.toolCalls?.length && !msg.thought && !msg.error;
}

/**
 * Index of the chat bubble `id`, creating it when absent. A trailing empty
 * assistant placeholder is adopted for an assistant bubble so the Composer's
 * "waiting" draft turns into the streamed reply instead of staying behind it.
 */
export function ensureChatBubble(messages: ChatMessage[], id: string, role: 'user' | 'assistant'): number {
    const existing = messages.findIndex((m) => m.id === id);
    if (existing >= 0) return existing;
    const lastIndex = messages.length - 1;
    if (role === 'assistant' && isEmptyAssistantDraft(messages[lastIndex])) {
        const draft = messages[lastIndex];
        messages[lastIndex] = { ...draft, id, renderKey: draft.renderKey ?? draft.id };
        return lastIndex;
    }
    if (role === 'user' && isEmptyAssistantDraft(messages[lastIndex])) {
        // A user bubble lands before the waiting draft, which stays last.
        messages.splice(lastIndex, 0, { id, role, content: '', isComplete: true });
        return lastIndex;
    }
    messages.push({ id, role, content: '', isComplete: role === 'user' });
    return messages.length - 1;
}

function hasToolCall(messages: readonly ChatMessage[], toolCallId: string): boolean {
    return messages.some((m) => m.toolCalls?.some((tc) => tc.id === toolCallId));
}

function marksSessionRunning(event: { type: string; state?: string }): boolean {
    if (event.type === 'state_change') return event.state !== 'idle';
    return RUNNING_EVENT_TYPES.has(event.type);
}

function shouldUpdateActivityForEvent(type: string, sessionId: string): boolean {
    if (type !== 'text_delta' && type !== 'thinking_delta') {
        return true;
    }
    const now = Date.now();
    const lastUpdate = lastStreamActivityUpdateBySession.get(sessionId) ?? 0;
    if (now - lastUpdate < STREAM_ACTIVITY_THROTTLE_MS) {
        return false;
    }
    lastStreamActivityUpdateBySession.set(sessionId, now);
    return true;
}

export const createUpdateSlice: SliceCreator<UpdateSlice> = (set, get) => ({
    handleRuntimeEvent: (event) => {
        const { type, sessionId } = event;
        // Instance isolation: drop events from a replaced session instance (and
        // unstamped events once the session is known to stamp generations).
        if (sessionId) {
            const verdict = admitEventGeneration(sessionId, event.generation);
            if (verdict.kind === 'drop') {
                if (debugSessionTrace) console.log(`[MSG-TRACE] drop ${type} (${verdict.reason}) for ${sessionId.slice(0, 8)}`);
                return;
            }
            if (verdict.kind === 'advance' && verdict.previous !== undefined) {
                // A newer instance replaced the session: prompts of the old one
                // can no longer be answered.
                const replacedBelow = event.generation!;
                set((prev) => {
                    const pendingApprovals = prev.pendingApprovals.filter((a) =>
                        !(a.sessionId === sessionId && a.generation !== undefined && a.generation < replacedBelow));
                    return pendingApprovals.length === prev.pendingApprovals.length ? {} : { pendingApprovals };
                });
            }
        }
        const state = get();
        const targetSessionId = sessionId ?? state.currentSessionId;
        if (!targetSessionId) return;

        let currentSessionId = state.currentSessionId;
        if (!currentSessionId && sessionId) {
            if (debugSessionTrace) console.log(
                `[MSG-TRACE] handleRuntimeEvent MIGRATION type=${type}`,
                `sessionId=${sessionId?.slice(0, 8)}`,
                `msgs=${state.messages.length}`,
                `roles=${state.messages.map(m => m.role[0]).join('')}`,
            );
            set((prevState) => {
                const newSessionStates = new Map(prevState.sessionStates);
                if (!newSessionStates.has(sessionId)) {
                    newSessionStates.set(sessionId, createSessionState(sessionId));
                }
                const migration = migratePreSessionState(prevState, sessionId, newSessionStates);
                const migratedMessages = newSessionStates.get(sessionId)?.messages ?? prevState.messages;
                return {
                    currentSessionId: sessionId,
                    viewMode: 'live',
                    sessionStates: newSessionStates,
                    preSessionDraft: migration.draft ? { text: '', attachments: [] } : prevState.preSessionDraft,
                    // 预会话期的显式选择已迁入该会话，顶层暂存清回 null。
                    permissionMode: migration.permissionMode ? null : prevState.permissionMode,
                    messages: migratedMessages,
                };
            });
            currentSessionId = sessionId;
        }

        currentSessionId = currentSessionId ?? targetSessionId;
        // A resident employee's pending action survives the turn that created it.
        if (!(event.type === 'confirmation_request' && event.request.response)
            && shouldUpdateActivityForEvent(type, targetSessionId)) {
            get().updateActivity(targetSessionId, marksSessionRunning(event));
        }

        // 缓冲只能合并同类连续增量；跨正文/思考/工具边界前先写入 store，
        // 避免工具卡片抢先插入，将一句正文拆开，或让旧缓冲追加到重启后的新消息。
        if (type === 'text_delta') {
            flushThoughtBuffer(get(), targetSessionId);
        } else if (type === 'thinking_delta') {
            flushTextBuffer(get(), targetSessionId);
        } else if (type === 'tool_use' || type === 'mcp_call' || type === 'session_restart' || type === 'stream_retracted'
            || type === 'chat_message' || type === 'chat_message_delta' || type === 'chat_message_discard') {
            flushTextBuffer(get(), targetSessionId);
            flushThoughtBuffer(get(), targetSessionId);
        }

        switch (type) {
            case 'thinking_delta': {
                const e = event as import('@vbot/shared').ThinkingDeltaEvent;
                if (e.text) {
                    queueThoughtUpdate(e.text, get(), targetSessionId);
                }
                if (e.isComplete) {
                    flushThoughtBuffer(get(), targetSessionId);
                    get().setThoughtComplete(targetSessionId);
                    if (e.seconds != null || e.tokens != null) {
                        get().setThoughtMeta({ seconds: e.seconds, tokens: e.tokens }, targetSessionId);
                    }
                }
                break;
            }
            case 'text_delta': {
                const e = event as import('@vbot/shared').TextDeltaEvent;
                queueTextUpdate(e.text, get(), targetSessionId);
                break;
            }
            case 'chat_message_delta': {
                const e = event as import('@vbot/shared').ChatMessageDeltaEvent;
                if (!e.text) break;
                set((prev) => mutateMessages(prev, targetSessionId, (messages) => {
                    const index = ensureChatBubble(messages, e.messageId, 'assistant');
                    const msg = messages[index];
                    // A finalized bubble never reopens: a late delta is stale.
                    if (msg.isComplete) return messages;
                    // A snapshot (after reconnecting) replaces the draft, so
                    // text already shown is not doubled.
                    const content = e.replace ? e.text : msg.content + e.text;
                    messages[index] = { ...msg, content, contentBlocks: undefined };
                    return messages;
                }));
                break;
            }
            case 'chat_message_discard': {
                const e = event as import('@vbot/shared').ChatMessageDiscardEvent;
                set((prev) => mutateMessages(prev, targetSessionId, (messages) => {
                    const index = messages.findIndex((m) => m.id === e.messageId);
                    // Only an unfinished draft goes; a finalized message stays.
                    if (index < 0 || messages[index].isComplete) return messages;
                    messages.splice(index, 1);
                    return messages;
                }));
                break;
            }
            case 'chat_message': {
                const e = event as import('@vbot/shared').ChatMessageEvent;
                const m = e.message;
                set((prev) => mutateMessages(prev, targetSessionId, (messages) => {
                    const index = ensureChatBubble(messages, m.id, m.role);
                    messages[index] = {
                        ...messages[index],
                        role: m.role,
                        content: m.role === 'user' ? (stripEditorContext(m.content) || m.content) : m.content,
                        contentBlocks: undefined,
                        isComplete: true,
                        attachments: m.attachments,
                        deliverables: m.deliverables,
                        ...(m.timestamp ? { timestamp: m.timestamp } : {}),
                    };
                    return messages;
                }));
                break;
            }
            case 'stream_retracted': {
                // 模型调用失败后重试：撤回失败那次已流出的尾部，重试会重新流出
                const e = event as import('@vbot/shared').StreamRetractedEvent;
                get().retractStreamTail(e.textChars, e.thoughtChars, targetSessionId);
                break;
            }
            case 'tool_use': {
                const e = event as import('@vbot/shared').ToolUseEvent;
                get().addToolCall({
                    id: e.toolCall.id,
                    name: e.toolCall.name,
                    status: e.toolCall.status ?? 'running',
                    input: e.toolCall.input,
                    parentToolUseId: e.toolCall.parentToolUseId,
                    open: e.toolCall.open,
                }, targetSessionId);
                break;
            }
            case 'tool_result': {
                const e = event as import('@vbot/shared').ToolResultEvent;
                const resultStr = typeof e.toolResult.content === 'string' ? e.toolResult.content : JSON.stringify(e.toolResult.content);
                get().updateToolCall(e.toolResult.id, {
                    status: e.toolResult.isError ? 'failed' : 'completed',
                    result: resultStr,
                    error: e.toolResult.isError ? resultStr : undefined,
                }, targetSessionId);
                break;
            }
            case 'mcp_call': {
                const e = event as import('@vbot/shared').McpCallEvent;
                get().addToolCall({
                    id: e.call.id,
                    name: `mcp__${e.call.server}__${e.call.tool}`,
                    status: e.call.status,
                    input: e.call.input,
                    result: e.call.result,
                    error: e.call.error,
                }, targetSessionId);
                break;
            }
            case 'task_list': {
                const e = event as import('@vbot/shared').TaskListEvent;
                get().setTasks(e.tasks as Task[], targetSessionId);
                break;
            }
            case 'file_change': {
                const e = event as import('@vbot/shared').FileChangeEvent;
                const change = e.change;
                set((s) => {
                    const newSessionStates = new Map(s.sessionStates);
                    const sessionState = newSessionStates.get(targetSessionId) ?? createSessionState(targetSessionId);
                    const existing = sessionState.pendingFileChanges.filter((c) => c.path !== change.path);
                    if (change.proposed) {
                        existing.push({
                            type: change.changeType, path: change.path, diff: change.diff,
                            content: change.content, proposed: change.proposed,
                            sessionId: targetSessionId, receivedAt: Date.now(), conflict: change.conflict,
                        });
                    }
                    newSessionStates.set(targetSessionId, { ...sessionState, pendingFileChanges: [...existing], updatedAt: Date.now() });
                    return {
                        sessionStates: newSessionStates,
                        pendingFileChanges: targetSessionId === s.currentSessionId ? [...existing] : s.pendingFileChanges,
                    };
                });
                break;
            }
            case 'subagent_run': {
                const e = event as import('@vbot/shared').SubagentRunEvent;
                const run = e.run as SubagentRunUpdate;
                set((prevState) => {
                    const newSessionStates = new Map(prevState.sessionStates);
                    const sessionState = newSessionStates.get(targetSessionId) ?? createSessionState(targetSessionId);
                    const subagentRuns = [...sessionState.subagentRuns];
                    const idx = subagentRuns.findIndex((r) => r.id === run.id);
                    if (idx >= 0) { subagentRuns[idx] = { ...subagentRuns[idx], ...run }; } else { subagentRuns.push(run); }
                    newSessionStates.set(targetSessionId, { ...sessionState, subagentRuns: [...subagentRuns], updatedAt: Date.now() });
                    return {
                        subagentRuns: targetSessionId === currentSessionId ? subagentRuns : prevState.subagentRuns,
                        sessionStates: newSessionStates,
                    };
                });
                break;
            }
            case 'error': {
                const e = event as import('@vbot/shared').ErrorEvent;
                const errorUpdate: ErrorUpdate = {
                    code: e.error.code ?? 'UNKNOWN_ERROR',
                    message: e.error.message,
                    details: e.error.details,
                    recoverable: e.error.recoverable,
                    action: e.error.action,
                    toolCallId: e.error.toolCallId,
                    reconnectAttempt: e.error.reconnectAttempt,
                };
                if (targetSessionId === currentSessionId) {
                    get().setError(errorUpdate);
                    // Recoverable errors (工具失败、会话忙、compact 失败等) 回合仍会
                    // 继续——此时复位 isLoading 会让屏幕回归输入态，而对话并没有结束。
                    // 只有不可恢复错误和已在采样前终止的附件预检错误才退出 loading。
                    const terminalPreflightError = errorUpdate.code === 'UNSUPPORTED_IMAGE_INPUT'
                        || errorUpdate.code === 'ATTACHMENT_ERROR';
                    if (!errorUpdate.recoverable || terminalPreflightError) get().setLoading(false);
                }
                if (!errorUpdate.recoverable) { get().setSessionStatus('error', targetSessionId); }

                if (errorUpdate.code === 'AGENT_CRASHED') {
                    set((prevState) => {
                        const newSessionStates = new Map(prevState.sessionStates);
                        const sessionState = newSessionStates.get(targetSessionId);
                        if (!sessionState) return {};
                        const messages = sessionState.messages.map((msg) => {
                            let changed = false;
                            let toolCalls = msg.toolCalls;
                            let thoughtIsComplete = msg.thoughtIsComplete;
                            if (msg.thought && !msg.thoughtIsComplete) { thoughtIsComplete = true; changed = true; }
                            if (toolCalls?.some((tc) => tc.status === 'running' || tc.status === 'awaiting_confirmation')) {
                                toolCalls = toolCalls.map((tc) =>
                                    tc.status === 'running' || tc.status === 'awaiting_confirmation'
                                        ? { ...tc, status: 'failed' as const, error: 'Session crashed' } : tc
                                );
                                changed = true;
                            }
                            return changed ? { ...msg, toolCalls, thoughtIsComplete } : msg;
                        });
                        newSessionStates.set(targetSessionId, { ...sessionState, messages, updatedAt: Date.now() });
                        const pendingApprovals = prevState.pendingApprovals.filter((a) => a.sessionId !== targetSessionId);
                        return {
                            sessionStates: newSessionStates,
                            messages: targetSessionId === currentSessionId ? messages : prevState.messages,
                            pendingApprovals, isStopping: false,
                        };
                    });
                }
                break;
            }
            case 'permission_resolved': {
                // 宿主已自动放行（新规则覆盖），撤下卡片；工具继续执行
                const e = event as import('@vbot/shared').PermissionResolvedEvent;
                const queued = get().pendingApprovals.some((a) =>
                    a.toolCallId === e.request.id && (!a.sessionId || a.sessionId === targetSessionId));
                // 只处理确有挂起卡片的请求，避免为未知 id 凭空创建工具行
                if (!queued) break;
                if (hasToolCall(get().sessionStates.get(targetSessionId)?.messages ?? get().messages, e.request.id)) {
                    get().updateToolCall(e.request.id, { status: 'running' }, targetSessionId);
                }
                get().dequeueApproval(e.request.id, targetSessionId);
                break;
            }
            case 'confirmation_request': {
                const e = event as import('@vbot/shared').ConfirmationRequestEvent;
                const request = e.request;

                // 注意：即使该 toolCallId 已经是 awaiting_confirmation（重复投递的
                // confirmation_request，例如流式重连/恢复期间的重放），也不能在这里
                // 直接 break —— 那样会连带跳过下面的 enqueueApproval，导致工具调用行
                // 已经渲染出来但审批队列里从未真正入队，UI 卡片永远不弹出、只能靠用户
                // 手动中断。enqueueApproval 自身按 toolCallId 去重，重复调用是安全的。
                // Only a tool row the chat already shows is marked: hosts whose chat
                // hides tool calls (VBot C2) send the card without a row.
                if (hasToolCall(get().sessionStates.get(targetSessionId)?.messages ?? get().messages, request.toolCallId)) {
                    get().updateToolCall(request.toolCallId, {
                        status: 'awaiting_confirmation',
                        confirmationType: request.confirmationType as ConfirmationType,
                        confirmationData: request.details as ToolCall['confirmationData'],
                    }, targetSessionId);
                }

                let toolName = request.toolName || request.confirmationType;
                let parentToolUseId: string | undefined;
                const updatedSessionState = get().sessionStates.get(targetSessionId);
                if (updatedSessionState) {
                    for (const msg of updatedSessionState.messages) {
                        const tc = msg.toolCalls?.find((t) => t.id === request.toolCallId);
                        if (tc) { toolName = tc.name; parentToolUseId = tc.parentToolUseId; break; }
                    }
                }

                let source: string | undefined;
                if (parentToolUseId && updatedSessionState) {
                    const run = updatedSessionState.subagentRuns?.find(r => r.id === parentToolUseId);
                    if (run) source = run.title || 'Agent';
                }

                get().enqueueApproval({
                    id: request.id,
                    response: request.response,
                    canRemember: request.canRemember,
                    ...(request.confirmationId ? { confirmationId: request.confirmationId } : {}),
                    toolCallId: request.toolCallId,
                    toolName,
                    type: request.confirmationType as string as ConfirmationType,
                    summary: request.summary,
                    filePath: request.details?.filePath,
                    diff: request.details?.diff,
                    command: request.details?.command,
                    riskLevel: request.details?.riskLevel,
                    outboundRequest: request.details?.outboundRequest,
                    ...(request.details?.bashTrust ? { bashTrust: request.details.bashTrust } : {}),
                    ...(request.details?.appConnect ? { appConnect: request.details.appConnect } : {}),
                    ...(request.details?.mcpCall ? { mcpCall: request.details.mcpCall } : {}),
                    ...(request.details?.tainted ? { tainted: true } : {}),
                    question: request.details?.question,
                    questionOptions: request.details?.questionOptions,
                    questions: request.details?.questions,
                    parentToolUseId,
                    source,
                    sessionId: targetSessionId,
                    ...(e.generation !== undefined ? { generation: e.generation } : {}),
                    enqueuedAt: Date.now(),
                });
                break;
            }
            case 'session_switch': {
                const e = event as import('@vbot/shared').SessionSwitchEvent;
                console.log('[updateSlice] session_switch:', e.previousSessionId, '->', e.newSessionId);
                get().setCurrentSession(e.newSessionId);
                break;
            }
            case 'execution_summary': {
                const e = event as import('@vbot/shared').ExecutionSummaryEvent;
                set((prevState) => {
                    const newSessionStates = new Map(prevState.sessionStates);
                    const sessionState = newSessionStates.get(targetSessionId) ?? createSessionState(targetSessionId);
                    newSessionStates.set(targetSessionId, {
                        ...sessionState,
                        executionSummary: e.summary as import('@vbot/shared').ExecutionSummaryUpdate,
                        updatedAt: Date.now(),
                    });
                    return { sessionStates: newSessionStates };
                });

                if (targetSessionId && targetSessionId !== get().currentSessionId) {
                    const bgSessionState = get().sessionStates.get(targetSessionId);
                    const firstUserMsg = bgSessionState?.messages.find(m => m.role === 'user');
                    const title = firstUserMsg
                        ? firstUserMsg.content.slice(0, 60) + (firstUserMsg.content.length > 60 ? '...' : '')
                        : 'Chat';
                    get().addBackgroundCompletion({ sessionId: targetSessionId, title, completedAt: Date.now(), seen: false });
                }
                break;
            }
            case 'team_update': {
                const e = event as import('@vbot/shared').TeamUpdateEvent;
                const team = e.team;
                set((prevState) => {
                    const teams = new Map(prevState.activeTeams);
                    if (team.status === 'disbanded') {
                        teams.delete(team.teamName);
                    } else {
                        teams.set(team.teamName, {
                            teamName: team.teamName,
                            description: team.description,
                            leadSessionId: team.leadSessionId,
                            members: team.members as import('@vbot/shared').TeamMemberInfo[],
                        });
                    }
                    return { activeTeams: teams };
                });
                break;
            }
            case 'settings_changed': {
                const e = event as import('@vbot/shared').SettingsChangedEvent;
                const updates: Partial<AppState> = {};
                if (e.settings?.model) updates.model = e.settings.model;
                if (e.settings?.effort) updates.effort = e.settings.effort as AppState['effort'];
                if (typeof e.settings?.maxThinkingTokens === 'number') {
                    updates.thinkingEnabled = e.settings.maxThinkingTokens > 0;
                }
                if (Object.keys(updates).length > 0) set(updates);
                // 走 setPermissionModeFromSystem：同步 planMode，Composer 按 data-mode 着色。
                // 按事件的 sessionId 写入对应会话，后台会话的回声不会改到当前会话。
                if (e.settings?.permissionMode) {
                    get().setPermissionModeFromSystem(
                        e.settings.permissionMode as NonNullable<AppState['permissionMode']>,
                        targetSessionId,
                    );
                }
                break;
            }
            case 'token_usage': {
                const e = event as import('@vbot/shared').TokenUsageEvent;
                set((prevState) => {
                    const newSessionStates = new Map(prevState.sessionStates);
                    const sessionState = newSessionStates.get(targetSessionId) ?? createSessionState(targetSessionId);
                    const messages = [...sessionState.messages];
                    for (let i = messages.length - 1; i >= 0; i--) {
                        if (messages[i].role === 'assistant') {
                            messages[i] = { ...messages[i], usage: { inputTokens: e.usage.inputTokens, outputTokens: e.usage.outputTokens } };
                            break;
                        }
                    }
                    const prev = sessionState.cumulativeUsage ?? { inputTokens: 0, outputTokens: 0 };
                    const cumulativeUsage = {
                        inputTokens: prev.inputTokens + e.usage.inputTokens,
                        outputTokens: prev.outputTokens + e.usage.outputTokens,
                    };
                    newSessionStates.set(targetSessionId, { ...sessionState, messages, cumulativeUsage, updatedAt: Date.now() });
                    return {
                        sessionStates: newSessionStates,
                        messages: targetSessionId === currentSessionId ? messages : prevState.messages,
                    };
                });
                break;
            }
            case 'context_detail': {
                const e = event as import('@vbot/shared').ContextDetailEvent;
                // 仅接收当前活跃会话的用量：历史预览中的轮询回包、后台会话事件一律丢弃
                const s = get();
                if (s.viewMode !== 'live' || targetSessionId !== s.currentSessionId) break;
                set({ contextDetail: e.detail as import('@vbot/shared').ContextDetailUpdate });
                break;
            }
            case 'cost_detail': {
                const e = event as import('@vbot/shared').CostDetailEvent;
                set({ costDetail: e.detail as import('@vbot/shared').CostDetailUpdate });
                break;
            }
            case 'slash_commands': {
                const e = event as import('@vbot/shared').SlashCommandsEvent;
                get().setSlashCommands(e.commands);
                break;
            }
            case 'skill_items': {
                const e = event as import('@vbot/shared').SkillItemsEvent;
                get().setSkillItems(e.items as import('@vbot/shared').SlashMenuItem[]);
                break;
            }
            case 'session_restart': {
                get().addMessage({
                    id: `sys-restart-${Date.now()}`,
                    role: 'system',
                    content: '',
                    isComplete: true,
                    systemEvent: { type: 'session_restart' },
                }, targetSessionId);
                break;
            }
            case 'state_change': {
                const e = event as import('@vbot/shared').StateChangeEvent;
                // Map agent-core states to ACP persistent session states
                const acpState = e.state === 'idle' ? 'idle' as const
                    : e.state === 'thinking' || e.state === 'tool_executing' ? 'processing' as const
                    : e.state === 'waiting_permission' ? 'waiting' as const
                    : 'closed' as const;
                if (targetSessionId) {
                    const existing = get().persistentSessions.get(targetSessionId);
                    if (existing) {
                        get().updatePersistentSession({ ...existing, state: acpState, lastActivityAt: e.timestamp });
                    }
                }
                if (acpState === 'processing') {
                    get().resetIdleCountdown();
                    // A turn the host started on its own (background task
                    // notification, cron) has no local send that set loading:
                    // enter the running state so the stop button / status show.
                    if (e.state === 'thinking' && targetSessionId === get().currentSessionId && !get().isLoading) {
                        get().setLoading(true);
                    }
                }
                break;
            }
            case 'queue_changed': {
                const e = event as import('@vbot/shared').QueueChangedEvent;
                get().applyQueueSnapshot(e.sessionId, e.revision, e.items, e.generation);
                break;
            }
            case 'queued_slash_due': {
                // 由宿主执行（见 webviewMessageRouter）。排队行已随 queue_changed 快照
                // 消失，这里补上与空闲时直接发送一致的乐观回显：用户消息 + assistant
                // 占位 + loading/压缩态。context_compacted 到来时会撤掉空占位并追加压缩标记，
                // 宿主执行结束后发 slashCommandHandled 复位。
                const e = event as import('@vbot/shared').QueuedSlashDueEvent;
                const sessionMessages = targetSessionId && targetSessionId !== get().currentSessionId
                    ? get().sessionStates.get(targetSessionId)?.messages ?? []
                    : get().messages;
                if (sessionMessages.some((m) => m.id === e.queueItemId)) break;
                get().addMessage({
                    id: e.queueItemId,
                    role: 'user',
                    content: e.text,
                    isComplete: true,
                }, targetSessionId);
                get().addMessage({
                    id: `slash-pending-${e.queueItemId}`,
                    role: 'assistant',
                    content: '',
                    isComplete: false,
                }, targetSessionId);
                if (!targetSessionId || targetSessionId === get().currentSessionId) {
                    if (/^\/compact(?:\s|$)/i.test(e.text.trim())) get().setCompacting(true);
                    get().setLoading(true);
                }
                break;
            }
            case 'queued_message_delivered': {
                const e = event as import('@vbot/shared').QueuedMessageDeliveredEvent;
                // Text streamed so far belongs to the assistant turn before this
                // message; flush it so the user card lands after it.
                flushTextBuffer(get(), targetSessionId);
                flushThoughtBuffer(get(), targetSessionId);
                if (e.origin === 'task-notification') break;
                const deliveredId = e.queueItemId ?? `queued-${e.timestamp}`;
                // Same id = same message: never render a delivery twice.
                const sessionMessages = targetSessionId && targetSessionId !== get().currentSessionId
                    ? get().sessionStates.get(targetSessionId)?.messages ?? []
                    : get().messages;
                if (sessionMessages.some((m) => m.id === deliveredId)) break;
                const cleanText = stripEditorContext(e.text) || e.text;
                // Close the previous assistant segment (drop it if still empty, e.g. a
                // stale placeholder), then append the user card plus a fresh empty
                // assistant placeholder so the next streamed text lands after the card.
                set((prev) => mutateMessages(prev, targetSessionId, (messages) => {
                    const last = messages[messages.length - 1];
                    if (last?.role === 'assistant' && !last.isComplete) {
                        if (!last.content && !last.contentBlocks?.length && !last.toolCalls?.length) {
                            messages.pop();
                        } else {
                            messages[messages.length - 1] = { ...last, isComplete: true };
                        }
                    }
                    messages.push({
                        id: deliveredId,
                        role: 'user',
                        content: cleanText,
                        structuredInput: /(^|\s)@[\w./-]+/.test(cleanText),
                        isComplete: true,
                        timestamp: new Date().toISOString(),
                    }, {
                        id: `delivered-pending-${deliveredId}`,
                        role: 'assistant',
                        content: '',
                        isComplete: false,
                    });
                    return messages;
                }));
                if (!targetSessionId || targetSessionId === get().currentSessionId) {
                    get().setLoading(true);
                }
                break;
            }
            case 'idle_warning': {
                const e = event as import('@vbot/shared').IdleWarningEvent;
                get().startIdleCountdown(e.remainingMs);
                break;
            }
            case 'session_complete': {
                const e = event as import('@vbot/shared').SessionCompleteEvent;
                // Restore the sending session only, and never overwrite a newer draft.
                if (e.reason === 'error' && e.failedSend) {
                    const { messageId, text } = e.failedSend;
                    const session = get().sessionStates.get(targetSessionId);
                    const draft = session?.composerDraft;
                    const files = session?.messages.find((m) => m.id === messageId)?.attachments;
                    if (!draft?.text && !draft?.attachments?.length && files?.length) {
                        get().updateComposerDraft(targetSessionId, {
                            text,
                            attachments: files.map((file) => ({ ...file, name: file.name || 'attachment' })),
                        });
                    }
                }
                // A turn that ended without writing to its waiting draft (the
                // employee chose not to reply) leaves no empty bubble behind.
                const lastMessage = (get().sessionStates.get(targetSessionId)?.messages ?? []).at(-1);
                const dropDraft = (e.reason === 'completed' || e.reason === 'cancelled') && isEmptyAssistantDraft(lastMessage);
                get().handleSessionComplete(
                    e.reason as import('@vbot/shared').SessionCompleteReason,
                    e.message,
                    e.error ? { code: (e.error.code ?? 'UNKNOWN_ERROR') as ErrorUpdate['code'], message: e.error.message } : undefined,
                    targetSessionId,
                );
                if (dropDraft && lastMessage) get().removeMessage(lastMessage.id, targetSessionId);
                break;
            }
            case 'context_compacted': {
                // Compaction only shrinks the context the model sees (done by the
                // runtime). The visible chat must stay intact: append a marker
                // rather than replacing the list. The summary is model context, not
                // chat content, so it is deliberately not stored on the marker.
                // Text streamed so far belongs before the marker, so flush it.
                flushTextBuffer(get(), targetSessionId);
                flushThoughtBuffer(get(), targetSessionId);
                set((prev) => mutateMessages(prev, targetSessionId, (messages) => {
                    // Drop the empty placeholder left by Composer.submit() / queued_slash_due
                    // for a `/compact`, and close a half-streamed assistant segment.
                    let replacedRenderKey: string | undefined;
                    const last = messages[messages.length - 1];
                    if (last?.role === 'assistant' && !last.isComplete) {
                        if (!last.content && !last.contentBlocks?.length && !last.toolCalls?.length) {
                            replacedRenderKey = last.renderKey ?? last.id;
                            messages.pop();
                        } else {
                            messages[messages.length - 1] = { ...last, isComplete: true };
                        }
                    }
                    messages.push({
                        id: `sys-compact-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                        ...(replacedRenderKey ? { renderKey: replacedRenderKey } : {}),
                        role: 'system',
                        content: '',
                        isComplete: true,
                        systemEvent: { type: 'context_compacted' },
                    });
                    return messages;
                }));
                break;
            }
            case 'conversation_edited': {
                const e = event as import('@vbot/shared').ConversationEditedEvent;
                // 仅当宿主确认分支落盘后才原子替换消息流（无乐观更新）。
                get().applyConversationEdited(e);
                break;
            }
            case 'conversation_edit_generation_failed': {
                const e = event as import('@vbot/shared').ConversationEditGenerationFailedEvent;
                get().markEditGenerationFailed(e);
                break;
            }
            case 'permission_request':
            case 'session_bound':
                // These are handled at the host adapter level, not in UI store
                break;
        }
    },

    setReviewStats: (sessionId, stats) => {
        set((s) => ({
            reviewStatsBySession: { ...s.reviewStatsBySession, [sessionId]: stats },
        }));
    },

    reset: () => {
        cleanupAllTextBuffers();
        cleanupAllThoughtBuffers();
        resetSessionGenerations();
        set({
            sessions: [],
            currentSessionId: null,
            sessionStates: new Map(),
            preSessionDraft: { text: '', attachments: [] },
            messages: [],
            tasks: [],
            subagentRuns: [],
            pendingFileChanges: [],
            reviewStatsBySession: {},
            changeLedgerBySession: {},
            desktopWorkspaceState: null,
            reviewDraftComments: [],
            planMode: get().defaultPermissionMode === 'plan',
            permissionMode: null,
            // 宿主策略，不随会话 reset 变化。
            bypassPermissionsAvailable: get().bypassPermissionsAvailable,
            defaultPermissionMode: get().defaultPermissionMode,
            thinkingEnabled: false,
            effort: 'auto',
            model: null,
            isLoading: false,
            isCompacting: false,
            isStopping: false,
            error: null,
            workspaceEntries: [],
            workspaceEntriesLoading: false,
            workspaceEntriesLoaded: false,
            uiLanguage: 'auto',
            sessionStatus: 'idle',
            sessionCompleteReason: undefined,
            sessionCompleteMessage: undefined,
            lastActivityTime: Date.now(),
            historySessions: [],
            historyScope: 'current',
            historyRequestId: null,
            historyHasMore: false,
            historyNextOffset: 0,
            historyLoadingMore: false,
            historyLoadSeq: 0,
            pinnedSessionIds: [],
            viewMode: 'live',
            previousLiveSessionId: null,
            permissionRules: [],
            experimentalAgentTeams: false,
            activeTeams: new Map(),
            pendingApprovals: [],
            queuedMessages: [],
            systemModeChange: null,
            mcSelectedRunId: null,
            editorContext: null,
            persistentSessions: new Map(),
            idleRemainingMs: null,
            _idleCountdownInterval: null,
            backgroundCompletions: new Map(),
            slashCommands: [],
            skillItems: [],
            contextDetail: null,
            costDetail: null,
            currentSessionMetrics: null,
            dailySummary: null,
            metricsLoading: false,
            mgmtOpen: false,
            mgmtTab: 'providers',
            generalSettings: null,
            sessionHistoryOpen: false,
            teamsOpen: false,
            providerCatalog: null,
            ecosystemData: null,
            cliPlugins: null,
            cliPluginBusy: null,
            cliPluginResult: null,
            activeFileIncluded: true,
            composerPrefill: null,
            usageOpen: false,
            viewer: null,
            auditStats: null,
            agentDefinitions: [],
            fastModeEnabled: false,
            currentWorktree: null,
            editingMessageId: null,
            editingSessionId: null,
            editRequestId: null,
            editDraft: null,
            editSubmitting: false,
            lastEditedTurn: null,
            rewindPreview: null,
        } satisfies AppState);
    },
});
