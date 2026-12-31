import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Attachment } from '@vbot/shared';
import { localFile, previewLocalFile, previewWorkspaceFile, uploadChatFiles } from './attachments.ts';
import { bubbleFromMessage, historyToChatMessages } from './c2Chat.ts';
import type { ChatMessageView } from '../transport/c2.ts';
import I18n from '@vbot/ui/i18n/index.ts';

I18n.init('zh-CN');

const text = '会议纪要\n<script>alert(1)</script>';
const encoded = Buffer.from(text).toString('base64');
const draft: Attachment = {
  type: 'file', name: '纪要.md', path: '/Users/person/private/纪要.md',
  content: `data:text/markdown;charset=utf-8;base64,${encoded}`,
};

test('uploads the original bytes to one employee, keeps names, never overwrites previous uploads', async () => {
  const paths = new Set<string>();
  const files = await uploadChatFiles('bot-1', [draft, draft], async ({ bot_id, file_name, content_base64 }) => {
    assert.equal(bot_id, 'bot-1');
    assert.equal(content_base64, encoded);
    assert.match(file_name, /^[^/]+-纪要\.md$/);
    const path = `uploads/${file_name}`;
    paths.add(path);
    return { path, size: Buffer.byteLength(text) };
  });
  assert.equal(paths.size, 2);
  assert.deepEqual(files, [...paths].map((path) => ({
    kind: 'file', name: draft.name, path, mime_type: 'text/markdown', size_bytes: Buffer.byteLength(text),
  })));
  assert.ok(!JSON.stringify(files).includes(encoded));
});

test('preflights all attachments and rejects missing files, failed uploads or invalid replies', async () => {
  const shouldNotUpload = async () => { throw new Error('unexpected upload'); };
  await assert.rejects(uploadChatFiles('', [draft], shouldNotUpload), /同事/);
  await assert.rejects(uploadChatFiles('b', [draft, { type: 'file', path: '/private/report.md' }], shouldNotUpload), /report.md/);
  await assert.rejects(uploadChatFiles('b', [{ ...draft, content: 'data:text/plain;base64,!!!' }], shouldNotUpload), /损坏/);
  await assert.rejects(uploadChatFiles('b', [draft], async () => { throw new Error('offline'); }), /纪要.md.*offline/);
  await assert.rejects(uploadChatFiles('b', [draft], async () => ({ path: 'p', size: 0 })), /大小/);
});

test('local previews preserve Unicode, empty text, and images without interpreting HTML', () => {
  assert.deepEqual(previewLocalFile(draft), { kind: 'text', text });
  assert.equal(localFile({ ...draft, content: text }).content, encoded);
  assert.deepEqual(previewLocalFile({ ...draft, content: 'data:;base64,' }), { kind: 'text', text: '' });
  const content = 'data:image/png;base64,iVBORw==';
  assert.deepEqual(previewLocalFile({ type: 'image', name: 'map.png', content }), { kind: 'image', src: content });
  assert.deepEqual(previewLocalFile({ type: 'file', name: 'a.pdf', content: 'data:application/pdf;base64,JVBERg==' }), { kind: 'binary' });
});

test('replayed files retain the live attachment cards, without losing reports or links', () => {
  const message: ChatMessageView = {
    id: 'm', session_id: 's', peer: 'user', direction: 'in', text: '总结一下', created_at_ms: 1,
    attachments: [
      { kind: 'file', name: 'report.txt', path: 'uploads/report.txt', mime_type: 'text/plain', size_bytes: 22 },
      { kind: 'file', name: 'map.png', deliverable_id: 'd', mime_type: 'image/png' },
      { kind: 'link', name: 'site', url: 'https://example.com' },
    ],
  };
  for (const row of [message, { ...message, id: 'n', direction: 'out' as const }]) {
    const [history] = historyToChatMessages([row]);
    assert.equal(history.attachments?.[0].path, 'uploads/report.txt');
    assert.equal(history.attachments?.[0].sizeBytes, 22);
    assert.equal(history.attachments?.[1].deliverableId, 'd');
    assert.equal(history.attachments?.[1].type, 'image');
    assert.match(history.content, /site/);
    assert.doesNotMatch(history.content, /report.txt|map.png/);
    assert.deepEqual(history.attachments, bubbleFromMessage(row).attachments);
  }
});

test('a reply carries its delivered files as cards in the conversation', () => {
  const [reply] = historyToChatMessages([{
    id: 'm', session_id: 's', peer: 'user', direction: 'out', text: '报告好了', created_at_ms: 1,
    attachments: [{ kind: 'deliverable', name: '周报.md', deliverable_id: 'd1', mime_type: 'text/markdown' }],
  }]);
  assert.equal(reply.content, '报告好了');
  assert.equal(reply.attachments, undefined);
  assert.deepEqual(reply.deliverables, [{
    kind: 'deliverable', deliverable_id: 'd1', name: '周报.md', mime_type: 'text/markdown', size_bytes: undefined,
  }]);
});

test('history reads text from the bot runner, never from a selected PC or a binary path', async () => {
  const file: Attachment = { type: 'file', name: 'report.txt', path: '/workspace/uploads/report.txt' };
  const read = async (params: { runner_id: string; path: string }) => {
    assert.deepEqual(params, { runner_id: 'employee-cloud', path: 'uploads/report.txt' });
    return { content: text };
  };
  assert.deepEqual(await previewWorkspaceFile(file, 'employee-cloud', read), { kind: 'text', text });
  await assert.rejects(previewWorkspaceFile(file, '', read), /云电脑/);
  await assert.rejects(previewWorkspaceFile({ ...file, path: '../file' }, 'runner', read), /路径/);
  assert.deepEqual(await previewWorkspaceFile({ ...file, name: 'a.pdf' }, '', read), { kind: 'binary' });
});

test('decodes the runner’s numbered text and image envelopes without rendering arbitrary data URLs', async () => {
  const load = (content: string) => previewWorkspaceFile(
    { type: 'file', path: 'uploads/note' }, 'bot-runner', async () => ({ content }),
  );
  assert.deepEqual(await load('     1\t标题\n     2\t    内容\n'), { kind: 'text', text: '标题\n    内容\n' });
  assert.deepEqual(await load('[image:image/png;bytes=4;base64=iVBORw==]'), {
    kind: 'image', src: 'data:image/png;base64,iVBORw==',
  });
  await assert.rejects(load('[image:image/png;bytes=40;base64=iVBORw==]'), /不完整/);
  assert.equal((await load('[image:image/svg+xml;bytes=4;base64=iVBORw==]')).kind, 'text');
});

test('attachment errors follow the UI language', () => {
  I18n.init('en-US');
  try {
    assert.throws(() => localFile({ type: 'file', name: 'a.txt', content: 'data:x' } as Attachment), /not a valid file/);
  } finally {
    I18n.init('zh-CN');
  }
});
