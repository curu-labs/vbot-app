import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { RemoteMcpToolItem } from '../botClient.ts';

const tool = (over: Partial<RemoteMcpToolItem> = {}): RemoteMcpToolItem => ({
  name: 'create_issue', exposed_name: 'github__create_issue', description: 'Create an issue.', read_only: false, ...over,
});

test('tool permission rows: read-only vs editable, labels and the no-squash guard', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    logLevel: 'error',
  });
  t.after(() => vite.close());
  const { ToolPermRow } = await vite.ssrLoadModule('/src/components/ToolPermRow.tsx') as typeof import('./ToolPermRow.tsx');
  const render = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(ToolPermRow, { tool: tool(), zh: true, mode: 'ask', ...props } as never));

  // 只读：只显示当前权限文字，没有可点的单选组（应用连接详情不属于某位同事）
  const readOnly = render({ mode: 'allow' });
  assert.match(readOnly, /总是允许/);
  assert.doesNotMatch(readOnly, /role="radiogroup"|role="radio"/);

  // 可编辑：三个选项，只有当前权限为选中
  const editable = render({ mode: 'deny', onMode: () => {} });
  assert.equal((editable.match(/role="radio"/g) ?? []).length, 3);
  assert.equal((editable.match(/aria-checked="true"/g) ?? []).length, 1);
  assert.match(editable, /data-mode="deny"/);
  for (const label of ['总是允许', '每次询问', '禁止']) assert.match(editable, new RegExp(label));

  // 工具自己声明的读写属性，用词和同事详情一致
  assert.match(render({ tool: tool({ read_only: true }) }), /标注只读/);
  assert.match(render({ tool: tool({ read_only: false }) }), /可能修改数据/);
  assert.match(render({ zh: false, tool: tool({ read_only: true }) }), /Marked read-only/);

  // 回归：行带 overflow-hidden，放进固定高度的 flex 列里会被压成一条线，必须 shrink-0
  assert.match(editable, /data-slot="tool-perm-row"[^>]*class="[^"]*\bshrink-0\b/);

  // 描述默认折叠，展开按钮可被读屏识别
  assert.match(editable, /aria-expanded="false"/);
  assert.doesNotMatch(editable, /data-slot="tool-perm-desc"/);
});
