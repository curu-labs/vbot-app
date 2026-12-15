import type { StreamEntryView } from '../transport/c2.ts';

// bot_export 的工具结果文案由后端生成（vbot-controld market_share_rpc.go executeMarketShareTool），草稿 ID 从里面取。
const DRAFT_ID_RE = /Draft ID:\s*(drf_[A-Za-z0-9]+)/;

export interface ExportDraft {
  id: string;
  /** bot_export 返回结果的时间（毫秒），用来把卡片放到它之后的第一条回复下面。 */
  at: number;
}

/**
 * session.stream 里所有成功的 bot_export 结果，按时间先后排列。
 * 主对话不含工具调用，只能从这里找；对应 bot-lite 的 export_ready 事件。
 */
export function exportDrafts(entries: readonly StreamEntryView[]): ExportDraft[] {
  const out: ExportDraft[] = [];
  for (const e of [...entries].sort((a, b) => a.seq - b.seq)) {
    if (e.kind !== 'tool_result') continue;
    for (const b of e.blocks ?? []) {
      if (b.type !== 'tool_result' || b.is_error) continue;
      const id = DRAFT_ID_RE.exec(b.content ?? '')?.[1];
      if (id && !out.some((d) => d.id === id)) out.push({ id, at: e.created_at_ms });
    }
  }
  return out;
}
