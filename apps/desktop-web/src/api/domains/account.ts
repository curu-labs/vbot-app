/**
 * 账号与设备的业务接口：登录态、密码、用量、设备授权、云机器、沙箱、运行端，
 * 以及 /auth 下的登录、刷新、令牌交换与登出。
 *
 * 约定同 `session.ts`：第一个参数是 ApiClient，一个函数只发一个请求。
 * /auth 下的接口不在 /api/v1 前缀内；登出类接口需使用携带令牌的客户端。
 */
import { createApiClient, toHttpOrigin, type ApiClient } from '../client.ts';
import type { components, operations } from '../generated/schema.ts';

type Schemas = components['schemas'];
type Body<K extends keyof operations> = NonNullable<operations[K]['requestBody']>['content']['application/json'];
type Query<K extends keyof operations> = NonNullable<operations[K]['parameters']['query']>;

// ---- 认证 ----

export const getAuthConfig = (api: ApiClient) => api.unwrap(api.GET('/auth/config'));

export const localLogin = (api: ApiClient, body: Schemas['LocalLoginRequest']) =>
  api.unwrap(api.POST('/auth/local/login', { body }));

/**
 * 用账号密码登录指定服务端，返回令牌等登录结果。
 * 目标服务端可能还没保存为当前连接，因此用不带令牌的一次性客户端，而不是连接级客户端；
 * 失败时抛 ApiError，保留服务端的真实原因（账号禁用、限流、服务端错误等）。
 */
export const loginWithPassword = (
  serverUrl: string,
  body: Schemas['LocalLoginRequest'],
  options: { fetchImpl?: typeof fetch } = {},
) => localLogin(createApiClient({ baseUrl: toHttpOrigin(serverUrl), getToken: () => undefined, fetchImpl: options.fetchImpl }), body);

export const refreshAuthToken = (api: ApiClient, body: Schemas['AuthRefreshRequest']) =>
  api.unwrap(api.POST('/auth/refresh', { body }));

/** 用 OIDC id_token 换取本服务令牌。 */
export const exchangeAuthToken = (api: ApiClient, idToken: string) =>
  api.unwrap(api.POST('/auth/token/exchange', { body: { id_token: idToken } }));

/** 登出当前会话；传 refreshToken 时一并吊销该刷新令牌。 */
export const logout = (api: ApiClient, refreshToken?: string) =>
  api.unwrap(api.POST('/auth/logout', { body: refreshToken ? { refresh_token: refreshToken } : {} }));

/** 吊销当前用户的所有会话（所有设备登出）。 */
export const logoutAll = (api: ApiClient) => api.unwrap(api.POST('/auth/logout-all'));

/** 当前登录用户信息（旧 auth.whoami）。 */
export const getAuthMe = (api: ApiClient) => api.unwrap(api.GET('/api/v1/auth/me'));

export const changePassword = (api: ApiClient, oldPassword: string, newPassword: string) =>
  api.unwrap(api.POST('/api/v1/auth/password', { body: { old: oldPassword, new: newPassword } }));

// ---- 用量 ----

/** 用户用量报表；range=custom 时需要 from / to，tz 为时区偏移。 */
export const getUserUsage = (api: ApiClient, query?: Query<'getUserUsage'>) =>
  api.unwrap(api.GET('/api/v1/user/usage', { params: { query } }));

// ---- 设备 ----

export const listDevices = (api: ApiClient) => api.unwrap(api.GET('/api/v1/devices'));

/** 设置设备授权级别，可同时改名。 */
export const setDeviceGrant = (api: ApiClient, runnerId: string, body: Body<'setDeviceGrant'>) =>
  api.unwrap(api.PUT('/api/v1/devices/{runnerID}/grant', { params: { path: { runnerID: runnerId } }, body }));

export const deleteDevice = (api: ApiClient, runnerId: string) =>
  api.unwrap(api.DELETE('/api/v1/devices/{runnerID}', { params: { path: { runnerID: runnerId } } }));

/** 删除该设备上记住的一条放行规则，返回剩余的 allow_rules。 */
export const deleteDeviceRule = (api: ApiClient, runnerId: string, rule: string) =>
  api.unwrap(
    api.DELETE('/api/v1/devices/{runnerID}/rules', { params: { path: { runnerID: runnerId }, query: { rule } } }),
  );

// ---- 云机器 / 沙箱 / 运行端 ----

export const getMachineStatus = (api: ApiClient) => api.unwrap(api.GET('/api/v1/machine'));

/** 唤醒云机器；冷启动较慢，超时策略见 policies.ts。 */
export const wakeMachine = (api: ApiClient) => api.unwrap(api.POST('/api/v1/machine/wake'));

/**
 * 签发云电脑 noVNC 远程桌面的启动地址（相对路径，含 2 分钟有效的 ticket）。
 * 云电脑未就绪时服务端返回 409 machine_not_ready。
 */
export const createDesktopSession = (api: ApiClient) => api.unwrap(api.POST('/api/v1/machine/desktop/session'));

export const listSandboxes = (api: ApiClient) => api.unwrap(api.GET('/api/v1/sandboxes'));

export const provisionSandbox = (api: ApiClient, body?: Schemas['ProvisionSandboxRequest']) =>
  api.unwrap(api.POST('/api/v1/sandboxes', { body }));

export const releaseSandbox = (api: ApiClient, sandboxId: string) =>
  api.unwrap(api.DELETE('/api/v1/sandboxes/{sandboxID}', { params: { path: { sandboxID: sandboxId } } }));

export const listRunners = (api: ApiClient) => api.unwrap(api.GET('/api/v1/runners'));
