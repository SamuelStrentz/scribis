// Aperçu du PDF avant l'export : les pages du PDF réellement produit, avec « Enregistrer » ou « Annuler ».
import { t } from '../i18n.js';

let pdfjs = null;
async function lib() {
  if (pdfjs) return pdfjs;
  pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs');
  const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  return pdfjs;
}

/**
 * @param {Uint8Array} bytes  PDF
 * @param {string} name  nom proposé
 * @returns {Promise<'save'|'print'|null>}
 */
export async function previewPdf(bytes, name) {
  const { getDocument } = await lib();
  const task = getDocument({ data: bytes, isEvalSupported: false, disableFontFace: false });
  const pdf = await task.promise;
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'pdfv-back';
    back.innerHTML = `<div class="pdfv">
      <div class="pdfv-bar">
        <div class="pdfv-title"><b>${t('Aperçu du PDF')}</b><span>${String(name).replace(/[<>&]/g, '')} · ${pdf.numPages} ${t(pdf.numPages > 1 ? 'pages' : 'page')}</span></div>
        <div class="pdfv-zoom"><button data-z="-1" title="${t('Zoom arrière')}">−</button><span class="pdfv-pct">100 %</span><button data-z="1" title="${t('Zoom avant')}">+</button></div>
        <div class="pdfv-acts"><button class="btn-ghost" data-act="cancel">${t('Annuler')}</button><button class="btn-primary" data-act="save">${t('Enregistrer le PDF…')}</button></div>
      </div>
      <div class="pdfv-pages"></div>
    </div>`;
    document.body.appendChild(back);
    const pages = back.querySelector('.pdfv-pages');
    let zoom = 1;
    let token = 0;
    async function draw() {
      const my = ++token;
      back.querySelector('.pdfv-pct').textContent = `${Math.round(zoom * 100)} %`;
      pages.innerHTML = '';
      const width = Math.min(pages.clientWidth - 48, 900) * zoom;
      const dpr = window.devicePixelRatio || 1;
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        if (my !== token) return;
        const base = page.getViewport({ scale: 1 });
        const scale = width / base.width;
        const vp = page.getViewport({ scale: scale * dpr });
        const c = document.createElement('canvas');
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        c.style.width = `${Math.floor(vp.width / dpr)}px`;
        c.style.height = `${Math.floor(vp.height / dpr)}px`;
        c.className = 'pdfv-page';
        pages.appendChild(c);
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      }
    }
    const done = (v) => {
      document.removeEventListener('keydown', key, true);
      token++;
      back.remove();
      resolve(v); // d'abord la réponse : rien ne doit empêcher l'export (ni bloquer les autres actions)
      // libère pdf.js ; selon la version, destroy() est sur le document ou sur la tâche de chargement
      try {
        const kill = (typeof pdf.destroy === 'function' && pdf.destroy()) || (typeof task.destroy === 'function' && task.destroy());
        if (kill && kill.catch) kill.catch(() => {});
      } catch { /* déjà libéré */ }
    };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); done('save'); }
    };
    document.addEventListener('keydown', key, true);
    back.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.z) { zoom = Math.max(0.5, Math.min(2, zoom + Number(b.dataset.z) * 0.25)); draw(); return; }
      if (b.dataset.act === 'cancel') done(null);
      if (b.dataset.act === 'save') done('save');
    });
    requestAnimationFrame(() => draw().catch((e) => console.error(e)));
  });
}
