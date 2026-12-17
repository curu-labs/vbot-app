# Desktop Workbench Webview (`apps/desktop-web`)

Tauri 2 桌面端纯前端工作台（React 19 + TypeScript + Vite + Tailwind CSS v4）。

## 职责边界

- **无 Node / Electron 运行时**：前端仅运行在 Tauri WebView 中，不引入 Node I/O 模块，不内嵌本地 TypeScript `agent-core`。
- **工作台**使用本仓 [共享组件](../../packages/README.md) 的对话流、输入框、审批卡和样式。每位同事有一个常驻对话。首次进入默认打开首席助理，再次进入时恢复当前账号上次查看的同事。
- **工作简报与搜索**汇总待办、团队交付和其他进展。简报按账号保存上次可见时间。⌘K 可以定位同事、对话消息及交付物，搜索仅在面板打开期间使用每个会话最近 300 条记录中的用户可见对话。
- **待我处理**支持审批、原地回答和云电脑接管。对话与待办共用审批草稿。关闭云桌面保留待办，明确交还才提交完成。
- **交付物与回执**按服务端允许的类型预览 Markdown、表格及图片。只有明确关联的文件 ID 才显示文件发送状态。批准只表示已经授权执行，前端按轮次和工具调用匹配消息编号回执，查询结果不会重发。
- **例行工作**可从交付物创建，也能独立管理。周期按服务端调度，下一次执行时间按本地时区显示。交付偏好写入任务指令，权限由已有授权和必审规则控制。
- **同事详情**分为设定与巡检、授权与能力、云电脑与交付物三页。应用连接归账号管理。同事授权按同事和连接分别确认。详情和工作记录共用可调宽度的右侧面板。
- **文件与设备**由 `cloudBotBridge` 处理员工会话和附件。附件先上传到员工云端工作区，随后以结构化附件发送。`rustDesktopBridge` 管理本机设备和账号连接。选择本机目录只影响“我的电脑”连接器。
- **Vite 与 Tailwind CSS v4 必配规则**：
  - `src/index.css` 显式声明 `@source "../../../packages/ui/src";` 确保 Tailwind v4 扫描共享组件类名；
  - `vite.config.ts` 固定配置 `resolve.dedupe: ['react', 'react-dom', 'zustand']` 防止跨路径联调产生多实例。
- 员工会话和工作区接口遵循 [vbot-controld C2 v3 契约](https://github.com/curu-labs/vbot-controld/tree/main/api)。

## 云端接口层（`src/api/`）

客户端与云端控制面之间是 REST（`/api/v1`）加当前会话的 SSE 事件流，不再使用 WebSocket / JSON-RPC。

| 路径 | 作用 |
| :--- | :--- |
| `generated/` | 由 `pnpm gen:api` 从 `openapi.yaml` 生成的类型与契约版本号，禁止手改 |
| `client.ts` | 接口客户端（基于 `openapi-fetch`）：自动带令牌、超时、自动重试，收到 401 通知连接层 |
| `policies.ts` | 按接口配置超时与是否重试（冷启动 240 秒、上传 35 秒、发消息可安全重试等） |
| `errors.ts` | 统一错误 `ApiError`（`isConflict` / `isQuotaExceeded` / `isUnsupported` 等），界面文案用 `errorMessageForUi` |
| `version.ts` | 连接时与服务端协商契约版本，大版本不兼容时提示升级 |
| `sse/sessionStream.ts` | 当前会话的事件流：断线退避重连、`Last-Event-ID` 续传、心跳超时检测、重连前补拉历史 |
| `domains/` | 按业务划分的接口函数（`sessionApi`、`botsApi`、`memoryApi`、`skillsApi`、`accountApi`、`integrationsApi`、`coderApi`、`adminApi`、`llmApi`），一个函数对应一个请求 |
| `testing.ts` | 测试用假服务端 `createFakeApi`，复用真实客户端并记录请求 |

使用约定：

- 组件通过 `controller.api` 拿到客户端，调用 `domains/` 中的函数，例如 `await botsApi.listBots(controller.api)`；不要在组件里直接拼接口路径。
- 只有当前打开的会话保持 SSE 事件流；其他同事的状态靠每 5 秒轮询 `GET /api/v1/bots` 刷新。
- 契约里暂时没有的功能（如管理后台的系统设置、操作记录、审计日志等）由 `domains/unsupported.ts` 统一返回“暂不支持”，界面据 `isUnsupported` 显示提示。
