# Shared Frontend Packages (`packages/`)

本目录存放 VBot 自有的纯前端基础包，由本仓直接维护（不再从任何外部仓库同步），供 [`apps/desktop-web`](../apps/desktop-web/README.md) 通过 pnpm workspace 复用：

| 包 | 路径 | 职责 |
| :--- | :--- | :--- |
| `@vbot/ui` | [`ui/`](ui/README.md) | 通用对话与设计系统底座：设计令牌、基础 UI 原语、消息气泡、Markdown/Mermaid/Shiki 代码块、流式 Thinking、工具与子代理卡片、Composer 输入框、窄宿主上下文（`UIHostContext`） |
| `@vbot/shared` | `shared/` | 浏览器安全的跨边界协议类型、消息联合类型与纯函数 |
| `@vbot/core-contracts` | `core-contracts/` | 模型目录、权限规则、运行时事件、工具目录等纯契约与纯逻辑 |

## 边界约定

1. **只放通用对话与设计系统底座**：`cloudBotBridge`、本地 Rust 宿主桥接、多项目侧栏、Bot 花名册、Pending 待办收件箱、定时/唤醒/MCP 抽屉与 VNC 远程桌面视图等业务层均归属 `apps/desktop-web`。
2. **100% 浏览器安全**：不得引入 Node I/O 模块或本地运行时依赖。
3. **依赖方向单向**：`@vbot/ui` → `@vbot/shared` → `@vbot/core-contracts`；`packages/*` 不得反向依赖 `apps/*`。
4. **运行时标识保持兼容**：`window.__VCODER_RUST_DESKTOP__`、`X-VCoder-Desktop-Token`、`.vcoder/` 路径、`vcoder.*` 存储键等是与 Rust 宿主 / Runner / 控制面之间的线上契约，修改前须与 [`agent-core/specs/agent-rpc`](https://github.com/curu-labs/agent-core/tree/main/specs/agent-rpc) 及对端同步变更。
