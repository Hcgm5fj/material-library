import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { materialLibraryPwa } from './vite-pwa-plugin.ts';

export default defineConfig({
  plugins: [
    react(),
    materialLibraryPwa('手机里的电子元器件物料库，离线记录库存、预警与批量导入。数据只保存在本机。'),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
  },
  optimizeDeps: {
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
  worker: {
    format: 'es',
  },
});
