/**
 * 契约版本协商：服务端在 GET /auth/config 下发 min_client_contract（最低客户端契约版本）和
 * 可选的 max_client_contract（仅回滚等应急场景设置的上限）。
 *
 * | 情况                                  | 结论           | 处理                               |
 * | 客户端低于 min_client_contract         | incompatible   | 阻止进入工作台，触发强制更新       |
 * | 客户端高于 max_client_contract         | client_too_new | 不阻止使用，界面显示可关闭提示；不触发更新 |
 * | 其余                                  | compatible     | 正常使用                           |
 * | 两个字段都未提供 / 格式非法 / 请求失败 | unknown        | 跳过检查                           |
 */
import type { ApiClient } from './client.ts';
import { CONTRACT_VERSION } from './generated/contract.ts';

export type VersionVerdict =
  | { kind: 'compatible'; client: string }
  | { kind: 'incompatible'; client: string; minClient: string }
  | { kind: 'client_too_new'; client: string; maxClient: string }
  | { kind: 'unknown'; client: string };

type Triple = [number, number, number];

function parse(version: string | undefined): Triple | undefined {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version?.trim() ?? '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

function lessThan(a: Triple, b: Triple): boolean {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

export function compareContractVersion(client: string, minClient?: string, maxClient?: string): VersionVerdict {
  const c = parse(client);
  const min = parse(minClient);
  const max = parse(maxClient);
  if (!c || (!min && !max)) return { kind: 'unknown', client };
  if (min && minClient !== undefined && lessThan(c, min)) return { kind: 'incompatible', client, minClient };
  if (max && maxClient !== undefined && lessThan(max, c)) return { kind: 'client_too_new', client, maxClient };
  return { kind: 'compatible', client };
}

/** 读取 GET /auth/config 的 min/max_client_contract；字段可选，请求失败也视为未知，不阻塞连接。 */
export async function fetchContractBounds(api: ApiClient): Promise<{ minClient?: string; maxClient?: string }> {
  try {
    const cfg = (await api.unwrap(api.GET('/auth/config'))) as
      | { min_client_contract?: unknown; max_client_contract?: unknown }
      | undefined;
    return {
      minClient: typeof cfg?.min_client_contract === 'string' ? cfg.min_client_contract : undefined,
      maxClient: typeof cfg?.max_client_contract === 'string' ? cfg.max_client_contract : undefined,
    };
  } catch {
    return {};
  }
}

export async function negotiateVersion(api: ApiClient): Promise<VersionVerdict> {
  const { minClient, maxClient } = await fetchContractBounds(api);
  return compareContractVersion(CONTRACT_VERSION, minClient, maxClient);
}
