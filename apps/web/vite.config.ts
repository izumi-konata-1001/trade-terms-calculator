import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' 让打包结果可以放在 S3 任意路径下
export default defineConfig({ plugins: [react()], base: './' });
