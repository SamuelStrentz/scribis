// Copier / couper / coller des cellules de tableau en gardant leur disposition (comme dans un tableur) :
// B1:C1 copiées puis collées en C3 arrivent en C3:D3. Le tableau s'agrandit si besoin.
// Un tableau copié depuis Excel (texte séparé par des tabulations) se colle de la même façon.
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { CellSelection, TableMap } from '@milkdown/kit/prose/tables';
import { cellInfo, cellText } from './tablecalc.js';

const MIME = 'application/x-scribis-cellules';
let clip = null; // { id, cells: Fragment[][] } : contenu des dernières cellules copiées (avec leur mise en forme)

/** Cellules d'une sélection de cellules : grille [ligne][colonne] de nœuds */
function selectedGrid(state) {
  const sel = state.selection;
  if (!(sel instanceof CellSelection)) return null;
  const table = sel.$anchorCell.node(-1);
  const start = sel.$anchorCell.start(-1);
  const map = TableMap.get(table);
  const rect = map.rectBetween(sel.$anchorCell.pos - start, sel.$headCell.pos - start);
  const grid = [];
  for (let r = rect.top; r < rect.bottom; r++) {
    const row = [];
    for (let c = rect.left; c < rect.right; c++) {
      const pos = map.map[r * map.width + c];
      row.push({ node: table.nodeAt(pos), pos: start + pos });
    }
    grid.push(row);
  }
  return grid;
}

const tsvCell = (s) => (/[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function writeClipboard(e, grid) {
  const id = `c${Date.now()}`;
  clip = { id, cells: grid.map((row) => row.map((x) => x.node.content)) };
  const texts = grid.map((row) => row.map((x) => cellText(x.node)));
  e.clipboardData.setData('text/plain', texts.map((r) => r.map(tsvCell).join('\t')).join('\n'));
  e.clipboardData.setData('text/html', `<table>${texts.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table>`);
  e.clipboardData.setData(MIME, id);
}

/** Texte séparé par tabulations -> grille (guillemets à la manière d'Excel) */
function parseTsv(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let quoted = false;
  const s = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') quoted = false; else cur += ch;
    } else if (ch === '"' && cur === '') quoted = true;
    else if (ch === '\t') { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch;
  }
  row.push(cur);
  rows.push(row);
  return rows;
}

/** Colle la grille à partir de la cellule (r0, c0) ; lignes et colonnes ajoutées si le tableau est trop petit */
function pasteGrid(view, tablePos, r0, c0, grid) {
  const { state } = view;
  const { schema } = state;
  const table = state.doc.nodeAt(tablePos);
  const nRows = Math.max(table.childCount, r0 + grid.length);
  const width = Math.max(...[...Array(table.childCount)].map((_, i) => table.child(i).childCount));
  const nCols = Math.max(width, c0 + Math.max(...grid.map((r) => r.length)));
  const para = (text) => schema.nodes.paragraph.create(null, text ? schema.text(text) : null);
  const rows = [];
  for (let r = 0; r < nRows; r++) {
    const old = r < table.childCount ? table.child(r) : null;
    const cells = [];
    for (let c = 0; c < nCols; c++) {
      const oldCell = old && c < old.childCount ? old.child(c) : null;
      const type = oldCell ? oldCell.type : r === 0 ? schema.nodes.table_header : schema.nodes.table_cell;
      const attrs = oldCell ? oldCell.attrs : (table.child(Math.min(r, table.childCount - 1)).child(Math.min(c, width - 1)) || {}).attrs;
      const src = grid[r - r0] && grid[r - r0][c - c0];
      let content;
      if (src === undefined) content = oldCell ? oldCell.content : para('');
      else if (typeof src === 'string') content = para(src);
      else content = src.size ? src : para('');
      cells.push(type.create({ ...attrs, colspan: 1, rowspan: 1 }, content));
    }
    rows.push((old ? old.type : schema.nodes.table_row).create(old ? old.attrs : null, cells));
  }
  const next = table.type.create(table.attrs, rows);
  const tr = state.tr.replaceWith(tablePos, tablePos + table.nodeSize, next);
  // curseur dans la première cellule collée
  const t2 = tr.doc.nodeAt(tablePos);
  const map = TableMap.get(t2);
  const cellPos = tablePos + 1 + map.map[r0 * map.width + c0];
  tr.setSelection(TextSelection.near(tr.doc.resolve(cellPos + 1)));
  view.dispatch(tr.scrollIntoView());
  return true;
}

export const tableClipPlugin = $prose(() => new Plugin({
  key: new PluginKey('scribis-table-clip'),
  props: {
    handleDOMEvents: {
      copy(view, e) {
        const grid = selectedGrid(view.state);
        if (!grid || !e.clipboardData) return false;
        e.preventDefault();
        writeClipboard(e, grid);
        return true;
      },
      cut(view, e) {
        const grid = selectedGrid(view.state);
        if (!grid || !e.clipboardData) return false;
        e.preventDefault();
        writeClipboard(e, grid);
        // les cellules coupées sont vidées (le tableau garde sa forme)
        const tr = view.state.tr;
        const empty = view.state.schema.nodes.paragraph.create();
        for (const row of grid.slice().reverse()) {
          for (const x of row.slice().reverse()) tr.replaceWith(tr.mapping.map(x.pos + 1), tr.mapping.map(x.pos + x.node.nodeSize - 1), empty);
        }
        view.dispatch(tr);
        return true;
      },
      // avant le collage de Milkdown (qui transformerait les cellules en nouveau tableau)
      paste(view, e) {
      const data = e.clipboardData;
      if (!data) return false;
      const sel = view.state.selection;
      const anchor = sel instanceof CellSelection ? sel.$anchorCell.pos < sel.$headCell.pos ? sel.$anchorCell : sel.$headCell : sel.$from;
      const info = cellInfo(view.state, sel instanceof CellSelection ? view.state.doc.resolve(anchor.pos + 1) : anchor);
      if (!info) return false;
      // coin haut gauche de la sélection de cellules
      let { row, col } = info;
      if (sel instanceof CellSelection) {
        const g = selectedGrid(view.state);
        const first = g && g[0][0] && cellInfo(view.state, view.state.doc.resolve(g[0][0].pos + 1));
        if (first) ({ row, col } = first);
      }
      let grid = null;
      if (clip && data.getData(MIME) === clip.id) grid = clip.cells;
      else {
        const text = data.getData('text/plain');
        if (text && (text.includes('\t') || (/\n./.test(text.replace(/\r/g, '')) && sel instanceof CellSelection))) grid = parseTsv(text);
      }
      if (!grid || (grid.length === 1 && grid[0].length === 1 && !(sel instanceof CellSelection) && typeof grid[0][0] === 'string')) return false;
      e.preventDefault();
      return pasteGrid(view, info.tablePos, row, col, grid);
      },
    },
  },
}));
