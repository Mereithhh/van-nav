import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 2333,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:6412',
        changeOrigin: true,
      },
      '/mcp': {
        target: 'http://localhost:6412',
        changeOrigin: true,
      },
      '/manifest.json': {
        target: 'http://localhost:6412',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'build',
    emptyOutDir: true,
    sourcemap: false,
  },
});
