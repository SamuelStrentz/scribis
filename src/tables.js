// Tableaux : toujours pleine largeur, boutons d'ajout/suppression au survol,
// redimensionnement des colonnes en glissant les séparateurs (largeur totale constante).
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { TableMap, addColumn, removeColumn, removeRow } from '@milkdown/kit/prose/tables';

export const tableKey = new PluginKey('scribis-tables');
const MIN_PX = 60; // largeur minimale d'une colonne, en pixels

/* ---------- Largeurs de colonnes (état du plugin) ---------- */
// État : Map<position du tableau, largeurs en %>. Les positions suivent les modifications du document.
export function tableWidthsPlugin({ initial = [], onChange }) {
  return $prose(() => new Plugin({
    key: tableKey,
    state: {
      init(_c, state) {
        const map = new Map();
        let i = 0;
        state.doc.descendants((node, pos) => {
          if (node.type.name !== 'table') return true;
          const w = initial[i++];
          if (Array.isArray(w) && w.length === TableMap.get(node).width) map.set(pos, w);
          return false;
        });
        return map;
      },
      apply(tr, value, _old, state) {
        const meta = tr.getMeta(tableKey);
        let map = value;
        if (tr.docChanged) {
          map = new Map();
          for (const [pos, w] of value) {
            const r = tr.mapping.mapResult(pos, 1);
            if (r.deleted) continue;
            const node = state.doc.nodeAt(r.pos);
            if (node && node.type.name === 'table' && TableMap.get(node).width === w.length) map.set(r.pos, w);
          }
        }
        if (meta && meta.set) {
          map = new Map(map);
          if (meta.set.widths) map.set(meta.set.pos, meta.set.widths);
          else map.delete(meta.set.pos);
        }
        return map;
      },
    },
    props: {
      decorations(state) {
        const map = tableKey.getState(state);
        if (!map.size) return null;
        const decos = [];
        for (const [pos, widths] of map) {
          const table = state.doc.nodeAt(pos);
          if (!table) continue;
          decos.push(Decoration.node(pos, pos + table.nodeSize, { class: 'tbl-fixed' }));
          // largeur portée par les cellules de la première ligne (table-layout: fixed)
          const row = table.firstChild;
          let p = pos + 2;
          row.forEach((cell, _o, i) => {
            if (widths[i] != null) decos.push(Decoration.node(p, p + cell.nodeSize, { style: `width:${widths[i]}%` }));
            p += cell.nodeSize;
          });
        }
        return DecorationSet.create(state.doc, decos);
      },
    },
    view: () => ({
      update(view, prev) {
        if (tableKey.getState(prev) !== tableKey.getState(view.state) && onChange) onChange();
      },
    }),
  }));
}

/** Largeurs par ordre d'apparition des tableaux (null = automatique). */
export function collectWidths(state) {
  const map = tableKey.getState(state);
  const out = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'table') return true;
    out.push(map && map.get(pos) ? map.get(pos).map((x) => Math.round(x * 10) / 10) : null);
    return false;
  });
  while (out.length && out[out.length - 1] == null) out.pop();
  return out;
}

/* ---------- Opérations ---------- */
function findTable(view, el) {
  let found = null;
  view.state.doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (node.type.name !== 'table') return true;
    const dom = view.nodeDOM(pos);
    if (dom === el || (dom && dom.contains && dom.contains(el))) found = pos;
    return false;
  });
  return found;
}

function rectOf(state, tablePos) {
  const table = state.doc.nodeAt(tablePos);
  const map = TableMap.get(table);
  return { map, table, tableStart: tablePos + 1, left: 0, top: 0, right: map.width, bottom: map.height };
}

// Conserve la sélection de l'utilisateur (les ajouts ne sont pas sélectionnés)
function keepSelection(state, tr) {
  const { from } = state.selection;
  const pos = Math.min(tr.mapping.map(from), tr.doc.content.size);
  try { return tr.setSelection(TextSelection.near(tr.doc.resolve(pos))); } catch { return tr; }
}

function widthsOf(state, pos) {
  const map = tableKey.getState(state);
  return map ? map.get(pos) : null;
}
const normalize = (w) => { const s = w.reduce((a, b) => a + b, 0); return w.map((x) => (x * 100) / s); };

function addCol(view, pos) {
  const { state } = view;
  const rect = rectOf(state, pos);
  let tr = addColumn(state.tr, rect, rect.map.width);
  // la nouvelle colonne reprend l'alignement de sa voisine
  const t = tr.doc.nodeAt(pos);
  let p = pos + 1;
  t.forEach((row) => {
    const last = row.lastChild;
    const prev = row.childCount > 1 ? row.child(row.childCount - 2) : null;
    const lastPos = p + row.nodeSize - 1 - last.nodeSize;
    if (prev && last.attrs.alignment !== prev.attrs.alignment) tr.setNodeMarkup(lastPos, undefined, { ...last.attrs, alignment: prev.attrs.alignment });
    p += row.nodeSize;
  });
  const w = widthsOf(state, pos);
  if (w) {
    const n = w.length + 1;
    tr.setMeta(tableKey, { set: { pos, widths: normalize([...w.map((x) => (x * (n - 1)) / n), 100 / n]) } });
  }
  tr = keepSelection(state, tr);
  view.dispatch(tr.setMeta('addToHistory', true));
}

function addRowEnd(view, pos) {
  const { state } = view;
  const table = state.doc.nodeAt(pos);
  const header = table.firstChild;
  const { table_row: rowType, table_cell: cellType } = state.schema.nodes;
  const cells = [];
  header.forEach((h) => cells.push(cellType.createAndFill({ alignment: h.attrs.alignment })));
  // la ligne de total (première cellule « Total ») reste toujours en bas
  const last = table.lastChild;
  const hasTotal = table.childCount > 2 && /^\s*total\s*$/i.test(last.firstChild.textContent);
  let tr = state.tr.insert(pos + table.nodeSize - 1 - (hasTotal ? last.nodeSize : 0), rowType.create(null, cells));
  tr = keepSelection(state, tr);
  view.dispatch(tr);
}

function delRow(view, pos, index) {
  const { state } = view;
  const rect = rectOf(state, pos);
  if (index === 0) return; // la ligne d'en-tête est obligatoire en Markdown
  const tr = state.tr;
  removeRow(tr, rect, index);
  view.dispatch(keepSelection(state, tr));
}

function delCol(view, pos, index) {
  const { state } = view;
  const rect = rectOf(state, pos);
  if (rect.map.width <= 1) {
    view.dispatch(state.tr.delete(pos, pos + rect.table.nodeSize));
    return;
  }
  const tr = state.tr;
  removeColumn(tr, rect, index);
  const w = widthsOf(state, pos);
  if (w) tr.setMeta(tableKey, { set: { pos, widths: normalize(w.filter((_, i) => i !== index)) } });
  view.dispatch(keepSelection(state, tr));
}

/* ---------- Interface au survol ---------- */
const ICON_PLUS = '<svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_TRASH = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M7 7v4M9 7v4"/></svg>';

export function setupTableUi({ scroller, getView, touch = false }) {
  const layer = document.createElement('div');
  layer.className = 'tbl-layer';
  scroller.appendChild(layer);
  const mk = (cls, html, title) => {
    const b = document.createElement('button');
    b.className = `tbl-btn ${cls}`;
    b.innerHTML = html;
    b.title = title;
    b.tabIndex = -1;
    b.addEventListener('mousedown', (e) => e.preventDefault()); // ne vole pas le focus / la sélection
    layer.appendChild(b);
    return b;
  };
  const btnAddCol = mk('tbl-add', ICON_PLUS, 'Ajouter une colonne');
  const btnAddRow = mk('tbl-add', ICON_PLUS, 'Ajouter une ligne');
  const btnDelRow = mk('tbl-del', ICON_TRASH, 'Supprimer la ligne');
  const btnDelCol = mk('tbl-del', ICON_TRASH, 'Supprimer la colonne');
  const grips = [];

  let table = null; // élément <table> survolé
  let dragging = null;
  let ctx = { row: -1, col: -1 };

  const hideAll = () => {
    for (const b of [btnAddCol, btnAddRow, btnDelRow, btnDelCol]) b.classList.remove('show');
    grips.forEach((g) => (g.style.display = 'none'));
  };

  const toLayer = (r) => {
    const s = scroller.getBoundingClientRect();
    return { left: r.left - s.left, top: r.top - s.top + scroller.scrollTop, right: r.right - s.left, bottom: r.bottom - s.top + scroller.scrollTop, width: r.width, height: r.height };
  };
  const place = (el, x, y) => { el.style.left = `${x}px`; el.style.top = `${y}px`; };

  function layout(mx, my) {
    if (!table || !table.isConnected) { table = null; hideAll(); return; }
    const tr = table.getBoundingClientRect();
    const T = toLayer(tr);
    const rows = [...table.rows];
    const headCells = rows[0] ? [...rows[0].cells] : [];
    const near = 56;

    // + colonne : coin supérieur droit
    const nearTR = mx > tr.right - near && mx < tr.right + 36 && my > tr.top - 36 && my < tr.top + near;
    place(btnAddCol, T.right + 6, T.top - 11);
    btnAddCol.classList.toggle('show', nearTR);
    // + ligne : coin inférieur gauche
    const nearBL = mx > tr.left - 36 && mx < tr.left + near && my > tr.bottom - near && my < tr.bottom + 36;
    place(btnAddRow, T.left - 11, T.bottom + 6);
    btnAddRow.classList.toggle('show', nearBL);

    // Corbeille de ligne : bord gauche, au milieu de la ligne survolée (pas l'en-tête)
    ctx.row = -1;
    if (mx > tr.left - 40 && mx < tr.left + 48) {
      rows.forEach((r, i) => {
        const rr = r.getBoundingClientRect();
        if (i > 0 && my >= rr.top && my < rr.bottom) {
          ctx.row = i;
          const R = toLayer(rr);
          place(btnDelRow, T.left - 30, R.top + R.height / 2 - 11);
        }
      });
    }
    btnDelRow.classList.toggle('show', ctx.row > 0);

    // Corbeille de colonne : bord supérieur, au milieu de la colonne survolée
    ctx.col = -1;
    if (my > tr.top - 40 && my < tr.top + 30) {
      headCells.forEach((c, i) => {
        const cr = c.getBoundingClientRect();
        if (mx >= cr.left && mx < cr.right) {
          ctx.col = i;
          const C = toLayer(cr);
          place(btnDelCol, C.left + C.width / 2 - 11, T.top - 30);
        }
      });
    }
    btnDelCol.classList.toggle('show', ctx.col >= 0);

    // Poignées de redimensionnement entre les colonnes
    while (grips.length < headCells.length - 1) {
      const g = document.createElement('div');
      g.className = 'tbl-grip';
      g.addEventListener('pointerdown', startDrag);
      g.addEventListener('mousedown', (ev) => ev.preventDefault());
      layer.appendChild(g);
      grips.push(g);
    }
    grips.forEach((g, i) => {
      if (i >= headCells.length - 1) { g.style.display = 'none'; return; }
      const cr = toLayer(headCells[i].getBoundingClientRect());
      g.style.display = 'block';
      g.dataset.index = i;
      g.style.left = `${cr.right - 4}px`;
      g.style.top = `${T.top}px`;
      g.style.height = `${T.height}px`;
    });
  }

  function startDrag(e) {
    e.preventDefault();
    const view = getView();
    if (!view || !table) return;
    const pos = findTable(view, table);
    if (pos == null) return;
    const i = Number(e.currentTarget.dataset.index);
    const tw = table.getBoundingClientRect().width;
    const start = [...table.rows[0].cells].map((c) => (c.getBoundingClientRect().width / tw) * 100);
    dragging = { pos, i, x: e.clientX, tw, start, grip: e.currentTarget };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    dragging.grip.classList.add('active');
    document.body.classList.add('tbl-resizing');
  }
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const view = getView();
    const { i, start, tw, pos } = dragging;
    const d = ((e.clientX - dragging.x) / tw) * 100;
    const pair = start[i] + start[i + 1];
    const min = Math.min((MIN_PX / tw) * 100, pair / 2);
    const a = Math.max(min, Math.min(pair - min, start[i] + d));
    const widths = [...start];
    widths[i] = a;
    widths[i + 1] = pair - a;
    view.dispatch(view.state.tr.setMeta(tableKey, { set: { pos, widths } }));
    if (touch) layoutTouch(); else layout(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging.grip.classList.remove('active');
    document.body.classList.remove('tbl-resizing');
    dragging = null;
  });

  // Double-clic sur un séparateur : retour aux largeurs automatiques
  layer.addEventListener('dblclick', (e) => {
    if (!e.target.classList.contains('tbl-grip')) return;
    const view = getView();
    const pos = table && findTable(view, table);
    if (pos != null) view.dispatch(view.state.tr.setMeta(tableKey, { set: { pos, widths: null } }));
  });

  const act = (fn) => () => {
    const view = getView();
    if (!view || !table) return;
    const pos = findTable(view, table);
    if (pos == null) return;
    fn(view, pos);
    requestAnimationFrame(() => (touch ? layoutTouch() : layout(lastX, lastY)));
  };
  btnAddCol.onclick = act((v, p) => addCol(v, p));
  btnAddRow.onclick = act((v, p) => addRowEnd(v, p));
  btnDelRow.onclick = act((v, p) => { if (ctx.row > 0) delRow(v, p, ctx.row); });
  btnDelCol.onclick = act((v, p) => { if (ctx.col >= 0) delCol(v, p, ctx.col); });

  let lastX = 0;
  let lastY = 0;

  /* Écran tactile : pas de survol, les boutons suivent la cellule où se trouve le curseur. */
  function layoutTouch() {
    const view = getView();
    hideAll();
    table = null;
    if (!view || (!view.hasFocus() && !dragging)) return;
    let node;
    try { node = view.domAtPos(view.state.selection.from).node; } catch { return; }
    const el = node && (node.nodeType === 3 ? node.parentElement : node);
    const cell = el && el.closest && el.closest('td, th');
    if (!cell) return;
    table = cell.closest('table');
    const T = toLayer(table.getBoundingClientRect());
    const C = toLayer(cell.getBoundingClientRect());
    const R = toLayer(cell.parentElement.getBoundingClientRect());
    ctx.row = cell.parentElement.rowIndex;
    ctx.col = cell.cellIndex;
    const s = 13; // demi-taille des boutons tactiles
    place(btnAddCol, T.right - s, T.top - 2 * s - 6);
    place(btnAddRow, T.left, T.bottom + 6);
    place(btnDelCol, C.left + C.width / 2 - s, T.top - 2 * s - 6);
    place(btnDelRow, T.left - 2 * s - 4, R.top + R.height / 2 - s);
    btnAddCol.classList.add('show');
    btnAddRow.classList.add('show');
    btnDelCol.classList.add('show');
    btnDelRow.classList.toggle('show', ctx.row > 0);
    const headCells = [...table.rows[0].cells];
    while (grips.length < headCells.length - 1) {
      const g = document.createElement('div');
      g.className = 'tbl-grip';
      g.addEventListener('pointerdown', startDrag);
      g.addEventListener('mousedown', (ev) => ev.preventDefault());
      layer.appendChild(g);
      grips.push(g);
    }
    grips.forEach((g, i) => {
      if (i >= headCells.length - 1) { g.style.display = 'none'; return; }
      const cr = toLayer(headCells[i].getBoundingClientRect());
      g.style.display = 'block';
      g.dataset.index = i;
      g.style.left = `${cr.right - 8}px`;
      g.style.top = `${T.top}px`;
      g.style.height = `${T.height}px`;
    });
  }
  if (touch) {
    layer.classList.add('touch');
    scroller.addEventListener('scroll', () => { if (!dragging) layoutTouch(); }, { passive: true });
    return { hide: () => { table = null; hideAll(); }, refresh: () => { if (!dragging) requestAnimationFrame(layoutTouch); } };
  }

  scroller.addEventListener('mousemove', (e) => {
    lastX = e.clientX;
    lastY = e.clientY;
    if (dragging) return;
    // Tableau sous le pointeur, ou à moins de 40 px de ses bords (les boutons sont à l'extérieur)
    let t = e.target.closest && e.target.closest('.ProseMirror table');
    if (!t && e.target.closest && e.target.closest('.tbl-layer')) t = table;
    if (!t) {
      t = [...scroller.querySelectorAll('.ProseMirror table')].find((el) => {
        const r = el.getBoundingClientRect();
        return e.clientX > r.left - 40 && e.clientX < r.right + 40 && e.clientY > r.top - 40 && e.clientY < r.bottom + 40;
      }) || null;
    }
    if (t !== table) { table = t; hideAll(); }
    if (table) layout(e.clientX, e.clientY);
  });
  scroller.addEventListener('mouseleave', () => { if (!dragging) { table = null; hideAll(); } });
  scroller.addEventListener('scroll', () => { if (table) layout(lastX, lastY); }, { passive: true });

  return { hide: () => { table = null; hideAll(); }, refresh: () => {} };
}
