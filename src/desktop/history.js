// Historique des versions : une copie à chaque enregistrement (regroupées par tranche de 5 minutes),
// 100 versions au plus par note. Notes en clair : <données de l'appli>/historique ; coffre : chiffré dans le coffre.
import * as fs from './fs.js';
import * as path from './path.js';
import * as vault from './vault.js';

const MERGE_MS = 5 * 60 * 1000;
const MAX = 100;
let base = null;
let win = false;
export const init = (dataDir, isWindows) => { base = path.join(dataDir, 'historique'); win = isWindows; };
async function key(p) {
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(win ? p.toLowerCase() : p));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
}
async function dirOf(p) {
  if (vault.isVault(p)) {
    const id = vault.histId(p);
    return id ? path.join(vault.histDir(), id) : null;
  }
  return path.join(base, await key(p));
}
async function entries(dir) {
  let names = [];
  try { names = (await fs.list(dir)).map((e) => e.name); } catch { return []; }
  return names.filter((n) => /^\d+\.(md|scrb)$/.test(n)).map((n) => ({ ts: Number(n.split('.')[0]), file: path.join(dir, n) })).sort((a, b) => b.ts - a.ts);
}

/** À appeler après chaque enregistrement ; previous = contenu qui était sur le disque avant. */
export async function record(p, content, previous) {
  const dir = await dirOf(p);
  if (!dir) return;
  await fs.mkdir(dir);
  if (!vault.isVault(p)) await fs.writeText(path.join(dir, 'chemin.txt'), p);
  const list = await entries(dir);
  const save = async (ts, text) => {
    if (vault.isVault(p)) await vault.snapshot(p, text, ts);
    else await fs.writeText(path.join(dir, `${ts}.md`), text);
  };
  // première fois : on garde aussi la version d'origine
  if (!list.length && previous != null && previous !== content) await save(Date.now() - 1000, previous);
  const now = Date.now();
  const latest = (await entries(dir))[0];
  if (latest && now - latest.ts < MERGE_MS && list.length) {
    await fs.remove(latest.file);
    await save(latest.ts, content);
  } else await save(now, content);
  const all = await entries(dir);
  for (const old of all.slice(MAX)) await fs.remove(old.file);
}
export async function list(p) {
  const dir = await dirOf(p);
  if (!dir) return [];
  const out = [];
  for (const e of await entries(dir)) {
    const st = await fs.stat(e.file);
    out.push({ id: e.ts, size: st ? st.size : 0 });
  }
  return out;
}
export async function read(p, id) {
  const dir = await dirOf(p);
  if (!dir) throw new Error('Aucun historique');
  const e = (await entries(dir)).find((x) => x.ts === Number(id));
  if (!e) throw new Error('Version introuvable');
  return vault.isVault(p) ? vault.readSnapshot(e.file) : fs.readText(e.file);
}
/** Renommage / déplacement d'une note en clair : l'historique suit. */
export async function moved(from, to) {
  if (!base || vault.isVault(from) || vault.isVault(to)) return;
  let names = [];
  try { names = (await fs.list(base)).map((e) => e.name); } catch { return; }
  const sep = path.sep();
  for (const n of names) {
    const file = path.join(base, n, 'chemin.txt');
    let p;
    try { p = await fs.readText(file); } catch { continue; }
    if (p !== from && !p.startsWith(from + sep)) continue;
    const np = to + p.slice(from.length);
    const target = path.join(base, await key(np));
    if (await fs.exists(target)) continue;
    await fs.rename(path.join(base, n), target).catch(() => {});
    await fs.writeText(path.join(target, 'chemin.txt'), np).catch(() => {});
  }
}
