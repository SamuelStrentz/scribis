// Lecture du texte (Tesseract) : fichiers copiés tels quels dans le dossier « ocr » de l'interface compilée.
import { copyFileSync, mkdirSync } from 'node:fs';

const OCR_FILES = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz', 'fra.traineddata.gz'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
];
export const ocrFiles = {
  name: 'scribis-ocr-files',
  writeBundle(opts) {
    const dir = `${opts.dir}/ocr`;
    mkdirSync(dir, { recursive: true });
    for (const [from, to] of OCR_FILES) copyFileSync(new URL(`./${from}`, import.meta.url), `${dir}/${to}`);
  },
};
