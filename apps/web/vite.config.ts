import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Removes stale hashed bundles in ../../public/assets before each build while keeping .gitkeep intact. */
function cleanStaleAssetsPlugin(): Plugin {
  return {
    name: 'van-nav-clean-stale-assets',
    apply: 'build',
    buildStart() {
      const assetsDir = path.resolve(__dirname, '../../public/assets');
      if (fs.existsSync(assetsDir)) {
        fs.rmSync(assetsDir, { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig({
  define: {
    'import.meta.env.VITE_VAN_NAV_VERSION': JSON.stringify(fs.readFileSync(path.resolve(__dirname, '../../internal/release/VERSION'), 'utf8').trim()),
  },
  plugins: [cleanStaleAssetsPlugin(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': 'http://127.0.0.1:6412',
      '/mcp': 'http://127.0.0.1:6412',
      '/s/': 'http://127.0.0.1:6412',
      '/manifest.json': 'http://127.0.0.1:6412',
      '/healthz': 'http://127.0.0.1:6412',
    },
  },
  build: {
    outDir: '../../public',
    emptyOutDir: false,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/react-router')) {
            return 'react-vendor';
          }
          if (id.includes('/@radix-ui/')) return 'radix-vendor';
          if (id.includes('/lucide-react/')) return 'icons-vendor';
          if (id.includes('/pinyin-match/')) return 'pinyin-vendor';
          if (id.includes('/@dnd-kit/')) return 'dnd-vendor';
          return undefined;
        },
      },
    },
  },
});
