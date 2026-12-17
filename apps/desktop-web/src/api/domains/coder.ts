/**
 * 编码工作区与 VCoder 云任务的业务接口：工作区列表与唤醒，任务列表、派发、详情、追加指令、审批与取消。
 *
 * 约定同 `session.ts`：第一个参数是 ApiClient，一个函数只发一个请求。
 */
import type { ApiClient } from '../client.ts';
import type { components, operations } from '../generated/schema.ts';

type Schemas = components['schemas'];
type Body<K extends keyof operations> = NonNullable<operations[K]['requestBody']>['content']['application/json'];
type Query<K extends keyof operations> = NonNullable<operations[K]['parameters']['query']>;

export const listCoderWorkspaces = (api: ApiClient, query?: Query<'listCoderWorkspaces'>) =>
  api.unwrap(api.GET('/api/v1/coder/workspaces', { params: { query } }));

export const wakeCoderWorkspace = (api: ApiClient, workspaceId: string, body?: Body<'wakeCoderWorkspace'>) =>
  api.unwrap(api.POST('/api/v1/coder/workspaces/{id}/wake', { params: { path: { id: workspaceId } }, body }));

export const listVCoderTasks = (api: ApiClient) => api.unwrap(api.GET('/api/v1/vcoder/tasks'));

export const dispatchVCoderTask = (api: ApiClient, body: Schemas['DispatchVCoderTaskRequest']) =>
  api.unwrap(api.POST('/api/v1/vcoder/tasks', { body }));

export const getVCoderTask = (api: ApiClient, taskId: string) =>
  api.unwrap(api.GET('/api/v1/vcoder/tasks/{id}', { params: { path: { id: taskId } } }));

/** 向运行中的任务追加指令。 */
export const steerVCoderTask = (api: ApiClient, taskId: string, prompt: string) =>
  api.unwrap(api.POST('/api/v1/vcoder/tasks/{id}/steer', { params: { path: { id: taskId } }, body: { prompt } }));

/** 回应任务的审批请求；body 为透传给 VCoder 的 JSON 对象。 */
export const approveVCoderTask = (api: ApiClient, taskId: string, body: Schemas['JSONObject']) =>
  api.unwrap(api.POST('/api/v1/vcoder/tasks/{id}/approve', { params: { path: { id: taskId } }, body }));

export const cancelVCoderTask = (api: ApiClient, taskId: string) =>
  api.unwrap(api.POST('/api/v1/vcoder/tasks/{id}/cancel', { params: { path: { id: taskId } } }));
