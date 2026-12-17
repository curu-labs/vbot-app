/**
 * 常用的契约类型别名。组件和桥接层统一从这里取类型，不再手写接口响应的 interface。
 */
import type { components, paths } from './generated/schema.ts';

type Schemas = components['schemas'];

export type AuthMe = Schemas['AuthMeResponse'];
export type AuthConfig = Schemas['AuthConfigResponse'];
export type Bot = Schemas['Bot'];
export type SessionView = Schemas['SessionView'];
export type SessionTurnStatus = Schemas['SessionTurnStatus'];
export type SessionHistory = Schemas['SessionHistoryResult'];
export type SessionEvent = Schemas['SessionEvent'];
export type SessionEventKind = Schemas['SessionEventKind'];
export type ChatMessageView = Schemas['ChatMessageView'];
export type AttachmentView = Schemas['AttachmentView'];
export type PendingActionView = Schemas['PendingActionView'];
export type PendingActionItem = Schemas['PendingActionItem'];
export type QueuedInboxView = Schemas['QueuedInboxView'];
export type BackgroundTaskView = Schemas['BackgroundTaskView'];
export type Inflight = Schemas['Inflight'];
export type TurnSubmitRequest = Schemas['TurnSubmitRequest'];
export type TurnSubmitResponse = Schemas['TurnSubmitResponse'];
export type ApprovalRespondRequest = Schemas['ApprovalRespondRequest'];
export type QuestionRespondRequest = Schemas['QuestionRespondRequest'];
export type ActionRespondResult = Schemas['ActionRespondResult'];
export type BotMemory = Schemas['BotMemory'];
export type ScopedMemoryList = Schemas['ScopedMemoryListResponse'];

export type { components, paths };
