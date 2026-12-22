#!/usr/bin/env node
/**
 * 发版前校验 release-notes/vX.Y.Z.md（release.yml 的 check-version 调用）：
 * 必须有 `## 中文` 与 `## English` 两段，且都有内容、没有残留的 TODO 模板文字。
 * 前端的 pickReleaseNotes（desktopUpdateModel.ts）按同样的两个标题切段。
 *
 * 用法：node scripts/check-release-notes.mjs 0.1.2
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const notesPath = (version) => resolve(root, 'release-notes', `v${version.replace(/^v/, '')}.md`);

/** 返回错误信息数组；空数组表示通过。 */
export function validateNotes(text) {
  const errors = [];
  const parts = text.split(/^## (中文|English)[ \t]*$/m); // 与 pickReleaseNotes 同一切法
  const found = {};
  for (let i = 1; i < parts.length; i += 2) found[parts[i]] = parts[i + 1].trim();
  for (const heading of ['中文', 'English']) {
    if (!found[heading]) errors.push(`缺少 "## ${heading}" 段，或该段为空`);
  }
  if (/\bTODO\b/.test(text)) errors.push('仍有 TODO 模板文字');
  return errors;
}

export const TEMPLATE = '## 中文\n- TODO\n\n## English\n- TODO\n';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = process.argv[2];
  if (!version) { console.error('用法：node scripts/check-release-notes.mjs 0.1.2'); process.exit(1); }
  const file = notesPath(version);
  const errors = existsSync(file) ? validateNotes(readFileSync(file, 'utf8')) : [`找不到 ${file}`];
  for (const e of errors) console.error(`::error::release-notes/v${version.replace(/^v/, '')}.md: ${e}`);
  process.exit(errors.length ? 1 : 0);
}
