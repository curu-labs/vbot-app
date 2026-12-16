import type { DeliverableContentInfo } from '../botClient.ts';

// Keep in sync with the workspace file RPC. A file extension alone never authorizes a preview.
export const PREVIEW_LIMIT = 1 << 20;
export const DOWNLOAD_LIMIT = 10 << 20;
const MAX_ROWS = 201; // One header row and up to 200 records.
const MAX_COLUMNS = 40;

export interface SheetPreview {
  rows: string[][];
  truncated: boolean;
}

function withinLimit({ size, content_base64: base64 }: Pick<DeliverableContentInfo, 'size' | 'content_base64'>, limit: number) {
  if (!Number.isSafeInteger(size) || size < 0 || size > limit || typeof base64 !== 'string') return false;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return base64.length % 4 === 0 && base64.length / 4 * 3 - padding <= limit;
}

export function canDownload(content: Pick<DeliverableContentInfo, 'size' | 'content_base64'>) {
  return withinLimit(content, DOWNLOAD_LIMIT);
}

/** 链接类交付物只显示域名，不显示完整地址；不是网址就原样返回。 */
export function deliverableHost(ref: string): string {
  try {
    return new URL(ref).host;
  } catch {
    return ref;
  }
}

/** CSV and TSV can contain quoted separators, doubled quotes and embedded CRLFs.
 * Malformed quoting falls back to the original text rather than guessing column boundaries. */
export function parseSheet(text: string, delimiter: ',' | '\t'): SheetPreview | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  let truncated = false;
  const finishField = () => {
    if (row.length < MAX_COLUMNS) row.push(field);
    else truncated = true;
    field = '';
    closed = false;
  };
  for (let i = text.startsWith('\uFEFF') ? 1 : 0; i < text.length; i++) {
    if (rows.length === MAX_ROWS) return { rows, truncated: true };
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (ch === delimiter) {
      finishField();
    } else if (ch === '\r' || ch === '\n') {
      finishField();
      rows.push(row);
      row = [];
      if (ch === '\r' && text[i + 1] === '\n') i++;
    } else if (closed) {
      return null;
    } else if (ch === '"') {
      if (field !== '') return null;
      quoted = true;
    } else {
      field += ch;
    }
  }
  if (quoted) return null;
  if (row.length || field || closed) {
    finishField();
    rows.push(row);
  }
  return rows.length ? { rows, truncated } : null;
}

type FilePreview =
  | { kind: 'image'; src: string }
  | { kind: 'markdown'; text: string }
  | { kind: 'sheet'; text: string; sheet: SheetPreview }
  | { kind: 'text'; text: string }
  | { kind: 'download' };

export function previewDeliverable(content: DeliverableContentInfo, fileName: string): FilePreview {
  const blocked = { kind: 'download' } as const;
  if (content.inline_safe !== true || !withinLimit(content, PREVIEW_LIMIT) ||
      typeof content.content_type !== 'string') return blocked;
  const mime = content.content_type.split(';', 1)[0].trim().toLowerCase();
  if (/^image\/(png|jpeg|webp|gif)$/.test(mime)) {
    return { kind: 'image', src: `data:${mime};base64,${content.content_base64}` };
  }
  const text = content.text;
  if (typeof text !== 'string' || text.length > PREVIEW_LIMIT || text.includes('\0') ||
      new TextEncoder().encode(text).byteLength > PREVIEW_LIMIT) return blocked;
  const plain = mime === 'text/plain';
  if (mime === 'text/csv' || mime === 'text/tab-separated-values' || (plain && /\.(?:csv|tsv)$/i.test(fileName))) {
    const tsv = mime === 'text/tab-separated-values' || (plain && /\.tsv$/i.test(fileName));
    const sheet = parseSheet(text, tsv ? '\t' : ',');
    return sheet ? { kind: 'sheet', text, sheet } : { kind: 'text', text };
  }
  if (mime === 'text/markdown' || (plain && /\.(?:md|markdown)$/i.test(fileName))) {
    // Avoid blocking the workbench on very large rich documents. Text is still fully readable.
    return { kind: text.length <= 128 * 1024 ? 'markdown' : 'text', text };
  }
  return plain ? { kind: 'text', text } : blocked;
}
