/**
 * 云电脑工作区文件：列出当前同事可见的文件、读取文件内容。
 */
import I18n from '@vbot/ui/i18n/index.ts';
import type { ApiClient } from '../api/client.ts';
import { listWorkspaceFiles, readWorkspaceFile } from '../api/domains/session.ts';

/** 只需要控制器上的接口客户端，便于测试时传入假客户端。 */
type Cloud = { readonly api: ApiClient };

// C2 按整台云电脑返回快照。保留当前同事目录、共享区和普通文件，隐藏其他同事的私有目录。
export function visibleWorkspacePath(path: string, botId?: string) {
  const relative = path.replace(/^\/workspace\//, '').replace(/^(\.\/)+/, '');
  if (!relative || relative.endsWith('/') || /^(?:\/|[a-zA-Z]:)|\\|(?:^|\/)\.\.(?:$|\/)/.test(relative)) return false;
  return !relative.startsWith('bots/') || Boolean(botId && relative.startsWith(`bots/${botId}/`));
}

export async function listCloudFiles(controller: Cloud, runnerId: string, botId?: string) {
  const snapshot = await listWorkspaceFiles(controller.api, runnerId, 500);
  // 当前 Runner 的 top_files 还包含以斜线结尾的目录。只把可读文件交给文件树。
  const entries = snapshot?.top_files ?? [];
  const files = new Set<string>();
  for (const path of entries) {
    if (typeof path === 'string' && visibleWorkspacePath(path, botId)) files.add(path);
  }
  return [...files];
}

export async function readCloudFile(controller: Cloud, runnerId: string, path: string) {
  const result = await readWorkspaceFile(controller.api, runnerId, path.replace(/^\/workspace\//, ''));
  if (typeof result?.content !== 'string') throw new Error(I18n.isZh() ? '云端未返回文件内容。' : 'The cloud returned no file content.');
  return result;
}
