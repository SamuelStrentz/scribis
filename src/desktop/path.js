// Chemins de fichiers façon Node (path), pour Windows (\) comme pour Linux (/).
let SEP = '/';
export const setSep = (s) => { SEP = s; };
export const sep = () => SEP;
const isWin = () => SEP === '\\';
const split = (p) => String(p).split(/[\\/]+/);
const rootOf = (p) => {
  const s = String(p);
  if (isWin()) {
    const m = /^([A-Za-z]:)[\\/]?|^\\\\[^\\]+\\[^\\]+\\?/.exec(s);
    return m ? m[0].replace(/\//g, '\\').replace(/^([A-Za-z]:)$/, '$1\\') : '';
  }
  return s.startsWith('/') ? '/' : '';
};
export const isAbsolute = (p) => !!rootOf(p);
export function normalize(p) {
  const root = rootOf(p);
  const rest = String(p).slice(root.length);
  const out = [];
  for (const part of split(rest)) {
    if (!part || part === '.') continue;
    if (part === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!root) out.push('..'); continue; }
    out.push(part);
  }
  return root + out.join(SEP) || (root || '.');
}
export const join = (...parts) => normalize(parts.filter((x) => x !== '' && x != null).join(SEP));
export function resolve(...parts) {
  let acc = '';
  for (const p of parts) acc = isAbsolute(p) ? p : (acc ? `${acc}${SEP}${p}` : p);
  return normalize(acc);
}
export function dirname(p) {
  const root = rootOf(p);
  const rest = String(p).slice(root.length).replace(/[\\/]+$/, '');
  const i = Math.max(rest.lastIndexOf('/'), rest.lastIndexOf('\\'));
  return i < 0 ? (root || '.') : root + rest.slice(0, i);
}
export function basename(p, ext) {
  const s = String(p).replace(/[\\/]+$/, '');
  const b = s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1);
  return ext && b.endsWith(ext) ? b.slice(0, b.length - ext.length) : b;
}
export function extname(p) {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(i) : '';
}
export function relative(from, to) {
  const ci = isWin();
  const a = split(normalize(from)).filter(Boolean);
  const b = split(normalize(to)).filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && (ci ? a[i].toLowerCase() === b[i].toLowerCase() : a[i] === b[i])) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join(SEP);
}
