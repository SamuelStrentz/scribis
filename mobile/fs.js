// Accès aux fichiers du téléphone via le plugin natif « ScribisFs » (android/…/ScribisFsPlugin.java).
// Dans un navigateur (tests), un faux système de fichiers en mémoire prend le relais.
import { Capacitor, registerPlugin, WebPlugin } from '@capacitor/core';

class WebFs extends WebPlugin {
  constructor() {
    super();
    this.files = new Map(); // chemin -> texte (ou base64 préfixé)
    try { for (const [k, v] of JSON.parse(localStorage.getItem('scribis-webfs') || '[]')) this.files.set(k, v); } catch { /* vide */ }
    if (!this.files.size) this.files.set('/storage/emulated/0/Documents/Scribis/Bienvenue.md', '# Bienvenue\n\nVotre première note.\n');
  }
  persist() { try { localStorage.setItem('scribis-webfs', JSON.stringify([...this.files])); } catch { /* ignore */ } }
  async hasAccess() { return { granted: true, root: '/storage/emulated/0' }; }
  async requestAccess() { return {}; }
  async read({ path, base64 }) {
    if (!this.files.has(path)) throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
    const v = this.files.get(path);
    if (base64) return { data: v.startsWith('data:;base64,') ? v.slice(13) : btoa(unescape(encodeURIComponent(v))) };
    return { data: v.startsWith('data:;base64,') ? decodeURIComponent(escape(atob(v.slice(13)))) : v };
  }
  async write({ path, data, base64 }) {
    this.files.set(path, base64 ? `data:;base64,${data}` : data);
    (this.mtimes ||= {})[path] = Date.now();
    this.persist();
    return {};
  }
  async list({ path }) {
    const prefix = `${path.replace(/\/$/, '')}/`;
    const seen = new Map();
    for (const k of this.files.keys()) {
      if (!k.startsWith(prefix)) continue;
      const rest = k.slice(prefix.length);
      const [name, ...more] = rest.split('/');
      if (name && name !== '.keep') seen.set(name, more.length > 0 || seen.get(name) === true);
    }
    return { entries: [...seen].map(([name, dir]) => ({ name, dir, mtime: this.mtimes?.[`${prefix}${name}`] || 0 })) };
  }
  async mkdir({ path }) { this.files.set(`${path}/.keep`, ''); this.persist(); return {}; }
  async remove({ path }) {
    for (const k of [...this.files.keys()]) if (k === path || k.startsWith(`${path}/`)) this.files.delete(k);
    this.persist();
    return {};
  }
  async rename({ from, to }) {
    for (const k of [...this.files.keys()]) {
      if (k === from || k.startsWith(`${from}/`)) { const v = this.files.get(k); this.files.delete(k); this.files.set(to + k.slice(from.length), v); }
    }
    this.persist();
    return {};
  }
  async copy({ from, to }) {
    for (const k of [...this.files.keys()]) if (k === from || k.startsWith(`${from}/`)) this.files.set(to + k.slice(from.length), this.files.get(k));
    this.persist();
    return {};
  }
  async openUri({ uri }) { return { path: uri.replace(/^file:\/\//, ''), name: uri.split('/').pop() }; }
  async writeUri() { return {}; }
  async exists({ path }) { return { exists: [...this.files.keys()].some((k) => k === path || k.startsWith(`${path}/`)) }; }
  async cacheDir() { return { path: '/cache' }; }
}

const Fs = registerPlugin('ScribisFs', { web: () => new WebFs() });
export const isNative = Capacitor.isNativePlatform();

export const hasAccess = () => Fs.hasAccess();
export const requestAccess = () => Fs.requestAccess();
export const readText = async (path) => (await Fs.read({ path })).data;
export const writeText = (path, data) => Fs.write({ path, data });
export const writeBase64 = (path, data) => Fs.write({ path, data, base64: true });
export const readBase64 = async (path) => (await Fs.read({ path, base64: true })).data;
export const list = async (path) => (await Fs.list({ path })).entries;
export const mkdir = (path) => Fs.mkdir({ path });
export const remove = (path, recursive = false) => Fs.remove({ path, recursive });
export const rename = (from, to) => Fs.rename({ from, to });
export const copy = (from, to) => Fs.copy({ from, to });
export const openUri = (uri) => Fs.openUri({ uri });
export const writeUri = (uri, data) => Fs.writeUri({ uri, data });
export const exists = async (path) => (await Fs.exists({ path })).exists;
export const cacheDir = async () => (await Fs.cacheDir()).path;

/** URL affichable dans la WebView pour un fichier local (images). */
export function fileSrc(path) {
  if (!isNative) return path;
  return Capacitor.convertFileSrc(`file://${path}`);
}

export const dirName = (p) => p.replace(/\/[^/]*$/, '');
export const baseName = (p) => p.split('/').pop();
export const join = (...parts) => parts.join('/').replace(/\/+/g, '/');

/** Message compréhensible pour une erreur de fichier. */
export function explain(e) {
  const msg = String((e && (e.message || e.code)) || e);
  if (/EACCES|denied|EPERM/i.test(msg)) return 'Accès refusé. Vérifiez que Scribis a bien l’autorisation « Accès à tous les fichiers » (Paramètres → Applications → Scribis).';
  if (/ENOENT|not exist|No such file/i.test(msg)) return 'Le fichier n’existe plus (déplacé, renommé ou supprimé).';
  return msg;
}
