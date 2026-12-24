#!/usr/bin/env node
/**
 * 把前端构建产物打成可签名的 web 包（web 通道，见 docs/web-bundle-incremental-update.md）：
 *
 *   <out>/web-X.Y.Z.zip       dist/ 的全部文件 + manifest.json（版本、shellFingerprint、逐文件 sha256）
 *   <out>/web-X.Y.Z.zip.sig   tauri signer 签名（与安装包同一把密钥）
 *   <out>/web.json            客户端先拉取的滚动清单（只是"值得下载"的提示，权威信息在 zip 内签名的 manifest.json）
 *
 * zip 是确定性的（文件按路径排序、固定时间戳），同样的 dist 得到同样的字节。
 *
 * 用法：
 *   node scripts/pack-web.mjs                       # 版本取 package.json，需要 TAURI_SIGNING_PRIVATE_KEY[_PASSWORD]
 *   node scripts/pack-web.mjs --version 0.1.3 --out web-out
 *   node scripts/pack-web.mjs --no-sign             # 本地试打包，web.json 的 signature 为空
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { notesPath } from './check-release-notes.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const MANIFEST_NAME = 'manifest.json';
const DOS_DATE_1980 = 0x0021; // 1980-01-01
const SYMLINK_FREE_FILE_MODE = 0o100644;

export const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');

/** dist 下的所有文件，相对路径用正斜杠、按路径排序。旧的 manifest.json 会被忽略。 */
export function collectFiles(distDir) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push(relative(distDir, full).split(sep).join('/'));
    }
  };
  walk(distDir);
  return out.filter((p) => p !== MANIFEST_NAME).sort();
}

/** 路径必须是客户端 safe_relative 接受的形式：无反斜杠、冒号、`..`、绝对路径。 */
export function assertSafePath(path) {
  const bad = !path || path.startsWith('/') || path.includes('\\') || path.includes(':') || path.split('/').some((s) => s === '' || s === '.' || s === '..');
  if (bad) throw new Error(`文件路径不能进入 web 包：${JSON.stringify(path)}`);
}

export function buildManifest({ version, shellFingerprint, files }) {
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
  return { version, shellFingerprint, files: sorted };
}

/** 最小的确定性 zip 写入器：deflate、UTF-8 文件名、固定时间戳、unix 普通文件权限。 */
export function createZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = data.length ? zlib.deflateRawSync(data, { level: 9 }) : Buffer.alloc(0);
    const useDeflate = data.length > 0 && deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;
    const crc = zlib.crc32(data) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10); // time
    local.writeUInt16LE(DOS_DATE_1980, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // made by: unix
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(DOS_DATE_1980, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(((SYMLINK_FREE_FILE_MODE << 16) >>> 0), 38); // external attrs
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + body.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

const FINGERPRINT_RE = /^[0-9a-f]{16}$/;

/**
 * 壳接口指纹：由 Rust 的 build.rs 计算（路由、capabilities、app.security），这里直接问壳本身，
 * 避免在 JS 里重复实现同一个算法。可用 --shell-fingerprint 显式指定（测试用）。
 */
export function readShellFingerprint(explicit) {
  let value = explicit;
  if (!value) {
    const res = spawnSync('cargo', ['run', '--locked', '-q', '-p', 'vbot-desktop', '--example', 'shell_fingerprint'], {
      cwd: resolve(root, 'crates'),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    if (res.status !== 0) throw new Error('无法从 vbot-desktop 取得壳接口指纹（cargo run --example shell_fingerprint 失败）');
    value = res.stdout.trim();
  }
  if (!FINGERPRINT_RE.test(value)) throw new Error(`壳接口指纹格式不对：${JSON.stringify(value)}`);
  return value;
}

export function buildWebJson({ version, notes, baseUrl, signature, shellFingerprint }) {
  return { version, notes, url: `${baseUrl}/web-${version}.zip`, signature, shellFingerprint };
}

function signZip(zipPath, version) {
  if (!process.env.TAURI_SIGNING_PRIVATE_KEY && !process.env.TAURI_SIGNING_PRIVATE_KEY_PATH) {
    throw new Error('缺少 TAURI_SIGNING_PRIVATE_KEY（或 --no-sign 仅做本地试打包）');
  }
  const cli = resolve(root, 'node_modules/@tauri-apps/cli/tauri.js');
  // 私钥与口令通过环境变量传给 CLI，不出现在命令行里。
  const res = spawnSync(process.execPath, [cli, 'signer', 'sign', '--app-version', version, zipPath], { stdio: ['ignore', 'inherit', 'inherit'], env: process.env });
  if (res.status !== 0) throw new Error('tauri signer sign 失败');
  const sig = readFileSync(`${zipPath}.sig`, 'utf8').trim();
  if (!sig) throw new Error('签名文件为空');
  return sig;
}

export function pack({ version, distDir, outDir, baseUrl, sign = true, notes, shellFingerprint }) {
  if (!existsSync(join(distDir, 'index.html'))) throw new Error(`${distDir} 里没有 index.html，请先 pnpm build`);
  shellFingerprint = readShellFingerprint(shellFingerprint);
  const paths = collectFiles(distDir);
  paths.forEach(assertSafePath);
  const contents = new Map(paths.map((p) => [p, readFileSync(join(distDir, ...p.split('/')))]));
  const manifest = buildManifest({ version, shellFingerprint, files: Object.fromEntries([...contents].map(([p, d]) => [p, sha256Hex(d)])) });

  const entries = [...contents].map(([name, data]) => ({ name, data }));
  entries.push({ name: MANIFEST_NAME, data: Buffer.from(JSON.stringify(manifest, null, 2)) });
  entries.sort((a, b) => (a.name < b.name ? -1 : 1));

  mkdirSync(outDir, { recursive: true });
  const zipPath = join(outDir, `web-${version}.zip`);
  writeFileSync(zipPath, createZip(entries));
  const signature = sign ? signZip(zipPath, version) : '';
  const web = buildWebJson({ version, notes, baseUrl, signature, shellFingerprint });
  writeFileSync(join(outDir, 'web.json'), `${JSON.stringify(web, null, 2)}\n`);
  return { zipPath, web, manifest };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : fallback;
  };
  try {
    const version = (opt('version') ?? JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version).replace(/^v/, '');
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`版本号必须是 X.Y.Z：${version}`);
    const repo = process.env.GITHUB_REPOSITORY ?? 'curu-labs/vbot-app';
    const notesFile = notesPath(version);
    if (!existsSync(notesFile)) console.error(`::warning::找不到 ${notesFile}，web.json 的 notes 为空`);
    const { zipPath, web } = pack({
      version,
      distDir: resolve(root, opt('dist', 'apps/desktop-web/dist')),
      outDir: resolve(root, opt('out', 'web-out')),
      baseUrl: opt('base-url', `https://github.com/${repo}/releases/download/web-channel`),
      sign: !args.includes('--no-sign'),
      notes: existsSync(notesFile) ? readFileSync(notesFile, 'utf8').trim() : '',
      shellFingerprint: opt('shell-fingerprint'),
    });
    console.log(`已生成 ${zipPath}（shell=${web.shellFingerprint}${web.signature ? '，已签名' : '，未签名'}）`);
  } catch (e) {
    console.error(`错误：${e.message}`);
    process.exit(1);
  }
}
