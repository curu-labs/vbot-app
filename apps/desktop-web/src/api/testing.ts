/**
 * 测试工具：基于真实 ApiClient + 假 fetch，按“方法 + 契约路径模板”注入响应并记录请求。
 *
 * 复用真实客户端，测试同时覆盖路径参数编码、query 序列化与错误转换，避免测的是假实现。
 *
 *   const fake = createFakeApi({
 *     'GET /api/v1/bots': () => ({ bots: [] }),
 *     'POST /api/v1/bots/{botID}/memories': ({ body }) => ({ id: 'm1', ... }),
 *     'DELETE /api/v1/bots/{botID}': () => fakeResponse(404, { code: 'not_found', message: '不存在' }),
 *   });
 *   await doSomething(fake.api);
 *   assert.deepEqual(fake.calls[0], { method: 'GET', path: '/api/v1/bots', ... });
 */
import { createApiClient, type ApiClient, type ApiConfig } from './client.ts';
import type { paths } from './generated/schema.ts';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type RouteKey = `${Method} ${keyof paths & string}`;

export interface RecordedCall {
  method: string;
  /** 契约路径模板。 */
  path: string;
  /** 从 URL 中解出的路径参数（已解码）。 */
  pathParams: Record<string, string>;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: unknown;
}

/** 处理函数返回普通对象即为 200 JSON；需要其他状态码时返回 fakeResponse(...)。 */
export type FakeHandler = (call: RecordedCall) => unknown | Response | Promise<unknown | Response>;

export function fakeResponse(status: number, body?: unknown, headers: Record<string, string> = {}): Response {
  if (status === 204 || body === undefined) return new Response(null, { status, headers });
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

interface CompiledRoute {
  method: string;
  path: string;
  pattern: RegExp;
  names: string[];
  handler: FakeHandler;
}

function compile(key: string, handler: FakeHandler): CompiledRoute {
  const [method, path] = key.split(' ') as [string, string];
  const names: string[] = [];
  const source = path
    .split(/(\{[^}]+\})/)
    .map((part) => {
      const m = /^\{([^}]+)\}$/.exec(part);
      if (!m) return part.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
      names.push(m[1]!);
      return '([^/]+)';
    })
    .join('');
  return { method, path, pattern: new RegExp(`^${source}$`), names, handler };
}

export interface FakeApi {
  api: ApiClient;
  calls: RecordedCall[];
  /** 假 fetch 本身：需要自行构造客户端的对象（如连接控制器）可直接注入它。 */
  fetchImpl: typeof fetch;
  /** 假服务端的根地址，与 fetchImpl 配套使用。 */
  baseUrl: string;
}

export function createFakeApi(
  handlers: Partial<Record<RouteKey, FakeHandler>>,
  config: Partial<ApiConfig> = {},
): FakeApi {
  const routes = Object.entries(handlers).map(([key, h]) => compile(key, h as FakeHandler));
  const calls: RecordedCall[] = [];

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : new Request(input, init);
    // 与真实 fetch 一致：信号已中止时立即失败。
    if (req.signal.aborted) throw req.signal.reason;
    const url = new URL(req.url);
    const route = routes.find((r) => r.method === req.method && r.pattern.test(url.pathname));
    const text = await req.text();
    let body: unknown = undefined;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    if (!route) {
      return fakeResponse(404, { code: 'not_found', message: `测试未注册的接口：${req.method} ${url.pathname}` });
    }
    const match = route.pattern.exec(url.pathname)!;
    const call: RecordedCall = {
      method: req.method,
      path: route.path,
      pathParams: Object.fromEntries(route.names.map((n, i) => [n, decodeURIComponent(match[i + 1]!)])),
      query: Object.fromEntries(url.searchParams),
      headers: Object.fromEntries(req.headers),
      body,
    };
    calls.push(call);
    const result = await route.handler(call);
    return result instanceof Response ? result : fakeResponse(200, result ?? {});
  };

  const baseUrl = 'http://controld.test';
  const api = createApiClient({
    baseUrl,
    getToken: () => 'test-token',
    sleep: async () => undefined,
    random: () => 0.5,
    ...config,
    fetchImpl: config.fetchImpl ?? (fetchImpl as typeof fetch),
  });
  return { api, calls, fetchImpl: fetchImpl as typeof fetch, baseUrl };
}
