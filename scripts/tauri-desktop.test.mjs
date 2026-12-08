import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { resolvePnpmCommand } from './tauri-desktop.mjs';

test('resolvePnpmCommand handles Windows standalone pnpm.exe directly without node', () => {
  const res = resolvePnpmCommand({
    env: { npm_execpath: 'C:\\Users\\dev\\AppData\\Local\\pnpm\\pnpm.exe' },
    platform: 'win32',
    nodeExecPath: 'C:\\Program Files\\nodejs\\node.exe',
  });
  assert.deepEqual(res, {
    command: 'C:\\Users\\dev\\AppData\\Local\\pnpm\\pnpm.exe',
    prefixArgs: [],
    shell: false,
  });
});

test('resolvePnpmCommand runs JS shims (pnpm.cjs / pnpm.js / pnpm.mjs) via nodeExecPath', () => {
  const res = resolvePnpmCommand({
    env: { npm_execpath: 'C:\\Program Files\\nodejs\\node_modules\\corepack\\dist\\pnpm.cjs' },
    platform: 'win32',
    nodeExecPath: 'C:\\Program Files\\nodejs\\node.exe',
  });
  assert.deepEqual(res, {
    command: 'C:\\Program Files\\nodejs\\node.exe',
    prefixArgs: ['C:\\Program Files\\nodejs\\node_modules\\corepack\\dist\\pnpm.cjs'],
    shell: false,
  });
});

test('resolvePnpmCommand enables shell for Windows .cmd wrapper', () => {
  const res = resolvePnpmCommand({
    env: { npm_execpath: 'C:\\Users\\dev\\AppData\\Roaming\\npm\\pnpm.cmd' },
    platform: 'win32',
    nodeExecPath: 'C:\\Program Files\\nodejs\\node.exe',
  });
  assert.deepEqual(res, {
    command: 'C:\\Users\\dev\\AppData\\Roaming\\npm\\pnpm.cmd',
    prefixArgs: [],
    shell: true,
  });
});

test('resolvePnpmCommand distinguishes extensionless native binary vs shebang node script', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vbot-pnpm-test-'));
  try {
    const elfBin = join(dir, 'pnpm-native');
    writeFileSync(elfBin, Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]));
    const nativeRes = resolvePnpmCommand({
      env: { npm_execpath: elfBin },
      platform: 'linux',
      nodeExecPath: '/usr/bin/node',
    });
    assert.deepEqual(nativeRes, {
      command: elfBin,
      prefixArgs: [],
      shell: false,
    });

    const nodeScript = join(dir, 'pnpm-script');
    writeFileSync(nodeScript, '#!/usr/bin/env node\nconsole.log("hi");\n', 'utf8');
    const scriptRes = resolvePnpmCommand({
      env: { npm_execpath: nodeScript },
      platform: 'darwin',
      nodeExecPath: '/usr/local/bin/node',
    });
    assert.deepEqual(scriptRes, {
      command: '/usr/local/bin/node',
      prefixArgs: [nodeScript],
      shell: false,
    });

    // Windows PATH resolution without npm_execpath prefers pnpm.exe without shell
    const winExe = join(dir, 'pnpm.exe');
    writeFileSync(winExe, Buffer.from([0x4d, 0x5a, 0x90, 0x00]));
    const winPathRes = resolvePnpmCommand({
      env: { PATH: dir },
      platform: 'win32',
      nodeExecPath: 'C:\\Program Files\\nodejs\\node.exe',
    });
    assert.deepEqual(winPathRes, {
      command: winExe,
      prefixArgs: [],
      shell: false,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
