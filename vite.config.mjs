import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { ocrFiles } from './vite.ocr-files.mjs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  root: 'src',
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) }, // version affichée = version du CHANGELOG
  plugins: [ocrFiles],
  build: {
    outDir: '../dist/renderer',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    target: 'chrome120',
    // fenêtre principale + fenêtre de dessin (à part, déplaçable sur un autre écran)
    rollupOptions: { input: { main: fileURLToPath(new URL('./src/index.html', import.meta.url)), draw: fileURLToPath(new URL('./src/draw.html', import.meta.url)) } },
  },
  server: { port: 5173, strictPort: true },
});
