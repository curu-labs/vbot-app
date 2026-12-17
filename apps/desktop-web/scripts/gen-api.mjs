#!/usr/bin/env node
/**
 * 从 vbot-controld 的接口契约（api/openapi.yaml）生成前端类型与契约元数据。
 *
 * 输出（均禁止手改，CI 会重新生成并比对）：
 *   src/api/generated/schema.ts    openapi-typescript 生成的 paths / components 类型
 *   src/api/generated/contract.ts  契约版本号等元数据
 *
 * 契约位置：环境变量 VBOT_CONTROLD_DIR 指向 controld 仓库根目录；
 * 未设置时默认取与 vbot-app 同级的 ../vbot-controld。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, '..');
const controldDir = resolve(process.env.VBOT_CONTROLD_DIR ?? resolve(appRoot, '../../../vbot-controld'));
const specPath = resolve(controldDir, 'api/openapi.yaml');
const outDir = resolve(appRoot, 'src/api/generated');

const HEADER = [
  '/**',
  ' * 自动生成：来源 vbot-controld api/openapi.yaml，请勿手改。',
  ' * 重新生成：pnpm gen:api',
  ' */',
  '',
].join('\n');

const raw = await readFile(specPath, 'utf8').catch((err) => {
  console.error(`读取契约失败：${specPath}\n请设置 VBOT_CONTROLD_DIR 指向 vbot-controld 仓库。`);
  throw err;
});
// 只需要 info.version 一个字段，按 YAML 缩进结构取值，不为此额外引入 YAML 解析库。
const version = /^info:\s*\n(?:[ \t]+.*\n)*?[ \t]+version:\s*["']?([^"'\s#]+)/m.exec(raw)?.[1] ?? '';
if (!/^\d+\.\d+\.\d+/.test(version)) throw new Error(`契约 info.version 不是合法版本号：${version}`);

const ast = await openapiTS(pathToFileURL(specPath));
await mkdir(outDir, { recursive: true });
// 统一 LF 换行，保证不同系统生成结果一致。
const lf = (s) => s.replace(/\r\n/g, '\n');
await writeFile(resolve(outDir, 'schema.ts'), lf(HEADER + astToString(ast)));
await writeFile(
  resolve(outDir, 'contract.ts'),
  lf(`${HEADER}/** 本客户端构建时所依据的 C2 契约版本（openapi.yaml 的 info.version）。 */\nexport const CONTRACT_VERSION = '${version}';\n`),
);

console.log(`已生成 C2 契约 v${version} 的类型：${outDir}`);
