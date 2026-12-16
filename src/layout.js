// Mise en page par blocs : canevas (2 blocs côte à côte, titre + 2 blocs, 3 colonnes, 4 blocs)
// et tableau Kanban (colonnes de cartes). Enregistrés en HTML simple autour du Markdown :
//   <div class="canevas" data-disposition="2">  <div class="bloc"> … </div>  …  </div>
//   <div class="kanban">  <div class="kanban-colonne"> titre … <div class="carte"> … </div> </div>  </div>
import { $nodeSchema } from '@milkdown/kit/utils';
import { TextSelection } from '@milkdown/kit/prose/state';
import { t } from './i18n.js';

export const LAYOUTS = {
  2: { cells: 2, label: 'Canevas : 2 blocs côte à côte' },
  'titre-2': { cells: 3, label: 'Canevas : un titre et 2 blocs dessous' },
  3: { cells: 3, label: 'Canevas : 3 colonnes' },
  4: { cells: 4, label: 'Canevas : 4 blocs' },
};
const safeLayout = (l) => (LAYOUTS[l] ? String(l) : '2');

/* ---------- Lecture du Markdown ---------- */
const TAGS = [
  [/^<div\s+class="canevas"(?:\s+data-disposition="([\w-]+)")?\s*>$/i, (m) => ({ open: 'scribisCanvas', layout: safeLayout(m[1]) })],
  [/^<div\s+class="bloc"\s*>$/i, () => ({ open: 'scribisCell' })],
  [/^<div\s+class="kanban"\s*>$/i, () => ({ open: 'scribisKanban' })],
  [/^<div\s+class="kanban-colonne"\s*>$/i, () => ({ open: 'scribisColumn' })],
  [/^<div\s+class="carte"\s*>$/i, () => ({ open: 'scribisCard' })],
  [/^<\/div>$/i, () => ({ close: true })],
];
function tagsOf(node) {
  // Milkdown place les blocs HTML dans un paragraphe : on regarde dedans
  if (node.type === 'paragraph' && node.children.length === 1 && node.children[0].type === 'html') node = node.children[0];
  if (node.type !== 'html') return null;
  const lines = node.value.split('\n').map((l) => l.trim()).filter(Boolean);
  const out = [];
  for (const l of lines) {
    const hit = TAGS.find(([re]) => re.test(l));
    if (!hit) return null;
    out.push(hit[1](hit[0].exec(l)));
  }
  return out;
}
const CHILD = { scribisCanvas: 'scribisCell', scribisKanban: 'scribisColumn', scribisColumn: 'scribisCard' };
const emptyPara = () => ({ type: 'paragraph', children: [] });

function normalize(node) {
  if (node.type === 'scribisCanvas') {
    node.children = node.children.filter((c) => c.type === 'scribisCell');
    const want = LAYOUTS[node.layout].cells;
    while (node.children.length < want) node.children.push({ type: 'scribisCell', children: [] });
  }
  if (node.type === 'scribisKanban') {
    node.children = node.children.filter((c) => c.type === 'scribisColumn');
    if (!node.children.length) node.children.push({ type: 'scribisColumn', children: [] });
  }
  if (node.type === 'scribisColumn') {
    // 1er bloc = titre de la colonne ; le reste devient des cartes
    const kids = node.children;
    let title = kids.find((k) => k.type !== 'scribisCard');
    const cards = [];
    for (const k of kids) {
      if (k === title) continue;
      cards.push(k.type === 'scribisCard' ? k : { type: 'scribisCard', children: [k] });
    }
    if (!title) title = emptyPara();
    if (title.type === 'heading') title = { type: 'paragraph', children: title.children };
    if (title.type !== 'paragraph') title = emptyPara();
    node.children = [title, ...cards];
  }
  if ((node.type === 'scribisCell' || node.type === 'scribisCard') && !node.children.length) node.children = [emptyPara()];
  return node;
}

/** Regroupe les balises <div> reconnues en nœuds de mise en page. Renvoie null si la structure est incomplète. */
export function groupLayouts(children) {
  if (!children.some((c) => tagsOf(c))) return null;
  const root = { children: [] };
  const stack = [root];
  for (const c of children) {
    const tags = tagsOf(c);
    if (!tags) { stack[stack.length - 1].children.push(c); continue; }
    for (const tg of tags) {
      const top = stack[stack.length - 1];
      if (tg.close) {
        if (stack.length === 1) return null;
        normalize(stack.pop());
        continue;
      }
      const expected = CHILD[top.type];
      const blockHost = top === root || top.type === 'scribisCell' || top.type === 'scribisCard';
      const fitsTop = (blockHost && ['scribisCanvas', 'scribisKanban'].includes(tg.open)) || expected === tg.open;
      if (!fitsTop) return null;
      const n = { type: tg.open, children: [], ...(tg.layout ? { layout: tg.layout } : {}) };
      top.children.push(n);
      stack.push(n);
    }
  }
  if (stack.length !== 1) return null;
  return root.children;
}

/* ---------- Écriture ---------- */
const block = (open, raw) => { const inner = raw.trim() === '<br />' ? '' : raw; return `${open}\n\n${inner}${inner ? '\n\n' : ''}</div>`; };
export const layoutStringify = {
  scribisCanvas(node, _p, state, info) {
    return block(`<div class="canevas" data-disposition="${safeLayout(node.layout)}">`, node.children.map((c) => block('<div class="bloc">', state.containerFlow(c, info))).join('\n\n'));
  },
  scribisKanban(node, _p, state, info) {
    return block('<div class="kanban">', node.children.map((col) => {
      const [title, ...cards] = col.children;
      const parts = [];
      if (title) parts.push(state.containerFlow({ type: 'root', children: [title] }, info));
      for (const card of cards) parts.push(block('<div class="carte">', state.containerFlow(card, info)));
      return block('<div class="kanban-colonne">', parts.filter(Boolean).join('\n\n'));
    }).join('\n\n'));
  },
};

/* ---------- Schémas ---------- */
const container = (name, mdType, opts) => $nodeSchema(name, () => ({
  defining: true,
  isolating: true,
  ...opts,
  parseMarkdown: {
    match: (n) => n.type === mdType,
    runner: (state, n, type) => {
      state.openNode(type, opts.attrs ? { layout: safeLayout(n.layout) } : undefined);
      state.next(n.children);
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (n) => n.type.name === name,
    runner: (state, n) => {
      state.openNode(mdType, undefined, opts.attrs ? { layout: n.attrs.layout } : undefined);
      state.next(n.content);
      state.closeNode();
    },
  },
}));

export const canvasSchema = container('scribis_canvas', 'scribisCanvas', {
  group: 'block', content: 'scribis_cell+', attrs: { layout: { default: '2' } },
  parseDOM: [{ tag: 'div.canevas', getAttrs: (d) => ({ layout: safeLayout(d.dataset.disposition) }) }],
  toDOM: (n) => ['div', { class: 'canevas', 'data-disposition': n.attrs.layout }, 0],
});
export const cellSchema = container('scribis_cell', 'scribisCell', {
  content: 'block+', parseDOM: [{ tag: 'div.bloc' }], toDOM: () => ['div', { class: 'bloc' }, 0],
});
export const kanbanSchema = container('scribis_kanban', 'scribisKanban', {
  group: 'block', content: 'scribis_column+',
  parseDOM: [{ tag: 'div.kanban' }], toDOM: () => ['div', { class: 'kanban' }, 0],
});
export const columnSchema = container('scribis_column', 'scribisColumn', {
  content: 'paragraph scribis_card*', parseDOM: [{ tag: 'div.kanban-colonne' }], toDOM: () => ['div', { class: 'kanban-colonne' }, 0],
});
export const cardSchema = container('scribis_card', 'scribisCard', {
  content: 'block+', parseDOM: [{ tag: 'div.carte' }], toDOM: () => ['div', { class: 'carte' }, 0],
});

export const layoutPlugins = [canvasSchema, cellSchema, kanbanSchema, columnSchema, cardSchema].flat();

/* ---------- Commandes ---------- */
const para = (schema, text) => schema.nodes.paragraph.create(null, text ? schema.text(text) : null);
function replaceCurrentBlock(view, node, cursorOffset) {
  const { state } = view;
  const { $from } = state.selection;
  let d = $from.depth;
  while (d > 1 && !$from.node(d - 1).type.spec.isolating && $from.node(d - 1).type.name !== 'doc') d--;
  const start = $from.before(d);
  const end = $from.after(d);
  const empty = !$from.node(d).textContent.trim();
  const tr = empty ? state.tr.replaceWith(start, end, node) : state.tr.insert(end, node);
  const at = (empty ? start : end) + cursorOffset;
  view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at))).scrollIntoView());
  view.focus();
}
export function insertCanvas(view, layout) {
  const { schema } = view.state;
  const n = LAYOUTS[layout].cells;
  const cells = [];
  for (let i = 0; i < n; i++) cells.push(schema.nodes.scribis_cell.create(null, para(schema)));
  replaceCurrentBlock(view, schema.nodes.scribis_canvas.create({ layout: String(layout) }, cells), 3);
}
const DEFAULT_COLUMNS = ['À faire', 'En cours', 'Terminé'];
function newColumn(schema, title) {
  return schema.nodes.scribis_column.create(null, [para(schema, title), schema.nodes.scribis_card.create(null, para(schema))]);
}
export function insertKanban(view) {
  const { schema } = view.state;
  const cols = DEFAULT_COLUMNS.map((c) => newColumn(schema, t(c)));
  replaceCurrentBlock(view, schema.nodes.scribis_kanban.create(null, cols), 3);
}

/* ---------- Boutons au survol (canevas et Kanban) ---------- */
const ICON = {
  plus: '<svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  trash: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/></svg>',
  grip: '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor"><circle cx="6" cy="4" r="1.2"/><circle cx="10" cy="4" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="10" cy="12" r="1.2"/></svg>',
  2: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.5" y="3" width="5.5" height="10" rx="1"/><rect x="9" y="3" width="5.5" height="10" rx="1"/></svg>',
  'titre-2': '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.5" y="2" width="13" height="4" rx="1"/><rect x="1.5" y="8" width="5.5" height="6" rx="1"/><rect x="9" y="8" width="5.5" height="6" rx="1"/></svg>',
  3: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1" y="3" width="3.8" height="10" rx="1"/><rect x="6.1" y="3" width="3.8" height="10" rx="1"/><rect x="11.2" y="3" width="3.8" height="10" rx="1"/></svg>',
  4: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1"/><rect x="9" y="1.5" width="5.5" height="5.5" rx="1"/><rect x="1.5" y="9" width="5.5" height="5.5" rx="1"/><rect x="9" y="9" width="5.5" height="5.5" rx="1"/></svg>',
};

function posOf(view, el, name) {
  let found = null;
  view.state.doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (node.type.name === name) {
      if (view.nodeDOM(pos) === el) { found = pos; return false; }
    }
    return node.isBlock && !node.isTextblock;
  });
  return found;
}

/** Change la disposition d'un canevas ; le contenu des blocs en trop rejoint le dernier bloc gardé. */
function setLayout(view, pos, layout) {
  const { state } = view;
  const node = state.doc.nodeAt(pos);
  const want = LAYOUTS[layout].cells;
  const cells = [];
  node.forEach((c) => cells.push(c));
  const { schema } = state;
  let next = cells.slice(0, want);
  if (cells.length > want) {
    const extra = cells.slice(want).flatMap((c) => { const k = []; c.forEach((b) => { if (b.textContent.trim() || b.type.name !== 'paragraph') k.push(b); }); return k; });
    if (extra.length) {
      const last = next[want - 1];
      const kids = [];
      last.forEach((b) => kids.push(b));
      next[want - 1] = last.type.create(last.attrs, [...kids, ...extra]);
    }
  }
  while (next.length < want) next.push(schema.nodes.scribis_cell.create(null, para(schema)));
  next = schema.nodes.scribis_canvas.create({ layout: String(layout) }, next);
  view.dispatch(state.tr.replaceWith(pos, pos + node.nodeSize, next));
}
function removeNode(view, pos) {
  const n = view.state.doc.nodeAt(pos);
  if (!n) return;
  view.dispatch(view.state.tr.delete(pos, pos + n.nodeSize));
}

export function setupLayoutUi({ scroller, getView, touch = false }) {
  const layer = document.createElement('div');
  layer.className = 'lay-layer';
  scroller.appendChild(layer);
  const mk = (cls, html, title) => {
    const b = document.createElement('button');
    b.className = `lay-btn ${cls}`;
    b.innerHTML = html;
    b.title = title;
    b.tabIndex = -1;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    layer.appendChild(b);
    return b;
  };
  // canevas : barre de dispositions + corbeille
  const canvasBar = document.createElement('div');
  canvasBar.className = 'lay-bar';
  layer.appendChild(canvasBar);
  for (const k of Object.keys(LAYOUTS)) {
    const b = document.createElement('button');
    b.className = 'lay-btn';
    b.dataset.layout = k;
    b.innerHTML = ICON[k];
    b.title = t(LAYOUTS[k].label.replace('Canevas : ', ''));
    b.addEventListener('mousedown', (e) => e.preventDefault());
    canvasBar.appendChild(b);
  }
  const canvasDel = document.createElement('button');
  canvasDel.className = 'lay-btn lay-del';
  canvasDel.innerHTML = ICON.trash;
  canvasDel.title = t('Supprimer le canevas');
  canvasDel.addEventListener('mousedown', (e) => e.preventDefault());
  canvasBar.appendChild(canvasDel);
  // kanban
  const addCol = mk('lay-add', ICON.plus, t('Ajouter une colonne'));
  const delCol = mk('lay-del', ICON.trash, t('Supprimer la colonne'));
  const addCard = mk('lay-card-add', `${ICON.plus}<span>${t('Ajouter une carte')}</span>`, t('Ajouter une carte'));
  const delCard = mk('lay-del lay-small', ICON.trash, t('Supprimer la carte'));
  const grip = mk('lay-grip', ICON.grip, t('Glisser pour déplacer la carte'));
  const delKanban = mk('lay-del', ICON.trash, t('Supprimer le Kanban'));
  const all = [canvasBar, addCol, delCol, addCard, delCard, grip, delKanban];
  const hide = () => all.forEach((b) => b.classList.remove('show'));
  let cur = { canvas: null, kanban: null, col: null, card: null, colForAdd: null };

  const toLayer = (r) => {
    const s = scroller.getBoundingClientRect();
    return { left: r.left - s.left, top: r.top - s.top + scroller.scrollTop, right: r.right - s.left, bottom: r.bottom - s.top + scroller.scrollTop, width: r.width, height: r.height };
  };
  const place = (el, x, y) => { el.style.left = `${x}px`; el.style.top = `${y}px`; el.classList.add('show'); };

  function layoutFor(target, mx, my) {
    hide();
    cur = { canvas: null, kanban: null, col: null, card: null, colForAdd: null };
    if (!target) return;
    const canvas = target.closest('.canevas');
    const kanban = target.closest('.kanban');
    if (canvas && (!kanban || kanban.contains(canvas))) {
      cur.canvas = canvas;
      const R = toLayer(canvas.getBoundingClientRect());
      canvasBar.querySelectorAll('[data-layout]').forEach((b) => b.classList.toggle('on', b.dataset.layout === canvas.dataset.disposition));
      place(canvasBar, R.right - canvasBar.offsetWidth, R.top - 34);
      return;
    }
    if (!kanban) return;
    cur.kanban = kanban;
    const K = toLayer(kanban.getBoundingClientRect());
    place(addCol, K.right + 6, K.top + 6);
    place(delKanban, K.right + 6, K.top + 38);
    const col = target.closest('.kanban-colonne') || [...kanban.querySelectorAll(':scope > .kanban-colonne')].find((c) => { const r = c.getBoundingClientRect(); return mx >= r.left && mx <= r.right; });
    if (!col) return;
    cur.col = col;
    const C = toLayer(col.getBoundingClientRect());
    place(delCol, C.right - 28, C.top + 6);
    place(addCard, C.left + 8, C.bottom - 34);
    cur.colForAdd = col;
    const card = target.closest('.carte');
    if (card && col.contains(card)) {
      cur.card = card;
      const D = toLayer(card.getBoundingClientRect());
      place(delCard, D.right - 24, D.top + 4);
      // la languette de la carte (bord gauche) sert de poignée
      Object.assign(grip.style, { height: `${Math.max(22, D.height - 8)}px` });
      place(grip, D.left + 1, D.top + 4);
    }
  }

  const view = () => getView();
  canvasBar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    const v = view();
    if (!b || !v || !cur.canvas) return;
    const pos = posOf(v, cur.canvas, 'scribis_canvas');
    if (pos == null) return;
    if (b === canvasDel) removeNode(v, pos);
    else setLayout(v, pos, b.dataset.layout);
    hide();
  });
  addCol.onclick = () => {
    const v = view();
    const pos = cur.kanban && posOf(v, cur.kanban, 'scribis_kanban');
    if (pos == null) return;
    const k = v.state.doc.nodeAt(pos);
    const at = pos + k.nodeSize - 1;
    const tr = v.state.tr.insert(at, newColumn(v.state.schema, ''));
    v.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 2))));
    v.focus();
  };
  delKanban.onclick = () => { const v = view(); const pos = cur.kanban && posOf(v, cur.kanban, 'scribis_kanban'); if (pos != null) removeNode(v, pos); hide(); };
  delCol.onclick = () => {
    const v = view();
    const pos = cur.col && posOf(v, cur.col, 'scribis_column');
    if (pos == null) return;
    const k = v.state.doc.resolve(pos).parent;
    if (k.childCount <= 1) { const kp = posOf(v, cur.kanban, 'scribis_kanban'); if (kp != null) removeNode(v, kp); } else removeNode(v, pos);
    hide();
  };
  addCard.onclick = () => {
    const v = view();
    const pos = cur.colForAdd && posOf(v, cur.colForAdd, 'scribis_column');
    if (pos == null) return;
    const col = v.state.doc.nodeAt(pos);
    const at = pos + col.nodeSize - 1;
    const tr = v.state.tr.insert(at, v.state.schema.nodes.scribis_card.create(null, para(v.state.schema)));
    v.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 2))).scrollIntoView());
    v.focus();
    // le bouton se retire aussitôt et reprend place sous la nouvelle carte
    hide();
    requestAnimationFrame(() => {
      const dom = v.nodeDOM(at);
      if (dom && dom.nodeType === 1) layoutFor(dom, 0, 0);
    });
  };
  delCard.onclick = () => { const v = view(); const pos = cur.card && posOf(v, cur.card, 'scribis_card'); if (pos != null) removeNode(v, pos); hide(); };

  // Glisser une carte vers une autre colonne ou une autre place
  let drag = null;
  const marker = document.createElement('div');
  marker.className = 'lay-drop';
  layer.appendChild(marker);
  grip.addEventListener('pointerdown', (e) => {
    const v = view();
    if (!cur.card || !v) return;
    const from = posOf(v, cur.card, 'scribis_card');
    if (from == null) return;
    e.preventDefault();
    drag = { from, card: cur.card, kanban: cur.kanban, target: null };
    cur.card.classList.add('lay-dragging');
    try { grip.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });
  // Clic dans le Kanban hors du texte (fond de colonne, bord de carte) : pas de sélection de tout le bloc.
  // Sur le bord d'une carte, le curseur va dans son texte.
  scroller.addEventListener('mousedown', (e) => {
    const el = e.target;
    if (!el.closest || !el.closest('.ProseMirror')) return;
    const box = el.closest('.kanban, .kanban-colonne, .carte');
    if (!box || box !== el) return;
    e.preventDefault();
    const v = view();
    if (!v) return;
    if (box.classList.contains('carte')) {
      const pos = posOf(v, box, 'scribis_card');
      if (pos == null) return;
      const node = v.state.doc.nodeAt(pos);
      v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(pos + node.nodeSize - 1), -1)));
      v.focus();
    }
  }, true);
  grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const el = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.classList && (x.classList.contains('carte') || x.classList.contains('kanban-colonne')));
    const col = el && (el.classList.contains('kanban-colonne') ? el : el.closest('.kanban-colonne'));
    if (!col || !drag.kanban.contains(col)) { marker.style.display = 'none'; drag.target = null; return; }
    const cards = [...col.querySelectorAll(':scope > .carte')].filter((c) => c !== drag.card);
    let before = null;
    for (const c of cards) { const r = c.getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { before = c; break; } }
    drag.target = { col, before };
    const C = toLayer(col.getBoundingClientRect());
    let y;
    if (before) y = toLayer(before.getBoundingClientRect()).top - 4;
    else if (cards.length) y = toLayer(cards[cards.length - 1].getBoundingClientRect()).bottom + 3;
    else { const title = col.firstElementChild; y = title ? toLayer(title.getBoundingClientRect()).bottom + 4 : C.top + 40; }
    Object.assign(marker.style, { display: 'block', left: `${C.left + 8}px`, width: `${C.width - 16}px`, top: `${y}px` });
  });
  const endDrag = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    marker.style.display = 'none';
    hide(); // les boutons se replacent au prochain survol (les colonnes ont changé de taille)
    d.card.classList.remove('lay-dragging');
    const v = view();
    if (!d.target || !v) return;
    const node = v.state.doc.nodeAt(d.from);
    let to;
    if (d.target.before) to = posOf(v, d.target.before, 'scribis_card');
    else { const cp = posOf(v, d.target.col, 'scribis_column'); to = cp == null ? null : cp + v.state.doc.nodeAt(cp).nodeSize - 1; }
    if (to == null || to === d.from || to === d.from + node.nodeSize) return;
    let tr = v.state.tr.delete(d.from, d.from + node.nodeSize);
    tr = tr.insert(tr.mapping.map(to), node);
    v.dispatch(tr.scrollIntoView());
  };
  grip.addEventListener('pointerup', endDrag);
  grip.addEventListener('pointercancel', endDrag);

  if (touch) {
    layer.classList.add('touch');
    const refresh = () => {
      const v = view();
      if (!v || drag) return;
      let node;
      try { node = v.domAtPos(v.state.selection.from).node; } catch { hide(); return; }
      const el = node && (node.nodeType === 3 ? node.parentElement : node);
      layoutFor(el && el.closest ? el : null, 0, 0);
    };
    scroller.addEventListener('scroll', () => requestAnimationFrame(refresh), { passive: true });
    return { refresh: () => requestAnimationFrame(refresh), hide };
  }
  scroller.addEventListener('mousemove', (e) => {
    if (drag) return;
    if (e.target.closest && e.target.closest('.lay-layer')) return;
    const t0 = e.target.closest && e.target.closest('.canevas, .kanban');
    if (!t0) {
      // les boutons sont parfois juste à côté du bloc : on garde l'affichage tant que la souris est proche
      const near = [cur.canvas, cur.kanban].filter(Boolean).find((b) => { const r = b.getBoundingClientRect(); return e.clientX > r.left - 40 && e.clientX < r.right + 44 && e.clientY > r.top - 40 && e.clientY < r.bottom + 10; });
      if (!near) hide();
      return;
    }
    layoutFor(e.target, e.clientX, e.clientY);
  });
  scroller.addEventListener('mouseleave', () => { if (!drag) hide(); });
  return { refresh: () => {}, hide };
}
