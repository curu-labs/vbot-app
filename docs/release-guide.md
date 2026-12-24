# 打包与发版说明

本文说明 vbot-app（Tauri 桌面端）如何打包、发版，以及发版后用户如何收到更新。前端增量更新（web 通道）的设计原理见 [web-bundle-incremental-update.md](./web-bundle-incremental-update.md)，这里只讲操作。

## 1. 先看结论

每次发版，只需要做这几步：

1. `node scripts/bump-version.mjs X.Y.Z`
2. 把 `release-notes/vX.Y.Z.md` 里的中英文更新内容写好
3. 提交、打 tag、推送
4. 等 GitHub Actions 跑完，去 GitHub 上检查并点击发布草稿 Release

发版后会得到两类产物：

| 产物 | 给谁用 | 所在位置 |
|---|---|---|
| 完整安装包（macOS arm64 / x64、Windows）+ `latest.json` | 新用户安装；老用户的完整更新 | 本次 Release |
| 前端增量包 `web-X.Y.Z.zip`、`.sig`、`web.json` | 老用户的前端增量更新 | 先挂在本次 Release，发布后同步到滚动的 `web-channel` Release |

**不需要手动选择"全量"还是"增量"。** 每次发版两类产物都会生成，客户端按自己的情况选一种（见第 6 节）。

## 2. 发版前准备

- 代码已合并到要发版的提交上，CI（`ci.yml`）是绿的。
- 仓库里已配置签名密钥：`TAURI_SIGNING_PRIVATE_KEY` 与 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`（安装包和前端增量包用同一把密钥签名）。
- `crates/vbot-desktop/tauri.conf.json` 的 `plugins.updater.pubkey` 与该密钥匹配。
- 版本号必须是 `X.Y.Z`，不能带 `-beta` 之类后缀（tag 与脚本都会拒绝）。

## 3. 发版步骤

### 3.1 升版本号并生成更新内容模板

```bash
node scripts/bump-version.mjs 0.1.4            # 修改
node scripts/bump-version.mjs 0.1.4 --dry-run  # 只看会改什么
node scripts/bump-version.mjs --check          # 只检查三处版本是否一致
```

脚本会同步修改三处版本号（发版时 `check-version` 会校验它们与 tag 一致）：

- `package.json` 的 `version`
- `crates/Cargo.toml` 的 `[workspace.package] version`
- `crates/Cargo.lock` 里 `vbot-desktop` 的版本（构建使用 `--locked`）

同时创建 `release-notes/v0.1.4.md` 模板，并删除 `release-notes/` 里其他版本的文件（旧版本的内容已在各自的 GitHub Release 和 git 历史里）。

### 3.2 写更新内容

编辑 `release-notes/vX.Y.Z.md`，必须有两段，且不能残留 `TODO`：

```markdown
## 中文
- 优化：……

## English
- Improved: ……
```

这份内容会同时用在三处：GitHub Release 说明、`latest.json` 的 `notes`、前端增量包的 `web.json` 的 `notes`。用户在应用里看到的"更新内容"弹窗就是它，所以一份写好，两条更新路径显示的内容一致。

本地可以先自检：

```bash
node scripts/check-release-notes.mjs 0.1.4
```

### 3.3 提交、打 tag、推送

```bash
git add package.json crates/Cargo.toml crates/Cargo.lock release-notes
git commit -m "chore: release v0.1.4"
git tag v0.1.4 && git push origin v0.1.4
```

推送 `v*.*.*` 格式的 tag 会触发 `release.yml`。

### 3.4 等待流水线

`release.yml` 的任务依次是：

| 任务 | 做什么 | 失败的影响 |
|---|---|---|
| `check-version` | 校验 tag 是 `vX.Y.Z`、`package.json` 与 `Cargo.toml` 版本一致、签名密钥存在、更新端点是 https、公钥已配置、更新内容格式正确 | 整个发版中止 |
| `verify` | 前端 typecheck、构建、C2 契约生成物是否最新、单元测试 | 整个发版中止 |
| `publish-tauri` | 三个平台构建安装包，签名，创建**草稿** Release，生成 `latest.json` | 缺平台时下一步会失败 |
| `verify-updater-manifest` | 检查草稿 Release 里的 `latest.json`：版本、更新内容的中英文段、三个平台的 url 和签名、对应安装包文件都存在 | 发版不应继续，需要处理后重跑 |
| `pack-web` | 构建前端，打前端增量包并签名，用客户端同一套代码校验，挂到草稿 Release | **不阻止**安装包发布（`continue-on-error`），客户端会退回完整更新 |

### 3.5 检查并发布草稿 Release

流水线结束后，到 GitHub 的 Releases 页面找到草稿 `VBot vX.Y.Z`，确认：

- 三个平台的安装包都在。
- 有 `latest.json`。
- 有 `web-X.Y.Z.zip`、`web-X.Y.Z.zip.sig`、`web.json`（缺这三个文件说明 `pack-web` 失败了，见第 7 节）。

确认后点击 **Publish release**。

发布之后 `publish-web-channel.yml` 会自动运行，把这三个文件同步到滚动的 `web-channel` Release。同步完成后，老用户才能收到前端增量更新。

> 如果这个 Release 是由使用 `GITHUB_TOKEN` 的自动化发布的，GitHub 不会触发 `publish-web-channel.yml`。此时到 Actions 里手动运行 **Publish Web Channel**，填入 tag（如 `v0.1.4`）。

## 4. 流水线如何保证安全

- **先验证再发布**：`pack-web` 会用 `verify_web_bundle` 示例，以客户端接受前端包的同一套代码（验签、解压、校验 `manifest.json`、校验逐文件哈希、校验壳指纹）检查产物。出了问题在发版阶段失败，而不是让用户碰到。
- **`web-channel` 不会变成 latest**：它被显式标记为非 latest，否则安装包更新端点 `releases/latest/download/latest.json` 会 404。同步脚本结束时会再检查一次，发现 `web-channel` 成了 latest 或最新 Release 里没有 `latest.json` 就报错。
- **不会让通道回退**：重跑旧 tag 时，如果 `web-channel` 已经是更新的版本，脚本会跳过。
- **清单最后才更新**：先上传 zip 和签名，最后才覆盖 `web.json`，客户端不会读到指向不存在文件的清单。
- **只保留最近 5 个版本**：`web-channel` 里更旧的 zip 会被自动清理。
- **预发布和非稳定 tag 不进入 web 通道**。

## 5. 本地打包与自检

### 5.0 发版前本地演练（每次发版前先跑）

```bash
node scripts/local-release-check.mjs                 # 完整演练
node scripts/local-release-check.mjs --skip-build    # 跳过前端构建（dist 已是最新时）
node scripts/local-release-check.mjs --serve         # 通过后在 127.0.0.1:8099 起静态服务供联调
```

依次执行：三处版本号一致 → 发布说明 → 脚本测试 → Rust `web_update` 测试 → 前端构建 → 取壳指纹 → 打 web 包 → 用客户端同一套逻辑校验（签名、解压、逐文件 sha256）→ 生成本地 `latest.json`。任何一步失败即退出非 0，不要发版。

签名密钥：设置了 `TAURI_SIGNING_PRIVATE_KEY[_PATH]` 就用真密钥；否则自动生成一次性测试密钥并用临时 conf 校验，用完即删，不改仓库文件。一次性密钥签的包，release exe 内置公钥不匹配会被客户端拒绝，所以只能验证"产物本身合法"。要用 exe 真机联调，请带真密钥运行，然后：

1. 运行一个版本号低于目标版本、壳指纹相同的 release 构建；
2. `VBOT_UPDATE_URL=http://127.0.0.1:8099/latest.json <exe>`；
3. `update.log` 应出现 `new front-end X (the shell is unchanged)`。

校验示例的 `--allow-http` 仅用于本地演练，CI 中仍强制 https。

### 5.1 构建安装包

本地调试用仓库自带的脚本：

```bash
pnpm install --frozen-lockfile
pnpm build:app      # 等价于 node scripts/tauri-desktop.mjs build
pnpm dev:app        # 开发模式
```

CI 里实际使用的是 `tauri-apps/tauri-action`，参数为 `--features tauri-shell,custom-protocol -- --locked`，在 macOS arm64、macOS x64、Windows x64 三个平台各构建一次。正式发版请走 CI，本地构建主要用于调试。

### 5.2 本地打前端增量包

```bash
pnpm build
node scripts/pack-web.mjs --version 0.1.4 --out web-out
```

选项：

| 选项 | 说明 |
|---|---|
| `--version X.Y.Z` | 版本号；省略时取根 `package.json` 的版本 |
| `--dist` | 前端构建目录，默认 `apps/desktop-web/dist` |
| `--out` | 输出目录，默认 `web-out`（已在 `.gitignore` 中） |
| `--base-url` | `web.json` 里下载地址的前缀，默认指向本仓库的 `web-channel` |
| `--shell-fingerprint` | 显式指定壳指纹；省略时自动运行 `cargo run --example shell_fingerprint` 取得 |
| `--no-sign` | 本地试打包，不签名（`web.json` 的 `signature` 为空） |

签名需要环境变量 `TAURI_SIGNING_PRIVATE_KEY`（或 `TAURI_SIGNING_PRIVATE_KEY_PATH`）和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。

输出：

```
web-out/
  web-X.Y.Z.zip       前端全部文件 + 签名过的 manifest.json
  web-X.Y.Z.zip.sig   签名
  web.json            客户端先拉取的滚动清单
```

zip 是确定性的：文件按路径排序、时间戳固定，同样的构建产物得到同样的字节。

### 5.3 用客户端的校验逻辑检查产物

```bash
cd crates
cargo run --locked -p vbot-desktop --example verify_web_bundle -- \
  ../web-out/web.json ../web-out/web-0.1.4.zip --expect-version 0.1.4
```

成功会输出 `OK web 0.1.4 (shell ..., N files, ... bytes)`。这个命令需要已签名的产物，并用 `tauri.conf.json` 里的公钥验签。

### 5.4 查看当前壳的指纹

```bash
cd crates
cargo run --locked -q -p vbot-desktop --example shell_fingerprint
```

### 5.5 本地联调更新

设置环境变量 `VBOT_UPDATE_URL` 指向一个本地可访问的 `latest.json`，客户端会改用它，并在同一目录下查找 `web.json`。这样可以不依赖 GitHub 联调完整更新和前端增量更新。

### 5.6 脚本测试

```bash
node --test scripts/*.test.mjs
cd crates && cargo test --locked -p vbot-desktop --lib web_update
```

## 6. 发版之后，用户会怎样更新

每次发版都同时有完整安装包和前端增量包，客户端检查更新时**同时看两个清单**（`latest.json` 和 `web.json`），选更轻的那条路：

| 情况 | 结果 |
|---|---|
| 壳没变（壳指纹与前端包记录的指纹相同），前端包不比安装包旧 | 走前端增量：下载一个小 zip，验签后切换，重启 |
| 壳变了（指纹不一致），或这个版本没有前端包 | 走完整更新：下载安装包、安装、重启 |
| 已经通过前端增量升到这个版本，`latest.json` 仍是同一个版本 | 已是最新，不再提示 |

用户在应用里看到的是同一套提示、进度、重启和更新内容，不区分两种路径。

### 什么时候只能走完整更新

壳指纹覆盖"编译进壳的全部内容"：`src/**/*.rs`（不含测试）、`Cargo.toml` 与 `Cargo.lock`、`tauri.conf.json`、`capabilities/*.json`，以及 `pnpm-lock.yaml` 里 `@tauri-apps/*` 的依赖行。版本号不参与计算，所以只升版本号不会改变指纹。

这些内容里任何一处变了，指纹就变，那个版本的前端包就不会被旧壳接受，旧壳用户走完整更新，并因此一定拿到 Rust 侧的改动。这是自动判断的，发版时不用做任何选择。

**典型场景**：

| 这次发版改了什么 | 指纹 | 老用户 |
|---|---|---|
| 只改前端界面、逻辑 | 不变 | 前端增量 |
| 改了 Rust 代码、升级了依赖、改了 Tauri 配置 | 变 | 完整更新 |
| 前端升级了 `@tauri-apps/*` 依赖 | 变 | 完整更新 |

代价是粒度粗：Rust 里改一个注释也会让该版本只能走完整更新。

## 7. 常见问题

### `check-version` 失败

- tag 不是 `vX.Y.Z`，或带了后缀。
- `package.json` / `crates/Cargo.toml` 与 tag 版本不一致。先运行 `node scripts/bump-version.mjs --check`。
- 更新内容缺 `## 中文` 或 `## English` 段，或还有 `TODO`。
- 缺少签名密钥，或更新端点不是 https，或 `pubkey` 没配置。

### `pack-web` 失败

安装包照常发布，只是这个版本没有前端增量包，用户走完整更新。常见原因：

- `cargo run --example shell_fingerprint` 失败：Rust 编译问题，看日志。
- 签名失败：检查签名密钥与口令。
- `verify_web_bundle` 校验失败：不要发布，修复后重跑。

要补发前端增量包：修好后用 Actions 重跑 `pack-web`，再手动运行 **Publish Web Channel**。

### Release 里没有 `web.json`，`publish-web-channel` 会怎样

脚本会输出提示并退出（不报错），客户端继续走完整安装包更新。

### `web-channel` 里的 `web.json` 版本不对

检查 `publish-web-channel.yml` 的运行日志。如果提示"已经是更新的版本"，说明通道已经比这个 tag 新，属于正常保护。需要强制回退时，要手动处理 `web-channel` 里的资源，并且要意识到已经装了新前端包的用户不会被降级（客户端禁止降级）。

### 用户装了有问题的前端增量包

客户端有自动回滚：新前端启动后 30 秒内没有报告就绪，或连续崩溃，会回退到上一个版本或内置前端，并把有问题的版本加入黑名单，不再安装。真正修复需要发一个更高版本号的新版本。

## 8. 尚未实机验证的事项

- `web-channel` 的 `--latest=false` 与滚动覆盖行为：建议在测试仓库先走一遍完整发版。
- Windows / macOS 上 `app.restart()` 与单实例、本地端口 18787 释放之间的竞态，需要手动验证。
- 每次发版前端增量包都会生成；纯前端发版（`web-v*` tag，不构建安装包）属于设计里的阶段 3，目前**未实现**，现在每次发版都会构建完整安装包。
