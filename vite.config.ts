import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** En dev uniquement : la page /trailer/ peut déposer la vidéo enregistrée dans trailer-video/. */
const saveTrailer = (): Plugin => ({
  name: 'save-trailer',
  apply: 'serve',
  configureServer(server) {
    // dev uniquement : images générées dans le navigateur pour l'appli Android TV (bannière, icône)
    server.middlewares.use('/__save-res', (req, res) => {
      const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? '';
      if (!/^(drawable|mipmap)-?[a-z]*\/[a-z_]+\.(png|jpg)$/.test(name)) return void res.writeHead(400).end();
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const file = resolve(import.meta.dirname, 'android-tv/app/src/main/res', name);
        mkdirSync(resolve(file, '..'), { recursive: true });
        writeFileSync(file, Buffer.concat(chunks));
        res.end('ok');
      });
    });
    server.middlewares.use('/__save-trailer', (req, res) => {
      const ext = new URL(req.url ?? '', 'http://x').searchParams.get('ext') === 'mp4' ? 'mp4' : 'webm';
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const dir = resolve(import.meta.dirname, 'trailer-video');
        mkdirSync(dir, { recursive: true });
        writeFileSync(resolve(dir, `casinholic-trailer.${ext}`), Buffer.concat(chunks));
        res.end('ok');
      });
    });
  },
});

export default defineConfig({
  root: 'client',
  plugins: [saveTrailer()],
  publicDir: false,
  server: {
    port: 5173,
    proxy: { '/socket.io': { target: 'http://localhost:3001', ws: true }, '/avatar': 'http://localhost:3001', '/api': 'http://localhost:3001', '/audio': 'http://localhost:3001' },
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
        trailer: resolve(import.meta.dirname, 'client/trailer/index.html'),
      },
    },
  },
});
