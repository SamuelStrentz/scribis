// Références entre notes : une formule de tableau peut lire la cellule d'un tableau d'une autre note,
// =[a;table;1;B2] (note « a » du même dossier, 1er tableau, cellule B2). Les tableaux des autres notes
// sont lus en arrière-plan et gardés quelques secondes ; l'affichage se met à jour dès qu'ils arrivent.
let host = null; // { dir: () => dossier de la note ouverte, read: async (chemin) => texte, sep: '/' ou '\\' }
const cache = new Map(); // chemin -> { at, grids, loading }
const listeners = new Set();
const TTL = 4000;

/** Branchement de l'appli (PC ou téléphone) */
export function setXrefHost(h) { host = h; cache.clear(); }
/** Appelé quand un tableau lu en arrière-plan est arrivé ou a changé */
export function onXrefLoaded(fn) { listeners.add(fn); return () => listeners.delete(fn); }

const EXT = /\.(md|markdown|mdown|mkd|txt)$/i;
function pathFor(file) {
  if (!host) return null;
  const dir = host.dir();
  if (!dir) return null;
  const sep = host.sep || '/';
  let f = file.replace(/[\\/]/g, sep);
  if (!EXT.test(f)) f += '.md';
  return /^([A-Za-z]:[\\/]|\/|vault:)/.test(f) ? f : `${dir}${sep}${f}`;
}

/** Résolveur pour evaluateGrid : grille du n-ième tableau, undefined si en cours de lecture, null si introuvable */
export function resolveTable(file, n) {
  const p = pathFor(file);
  if (!p) return null;
  const e = cache.get(p);
  const now = Date.now();
  if (!e || (now - e.at > TTL && !e.loading)) load(p, e);
  if (!e) return undefined;
  if (!e.grids) return null;
  return e.grids[n - 1] || null;
}

async function load(p, prev) {
  const entry = prev || { at: 0, grids: undefined, loading: false };
  entry.loading = true;
  cache.set(p, entry);
  let grids = null;
  try { grids = parseTables(await host.read(p)); } catch { grids = null; }
  const changed = JSON.stringify(grids) !== JSON.stringify(entry.grids);
  entry.grids = grids;
  entry.at = Date.now();
  entry.loading = false;
  if (changed) for (const fn of listeners) fn();
}

/* ---------- Tableaux d'un texte Markdown ---------- */
const splitRow = (line) => {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
    if (s[i] === '|') { cells.push(cur); cur = ''; continue; }
    cur += s[i];
  }
  cells.push(cur);
  return cells.map(plain);
};
// texte de la cellule tel qu'il s'affiche (sans les marques de mise en forme)
const plain = (s) => s.trim()
  .replace(/<input[^>]*\bchecked\b[^>]*>/gi, '☑')
  .replace(/<input[^>]*>/gi, '☐')
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<[^>]+>/g, '')
  .replace(/(\*\*|__|~~|==)(.+?)\1/g, '$2')
  .replace(/(^|[^\w*])[*_](?!\s)(.+?)[*_](?![\w*])/g, '$1$2')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .trim();
const SEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

export function parseTables(md) {
  if (md == null) return null;
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const grids = [];
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    if (l.includes('|') && i + 1 < lines.length && SEP.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      const grid = [splitRow(l)];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) { grid.push(splitRow(lines[i])); i++; }
      i--;
      grids.push(grid);
    }
  }
  return grids;
}
