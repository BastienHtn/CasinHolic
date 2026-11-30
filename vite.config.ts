import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: 'client',
  publicDir: false,
  server: {
    port: 5173,
    proxy: { '/socket.io': { target: 'http://localhost:3001', ws: true }, '/avatar': 'http://localhost:3001' },
    fs: { allow: ['..'] },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    // l'écran TV embarque Pixi + Three.js (~300 Ko gzip), chargé une fois par soirée
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        host: resolve(import.meta.dirname, 'client/index.html'),
        play: resolve(import.meta.dirname, 'client/play/index.html'),
      },
    },
  },
});
