import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const REPO_ROOT = resolve(__dirname, '../..');

export default defineConfig({
  plugins: [tailwindcss(), react()],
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
