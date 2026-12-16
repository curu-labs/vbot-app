import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import I18n from '@vbot/ui/i18n/index.ts';

type Cloud = Pick<CloudBotBridgeController, 'callCloudRpc'>;
interface WorkspaceSnapshot {
  files?: string[];
  top_files?: string[];
}

// C2 按整台云电脑返回快照。保留当前同事目录、共享区和普通文件，隐藏其他同事的私有目录。
export function visibleWorkspacePath(path: string, botId?: string) {
  const relative = path.replace(/^\/workspace\//, '').replace(/^(\.\/)+/, '');
  if (!relative || relative.endsWith('/') || /^(?:\/|[a-zA-Z]:)|\\|(?:^|\/)\.\.(?:$|\/)/.test(relative)) return false;
  return !relative.startsWith('bots/') || Boolean(botId && relative.startsWith(`bots/${botId}/`));
}

export async function listCloudFiles(controller: Cloud, runnerId: string, botId?: string) {
  const snapshot = await controller.callCloudRpc<WorkspaceSnapshot>('workspace.files', {
    runner_id: runnerId, max_files: 500,
  });
  // 当前 Runner 的 top_files 还包含以斜线结尾的目录。只把可读文件交给文件树。
  const entries = snapshot.top_files ?? snapshot.files ?? [];
  const files = new Set<string>();
  for (const path of entries) {
    if (typeof path === 'string' && visibleWorkspacePath(path, botId)) files.add(path);
  }
  return [...files];
}

export async function readCloudFile(controller: Cloud, runnerId: string, path: string) {
  const result = await controller.callCloudRpc<{ path: string; content: string }>('workspace.read_file', {
    runner_id: runnerId, path: path.replace(/^\/workspace\//, ''),
  });
  if (typeof result?.content !== 'string') throw new Error(I18n.isZh() ? '云端未返回文件内容。' : 'The cloud returned no file content.');
  return result;
}
