import type { Attachment } from '@vbot/shared';
import type { AttachmentView } from '../transport/c2.ts';
import I18n from '@vbot/ui/i18n/index.ts';

const imageTypes: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif',
};

function mimeFor(name: string, mime?: string) {
  if (mime && mime !== 'application/octet-stream') return mime.toLowerCase();
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return imageTypes[ext] || (ext === 'pdf' ? 'application/pdf' : 'application/octet-stream');
}

function base64Text(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let raw = '';
  for (let start = 0; start < bytes.length; start += 8192) {
    raw += String.fromCharCode(...bytes.subarray(start, start + 8192));
  }
  return btoa(raw);
}

/** Browser file inputs supply data URLs. Pasted snippets may be plain UTF-8. */
export function localFile(item: Attachment) {
  const name = (item.name || item.path || '').split(/[\\/]/).pop()?.trim();
  if (!name || name === '.' || name === '..') throw new Error(I18n.isZh() ? '附件缺少有效文件名，请重新选择。' : 'The attachment has no valid file name. Please select it again.');
  if (item.type === 'folder' || typeof item.content !== 'string') {
    throw new Error(I18n.isZh() ? `无法读取「${name}」的内容，请重新选择文件。` : `Can't read "${name}". Please select the file again.`);
  }
  const header = /^data:([^;,]*)(?:;[^,]*)?;base64,/i.exec(item.content);
  if (!header && /^data:/i.test(item.content)) throw new Error(I18n.isZh() ? `「${name}」文件格式无效，请重新选择。` : `"${name}" is not a valid file. Please select it again.`);
  const content = header ? item.content.slice(header[0].length) : base64Text(item.content);
  const mime = mimeFor(name, header ? header[1] : 'text/plain');
  let size: number;
  try {
    size = atob(content).length;
  } catch {
    throw new Error(I18n.isZh() ? `「${name}」文件内容损坏，请重新选择。` : `"${name}" is corrupted. Please select it again.`);
  }
  if (size > 10 * 1024 * 1024) throw new Error(I18n.isZh() ? `「${name}」超过云端 10 MB 上限。` : `"${name}" exceeds the 10 MB cloud limit.`);
  return { name, mime, content, size };
}

type Upload = (params: { bot_id: string; file_name: string; content_base64: string }) =>
  Promise<{ path: string; size?: number }>;

/** Upload all files before submitting a turn. The server writes uploads/<file_name>,
 * so repeated names must not overwrite attachments from earlier messages. */
export async function uploadChatFiles(botId: string, items: Attachment[], upload: Upload): Promise<AttachmentView[]> {
  if (!botId) throw new Error(I18n.isZh() ? '未找到接收附件的同事，请刷新后重试。' : "Can't find the teammate to receive the attachment. Refresh and try again.");
  const files = items.map(localFile);
  const uploaded: AttachmentView[] = [];
  for (const file of files) {
    try {
      const result = await upload({
        bot_id: botId,
        file_name: `${crypto.randomUUID()}-${file.name}`,
        content_base64: file.content,
      });
      if (!result?.path || (result.size !== undefined && result.size !== file.size)) {
        throw new Error(I18n.isZh() ? '云端返回的文件路径或大小不正确。' : 'The cloud returned an incorrect file path or size.');
      }
      uploaded.push({ kind: 'file', name: file.name, path: result.path, mime_type: file.mime, size_bytes: file.size });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(I18n.isZh() ? `附件「${file.name}」上传失败：${reason}` : `Failed to upload "${file.name}": ${reason}`);
    }
  }
  return uploaded;
}

export type FilePreview =
  | { kind: 'text'; text: string }
  | { kind: 'image'; src: string }
  | { kind: 'binary' };

export function previewLocalFile(item: Attachment): FilePreview {
  const { content, mime } = localFile(item);
  if (Object.values(imageTypes).includes(mime)) return { kind: 'image', src: `data:${mime};base64,${content}` };
  if (mime === 'application/pdf') return { kind: 'binary' };
  const raw = atob(content);
  if (raw.includes('\0')) return { kind: 'binary' };
  try {
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    return { kind: 'text', text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { kind: 'binary' };
  }
}

/** workspace.read_file wraps fs.read, which returns numbered text or an
 * image envelope. Always use the employee's cloud runner, not the selected PC. */
export async function previewWorkspaceFile(
  item: Attachment,
  runnerId: string,
  read: (params: { runner_id: string; path: string }) => Promise<{ content: string }>,
): Promise<FilePreview> {
  const mime = mimeFor(item.name || item.path || '', item.mimeType);
  if (mime === 'application/pdf' || (mime.startsWith('image/') && !/^image\/(png|jpeg|gif|webp)$/.test(mime))) {
    return { kind: 'binary' };
  }
  const path = item.path?.replace(/^\/workspace\//, '');
  if (!path || /^(?:\/|[a-zA-Z]:)|\\|(?:^|\/)\.\.(?:$|\/)/.test(path)) {
    throw new Error(I18n.isZh() ? '附件路径不在云工作区内。' : 'The attachment path is outside the cloud workspace.');
  }
  if (!runnerId) throw new Error(I18n.isZh() ? '尚未连接到这位同事的云电脑。' : "Not connected to this teammate's cloud computer.");
  const result = await read({ runner_id: runnerId, path });
  if (typeof result?.content !== 'string') throw new Error(I18n.isZh() ? '云端未返回文件内容。' : 'The cloud returned no file content.');
  const preview = parseWorkspacePreview(result.content);
  return preview.kind === 'text' && (item.type === 'image' || mime.startsWith('image/')) ? { kind: 'binary' } : preview;
}

export function parseWorkspacePreview(content: string): FilePreview {
  const image = /^\[image:(image\/(?:png|jpeg|gif|webp));bytes=(\d+);base64=([a-zA-Z0-9+/]+=*)\]$/.exec(content);
  if (image) {
    if (atob(image[3]).length !== Number(image[2])) throw new Error(I18n.isZh() ? '云端图片传输不完整，请重试。' : 'The image transfer from the cloud was incomplete. Please try again.');
    return { kind: 'image', src: `data:${image[1]};base64,${image[3]}` };
  }
  if (content.includes('\0')) return { kind: 'binary' };
  if (content === '<system-reminder>Warning: the file exists but is empty.</system-reminder>\n') {
    return { kind: 'text', text: '' };
  }
  return { kind: 'text', text: content.startsWith('     1\t') ? content.replace(/^ *\d+\t/gm, '') : content };
}
