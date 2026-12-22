/**
 * 管理后台的业务接口：概览、系统状态、云机器、平台配置、运维、审计、技能中心同步、用户、平台技能、MCP 目录、市场模板。
 *
 * 约定同 `session.ts`：第一个参数是 ApiClient，一个函数只发一个请求。
 */
import type { ApiClient } from '../client.ts';
import { COLD_START_TIMEOUT_MS } from '../policies.ts';
import type { components, operations } from '../generated/schema.ts';

type Schemas = components['schemas'];
type Body<K extends keyof operations> = NonNullable<operations[K]['requestBody']>['content']['application/json'];

export const getAdminOverview = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/overview'));

// ---- 技能中心同步 ----

export const getAdminHubStatus = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/hub'));

export const syncAdminHub = (api: ApiClient) => api.unwrap(api.POST('/api/v1/admin/hub/sync'));

/** Hub 远程同步设置；令牌只写不读，响应里只有 token_configured。 */
export const getAdminHubSettings = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/hub/settings'));

export const saveAdminHubSettings = (api: ApiClient, body: Schemas['SaveHubSettingsRequest']) =>
  api.unwrap(api.PUT('/api/v1/admin/hub/settings', { body }));

// ---- 用户 ----

export const createAdminUser = (api: ApiClient, body: Schemas['AdminCreateUserRequest']) =>
  api.unwrap(api.POST('/api/v1/admin/users', { body }));

/** 局部更新用户（禁用、管理员、重置密码等）。 */
export const updateAdminUser = (api: ApiClient, userId: string, body: Body<'updateAdminUser'>) =>
  api.unwrap(api.PATCH('/api/v1/admin/users/{userID}', { params: { path: { userID: userId } }, body }));

export const deleteAdminUser = (api: ApiClient, userId: string) =>
  api.unwrap(api.DELETE('/api/v1/admin/users/{userID}', { params: { path: { userID: userId } } }));

/** 强制该用户所有会话下线。 */
export const revokeAdminUserSessions = (api: ApiClient, userId: string) =>
  api.unwrap(api.POST('/api/v1/admin/users/{userID}/revoke-sessions', { params: { path: { userID: userId } } }));

// ---- 云机器 ----

/** 启停指定云机器（action: start | stop）。 */
/** 启停云电脑；start 可能触发冷启动，与 machine/wake 一样放宽到 240 秒且不重试（策略表无法按请求体区分，故在此处覆盖）。 */
export const controlAdminMachine = (api: ApiClient, machineId: string, body: Body<'controlAdminMachine'>) => {
  const client = body.action === 'start' ? api.with({ timeoutMs: COLD_START_TIMEOUT_MS, retry: false }) : api;
  return client.unwrap(client.POST('/api/v1/admin/machines/{id}/control', { params: { path: { id: machineId } }, body }));
};

// ---- 平台技能 ----

export const listAdminSkills = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/skills'));

export const saveAdminSkill = (api: ApiClient, body: Schemas['SaveSkillInput']) =>
  api.unwrap(api.PUT('/api/v1/admin/skills', { body }));

export const toggleAdminSkill = (api: ApiClient, skillId: string, body?: Schemas['ToggleEnabledRequest']) =>
  api.unwrap(api.POST('/api/v1/admin/skills/{id}/toggle', { params: { path: { id: skillId } }, body }));

export const deleteAdminSkill = (api: ApiClient, skillId: string) =>
  api.unwrap(api.DELETE('/api/v1/admin/skills/{id}', { params: { path: { id: skillId } } }));

// ---- MCP 目录 ----

export const listAdminMcpCatalog = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/mcp-catalog'));

export const saveAdminMcpCatalogItem = (api: ApiClient, body: Schemas['SaveCatalogAppInput']) =>
  api.unwrap(api.PUT('/api/v1/admin/mcp-catalog', { body }));

export const toggleAdminMcpCatalogItem = (api: ApiClient, itemId: string, body?: Schemas['ToggleEnabledRequest']) =>
  api.unwrap(api.POST('/api/v1/admin/mcp-catalog/{id}/toggle', { params: { path: { id: itemId } }, body }));

export const deleteAdminMcpCatalogItem = (api: ApiClient, itemId: string) =>
  api.unwrap(api.DELETE('/api/v1/admin/mcp-catalog/{id}', { params: { path: { id: itemId } } }));

// ---- 市场模板 ----

export const listAdminMarketTemplates = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/market'));

export const saveAdminMarketTemplate = (api: ApiClient, body: Schemas['AdminSaveMarketTemplateRequest']) =>
  api.unwrap(api.PUT('/api/v1/admin/market', { body }));

export const toggleAdminMarketTemplate = (
  api: ApiClient,
  templateId: string,
  body?: Schemas['ToggleEnabledRequest'],
) => api.unwrap(api.POST('/api/v1/admin/market/{id}/toggle', { params: { path: { id: templateId } }, body }));

export const importAdminMarketBatch = (api: ApiClient, body: Schemas['AdminImportMarketBatchRequest']) =>
  api.unwrap(api.POST('/api/v1/admin/market/import-batch', { body }));

export const deleteAdminMarketTemplate = (api: ApiClient, templateId: string) =>
  api.unwrap(api.DELETE('/api/v1/admin/market/{id}', { params: { path: { id: templateId } } }));

// ---- 系统状态、云电脑列表、平台配置、运维、审计 ----

/** 系统运行状态、配额、汇总指标与用量排行。 */
export const getAdminSystemStatus = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/system/status'));

/** 全平台云电脑与在线 Runner 列表。 */
export const listAdminMachines = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/machines'));

/** 读取平台配额与运行时配置。 */
export const getAdminSettings = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/settings'));

/** 保存平台配额配置，服务端立即生效。 */
export const saveAdminSettings = (api: ApiClient, body: Schemas['AdminSettingsSaveRequest']) =>
  api.unwrap(api.PUT('/api/v1/admin/settings', { body }));

/** 全平台定时任务、后台任务与待处理动作（只读）。 */
export const listAdminOperations = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/operations'));

/** 审计日志，按时间倒序；limit 默认 100，最大 500。 */
export const listAdminAuditLogs = (api: ApiClient, query?: { limit?: number }) =>
  api.unwrap(api.GET('/api/v1/admin/audit-logs', { params: { query } }));
