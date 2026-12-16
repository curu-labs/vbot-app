import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canDownload, deliverableHost, DOWNLOAD_LIMIT, parseSheet, PREVIEW_LIMIT, previewDeliverable } from './deliverablePreview.ts';
import type { DeliverableContentInfo } from '../botClient.ts';

const file = (text: string, contentType = 'text/plain; charset=utf-8'): DeliverableContentInfo => ({
  deliverable_id: 'del-1',
  name: 'report.md',
  content_type: contentType,
  inline_safe: true,
  size: Buffer.byteLength(text),
  content_base64: Buffer.from(text).toString('base64'),
  text,
});

test('render safe Markdown based on MIME or extension and keep large files in plain text', () => {
  const text = '# 周报\n\n| 任务 | 状态 |\n| --- | --- |\n| API | 已完成 |';
  assert.deepEqual(previewDeliverable(file(text), 'report.MD'), { kind: 'markdown', text });
  assert.deepEqual(previewDeliverable(file(text, 'text/markdown; charset=utf-8'), '周报'), { kind: 'markdown', text });
  assert.deepEqual(previewDeliverable(file(text), 'report.txt'), { kind: 'text', text });
  assert.equal(previewDeliverable(file('a'.repeat(128 * 1024 + 1)), 'report.md').kind, 'text');
});

test('honor the inline policy and disallow active file types independent of file extension', () => {
  for (const type of ['text/plain', 'text/markdown', 'text/csv', 'image/png']) {
    const unsafe = { ...file('blocked', type), inline_safe: false };
    assert.deepEqual(previewDeliverable(unsafe, 'report.csv'), { kind: 'download' });
  }
  for (const type of ['image/svg+xml', 'text/html', 'application/pdf', 'application/javascript']) {
    assert.deepEqual(previewDeliverable(file('<script>', type), 'report.md'), { kind: 'download' });
  }
  assert.equal(previewDeliverable(file('a\0b'), 'report.md').kind, 'download');
  assert.equal(previewDeliverable({ ...file(''), text: undefined }, 'report.md').kind, 'download');
  const png = { ...file('img', 'image/png'), text: undefined };
  assert.deepEqual(previewDeliverable(png, 'pic.png'), { kind: 'image', src: 'data:image/png;base64,aW1n' });
});

test('enforce both preview and download limits independently of the size claimed', () => {
  const text = file('a'.repeat(PREVIEW_LIMIT));
  assert.equal(previewDeliverable(text, 'report.txt').kind, 'text');
  assert.equal(previewDeliverable({ ...text, size: PREVIEW_LIMIT + 1 }, 'report.txt').kind, 'download');
  assert.equal(previewDeliverable({ ...text, text: '字'.repeat(PREVIEW_LIMIT / 2) }, 'report.txt').kind, 'download');
  assert.equal(previewDeliverable({ ...text, content_base64: text.content_base64.replace(/==$/, 'AA') }, 'report.txt').kind, 'download');
  assert.equal(canDownload({ ...text, size: DOWNLOAD_LIMIT }), true);
  assert.equal(canDownload({ ...text, size: DOWNLOAD_LIMIT + 1 }), false);
  assert.equal(canDownload({ ...text, size: -1 }), false);
  assert.equal(canDownload({ ...text, content_base64: 'A'.repeat(Math.ceil(DOWNLOAD_LIMIT / 3) * 4) }), false);
});

test('CSV decodes BOM, separators, escaped quotes, multiline values and empty fields', () => {
  const text = '\ufeff"Owner","Description",Last\r\n"Lee, Ray","Test ""test""\r\nNext",\r\n,,';
  assert.deepEqual(previewDeliverable(file(text), 'data.csv'), {
    kind: 'sheet',
    text,
    sheet: { rows: [['Owner', 'Description', 'Last'], ['Lee, Ray', 'Test "test"\r\nNext', ''], ['', '', '']], truncated: false },
  });
  assert.deepEqual(parseSheet('a,b\n""', ','), { rows: [['a', 'b'], ['']], truncated: false });
  assert.equal(previewDeliverable(file(text, 'text/csv; charset=utf-8'), 'Sheet').kind, 'sheet');
});

test('TSV preserves quoted tabs and cell contents verbatim', () => {
  const text = 'Owner\tDetail\n"Lee\tRay"\t=SUM(1,2)';
  const sheet = { rows: [['Owner', 'Detail'], ['Lee\tRay', '=SUM(1,2)']], truncated: false };
  assert.deepEqual(previewDeliverable(file(text), 'sheet.TSV'), { kind: 'sheet', text, sheet });
  assert.deepEqual(previewDeliverable(file(text, 'text/tab-separated-values'), 'Sheet'), { kind: 'sheet', text, sheet });
});

test('malformed or empty sheets show raw text, oversized sheets retain a source view', () => {
  for (const text of ['abc"def', '"a"x', '"a', '']) {
    assert.deepEqual(previewDeliverable(file(text), 'sheet.csv'), { kind: 'text', text });
  }
  const text = 'a,b\n'.repeat(201);
  assert.equal(parseSheet(text, ',')?.truncated, false);
  const extended = previewDeliverable(file(text + 'more,values'), 'sheet.csv');
  assert.equal(extended.kind, 'sheet');
  assert.equal(extended.sheet.rows.length, 201);
  assert.equal(extended.sheet.truncated, true);
  assert.equal(extended.text, text + 'more,values');
  const wide = parseSheet('a,'.repeat(40) + 'end', ',');
  assert.equal(wide?.rows[0].length, 40);
  assert.equal(wide?.truncated, true);
});

test('link deliverables show only the host; non-URLs are returned unchanged', () => {
  assert.equal(deliverableHost('https://github.com/acme/vbot/pull/12'), 'github.com');
  assert.equal(deliverableHost('http://localhost:8788/x?y=1'), 'localhost:8788');
  assert.equal(deliverableHost('acme/vbot#12'), 'acme/vbot#12');
  assert.equal(deliverableHost('/workspace/report.md'), '/workspace/report.md');
});
