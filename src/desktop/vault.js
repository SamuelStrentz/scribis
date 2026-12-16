// Espace « Privé » de la version PC : coffre chiffré rangé dans <dossier des notes>/.scribis/prive
//   coffre.json   sel + paramètres de dérivation + témoin (pour vérifier la clé)
//   index.scrb    arborescence chiffrée (noms des notes et dossiers)
//   <id>.scrb     contenu chiffré de chaque note
//   historique/   versions précédentes, chiffrées elles aussi
// AES-256-GCM, clé dérivée par PBKDF2-SHA256 (600 000 itérations), avec WebCrypto. Même format que les
// versions précédentes (Electron) et que la version Android. La clé n'est jamais écrite sur le disque.
import * as fs from './fs.js';
import * as path from './path.js';
import { stripExt } from '../doctypes.js';

const MAGIC = [83, 67, 82, 66, 49]; // 'SCRB1'
const ITER = 600000;
export const PREFIX = 'vault:';

export const isVault = (p) => typeof p === 'string' && (p === PREFIX || p.startsWith(`${PREFIX}/`));
const rel = (p) => (p === PREFIX ? '' : p.slice(PREFIX.length + 1));
const vp = (r) => (r ? `${PREFIX}/${r}` : PREFIX);
const clean = (name) => String(name).replace(/[\\/:*?"<>|]/g, '').trim();
const randHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const extOf = (n) => (/(?<!^)\.[^./]+$/.exec(n) || [''])[0];

let state = null; // { dir, key, index: { entries: [{ id, path, type }] } }

export const vaultDir = (root) => path.join(root, '.scribis', 'prive');
export const sharedDir = (root) => path.join(root, '.scribis', 'partage');

async function derive(password, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encrypt(key, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const body = out.subarray(0, out.length - 16);
  const buf = new Uint8Array(33 + body.length);
  buf.set(MAGIC, 0);
  buf.set(iv, 5);
  buf.set(out.subarray(out.length - 16), 17);
  buf.set(body, 33);
  return buf;
}
async function decrypt(key, buf) {
  if (MAGIC.some((b, i) => buf[i] !== b)) throw new Error('Fichier du coffre illisible.');
  const body = buf.subarray(33);
  const joined = new Uint8Array(body.length + 16);
  joined.set(body, 0);
  joined.set(buf.subarray(17, 33), body.length);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(5, 17) }, key, joined));
}
const decryptText = async (key, buf) => new TextDecoder().decode(await decrypt(key, buf));
const saveIndex = async () => fs.writeBytes(path.join(state.dir, 'index.scrb'), await encrypt(state.key, JSON.stringify(state.index)));

export async function status(root) {
  const dir = root && vaultDir(root);
  return {
    exists: !!dir && (await fs.exists(path.join(dir, 'coffre.json'))),
    unlocked: !!state && !!dir && state.dir === dir,
  };
}

export async function create(root, password) {
  if (!password || String(password).length < 8) throw new Error('La clé doit faire au moins 8 caractères.');
  const dir = vaultDir(root);
  if (await fs.exists(path.join(dir, 'coffre.json'))) throw new Error('Un coffre existe déjà dans ce dossier.');
  await fs.mkdir(dir);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive(password, salt, ITER);
  const meta = { v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: fs.bytesToB64(salt), check: fs.bytesToB64(await encrypt(key, 'scribis')) };
  await fs.writeText(path.join(dir, 'coffre.json'), JSON.stringify(meta, null, 2));
  state = { dir, key, index: { entries: [] } };
  await saveIndex();
  return true;
}

export async function unlock(root, password) {
  const dir = vaultDir(root);
  const meta = JSON.parse(await fs.readText(path.join(dir, 'coffre.json')));
  const key = await derive(password, fs.b64ToBytes(meta.salt), meta.iter || ITER);
  try {
    if ((await decryptText(key, fs.b64ToBytes(meta.check))) !== 'scribis') return false;
  } catch { return false; }
  let index = { entries: [] };
  try { index = JSON.parse(await decryptText(key, await fs.readBytes(path.join(dir, 'index.scrb')))); } catch { /* coffre vide */ }
  state = { dir, key, index };
  return true;
}
export function lock() { state = null; }
export const unlocked = () => !!state;
const need = () => { if (!state) throw new Error('Le coffre est verrouillé.'); return state; };

/* ---------- Arborescence ---------- */
export function tree() {
  const s = need();
  const coll = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
  const root = { type: 'dir', name: 'Privé', path: PREFIX, children: [] };
  const dirs = new Map([['', root]]);
  const ensure = (r) => {
    if (dirs.has(r)) return dirs.get(r);
    const parent = ensure(r.includes('/') ? r.slice(0, r.lastIndexOf('/')) : '');
    const node = { type: 'dir', name: r.split('/').pop(), path: vp(r), children: [] };
    parent.children.push(node);
    dirs.set(r, node);
    return node;
  };
  for (const e of [...s.index.entries].sort((a, b) => a.path.length - b.path.length)) {
    if (e.type === 'dir') ensure(e.path);
    else ensure(e.path.includes('/') ? e.path.slice(0, e.path.lastIndexOf('/')) : '').children.push({ type: 'file', name: e.path.split('/').pop(), path: vp(e.path) });
  }
  const sort = (n) => { n.children.sort((a, b) => (a.type === b.type ? coll.compare(a.name, b.name) : a.type === 'dir' ? -1 : 1)); n.children.forEach((c) => c.children && sort(c)); };
  sort(root);
  return root;
}
const find = (r) => need().index.entries.find((e) => e.path === r);
const existsRel = (r) => r === '' || !!find(r) || need().index.entries.some((e) => e.path.startsWith(`${r}/`));
function uniqueRel(dirRel, base, ext) {
  const j = (n) => (dirRel ? `${dirRel}/${n}` : n);
  let r = j(`${base}${ext}`);
  let i = 2;
  while (existsRel(r)) r = j(`${base} ${i++}${ext}`);
  return r;
}

/* ---------- Fichiers ---------- */
export async function read(p) {
  const s = need();
  const e = find(rel(p));
  if (!e || e.type !== 'file') throw new Error('ENOENT : cette note n’existe plus dans le coffre.');
  return decryptText(s.key, await fs.readBytes(path.join(s.dir, `${e.id}.scrb`)));
}
export async function write(p, content) {
  const s = need();
  const r = rel(p);
  let e = find(r);
  if (!e) {
    e = { id: randHex(12), path: r, type: 'file' };
    s.index.entries.push(e);
    await saveIndex();
  }
  await fs.writeBytes(path.join(s.dir, `${e.id}.scrb`), await encrypt(s.key, content));
  return p;
}
export async function newFile(dir, name) {
  const r = uniqueRel(rel(dir), clean(name) || 'Sans titre', '.md');
  await write(vp(r), '');
  return vp(r);
}
export async function mkdir(dir, name) {
  const s = need();
  const r = uniqueRel(rel(dir), clean(name) || 'Nouveau dossier', '');
  s.index.entries.push({ id: null, path: r, type: 'dir' });
  await saveIndex();
  return vp(r);
}
function repath(r, to) {
  for (const e of need().index.entries) {
    if (e.path === r) e.path = to;
    else if (e.path.startsWith(`${r}/`)) e.path = to + e.path.slice(r.length);
  }
}
export async function rename(from, newName) {
  const r = rel(from);
  const e = find(r);
  let name = clean(newName);
  if (!name) throw new Error('Nom vide');
  if (e && e.type === 'file' && !extOf(name)) name += extOf(r) || '.md';
  const parent = r.includes('/') ? r.slice(0, r.lastIndexOf('/')) : '';
  const to = parent ? `${parent}/${name}` : name;
  if (to === r) return from;
  if (existsRel(to) && to.toLowerCase() !== r.toLowerCase()) throw new Error(`« ${name} » existe déjà dans ce dossier.`);
  repath(r, to);
  await saveIndex();
  return vp(to);
}
export async function move(from, destDir) {
  const r = rel(from);
  const d = rel(destDir);
  if (d === r || d.startsWith(`${r}/`)) throw new Error('Impossible de déplacer un dossier dans lui-même.');
  const name = r.split('/').pop();
  const to = d ? `${d}/${name}` : name;
  if (to === r) return from;
  if (existsRel(to)) throw new Error(`« ${name} » existe déjà dans ce dossier.`);
  repath(r, to);
  await saveIndex();
  return vp(to);
}
export async function remove(p) {
  const s = need();
  const r = rel(p);
  const gone = s.index.entries.filter((e) => e.path === r || e.path.startsWith(`${r}/`));
  s.index.entries = s.index.entries.filter((e) => !gone.includes(e));
  await saveIndex();
  for (const e of gone) {
    if (!e.id) continue;
    await fs.remove(path.join(s.dir, `${e.id}.scrb`));
    await fs.remove(path.join(s.dir, 'historique', e.id));
  }
  return true;
}
/** Toutes les notes sous un chemin du coffre : [{ rel relatif au chemin, content }] */
async function collect(p) {
  const r = rel(p);
  const out = [];
  const e = find(r);
  if (e && e.type === 'file') return [{ rel: '', name: r.split('/').pop(), content: await read(p), dir: false }];
  for (const x of need().index.entries) {
    if (!x.path.startsWith(r ? `${r}/` : '')) continue;
    const sub = r ? x.path.slice(r.length + 1) : x.path;
    if (x.type === 'dir') out.push({ rel: sub, dir: true });
    else out.push({ rel: sub, dir: false, content: await read(vp(x.path)) });
  }
  return out;
}
export async function copyInside(from, destDir) {
  const r = rel(from);
  const name = r.split('/').pop();
  const e = find(r);
  const ext = e && e.type === 'file' ? extOf(name) : '';
  const stem = name.slice(0, name.length - ext.length);
  const d = rel(destDir);
  const target = existsRel(d ? `${d}/${name}` : name) ? uniqueRel(d, `${stem} copie`, ext) : (d ? `${d}/${name}` : name);
  const items = await collect(from);
  if (e && e.type === 'file') { await write(vp(target), items[0].content); return vp(target); }
  need().index.entries.push({ id: null, path: target, type: 'dir' });
  for (const it of items) {
    if (it.dir) need().index.entries.push({ id: null, path: `${target}/${it.rel}`, type: 'dir' });
    else await write(vp(`${target}/${it.rel}`), it.content);
  }
  await saveIndex();
  return vp(target);
}

/* ---------- Passage d'un espace à l'autre ---------- */
const IMG_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
/** Les images liées sont intégrées à la note (sinon elles resteraient en clair à côté). */
async function embedImages(md, dir) {
  const out = [];
  let last = 0;
  const re = /(!\[[^\]]*\]\()(<?)([^)\s>]+)(>?)/g;
  let m;
  while ((m = re.exec(md))) {
    out.push(md.slice(last, m.index));
    last = m.index + m[0].length;
    let url = m[3];
    if (/^([a-z][a-z0-9+.-]*:|#)/i.test(url) && !/^[A-Za-z]:[\\/]/.test(url)) { out.push(m[0]); continue; }
    try { url = decodeURI(url); } catch { /* tel quel */ }
    const abs = path.isAbsolute(url) ? url : path.resolve(dir, url);
    const mime = IMG_MIME[path.extname(abs).toLowerCase()];
    try {
      if (!mime) throw new Error('type');
      out.push(`${m[1]}${m[2]}data:${mime};base64,${await fs.readB64(abs)}${m[4]}`);
    } catch { out.push(m[0]); }
  }
  out.push(md.slice(last));
  return out.join('');
}
/** Fichier ou dossier en clair -> coffre. remove=true pour un déplacement (le clair est effacé). */
export async function importPlain(from, destDir, { remove: del, isMarkdownPath }) {
  need();
  const st = await fs.stat(from);
  const name = clean(path.basename(from));
  const d = rel(destDir);
  const files = [];
  if (st.isFile) files.push({ abs: from, rel: '' });
  else {
    const walk = async (dir, r) => {
      for (const ent of await fs.list(dir)) {
        if (ent.name.startsWith('.')) continue;
        const abs = path.join(dir, ent.name);
        const sub = r ? `${r}/${ent.name}` : ent.name;
        if (ent.isDir) { if (ent.name !== 'assets') { files.push({ dir: true, rel: sub }); await walk(abs, sub); } } else if (isMarkdownPath(ent.name)) files.push({ abs, rel: sub });
      }
    };
    await walk(from, '');
  }
  const target = st.isFile ? uniqueRel(d, name.replace(/\.[^.]+$/, ''), extOf(name) || '.md') : uniqueRel(d, name, '');
  if (!st.isFile) need().index.entries.push({ id: null, path: target, type: 'dir' });
  for (const f of files) {
    const r = f.rel ? `${target}/${f.rel}` : target;
    if (f.dir) { need().index.entries.push({ id: null, path: r, type: 'dir' }); continue; }
    const md = await fs.readText(f.abs);
    // images intégrées seulement pour les notes Markdown (un XML reste tel quel)
    await write(vp(r), /\.(md|markdown|mdown|mkd|txt)$/i.test(f.abs) ? await embedImages(md, path.dirname(f.abs)) : md);
  }
  await saveIndex();
  if (del) await fs.remove(from);
  return vp(target);
}
/** Coffre -> dossier en clair. remove=true pour un déplacement. */
export async function exportPlain(from, destDir, { remove: del, uniquePath }) {
  const r = rel(from);
  const e = find(r);
  const name = r.split('/').pop();
  const items = await collect(from);
  let to;
  if (e && e.type === 'file') {
    const ext = extOf(name);
    to = await uniquePath(destDir, name.slice(0, name.length - ext.length), ext);
    await fs.writeText(to, items[0].content);
  } else {
    to = await uniquePath(destDir, name, '');
    await fs.mkdir(to);
    for (const it of items) {
      const abs = path.join(to, ...it.rel.split('/'));
      if (it.dir) await fs.mkdir(abs);
      else await fs.writeText(abs, it.content);
    }
  }
  if (del) await remove(from);
  return to;
}

/* ---------- Historique chiffré ---------- */
export const histDir = () => path.join(need().dir, 'historique');
export function histId(p) {
  const e = find(rel(p));
  return e && e.id;
}
export async function snapshot(p, content, ts = Date.now()) {
  const id = histId(p);
  if (!id) return;
  await fs.writeBytes(path.join(histDir(), id, `${ts}.scrb`), await encrypt(need().key, content));
}
export async function readSnapshot(file) { return decryptText(need().key, await fs.readBytes(file)); }

/** Recherche dans les notes du coffre (déverrouillé) */
export async function search() {
  if (!state) return [];
  const out = [];
  for (const e of state.index.entries) {
    if (e.type !== 'file') continue;
    let text;
    try { text = await read(vp(e.path)); } catch { continue; }
    out.push({ path: vp(e.path), text, name: stripExt(e.path.split('/').pop()), rel: `Privé${e.path.includes('/') ? `/${e.path.slice(0, e.path.lastIndexOf('/'))}` : ''}` });
  }
  return out;
}

/* ---------- Synchronisation ---------- */
export async function reloadIndex(dir) {
  if (!state || state.dir !== dir) return;
  try { state.index = JSON.parse(await decryptText(state.key, await fs.readBytes(path.join(dir, 'index.scrb')))); } catch { /* garde l'index en mémoire */ }
}
export async function mergeIndex(remoteBytes) {
  const s = need();
  const remote = JSON.parse(await decryptText(s.key, remoteBytes));
  const ids = new Set(s.index.entries.filter((e) => e.id).map((e) => e.id));
  const paths = new Set(s.index.entries.map((e) => e.path));
  for (const e of remote.entries || []) {
    if (e.id ? ids.has(e.id) : paths.has(e.path)) continue;
    let p = e.path;
    let i = 2;
    while (paths.has(p)) p = e.path.replace(/(\.[^./]+)?$/, (ext) => ` (${i++})${ext}`);
    s.index.entries.push({ ...e, path: p });
    paths.add(p);
  }
  await saveIndex();
}
export async function conflictNote(id, remoteBytes, device) {
  const s = need();
  const file = path.join(s.dir, `${id}.scrb`);
  const local = await fs.readBytes(file);
  const e = s.index.entries.find((x) => x.id === id);
  if (e) {
    const newId = randHex(12);
    await fs.writeBytes(path.join(s.dir, `${newId}.scrb`), local);
    const d = new Date().toISOString().slice(0, 10);
    const ext = extOf(e.path);
    s.index.entries.push({ id: newId, path: `${e.path.slice(0, e.path.length - ext.length)} (conflit ${device} ${d})${ext}`, type: 'file' });
    await saveIndex();
  }
  await fs.writeBytes(file, remoteBytes);
}
