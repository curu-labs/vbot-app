/**
 * 岗位「工具白名单」可选的工具清单。
 * 来源：controld 的 IsToolPermittedForBot —— 只有这些工具受白名单约束；
 * 记忆、定时任务、交付文件、技能等基础能力和 mcp__ 应用工具不受限，所以不在这里。
 * shortcut: 清单是前端静态维护的，后端新增受限工具时要同步这里；有 tools.list 接口后改为读取。
 */
export interface ToolEntry {
  /** 写进 tools_allowlist 的名字（后端按大小写不敏感匹配）。 */
  name: string;
  title: string;
  desc: string;
  /** 只读 = 不会改动文件、网页或外部系统。 */
  readOnly: boolean;
}

export interface ToolGroup {
  id: string;
  title: string;
  tools: ToolEntry[];
}

export const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'workspace',
    title: '办公电脑里的文件与命令',
    tools: [
      { name: 'Read', title: '读取文件', desc: '查看工作区里的文档、报告和数据文件。', readOnly: true },
      { name: 'Glob', title: '查找文件', desc: '按文件名规则列出工作区里的文件。', readOnly: true },
      { name: 'Grep', title: '搜索内容', desc: '在工作区文件里搜索文字。', readOnly: true },
      { name: 'Write', title: '写入文件', desc: '新建文件或覆盖已有文件。', readOnly: false },
      { name: 'Edit', title: '修改文件', desc: '替换文件中的部分内容。', readOnly: false },
      { name: 'Bash', title: '运行命令', desc: '在工作区终端里执行命令。', readOnly: false },
      { name: 'TaskOutput', title: '查看后台任务', desc: '读取后台命令的输出。', readOnly: true },
      { name: 'TaskStop', title: '停止后台任务', desc: '结束正在后台运行的命令。', readOnly: false },
    ],
  },
  {
    id: 'web',
    title: '上网',
    tools: [
      { name: 'web_search', title: '搜索网页', desc: '用搜索引擎查资料。', readOnly: true },
      { name: 'browser_open', title: '打开网页', desc: '在浏览器里打开一个地址。', readOnly: false },
      { name: 'browser_snapshot', title: '读取页面', desc: '读取当前页面上的内容和可操作元素。', readOnly: true },
      { name: 'browser_screenshot', title: '页面截图', desc: '截取当前页面画面。', readOnly: true },
      { name: 'browser_tabs', title: '管理标签页', desc: '查看、切换或关闭浏览器标签页。', readOnly: false },
      { name: 'browser_click', title: '点击页面', desc: '点击页面上的按钮或链接。', readOnly: false },
      { name: 'browser_type', title: '输入文字', desc: '在页面输入框里填写内容。', readOnly: false },
      { name: 'browser_press', title: '按键', desc: '在页面上按下键盘按键。', readOnly: false },
      { name: 'browser_upload', title: '上传文件', desc: '把文件上传到网页表单。', readOnly: false },
    ],
  },
  {
    id: 'device',
    title: '我的电脑',
    tools: [
      { name: 'local__read', title: '读取本机文件', desc: '用户明确要求时，读取已连接目录里的文件。', readOnly: true },
      { name: 'local__glob', title: '查找本机文件', desc: '在已连接目录里按文件名查找。', readOnly: true },
      { name: 'local__grep', title: '搜索本机内容', desc: '在已连接目录里搜索文字。', readOnly: true },
      { name: 'local__write', title: '写入本机文件', desc: '在已连接目录里新建或覆盖文件。', readOnly: false },
      { name: 'local__edit', title: '修改本机文件', desc: '修改已连接目录里的文件内容。', readOnly: false },
      { name: 'local__bash', title: '在本机运行命令', desc: '在你的电脑上执行命令。', readOnly: false },
    ],
  },
  {
    id: 'repo',
    title: '代码仓库',
    tools: [
      { name: 'repo_list', title: '查看仓库', desc: '列出可访问的代码仓库。', readOnly: true },
      { name: 'pr_list', title: '查看合并请求', desc: '列出仓库里的合并请求。', readOnly: true },
      { name: 'pr_fetch', title: '读取合并请求', desc: '读取合并请求的改动和讨论。', readOnly: true },
      { name: 'pr_comment', title: '评论合并请求', desc: '在合并请求下发表评论。', readOnly: false },
      { name: 'pr_resolve_thread', title: '解决评论讨论', desc: '把合并请求里的讨论标为已解决。', readOnly: false },
    ],
  },
  {
    id: 'coding',
    title: '研发任务',
    tools: [
      { name: 'coder_workspaces_list', title: '查看研发工作区', desc: '列出可用的研发工作区。', readOnly: true },
      { name: 'coder_workspace_wake', title: '唤醒研发工作区', desc: '启动已休眠的研发工作区。', readOnly: false },
      { name: 'vcoder_task_dispatch', title: '委派研发任务', desc: '把编码任务交给研发工作区执行。', readOnly: false },
      { name: 'vcoder_task_status', title: '查看任务进度', desc: '查询已委派任务的状态。', readOnly: true },
      { name: 'vcoder_task_steer', title: '追加任务指示', desc: '给进行中的任务补充要求。', readOnly: false },
      { name: 'vcoder_task_cancel', title: '取消研发任务', desc: '终止进行中的任务。', readOnly: false },
    ],
  },
];

export const ALL_TOOLS: ToolEntry[] = TOOL_GROUPS.flatMap((g) => g.tools);

/** 白名单为空 = 不限制，等同全部开启。名字按大小写不敏感匹配，和后端一致。 */
export function enabledToolNames(allowlist: string[]): Set<string> {
  if (allowlist.length === 0) return new Set(ALL_TOOLS.map((t) => t.name));
  const lower = new Set(allowlist.map((n) => n.trim().toLowerCase()));
  return new Set(ALL_TOOLS.filter((t) => lower.has(t.name.toLowerCase())).map((t) => t.name));
}

/** 清单里没有的名字（旧数据、手写的）原样保留，避免保存时被悄悄丢掉。 */
export function unknownToolNames(allowlist: string[]): string[] {
  const known = new Set(ALL_TOOLS.map((t) => t.name.toLowerCase()));
  return allowlist.map((n) => n.trim()).filter((n) => n && !known.has(n.toLowerCase()));
}

/** 全部开启且没有自定义项时存空数组（不限制），这样后端以后新增的工具也默认可用。 */
export function toAllowlist(enabled: Set<string>, extras: string[]): string[] {
  if (extras.length === 0 && ALL_TOOLS.every((t) => enabled.has(t.name))) return [];
  return [...ALL_TOOLS.filter((t) => enabled.has(t.name)).map((t) => t.name), ...extras];
}
