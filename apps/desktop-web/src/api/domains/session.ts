/**
 * 会话链路的业务接口：会话列表、历史、笔记、发消息、排队、后台任务、待办处理、工作区文件。
 *
 * 约定：第一个参数是 ApiClient；路径、参数和返回类型全部来自契约生成物；
 * 一个函数只发一个请求，不夹带界面逻辑。
 */
import type { ApiClient } from '../client.ts';
import type { components, operations } from '../generated/schema.ts';

type Schemas = components['schemas'];
type Query<K extends keyof operations> = NonNullable<operations[K]['parameters']['query']>;

export const listSessions = (api: ApiClient, limit = 100) =>
  api.unwrap(api.GET('/api/v1/sessions', { params: { query: { limit } } }));

export const getSession = (api: ApiClient, sessionId: string) =>
  api.unwrap(api.GET('/api/v1/sessions/{id}', { params: { path: { id: sessionId } } }));

/**
 * 分页读取会话的结构化事件快照（普通 GET，不是 SSE）。从最新往前翻：before_seq 为上一页最小 seq，
 * run_id 只取某次运行，limit 为条数。实时推送请用 sse/sessionStream.ts。
 */
export const getSessionStream = (api: ApiClient, sessionId: string, query?: Query<'getSessionStream'>) =>
  api.unwrap(api.GET('/api/v1/sessions/{id}/stream', { params: { path: { id: sessionId }, query } }));

/** 导出会话，返回 { filename, markdown }；触发浏览器下载由调用方完成。 */
export const exportSession = (api: ApiClient, sessionId: string, query?: Query<'exportSession'>) =>
  api.unwrap(api.GET('/api/v1/sessions/{id}/export', { params: { path: { id: sessionId }, query } }));

export const getSessionHistory = (api: ApiClient, sessionId: string, signal?: AbortSignal) =>
  api.unwrap(api.GET('/api/v1/sessions/{id}/history', { params: { path: { id: sessionId } }, signal }));

export const getSessionNotes = (api: ApiClient, sessionId: string) =>
  api.unwrap(api.GET('/api/v1/sessions/{id}/notes', { params: { path: { id: sessionId } } }));

/**
 * 写入员工收件箱。clientMessageId 是幂等键：服务端按它去重，因此该接口允许自动重试。
 */
export const submitTurn = (
  api: ApiClient,
  sessionId: string,
  input: { prompt: string; clientMessageId: string; attachments?: Schemas['AttachmentView'][] },
) =>
  api.unwrap(
    api.POST('/api/v1/sessions/{id}/turns', {
      params: { path: { id: sessionId } },
      body: {
        prompt: input.prompt,
        client_message_id: input.clientMessageId,
        ...(input.attachments?.length ? { attachments: input.attachments } : {}),
      },
    }),
  );

export const cancelTurn = (api: ApiClient, sessionId: string) =>
  api.unwrap(api.POST('/api/v1/sessions/{id}/turns/cancel', { params: { path: { id: sessionId } } }));

export const updateQueuedMessage = (api: ApiClient, sessionId: string, inboxId: string, prompt: string) =>
  api.unwrap(
    api.PATCH('/api/v1/sessions/{id}/queue/{inboxID}', {
      params: { path: { id: sessionId, inboxID: inboxId } },
      body: { prompt },
    }),
  );

export const removeQueuedMessage = (api: ApiClient, sessionId: string, inboxId: string) =>
  api.unwrap(api.DELETE('/api/v1/sessions/{id}/queue/{inboxID}', { params: { path: { id: sessionId, inboxID: inboxId } } }));

export const clearQueue = (api: ApiClient, sessionId: string) =>
  api.unwrap(api.DELETE('/api/v1/sessions/{id}/queue', { params: { path: { id: sessionId } } }));

export const listTasks = (api: ApiClient, sessionId: string) =>
  api.unwrap(api.GET('/api/v1/sessions/{id}/tasks', { params: { path: { id: sessionId } } }));

export const cancelTask = (api: ApiClient, sessionId: string, handle: string) =>
  api.unwrap(
    api.POST('/api/v1/sessions/{id}/tasks/{handle}/cancel', { params: { path: { id: sessionId, handle } } }),
  );

export const listPendingActions = (api: ApiClient) => api.unwrap(api.GET('/api/v1/pending'));

/** 处理审批（仅 kind=approval）。 */
export const approveAction = (api: ApiClient, actionId: string, body: Schemas['ApprovalRespondRequest']) =>
  api.unwrap(api.POST('/api/v1/actions/{actionID}/approve', { params: { path: { actionID: actionId } }, body }));

/** 回答提问（仅 kind=question）。answers 为空对象表示跳过。 */
export const answerQuestion = (api: ApiClient, actionId: string, body: Schemas['QuestionRespondRequest']) =>
  api.unwrap(api.POST('/api/v1/actions/{actionID}/answer', { params: { path: { actionID: actionId } }, body }));

/** 上传文件到员工工作区：JSON base64 方式。不能带 ?name=，否则服务端走二进制分支。 */
export const uploadBotFile = (api: ApiClient, botId: string, fileName: string, contentBase64: string) =>
  api.unwrap(
    api.POST('/api/v1/bots/{botID}/upload', {
      params: { path: { botID: botId } },
      body: { file_name: fileName, content_base64: contentBase64 },
    }),
  );

export const listWorkspaceFiles = (api: ApiClient, runnerId: string, maxFiles = 500) =>
  api.unwrap(api.GET('/api/v1/workspaces/files', { params: { query: { runner_id: runnerId, max_files: maxFiles } } }));

export const readWorkspaceFile = (api: ApiClient, runnerId: string, path: string) =>
  api.unwrap(api.GET('/api/v1/workspaces/file', { params: { query: { runner_id: runnerId, path } } }));
