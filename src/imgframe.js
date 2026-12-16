// Cadrage des images : forme (originale, carré, 4:3, 16:9, rond) et largeur (25 à 100 % de la zone de texte).
// Le Markdown ne sait pas le noter : réglage gardé par image (clé = adresse de l'image) dans l'en-tête YAML.
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey, NodeSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { setAlign, currentAlign, ALIGN_ICONS } from './align.js';
import { t } from './i18n.js';

export const frameKey = new PluginKey('scribis-imgframe');
export const FRAMES = [
  { id: 'original', label: 'Originale' },
  { id: 'carre', label: 'Carré' },
  { id: '4-3', label: '4:3' },
  { id: '16-9', label: '16:9' },
  { id: 'rond', label: 'Rond' },
];
export const WIDTHS = [25, 33, 50, 75, 100];
const clean = (v) => {
  const out = {};
  if (v && FRAMES.some((f) => f.id === v.cadre) && v.cadre !== 'original') out.cadre = v.cadre;
  if (v && WIDTHS.includes(Number(v.largeur)) && Number(v.largeur) !== 100) out.largeur = Number(v.largeur);
  return Object.keys(out).length ? out : null;
};

export function imageFramePlugin({ initial = {}, onChange }) {
  return $prose(() => new Plugin({
    key: frameKey,
    state: {
      init: () => {
        const m = new Map();
        for (const [src, v] of Object.entries(initial || {})) { const c = clean(v); if (c) m.set(src, c); }
        return m;
      },
      apply(tr, value) {
        const meta = tr.getMeta(frameKey);
        if (!meta) return value;
        const m = new Map(value);
        const c = clean({ ...(m.get(meta.src) || {}), ...meta.patch });
        if (c) m.set(meta.src, c); else m.delete(meta.src);
        return m;
      },
    },
    props: {
      decorations(state) {
        const map = frameKey.getState(state);
        if (!map.size) return null;
        const decos = [];
        state.doc.descendants((node, pos) => {
          if (node.type.name !== 'image-block') return true;
          const f = map.get(node.attrs.src);
          if (f) decos.push(Decoration.node(pos, pos + node.nodeSize, { 'data-cadre': f.cadre || 'original', style: `--img-w:${f.largeur || 100}%` }));
          return false;
        });
        return DecorationSet.create(state.doc, decos);
      },
    },
    view: () => ({ update(view, prev) { if (frameKey.getState(prev) !== frameKey.getState(view.state) && onChange) onChange(); } }),
  }));
}

/** Réglages à enregistrer : seulement pour les images encore présentes. */
export function collectFrames(state) {
  const map = frameKey.getState(state);
  const out = {};
  if (!map || !map.size) return out;
  state.doc.descendants((node) => {
    if (node.type.name === 'image-block' && map.has(node.attrs.src)) out[node.attrs.src] = map.get(node.attrs.src);
    return node.type.name !== 'image-block';
  });
  return out;
}

/* ---------- Bouton au survol d'une image ---------- */
const ICON_FRAME = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 1.5v10.5h10.5M1.5 4H12v10.5"/></svg>';
const FRAME_ICONS = {
  original: '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="5" width="16" height="10" rx="1.5"/></svg>',
  carre: '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="4" y="4" width="12" height="12" rx="1.5"/></svg>',
  '4-3': '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2.5" y="4" width="15" height="11.2" rx="1.5"/></svg>',
  '16-9': '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="5.5" width="17" height="9.5" rx="1.5"/></svg>',
  rond: '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="10" cy="10" r="6.5"/></svg>',
};

function posOfImage(view, el) {
  let found = null;
  view.state.doc.descendants((node, pos) => {
    if (found != null) return false;
    if (node.type.name === 'image-block' && view.nodeDOM(pos) === el) { found = pos; return false; }
    return true;
  });
  return found;
}

export function setupImageUi({ scroller, getView, touch = false }) {
  const btn = document.createElement('button');
  btn.className = 'img-frame-btn';
  btn.innerHTML = ICON_FRAME;
  btn.title = t('Cadrage et alignement de l’image');
  btn.tabIndex = -1;
  btn.hidden = true;
  scroller.appendChild(btn);
  // dessin de Scribis : bouton pour le rouvrir et le modifier
  const edit = document.createElement('button');
  edit.className = 'img-frame-btn img-draw-btn';
  edit.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 13.5l.8-3.2L11 2.6a1.5 1.5 0 0 1 2.1 0l.3.3a1.5 1.5 0 0 1 0 2.1L5.7 12.7z"/><path d="M9.8 3.8l2.4 2.4"/></svg>';
  edit.title = t('Modifier le dessin');
  edit.tabIndex = -1;
  edit.hidden = true;
  scroller.appendChild(edit);
  edit.addEventListener('mousedown', (e) => e.preventDefault());
  edit.onclick = () => {
    const v = getView();
    if (!v || !cur) return;
    const pos = posOfImage(v, cur);
    if (pos == null) return;
    const img = cur.querySelector('img[src]');
    window.dispatchEvent(new CustomEvent('scribis-draw-edit', { detail: { src: v.state.doc.nodeAt(pos).attrs.src, url: img ? img.currentSrc || img.src : '' } }));
  };
  const isDrawing = (block) => {
    const img = block.querySelector('img[src]');
    return !!img && (img.getAttribute('alt') === 'Dessin' || /(^|\/)dessin-[^/]*\.png$/i.test(img.getAttribute('src') || ''));
  };
  let cur = null;
  let pop = null;
  const closePop = () => { if (pop) { pop.remove(); pop = null; } };
  document.addEventListener('pointerdown', (e) => { if (pop && !e.target.closest('.img-frame-pop') && e.target !== btn && !btn.contains(e.target)) closePop(); }, true);

  const place = (block) => {
    const img = block.querySelector('.image-wrapper img, img') || block;
    const r = img.getBoundingClientRect();
    const s = scroller.getBoundingClientRect();
    btn.style.left = `${r.right - s.left - 34}px`;
    btn.style.top = `${r.top - s.top + scroller.scrollTop + 8}px`;
    btn.hidden = false;
    edit.hidden = !isDrawing(block);
    edit.style.left = `${r.right - s.left - 66}px`;
    edit.style.top = btn.style.top;
    cur = block;
  };
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.onclick = () => {
    const v = getView();
    if (!v || !cur) return;
    const pos = posOfImage(v, cur);
    if (pos == null) return;
    const node = v.state.doc.nodeAt(pos);
    const f = frameKey.getState(v.state).get(node.attrs.src) || {};
    const top = v.state.doc.resolve(pos).depth === 0;
    if (top) v.dispatch(v.state.tr.setSelection(NodeSelection.create(v.state.doc, pos)));
    const align = top ? currentAlign(v.state) : null;
    closePop();
    pop = document.createElement('div');
    pop.className = 'img-frame-pop sc-pop';
    pop.innerHTML = `
      <div class="ifp-title">${t('Cadrage')}</div>
      <div class="ifp-row">${FRAMES.map((x) => `<button data-cadre="${x.id}" class="${(f.cadre || 'original') === x.id ? 'on' : ''}" title="${t(x.label)}">${FRAME_ICONS[x.id]}</button>`).join('')}</div>
      <div class="ifp-title">${t('Largeur')}</div>
      <div class="ifp-row">${WIDTHS.map((w) => `<button data-largeur="${w}" class="${(f.largeur || 100) === w ? 'on' : ''}">${w} %</button>`).join('')}</div>
      ${top ? `<div class="ifp-title">${t('Alignement')}</div><div class="ifp-row">${['left', 'center', 'right'].map((a) => `<button data-align="${a}" class="${(align || 'left') === a ? 'on' : ''}">${ALIGN_ICONS[a]}</button>`).join('')}</div>` : ''}`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth))}px`;
    pop.style.top = `${Math.min(window.innerHeight - pop.offsetHeight - 8, r.bottom + 6)}px`;
    pop.addEventListener('mousedown', (e) => e.preventDefault());
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const view = getView();
      const p2 = posOfImage(view, cur);
      if (p2 == null) return;
      const src = view.state.doc.nodeAt(p2).attrs.src;
      if (b.dataset.cadre) view.dispatch(view.state.tr.setMeta(frameKey, { src, patch: { cadre: b.dataset.cadre } }));
      if (b.dataset.largeur) view.dispatch(view.state.tr.setMeta(frameKey, { src, patch: { largeur: Number(b.dataset.largeur) } }));
      if (b.dataset.align) { view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, p2))); setAlign(view, b.dataset.align); }
      b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      requestAnimationFrame(() => cur && cur.isConnected && place(cur));
    });
  };
  if (touch) {
    const refresh = () => {
      const v = getView();
      const sel = v && v.state.selection;
      if (!sel || !sel.node || sel.node.type.name !== 'image-block') { btn.hidden = true; edit.hidden = true; return; }
      const dom = v.nodeDOM(sel.from);
      if (dom) place(dom); else { btn.hidden = true; edit.hidden = true; }
    };
    scroller.addEventListener('scroll', () => requestAnimationFrame(refresh), { passive: true });
    return { refresh: () => requestAnimationFrame(refresh) };
  }
  scroller.addEventListener('mousemove', (e) => {
    if (e.target === btn || btn.contains(e.target) || e.target === edit || edit.contains(e.target)) return;
    const block = e.target.closest && e.target.closest('.milkdown-image-block');
    if (block && block.querySelector('img[src]')) place(block);
    else if (!pop) { btn.hidden = true; edit.hidden = true; }
  });
  scroller.addEventListener('mouseleave', () => { if (!pop) { btn.hidden = true; edit.hidden = true; } });
  return { refresh: () => {} };
}
