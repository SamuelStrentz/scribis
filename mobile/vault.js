// Espace « Privé » sur Android : même coffre que sur PC (<dossier>/.scribis/prive), lu et écrit avec WebCrypto.
// Format identique : 'SCRB1' + iv (12) + tag (16) + texte chiffré, AES-256-GCM, clé PBKDF2-SHA256.
// La clé reste en mémoire tant que le coffre est ouvert ; elle n'est jamais écrite.
import * as fs from './fs.js';

const MAGIC = [83, 67, 82, 66, 49]; // SCRB1
const ITER = 600000;
export const PREFIX = 'vault:';
export const isVault = (p) => typeof p === 'string' && (p === PREFIX || p.startsWith(`${PREFIX}/`));
const rel = (p) => (p === PREFIX ? '' : p.slice(PREFIX.length + 1));
const vp = (r) => (r ? `${PREFIX}/${r}` : PREFIX);
const clean = (name) => String(name).replace(/[\\/:*?"<>|]/g, '').trim();
const extOf = (n) => (/\.[^./]+$/.exec(n) || [''])[0];

let state = null; // { dir, key: CryptoKey, index: { entries } }

const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const randHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function derive(password, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encrypt(key, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain)); // texte chiffré + tag
  const body = out.subarray(0, out.length - 16);
  const tag = out.subarray(out.length - 16);
  const buf = new Uint8Array(5 + 12 + 16 + body.length);
  buf.set(MAGIC, 0); buf.set(iv, 5); buf.set(tag, 17); buf.set(body, 33);
  return buf;
}
async function decrypt(key, buf) {
  if (MAGIC.some((b, i) => buf[i] !== b)) throw new Error('Fichier du coffre illisible.');
  const iv = buf.subarray(5, 17);
  const tag = buf.subarray(17, 33);
  const body = buf.subarray(33);
  const joined = new Uint8Array(body.length + 16);
  joined.set(body, 0); joined.set(tag, body.length);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, joined));
}
const decryptText = async (key, buf) => new TextDecoder().decode(await decrypt(key, buf));
const readBytes = async (p) => b64ToBytes(await fs.readBase64(p));
async function writeBytes(p, bytes) {
  const tmp = `${p}.scribis-tmp`;
  await fs.writeBase64(tmp, bytesToB64(bytes));
  await fs.rename(tmp, p).catch(async () => { await fs.writeBase64(p, bytesToB64(bytes)); await fs.remove(tmp).catch(() => {}); });
}

export const vaultDir = (root) => fs.join(root, '.scribis/prive');
const saveIndex = async () => writeBytes(fs.join(state.dir, 'index.scrb'), await encrypt(state.key, JSON.stringify(state.index)));

export async function status(root) {
  const dir = vaultDir(root);
  return { exists: await fs.exists(fs.join(dir, 'coffre.json')), unlocked: !!state && state.dir === dir };
}
export async function create(root, password) {
  if (!password || String(password).length < 8) throw new Error('La clé doit faire au moins 8 caractères.');
  const dir = vaultDir(root);
  if (await fs.exists(fs.join(dir, 'coffre.json'))) throw new Error('Un coffre existe déjà dans ce dossier.');
  await fs.mkdir(dir).catch(() => {});
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive(password, salt, ITER);
  const meta = { v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: bytesToB64(salt), check: bytesToB64(await encrypt(key, 'scribis')) };
  await fs.writeText(fs.join(dir, 'coffre.json'), JSON.stringify(meta, null, 2));
  state = { dir, key, index: { entries: [] } };
  await saveIndex();
  return true;
}
export async function unlock(root, password) {
  const dir = vaultDir(root);
  const meta = JSON.parse(await fs.readText(fs.join(dir, 'coffre.json')));
  const key = await derive(password, b64ToBytes(meta.salt), meta.iter || ITER);
  try { if ((await decryptText(key, b64ToBytes(meta.check))) !== 'scribis') return false; } catch { return false; }
  let index = { entries: [] };
  try { index = JSON.parse(await decryptText(key, await readBytes(fs.join(dir, 'index.scrb')))); } catch { /* coffre vide */ }
  state = { dir, key, index };
  return true;
}
export function lock() { state = null; }
export const unlocked = () => !!state;
const need = () => { if (!state) throw new Error('Le coffre est verrouillé.'); return state; };
/** L'index a été remplacé par la synchronisation : on le relit. */
export async function reloadIndex() {
  if (!state) return;
  try { state.index = JSON.parse(await decryptText(state.key, await readBytes(fs.join(state.dir, 'index.scrb')))); } catch { /* garde l'index en mémoire */ }
}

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
export const exists = (p) => existsRel(rel(p));
function uniqueRel(dirRel, base, ext) {
  const j = (n) => (dirRel ? `${dirRel}/${n}` : n);
  let r = j(`${base}${ext}`);
  let i = 2;
  while (existsRel(r)) r = j(`${base} ${i++}${ext}`);
  return r;
}
export async function read(p) {
  const s = need();
  const e = find(rel(p));
  if (!e || e.type !== 'file') throw new Error('Cette note n’existe plus dans le coffre.');
  return decryptText(s.key, await readBytes(fs.join(s.dir, `${e.id}.scrb`)));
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
  await writeBytes(fs.join(s.dir, `${e.id}.scrb`), await encrypt(s.key, content));
  return p;
}
export async function newFile(dir, name, content = '') {
  const r = uniqueRel(rel(dir), clean(name) || 'Sans titre', '.md');
  await write(vp(r), content);
  return vp(r);
}
export async function mkdir(dir, name) {
  const r = uniqueRel(rel(dir), clean(name) || 'Nouveau dossier', '');
  need().index.entries.push({ id: null, path: r, type: 'dir' });
  await saveIndex();
  return vp(r);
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
  for (const x of need().index.entries) {
    if (x.path === r) x.path = to;
    else if (x.path.startsWith(`${r}/`)) x.path = to + x.path.slice(r.length);
  }
  await saveIndex();
  return vp(to);
}
export async function remove(p) {
  const s = need();
  const r = rel(p);
  const gone = s.index.entries.filter((e) => e.path === r || e.path.startsWith(`${r}/`));
  s.index.entries = s.index.entries.filter((e) => !gone.includes(e));
  await saveIndex();
  for (const e of gone) if (e.id) await fs.remove(fs.join(s.dir, `${e.id}.scrb`)).catch(() => {});
  return true;
}
export async function search() {
  if (!state) return [];
  const out = [];
  for (const e of state.index.entries) {
    if (e.type !== 'file') continue;
    let text;
    try { text = await read(vp(e.path)); } catch { continue; }
    out.push({ path: vp(e.path), text, name: e.path.split('/').pop().replace(/\.(md|markdown|mdown|mkd|txt)$/i, '') });
  }
  return out;
}

/* ---------- Conflits de synchronisation (comme sur PC) ---------- */
export async function mergeIndex(remoteB64) {
  const s = need();
  const remote = JSON.parse(await decryptText(s.key, b64ToBytes(remoteB64)));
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
export async function conflictNote(id, remoteB64, device) {
  const s = need();
  const file = fs.join(s.dir, `${id}.scrb`);
  const local = await fs.readBase64(file);
  const e = s.index.entries.find((x) => x.id === id);
  if (e) {
    const newId = randHex(12);
    await fs.writeBase64(fs.join(s.dir, `${newId}.scrb`), local);
    const d = new Date().toISOString().slice(0, 10);
    const ext = extOf(e.path);
    s.index.entries.push({ id: newId, path: `${e.path.slice(0, e.path.length - ext.length)} (conflit ${device} ${d})${ext}`, type: 'file' });
    await saveIndex();
  }
  await fs.writeBase64(file, remoteB64);
}
