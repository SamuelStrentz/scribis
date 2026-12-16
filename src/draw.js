// Page de dessin : dessin libre (4 types de mine), blocs et formes de diagramme (rotation libre, texte, légende),
// connecteurs reliés aux formes et tracés à angles droits sur une grille, zones de texte.
// « Insérer » ajoute le dessin à la note en PNG ; les éléments sont gardés dans l'image pour pouvoir le modifier ensuite.
import { t } from './i18n.js';
import './styles/draw.css';
import {
  GRID, FONT, SHAPE_KINDS, SIDES, OPPOSITE, defaultSize, drawAll, drawObj, drawConn, mapById, bounds, hit,
  transform, snap, port, nearestSide, toLocal, toWorld, center, aabb, INK, TEXT_INK, labelBox,
} from './draw/render.js';
import {
  linesOf, plainRich, richText, hasStyle, toHtml, fromDom, getOffsets, setOffsets, applyStyle, clearStyles, styleAt,
} from './draw/rich.js';
import { embed } from './draw/png.js';

/* ---------- Icônes ---------- */
const I = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  select: I('<path d="M5 3l14 7.5-6.2 1.6L10 18z"/>'),
  standard: I('<path d="M4 20c4-1 6-6 9-9l3-3a2.1 2.1 0 0 1 3 3l-3 3c-3 3-8 5-9 9"/>'),
  pencil: I('<path d="M4 20l1.2-4.5L16 4.7a2 2 0 0 1 2.9 0l.4.4a2 2 0 0 1 0 2.9L8.5 18.8z"/><path d="M14.5 6.2l3.3 3.3"/>'),
  ballpoint: I('<path d="M5 19l2-6 9.5-9.5a1.6 1.6 0 0 1 2.3 0l.7.7a1.6 1.6 0 0 1 0 2.3L10 16z"/><path d="M5 19l2.4-.6"/>'),
  fountain: I('<path d="M12 3l5 7-5 11-5-11z"/><circle cx="12" cy="11" r="1.4"/><path d="M12 12.5V21"/>'),
  eraser: I('<path d="M8 20h12M4.6 14.6l8.5-8.5a2 2 0 0 1 2.8 0l2.9 2.9a2 2 0 0 1 0 2.8L12 18.6a2 2 0 0 1-2.8 0l-4.6-4.6a2 2 0 0 1 0-2.8z"/><path d="M9 10l5 5"/>'),
  process: I('<rect x="3.5" y="7" width="17" height="10" rx="1"/>'),
  terminal: I('<rect x="3.5" y="7" width="17" height="10" rx="5"/>'),
  decision: I('<path d="M12 4l8.5 8-8.5 8-8.5-8z"/>'),
  data: I('<path d="M7 7h13.5l-3.5 10H3.5z"/>'),
  document: I('<path d="M4.5 5h15v11.5c-3-2-5 2.5-7.5 1-2.5-1.5-4.5-1.5-7.5.5z"/>'),
  note: I('<path d="M4.5 5h11l4 4v10h-15z"/><path d="M15.5 5v4h4"/>'),
  ellipse: I('<ellipse cx="12" cy="12" rx="8.5" ry="6"/>'),
  circle: I('<circle cx="12" cy="12" r="7.5"/>'),
  triangle: I('<path d="M12 4l8.5 15h-17z"/>'),
  hexagon: I('<path d="M7 5.5h10l4 6.5-4 6.5H7l-4-6.5z"/>'),
  database: I('<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"/>'),
  server: I('<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M5 9.2h14M5 14.8h14"/><circle cx="15.5" cy="6.3" r=".6" fill="currentColor"/><circle cx="15.5" cy="12" r=".6" fill="currentColor"/><circle cx="15.5" cy="17.6" r=".6" fill="currentColor"/>'),
  cloud: I('<path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z"/>'),
  user: I('<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/>'),
  screen: I('<rect x="3.5" y="4.5" width="17" height="11.5" rx="1.5"/><path d="M12 16v3M8 20h8"/>'),
  'brace-l': I('<path d="M15 4c-3 0-3 1.5-3 4v1.5c0 1.5-1 2.5-3 2.5 2 0 3 1 3 2.5V16c0 2.5 0 4 3 4"/>'),
  'brace-r': I('<path d="M9 4c3 0 3 1.5 3 4v1.5c0 1.5 1 2.5 3 2.5-2 0-3 1-3 2.5V16c0 2.5 0 4-3 4"/>'),
  arrow: I('<path d="M4 18L19 5M19 5h-6M19 5v6"/>'),
  double: I('<path d="M5 19L19 5M19 5h-5.5M19 5v5.5M5 19h5.5M5 19v-5.5"/>'),
  line: I('<path d="M4 18L20 6"/>'),
  dashed: I('<path d="M4 18L20 6" stroke-dasharray="3 3"/><path d="M20 6h-5M20 6v5"/>'),
  ortho: I('<path d="M4 18h8V6h8M20 6l-3-3M20 6l-3 3"/>'),
  straight: I('<path d="M4 18L20 6M20 6h-5M20 6v5"/>'),
  text: I('<path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6"/>'),
  grid: I('<path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>'),
  undo: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  redo: I('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  trash: I('<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>'),
  clear: I('<path d="M4 4h16v16H4z" stroke-dasharray="3 2.5"/><path d="M9 9l6 6M15 9l-6 6"/>'),
  fill: I('<path d="M5 12l7-7 7 7-7 7z" fill="currentColor" fill-opacity=".35"/>'),
  hl: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M14.5 4.5l5 5-8 8H6.5v-5z"/><path d="M4 21h16" stroke="var(--c, #E6B800)" stroke-width="3" stroke-linecap="round"/></svg>',
  alLeft: I('<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>'),
  alCenter: I('<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>'),
  alRight: I('<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>'),
  clearFmt: I('<path d="M6 5h12M12 5l-3 14M4 20l16-16"/>'),
  fullscreen: I('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  caret: '<svg viewBox="0 0 10 10" width="8" height="8"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
};
const PENS = [['standard', 'Standard'], ['pencil', 'Crayon papier'], ['ballpoint', 'Stylo'], ['fountain', 'Stylo plume']];
const CONNS = [['arrow', 'Flèche'], ['double', 'Flèche double sens'], ['line', 'Ligne'], ['dashed', 'Flèche en pointillés']];
const COLORS = ['#4a515b', '#1f2328', '#8a9099', '#d1242f', '#e8590c', '#e3b341', '#2da44e', '#0969da', '#4682b6', '#8250df', '#bf3989', '#ffffff'];
const TEXT_SIZES = [14, 18, 24, 32, 44, 60];
const BASIC = ['process', 'terminal', 'decision', 'data', 'document', 'note', 'ellipse', 'circle', 'triangle', 'hexagon'];
const IT = ['database', 'server', 'cloud', 'user', 'screen', 'brace-l', 'brace-r'];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const shapeLabel = (k) => (SHAPE_KINDS.find((s) => s[0] === k) || [k, k])[1];

/**
 * Ouvre la page de dessin.
 * @param {object} o
 * @param {'modal'|'tab'} [o.mode]  PC : fenêtre par-dessus la note ; téléphone : page plein écran sous la barre d'onglets
 * @param {HTMLElement} [o.anchor]  zone recouverte par la fenêtre (PC)
 * @param {{ objs: object[] }} [o.initial]  dessin à modifier
 * @param {(blob: Blob) => Promise<void>} o.onInsert
 * @param {() => void} [o.onClose]
 */
export function openDrawing({ mode = 'modal', anchor = null, initial = null, onInsert, onClose, fullscreen = null }) {
  const existing = document.querySelector('.draw-page');
  if (existing) { existing._ctl?.show(); return existing._ctl; }
  const touch = matchMedia('(pointer: coarse)').matches;
  const st = {
    tool: 'select', pen: 'standard', shape: 'process', conn: 'arrow', route: 'ortho',
    color: INK, w: 2, a: 1, fill: false, size: 24, grid: true,
    objs: [], sel: -1, undo: [], redo: [],
  };
  try { Object.assign(st, JSON.parse(localStorage.getItem('scribis-dessin') || '{}')); } catch { /* réglages par défaut */ }
  if (!st.v2) { st.color = st.color === '#1f2328' ? INK : st.color; st.v2 = true; } // 1.9.2 : teinte par défaut plus douce
  Object.assign(st, { tool: initial ? 'select' : st.tool === 'eraser' ? 'select' : st.tool || 'select', objs: [], sel: -1, undo: [], redo: [] });
  // contours et flèches fins par défaut (l'épaisseur choisie pour le dessin libre est réduite)
  const lineW = () => Math.round(Math.max(1, Math.min(8, st.w * 0.6)) * 10) / 10;
  const labelSize = () => Math.max(11, Math.round(st.size * 0.58));
  const remember = () => { try { localStorage.setItem('scribis-dessin', JSON.stringify({ tool: st.tool, pen: st.pen, shape: st.shape, conn: st.conn, route: st.route, color: st.color, w: st.w, a: st.a, fill: st.fill, size: st.size, grid: st.grid, v2: true })); } catch { /* sans importance */ } };

  /* --- Page --- */
  const backdrop = mode === 'modal' ? document.createElement('div') : null;
  if (backdrop) { backdrop.className = 'dw-backdrop'; document.body.appendChild(backdrop); }
  const page = document.createElement('div');
  page.className = `draw-page ${mode}${touch ? ' touch' : ''}`;
  page.tabIndex = -1; // les raccourcis (Ctrl+Z, Suppr…) vont au dessin, pas à la note
  const btn = (id, icon, label) => `<button class="dw-btn" data-id="${id}" title="${esc(t(label))}">${icon}</button>`;
  page.innerHTML = `
    <div class="dw-bar">
      <div class="dw-group">
        ${btn('select', ICONS.select, 'Sélectionner et déplacer')}
        <div class="dw-drop">${btn('pen', ICONS[st.pen], 'Dessin libre')}<button class="dw-more" data-more="pen" title="${esc(t('Type de mine'))}">${ICONS.caret}</button></div>
        ${btn('eraser', ICONS.eraser, 'Gomme')}
      </div>
      <div class="dw-group">
        <div class="dw-drop">${btn('shape', ICONS[st.shape], 'Formes')}<button class="dw-more" data-more="shape" title="${esc(t('Formes'))}">${ICONS.caret}</button></div>
        <div class="dw-drop">${btn('conn', ICONS[st.conn], 'Connecteurs')}<button class="dw-more" data-more="conn" title="${esc(t('Connecteurs'))}">${ICONS.caret}</button></div>
        ${btn('text', ICONS.text, 'Zone de texte')}
      </div>
      <div class="dw-group">
        <button class="dw-color" data-more="color" title="${esc(t('Couleur'))}"><span></span></button>
        <button class="dw-stroke" data-more="stroke" title="${esc(t('Épaisseur et intensité'))}"><span class="dw-stroke-prev"></span></button>
        ${btn('fill', ICONS.fill, 'Remplir les formes')}
        ${btn('grid', ICONS.grid, 'Grille (aimantée)')}
      </div>
      <div class="dw-group">
        ${btn('undo', ICONS.undo, 'Annuler (Ctrl+Z)')}
        ${btn('redo', ICONS.redo, 'Rétablir (Ctrl+Y)')}
        ${btn('delete', ICONS.trash, 'Supprimer la sélection (Suppr)')}
        ${btn('clear', ICONS.clear, 'Tout effacer')}
      </div>
      ${fullscreen ? `<div class="dw-group dw-right">${btn('fullscreen', ICONS.fullscreen, 'Plein écran (F11)')}</div>` : ''}
    </div>
    <div class="dw-stage"><canvas class="dw-base"></canvas><canvas class="dw-live"></canvas><div class="dw-text no-i18n" contenteditable="true" spellcheck="true" hidden></div></div>
    <div class="dw-foot">
      <button class="btn-primary dw-insert">${t(initial ? 'Mettre à jour' : 'Insérer')}</button>
      <span class="dw-hint"></span>
      <button class="btn-ghost dw-close">${t('Fermer')}</button>
    </div>`;
  document.body.appendChild(page);
  const $ = (s) => page.querySelector(s);
  const stage = $('.dw-stage');
  const base = $('.dw-base');
  const live = $('.dw-live');
  const ed = $('.dw-text');
  const bctx = base.getContext('2d');
  const lctx = live.getContext('2d');
  let W = 0;
  let H = 0;
  const HANDLE = touch ? 14 : 9;
  const PORT_R = touch ? 7 : 5;

  function place() {
    if (mode !== 'modal' || !anchor) return;
    const r = anchor.getBoundingClientRect();
    const m = 14;
    Object.assign(page.style, { left: `${r.left + m}px`, top: `${r.top + m}px`, width: `${r.width - 2 * m}px`, height: `${r.height - 2 * m}px` });
  }
  function resize() {
    place();
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = window.devicePixelRatio || 1;
    W = r.width;
    H = r.height;
    for (const c of [base, live]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      c.style.width = `${W}px`;
      c.style.height = `${H}px`;
      c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    renderBase();
    renderLive();
  }

  /* --- Rendu --- */
  let editing = null; // { index, field, before }
  function renderBase() {
    bctx.save();
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, base.width, base.height);
    bctx.restore();
    if (st.grid) {
      bctx.save();
      for (let x = GRID; x < W; x += GRID) { bctx.fillStyle = x % (GRID * 5) ? '#eef0f3' : '#dfe3e8'; bctx.fillRect(Math.round(x), 0, 1, H); }
      for (let y = GRID; y < H; y += GRID) { bctx.fillStyle = y % (GRID * 5) ? '#eef0f3' : '#dfe3e8'; bctx.fillRect(0, Math.round(y), W, 1); }
      bctx.restore();
    }
    const skip = editing && editing.field === 'text' ? editing.index : -1;
    drawAll(bctx, st.objs, skip);
  }
  let current = null; // élément en cours de tracé
  let hover = null; // forme survolée (pour ses points de liaison)
  let target = null; // forme visée par une flèche en cours
  const byId = () => mapById(current ? [...st.objs, current] : st.objs);
  function renderLive() {
    lctx.save();
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, live.width, live.height);
    lctx.restore();
    const ids = byId();
    if (current) {
      if (current.t === 'c') drawConn(lctx, current, ids); else drawObj(lctx, current, ids);
    }
    const sel = st.objs[st.sel];
    lctx.save();
    lctx.strokeStyle = '#4682b6';
    lctx.fillStyle = '#fff';
    lctx.lineWidth = 1.2;
    if (sel) {
      if (sel.t === 'c') {
        const pts = connEnds(sel, ids);
        for (const [x, y] of pts) { lctx.beginPath(); lctx.arc(x, y, HANDLE / 2 + 1, 0, Math.PI * 2); lctx.fill(); lctx.stroke(); }
      } else if (sel.t === 'sh') {
        const [cx, cy] = center(sel);
        lctx.save();
        lctx.translate(cx, cy);
        lctx.rotate(sel.rot || 0);
        lctx.setLineDash([5, 4]);
        lctx.strokeRect(-sel.w / 2, -sel.h / 2, sel.w, sel.h);
        lctx.setLineDash([]);
        lctx.beginPath();
        lctx.moveTo(0, -sel.h / 2);
        lctx.lineTo(0, -sel.h / 2 - ROT_D);
        lctx.stroke();
        lctx.beginPath();
        lctx.arc(0, -sel.h / 2 - ROT_D, HANDLE / 2 + 1.5, 0, Math.PI * 2);
        lctx.fill();
        lctx.stroke();
        for (const [x, y] of localHandles(sel)) { lctx.beginPath(); lctx.rect(x - HANDLE / 2, y - HANDLE / 2, HANDLE, HANDLE); lctx.fill(); lctx.stroke(); }
        lctx.restore();
      } else {
        const b = bounds(sel, lctx, ids);
        lctx.setLineDash([5, 4]);
        lctx.strokeRect(b.x, b.y, b.w, b.h);
        lctx.setLineDash([]);
        for (const [x, y] of boxHandles(b)) { lctx.beginPath(); lctx.rect(x - HANDLE / 2, y - HANDLE / 2, HANDLE, HANDLE); lctx.fill(); lctx.stroke(); }
      }
    }
    // points de liaison de la forme survolée ou sélectionnée, et de la forme visée par une flèche
    const showPorts = ['select', 'shape', 'conn'].includes(tool()) && !drag && !ctrlHeld;
    const portShapes = new Set();
    if (showPorts && hover) portShapes.add(hover);
    if (showPorts && sel && sel.t === 'sh') portShapes.add(sel);
    if (target) portShapes.add(target.shape);
    for (const s of portShapes) {
      if (target && target.shape === s) {
        lctx.save();
        lctx.strokeStyle = '#4682b6';
        lctx.lineWidth = 2;
        const [cx, cy] = center(s);
        lctx.translate(cx, cy);
        lctx.rotate(s.rot || 0);
        lctx.strokeRect(-s.w / 2 - 4, -s.h / 2 - 4, s.w + 8, s.h + 8);
        lctx.restore();
      }
      for (const side of SIDES) {
        const p = port(s, side);
        const on = target && target.shape === s && target.side === side;
        lctx.beginPath();
        lctx.arc(p.x, p.y, on ? PORT_R + 2 : PORT_R, 0, Math.PI * 2);
        lctx.fillStyle = on ? '#4682b6' : '#fff';
        lctx.fill();
        lctx.strokeStyle = '#4682b6';
        lctx.stroke();
      }
    }
    drawGuides(lctx);
    lctx.restore();
  }
  const ROT_D = 26;
  const localHandles = (o) => { const w = o.w / 2; const h = o.h / 2; return [[-w, -h], [0, -h], [w, -h], [w, 0], [w, h], [0, h], [-w, h], [-w, 0]]; };
  const HNAMES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const boxHandles = (b) => [[b.x, b.y], [b.x + b.w / 2, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h / 2], [b.x + b.w, b.y + b.h], [b.x + b.w / 2, b.y + b.h], [b.x, b.y + b.h], [b.x, b.y + b.h / 2]];
  function connEnds(o, ids) {
    const a = o.from && ids.get(o.from.id) ? port(ids.get(o.from.id), o.from.side) : { x: o.x1, y: o.y1 };
    const b = o.to && ids.get(o.to.id) ? port(ids.get(o.to.id), o.to.side) : { x: o.x2, y: o.y2 };
    return [[a.x, a.y], [b.x, b.y]];
  }

  /* --- Historique --- */
  const snapshot = () => JSON.stringify(st.objs);
  function commit(before) {
    if (before === snapshot()) { renderBase(); renderLive(); updateUi(); return; }
    st.undo.push(before);
    if (st.undo.length > 200) st.undo.shift();
    st.redo = [];
    renderBase();
    renderLive();
    updateUi();
  }
  function undo() {
    if (!st.undo.length) return;
    st.redo.push(snapshot());
    st.objs = JSON.parse(st.undo.pop());
    st.sel = -1;
    renderBase(); renderLive(); updateUi();
  }
  function redo() {
    if (!st.redo.length) return;
    st.undo.push(snapshot());
    st.objs = JSON.parse(st.redo.pop());
    st.sel = -1;
    renderBase(); renderLive(); updateUi();
  }

  /* --- Barre d'outils --- */
  function setTool(tool) {
    commitText();
    st.tool = tool;
    if (tool !== 'select') st.sel = -1;
    page.dataset.tool = tool;
    remember();
    renderLive();
    updateUi();
  }
  const HINTS = {
    select: 'Glissez pour déplacer, poignées pour redimensionner ou pivoter. Double clic : texte. Clic droit : légende',
    pen: 'Dessinez librement. Ctrl maintenu : déplacer un élément',
    eraser: 'Touchez un élément pour l’effacer',
    shape: 'Glissez pour tracer la forme, ou touchez pour la poser. Ctrl maintenu : déplacer',
    conn: 'Glissez d’un point à l’autre, ou d’un point de liaison d’une forme. Ctrl maintenu : déplacer',
    text: 'Touchez la page pour écrire. Ctrl maintenu : déplacer',
  };
  function updateUi() {
    page.querySelectorAll('.dw-btn[data-id]').forEach((b) => {
      const id = b.dataset.id;
      b.classList.toggle('on', id === st.tool || (id === 'fill' && st.fill) || (id === 'grid' && st.grid));
    });
    $('[data-id="pen"]').innerHTML = ICONS[st.pen];
    $('[data-id="shape"]').innerHTML = ICONS[st.shape];
    $('[data-id="conn"]').innerHTML = ICONS[st.route === 'ortho' && st.conn === 'arrow' ? 'ortho' : st.conn];
    $('.dw-color span').style.background = st.color;
    const prev = $('.dw-stroke-prev');
    prev.style.height = `${Math.max(1, Math.min(14, st.w))}px`;
    prev.style.background = st.color;
    prev.style.opacity = st.a;
    $('[data-id="undo"]').disabled = !st.undo.length;
    $('[data-id="redo"]').disabled = !st.redo.length;
    $('[data-id="delete"]').disabled = st.sel < 0;
    $('[data-id="clear"]').disabled = !st.objs.length;
    $('.dw-hint').textContent = t(HINTS[st.tool] || '');
  }
  /** Les réglages s'appliquent aussi à l'élément sélectionné */
  function applyToSelection(patch) {
    if (st.sel < 0) return;
    const before = snapshot();
    const o = st.objs[st.sel];
    if ('w' in patch) { if (o.t === 's') o.w = patch.w; else if (o.t !== 'tx') o.lw = lineW(); }
    if ('a' in patch) o.a = patch.a;
    if ('color' in patch) o.color = patch.color;
    if ('fill' in patch && o.t === 'sh') o.fill = patch.fill;
    if ('size' in patch) { if (o.t === 'tx') o.size = patch.size; if (o.t === 'sh') o.fs = labelSize(); }
    if ('conn' in patch && o.t === 'c') o.kind = patch.conn;
    if ('route' in patch && o.t === 'c') o.route = patch.route;
    commit(before);
  }

  let pop = null;
  const closePop = () => { if (pop) { pop.remove(); pop = null; } };
  function openPop(kind, anchorEl, at) {
    if (pop && pop.dataset.kind === kind && !at) { closePop(); return; }
    closePop();
    pop = document.createElement('div');
    pop.className = 'dw-pop';
    pop.dataset.kind = kind;
    const list = (items, cur) => items.map(([id, label]) => `<button class="dw-opt${id === cur ? ' on' : ''}" data-v="${id}">${ICONS[id]}<span>${esc(t(label))}</span></button>`).join('');
    const grid = (kinds) => `<div class="dw-grid">${kinds.map((id) => `<button class="dw-opt icon${id === st.shape ? ' on' : ''}" data-v="${id}" title="${esc(t(shapeLabel(id)))}">${ICONS[id]}</button>`).join('')}</div>`;
    if (kind === 'pen') pop.innerHTML = list(PENS, st.pen);
    if (kind === 'shape') pop.innerHTML = `<div class="dw-sub">${t('Blocs')}</div>${grid(BASIC)}<div class="dw-sub">${t('Informatique')}</div>${grid(IT)}`;
    if (kind === 'conn') {
      pop.innerHTML = `${list(CONNS, st.conn)}<div class="dw-sep"></div>
        <button class="dw-opt${st.route === 'ortho' ? ' on' : ''}" data-route="ortho">${ICONS.ortho}<span>${esc(t('Angles droits'))}</span></button>
        <button class="dw-opt${st.route === 'straight' ? ' on' : ''}" data-route="straight">${ICONS.straight}<span>${esc(t('Ligne droite'))}</span></button>`;
    }
    if (kind === 'color') {
      pop.innerHTML = `<div class="dw-swatches">${COLORS.map((c) => `<button class="dw-sw${c === st.color ? ' on' : ''}" data-v="${c}" style="background:${c}"></button>`).join('')}</div>
        <label class="dw-custom">${t('Autre couleur')} <input type="color" value="${st.color}"></label>`;
      pop.querySelector('input').oninput = (e) => { st.color = e.target.value; remember(); applyToSelection({ color: st.color }); updateUi(); };
    }
    if (kind === 'stroke') {
      pop.innerHTML = `
        <label class="dw-range"><span>${t('Épaisseur')}</span><input type="range" min="1" max="40" step="1" value="${st.w}" data-k="w"><b>${st.w}</b></label>
        <label class="dw-range"><span>${t('Intensité')}</span><input type="range" min="10" max="100" step="5" value="${Math.round(st.a * 100)}" data-k="a"><b>${Math.round(st.a * 100)} %</b></label>
        <div class="dw-sizes"><span>${t('Taille du texte')}</span>${TEXT_SIZES.map((s) => `<button class="dw-size${s === st.size ? ' on' : ''}" data-size="${s}">${s}</button>`).join('')}</div>`;
      pop.querySelectorAll('input[type=range]').forEach((r) => {
        r.oninput = () => {
          const v = Number(r.value);
          if (r.dataset.k === 'w') { st.w = v; r.nextElementSibling.textContent = v; } else { st.a = v / 100; r.nextElementSibling.textContent = `${v} %`; }
          updateUi();
        };
        r.onchange = () => { remember(); applyToSelection(r.dataset.k === 'w' ? { w: st.w } : { a: st.a }); };
      });
      pop.querySelectorAll('[data-size]').forEach((b) => {
        b.onclick = () => {
          st.size = Number(b.dataset.size);
          pop.querySelectorAll('[data-size]').forEach((x) => x.classList.toggle('on', x === b));
          remember();
          applyToSelection({ size: st.size });
        };
      });
    }
    if (kind === 'menu') pop.innerHTML = at.items.map((it) => (it === '-' ? '<div class="dw-sep"></div>' : `<button class="dw-opt" data-act="${it.id}"><span>${esc(t(it.label))}</span></button>`)).join('');
    pop.addEventListener('click', (e) => {
      const r = e.target.closest('[data-route]');
      if (r) { st.route = r.dataset.route; remember(); applyToSelection({ route: st.route }); if (st.sel < 0) setTool('conn'); updateUi(); closePop(); return; }
      const act = e.target.closest('[data-act]');
      if (act) { const it = at.items.find((x) => x.id === act.dataset.act); closePop(); it.run(); return; }
      const b = e.target.closest('[data-v]');
      if (!b) return;
      const v = b.dataset.v;
      if (kind === 'color') { st.color = v; applyToSelection({ color: v }); } else if (kind === 'conn' && st.sel >= 0 && st.objs[st.sel].t === 'c') { st.conn = v; applyToSelection({ conn: v }); } else { st[kind] = v; setTool(kind); }
      remember();
      updateUi();
      closePop();
    });
    page.appendChild(pop);
    const pr = page.getBoundingClientRect();
    if (at && at.x != null) {
      pop.style.left = `${Math.max(8, Math.min(pr.width - pop.offsetWidth - 8, at.x - pr.left))}px`;
      pop.style.top = `${Math.max(8, Math.min(pr.height - pop.offsetHeight - 8, at.y - pr.top))}px`;
    } else {
      const r = anchorEl.getBoundingClientRect();
      pop.style.left = `${Math.max(8, Math.min(pr.width - pop.offsetWidth - 8, r.left - pr.left))}px`;
      pop.style.top = `${r.bottom - pr.top + 6}px`;
    }
  }
  $('.dw-bar').addEventListener('click', (e) => {
    const more = e.target.closest('[data-more]');
    if (more) { openPop(more.dataset.more, more.closest('.dw-drop') || more); return; }
    const b = e.target.closest('.dw-btn');
    if (!b || b.disabled) return;
    const id = b.dataset.id;
    if (['select', 'pen', 'eraser', 'shape', 'conn', 'text'].includes(id)) {
      // second appui sur un outil à variantes : ouvre la liste
      if (id === st.tool && ['pen', 'shape', 'conn'].includes(id)) { openPop(id, b.closest('.dw-drop')); return; }
      setTool(id);
      closePop();
      return;
    }
    closePop();
    if (id === 'fill') { st.fill = !st.fill; remember(); applyToSelection({ fill: st.fill }); updateUi(); }
    if (id === 'grid') { st.grid = !st.grid; remember(); renderBase(); updateUi(); }
    if (id === 'fullscreen' && fullscreen) fullscreen();
    if (id === 'undo') undo();
    if (id === 'redo') redo();
    if (id === 'delete') deleteSel();
    if (id === 'clear' && st.objs.length) { const before = snapshot(); st.objs = []; st.sel = -1; commit(before); }
  });
  page.addEventListener('pointerdown', (e) => { if (pop && !e.target.closest('.dw-pop') && !e.target.closest('[data-more]') && !e.target.closest('.dw-drop')) closePop(); }, true);

  /* --- Suppression, duplication --- */
  /** Une forme supprimée : les flèches qui y étaient reliées restent, à leur dernière place */
  function detachFrom(shape) {
    const ids = mapById(st.objs);
    for (const c of st.objs) {
      if (c.t !== 'c') continue;
      if (c.from && c.from.id === shape.id) { const p = port(shape, c.from.side); c.x1 = p.x; c.y1 = p.y; c.from = null; }
      if (c.to && c.to.id === shape.id) { const p = port(shape, c.to.side); c.x2 = p.x; c.y2 = p.y; c.to = null; }
    }
    return ids;
  }
  function removeAt(i) {
    const o = st.objs[i];
    if (o.t === 'sh') detachFrom(o);
    st.objs.splice(i, 1);
  }
  function deleteSel() {
    if (st.sel < 0) return;
    const before = snapshot();
    removeAt(st.sel);
    st.sel = -1;
    hover = null;
    commit(before);
  }
  function duplicateSel() {
    if (st.sel < 0) return;
    const before = snapshot();
    const o = JSON.parse(JSON.stringify(st.objs[st.sel]));
    o.id = uid();
    if (o.t === 'sh' || o.t === 'tx') { o.x += GRID; o.y += GRID; } else if (o.t === 's') o.pts = o.pts.map(([x, y, p]) => [x + GRID, y + GRID, p]);
    else if (o.t === 'c') { const [a, b] = connEnds(o, mapById(st.objs)); Object.assign(o, { from: null, to: null, x1: a[0] + GRID, y1: a[1] + GRID, x2: b[0] + GRID, y2: b[1] + GRID }); }
    st.objs.push(o);
    st.sel = st.objs.length - 1;
    commit(before);
  }

  /* --- Texte : zones libres, texte d'une forme, légende --- */
  // Le texte s'écrit dans un bloc modifiable ; la barre de mise en forme (comme dans la note) agit sur la sélection.
  const richOf = (o, field) => (field === 'label' ? linesOf(o.lrich, o.label) : field === 'text' ? linesOf(o.rich, o.text) : plainRich(o.caption));
  function openEditor(o, field, firstChar) {
    const lines = richOf(o, field);
    ed.className = `dw-text no-i18n ${field}`;
    ed.innerHTML = toHtml(lines);
    ed.hidden = false;
    ed.dataset.placeholder = t(field === 'label' ? 'Texte de la forme' : field === 'caption' ? 'Légende' : 'Texte');
    fitText();
    renderBase();
    renderLive();
    setTimeout(() => {
      ed.focus();
      const len = richText(lines).length;
      setOffsets(ed, len, len);
      if (firstChar) document.execCommand('insertText', false, firstChar);
      showFmt();
    }, 0);
  }
  function startText(x, y, index = -1) {
    commitText();
    const before = snapshot();
    let o;
    if (index >= 0) o = st.objs[index];
    else { o = { t: 'tx', id: uid(), x, y, text: '', size: st.size, color: st.color, a: st.a }; st.objs.push(o); index = st.objs.length - 1; }
    editing = { index, field: 'text', before };
    st.sel = -1;
    openEditor(o, 'text');
  }
  /** Texte dans une forme (field 'label') ou légende dessous (field 'caption') */
  function editShapeText(index, field, firstChar = '') {
    commitText();
    const before = snapshot();
    editing = { index, field, before };
    openEditor(st.objs[index], field, firstChar);
  }
  /** Place le bloc d'édition sur l'élément, à sa taille et dans sa police */
  function fitText() {
    if (!editing) return;
    const o = st.objs[editing.index];
    if (!o) return;
    const f = editing.field;
    if (f === 'text') {
      Object.assign(ed.style, { left: `${o.x - 3}px`, top: `${o.y - 2}px`, width: 'auto', minWidth: '120px', fontSize: `${o.size}px`, color: o.color, opacity: o.a ?? 1, textAlign: o.align || 'left', lineHeight: '1.3' });
      return;
    }
    const b = aabb(o);
    const [cx, cy] = center(o);
    const fs = f === 'label' ? o.fs || 14 : 12;
    // même largeur que le texte tracé dans la forme (les lignes se coupent au même endroit)
    const inner = f === 'label' ? (labelBox(o) ? Math.max(20, labelBox(o) - 10) : Math.max(60, o.w * 1.8)) : Math.max(80, b.w * 1.4);
    const w = inner + 6;
    Object.assign(ed.style, { left: `${cx - w / 2}px`, width: `${w}px`, minWidth: '0', boxSizing: 'border-box', fontSize: `${fs}px`, color: f === 'label' ? o.tcolor || TEXT_INK : '#6e7781', opacity: 1, textAlign: f === 'label' ? o.align || 'center' : 'center', lineHeight: '1.3' });
    ed.style.top = f === 'label' ? `${cy - ed.offsetHeight / 2}px` : `${b.y + b.h + 4}px`;
  }
  ed.addEventListener('input', () => { fitText(); placeFmt(); });
  ed.addEventListener('paste', (e) => {
    // collage : texte simple (il prend la mise en forme du curseur)
    e.preventDefault();
    document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
  });
  ed.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const k = e.key.toLowerCase();
    if (e.key === 'Escape') { e.preventDefault(); commitText(); return; }
    if (e.key === 'Enter' && !e.shiftKey && editing && editing.field !== 'text') { e.preventDefault(); commitText(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && FMT_KEYS[k] && editing && editing.field !== 'caption') { e.preventDefault(); formatSel(FMT_KEYS[k]); }
  });
  ed.addEventListener('blur', () => setTimeout(() => { if (!fmt.contains(document.activeElement) && !fmtPop) commitText(); }, 0));
  document.addEventListener('selectionchange', () => { if (editing) syncFmt(); });
  function commitText() {
    if (!editing) return;
    const { index, field, before } = editing;
    editing = null;
    hideFmt();
    const o = st.objs[index];
    let lines = fromDom(ed);
    // pas d'espaces ni de lignes vides en fin de texte
    while (lines.length > 1 && !richText([lines[lines.length - 1]]).trim()) lines.pop();
    const text = richText(lines).replace(/\s+$/, '');
    ed.hidden = true;
    ed.innerHTML = '';
    if (!o) return;
    const rich = hasStyle(lines) ? lines : null;
    if (field === 'text') {
      if (!text) { st.objs.splice(index, 1); commit(before); return; }
      o.text = text;
      if (rich) o.rich = rich; else delete o.rich;
    } else if (field === 'label') {
      o.label = text;
      if (rich && text) o.lrich = rich; else delete o.lrich;
    } else o.caption = text;
    if (field !== 'text') st.sel = index;
    commit(before);
  }

  /* --- Barre de mise en forme du texte --- */
  const FMT = [
    ['b', '<b>G</b>', 'Gras (Ctrl+B)'], ['i', '<i>I</i>', 'Italique (Ctrl+I)'], ['u', '<u>S</u>', 'Souligné (Ctrl+U)'],
    ['s', '<s>B</s>', 'Barré'], ['code', '<code>&lt;/&gt;</code>', 'Code'], ['hl', ICONS.hl, 'Surligner'],
    ['color', '<span class="dw-fmt-a">A</span>', 'Couleur du texte'], ['relief', '<span class="dw-fmt-relief">A</span>', 'Relief'],
    ['flou', '<span class="dw-fmt-flou">A</span>', 'Flou'], ['-'],
    ['al-left', ICONS.alLeft, 'Aligner à gauche'], ['al-center', ICONS.alCenter, 'Centrer'], ['al-right', ICONS.alRight, 'Aligner à droite'], ['-'],
    ['clear', ICONS.clearFmt, 'Effacer la mise en forme'],
  ];
  const FMT_KEYS = { b: 'b', i: 'i', u: 'u' };
  const HL = ['#FFE58A', '#B7F0B1', '#B9DDFF', '#FFC4E1', '#FFD3A8', '#DCC9FF'];
  const TXT_COLORS = ['#3d434b', '#8a9099', '#d1242f', '#e8590c', '#b08800', '#1f883d', '#0969da', '#8250df', '#bf3989'];
  const fmt = document.createElement('div');
  fmt.className = 'dw-fmt';
  fmt.hidden = true;
  fmt.innerHTML = FMT.map(([id, icon, label]) => (id === '-' ? '<span class="dw-fmt-sep"></span>' : `<button data-f="${id}" title="${esc(t(label))}" tabindex="-1">${icon}</button>`)).join('');
  stage.appendChild(fmt);
  let fmtPop = null;
  fmt.addEventListener('mousedown', (e) => e.preventDefault()); // le texte garde sa sélection
  fmt.addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    const f = b.dataset.f;
    if (f === 'hl' || f === 'color') { openSwatches(f, b); return; }
    if (f.startsWith('al-')) { setAlign(f.slice(3)); return; }
    if (f === 'clear') { restyle((lines, a, z) => clearStyles(lines, a, z)); return; }
    formatSel(f);
  });
  function openSwatches(kind, anchorBtn) {
    closeSwatches();
    fmtPop = document.createElement('div');
    fmtPop.className = 'dw-fmt-pop';
    const list = kind === 'hl' ? HL : TXT_COLORS;
    fmtPop.innerHTML = list.map((c) => `<button data-c="${c}" style="--c:${c}" tabindex="-1"></button>`).join('') + `<button data-c="" class="none" title="${esc(t('Aucune'))}" tabindex="-1">✕</button>`;
    fmtPop.addEventListener('mousedown', (e) => e.preventDefault());
    fmtPop.addEventListener('click', (e) => {
      const c = e.target.closest('[data-c]');
      if (!c) return;
      formatSel(kind, c.dataset.c || null);
      closeSwatches();
    });
    stage.appendChild(fmtPop);
    fmtPop.style.left = `${anchorBtn.offsetLeft + fmt.offsetLeft}px`;
    fmtPop.style.top = `${fmt.offsetTop + fmt.offsetHeight + 4}px`;
  }
  function closeSwatches() { if (fmtPop) { fmtPop.remove(); fmtPop = null; } }
  /** Applique une transformation aux lignes en cours d'édition, en gardant la sélection */
  function restyle(fn) {
    const lines = fromDom(ed);
    const off = getOffsets(ed) || [0, 0];
    const out = fn(lines, off[0], off[1]);
    ed.innerHTML = toHtml(out);
    ed.focus();
    setOffsets(ed, off[0], off[1]);
    fitText();
    syncFmt();
  }
  function formatSel(key, value) {
    if (editing) {
      restyle((lines, a, z) => {
        if (a === z) {
          // curseur dans un mot : le mot entier
          const txt = richText(lines);
          let i = a;
          let j = a;
          while (i > 0 && /[\p{L}\p{N}_'’-]/u.test(txt[i - 1])) i--;
          while (j < txt.length && /[\p{L}\p{N}_'’-]/u.test(txt[j])) j++;
          if (i === j) return lines;
          [a, z] = [i, j];
        }
        return applyStyle(lines, a, z, key, value);
      });
      return;
    }
    // élément sélectionné sans édition : tout son texte
    const o = st.objs[st.sel];
    if (!o || (o.t !== 'tx' && !(o.t === 'sh' && o.label))) return;
    const before = snapshot();
    const field = o.t === 'tx' ? 'text' : 'label';
    const lines = applyStyle(richOf(o, field), 0, 0, key, value);
    if (field === 'text') o.rich = lines; else o.lrich = lines;
    commit(before);
  }
  function setAlign(al) {
    const o = editing ? st.objs[editing.index] : st.objs[st.sel];
    if (!o) return;
    if (editing) { o.align = al; fitText(); syncFmt(); renderBase(); return; }
    const before = snapshot();
    o.align = al;
    commit(before);
  }
  function syncFmt() {
    if (fmt.hidden) return;
    const off = getOffsets(ed);
    const s = styleAt(fromDom(ed), ...(off || [0, 0]));
    const o = editing && st.objs[editing.index];
    const al = (o && o.align) || (editing && editing.field === 'label' ? 'center' : 'left');
    fmt.querySelectorAll('[data-f]').forEach((b) => {
      const f = b.dataset.f;
      b.classList.toggle('on', f.startsWith('al-') ? f === `al-${al}` : !!s[f] && f !== 'clear');
    });
    const hl = fmt.querySelector('[data-f="hl"]');
    hl.style.setProperty('--c', s.hl || '#FFE58A');
    fmt.querySelector('.dw-fmt-a').style.borderColor = s.color || 'transparent';
  }
  function placeFmt() {
    if (fmt.hidden) return;
    const er = ed.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    let top = er.top - sr.top - fmt.offsetHeight - 8;
    if (top < 4) top = er.bottom - sr.top + 8;
    fmt.style.top = `${top}px`;
    fmt.style.left = `${Math.max(4, Math.min(sr.width - fmt.offsetWidth - 4, er.left - sr.left))}px`;
  }
  function showFmt() {
    if (!editing || editing.field === 'caption') return; // la légende reste simple
    fmt.hidden = false;
    placeFmt();
    syncFmt();
  }
  function hideFmt() { fmt.hidden = true; closeSwatches(); }

  /* --- Menu du clic droit (ou appui long) --- */
  function contextMenu(i, x, y) {
    const o = st.objs[i];
    st.sel = i;
    renderLive();
    updateUi();
    const items = [];
    if (o.t === 'sh') {
      items.push({ id: 'label', label: 'Modifier le texte', run: () => editShapeText(i, 'label') });
      items.push({ id: 'caption', label: o.caption ? 'Modifier la légende' : 'Ajouter une légende', run: () => editShapeText(i, 'caption') });
      if (o.caption) items.push({ id: 'nocap', label: 'Retirer la légende', run: () => { const b = snapshot(); o.caption = ''; commit(b); } });
      items.push('-');
      items.push({ id: 'rot90', label: 'Pivoter de 90°', run: () => { const b = snapshot(); o.rot = ((o.rot || 0) + Math.PI / 2) % (Math.PI * 2); commit(b); } });
      if (o.rot) items.push({ id: 'rot0', label: 'Remettre droit', run: () => { const b = snapshot(); o.rot = 0; commit(b); } });
    }
    if (o.t === 'c') {
      items.push({ id: 'route', label: o.route === 'ortho' ? 'Ligne droite' : 'Angles droits', run: () => { const b = snapshot(); o.route = o.route === 'ortho' ? 'straight' : 'ortho'; commit(b); } });
      items.push({ id: 'flip', label: 'Inverser le sens', run: () => { const b = snapshot(); [o.from, o.to] = [o.to, o.from]; [o.x1, o.y1, o.x2, o.y2] = [o.x2, o.y2, o.x1, o.y1]; commit(b); } });
    }
    if (items.length) items.push('-');
    items.push({ id: 'front', label: 'Mettre au premier plan', run: () => { const b = snapshot(); st.objs.push(...st.objs.splice(i, 1)); st.sel = st.objs.length - 1; commit(b); } });
    items.push({ id: 'back', label: 'Mettre à l’arrière-plan', run: () => { const b = snapshot(); st.objs.unshift(...st.objs.splice(i, 1)); st.sel = 0; commit(b); } });
    items.push({ id: 'dup', label: 'Dupliquer', run: duplicateSel });
    items.push({ id: 'del', label: 'Supprimer', run: deleteSel });
    openPop('menu', null, { x, y, items });
  }

  /* --- Recherche d'éléments sous le pointeur --- */
  function topAt(x, y, tol, filter = () => true) {
    const ids = mapById(st.objs);
    for (let k = st.objs.length - 1; k >= 0; k--) { const o = st.objs[k]; if (o.t !== 'c' && filter(o) && hit(o, x, y, lctx, tol, ids)) return k; }
    for (let k = st.objs.length - 1; k >= 0; k--) { const o = st.objs[k]; if (o.t === 'c' && filter(o) && hit(o, x, y, lctx, tol, ids)) return k; }
    return -1;
  }
  function portAt(x, y, tol, shapes) {
    for (const s of shapes) {
      if (!s) continue;
      for (const side of SIDES) { const p = port(s, side); if (Math.hypot(p.x - x, p.y - y) <= PORT_R + tol) return { shape: s, side }; }
    }
    return null;
  }
  /** Forme sous le pointeur pour accrocher une flèche (sauf la forme de départ) */
  function shapeTarget(x, y, except, toward) {
    const i = topAt(x, y, 14, (o) => o.t === 'sh' && o !== except);
    if (i < 0) return null;
    const s = st.objs[i];
    const [lx, ly] = toLocal(s, x, y);
    // lâchée au milieu de la forme : le côté tourné vers l'autre bout de la flèche
    if (toward && Math.abs(lx) < s.w * 0.3 && Math.abs(ly) < s.h * 0.3) {
      const [cx, cy] = center(s);
      return { shape: s, side: nearestSide(s, cx + (toward[0] - cx) * 50, cy + (toward[1] - cy) * 50) };
    }
    return { shape: s, side: nearestSide(s, x, y) };
  }

  /* --- Ctrl maintenu : déplacement temporaire (relâché, on retrouve l'outil choisi) --- */
  let ctrlHeld = false;
  const tool = () => (ctrlHeld ? 'select' : st.tool);
  const setCtrl = (on) => {
    if (ctrlHeld === on) return;
    ctrlHeld = on;
    page.dataset.tool = tool();
    page.classList.toggle('ctrl-move', on);
    if (on) hover = null;
    renderLive();
  };
  const ctrlKey = (e) => { if (e.key === 'Control' || e.key === 'Meta') setCtrl(e.type === 'keydown' && !editing); };
  window.addEventListener('keydown', ctrlKey, true);
  window.addEventListener('keyup', ctrlKey, true);
  window.addEventListener('blur', () => setCtrl(false));

  /* --- Repères d'alignement : centre et quarts de la feuille, centres et bords des autres formes --- */
  let guides = [];
  const boxOfShape = (o) => aabb(o);
  /** Décalage qui aligne la boîte sur un repère proche (Alt : sans repère), et les repères à montrer */
  function alignTo(b, skip, off) {
    guides = [];
    if (off) return {};
    const T = 7;
    const xs = [[b.x + b.w / 2, 'c'], [b.x, 'l'], [b.x + b.w, 'r']];
    const ys = [[b.y + b.h / 2, 'c'], [b.y, 't'], [b.y + b.h, 'b']];
    const candX = [[W / 2, 'page', 'c'], [W / 4, 'quarter', 'c'], [(3 * W) / 4, 'quarter', 'c']];
    const candY = [[H / 2, 'page', 'c'], [H / 4, 'quarter', 'c'], [(3 * H) / 4, 'quarter', 'c']];
    st.objs.forEach((o, i) => {
      if (i === skip || o.t !== 'sh') return;
      const a = aabb(o);
      candX.push([a.x + a.w / 2, 'shape', 'c', a], [a.x, 'shape', 'e', a], [a.x + a.w, 'shape', 'e', a]);
      candY.push([a.y + a.h / 2, 'shape', 'c', a], [a.y, 'shape', 'e', a], [a.y + a.h, 'shape', 'e', a]);
    });
    const best = (mine, cands) => {
      let r = null;
      for (const [v, which] of mine) {
        for (const [cv, kind, ck, box] of cands) {
          if (kind !== 'shape' && which !== 'c') continue; // la feuille : on aligne le centre
          if (kind === 'shape' && (ck === 'c') !== (which === 'c')) continue; // centre avec centre, bord avec bord
          const d = cv - v;
          if (Math.abs(d) <= T && (!r || Math.abs(d) < Math.abs(r.d) - 0.01)) r = { d, at: cv, kind, box };
        }
      }
      return r;
    };
    const gx = best(xs, candX);
    const gy = best(ys, candY);
    const nb = { x: b.x + (gx ? gx.d : 0), y: b.y + (gy ? gy.d : 0), w: b.w, h: b.h };
    if (gx) guides.push(gx.kind === 'shape' ? { v: true, at: gx.at, from: Math.min(nb.y, gx.box.y) - 10, to: Math.max(nb.y + nb.h, gx.box.y + gx.box.h) + 10, kind: 'shape' } : { v: true, at: gx.at, from: 0, to: H, kind: gx.kind });
    if (gy) guides.push(gy.kind === 'shape' ? { v: false, at: gy.at, from: Math.min(nb.x, gy.box.x) - 10, to: Math.max(nb.x + nb.w, gy.box.x + gy.box.w) + 10, kind: 'shape' } : { v: false, at: gy.at, from: 0, to: W, kind: gy.kind });
    return { dx: gx ? gx.d : null, dy: gy ? gy.d : null };
  }
  function drawGuides(g) {
    for (const l of guides) {
      g.save();
      g.strokeStyle = l.kind === 'shape' ? '#e5487a' : '#d63384';
      g.globalAlpha = l.kind === 'quarter' ? 0.55 : 0.85;
      g.lineWidth = 1;
      g.setLineDash(l.kind === 'shape' ? [3, 3] : [7, 5]);
      g.beginPath();
      const at = Math.round(l.at) + 0.5;
      if (l.v) { g.moveTo(at, l.from); g.lineTo(at, l.to); } else { g.moveTo(l.from, at); g.lineTo(l.to, at); }
      g.stroke();
      if (l.kind !== 'shape') {
        // petite étiquette : milieu ou quart de la feuille
        g.setLineDash([]);
        g.globalAlpha = 0.9;
        g.font = `600 10px ${FONT}`;
        g.fillStyle = '#d63384';
        g.textBaseline = 'top';
        g.fillText(l.kind === 'page' ? '½' : '¼', l.v ? at + 4 : 6, l.v ? 6 : at + 3);
      }
      g.restore();
    }
  }

  /* --- Souris, doigt ou stylet --- */
  const pos = (e) => { const r = live.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pressureOf = (e) => (e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5);
  const sn = (v) => snap(v, st.grid);
  let drag = null;
  let longPress = null;
  let lastTap = null;
  live.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const [x, y] = pos(e);
    const i = topAt(x, y, 8);
    if (i >= 0) { drag = null; contextMenu(i, e.clientX, e.clientY); }
  });
  live.addEventListener('pointerdown', (e) => {
    if (document.activeElement !== page && !editing) page.focus({ preventScroll: true });
    if (e.button > 0) return;
    if (editing) { commitText(); return; }
    e.preventDefault();
    live.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    const tol = e.pointerType === 'touch' ? 12 : 6;
    // Ctrl maintenu : on déplace les éléments, quel que soit l'outil choisi
    const tl = e.ctrlKey || e.metaKey || ctrlHeld ? 'select' : st.tool;
    clearTimeout(longPress);
    // point de liaison d'une forme : nouvelle flèche (ou bloc suivant d'un simple appui)
    if (['select', 'shape', 'conn'].includes(tl) && !(e.ctrlKey || ctrlHeld)) {
      const p = portAt(x, y, tol, [hover, st.objs[st.sel]].filter((o) => o && o.t === 'sh'));
      if (p) {
        drag = { kind: 'port', src: p.shape, side: p.side, x, y, moved: false };
        current = { t: 'c', id: uid(), kind: st.conn, route: st.route, from: { id: p.shape.id, side: p.side }, to: null, x1: x, y1: y, x2: x, y2: y, color: st.color, lw: lineW(), a: 1 };
        renderLive();
        return;
      }
    }
    if (tl === 'pen') {
      current = { t: 's', id: uid(), pen: st.pen, color: st.color, w: st.w, a: st.a, pts: [[x, y, pressureOf(e)]] };
      drag = { kind: 'draw' };
      renderLive();
    } else if (tl === 'eraser') {
      drag = { kind: 'erase', before: snapshot(), changed: false };
      erase(x, y, tol);
    } else if (tl === 'shape') {
      current = { t: 'sh', id: uid(), kind: st.shape, x: sn(x), y: sn(y), w: 0, h: 0, rot: 0, color: st.color, lw: lineW(), a: st.a, fill: st.fill, fs: labelSize() };
      drag = { kind: 'shape', x: sn(x), y: sn(y) };
    } else if (tl === 'conn') {
      const from = shapeTarget(x, y);
      current = { t: 'c', id: uid(), kind: st.conn, route: st.route, from: from ? { id: from.shape.id, side: from.side } : null, to: null, x1: sn(x), y1: sn(y), x2: sn(x), y2: sn(y), color: st.color, lw: lineW(), a: st.a };
      drag = { kind: 'conn', src: from && from.shape };
    } else if (tl === 'text') {
      const i = topAt(x, y, tol, (o) => o.t === 'tx' || o.t === 'sh');
      if (i >= 0 && st.objs[i].t === 'sh') editShapeText(i, 'label');
      else if (i >= 0) startText(0, 0, i);
      else startText(x, y);
    } else if (tl === 'select') {
      const sel = st.objs[st.sel];
      if (sel && sel.t === 'sh') {
        const [lx, ly] = toLocal(sel, x, y);
        if (Math.hypot(lx, ly + sel.h / 2 + ROT_D) <= HANDLE + tol / 2) { drag = { kind: 'rotate', before: snapshot() }; return; }
        const h = localHandles(sel).findIndex(([hx, hy]) => Math.abs(hx - lx) <= HANDLE / 2 + tol / 2 && Math.abs(hy - ly) <= HANDLE / 2 + tol / 2);
        if (h >= 0) { drag = { kind: 'resize-sh', h: HNAMES[h], orig: { ...sel }, before: snapshot() }; return; }
      } else if (sel && sel.t === 'c') {
        const end = connEnds(sel, mapById(st.objs)).findIndex(([hx, hy]) => Math.hypot(hx - x, hy - y) <= HANDLE + tol / 2);
        if (end >= 0) { drag = { kind: 'end', end, before: snapshot() }; return; }
      } else if (sel) {
        const b = bounds(sel, lctx, mapById(st.objs));
        const h = boxHandles(b).findIndex(([hx, hy]) => Math.abs(hx - x) <= HANDLE / 2 + tol / 2 && Math.abs(hy - y) <= HANDLE / 2 + tol / 2);
        if (h >= 0) { drag = { kind: 'resize', h: HNAMES[h], b, orig: JSON.parse(JSON.stringify(sel)), before: snapshot() }; return; }
      }
      const i = topAt(x, y, tol);
      st.sel = i;
      if (i >= 0) {
        drag = { kind: 'move', x, y, orig: JSON.parse(JSON.stringify(st.objs[i])), b: bounds(st.objs[i], lctx, mapById(st.objs)), before: snapshot() };
        if (e.pointerType === 'touch') {
          // appui long : menu (légende, rotation…)
          longPress = setTimeout(() => { if (drag && drag.kind === 'move' && !drag.moved) { drag = null; contextMenu(i, e.clientX, e.clientY); } }, 550);
        }
      }
      renderLive();
      updateUi();
    }
  });
  live.addEventListener('pointermove', (e) => {
    const [x, y] = pos(e);
    if (!drag) {
      // survol : points de liaison des formes
      if (['select', 'shape', 'conn'].includes(tool()) && e.pointerType !== 'touch') {
        const i = topAt(x, y, 10, (o) => o.t === 'sh');
        const h = i >= 0 ? st.objs[i] : (hover && portAt(x, y, 8, [hover]) ? hover : null);
        if (h !== hover) { hover = h; renderLive(); }
        live.style.cursor = portAt(x, y, 4, [hover, st.objs[st.sel]].filter((o) => o && o.t === 'sh')) ? 'crosshair' : '';
      }
      return;
    }
    if (drag.kind === 'move' && Math.hypot(x - drag.x, y - drag.y) > 6) clearTimeout(longPress);
    if (drag.kind === 'draw') {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of evs.length ? evs : [e]) {
        const [cx, cy] = pos(ev);
        const l = current.pts[current.pts.length - 1];
        if (Math.hypot(cx - l[0], cy - l[1]) >= 1.2) current.pts.push([cx, cy, pressureOf(ev)]);
      }
      renderLive();
    } else if (drag.kind === 'erase') erase(x, y, e.pointerType === 'touch' ? 12 : 6);
    else if (drag.kind === 'shape') {
      let w = sn(x) - drag.x;
      let h = sn(y) - drag.y;
      if (e.shiftKey || current.kind === 'circle') { const s = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * s; h = Math.sign(h || 1) * s; }
      Object.assign(current, { x: Math.min(drag.x, drag.x + w), y: Math.min(drag.y, drag.y + h), w: Math.abs(w), h: Math.abs(h) });
      renderLive();
    } else if (drag.kind === 'conn' || drag.kind === 'port') {
      if (drag.kind === 'port' && Math.hypot(x - drag.x, y - drag.y) > 6) drag.moved = true;
      target = shapeTarget(x, y, drag.src, connEnds(current, byId())[0]);
      if (target) { current.to = { id: target.shape.id, side: target.side }; } else {
        current.to = null;
        current.x2 = sn(x);
        current.y2 = sn(y);
        if (e.shiftKey && current.route !== 'ortho') {
          const a = Math.round(Math.atan2(y - current.y1, x - current.x1) / (Math.PI / 4)) * (Math.PI / 4);
          const l = Math.hypot(x - current.x1, y - current.y1);
          current.x2 = current.x1 + Math.cos(a) * l;
          current.y2 = current.y1 + Math.sin(a) * l;
        }
      }
      renderLive();
    } else if (drag.kind === 'move') {
      const dx = x - drag.x;
      const dy = y - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      const o = drag.orig;
      if (o.t === 'sh') {
        let nx = o.x + dx;
        let ny = o.y + dy;
        const g = alignTo(boxOfShape({ ...o, x: nx, y: ny }), st.sel, e.altKey);
        if (st.grid) {
          if (o.rot) { const cx = sn(nx + o.w / 2); const cy = sn(ny + o.h / 2); nx = cx - o.w / 2; ny = cy - o.h / 2; } else { nx = sn(nx); ny = sn(ny); }
        }
        // les repères (centre, quarts de la feuille, autres formes) passent avant la grille
        if (g.dx != null) nx = o.x + dx + g.dx;
        if (g.dy != null) ny = o.y + dy + g.dy;
        st.objs[st.sel] = { ...o, x: nx, y: ny };
      } else if (o.t === 'c') {
        if (o.from || o.to) return; // une flèche reliée suit ses formes
        st.objs[st.sel] = { ...o, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy };
      } else {
        const box = { ...drag.b, x: drag.b.x + dx, y: drag.b.y + dy };
        const g = alignTo(box, st.sel, e.altKey);
        if (g.dx != null) box.x += g.dx;
        if (g.dy != null) box.y += g.dy;
        st.objs[st.sel] = transform(o, drag.b, box);
      }
      renderBase();
      renderLive();
    } else if (drag.kind === 'rotate') {
      const o = st.objs[st.sel];
      const [cx, cy] = center(o);
      let a = Math.atan2(y - cy, x - cx) + Math.PI / 2;
      const step = e.shiftKey ? Math.PI / 12 : 0;
      if (step) a = Math.round(a / step) * step;
      // aimantation douce sur les angles droits
      const q = Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
      if (Math.abs(a - q) < 0.07) a = q;
      o.rot = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      drag.moved = true;
      renderBase();
      renderLive();
    } else if (drag.kind === 'resize-sh') {
      const o = drag.orig;
      const px = !o.rot ? sn(x) : x;
      const py = !o.rot ? sn(y) : y;
      const [lx, ly] = toLocal(o, px, py);
      const hn = drag.h;
      let x0 = -o.w / 2;
      let x1 = o.w / 2;
      let y0 = -o.h / 2;
      let y1 = o.h / 2;
      if (hn.includes('w')) x0 = Math.min(lx, x1 - 10);
      if (hn.includes('e')) x1 = Math.max(lx, x0 + 10);
      if (hn.includes('n')) y0 = Math.min(ly, y1 - 10);
      if (hn.includes('s')) y1 = Math.max(ly, y0 + 10);
      let w = x1 - x0;
      let h = y1 - y0;
      if ((e.shiftKey || o.kind === 'circle') && hn.length === 2) {
        const k = Math.max(w / o.w, h / o.h);
        w = o.w * k;
        h = o.h * k;
        if (hn.includes('w')) x0 = x1 - w; else x1 = x0 + w;
        if (hn.includes('n')) y0 = y1 - h; else y1 = y0 + h;
      }
      const [wx, wy] = toWorld(o, (x0 + x1) / 2, (y0 + y1) / 2);
      st.objs[st.sel] = { ...o, w, h, x: wx - w / 2, y: wy - h / 2 };
      drag.moved = true;
      renderBase();
      renderLive();
    } else if (drag.kind === 'end') {
      const o = st.objs[st.sel];
      const other = drag.end === 0 ? o.to : o.from;
      const ends = connEnds(o, mapById(st.objs));
      const tg = shapeTarget(x, y, other && mapById(st.objs).get(other.id), ends[drag.end === 0 ? 1 : 0]);
      target = tg;
      if (drag.end === 0) { o.from = tg ? { id: tg.shape.id, side: tg.side } : null; o.x1 = sn(x); o.y1 = sn(y); } else { o.to = tg ? { id: tg.shape.id, side: tg.side } : null; o.x2 = sn(x); o.y2 = sn(y); }
      drag.moved = true;
      renderBase();
      renderLive();
    } else if (drag.kind === 'resize') {
      const b = drag.b;
      let x0 = b.x;
      let y0 = b.y;
      let x1 = b.x + b.w;
      let y1 = b.y + b.h;
      const hn = drag.h;
      if (hn.includes('w')) x0 = Math.min(x, x1 - 8);
      if (hn.includes('e')) x1 = Math.max(x, x0 + 8);
      if (hn.includes('n')) y0 = Math.min(y, y1 - 8);
      if (hn.includes('s')) y1 = Math.max(y, y0 + 8);
      let to = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      if ((e.shiftKey || drag.orig.t === 'tx') && hn.length === 2) {
        const k = Math.max(to.w / b.w, to.h / b.h);
        const w = b.w * k;
        const h = b.h * k;
        to = { x: hn.includes('w') ? x1 - w : x0, y: hn.includes('n') ? y1 - h : y0, w, h };
      }
      st.objs[st.sel] = transform(drag.orig, b, to);
      drag.moved = true;
      renderBase();
      renderLive();
    }
  });
  const end = (e) => {
    clearTimeout(longPress);
    guides = [];
    if (!drag) return;
    const d = drag;
    drag = null;
    target = null;
    if (d.kind === 'draw') {
      const before = snapshot();
      st.objs.push(current);
      current = null;
      commit(before);
    } else if (d.kind === 'erase') {
      if (d.changed) commit(d.before);
    } else if (d.kind === 'shape') {
      const before = snapshot();
      const o = current;
      current = null;
      // simple appui : la forme est posée avec sa taille par défaut
      if (o.w < 8 && o.h < 8) {
        const [w, h] = defaultSize(o.kind);
        Object.assign(o, { w, h, x: sn(o.x - w / 2), y: sn(o.y - h / 2) });
      }
      st.objs.push(o);
      st.sel = st.objs.length - 1;
      st.tool = 'select';
      page.dataset.tool = 'select';
      commit(before);
    } else if (d.kind === 'conn') {
      const before = snapshot();
      const o = current;
      current = null;
      const ends = connEnds(o, mapById(st.objs));
      if (Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]) < 6 && !o.to) { o.x1 -= 60; o.x2 = o.x1 + 120 + 60; o.from = null; }
      st.objs.push(o);
      st.sel = st.objs.length - 1;
      commit(before);
    } else if (d.kind === 'port') {
      const before = snapshot();
      const o = current;
      current = null;
      if (!d.moved) {
        // simple appui sur un point de liaison : bloc suivant, relié par une flèche (comme Lucidchart)
        const src = d.src;
        const p = port(src, d.side);
        const [w, h] = [src.w, src.h];
        const along = d.side === 'e' || d.side === 'w' ? w : h;
        const dist = along / 2 + 80 + along / 2;
        const [cx, cy] = center(src);
        const nx = sn(cx + p.dx * dist - w / 2);
        const ny = sn(cy + p.dy * dist - h / 2);
        const copy = { ...src, id: uid(), x: nx, y: ny, label: '', caption: '', rot: src.rot || 0 };
        st.objs.push(copy);
        o.to = { id: copy.id, side: OPPOSITE[d.side] };
        st.objs.push(o);
        st.sel = st.objs.length - 2;
      } else {
        st.objs.push(o);
        st.sel = st.objs.length - 1;
      }
      st.tool = 'select';
      page.dataset.tool = 'select';
      commit(before);
    } else if (['move', 'resize', 'resize-sh', 'end', 'rotate'].includes(d.kind) && d.moved) commit(d.before);
    else if (d.kind === 'move' && e && e.type === 'pointerup') {
      // double appui : texte de la forme, ou texte libre
      const now = Date.now();
      const o = st.objs[st.sel];
      if (o && lastTap && now - lastTap.t < 350 && lastTap.i === st.sel) {
        if (o.t === 'sh') editShapeText(st.sel, 'label');
        else if (o.t === 'tx') startText(0, 0, st.sel);
      }
      lastTap = { t: now, i: st.sel };
    }
    renderLive();
  };
  live.addEventListener('pointerup', end);
  live.addEventListener('pointercancel', end);
  live.addEventListener('pointerleave', () => { if (!drag && hover) { hover = null; renderLive(); } });
  function erase(x, y, tol) {
    const i = topAt(x, y, tol);
    if (i < 0) return;
    removeAt(i);
    drag.changed = true;
    st.sel = -1;
    hover = null;
    renderBase();
    renderLive();
    updateUi();
  }

  /* --- Clavier --- */
  const key = (e) => {
    if (page.hidden || editing || e.target.closest?.('.dw-pop')) return;
    if (e.target !== document.body && !page.contains(e.target)) return;
    const k = e.key.toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    const sel = st.objs[st.sel];
    if (ctrl && k === 'z' && !e.shiftKey) undo();
    else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) redo();
    else if (ctrl && k === 'd') duplicateSel();
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) deleteSel();
    else if (e.key === 'Escape') { if (pop) closePop(); else if (sel) { st.sel = -1; renderLive(); updateUi(); } else return; }
    else if (e.key === 'Enter' && sel && sel.t === 'sh') editShapeText(st.sel, 'label');
    else if (e.key.startsWith('Arrow') && sel && (sel.t === 'sh' || sel.t === 'tx')) {
      const step = e.shiftKey || !st.grid ? 1 : GRID;
      const before = snapshot();
      if (e.key === 'ArrowLeft') sel.x -= step;
      if (e.key === 'ArrowRight') sel.x += step;
      if (e.key === 'ArrowUp') sel.y -= step;
      if (e.key === 'ArrowDown') sel.y += step;
      commit(before);
    } else if (sel && sel.t === 'sh' && !ctrl && !e.altKey && e.key.length === 1) editShapeText(st.sel, 'label', e.key); // on tape : le texte de la forme
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('keydown', key, true);

  /* --- Insérer, fermer --- */
  async function exportPng() {
    if (!st.objs.length) return null;
    const ids = mapById(st.objs);
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const o of st.objs) { const b = bounds(o, bctx, ids); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    const pad = 16;
    // taille d'affichage identique au dessin sur un écran classique ; deux fois plus de pixels sur un écran haute définition
    const scale = (window.devicePixelRatio || 1) >= 1.5 ? 2 : 1;
    const c = document.createElement('canvas');
    c.width = Math.ceil((x1 - x0 + pad * 2) * scale);
    c.height = Math.ceil((y1 - y0 + pad * 2) * scale);
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.setTransform(scale, 0, 0, scale, (pad - x0) * scale, (pad - y0) * scale);
    drawAll(g, st.objs);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    // les éléments du dessin voyagent dans l'image : on pourra le modifier plus tard
    return embed(blob, { v: 2, objs: st.objs });
  }
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', key, true);
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', ctrlKey, true);
    window.removeEventListener('keyup', ctrlKey, true);
    page.classList.remove('in');
    backdrop?.classList.remove('in');
    setTimeout(() => { page.remove(); backdrop?.remove(); }, 180);
    if (onClose) onClose();
  }
  $('.dw-insert').onclick = async () => {
    commitText();
    const blob = await exportPng();
    if (!blob) { $('.dw-hint').textContent = t('Le dessin est vide.'); return; }
    // la fenêtre à part se ferme une fois le dessin envoyé à la note
    if (mode === 'window') { await onInsert(blob); close(); return; }
    close();
    await onInsert(blob);
  };
  const closeBtn = $('.dw-close');
  closeBtn.onclick = () => {
    commitText();
    // sans modification, ou deuxième appui : on ferme
    if (!st.undo.length || closeBtn.classList.contains('confirm')) { close(); return; }
    closeBtn.classList.add('confirm');
    closeBtn.textContent = t(initial ? 'Fermer sans enregistrer ?' : 'Fermer sans insérer ?');
    setTimeout(() => { closeBtn.classList.remove('confirm'); closeBtn.textContent = t('Fermer'); }, 3000);
  };
  backdrop?.addEventListener('click', () => closeBtn.click());

  // dessin à modifier : placé en haut à gauche de la page, aligné sur la grille
  if (initial && Array.isArray(initial.objs) && initial.objs.length) {
    const objs = JSON.parse(JSON.stringify(initial.objs));
    for (const o of objs) if (!o.id) o.id = uid();
    const ids = mapById(objs);
    let x0 = Infinity; let y0 = Infinity;
    for (const o of objs) { const b = bounds(o, bctx, ids); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); }
    const dx = Math.round((40 - x0) / GRID) * GRID;
    const dy = Math.round((40 - y0) / GRID) * GRID;
    st.objs = objs.map((o) => {
      if (o.t === 's') return { ...o, pts: o.pts.map(([x, y, p]) => [x + dx, y + dy, p]) };
      if (o.t === 'c') return { ...o, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy };
      return { ...o, x: o.x + dx, y: o.y + dy };
    });
  }

  window.addEventListener('resize', resize);
  page.dataset.tool = st.tool;
  document.activeElement?.blur?.();
  requestAnimationFrame(() => { page.classList.add('in'); backdrop?.classList.add('in'); resize(); page.focus({ preventScroll: true }); });
  updateUi();
  const ctl = {
    el: page,
    show() { page.hidden = false; if (backdrop) backdrop.hidden = false; requestAnimationFrame(() => { resize(); page.focus({ preventScroll: true }); }); },
    hide() { commitText(); closePop(); page.hidden = true; if (backdrop) backdrop.hidden = true; },
    close,
    get open() { return !closed; },
    get objs() { return st.objs; },
    /** Fermeture demandée de l'extérieur (croix de la fenêtre) : même confirmation que « Fermer » */
    requestClose() { closeBtn.click(); },
  };
  page._ctl = ctl;
  return ctl;
}

