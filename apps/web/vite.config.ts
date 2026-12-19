import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' lets the build be served from any path in S3.
// Two pages, one per language: index.html (English, default) and zh.html (Chinese).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    rollupOptions: {
      input: {
        en: resolve(__dirname, 'index.html'),
        zh: resolve(__dirname, 'zh.html'),
      },
    },
  },
});
