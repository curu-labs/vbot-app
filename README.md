# VBot App (`vbot-app`)

[![CI](https://github.com/curu-labs/vbot-app/actions/workflows/ci.yml/badge.svg)](https://github.com/curu-labs/vbot-app/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**VBot 原生桌面工作台客户端（Tauri 2 + React 19 + 内嵌本地同构 Rust Runner）。**

`vbot-app` 是 VBot 体系的**纯端侧仓库**，通过标准 JSON-RPC / WebSocket 协议（[`specs/agent-rpc`](specs/agent-rpc/README.md)）连接云端办公控制面 **[`vbot-controld`](https://github.com/curu-labs/vbot-controld)**，并与云端软件工程引擎 **[`vcoder-cloud`](https://github.com/curu-labs/vcoder-cloud)** 协同工作。

## 核心职责与目录结构

| 路径 | 职责边界 |
| :--- | :--- |
| [`apps/desktop-web/`](apps/desktop-web/) | 工作台前端视图（React 19 + TypeScript）：AI 同事花名册、Pending 统一审批收件箱、岗位/技能/MCP 抽屉、交付物与账单面板、noVNC 云桌面接管及 K8s Coder 任务跳转 |
| [`crates/vcoder-desktop/`](crates/vcoder-desktop/) | Tauri 2 原生桌面宿主：窗口与系统托盘、单实例守卫、本机 `0600` 凭据持久化、回环 SSO 登录移交与内嵌本地 `vcoder-runner` 生命周期管理 |
| [`crates/vcoder-*`](crates/) | 从 [`vcoder-cloud`](https://github.com/curu-labs/vcoder-cloud) 单向同步的 6 个同构 Rust 执行器基础包（由 `pnpm check:runner-sync` SHA-256 只读守卫） |
| [`packages/`](packages/) | 本仓自有的纯前端对话组件与契约底座（`@vbot/ui` / `@vbot/shared` / `@vbot/core-contracts`） |
| [`specs/agent-rpc/`](specs/agent-rpc/) | 客户端 ↔ 控制面 ↔ 执行器 JSON-RPC 与单调 `seq` 事件流契约 |

## 本地开发与构建

先启动 [`vbot-controld`](https://github.com/curu-labs/vbot-controld) 控制面（默认 `http://127.0.0.1:8787`），再在本仓执行：

```bash
pnpm install --frozen-lockfile

# 1. 类型检查与前端构建（构建时同时校验 Runner 单向镜像完整性）
pnpm typecheck
pnpm build

# 2. 启动 Tauri 2 桌面工作台并挂载本机项目目录
pnpm start:app -- \
  --cloud-url http://127.0.0.1:8787 \
  --workspace /absolute/path/to/your-project

# （可选）仅启动前端 Vite 开发服务器快速联调界面样式
pnpm dev:web

# 3. 运行 Rust 桌面宿主与内嵌执行器全量单测
cargo test --locked --workspace --manifest-path crates/Cargo.toml
```

## 关联仓库

- **[`vbot-controld`](https://github.com/curu-labs/vbot-controld)**：纯 Go 办公控制面与持久办公 VM 供给调度
- **[`vcoder-cloud`](https://github.com/curu-labs/vcoder-cloud)**：依托 K8s Coder 的云端自主软件工程控制面与权威 Rust Runner
- **[`vbot-hub`](https://github.com/curu-labs/vbot-hub)**：声明式岗位模板（`BotSpec`）、技能（`Skills`）与外部 MCP 应用目录（JSON/MD）
- **[`vbot-deploy`](https://github.com/curu-labs/vbot-deploy)**：Docker 镜像、Helm / K8s 清单与 Coder Terraform 模块

基于 [MIT License](LICENSE) 开源。
