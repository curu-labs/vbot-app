import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';

import { assertSafePath, buildManifest, buildWebJson, collectFiles, createZip, pack, readShellFingerprint, sha256Hex } from './pack-web.mjs';

const FP = '0123456789abcdef';

/** 独立于写入器的最小读取器：按中央目录解出每个文件并校验 crc。 */
function readZip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, '缺少 end-of-central-directory');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const mode = buf.readUInt32LE(p + 38) >>> 16;
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(dataStart, dataStart + csize);
    const data = method === 8 ? zlib.inflateRawSync(raw) : raw;
    assert.equal(data.length, usize);
    assert.equal(zlib.crc32(data) >>> 0, crc, `crc ${name}`);
    assert.equal(mode & 0o170000, 0o100000, `${name} 必须是普通文件（不能是符号链接）`);
    out[name] = data.toString('utf8');
    p += 46 + nameLen;
  }
  return out;
}

test('createZip 写出的文件可被完整读回，空文件与可压缩文件都正确', () => {
  const zip = createZip([
    { name: 'a/b.txt', data: Buffer.from('hello '.repeat(200)) },
    { name: 'empty', data: Buffer.alloc(0) },
    { name: '中文.txt', data: Buffer.from('x') },
  ]);
  assert.deepEqual(readZip(zip), { 'a/b.txt': 'hello '.repeat(200), empty: '', '中文.txt': 'x' });
});

test('createZip 是确定性的', () => {
  const entries = [{ name: 'a', data: Buffer.from('1') }, { name: 'b', data: Buffer.from('2') }];
  assert.equal(createZip(entries).compare(createZip(entries)), 0);
});

test('assertSafePath 拒绝客户端会拒绝的路径', () => {
  for (const bad of ['', '/abs', '../x', 'a/../b', 'a\\b', 'C:x', 'a//b', './a']) {
    assert.throws(() => assertSafePath(bad), undefined, bad);
  }
  assertSafePath('assets/index-abc.js');
});

test('buildManifest 按路径排序', () => {
  const m = buildManifest({ version: '1.0.0', shellFingerprint: FP, files: { 'b.js': 'x', 'a.js': 'y' } });
  assert.deepEqual(Object.keys(m.files), ['a.js', 'b.js']);
});

test('buildWebJson 的 url 指向 web-<版本>.zip', () => {
  const w = buildWebJson({ version: '1.2.3', notes: 'n', baseUrl: 'https://h/x', signature: 's', shellFingerprint: FP });
  assert.equal(w.url, 'https://h/x/web-1.2.3.zip');
  assert.deepEqual(Object.keys(w).sort(), ['notes', 'shellFingerprint', 'signature', 'url', 'version']);
});

test('readShellFingerprint：显式值必须是 16 位十六进制', () => {
  assert.equal(readShellFingerprint(FP), FP);
  assert.throws(() => readShellFingerprint('xyz'), /格式不对/);
  assert.throws(() => readShellFingerprint('ABCDEF0123456789'), /格式不对/);
});

test('pack 生成 zip + web.json，manifest 与文件内容一致，且忽略旧的 manifest.json', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pack-web-'));
  try {
    const dist = join(dir, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<html>hi</html>');
    writeFileSync(join(dist, 'assets', 'a.js'), 'console.log(1)');
    writeFileSync(join(dist, 'manifest.json'), '{"stale":true}');
    assert.deepEqual(collectFiles(dist), ['assets/a.js', 'index.html']);

    const out = join(dir, 'out');
    const { zipPath, web, manifest } = pack({ version: '1.2.3', distDir: dist, outDir: out, baseUrl: 'https://h/c', sign: false, notes: 'n', shellFingerprint: FP });
    assert.equal(web.signature, '');
    assert.equal(web.shellFingerprint, FP);
    assert.equal(web.url, 'https://h/c/web-1.2.3.zip');
    assert.deepEqual(JSON.parse(readFileSync(join(out, 'web.json'), 'utf8')), web);

    const files = readZip(readFileSync(zipPath));
    assert.deepEqual(Object.keys(files).sort(), ['assets/a.js', 'index.html', 'manifest.json']);
    const inZip = JSON.parse(files['manifest.json']);
    assert.deepEqual(inZip, manifest);
    assert.equal(inZip.version, '1.2.3');
    assert.equal(inZip.files['index.html'], sha256Hex(Buffer.from('<html>hi</html>')));
    assert.equal(inZip.files['manifest.json'], undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pack 在没有 index.html 时报错', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pack-web-'));
  try {
    assert.throws(() => pack({ version: '1.0.0', distDir: dir, outDir: join(dir, 'o'), baseUrl: 'https://h', sign: false, notes: '' }), /index\.html/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
