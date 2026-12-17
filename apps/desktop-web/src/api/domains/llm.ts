/**
 * 模型配置的业务接口：平台模型目录、个人模型网关配置与模型探测。
 *
 * 约定同 `session.ts`：第一个参数是 ApiClient，一个函数只发一个请求。
 */
import type { ApiClient } from '../client.ts';
import type { components } from '../generated/schema.ts';

type Schemas = components['schemas'];

/** 平台模型目录与默认模型。 */
export const listPlatformModels = (api: ApiClient) => api.unwrap(api.GET('/api/v1/llm/models'));

/** 当前用户的个人模型网关配置与就绪状态。 */
export const getUserLLM = (api: ApiClient) => api.unwrap(api.GET('/api/v1/user/llm'));

/** 探测个人网关可用的模型；不传 api_key 时服务端使用已保存的密钥。 */
export const probeUserLLMModels = (
  api: ApiClient,
  input: { providerKind: Schemas['UserLLMView']['provider_kind']; baseUrl: string; apiKey?: string },
) =>
  api.unwrap(
    api.POST('/api/v1/user/llm/probe', {
      body: {
        provider_kind: input.providerKind,
        base_url: input.baseUrl,
        ...(input.apiKey ? { api_key: input.apiKey } : {}),
      },
    }),
  );

/** 保存个人模型网关配置；api_key 留空时服务端保留已保存的密钥。 */
export const saveUserLLM = (api: ApiClient, body: Schemas['SaveUserLLMInput']) =>
  api.unwrap(api.PUT('/api/v1/user/llm', { body }));
