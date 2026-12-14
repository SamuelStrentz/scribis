// Scanner du texte : une image (photo sur Android, zone de l'écran sur PC) est lue par Tesseract (hors ligne),
// le texte s'affiche dans une fenêtre où on le relit et le corrige avant de l'insérer dans la note.
import { t } from './i18n.js';
import './styles/scan.css';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Réduit l'image (2 200 px au plus), la passe en niveaux de gris et renforce le contraste : lecture plus rapide et plus fiable. */
export async function prepareImage(src, maxSide = 2200) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  // petites captures d'écran : on agrandit, Tesseract lit mal le texte de moins de 20 px
  const up = Math.max(img.naturalWidth, img.naturalHeight) < 900 ? 2 : 1;
  const w = Math.round(img.naturalWidth * k * up);
  const h = Math.round(img.naturalHeight * k * up);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h);
  const px = d.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < px.length; i += 4) {
    const y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    px[i] = y;
    if (y < min) min = y;
    if (y > max) max = y;
  }
  const span = Math.max(40, max - min);
  for (let i = 0; i < px.length; i += 4) {
    const y = Math.max(0, Math.min(255, ((px[i] - min) * 255) / span));
    px[i] = px[i + 1] = px[i + 2] = y;
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
}

/** Réduit seulement la photo (2 000 px au plus, JPEG) : pour ML Kit sur Android. */
export async function shrinkImage(src, maxSide = 2000) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}

/** Remet le texte lu en paragraphes : les lignes coupées par la mise en page sont recollées. */
export function tidyText(raw, keepLines) {
  const blocks = String(raw || '').replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  if (keepLines) return blocks.join('\n\n');
  return blocks.map((b) => b.replace(/(\w)-\n(\w)/g, '$1$2').replace(/\s*\n\s*/g, ' ')).join('\n\n');
}

/** Insère le texte à la place de la sélection, un paragraphe par bloc (et par ligne si on garde les retours). */
export function insertText(view, text, keepLines) {
  const { state } = view;
  const para = state.schema.nodes.paragraph;
  const parts = keepLines ? text.split(/\n+/) : text.split(/\n\s*\n/);
  const nodes = parts.map((p) => p.trim()).filter(Boolean).map((p) => para.create(null, state.schema.text(p)));
  if (!nodes.length) return;
  const { $from } = state.selection;
  const tr = state.tr;
  if ($from.parent.type === para && !$from.parent.textContent.trim() && $from.depth > 0) {
    // paragraphe vide : le texte prend sa place
    tr.replaceWith($from.before(), $from.after(), nodes);
  } else {
    // sinon : nouveaux paragraphes après le bloc courant (sans couper la phrase en cours)
    const pos = $from.depth > 0 ? $from.after(1) : $from.pos;
    tr.insert(pos, nodes);
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/**
 * Recadrage avant lecture : un cadre à ajuster au doigt ou à la souris (coins, bords, ou glisser l'intérieur).
 * Renvoie l'image recadrée, 'retake' pour reprendre la photo, ou null si on annule.
 */
export function cropImage(src, { retake = false } = {}) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'scan-crop';
    ov.innerHTML = `<div class="sc-stage"><img alt="" src="${src}"><div class="sc-rect"><span data-h="nw"></span><span data-h="n"></span><span data-h="ne"></span><span data-h="e"></span><span data-h="se"></span><span data-h="s"></span><span data-h="sw"></span><span data-h="w"></span></div></div>
      <p class="sc-tip">${t('Ajustez le cadre autour du texte à lire')}</p>
      <div class="sc-actions">
        ${retake ? `<button class="btn-ghost" data-a="retake">${t('Reprendre la photo')}</button>` : `<button class="btn-ghost" data-a="cancel">${t('Annuler')}</button>`}
        <button class="btn-ghost" data-a="all">${t('Toute l’image')}</button>
        <button class="btn-primary" data-a="ok">${t('Lire cette zone')}</button>
      </div>`;
    document.body.appendChild(ov);
    const img = ov.querySelector('img');
    const box = ov.querySelector('.sc-rect');
    let r = null; // cadre en pixels affichés, relatif à l'image
    let ir = null; // position de l'image à l'écran
    const MIN = 36;
    const place = () => {
      Object.assign(box.style, { left: `${ir.left + r.x}px`, top: `${ir.top + r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    };
    const layout = () => {
      const b = img.getBoundingClientRect();
      const st = ov.querySelector('.sc-stage').getBoundingClientRect();
      const prev = ir && r ? { fx: r.x / ir.width, fy: r.y / ir.height, fw: r.w / ir.width, fh: r.h / ir.height } : { fx: 0.02, fy: 0.02, fw: 0.96, fh: 0.96 };
      ir = { left: b.left - st.left, top: b.top - st.top, width: b.width, height: b.height };
      r = { x: prev.fx * ir.width, y: prev.fy * ir.height, w: prev.fw * ir.width, h: prev.fh * ir.height };
      place();
    };
    img.decode().then(layout).catch(() => finish(null));
    window.addEventListener('resize', layout);
    let drag = null;
    ov.querySelector('.sc-stage').addEventListener('pointerdown', (e) => {
      const h = e.target.dataset && e.target.dataset.h;
      if (!h && e.target !== box) return;
      e.preventDefault();
      drag = { h: h || 'move', x: e.clientX, y: e.clientY, r: { ...r }, id: e.pointerId };
      e.target.setPointerCapture(e.pointerId);
    });
    ov.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      const o = drag.r;
      let { x, y, w, h } = o;
      if (drag.h === 'move') {
        x = Math.max(0, Math.min(ir.width - w, o.x + dx));
        y = Math.max(0, Math.min(ir.height - h, o.y + dy));
      } else {
        if (drag.h.includes('w')) { x = Math.max(0, Math.min(o.x + o.w - MIN, o.x + dx)); w = o.x + o.w - x; }
        if (drag.h.includes('e')) w = Math.max(MIN, Math.min(ir.width - o.x, o.w + dx));
        if (drag.h.includes('n')) { y = Math.max(0, Math.min(o.y + o.h - MIN, o.y + dy)); h = o.y + o.h - y; }
        if (drag.h.includes('s')) h = Math.max(MIN, Math.min(ir.height - o.y, o.h + dy));
      }
      r = { x, y, w, h };
      place();
    });
    const end = () => { drag = null; };
    ov.addEventListener('pointerup', end);
    ov.addEventListener('pointercancel', end);
    const finish = (v) => {
      window.removeEventListener('resize', layout);
      document.removeEventListener('keydown', key, true);
      ov.remove();
      resolve(v);
    };
    const crop = () => {
      const k = img.naturalWidth / ir.width;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(r.w * k));
      c.height = Math.max(1, Math.round(r.h * k));
      c.getContext('2d').drawImage(img, Math.round(r.x * k), Math.round(r.y * k), c.width, c.height, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.92);
    };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
      if (e.key === 'Enter') { e.preventDefault(); finish(crop()); }
    };
    document.addEventListener('keydown', key, true);
    ov.querySelector('.sc-actions').addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]');
      if (!a) return;
      ({ ok: () => finish(crop()), all: () => finish(src), cancel: () => finish(null), retake: () => finish('retake') })[a.dataset.a]();
    });
  });
}

/**
 * Fenêtre de relecture.
 * @param {object} o
 * @param {string} o.image      image à lire (URL de données)
 * @param {(img: string, progress: (p: number) => void) => Promise<string>} o.recognize
 * @param {(text: string, keepLines: boolean) => void} o.onInsert
 * @param {() => void} [o.onRetake]  bouton « Reprendre la photo » (téléphone)
 */
export function scanReview({ image, recognize, onInsert, onRetake }) {
  const ov = document.createElement('div');
  ov.className = 'scan-review';
  ov.innerHTML = `<div class="sr-card">
      <div class="sr-head"><h2>${t('Texte scanné')}</h2><button class="sr-x" title="${esc(t('Fermer (Échap)'))}">✕</button></div>
      <div class="sr-img"><img alt="" src="${image}"></div>
      <div class="sr-progress busy"><div class="sr-bar"><span></span></div><p><span class="sr-stage">${t('Lecture du texte…')}</span> <b></b></p></div>
      <textarea class="no-i18n" spellcheck="true" hidden></textarea>
      <label class="sr-keep" hidden><input type="checkbox"> ${t('Garder les retours à la ligne')}</label>
      <p class="sr-hint" hidden>${t('Relisez et corrigez le texte avant de l’insérer.')}</p>
      <div class="sr-actions">${onRetake ? `<button class="btn-ghost sr-retake">${t('Reprendre la photo')}</button><span class="sr-sp"></span>` : ''}<button class="btn-ghost sr-cancel">${t('Annuler')}</button><button class="btn-primary sr-ok" disabled>${t('Insérer')}</button></div>
    </div>`;
  document.body.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('in'));
  const ta = ov.querySelector('textarea');
  const keep = ov.querySelector('.sr-keep input');
  const ok = ov.querySelector('.sr-ok');
  let raw = '';
  let closed = false;
  const close = () => {
    closed = true;
    ov.classList.remove('in');
    setTimeout(() => ov.remove(), 200);
    document.removeEventListener('keydown', key, true);
  };
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !ok.disabled) { e.preventDefault(); ok.click(); }
  };
  document.addEventListener('keydown', key, true);
  ov.querySelector('.sr-x').onclick = close;
  ov.querySelector('.sr-cancel').onclick = close;
  if (onRetake) ov.querySelector('.sr-retake').onclick = () => { close(); onRetake(); };
  keep.onchange = () => { ta.value = tidyText(raw, keep.checked); };
  ok.onclick = () => {
    const text = ta.value.trim();
    close();
    if (text) onInsert(text, keep.checked);
  };
  const bar = ov.querySelector('.sr-bar span');
  const pct = ov.querySelector('.sr-progress b');
  const stage = ov.querySelector('.sr-stage');
  const box = ov.querySelector('.sr-progress');
  // avancement : un nombre (0 à 1) ou { p, s } avec le nom de l'étape en cours
  const onProgress = (x) => {
    const p = typeof x === 'number' ? x : x && x.p;
    if (x && x.s) stage.textContent = t(x.s);
    if (typeof p !== 'number' || Number.isNaN(p)) return;
    const v = Math.round(Math.max(0, Math.min(1, p)) * 100);
    box.classList.remove('busy');
    bar.style.width = `${v}%`;
    pct.textContent = `${v} %`;
  };
  let timer;
  const timeout = new Promise((_r, reject) => { timer = setTimeout(() => reject(new Error(t('la lecture prend trop de temps (plus de 90 secondes).'))), 90000); });
  Promise.race([recognize(image, onProgress), timeout]).finally(() => clearTimeout(timer)).then((text) => {
    if (closed) return;
    raw = text || '';
    ov.querySelector('.sr-progress').hidden = true;
    if (!raw.trim()) {
      ov.querySelector('.sr-hint').hidden = false;
      ov.querySelector('.sr-hint').textContent = t('Aucun texte trouvé dans l’image. Essayez avec une photo plus nette ou une zone plus grande.');
      return;
    }
    ta.hidden = false;
    ov.querySelector('.sr-keep').hidden = false;
    ov.querySelector('.sr-hint').hidden = false;
    ta.value = tidyText(raw, false);
    ok.disabled = false;
    ta.focus();
  }).catch((e) => {
    if (closed) return;
    ov.querySelector('.sr-progress').innerHTML = `<p class="sr-err">${esc(t('La lecture du texte a échoué :'))} ${esc(e && e.message ? e.message : String(e))}</p>`;
  });
}
