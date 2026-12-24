#!/usr/bin/env node
/**
 * 发版前的本地演练：尽量复现 release.yml 会做的事，失败就别发。
 *
 *   node scripts/local-release-check.mjs [--version X.Y.Z] [--skip-build] [--serve]
 *
 * 步骤：版本号一致 -> 发布说明 -> 脚本测试 -> Rust web_update 测试 -> 前端构建
 *       -> 打 web 包（有 TAURI_SIGNING_PRIVATE_KEY[_PATH] 用真密钥，否则用一次性测试密钥）
 *       -> 用客户端同一套逻辑校验 -> 生成本地 latest.json / web.json 供联调。
 * --serve 最后在 127.0.0.1:8099 起静态服务。
 * 用一次性密钥时 exe 内置的公钥不匹配，只能验证到"产物校验通过"；
 * 要用 exe 真机联调，请设置真签名密钥环境变量。
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const version = opt('--version') ?? JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const port = 8099;
const base = `http://127.0.0.1:${port}`;
const out = join(root, 'web-out');
const isWin = process.platform === 'win32';
const crates = join(root, 'crates');

let step = 0;
function run(title, cmd, cmdArgs, { cwd = root, env = {}, capture = false } = {}) {
  console.log(`\n[${++step}] ${title}`);
  const res = spawnSync(cmd, cmdArgs, {
    cwd,
    env: { ...process.env, ...env },
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
    shell: isWin && cmd === 'pnpm',
  });
  if (res.status !== 0) {
    console.error(`\n失败：${title}`);
    process.exit(res.status ?? 1);
  }
  return res.stdout;
}

run('三处版本号一致', 'node', ['scripts/bump-version.mjs', '--check']);
run(`发布说明 v${version}`, 'node', ['scripts/check-release-notes.mjs', version]);
const testFiles = readdirSync(join(root, 'scripts')).filter((f) => f.endsWith('.test.mjs')).map((f) => join('scripts', f));
run('脚本测试', 'node', ['--test', ...testFiles]);
run('Rust web_update 测试', 'cargo', ['test', '--locked', '-p', 'vbot-desktop', '--lib', 'web_update'], { cwd: crates });
if (!args.includes('--skip-build')) run('前端构建', 'pnpm', ['build']);

const fingerprint = run('当前壳指纹', 'cargo', ['run', '--locked', '-q', '-p', 'vbot-desktop', '--example', 'shell_fingerprint'], { cwd: crates, capture: true }).trim();
console.log(`shell fingerprint: ${fingerprint}`);

let signEnv = {};
let confArgs = [];
let tmp;
if (process.env.TAURI_SIGNING_PRIVATE_KEY || process.env.TAURI_SIGNING_PRIVATE_KEY_PATH) {
  console.log('\n使用环境变量中的真签名密钥');
} else {
  tmp = mkdtempSync(join(tmpdir(), 'vbot-release-check-'));
  const keyPath = join(tmp, 'test.key');
  const cli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
  run('生成一次性测试密钥', process.execPath, [cli, 'signer', 'generate', '--ci', '-p', '', '-w', keyPath]);
  const conf = JSON.parse(readFileSync(join(crates, 'vbot-desktop', 'tauri.conf.json'), 'utf8'));
  conf.plugins.updater.pubkey = readFileSync(`${keyPath}.pub`, 'utf8').trim();
  const confPath = join(tmp, 'tauri.conf.json');
  writeFileSync(confPath, JSON.stringify(conf));
  signEnv = { TAURI_SIGNING_PRIVATE_KEY_PATH: keyPath, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '' };
  confArgs = ['--conf', confPath];
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
run('打 web 包', 'node', ['scripts/pack-web.mjs', '--version', version, '--out', out, '--base-url', base, '--shell-fingerprint', fingerprint], { env: signEnv });
run(
  '按客户端逻辑校验 web 包',
  'cargo',
  ['run', '--locked', '-q', '-p', 'vbot-desktop', '--example', 'verify_web_bundle', '--', join(out, 'web.json'), join(out, `web-${version}.zip`), '--expect-version', version, '--allow-http', ...confArgs],
  { cwd: crates },
);

// 占位 latest.json：版本与当前相同 => 安装包路径判定"已是最新"，只会走 web 通道
writeFileSync(join(out, 'latest.json'), JSON.stringify({ version, notes: '', pub_date: new Date().toISOString(), platforms: {} }, null, 2));
if (tmp) rmSync(tmp, { recursive: true, force: true });

console.log(`\n全部通过。产物在 ${out}（web-${version}.zip, web.json, latest.json）`);
console.log('\n真机联调（需真密钥签名）：');
console.log(`  1. 运行一个版本号低于 ${version}、壳指纹为 ${fingerprint} 的 release 构建`);
console.log(`  2. VBOT_UPDATE_URL=${base}/latest.json <exe>`);
console.log(`  3. update.log 应出现 "new front-end ${version} (the shell is unchanged)"`);

if (args.includes('--serve')) {
  console.log(`\n静态服务 ${base}（Ctrl+C 结束）`);
  const py = spawnSync(isWin ? 'python' : 'python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', out], { stdio: 'inherit' });
  process.exit(py.status ?? 0);
}
