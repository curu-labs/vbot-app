#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const selfPath = fileURLToPath(import.meta.url);
const root = resolve(dirname(selfPath), '..');
const desktop = resolve(root, 'crates/vbot-desktop');

function inspectFileKind(filePath) {
  let fd;
  try {
    fd = openSync(filePath, 'r');
    const buf = Buffer.alloc(64);
    const bytesRead = readSync(fd, buf, 0, buf.length, 0);
    if (bytesRead >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return 'binary'; // Windows PE (MZ)
    if (bytesRead >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return 'binary'; // ELF
    if (bytesRead >= 4) {
      const magic = buf.readUInt32BE(0);
      if (
        magic === 0xfeedface ||
        magic === 0xcefaedfe ||
        magic === 0xfeedfacf ||
        magic === 0xcffaedfe ||
        magic === 0xcafebabe
      ) {
        return 'binary'; // Mach-O / Universal binary
      }
    }
    const head = buf.subarray(0, bytesRead).toString('utf8');
    if (head.startsWith('#!') && /^#!.*\bnode\b/m.test(head)) {
      return 'node-script';
    }
  } catch {
    // fall through to extension-based handling
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // ignore close error
      }
    }
  }
  return 'unknown';
}

function findWin32PnpmOnPath(pathEnv = '') {
  const dirs = pathEnv.split(delimiter).map((d) => d.trim()).filter(Boolean);
  for (const dir of dirs) {
    const exe = join(dir, 'pnpm.exe');
    if (existsSync(exe)) return { command: exe, prefixArgs: [], shell: false };
    const cmd = join(dir, 'pnpm.cmd');
    if (existsSync(cmd)) return { command: cmd, prefixArgs: [], shell: true };
  }
  return { command: 'pnpm', prefixArgs: [], shell: true };
}

/**
 * Resolves how `pnpm` should be spawned across Corepack/npm JS shims (`pnpm.cjs`),
 * standalone native binaries (`pnpm.exe` on Windows, `@pnpm/exe` on Unix), and `.cmd` batch wrappers.
 */
export function resolvePnpmCommand({
  env = process.env,
  platform = process.platform,
  nodeExecPath = process.execPath,
} = {}) {
  const rawExecPath = (env.npm_execpath ?? '').trim();
  if (!rawExecPath) {
    if (platform === 'win32') {
      return findWin32PnpmOnPath(env.PATH ?? env.Path ?? '');
    }
    return { command: 'pnpm', prefixArgs: [], shell: false };
  }

  if (/\.(?:c?js|mjs)$/i.test(rawExecPath)) {
    return { command: nodeExecPath, prefixArgs: [rawExecPath], shell: false };
  }
  if (/\.(?:cmd|bat)$/i.test(rawExecPath)) {
    return { command: rawExecPath, prefixArgs: [], shell: platform === 'win32' };
  }
  if (/\.exe$/i.test(rawExecPath)) {
    return { command: rawExecPath, prefixArgs: [], shell: false };
  }

  const kind = inspectFileKind(rawExecPath);
  if (kind === 'node-script') {
    return { command: nodeExecPath, prefixArgs: [rawExecPath], shell: false };
  }
  return { command: rawExecPath, prefixArgs: [], shell: false };
}

function main() {
  const pnpmSpec = resolvePnpmCommand();
  const [mode, ...rawArgs] = process.argv.slice(2);
  const args = rawArgs.filter((arg) => arg !== '--');

  function runPnpm(argv, cwd = root) {
    execFileSync(pnpmSpec.command, [...pnpmSpec.prefixArgs, ...argv], {
      cwd,
      stdio: 'inherit',
      shell: pnpmSpec.shell,
    });
  }

  function runBin(command, argv, cwd = root) {
    execFileSync(command, argv, { cwd, stdio: 'inherit' });
  }

  try {
    if (!['build', 'bundle', 'start', 'dev'].includes(mode)) throw new Error('Expected build, bundle, start, or dev');
    // dev：首次构建与后续 watch 都带上自动刷新标记，窗口才能在第一次改动时就刷新。
    if (mode === 'dev') process.env.VBOT_LIVE_RELOAD = '1';
    runPnpm(['run', 'build']);
    if (mode === 'build') {
      runPnpm(['exec', 'tauri', 'build', '--features', 'tauri-shell,custom-protocol', '--no-bundle', ...args, '--', '--locked'], desktop);
    } else if (mode === 'bundle') {
      // 出安装包（NSIS/dmg/app）。createUpdaterArtifacts 需要签名私钥；本地没有时自动关掉，只产出安装包。
      const needsKey = !process.env.TAURI_SIGNING_PRIVATE_KEY && !process.env.TAURI_SIGNING_PRIVATE_KEY_PATH;
      const extra = needsKey ? ['--config', JSON.stringify({ bundle: { createUpdaterArtifacts: false } })] : [];
      runPnpm(['exec', 'tauri', 'build', '--features', 'tauri-shell,custom-protocol', ...extra, ...args, '--', '--locked'], desktop);
    } else if (mode === 'start') {
      runBin('cargo', ['build', '--locked', '--manifest-path', 'crates/Cargo.toml', '-p', 'vbot-desktop', '--features', 'tauri-shell']);
      const executable = resolve(root, 'crates/target/debug', process.platform === 'win32' ? 'vbot-desktop.exe' : 'vbot-desktop');
      const startArgs = args.includes('--web-dist') ? args : ['--web-dist', resolve(root, 'apps/desktop-web/dist'), ...args];
      runBin(executable, startArgs);
    } else {
      const watcher = spawn(
        pnpmSpec.command,
        [...pnpmSpec.prefixArgs, '-C', 'apps/desktop-web', 'exec', 'vite', 'build', '--watch', '--emptyOutDir', 'false'],
        { cwd: root, stdio: 'inherit', shell: pnpmSpec.shell },
      );
      const appArgs = args.includes('--web-dist') ? args : ['--web-dist', resolve(root, 'apps/desktop-web/dist'), ...args];
      const app = spawn(
        pnpmSpec.command,
        [...pnpmSpec.prefixArgs, 'exec', 'tauri', 'dev', '--features', 'tauri-shell', '--no-dev-server', '--', '--locked', '--', ...appArgs],
        { cwd: desktop, stdio: 'inherit', shell: pnpmSpec.shell },
      );
      const stop = () => {
        watcher.kill();
        app.kill();
      };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
      app.on('error', (error) => {
        console.error(error.message);
        stop();
        process.exitCode = 1;
      });
      app.on('exit', (code) => {
        watcher.kill();
        process.exitCode = code ?? 1;
      });
      watcher.on('error', (error) => {
        console.error(error.message);
        stop();
        process.exitCode = 1;
      });
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === selfPath) {
  main();
}
