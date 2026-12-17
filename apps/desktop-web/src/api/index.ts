/**
 * C2 v3 接口层对外出口。
 */
export { createApiClient, type ApiClient, type ApiConfig, type ApiLogEntry } from './client.ts';
export { ApiError, ApiErrorCode, errorMessageForUi, isApiError } from './errors.ts';
export { COLD_START_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, UPLOAD_TIMEOUT_MS, type Policy } from './policies.ts';
export { compareContractVersion, negotiateVersion, type VersionVerdict } from './version.ts';
export { openSessionStream, type SessionStreamHandle, type SessionStreamState } from './sse/sessionStream.ts';
export { CONTRACT_VERSION } from './generated/contract.ts';
export type * from './types.ts';
export * from './domains/index.ts';
