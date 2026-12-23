#!/usr/bin/env node
/**
 * 同步修改发版需要一致的三处版本号（release.yml 的 check-version 会校验）：
 *   package.json                    "version"
 *   crates/Cargo.toml               [workspace.package] version
 *   crates/Cargo.lock               name = "vbot-desktop" 条目的 version（构建使用 --locked）
 *
 * 同时创建 release-notes/vX.Y.Z.md 模板，并删除 release-notes/ 里其他版本的文件。
 *
 * 用法：
 *   node scripts/bump-version.mjs 0.1.2            # 修改
 *   node scripts/bump-version.mjs v0.1.2 --dry-run # 只显示将做的修改
 *   node scripts/bump-version.mjs --check          # 只检查三处是否一致
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { notesPath, TEMPLATE } from './check-release-notes.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = {
  pkg: resolve(root, 'package.json'),
  cargo: resolve(root, 'crates/Cargo.toml'),
  lock: resolve(root, 'crates/Cargo.lock'),
};

const PKG_RE = /^(\s*"version"\s*:\s*")([^"]+)(")/m;
const CARGO_RE = /(\[workspace\.package\][^\[]*?^version\s*=\s*")([^"]+)(")/m;
const LOCK_RE = /(\[\[package\]\]\r?\nname = "vbot-desktop"\r?\nversion = ")([^"]+)(")/;

const rules = [
  ['package.json', files.pkg, PKG_RE],
  ['crates/Cargo.toml', files.cargo, CARGO_RE],
  ['crates/Cargo.lock', files.lock, LOCK_RE],
];

function fail(msg) {
  console.error(`错误：${msg}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const checkOnly = args.includes('--check');
const raw = args.find((a) => !a.startsWith('--'));

const current = rules.map(([label, file, re]) => {
  const m = re.exec(readFileSync(file, 'utf8'));
  if (!m) fail(`${label} 中没有找到版本号字段`);
  return [label, m[2]];
});

if (checkOnly) {
  for (const [label, v] of current) console.log(`${label.padEnd(20)} ${v}`);
  const same = new Set(current.map(([, v]) => v)).size === 1;
  console.log(same ? '三处版本一致' : '三处版本不一致');
  process.exit(same ? 0 : 1);
}

if (!raw) fail('缺少版本号。用法：node scripts/bump-version.mjs 0.1.2');
const version = raw.replace(/^v/, '');
// 与 release.yml 一致：只接受 X.Y.Z，不带预发布后缀。
if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`版本号必须形如 1.2.3（不带后缀）：${raw}`);

for (const [i, [label, file, re]] of rules.entries()) {
  const text = readFileSync(file, 'utf8');
  console.log(`${label.padEnd(20)} ${current[i][1]} -> ${version}`);
  if (!dryRun) writeFileSync(file, text.replace(re, `$1${version}$3`));
}

// 只留本次发版的更新内容：其他版本的内容已在各自的 GitHub Release 和 git 历史里。
const notes = notesPath(version);
const notesDir = dirname(notes);
const stale = existsSync(notesDir)
  ? readdirSync(notesDir).filter((f) => /^v\d+\.\d+\.\d+\.md$/.test(f) && f !== `v${version}.md`)
  : [];

if (dryRun) {
  for (const f of stale) console.log(`将删除 release-notes/${f}`);
  console.log('（dry-run，未写入）');
} else {
  if (!existsSync(notes)) {
    mkdirSync(notesDir, { recursive: true });
    writeFileSync(notes, TEMPLATE);
    console.log(`已创建更新内容模板 release-notes/v${version}.md：请把中英文两段的 TODO 改成真实内容，否则发版会失败`);
  }
  for (const f of stale) {
    rmSync(resolve(notesDir, f));
    console.log(`已删除 release-notes/${f}`);
  }
  console.log(`\n下一步：\n  git add package.json crates/Cargo.toml crates/Cargo.lock release-notes\n  git commit -m "chore: release v${version}"\n  git tag v${version} && git push origin v${version}`);
}
