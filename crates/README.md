# Native Desktop Host (`crates/`)

Rust Cargo Workspace，承载 **Tauri 2 桌面原生宿主** `vbot-desktop`。

| Crate | 职责 | 来源 |
| :--- | :--- | :--- |
| `vbot-desktop` | Tauri 2 窗口、系统托盘、单实例、安全连接凭据持久化（`0600`）、内嵌本地 Runner 生命周期监管 | 本仓 |
| `vbot-runner`、`vbot-protocol`、`vbot-fs`、`vbot-sandbox`、`vbot-search`（以及间接依赖的 `vbot-pty`） | 端云同构工具执行引擎：出站 WSS 执行循环、幂等去重、先读后写校验与 `/rewind`、持久 PTY、环境净化与后台任务池、`Glob/Grep` | [`agent-core`](https://github.com/curu-labs/agent-core)（后续更名为 `vbot-runner`），在 [`Cargo.toml`](Cargo.toml) 的 `[workspace.dependencies]` 中按 tag 引用 |

## 升级执行器

1. 把 [`Cargo.toml`](Cargo.toml) 中 5 个 `vbot-*` 依赖的 `tag` 改为新版本（与 `vbot-controld`、`vbot-deploy` 的执行器版本一致）。
2. `cargo update --manifest-path crates/Cargo.toml -p vbot-runner`，提交 `Cargo.lock`。
3. `cargo test --locked --workspace --manifest-path crates/Cargo.toml`。

执行器代码与 C1 协议规范（`specs/agent-rpc/runner/`）只能在 `agent-core`（后续更名为 `vbot-runner`）中修改，本仓不保留副本。
