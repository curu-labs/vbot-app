/**
 * 契约版本协商：比较客户端构建所依据的契约版本与服务端版本（按语义化版本）。
 *
 * | 情况                       | 结论           | 处理                         |
 * | 主版本不同                 | incompatible   | 阻止进入工作台               |
 * | 主版本相同，服务端次版本高 | server_newer   | 正常使用，记日志             |
 * | 主版本相同，服务端次版本低 | server_older   | 正常使用，界面给可关闭的提示 |
 * | 服务端未提供 / 格式非法    | unknown        | 跳过检查                     |
 */
import type { ApiClient } from './client.ts';
import { CONTRACT_VERSION } from './generated/contract.ts';

export type VersionVerdict =
  | { kind: 'compatible'; client: string; server: string }
  | { kind: 'server_newer'; client: string; server: string }
  | { kind: 'server_older'; client: string; server: string }
  | { kind: 'incompatible'; client: string; server: string }
  | { kind: 'unknown'; client: string };

function parse(version: string | undefined): [number, number, number] | undefined {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version?.trim() ?? '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

export function compareContractVersion(client: string, server: string | undefined): VersionVerdict {
  const c = parse(client);
  const s = parse(server);
  if (!c || !s || server === undefined) return { kind: 'unknown', client };
  if (c[0] !== s[0]) return { kind: 'incompatible', client, server };
  if (s[1] > c[1]) return { kind: 'server_newer', client, server };
  if (s[1] < c[1]) return { kind: 'server_older', client, server };
  return { kind: 'compatible', client, server };
}

/**
 * 读取服务端契约版本：GET /auth/config 的 c2_version 字段。
 * 该字段尚未进入契约（待后端补充），因此按可选字段宽松读取；请求失败也视为未知，不阻塞连接。
 */
export async function fetchServerContractVersion(api: ApiClient): Promise<string | undefined> {
  try {
    const cfg = (await api.unwrap(api.GET('/auth/config'))) as { c2_version?: unknown } | undefined;
    return typeof cfg?.c2_version === 'string' ? cfg.c2_version : undefined;
  } catch {
    return undefined;
  }
}

export async function negotiateVersion(api: ApiClient): Promise<VersionVerdict> {
  return compareContractVersion(CONTRACT_VERSION, await fetchServerContractVersion(api));
}
