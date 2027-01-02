import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

export default defineConfig({
  root: rootDir,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@lingua/types': path.resolve(rootDir, 'packages/types/src/index.ts'),
      '@lingua/core': path.resolve(rootDir, 'packages/core/src/index.ts'),
      '@lingua/auth': path.resolve(rootDir, 'packages/auth/src/index.ts'),
      '@lingua/api': path.resolve(rootDir, 'packages/api/src/index.ts'),
      '@lingua/ui': path.resolve(rootDir, 'packages/ui/src/index.tsx'),
    },
  },
  build: {
    outDir: path.resolve(rootDir, 'dist'),
    emptyOutDir: true,
  },
});
