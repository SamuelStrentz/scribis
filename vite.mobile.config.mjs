import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Construction de la version téléphone (dossier mobile/ → dist-mobile/, embarqué par Capacitor)
export default defineConfig({
  root: 'mobile',
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) }, // version affichée = version du CHANGELOG
  build: {
    outDir: '../dist-mobile',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    target: 'chrome110',
  },
  server: { port: 5174, strictPort: true, fs: { allow: ['..'] } },
});
