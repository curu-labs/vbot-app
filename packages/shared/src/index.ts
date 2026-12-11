/**
 * VBot Shared Contracts (100% browser-safe & Node-safe single entry)
 *
 * Pure protocol types, discriminated message unions, and pure helper functions.
 * This package intentionally ships no host-only runtime validators or stateful
 * host services; those belong to the native desktop host (`crates/vcoder-desktop`).
 */

export * from './protocol';
export * from './attachment';
export * from './changeLedger';
export * from './diffStats';
export * from './hostBridge';
export * from './models';
export * from './permissions';
export * from './slashCommands';
export * from './webviewMessages';
export * from './hostMessages';
export * from './pluginRegistry';
export * from './sdk';
export * from './toolCatalog';

// Re-export RuntimeEvent and all event subtypes from agent-core for UI consumption
export type {
    RuntimeEvent, RuntimeEventHandler, RuntimeEventEnvelopeVersion,
    TextDeltaEvent, StreamRetractedEvent, ThinkingDeltaEvent, ToolUseEvent, ToolResultEvent, TokenUsageEvent,
    PermissionRequestEvent, PermissionResolvedEvent, ConfirmationRequestEvent, AppConnectRequest, StateChangeEvent, ErrorEvent,
    SessionBoundEvent, SessionCompleteEvent, FileChangeEvent, McpCallEvent,
    TaskListEvent, SubagentRunEvent, ChatMessageEvent, ChatMessageDeltaEvent, ChatMessageDiscardEvent, QuestionInputType, SessionSwitchEvent, SessionRestartEvent,
    BackgroundShellTaskEvent, StopHookEvent, QueueItemView, QueueChangedEvent, QueuedMessageDeliveredEvent, QueuedSlashDueEvent,
    ExecutionSummaryEvent, TeamUpdateEvent, SettingsChangedEvent,
    ContextDetailEvent, CostDetailEvent, SlashCommandsEvent, SkillItemsEvent, IdleWarningEvent,
    ContextCompactingEvent, ContextCompactedEvent, ConversationEditedEvent, ConversationEditGenerationFailedEvent, ConversationEditOperation,
} from '@vbot/core-contracts/runtime';
