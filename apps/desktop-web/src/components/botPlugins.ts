/**
 * Bot 模板 / 导入文件里的插件声明（{app, tools}）。
 * 模板创建：默认全选、可取消，随创建请求发给后端自动授权已连接的插件。
 * 导入：必须逐项人工确认，后端导入接口从不自动授权。
 */
import type { components } from '../api/types.ts';

export type BotPluginRef = components['schemas']['BotPluginRef'];
export type PluginToolRef = components['schemas']['PluginToolView'];

/** 从 BotSpec JSON 取出形状合法的 plugins；形状不对的条目丢弃，导入本身不因此失败。 */
export function parseSpecPlugins(raw: unknown): BotPluginRef[] {
  const list = (raw as { plugins?: unknown } | null)?.plugins;
  if (!Array.isArray(list)) return [];
  const out: BotPluginRef[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const { app, tools } = item as { app?: unknown; tools?: unknown };
    if (typeof app !== 'string' || !app.trim() || !Array.isArray(tools)) continue;
    const names = tools.filter((t): t is string => typeof t === 'string' && !!t.trim());
    if (names.length) out.push({ app: app.trim(), tools: names });
  }
  return out;
}

/** 全选状态：app → 选中的工具名。 */
export type PluginSelection = Record<string, string[]>;

export function selectAllPlugins(plugins: BotPluginRef[]): PluginSelection {
  return Object.fromEntries(plugins.map((p) => [p.app, [...(p.tools ?? [])]]));
}

export function togglePluginTool(sel: PluginSelection, app: string, tool: string): PluginSelection {
  const cur = sel[app] ?? [];
  return { ...sel, [app]: cur.includes(tool) ? cur.filter((t) => t !== tool) : [...cur, tool] };
}

/** 把选择状态转回请求体；一个工具都没选的插件不授权。 */
export function selectedPlugins(plugins: BotPluginRef[], sel: PluginSelection): BotPluginRef[] {
  return plugins
    .map((p) => ({ app: p.app, tools: (sel[p.app] ?? []).filter((t) => (p.tools ?? []).includes(t)) }))
    .filter((p) => p.tools.length > 0);
}

/**
 * 授权请求体的 tool_perms：勾选的 allow，该插件声明里未勾选的 deny。
 * catalogTools 是目录里该插件的声明工具；找不到声明时只写 allow（后端仍只暴露已连接插件）。
 */
export function confirmedToolPerms(tools: string[], catalogTools: PluginToolRef[] | undefined): Record<string, 'allow' | 'deny'> {
  const perms: Record<string, 'allow' | 'deny'> = Object.fromEntries(tools.map((t) => [t, 'allow' as const]));
  for (const t of catalogTools ?? []) if (!(t.name in perms)) perms[t.name] = 'deny';
  return perms;
}
