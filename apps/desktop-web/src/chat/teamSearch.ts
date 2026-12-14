import type { BotSummary } from '../botClient.ts';
import type { SessionHistoryResult } from '../transport/c2.ts';
import { isMainChatMessage } from './c2Chat.ts';

export type SearchMember = Pick<BotSummary, 'bot_id' | 'session_id'>;
export type SearchPage = Pick<SessionHistoryResult, 'messages'> & {
  session: Pick<SessionHistoryResult['session'], 'bot_id' | 'session_id'>;
};
export interface SearchMessage {
  id: string;
  text: string;
  at: number;
  fromUser: boolean;
}

/** The dialog keeps only visible chat text and attachment names. No stream, queue,
 * drafts, approval arguments, workspace paths or private notes enter the index. */
export function searchableMessages(member: SearchMember, page: SearchPage): SearchMessage[] {
  if (page?.session?.session_id !== member.session_id || page.session.bot_id !== member.bot_id || !Array.isArray(page.messages)) {
    throw new Error('Unexpected session history');
  }
  const messages: SearchMessage[] = [];
  for (const message of page.messages) {
    if (!message?.id || message.session_id !== member.session_id || !isMainChatMessage(message) ||
      (message.direction !== 'in' && message.direction !== 'out')) continue;
    const names = (message.attachments ?? []).map(file => file.name).filter(Boolean);
    const body = message.direction === 'out' ? message.text?.replace(/\*\*([^*\n]+)\*\*/g, '$1') : message.text;
    const text = [body, ...names].filter(Boolean).join(' · ').replace(/\s+/gu, ' ').trim();
    if (text) messages.push({ id: message.id, text, at: message.created_at_ms, fromUser: message.direction === 'in' });
  }
  return messages;
}

export async function loadSearchHistory(
  members: SearchMember[],
  load: (sessionId: string) => Promise<SearchPage>,
  signal: AbortSignal,
  receive: (sessionId: string, rows: SearchMessage[] | null) => void,
): Promise<void> {
  let cursor = 0;
  async function worker() {
    while (!signal.aborted && cursor < members.length) {
      const member = members[cursor++];
      let rows: SearchMessage[] | null;
      try {
        rows = searchableMessages(member, await load(member.session_id));
      } catch {
        // A failed session is retryable and must not erase matches from other sessions.
        rows = null;
      }
      if (!signal.aborted) receive(member.session_id, rows);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, members.length) }, worker));
}

export function searchExcerpt(text: string, term: string): string {
  const offset = term ? text.toLowerCase().indexOf(term.toLowerCase()) : 0;
  if (offset <= 12) return text.slice(0, 160);
  return '…' + text.slice(offset - 12, offset + 148);
}
