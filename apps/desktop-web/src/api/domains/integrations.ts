/**
 * 外部集成的业务接口：生态连接（MCP）、应用目录与授权（令牌 / OAuth / 设备码）、
 * 飞书渠道、Cursor 集成、Grok 导入。
 *
 * 约定同 `session.ts`：第一个参数是 ApiClient，一个函数只发一个请求。
 */
import type { ApiClient } from '../client.ts';
import type { components, operations } from '../generated/schema.ts';

type Schemas = components['schemas'];
type Body<K extends keyof operations> = NonNullable<operations[K]['requestBody']>['content']['application/json'];
type Query<K extends keyof operations> = NonNullable<operations[K]['parameters']['query']>;

// ---- 生态连接 ----

export const listEcosystemConnections = (api: ApiClient) => api.unwrap(api.GET('/api/v1/ecosystem/connections'));

/** 新建或更新连接（upsert，按 body 中的 ID 区分）。 */
export const saveEcosystemConnection = (api: ApiClient, body: Schemas['SaveConnectionInput']) =>
  api.unwrap(api.PUT('/api/v1/ecosystem/connections', { body }));

/** 测试已保存的连接；可传 body 覆盖部分字段（例如未保存的新凭据）后再测。 */
export const testEcosystemConnection = (api: ApiClient, connectionId: string, body?: Schemas['SaveConnectionInput']) =>
  api.unwrap(api.POST('/api/v1/ecosystem/connections/{id}/test', { params: { path: { id: connectionId } }, body }));

/** 测试尚未保存的连接草稿。 */
export const testEcosystemConnectionDraft = (api: ApiClient, body: Schemas['SaveConnectionInput']) =>
  api.unwrap(api.POST('/api/v1/ecosystem/connections/test', { body }));

export const deleteEcosystemConnection = (api: ApiClient, connectionId: string) =>
  api.unwrap(api.DELETE('/api/v1/ecosystem/connections/{id}', { params: { path: { id: connectionId } } }));

/** 列出连接暴露的工具；refresh=true 时绕过缓存重新拉取。 */
export const listEcosystemConnectionTools = (
  api: ApiClient,
  connectionId: string,
  query?: Query<'listEcosystemConnectionTools'>,
) =>
  api.unwrap(
    api.GET('/api/v1/ecosystem/connections/{id}/tools', { params: { path: { id: connectionId }, query } }),
  );

// ---- 应用目录与授权 ----

export const listAppsCatalog = (api: ApiClient) => api.unwrap(api.GET('/api/v1/apps/catalog'));

/** 以令牌方式连接目录中的应用；appID 即应用 slug。凭据只经此接口提交，不进入工具参数。 */
export const connectCatalogApp = (
  api: ApiClient,
  appId: string,
  input: { token?: string; endpointUrl?: string; botId?: string } = {},
) =>
  api.unwrap(
    api.POST('/api/v1/apps/catalog/{appID}/connect', {
      params: { path: { appID: appId } },
      body: {
        ...(input.token ? { token: input.token } : {}),
        ...(input.endpointUrl ? { endpoint_url: input.endpointUrl } : {}),
        ...(input.botId ? { bot_id: input.botId } : {}),
      },
    }),
  );

/** 发起 OAuth / MCP OAuth 2.1 授权，返回需在浏览器中打开的授权地址。 */
export const startAppOAuth = (
  api: ApiClient,
  slug: string,
  input: {
    returnOrigin?: string;
    redirectUri?: string;
    endpointUrl?: string;
    botId?: string;
    clientId?: string;
    clientSecret?: string;
  } = {},
) =>
  api.unwrap(
    api.POST('/api/v1/apps/oauth/start', {
      body: {
        slug,
        // 需要用户自带 OAuth 应用的连接器才传 client_id / client_secret；空值不发送。
        ...(input.clientId ? { client_id: input.clientId } : {}),
        ...(input.clientSecret ? { client_secret: input.clientSecret } : {}),
        ...(input.redirectUri ? { redirect_uri: input.redirectUri } : {}),
        ...(input.returnOrigin ? { return_origin: input.returnOrigin } : {}),
        ...(input.endpointUrl ? { endpoint_url: input.endpointUrl } : {}),
        ...(input.botId ? { bot_id: input.botId } : {}),
      },
    }),
  );

/** 发起设备码授权流程，返回 flow 状态（含用户码与验证地址）。 */
export const startAppDeviceFlow = (api: ApiClient, body?: Body<'startAppDeviceFlow'>) =>
  api.unwrap(api.POST('/api/v1/apps/device/start', { body }));

/** 轮询设备码授权状态。 */
export const getAppDeviceFlowStatus = (api: ApiClient, flowId: string) =>
  api.unwrap(api.GET('/api/v1/apps/device/{flowID}', { params: { path: { flowID: flowId } } }));

export const cancelAppDeviceFlow = (api: ApiClient, flowId: string) =>
  api.unwrap(api.POST('/api/v1/apps/device/{flowID}/cancel', { params: { path: { flowID: flowId } } }));

// ---- 飞书渠道 ----

export const getFeishuChannelStatus = (api: ApiClient) => api.unwrap(api.GET('/api/v1/channels/feishu'));

export const configureFeishuChannel = (api: ApiClient, body: Schemas['SaveFeishuConfigInput']) =>
  api.unwrap(api.PUT('/api/v1/channels/feishu', { body }));

/** 生成飞书账号绑定码。 */
export const generateFeishuBindCode = (api: ApiClient) => api.unwrap(api.POST('/api/v1/channels/feishu/bind-code'));

/** 设置离开模式：离开时消息转发到飞书。 */
export const setFeishuAwayMode = (api: ApiClient, away: boolean) =>
  api.unwrap(api.PUT('/api/v1/channels/feishu/away', { body: { away } }));

export const setFeishuPushPolicy = (api: ApiClient, body: Body<'setFeishuPushPolicy'>) =>
  api.unwrap(api.PUT('/api/v1/channels/feishu/push-policy', { body }));

/** 发起扫码建应用流程。 */
export const startFeishuScan = (api: ApiClient) => api.unwrap(api.POST('/api/v1/channels/feishu/scan'));

/** 轮询扫码流程状态。 */
export const getFeishuScanStatus = (api: ApiClient, flowId: string) =>
  api.unwrap(api.GET('/api/v1/channels/feishu/scan/{flowID}', { params: { path: { flowID: flowId } } }));

// ---- Cursor ----

export const getCursorStatus = (api: ApiClient) => api.unwrap(api.GET('/api/v1/integrations/cursor'));

/** 发起 Cursor 登录，返回需在浏览器中打开的地址。 */
export const signInCursor = (api: ApiClient) => api.unwrap(api.POST('/api/v1/integrations/cursor/signin'));

export const signOutCursor = (api: ApiClient) => api.unwrap(api.POST('/api/v1/integrations/cursor/signout'));

// ---- Grok 导入 ----

export const previewGrokImport = (api: ApiClient, link: string) =>
  api.unwrap(api.POST('/api/v1/imports/grok/preview', { body: { link } }));

/** 按分享链接导入为新员工。 */
export const importGrok = (api: ApiClient, body: Body<'executeGrokImport'>) =>
  api.unwrap(api.POST('/api/v1/imports/grok/import', { body }));
