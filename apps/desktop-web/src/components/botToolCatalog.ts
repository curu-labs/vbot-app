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
  titleEn: string;
  desc: string;
  descEn: string;
  /** 只读 = 不会改动文件、网页或外部系统。 */
  readOnly: boolean;
}

export interface ToolGroup {
  id: string;
  title: string;
  titleEn: string;
  tools: ToolEntry[];
}

export const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'workspace',
    title: '办公电脑里的文件与命令',
    titleEn: 'Workspace files & commands',
    tools: [
      { name: 'Read', title: '读取文件', titleEn: 'Read file', desc: '查看工作区里的文档、报告和数据文件。', descEn: 'View documents, reports and data files in the workspace.', readOnly: true },
      { name: 'Glob', title: '查找文件', titleEn: 'Find files', desc: '按文件名规则列出工作区里的文件。', descEn: 'List workspace files by filename pattern.', readOnly: true },
      { name: 'Grep', title: '搜索内容', titleEn: 'Search contents', desc: '在工作区文件里搜索文字。', descEn: 'Search for text in workspace files.', readOnly: true },
      { name: 'Write', title: '写入文件', titleEn: 'Write file', desc: '新建文件或覆盖已有文件。', descEn: 'Create a file or overwrite an existing one.', readOnly: false },
      { name: 'Edit', title: '修改文件', titleEn: 'Edit file', desc: '替换文件中的部分内容。', descEn: 'Replace part of a file\'s contents.', readOnly: false },
      { name: 'Bash', title: '运行命令', titleEn: 'Run command', desc: '在工作区终端里执行命令。', descEn: 'Run commands in the workspace terminal.', readOnly: false },
      { name: 'TaskOutput', title: '查看后台任务', titleEn: 'View background task', desc: '读取后台命令的输出。', descEn: 'Read the output of a background command.', readOnly: true },
      { name: 'TaskStop', title: '停止后台任务', titleEn: 'Stop background task', desc: '结束正在后台运行的命令。', descEn: 'End a command running in the background.', readOnly: false },
    ],
  },
  {
    id: 'web',
    title: '上网',
    titleEn: 'Web',
    tools: [
      { name: 'web_search', title: '搜索网页', titleEn: 'Search the web', desc: '用搜索引擎查资料。', descEn: 'Look things up with a search engine.', readOnly: true },
      { name: 'browser_open', title: '打开网页', titleEn: 'Open page', desc: '在浏览器里打开一个地址。', descEn: 'Open a URL in the browser.', readOnly: false },
      { name: 'browser_snapshot', title: '读取页面', titleEn: 'Read page', desc: '读取当前页面上的内容和可操作元素。', descEn: 'Read the content and interactive elements of the current page.', readOnly: true },
      { name: 'browser_screenshot', title: '页面截图', titleEn: 'Page screenshot', desc: '截取当前页面画面。', descEn: 'Capture the current page.', readOnly: true },
      { name: 'browser_tabs', title: '管理标签页', titleEn: 'Manage tabs', desc: '查看、切换或关闭浏览器标签页。', descEn: 'View, switch or close browser tabs.', readOnly: false },
      { name: 'browser_click', title: '点击页面', titleEn: 'Click on page', desc: '点击页面上的按钮或链接。', descEn: 'Click buttons or links on the page.', readOnly: false },
      { name: 'browser_type', title: '输入文字', titleEn: 'Type text', desc: '在页面输入框里填写内容。', descEn: 'Fill in text fields on the page.', readOnly: false },
      { name: 'browser_press', title: '按键', titleEn: 'Press key', desc: '在页面上按下键盘按键。', descEn: 'Press a keyboard key on the page.', readOnly: false },
      { name: 'browser_upload', title: '上传文件', titleEn: 'Upload file', desc: '把文件上传到网页表单。', descEn: 'Upload a file to a web form.', readOnly: false },
    ],
  },
  {
    id: 'device',
    title: '我的电脑',
    titleEn: 'My computer',
    tools: [
      { name: 'local__read', title: '读取本机文件', titleEn: 'Read local file', desc: '用户明确要求时，读取已连接目录里的文件。', descEn: 'Read files in a connected folder when the user explicitly asks.', readOnly: true },
      { name: 'local__glob', title: '查找本机文件', titleEn: 'Find local files', desc: '在已连接目录里按文件名查找。', descEn: 'Find files by name in a connected folder.', readOnly: true },
      { name: 'local__grep', title: '搜索本机内容', titleEn: 'Search local contents', desc: '在已连接目录里搜索文字。', descEn: 'Search for text in a connected folder.', readOnly: true },
      { name: 'local__write', title: '写入本机文件', titleEn: 'Write local file', desc: '在已连接目录里新建或覆盖文件。', descEn: 'Create or overwrite files in a connected folder.', readOnly: false },
      { name: 'local__edit', title: '修改本机文件', titleEn: 'Edit local file', desc: '修改已连接目录里的文件内容。', descEn: 'Modify file contents in a connected folder.', readOnly: false },
      { name: 'local__bash', title: '在本机运行命令', titleEn: 'Run command locally', desc: '在你的电脑上执行命令。', descEn: 'Run commands on your computer.', readOnly: false },
    ],
  },
  {
    id: 'repo',
    title: '代码仓库',
    titleEn: 'Code repositories',
    tools: [
      { name: 'repo_list', title: '查看仓库', titleEn: 'View repositories', desc: '列出可访问的代码仓库。', descEn: 'List accessible code repositories.', readOnly: true },
      { name: 'pr_list', title: '查看合并请求', titleEn: 'View pull requests', desc: '列出仓库里的合并请求。', descEn: 'List pull requests in a repository.', readOnly: true },
      { name: 'pr_fetch', title: '读取合并请求', titleEn: 'Read pull request', desc: '读取合并请求的改动和讨论。', descEn: 'Read the changes and discussion of a pull request.', readOnly: true },
      { name: 'pr_comment', title: '评论合并请求', titleEn: 'Comment on pull request', desc: '在合并请求下发表评论。', descEn: 'Post a comment on a pull request.', readOnly: false },
      { name: 'pr_resolve_thread', title: '解决评论讨论', titleEn: 'Resolve discussion', desc: '把合并请求里的讨论标为已解决。', descEn: 'Mark a pull request discussion as resolved.', readOnly: false },
    ],
  },
  {
    id: 'channel',
    title: '消息渠道',
    titleEn: 'Messaging channels',
    tools: [
      { name: 'notify_channel', title: '发送渠道通知', titleEn: 'Send channel notification', desc: '向已绑定的外部消息渠道发送通知。', descEn: 'Send a notification to a linked messaging channel.', readOnly: false },
      { name: 'channel_connect', title: '连接消息渠道', titleEn: 'Connect messaging channel', desc: '引导连接外部消息渠道应用。', descEn: 'Guide connecting an external messaging channel.', readOnly: false },
      { name: 'channel_pair', title: '配对消息渠道', titleEn: 'Pair messaging channel', desc: '引导绑定外部消息渠道账号。', descEn: 'Guide pairing an external messaging channel account.', readOnly: false },
    ],
  },
  {
    id: 'coding',
    title: '研发任务',
    titleEn: 'Dev tasks',
    tools: [
      { name: 'remote_workspaces_list', title: '查看远程工作区', titleEn: 'View remote workspaces', desc: '列出可用的远程研发工作区。', descEn: 'List available remote dev workspaces.', readOnly: true },
      { name: 'remote_workspace_wake', title: '唤醒远程工作区', titleEn: 'Wake remote workspace', desc: '启动已休眠的远程研发工作区。', descEn: 'Start a dormant remote dev workspace.', readOnly: false },
      { name: 'remote_task_dispatch', title: '委派远程任务', titleEn: 'Dispatch remote task', desc: '把任务交给远程工作区执行。', descEn: 'Dispatch a task to a remote workspace.', readOnly: false },
      { name: 'remote_task_status', title: '查看远程任务进度', titleEn: 'View remote task progress', desc: '查询已委派远程任务的状态。', descEn: 'Check the status of a dispatched remote task.', readOnly: true },
      { name: 'remote_task_steer', title: '追加远程任务指示', titleEn: 'Steer remote task', desc: '给进行中的远程任务补充要求。', descEn: 'Add instructions to a remote task in progress.', readOnly: false },
      { name: 'remote_task_cancel', title: '取消远程任务', titleEn: 'Cancel remote task', desc: '终止进行中的远程任务。', descEn: 'Cancel a remote task in progress.', readOnly: false },
      { name: 'coder_workspaces_list', title: '查看研发工作区', titleEn: 'View dev workspaces', desc: '列出可用的研发工作区。', descEn: 'List available dev workspaces.', readOnly: true },
      { name: 'coder_workspace_wake', title: '唤醒研发工作区', titleEn: 'Wake dev workspace', desc: '启动已休眠的研发工作区。', descEn: 'Start a dormant dev workspace.', readOnly: false },
      { name: 'vcoder_task_dispatch', title: '委派研发任务', titleEn: 'Dispatch dev task', desc: '把编码任务交给研发工作区执行。', descEn: 'Hand a coding task to a dev workspace.', readOnly: false },
      { name: 'vcoder_task_status', title: '查看任务进度', titleEn: 'View task progress', desc: '查询已委派任务的状态。', descEn: 'Check the status of a dispatched task.', readOnly: true },
      { name: 'vcoder_task_steer', title: '追加任务指示', titleEn: 'Steer task', desc: '给进行中的任务补充要求。', descEn: 'Add requirements to a task in progress.', readOnly: false },
      { name: 'vcoder_task_cancel', title: '取消研发任务', titleEn: 'Cancel dev task', desc: '终止进行中的任务。', descEn: 'Stop a task in progress.', readOnly: false },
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
