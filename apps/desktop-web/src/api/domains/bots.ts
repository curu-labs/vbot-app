/**
 * 员工（Bot）的业务接口：增删改查、模板与导入、引导、共享聊天、规格导出、授权与凭据、
 * 用量与限额、定时任务、交付物、导出草稿与分享链接、市场模板、远程接管租约。
 *
 * 约定同 `session.ts`：第一个参数是 ApiClient；路径、参数和返回类型全部来自契约生成物；
 * 一个函数只发一个请求，不夹带界面逻辑。
 */
import type { ApiClient } from '../client.ts';
import type { components, operations } from '../generated/schema.ts';

type Schemas = components['schemas'];
type Body<K extends keyof operations> = NonNullable<operations[K]['requestBody']>['content']['application/json'];
type Query<K extends keyof operations> = NonNullable<operations[K]['parameters']['query']>;

// ---- 员工本体 ----

/** 员工列表。auto_bootstrap=true 时服务端在用户没有任何员工时自动创建默认员工。 */
export const listBots = (api: ApiClient, query?: Query<'listBots'>) =>
  api.unwrap(api.GET('/api/v1/bots', { params: { query } }));

export const createBot = (api: ApiClient, body: Schemas['CreateBotInput']) =>
  api.unwrap(api.POST('/api/v1/bots', { body }));

/** 局部更新，只提交需要修改的字段。 */
export const updateBot = (api: ApiClient, botId: string, body: Schemas['UpdateBotInput']) =>
  api.unwrap(api.PATCH('/api/v1/bots/{botID}', { params: { path: { botID: botId } }, body }));

/** 删除员工。force=true 时忽略阻塞条件（如运行中的回合）强制删除。 */
export const deleteBot = (api: ApiClient, botId: string, query?: Query<'deleteBot'>) =>
  api.unwrap(api.DELETE('/api/v1/bots/{botID}', { params: { path: { botID: botId }, query } }));

export const listBotTemplates = (api: ApiClient) => api.unwrap(api.GET('/api/v1/bots/templates'));

/** 从规格 JSON（raw_json）导入为新员工。 */
export const importBotSpec = (api: ApiClient, body: Body<'importBotSpec'>) =>
  api.unwrap(api.POST('/api/v1/bots/import-spec', { body }));

/** 启动引导会话；skill 指定引导技能，不传用服务端默认。 */
export const startBotOnboarding = (api: ApiClient, botId: string, body?: Body<'startBotOnboarding'>) =>
  api.unwrap(api.POST('/api/v1/bots/{botID}/onboarding', { params: { path: { botID: botId } }, body }));

/** 该员工的共享聊天会话列表。 */
export const listBotChats = (api: ApiClient, botId: string) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/chats', { params: { path: { botID: botId } } }));

/** 导出员工规格包；message_ids 为逗号分隔的消息 ID。 */
export const exportBotSpec = (api: ApiClient, botId: string, query?: Query<'exportBotSpec'>) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/spec', { params: { path: { botID: botId }, query } }));

// ---- 授权与凭据 ----

export const listBotAuthorizations = (api: ApiClient, botId: string) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/authorizations', { params: { path: { botID: botId } } }));

/** 整体替换授权列表（PUT 语义，未列出的授权会被移除）。 */
export const saveBotAuthorizations = (
  api: ApiClient,
  botId: string,
  authorizations: Schemas['BotAuthorizationItem'][],
) =>
  api.unwrap(
    api.PUT('/api/v1/bots/{botID}/authorizations', { params: { path: { botID: botId } }, body: { authorizations } }),
  );

export const listBotGrants = (api: ApiClient, botId: string) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/grants', { params: { path: { botID: botId } } }));

/** 保存一条凭据授权。 */
export const saveBotGrant = (api: ApiClient, botId: string, body: Schemas['SaveBotGrantInput']) =>
  api.unwrap(api.PUT('/api/v1/bots/{botID}/grants', { params: { path: { botID: botId } }, body }));

// ---- 用量 ----

export const getBotUsage = (api: ApiClient, botId: string) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/usage', { params: { path: { botID: botId } } }));

/** 设置每日 token 上限，返回更新后的用量汇总。 */
export const setBotUsageLimit = (api: ApiClient, botId: string, dailyTokenLimit: number) =>
  api.unwrap(
    api.PUT('/api/v1/bots/{botID}/usage/limit', {
      params: { path: { botID: botId } },
      body: { daily_token_limit: dailyTokenLimit },
    }),
  );

// ---- 定时任务 ----

export const listBotSchedules = (api: ApiClient, botId: string) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/schedules', { params: { path: { botID: botId } } }));

/** 新建或更新定时任务：带 schedule_id 为更新，不带为新建（upsert）。 */
export const saveBotSchedule = (api: ApiClient, botId: string, body: Schemas['SaveScheduleInput']) =>
  api.unwrap(api.PUT('/api/v1/bots/{botID}/schedules', { params: { path: { botID: botId } }, body }));

export const deleteBotSchedule = (api: ApiClient, botId: string, scheduleId: string) =>
  api.unwrap(
    api.DELETE('/api/v1/bots/{botID}/schedules/{scheduleID}', {
      params: { path: { botID: botId, scheduleID: scheduleId } },
    }),
  );

/** 立即触发一次定时任务，返回产生的 turn_id。 */
export const runBotScheduleNow = (api: ApiClient, botId: string, scheduleId: string) =>
  api.unwrap(
    api.POST('/api/v1/bots/{botID}/schedules/{scheduleID}/run', {
      params: { path: { botID: botId, scheduleID: scheduleId } },
    }),
  );

// ---- 交付物 ----

export const listBotDeliverables = (api: ApiClient, botId: string) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/deliverables', { params: { path: { botID: botId } } }));

/** 读取交付物内容（JSON 形式）。下载原始文件应直接打开 download=true 的地址，不经此函数。 */
export const getDeliverableContent = (
  api: ApiClient,
  deliverableId: string,
  query?: Query<'getDeliverableContent'>,
) => api.unwrap(api.GET('/api/v1/deliverables/{id}/content', { params: { path: { id: deliverableId }, query } }));

export const deleteDeliverable = (api: ApiClient, deliverableId: string, query?: Query<'deleteDeliverable'>) =>
  api.unwrap(api.DELETE('/api/v1/deliverables/{id}', { params: { path: { id: deliverableId }, query } }));

// ---- 导出草稿与分享 ----

/** 读取指定导出草稿（draftId 为必填）。 */
export const getBotExportDraft = (api: ApiClient, botId: string, draftId: string) =>
  api.unwrap(
    api.GET('/api/v1/bots/{botID}/export-draft', { params: { path: { botID: botId }, query: { draft_id: draftId } } }),
  );

/** 生成导出草稿（选择要带出的记忆、技能和上手说明）。 */
export const createBotExportDraft = (api: ApiClient, botId: string, body?: Body<'createBotExportDraft'>) =>
  api.unwrap(api.POST('/api/v1/bots/{botID}/export-draft', { params: { path: { botID: botId } }, body }));

export const getBotShare = (api: ApiClient, botId: string) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/share', { params: { path: { botID: botId } } }));

/** 发布分享链接；draft_id 指定基于哪个导出草稿。 */
export const publishBotShare = (api: ApiClient, botId: string, body?: Body<'publishBotShare'>) =>
  api.unwrap(api.POST('/api/v1/bots/{botID}/share', { params: { path: { botID: botId } }, body }));

export const revokeBotShare = (api: ApiClient, botId: string) =>
  api.unwrap(api.DELETE('/api/v1/bots/{botID}/share', { params: { path: { botID: botId } } }));

/** 按分享令牌预览员工包。 */
export const previewBotShare = (api: ApiClient, token: string) =>
  api.unwrap(api.GET('/api/v1/shares/{token}', { params: { path: { token } } }));

/** 按分享令牌导入为自己的员工。 */
export const importBotShare = (api: ApiClient, token: string, body?: Body<'importBotShare'>) =>
  api.unwrap(api.POST('/api/v1/shares/{token}/import', { params: { path: { token } }, body }));

// ---- 市场模板 ----

export const listMarketTemplates = (api: ApiClient) => api.unwrap(api.GET('/api/v1/market/templates'));

export const importMarketTemplate = (api: ApiClient, templateId: string, body?: Body<'importMarketTemplate'>) =>
  api.unwrap(api.POST('/api/v1/market/templates/{id}/import', { params: { path: { id: templateId } }, body }));

// ---- 远程接管租约 ----

export const getTakeoverStatus = (api: ApiClient, botId: string) =>
  api.unwrap(api.GET('/api/v1/bots/{botID}/takeover', { params: { path: { botID: botId } } }));

/** 获取接管租约；conn_id 标识本客户端连接，target_url 为可选的接管目标地址。 */
export const acquireTakeover = (api: ApiClient, botId: string, body: Body<'acquireTakeover'>) =>
  api.unwrap(api.POST('/api/v1/bots/{botID}/takeover/acquire', { params: { path: { botID: botId } }, body }));

/** 心跳续租；租约不属于该 connId 时返回 ok=false。 */
export const touchTakeover = (api: ApiClient, botId: string, connId: string) =>
  api.unwrap(
    api.POST('/api/v1/bots/{botID}/takeover/touch', { params: { path: { botID: botId } }, body: { conn_id: connId } }),
  );

/** 交还桌面；note 为交还说明，会转达给员工。 */
export const releaseTakeover = (api: ApiClient, botId: string, connId: string, note?: string) =>
  api.unwrap(
    api.POST('/api/v1/bots/{botID}/takeover/release', {
      params: { path: { botID: botId } },
      body: { conn_id: connId, ...(note ? { note } : {}) },
    }),
  );
