/**
 * 记忆的业务接口：员工记忆、团队记忆、记忆变更日志与撤销、用户事实。
 *
 * 约定同 `session.ts`：第一个参数是 ApiClient，一个函数只发一个请求。
 */
import type { ApiClient } from '../client.ts';
import type { operations } from '../generated/schema.ts';

type Query<K extends keyof operations> = NonNullable<operations[K]['parameters']['query']>;

// ---- 员工记忆 ----

export const listBotMemories = (api: ApiClient, botId: string, query?: Query<'listBotMemories'>) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/memories', { params: { path: { botID: botId }, query } }));

/** 新增一条员工记忆；内容相同时服务端不重复记录（响应中标记 duplicate）。 */
export const createBotMemory = (api: ApiClient, botId: string, content: string) =>
  api.unwrap(api.POST('/api/v1/bots/{botID}/memories', { params: { path: { botID: botId } }, body: { content } }));

/** 替换已有记忆的内容。 */
export const replaceBotMemory = (api: ApiClient, botId: string, memoryId: string, content: string) =>
  api.unwrap(
    api.PATCH('/api/v1/bots/{botID}/memories/{memoryID}', {
      params: { path: { botID: botId, memoryID: memoryId } },
      body: { content },
    }),
  );

export const deleteBotMemory = (api: ApiClient, botId: string, memoryId: string) =>
  api.unwrap(
    api.DELETE('/api/v1/bots/{botID}/memories/{memoryID}', { params: { path: { botID: botId, memoryID: memoryId } } }),
  );

export const listBotMemoryJournal = (api: ApiClient, botId: string) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/memories/journal', { params: { path: { botID: botId } } }));

/** 整理（合并 / 降级）员工记忆，返回应用的变更数。 */
export const tidyBotMemories = (api: ApiClient, botId: string) =>
  api.unwrap(api.POST('/api/v1/bots/{botID}/memories/tidy', { params: { path: { botID: botId } } }));

// ---- 团队记忆 ----

export const listTeamMemories = (api: ApiClient, query?: Query<'listTeamMemories'>) =>
  api.unwrap(api.GET('/api/v1/team-memories', { params: { query } }));

export const createTeamMemory = (api: ApiClient, content: string) =>
  api.unwrap(api.POST('/api/v1/team-memories', { body: { content } }));

export const replaceTeamMemory = (api: ApiClient, memoryId: string, content: string) =>
  api.unwrap(
    api.PATCH('/api/v1/team-memories/{memoryID}', { params: { path: { memoryID: memoryId } }, body: { content } }),
  );

export const deleteTeamMemory = (api: ApiClient, memoryId: string) =>
  api.unwrap(api.DELETE('/api/v1/team-memories/{memoryID}', { params: { path: { memoryID: memoryId } } }));

export const listTeamMemoryJournal = (api: ApiClient) => api.unwrap(api.GET('/api/v1/team-memories/journal'));

/** 撤销一条记忆变更日志（员工记忆和团队记忆通用）。 */
export const undoMemoryJournal = (api: ApiClient, journalId: string) =>
  api.unwrap(api.POST('/api/v1/memory-journal/{id}/undo', { params: { path: { id: journalId } } }));

// ---- 用户事实 ----

export const listUserFacts = (api: ApiClient) => api.unwrap(api.GET('/api/v1/user/facts'));

/** 设置一条用户事实（按 key 覆盖）；不传 value 的语义由服务端决定（通常为清除该 key）。 */
export const setUserFact = (api: ApiClient, key: string, value?: string) =>
  api.unwrap(api.PUT('/api/v1/user/facts', { body: { key, ...(value !== undefined ? { value } : {}) } }));
