// Lecture du texte d’une image sur PC (Tesseract dans un worker, hors ligne). Fichiers embarqués dans « ocr/ ».
// Sur Android, c'est ML Kit qui lit le texte (android/app/src/main/java/perso/scribis/ScribisOcrPlugin.java).
import Tesseract from 'tesseract.js/dist/tesseract.esm.min.js';

let ready = null;
// étapes affichées dans la fenêtre de relecture
const STAGES = {
  'loading tesseract core': 'Chargement du moteur de lecture…',
  'initializing tesseract': 'Chargement du moteur de lecture…',
  'loading language traineddata': 'Chargement de la langue…',
  'initializing api': 'Préparation…',
  'recognizing text': 'Lecture du texte…',
};
let progress = null;
const url = (p) => new URL(p, window.location.href).href;

function getWorker() {
  if (ready) return ready;
  ready = Tesseract.createWorker(['fra', 'eng'], 1, {
    workerPath: url('ocr/worker.min.js'),
    corePath: url('ocr/tesseract-core-simd-lstm.wasm.js'),
    langPath: url('ocr'),
    gzip: true,
    workerBlobURL: false,
    logger: (m) => {
      if (!progress) return;
      const s = STAGES[m.status];
      if (s) progress({ p: m.progress, s });
    },
  });
  ready.catch(() => { ready = null; });
  return ready;
}

export async function recognize(dataUrl, onProgress) {
  progress = onProgress;
  if (progress) progress({ s: 'Chargement du moteur de lecture…' });
  const worker = await getWorker();
  try {
    const { data } = await worker.recognize(dataUrl);
    return data.text || '';
  } finally {
    progress = null;
  }
}
