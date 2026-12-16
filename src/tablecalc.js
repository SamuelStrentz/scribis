// Calculs dans les tableaux : formules « = », ligne de total, sélection de plages au clic,
// et menu contextuel des cellules (insérer / supprimer des lignes ou colonnes).
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { CellSelection, TableMap, addColumn, removeColumn, removeRow } from '@milkdown/kit/prose/tables';
import { evaluateGrid, isFormula, isTotalRow, colName, referencedCells, parseNumber } from './formulas.js';
import { inlineText } from './inline.js';
import { tableKey } from './tables.js';
import { resolveTable } from './xrefs.js';
import { CHART_LANG, chartFromGrid, serializeChart } from './charts.js';
import { openChartDialog } from './chart-dialog.js';

export const calcKey = new PluginKey('scribis-calc');

/* ---------- Lecture d'un tableau ---------- */
export function cellText(cell) {
  let t = '';
  cell.descendants((n) => {
    if (n.isText) t += n.text;
    else if (n.type.name === 'hardbreak' || n.type.name === 'hard_break') t += ' ';
    else if (n.isAtom && n.isInline) t += inlineText(n);
    return true;
  });
  return t;
}
export function tableGrid(table) {
  const grid = [];
  table.forEach((row) => { const r = []; row.forEach((c) => r.push(cellText(c))); grid.push(r); });
  return grid;
}
/** La dernière ligne commence par « Total » ? */
export function hasTotalRow(table) {
  if (table.childCount < 3) return false;
  const last = table.lastChild;
  return isTotalRow([cellText(last.firstChild)]);
}

/** Cellule contenant la sélection : { tablePos, table, row, col, cellPos } ou null. */
export function cellInfo(state, $pos = state.selection.$from) {
  for (let d = $pos.depth; d > 2; d--) {
    const n = $pos.node(d);
    if (n.type.name === 'table_cell' || n.type.name === 'table_header') {
      return { tablePos: $pos.before(d - 2), table: $pos.node(d - 2), row: $pos.index(d - 2), col: $pos.index(d - 1), cellPos: $pos.before(d), cell: n };
    }
  }
  return null;
}

/* ---------- Décorations ---------- */
function decorate(state) {
  const decos = [];
  const sel = cellInfo(state);
  state.doc.descendants((table, tablePos) => {
    if (table.type.name !== 'table') return true;
    const grid = tableGrid(table);
    const anyFormula = grid.some((r) => r.some(isFormula));
    const total = hasTotalRow(table);
    if (!anyFormula && !total) return false;
    const results = anyFormula ? evaluateGrid(grid, { ext: resolveTable }) : new Map();
    const here = sel && sel.tablePos === tablePos ? sel : null;
    const editing = here && isFormula(grid[here.row][here.col]);
    if (editing) decos.push(Decoration.node(tablePos, tablePos + table.nodeSize, { class: 'fx-active' }));
    const refs = new Set();
    if (editing) {
      for (const [r, c] of referencedCells(grid[here.row][here.col], grid.length, grid[0].length, [here.row, here.col])) refs.add(`${r},${c}`);
    }
    let rowPos = tablePos + 1;
    table.forEach((row, _o, r) => {
      if (total && r === table.childCount - 1) decos.push(Decoration.node(rowPos, rowPos + row.nodeSize, { class: 'tbl-total' }));
      let cellPos = rowPos + 1;
      row.forEach((cell, _o2, c) => {
        const end = cellPos + cell.nodeSize;
        const isHere = here && here.row === r && here.col === c;
        const attrs = {};
        const cls = [];
        if (editing) attrs['data-ref'] = `${colName(c)}${r + 1}`;
        if (refs.has(`${r},${c}`)) cls.push('fx-ref');
        if (isFormula(grid[r][c])) {
          cls.push(isHere ? 'fx-editing' : 'fx-cell');
          if (!isHere) {
            const res = results.get(`${r},${c}`) || { display: '' };
            const from = cellPos + 2; // début du texte (cellule > paragraphe)
            const to = end - 2;
            decos.push(Decoration.widget(from, () => {
              const s = document.createElement('span');
              s.className = res.error === '#ATTENTE' ? 'fx-val fx-wait' : res.error ? 'fx-val fx-err' : 'fx-val';
              s.textContent = res.display;
              s.title = res.error ? errorHelp(res.error) : grid[r][c].trim();
              return s;
            }, { side: -1, key: `fx${r},${c},${res.display}`, ignoreSelection: true }));
            if (to > from) decos.push(Decoration.inline(from, to, { class: 'fx-src' }));
          }
        }
        if (cls.length) attrs.class = cls.join(' ');
        if (Object.keys(attrs).length) decos.push(Decoration.node(cellPos, end, attrs));
        cellPos = end;
      });
      rowPos += row.nodeSize;
    });
    return false;
  });
  return DecorationSet.create(state.doc, decos);
}

const errorHelp = (code) => ({
  '#DIV/0!': 'Division par zéro',
  '#REF!': 'Cellule inexistante, ou note ou tableau introuvable',
  '#NOM?': 'Fonction inconnue',
  '#VALEUR!': 'Une valeur n’est pas un nombre',
  '#CYCLE!': 'La formule dépend d’elle-même',
  '#ATTENTE': 'Lecture du tableau de l’autre note…',
}[code] || 'Formule incorrecte');

export const calcPlugin = $prose(() => new Plugin({
  key: calcKey,
  state: {
    init: (_c, state) => decorate(state),
    apply: (tr, value, _old, state) => (tr.docChanged || tr.selectionSet || tr.getMeta('scribis-refresh') ? decorate(state) : value),
  },
  props: { decorations: (state) => calcKey.getState(state) },
}));

/* ---------- Choisir une plage en cliquant (comme dans Excel) ---------- */
let lastPick = null; // { from, to } : référence insérée au dernier clic, remplacée si on clique ailleurs
let pickBox = null;

function canPick(state) {
  const info = cellInfo(state);
  if (!info || !state.selection.empty) return null;
  const text = cellText(info.cell);
  if (!isFormula(text)) return null;
  const { from } = state.selection;
  if (lastPick && lastPick.to === from && lastPick.tablePos === info.tablePos) return info;
  const before = state.doc.textBetween(info.cellPos + 2, from, '', ' ').replace(/\s+$/, '');
  return /[=(;,:+\-*/^&<>]$/.test(before) ? info : null;
}

function rectOfCells(a, b) {
  const r1 = a.getBoundingClientRect();
  const r2 = b.getBoundingClientRect();
  return { left: Math.min(r1.left, r2.left), top: Math.min(r1.top, r2.top), right: Math.max(r1.right, r2.right), bottom: Math.max(r1.bottom, r2.bottom) };
}
function showBox(r) {
  if (!pickBox) { pickBox = document.createElement('div'); pickBox.className = 'fx-pickbox'; document.body.appendChild(pickBox); }
  Object.assign(pickBox.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
}
const hideBox = () => { if (pickBox) pickBox.style.display = 'none'; };

/** À brancher sur mousedown (capture) de l'éditeur. Renvoie true si le clic sert à choisir une plage. */
export function handlePickMouseDown(view, e) {
  if (e.button !== 0) return false;
  const td = e.target.closest && e.target.closest('td, th');
  if (!td || !view.dom.contains(td)) return false;
  const info = canPick(view.state);
  if (!info) { lastPick = null; return false; }
  const tableEl = view.nodeDOM(info.tablePos);
  const tbl = tableEl && (tableEl.tagName === 'TABLE' ? tableEl : tableEl.querySelector && tableEl.querySelector('table'));
  if (!tbl || td.closest('table') !== tbl) return false;
  const r0 = td.parentElement.rowIndex;
  const c0 = td.cellIndex;
  if (r0 === info.row && c0 === info.col) return false; // clic dans la cellule de la formule : comportement normal
  e.preventDefault();
  e.stopPropagation();
  let end = td;
  showBox(rectOfCells(td, td));
  const move = (ev) => {
    const t = document.elementFromPoint(ev.clientX, ev.clientY);
    const cell = t && t.closest && t.closest('td, th');
    if (cell && cell.closest('table') === tbl) { end = cell; showBox(rectOfCells(td, end)); }
  };
  const up = () => {
    window.removeEventListener('mousemove', move, true);
    window.removeEventListener('mouseup', up, true);
    hideBox();
    const r1 = end.parentElement.rowIndex;
    const c1 = end.cellIndex;
    const ref = r0 === r1 && c0 === c1
      ? `${colName(c0)}${r0 + 1}`
      : `${colName(Math.min(c0, c1))}${Math.min(r0, r1) + 1}:${colName(Math.max(c0, c1))}${Math.max(r0, r1) + 1}`;
    const { state } = view;
    const from = lastPick && lastPick.to === state.selection.from ? lastPick.from : state.selection.from;
    const to = state.selection.from;
    const tr = state.tr.insertText(ref, from, to);
    lastPick = { from, to: from + ref.length, tablePos: info.tablePos };
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + ref.length)));
    view.focus();
  };
  window.addEventListener('mousemove', move, true);
  window.addEventListener('mouseup', up, true);
  return true;
}

/* ---------- Opérations sur les lignes / colonnes ---------- */
function widths(state, pos) { const m = tableKey.getState(state); return m ? m.get(pos) : null; }
const normalize = (w) => { const s = w.reduce((a, b) => a + b, 0); return w.map((x) => (x * 100) / s); };

function newRow(schema, table, texts = []) {
  const { table_row: rowType, table_cell: cellType, paragraph } = schema.nodes;
  const cells = [];
  table.firstChild.forEach((h, _o, i) => {
    const t = texts[i];
    cells.push(t ? cellType.create({ alignment: h.attrs.alignment }, paragraph.create(null, schema.text(t))) : cellType.createAndFill({ alignment: h.attrs.alignment }));
  });
  return rowType.create(null, cells);
}
function rowStart(table, tablePos, index) {
  let p = tablePos + 1;
  for (let i = 0; i < index; i++) p += table.child(i).nodeSize;
  return p;
}
export function insertRowAt(view, tablePos, index) {
  const { state } = view;
  const table = state.doc.nodeAt(tablePos);
  let i = Math.max(1, Math.min(index, table.childCount));
  if (hasTotalRow(table) && i >= table.childCount) i = table.childCount - 1; // la ligne de total reste en bas
  const at = rowStart(table, tablePos, i);
  const tr = state.tr.insert(at, newRow(state.schema, table));
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 3)).scrollIntoView());
}
function insertColAt(view, tablePos, index) {
  const { state } = view;
  const table = state.doc.nodeAt(tablePos);
  const map = TableMap.get(table);
  const tr = addColumn(state.tr, { map, table, tableStart: tablePos + 1 }, index);
  const w = widths(state, tablePos);
  if (w) { const n = w.length + 1; const nw = w.map((x) => (x * (n - 1)) / n); nw.splice(index, 0, 100 / n); tr.setMeta(tableKey, { set: { pos: tablePos, widths: normalize(nw) } }); }
  view.dispatch(tr);
}
function deleteRows(view, tablePos, r1, r2) {
  const { state } = view;
  const table = state.doc.nodeAt(tablePos);
  if (r1 <= 0 && r2 >= table.childCount - 1) { view.dispatch(state.tr.delete(tablePos, tablePos + table.nodeSize)); return; }
  const tr = state.tr;
  for (let r = Math.min(r2, table.childCount - 1); r >= Math.max(1, r1); r--) {
    const t = tr.doc.nodeAt(tablePos);
    removeRow(tr, { map: TableMap.get(t), table: t, tableStart: tablePos + 1 }, r);
  }
  view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(tr.mapping.map(state.selection.from), tr.doc.content.size)))));
}
function deleteCols(view, tablePos, c1, c2) {
  const { state } = view;
  const table = state.doc.nodeAt(tablePos);
  const width = TableMap.get(table).width;
  if (c1 <= 0 && c2 >= width - 1) { view.dispatch(state.tr.delete(tablePos, tablePos + table.nodeSize)); return; }
  const tr = state.tr;
  for (let c = c2; c >= c1; c--) {
    const t = tr.doc.nodeAt(tablePos);
    removeColumn(tr, { map: TableMap.get(t), table: t, tableStart: tablePos + 1 }, c);
  }
  const w = widths(state, tablePos);
  if (w) tr.setMeta(tableKey, { set: { pos: tablePos, widths: normalize(w.filter((_, i) => i < c1 || i > c2)) } });
  view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(tr.mapping.map(state.selection.from), tr.doc.content.size)))));
}
export function toggleTotalRow(view, tablePos) {
  const { state } = view;
  const table = state.doc.nodeAt(tablePos);
  if (hasTotalRow(table)) {
    const at = rowStart(table, tablePos, table.childCount - 1);
    view.dispatch(state.tr.delete(at, at + table.lastChild.nodeSize));
    return;
  }
  const grid = tableGrid(table);
  const texts = grid[0].map((_, c) => {
    if (c === 0) return 'Total';
    const numeric = grid.slice(1).some((r) => parseNumber(r[c]) || isFormula(r[c]));
    return numeric ? `=SOMME(${colName(c)}:${colName(c)})` : '';
  });
  const at = tablePos + table.nodeSize - 1;
  view.dispatch(state.tr.insert(at, newRow(state.schema, table, texts)).scrollIntoView());
}

/* ---------- Menu contextuel ---------- */
let menu = null;
function closeMenu() { if (menu) { menu.remove(); menu = null; } }
document.addEventListener('pointerdown', (e) => { if (menu && !e.target.closest('.cell-menu')) closeMenu(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); }, true);
document.addEventListener('wheel', (e) => { if (menu && !e.target.closest('.cell-menu')) closeMenu(); }, { passive: true });

export function showMenu(x, y, items) {
  closeMenu();
  menu = document.createElement('div');
  menu.className = 'cell-menu';
  for (const it of items) {
    if (it === '-') { menu.appendChild(Object.assign(document.createElement('div'), { className: 'sep' })); continue; }
    if (it.note) { menu.appendChild(Object.assign(document.createElement('div'), { className: 'note', textContent: it.note })); continue; }
    const b = document.createElement('button');
    b.textContent = it.label;
    if (it.danger) b.classList.add('danger');
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.onclick = () => { closeMenu(); it.run(); };
    menu.appendChild(b);
  }
  document.body.appendChild(menu);
  const w = menu.offsetWidth;
  const h = menu.offsetHeight;
  menu.style.left = `${Math.max(6, Math.min(x, window.innerWidth - w - 6))}px`;
  menu.style.top = `${Math.max(6, Math.min(y, window.innerHeight - h - 6))}px`;
}

/** Lignes et colonnes visées : la sélection de cellules si le clic est dedans, sinon la cellule cliquée. */
function targetRange(view, td) {
  const { state } = view;
  const r = td.parentElement.rowIndex;
  const c = td.cellIndex;
  const sel = state.selection;
  let rect = null;
  if (sel instanceof CellSelection) {
    const a = cellInfo(state, sel.$anchorCell.node(0).resolve(sel.$anchorCell.pos + 1));
    const b = cellInfo(state, sel.$headCell.node(0).resolve(sel.$headCell.pos + 1));
    if (a && b) rect = { r1: Math.min(a.row, b.row), r2: Math.max(a.row, b.row), c1: Math.min(a.col, b.col), c2: Math.max(a.col, b.col) };
  } else if (!sel.empty) {
    const a = cellInfo(state, sel.$from);
    const b = cellInfo(state, sel.$to);
    if (a && b && a.tablePos === b.tablePos) rect = { r1: Math.min(a.row, b.row), r2: Math.max(a.row, b.row), c1: Math.min(a.col, b.col), c2: Math.max(a.col, b.col) };
  }
  if (rect && r >= rect.r1 && r <= rect.r2 && c >= rect.c1 && c <= rect.c2) return rect;
  return { r1: r, r2: r, c1: c, c2: c };
}

/** Plage sélectionnée (ou tout le tableau) -> graphique ajouté sous le tableau */
function tableToChart(view, tablePos, rg) {
  const table = view.state.doc.nodeAt(tablePos);
  if (!table) return;
  const g = tableGrid(table);
  const res = evaluateGrid(g, { ext: resolveTable });
  const val = (r, c) => {
    const text = (g[r] && g[r][c]) ?? '';
    if (!isFormula(text)) return text;
    const x = res.get(`${r},${c}`);
    return x && !x.error && x.value != null ? String(x.value) : '';
  };
  let { r1, r2, c1, c2 } = rg;
  if (r1 === r2 && c1 === c2) { r1 = 0; r2 = g.length - 1; c1 = 0; c2 = Math.max(...g.map((x) => x.length)) - 1; } // une seule cellule : tout le tableau
  if (hasTotalRow(table) && r2 === g.length - 1) r2--; // la ligne de total n'est pas une donnée
  const cols = [];
  if (c1 > 0) cols.push(0); // la 1re colonne donne les étiquettes
  for (let c = c1; c <= c2; c++) cols.push(c);
  const sub = [cols.map((c) => g[0][c] || '')];
  for (let r = Math.max(1, r1); r <= r2; r++) sub.push(cols.map((c) => val(r, c)));
  openChartDialog(chartFromGrid(sub, true), (spec) => {
    const t2 = view.state.doc.nodeAt(tablePos);
    if (!t2 || t2.type.name !== 'table') return;
    const node = view.state.schema.nodes.code_block.create({ language: CHART_LANG }, view.state.schema.text(serializeChart(spec)));
    view.dispatch(view.state.tr.insert(tablePos + t2.nodeSize, node).scrollIntoView());
  });
}

/** Clic droit (ou appui long) dans une cellule. Renvoie true si le menu est affiché. */
export function handleCellContextMenu(view, e) {
  const td = e.target.closest && e.target.closest('td, th');
  if (!td || !view.dom.contains(td)) return false;
  let pos;
  try { pos = view.posAtDOM(td, 0); } catch { return false; }
  const info = cellInfo(view.state, view.state.doc.resolve(Math.min(pos + 1, view.state.doc.content.size)));
  if (!info) return false;
  e.preventDefault();
  const { tablePos, table } = info;
  const rg = targetRange(view, td);
  const nRows = rg.r2 - Math.max(1, rg.r1) + 1;
  const nCols = rg.c2 - rg.c1 + 1;
  const total = hasTotalRow(table);
  const isTotal = total && rg.r1 === table.childCount - 1;
  const items = [];
  if (rg.r1 > 0 && !isTotal) items.push({ label: 'Insérer une ligne au-dessus', run: () => insertRowAt(view, tablePos, rg.r1) });
  if (!isTotal) items.push({ label: 'Insérer une ligne en dessous', run: () => insertRowAt(view, tablePos, rg.r2 + 1) });
  items.push({ label: 'Insérer une colonne à gauche', run: () => insertColAt(view, tablePos, rg.c1) });
  items.push({ label: 'Insérer une colonne à droite', run: () => insertColAt(view, tablePos, rg.c2 + 1) });
  items.push('-');
  const allRows = rg.r1 === 0 && rg.r2 === table.childCount - 1;
  if (allRows) items.push({ label: 'Supprimer le tableau', danger: true, run: () => deleteRows(view, tablePos, 0, table.childCount - 1) });
  else if (nRows > 0) items.push({ label: nRows > 1 ? `Supprimer les ${nRows} lignes` : 'Supprimer la ligne', danger: true, run: () => deleteRows(view, tablePos, rg.r1, rg.r2) });
  if (!allRows) items.push({ label: nCols > 1 ? `Supprimer les ${nCols} colonnes` : 'Supprimer la colonne', danger: true, run: () => deleteCols(view, tablePos, rg.c1, rg.c2) });
  items.push('-');
  items.push({ label: total ? 'Retirer la ligne de total' : 'Ajouter une ligne de total', run: () => toggleTotalRow(view, tablePos) });
  if (rg.r1 > 0 && rg.r1 === rg.r2 && rg.c1 === rg.c2) {
    items.push({
      label: 'Somme de la colonne ici',
      run: () => {
        const p = cellInfo(view.state, view.state.doc.resolve(Math.min(pos + 1, view.state.doc.content.size)));
        if (!p) return;
        const from = p.cellPos + 2;
        const to = p.cellPos + p.cell.nodeSize - 2;
        const L = colName(rg.c1);
        const text = `=SOMME(${L}:${L})`;
        const tr = view.state.tr.insertText(text, from, to);
        view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + text.length)));
        view.focus();
      },
    });
  }
  items.push('-');
  items.push({ label: 'Transformer en graphique…', run: () => tableToChart(view, tablePos, rg) });
  items.push({ label: 'Fonctions des formules…', run: () => window.dispatchEvent(new CustomEvent('scribis-help', { detail: 'formulas' })) });
  showMenu(e.clientX, e.clientY, items);
  return true;
}

/** Garde la sélection de cellules au clic droit (sinon elle serait remplacée par un curseur). */
export function keepSelectionOnRightClick(view, e) {
  if (e.button !== 2) return false;
  const td = e.target.closest && e.target.closest('td, th');
  if (!td || !view.dom.contains(td)) return false;
  const sel = view.state.selection;
  if (sel instanceof CellSelection || !sel.empty) { e.preventDefault(); return true; }
  return false;
}
