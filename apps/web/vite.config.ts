import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Minimum supported browsers (documented in apps/web/README.md): Chrome 111, Safari 16.4, Firefox 128 —
// the baseline Tailwind v4 needs (cascade layers, @property, color-mix()).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { conditions: ['@pc/source'] },
  build: { target: ['chrome111', 'safari16.4', 'firefox128'], outDir: 'dist', assetsInlineLimit: 0 },
  server: { proxy: { '/v1': 'http://localhost:3000', '/api': 'http://localhost:3000' } },
});
