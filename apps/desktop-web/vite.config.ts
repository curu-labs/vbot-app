import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const REPO_ROOT = resolve(__dirname, '../..');

// 仅 `pnpm dev:app`（设置了 VBOT_LIVE_RELOAD）启用：每次重建完成后写入 __build，页面轮询到变化就整页刷新。
// shortcut: 整页刷新而非 HMR，界面状态会丢；要保留状态需让 Rust 宿主代理 Vite dev server。
function liveReload(): Plugin {
  return {
    name: 'vbot-live-reload',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'script',
        injectTo: 'body',
        children:
          "(()=>{let id;setInterval(async()=>{try{const t=await(await fetch('/__build',{cache:'no-store'})).text();if(id&&t!==id)location.reload();id=t;}catch{}},1000);})();",
      },
    ],
    // 放在 writeBundle：所有产物写完后才更新标记，避免刷新到写了一半的文件。
    writeBundle(options) {
      if (options.dir) writeFileSync(join(options.dir, '__build'), String(Date.now()));
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), react(), ...(process.env.VBOT_LIVE_RELOAD ? [liveReload()] : [])],
  resolve: {
    // Prevent duplicate React / Zustand instances across shared workspace & linked trees.
    dedupe: ['react', 'react-dom', 'zustand'],
    alias: [
      { find: '@vbot/core-contracts/models', replacement: resolve(REPO_ROOT, 'packages/core-contracts/src/models/index.ts') },
      { find: '@vbot/core-contracts/permissions', replacement: resolve(REPO_ROOT, 'packages/core-contracts/src/permissions/index.ts') },
      { find: '@vbot/core-contracts/runtime', replacement: resolve(REPO_ROOT, 'packages/core-contracts/src/runtime/index.ts') },
      { find: '@vbot/core-contracts/sdk', replacement: resolve(REPO_ROOT, 'packages/core-contracts/src/sdk/index.ts') },
      { find: '@vbot/core-contracts/tools/catalog', replacement: resolve(REPO_ROOT, 'packages/core-contracts/src/tools/catalog.ts') },
      { find: '@vbot/core-contracts/types', replacement: resolve(REPO_ROOT, 'packages/core-contracts/src/types/index.ts') },
      { find: '@vbot/shared/permissions', replacement: resolve(REPO_ROOT, 'packages/shared/src/permissions.ts') },
      { find: '@vbot/shared/rpc', replacement: resolve(REPO_ROOT, 'packages/shared/src/rpc/index.ts') },
      { find: '@vbot/shared', replacement: resolve(REPO_ROOT, 'packages/shared/src/index.ts') },
      { find: /^@vbot\/ui\/(.+)$/, replacement: `${resolve(REPO_ROOT, 'packages/ui/src')}/$1` },
      { find: '@vbot/ui', replacement: resolve(REPO_ROOT, 'packages/ui/src/index.ts') },
    ],
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: resolve(__dirname, 'index.html'),
      output: {
        entryFileNames: 'index.js',
        assetFileNames: 'index.[ext]',
      },
    },
    cssCodeSplit: false,
  },
  base: '',
  server: {
    port: 5174,
    strictPort: true,
  },
});
