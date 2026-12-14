import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import type { ChatMessageView } from '../transport/c2.ts';
import { loadSearchHistory, searchableMessages, searchExcerpt, type SearchMember } from './teamSearch.ts';

const member: SearchMember = { bot_id: 'a', session_id: 's' };
const message: ChatMessageView = { id: 'm', session_id: 's', direction: 'out', peer: 'user', text: '任务进展', created_at_ms: 1 };

test('search indexes only the resident user exchange and visible attachment names', () => {
  const page = {
    session: member,
    messages: [
      { ...message, text: '商量', peer: 'bot_other' },
      { ...message, session_id: 'other' },
      { ...message, text: '', attachments: [{ name: '周报.md', kind: 'file' as const, path: '/workspace/private' }] },
      { ...message, id: 'm2', text: '  请\n 整理\t周报 ', direction: 'in' as const },
      { ...message, id: 'm3', text: '已完成 **18 项任务**。' },
    ],
    notes: '私人记录',
    queue: [{ prompt: '排队中' }],
  };
  assert.deepEqual(searchableMessages(member, page), [
    { id: 'm', text: '周报.md', at: 1, fromUser: false },
    { id: 'm2', text: '请 整理 周报', at: 1, fromUser: true },
    { id: 'm3', text: '已完成 18 项任务。', at: 1, fromUser: false },
  ]);
  assert.throws(() => searchableMessages(member, { ...page, session: { ...member, bot_id: 'other' } }));
  assert.throws(() => searchableMessages(member, { ...page, session: { ...member, session_id: 'other' } }));
  assert.equal(searchExcerpt('A'.repeat(100) + 'release', 'RELEASE'), '…' + 'A'.repeat(12) + 'release');
});

const members = Array.from({ length: 9 }, (_, i) => ({ bot_id: 'a', session_id: String(i) }));

test('history reads have limited concurrency and individual failures stay retryable', async () => {
  let active = 0;
  let peak = 0;
  const failed: string[] = [];
  const done: string[] = [];
  await loadSearchHistory(members, async session_id => {
    active++;
    peak = Math.max(peak, active);
    await setImmediate();
    active--;
    if (session_id === '5') throw new Error('offline');
    return { session: { ...member, session_id }, messages: [] };
  }, new AbortController().signal, (id, rows) => (rows ? done : failed).push(id));
  assert.equal(peak, 3);
  assert.equal(done.length, members.length - 1);
  assert.deepEqual(failed, ['5']);
});

test('closing the dialog stops the queue and discards late results', async () => {
  const abort = new AbortController();
  let reads = 0;
  await loadSearchHistory(members, async session_id => {
    reads++;
    await setImmediate();
    abort.abort();
    return { session: { ...member, session_id }, messages: [] };
  }, abort.signal, () => assert.fail('stale update'));
  assert.equal(reads, 3);
});
