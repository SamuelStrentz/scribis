import { readFileSync } from 'node:fs';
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
  },
  server: { port: 5173, strictPort: true },
});
