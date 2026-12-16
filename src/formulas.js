// Formules de tableau façon Excel : une cellule qui commence par « = » est calculée.
//   Références : A1 (colonne A, ligne 1 = en-tête), plages A2:A10, colonne entière B:B
//   (sans l'en-tête ni la cellule de la formule), ligne entière 3:3.
//   Opérateurs : + - * / ^ %  & (concaténation)  = <> < > <= >=
//   Fonctions : SOMME, MOYENNE, MIN, MAX, NB, NBVAL, NB.SI, SOMME.SI, PRODUIT, ARRONDI, ABS, SI, ET, OU, NON
//   (les noms anglais SUM, AVERAGE, COUNT… marchent aussi). Séparateur d'arguments « ; » (ou « , »).

export const colName = (i) => {
  let s = '';
  let n = i + 1;
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
};
const colIndex = (letters) => [...letters.toUpperCase()].reduce((a, c) => a * 26 + (c.charCodeAt(0) - 64), 0) - 1;
export const isFormula = (text) => /^\s*=/.test(text || '');
export const isTotalRow = (cells) => cells.length > 0 && /^\s*total\s*$/i.test(cells[0] || '');

class FxError { constructor(code) { this.code = code; } }
const err = (code) => { throw new FxError(code); };

/* ---------- Valeur d'une cellule de texte ---------- */
const NUM_RE = /^\s*([-+])?\s*([$€])?\s*([\d\s  ]*\d(?:[.,]\d+)?)\s*([€$%])?\s*$/;
export function parseNumber(text) {
  const m = NUM_RE.exec(text || '');
  if (!m) return null;
  let v = Number(m[3].replace(/[\s  ]/g, '').replace(',', '.'));
  if (Number.isNaN(v)) return null;
  if (m[1] === '-') v = -v;
  const unit = m[2] || m[4] || '';
  if (unit === '%') v /= 100;
  return { v, unit: unit === '%' ? '' : unit };
}

/* ---------- Analyse ---------- */
function tokenize(src) {
  const out = [];
  let i = 0;
  const s = src;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    let m;
    const rest = s.slice(i);
    if ((m = /^"((?:[^"]|"")*)"/.exec(rest))) { out.push({ t: 'str', v: m[1].replace(/""/g, '"') }); i += m[0].length; continue; }
    // cellule d'un tableau d'une autre note : [fichier;table;n;B2] ou une plage [fichier;table;n;B2:B5]
    if ((m = XREF_RE.exec(rest))) {
      const addr = m[4].trim();
      const r = /^\$?([A-Za-z]{1,3})\$?(\d+)(?:\s*:\s*\$?([A-Za-z]{1,3})\$?(\d+))?$/.exec(addr);
      if (!r) err('#REF!');
      out.push({ t: 'xref', file: m[1].trim(), n: +m[3], c1: colIndex(r[1]), r1: +r[2] - 1, c2: r[3] ? colIndex(r[3]) : null, r2: r[4] ? +r[4] - 1 : null });
      i += m[0].length;
      continue;
    }
    if ((m = /^\$?([A-Za-z]{1,3})\$?(\d+)?\s*:\s*\$?([A-Za-z]{1,3})\$?(\d+)?(?![A-Za-z(.])/.exec(rest)) && (m[2] == null) === (m[4] == null)) {
      out.push({ t: 'range', c1: colIndex(m[1]), r1: m[2] ? +m[2] - 1 : null, c2: colIndex(m[3]), r2: m[4] ? +m[4] - 1 : null }); i += m[0].length; continue;
    }
    if ((m = /^(\d+)\s*:\s*(\d+)(?![\d.,])/.exec(rest)) && (out.length === 0 || ['(', 'sep', 'op'].includes(out[out.length - 1].t))) {
      out.push({ t: 'range', c1: null, r1: +m[1] - 1, c2: null, r2: +m[2] - 1 }); i += m[0].length; continue;
    }
    if ((m = /^\$?([A-Za-z]{1,3})\$?(\d+)(?![A-Za-z\d(.])/.exec(rest))) { out.push({ t: 'ref', c: colIndex(m[1]), r: +m[2] - 1 }); i += m[0].length; continue; }
    if ((m = /^\d+(?:[.,]\d+)?/.exec(rest))) { out.push({ t: 'num', v: Number(m[0].replace(',', '.')) }); i += m[0].length; continue; }
    if ((m = /^([A-Za-zÀ-ÿ_][\w.À-ÿ]*)\s*\(/.exec(rest))) { out.push({ t: 'fn', v: m[1].toUpperCase() }); i += m[0].length; continue; }
    if ((m = /^(VRAI|FAUX|TRUE|FALSE)(?![\w(])/i.exec(rest))) { out.push({ t: 'bool', v: /^(VRAI|TRUE)$/i.test(m[1]) }); i += m[0].length; continue; }
    if ((m = /^(<=|>=|<>|[-+*/^&=<>%])/.exec(rest))) { out.push({ t: 'op', v: m[1] }); i += m[0].length; continue; }
    if (c === '(' || c === ')') { out.push({ t: c }); i++; continue; }
    if (c === ';' || c === ',') { out.push({ t: 'sep' }); i++; continue; }
    err('#NOM?');
  }
  return out;
}

const XREF_RE = /^\[\s*([^;\]]+?)\s*;\s*(table|tableau)\s*;\s*(\d+)\s*;\s*([^\]]+)\]/i;

function parse(tokens) {
  let i = 0;
  const peek = () => tokens[i];
  const take = () => tokens[i++];
  const isOp = (...v) => peek() && peek().t === 'op' && v.includes(peek().v);
  function expr() { return comparison(); }
  function comparison() {
    let a = concat();
    while (isOp('=', '<>', '<', '>', '<=', '>=')) { const op = take().v; a = { k: 'bin', op, a, b: concat() }; }
    return a;
  }
  function concat() {
    let a = additive();
    while (isOp('&')) { take(); a = { k: 'bin', op: '&', a, b: additive() }; }
    return a;
  }
  function additive() {
    let a = term();
    while (isOp('+', '-')) { const op = take().v; a = { k: 'bin', op, a, b: term() }; }
    return a;
  }
  function term() {
    let a = power();
    while (isOp('*', '/')) { const op = take().v; a = { k: 'bin', op, a, b: power() }; }
    return a;
  }
  function power() {
    let a = unary();
    while (isOp('^')) { take(); a = { k: 'bin', op: '^', a, b: unary() }; }
    return a;
  }
  function unary() {
    if (isOp('-')) { take(); return { k: 'neg', a: unary() }; }
    if (isOp('+')) { take(); return unary(); }
    let a = primary();
    while (isOp('%')) { take(); a = { k: 'pct', a }; }
    return a;
  }
  function primary() {
    const t = take();
    if (!t) err('#ERREUR!');
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'str') return { k: 'str', v: t.v };
    if (t.t === 'bool') return { k: 'bool', v: t.v };
    if (t.t === 'ref') return { k: 'ref', c: t.c, r: t.r };
    if (t.t === 'range') return { k: 'range', ...t };
    if (t.t === 'xref') return { k: 'xref', ...t };
    if (t.t === '(') { const e = expr(); if (!peek() || peek().t !== ')') err('#ERREUR!'); take(); return e; }
    if (t.t === 'fn') {
      const args = [];
      if (peek() && peek().t === ')') { take(); return { k: 'fn', name: t.v, args }; }
      for (;;) {
        args.push(expr());
        const n = take();
        if (!n) err('#ERREUR!');
        if (n.t === ')') break;
        if (n.t !== 'sep') err('#ERREUR!');
      }
      return { k: 'fn', name: t.v, args };
    }
    return err('#ERREUR!');
  }
  const e = expr();
  if (i < tokens.length) err('#ERREUR!');
  return e;
}

/* ---------- Évaluation ---------- */
const ALIAS = {
  SUM: 'SOMME', AVERAGE: 'MOYENNE', COUNT: 'NB', COUNTA: 'NBVAL', COUNTIF: 'NB.SI', SUMIF: 'SOMME.SI',
  PRODUCT: 'PRODUIT', ROUND: 'ARRONDI', IF: 'SI', AND: 'ET', OR: 'OU', NOT: 'NON', MOY: 'MOYENNE',
};

/**
 * Calcule toutes les formules d'un tableau.
 * @param {string[][]} grid  texte des cellules, ligne 0 = en-tête
 * @returns {Map<string, {value, display, error}>}  clé « r,c »
 */
export function evaluateGrid(grid, opts = {}) {
  const { ext = null, depth = 0 } = opts;
  const results = new Map();
  const visiting = new Set();
  const rows = grid.length;
  const cols = Math.max(0, ...grid.map((r) => r.length));

  function cellValue(r, c, units) {
    if (r < 0 || c < 0 || r >= rows || c >= cols) err('#REF!');
    const text = (grid[r] && grid[r][c]) ?? '';
    if (isFormula(text)) {
      const res = compute(r, c);
      if (res.error) err(res.error);
      if (res.unit) units.add(res.unit);
      return res.value;
    }
    const n = parseNumber(text);
    if (n) { if (n.unit) units.add(n.unit); return n.v; }
    const t = text.trim();
    if (/^(vrai|true|☑)$/i.test(t)) return true;
    if (/^(faux|false|☐)$/i.test(t)) return false;
    return t === '' ? null : t;
  }

  function rangeValues(node, self, units) {
    const out = [];
    let { c1, c2, r1, r2 } = node;
    const whole = r1 == null || c1 == null;
    if (c1 == null) { c1 = 0; c2 = cols - 1; }
    if (r1 == null) { r1 = 1; r2 = rows - 1; } // colonne entière : sans l'en-tête
    if (c1 > c2) [c1, c2] = [c2, c1];
    if (r1 > r2) [r1, r2] = [r2, r1];
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        if (whole && r === self[0] && c === self[1]) continue; // la formule ne se compte pas elle-même
        if (r >= rows || c >= cols) { if (!whole) err('#REF!'); continue; }
        out.push(cellValue(r, c, units));
      }
    }
    return out;
  }

  const num = (v) => {
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v == null || v === '') return 0;
    const n = parseNumber(String(v));
    if (n) return n.v;
    return err('#VALEUR!');
  };
  const truthy = (v) => (typeof v === 'boolean' ? v : typeof v === 'number' ? v !== 0 : !!v && !/^(faux|false)$/i.test(String(v)));
  /** Valeurs d'une cellule ou d'une plage d'un tableau d'une autre note */
  function xrefValues(node) {
    if (!ext || depth > 4) err('#REF!');
    const g = ext(node.file, node.n);
    if (g === undefined) err('#ATTENTE');
    if (!g) err('#REF!');
    const sub = evaluateGrid(g, { ext, depth: depth + 1 });
    const one = (r, c) => {
      if (r < 0 || c < 0 || r >= g.length || c >= (g[r] || []).length) err('#REF!');
      const text = g[r][c] ?? '';
      if (isFormula(text)) { const res = sub.get(`${r},${c}`) || {}; if (res.error) err(res.error); return res.value; }
      const n = parseNumber(text);
      if (n) return n.v;
      const t = text.trim();
      return t === '' ? null : t;
    };
    if (node.c2 == null) return [one(node.r1, node.c1)];
    const out = [];
    for (let r = Math.min(node.r1, node.r2); r <= Math.max(node.r1, node.r2); r++) {
      for (let c = Math.min(node.c1, node.c2); c <= Math.max(node.c1, node.c2); c++) out.push(one(r, c));
    }
    return out;
  }
  const flat = (args, self, units) => args.flatMap((a) => (a.k === 'range' ? rangeValues(a, self, units) : a.k === 'xref' ? xrefValues(a) : [ev(a, self, units)]));
  const numbers = (vals) => vals.filter((v) => typeof v === 'number');

  function matches(v, crit) {
    let op = '=';
    let target = crit;
    if (typeof crit === 'string') {
      const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(crit);
      op = m[1] || '=';
      target = m[2];
      const n = parseNumber(target);
      if (n) target = n.v;
    }
    if (typeof target === 'number') {
      const x = typeof v === 'number' ? v : (parseNumber(String(v ?? '')) || {}).v;
      if (x == null) return op === '<>';
      return { '=': x === target, '<>': x !== target, '<': x < target, '>': x > target, '<=': x <= target, '>=': x >= target }[op];
    }
    if (typeof target === 'boolean') return (op === '<>') !== (truthy(v) === target && typeof v === 'boolean');
    const a = String(v ?? '').trim().toLowerCase();
    const b = String(target ?? '').trim().toLowerCase();
    return op === '<>' ? a !== b : a === b;
  }

  function call(name, args, self, units) {
    const n = ALIAS[name] || name;
    const vals = () => flat(args, self, units);
    switch (n) {
      case 'SOMME': return numbers(vals()).reduce((a, b) => a + b, 0);
      case 'MOYENNE': { const v = numbers(vals()); if (!v.length) err('#DIV/0!'); return v.reduce((a, b) => a + b, 0) / v.length; }
      case 'MIN': { const v = numbers(vals()); return v.length ? Math.min(...v) : 0; }
      case 'MAX': { const v = numbers(vals()); return v.length ? Math.max(...v) : 0; }
      case 'PRODUIT': return numbers(vals()).reduce((a, b) => a * b, 1);
      case 'NB': return numbers(vals()).length;
      case 'NBVAL': return vals().filter((v) => v != null && v !== '').length;
      case 'NB.SI': {
        if (args.length !== 2) err('#ERREUR!');
        const range = flat([args[0]], self, new Set());
        const crit = ev(args[1], self, units);
        return range.filter((v) => matches(v, crit)).length;
      }
      case 'SOMME.SI': {
        if (args.length < 2) err('#ERREUR!');
        const range = flat([args[0]], self, new Set());
        const crit = ev(args[1], self, units);
        const sums = args[2] ? flat([args[2]], self, units) : flat([args[0]], self, units);
        return range.reduce((acc, v, i) => (matches(v, crit) && typeof sums[i] === 'number' ? acc + sums[i] : acc), 0);
      }
      case 'ARRONDI': { const x = num(ev(args[0], self, units)); const d = args[1] ? num(ev(args[1], self, units)) : 0; const f = 10 ** d; return Math.round(x * f) / f; }
      case 'ABS': return Math.abs(num(ev(args[0], self, units)));
      case 'SI': return truthy(ev(args[0], self, units)) ? (args[1] ? ev(args[1], self, units) : true) : (args[2] ? ev(args[2], self, units) : false);
      case 'ET': return vals().every(truthy);
      case 'OU': return vals().some(truthy);
      case 'NON': return !truthy(ev(args[0], self, units));
      default: return err('#NOM?');
    }
  }

  function ev(node, self, units) {
    switch (node.k) {
      case 'num': case 'str': case 'bool': return node.v;
      case 'ref': return cellValue(node.r, node.c, units);
      case 'range': { const v = rangeValues(node, self, units); return v.length === 1 ? v[0] : err('#VALEUR!'); }
      case 'xref': { const v = xrefValues(node); return v.length === 1 ? v[0] : err('#VALEUR!'); }
      case 'neg': return -num(ev(node.a, self, units));
      case 'pct': return num(ev(node.a, self, units)) / 100;
      case 'fn': return call(node.name, node.args, self, units);
      case 'bin': {
        const a = ev(node.a, self, units);
        const b = ev(node.b, self, units);
        switch (node.op) {
          case '+': return num(a) + num(b);
          case '-': return num(a) - num(b);
          case '*': return num(a) * num(b);
          case '/': if (num(b) === 0) err('#DIV/0!'); return num(a) / num(b);
          case '^': return num(a) ** num(b);
          case '&': return `${display(a)}${display(b)}`;
          default: {
            const both = typeof a === 'number' || typeof b === 'number';
            const x = both ? num(a) : String(a ?? '').toLowerCase();
            const y = both ? num(b) : String(b ?? '').toLowerCase();
            return { '=': x === y, '<>': x !== y, '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y }[node.op];
          }
        }
      }
      default: return err('#ERREUR!');
    }
  }

  function compute(r, c) {
    const key = `${r},${c}`;
    if (results.has(key)) return results.get(key);
    if (visiting.has(key)) err('#CYCLE!');
    visiting.add(key);
    let res;
    const units = new Set();
    try {
      const src = grid[r][c].replace(/^\s*=/, '');
      const value = ev(parse(tokenize(src)), [r, c], units);
      if (typeof value === 'number' && !Number.isFinite(value)) err('#DIV/0!');
      const unit = typeof value === 'number' && units.size === 1 ? [...units][0] : '';
      res = { value, unit, display: display(value, unit) };
    } catch (e) {
      if (!(e instanceof FxError)) throw e;
      res = { error: e.code, display: e.code === '#ATTENTE' ? '…' : e.code };
    }
    visiting.delete(key);
    results.set(key, res);
    return res;
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < (grid[r] || []).length; c++) {
      if (isFormula(grid[r][c])) {
        try { compute(r, c); } catch (e) { if (e instanceof FxError) results.set(`${r},${c}`, { error: e.code, display: e.code === '#ATTENTE' ? '…' : e.code }); else throw e; }
      }
    }
  }
  return results;
}

const NF = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
export function display(v, unit = '') {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'VRAI' : 'FAUX';
  if (typeof v === 'number') return unit === '$' ? `${NF.format(v)} $` : unit ? `${NF.format(v)} ${unit}` : NF.format(v);
  return String(v);
}

/** Références citées par une formule (pour les surligner pendant la saisie). */
export function referencedCells(text, rows, cols, self) {
  const cells = [];
  let tokens;
  try { tokens = tokenize(text.replace(/^\s*=/, '')); } catch { return cells; }
  for (const t of tokens) {
    if (t.t === 'ref') cells.push([t.r, t.c]);
    if (t.t === 'range') {
      const c1 = t.c1 ?? 0; const c2 = t.c2 ?? cols - 1;
      const r1 = t.r1 ?? 1; const r2 = t.r2 ?? rows - 1;
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
        for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) if (!(self && r === self[0] && c === self[1])) cells.push([r, c]);
      }
    }
  }
  return cells;
}
