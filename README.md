# VBot App (`vbot-app`)

[![CI](https://github.com/curu-labs/vbot-app/actions/workflows/ci.yml/badge.svg)](https://github.com/curu-labs/vbot-app/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**VBot 原生桌面工作台客户端（Tauri 2 + React 19 + 内嵌本地同构 Rust Runner）。**

`vbot-app` 是 VBot 体系的**纯端侧仓库**，消费客户端 API 契约 C2 v3（[`vbot-controld/api/`](https://github.com/curu-labs/vbot-controld/tree/main/api)，REST `/api/v1` + 会话级 SSE 事件流）与执行器协议契约 C1（[`agent-core/specs/agent-rpc/runner`](https://github.com/curu-labs/agent-core/tree/main/specs/agent-rpc/runner)），单向连接云端办公控制面 **[`vbot-controld`](https://github.com/curu-labs/vbot-controld)** 与执行器底层仓 **[`agent-core`](https://github.com/curu-labs/agent-core)**（后续更名为 `vbot-runner`）。

## 核心职责与目录结构

| 路径 | 职责边界 |
| :--- | :--- |
| [`apps/desktop-web/`](apps/desktop-web/) | 工作台前端视图（React 19 + TypeScript）：AI 同事花名册、Pending 统一审批收件箱、岗位/技能/MCP 抽屉、交付物与账单面板、noVNC 云桌面接管及 K8s Coder 任务跳转；云端接口层见 [`src/api/`](apps/desktop-web/src/api/)（由 C2 契约生成类型） |
| [`crates/vbot-desktop/`](crates/vbot-desktop/) | Tauri 2 原生桌面宿主：窗口与系统托盘、单实例守卫、本机 `0600` 凭据持久化、回环 SSO 登录移交与内嵌本地 `vbot-runner` 生命周期管理 |
| [`packages/`](packages/) | 本仓自有的纯前端对话组件与契约底座（`@vbot/ui` / `@vbot/shared` / `@vbot/core-contracts`） |
| 内嵌执行器 | `vbot-runner` 及其基础包来自 [`agent-core`](https://github.com/curu-labs/agent-core)（纯 Rust 执行器 + C1 契约仓），在 [`crates/Cargo.toml`](crates/Cargo.toml) 中以 Cargo `git + tag` 引用；升级时改 tag 并与 `vbot-controld`、`vbot-deploy` 保持一致 |

## 本地开发与构建

先启动 [`vbot-controld`](https://github.com/curu-labs/vbot-controld) 控制面（默认 `http://127.0.0.1:8787`），再在本仓执行：

```bash
pnpm install --frozen-lockfile

# 1. 类型检查与前端构建
pnpm typecheck
pnpm build

# 2. 启动 Tauri 2 桌面工作台并挂载本机项目目录
pnpm start:app -- \
  --cloud-url http://127.0.0.1:8787 \
  --workspace /absolute/path/to/your-project

# （可选）仅启动前端 Vite 开发服务器快速联调界面样式
pnpm dev:web

# 3. 运行前端单测（Node ≥ 22.6；golden 校验需要同级目录下有 vbot-controld 检出）
pnpm -C apps/desktop-web exec node --experimental-strip-types --no-warnings --test "src/**/*.test.ts"

# 4. 运行 Rust 桌面宿主单测（执行器本身的测试在 agent-core 中）
cargo test --locked --workspace --manifest-path crates/Cargo.toml
```

### C2 契约升级

接口类型由 `vbot-controld/api/openapi.yaml` 自动生成到 `apps/desktop-web/src/api/generated/`，**不要手改生成文件**。服务端契约变化后：

```bash
# 默认读取同级目录 ../vbot-controld；也可用 VBOT_CONTROLD_DIR 指定
pnpm -C apps/desktop-web gen:api
pnpm typecheck   # 编译错误即为需要跟进的调用点
```

CI 会固定 `vbot-controld` 的契约版本重新生成并比对，生成物与仓库不一致时构建失败。

## 关联仓库

- **[`vbot-controld`](https://github.com/curu-labs/vbot-controld)**：纯 Go 办公控制面与持久办公 VM 供给调度
- **[`agent-core`](https://github.com/curu-labs/agent-core)**（后续更名为 `vbot-runner`）：纯 Rust `vbot-*` 执行器与 C1（`specs/agent-rpc/runner`）契约唯一权威源
- **[`vcoder-cloud`](https://github.com/curu-labs/vcoder-cloud)**：依托 K8s Coder 的云端自主软件工程控制面
- **[`vbot-hub`](https://github.com/curu-labs/vbot-hub)**：声明式岗位模板（`BotSpec`）、技能（`Skills`）与外部 MCP 应用目录（JSON/MD）
- **[`vbot-deploy`](https://github.com/curu-labs/vbot-deploy)**：Docker 镜像、Helm / K8s 清单与 Coder Terraform 模块

基于 [MIT License](LICENSE) 开源。
