/**
 * 管理后台的业务接口：概览、技能中心同步、用户、云机器控制、平台技能、MCP 目录、市场模板。
 *
 * 约定同 `session.ts`：第一个参数是 ApiClient，一个函数只发一个请求。
 * 文件末尾是旧协议有、契约尚无的功能占位，统一返回 Unsupported 错误（见 unsupported.ts）。
 */
import type { ApiClient } from '../client.ts';
import { COLD_START_TIMEOUT_MS } from '../policies.ts';
import type { components, operations } from '../generated/schema.ts';
import { notInContract } from './unsupported.ts';

type Schemas = components['schemas'];
type Body<K extends keyof operations> = NonNullable<operations[K]['requestBody']>['content']['application/json'];

export const getAdminOverview = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/overview'));

// ---- 技能中心同步 ----

export const getAdminHubStatus = (api: ApiClient) => api.unwrap(api.GET('/api/v1/admin/hub'));

export const syncAdminHub = (api: ApiClient) => api.unwrap(api.POST('/api/v1/admin/hub/sync'));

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

// ---- 契约尚无的功能（服务端暂无对应接口，调用即返回 Unsupported） ----
// 结果类型暂为 unknown（这些 Promise 永远失败，旧数据形状见 botClient.ts 的 Admin*Info）；
// 服务端补上接口后替换为真实调用，类型随契约生成。

/** 服务端暂无该接口：云机器列表（旧 admin.machines.list）。 */
export const listAdminMachines = (_api: ApiClient) => notInContract<unknown>('admin.machines.list');

/** 服务端暂无该接口：平台配置读取（旧 admin.settings.get）。 */
export const getAdminSettings = (_api: ApiClient) => notInContract<unknown>('admin.settings.get');

/** 服务端暂无该接口：平台配置保存（旧 admin.settings.save）。 */
export const saveAdminSettings = (
  _api: ApiClient,
  _settings: {
    max_tpm_per_org: number;
    max_tpm_per_user: number;
    max_turns_per_user: number;
    allow_private_mcp: boolean;
  },
) => notInContract<unknown>('admin.settings.save');

/** 服务端暂无该接口：运维操作列表（旧 admin.operations.list）。 */
export const listAdminOperations = (_api: ApiClient) => notInContract<unknown>('admin.operations.list');

/** 服务端暂无该接口：审计日志（旧 admin.audit.list）。 */
export const listAdminAuditLogs = (_api: ApiClient, _query?: { limit?: number }) =>
  notInContract<unknown>('admin.audit.list');

/** 服务端暂无该接口：系统状态（旧 admin.system.status）。 */
export const getAdminSystemStatus = (_api: ApiClient) => notInContract<unknown>('admin.system.status');
