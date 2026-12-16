// Version PC (Tauri) : tout ce que l'interface demande au « système » (window.scribis).
// Même liste de fonctions que l'ancienne passerelle Electron, pour que l'interface (app.js) reste identique.
// Le travail se fait ici, en JavaScript ; les commandes Rust (src-tauri) ne font que l'accès au disque,
// la surveillance des fichiers, la capture d'écran, le PDF et le jeton GitHub.
import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import { listen, emitTo } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import * as dialog from '@tauri-apps/plugin-dialog';
import * as fs from './fs.js';
import * as path from './path.js';
import * as vault from './vault.js';
import * as history from './history.js';
import { t, setLang, getLang } from '../i18n.js';
import { createMenubar } from './menubar.js';
import { askBox, infoBox } from './dialogs.js';
import { check as checkUpdate } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { previewPdf } from './pdfpreview.js';
import { isOpenable, stripExt, extOf, OPEN_EXTS, CODE_EXTS } from '../doctypes.js';

const APP_NAME = 'Scribis';
const MD_EXT = ['.md', '.markdown', '.mdown', '.mkd', '.txt'];
const isMarkdownPath = (p) => MD_EXT.includes(path.extname(p).toLowerCase());
const isDocPath = (p) => isOpenable(p); // fichiers affichés dans l'arborescence : notes, .txt, .xml…
const win = getCurrentWindow();

/* ---------- Petits outils ---------- */
const listeners = new Map();
const draw = { pending: null, cb: null };
let pendingUpdate = null;
function emit(channel, ...args) {
  for (const fn of listeners.get(channel) || []) {
    try { fn(...args); } catch (e) { console.error(e); }
  }
}
const send = emit;
let sys = null; // dossiers de l'appli, plateforme, version
let pandocVersion = null;

/* ---------- Journal ---------- */
let logDetailed = false;
const log = {
  write(level, msg, extra) {
    if (level === 'DEBUG' && !logDetailed) return;
    let line = String(msg);
    if (extra !== undefined) line += ` — ${extra instanceof Error ? `${extra.message}\n${extra.stack || ''}` : typeof extra === 'string' ? extra : JSON.stringify(extra)}`;
    invoke('log_append', { level, msg: line }).catch(() => {});
  },
  info: (m, x) => log.write('INFO', m, x),
  warn: (m, x) => log.write('WARN', m, x),
  error: (m, x) => log.write('ERREUR', m, x),
  debug: (m, x) => log.write('DEBUG', m, x),
};
// Toute erreur d'une fonction du système est consignée dans le journal
const wrap = (name, fn) => async (...args) => {
  log.debug(`appel ${name}`);
  try { return await fn(...args); } catch (e) {
    log.error(`Échec de « ${name} »`, e);
    throw e instanceof Error ? e : new Error(String(e));
  }
};

/* ---------- Réglages ---------- */
const defaults = {
  theme: 'system', lang: 'fr', logDetailed: false, autosave: false, toolbar: true, titleLink: true,
  sidebar: true, sidebarTab: 'outline', statusbar: true, focus: false, typewriter: false, zoom: 0,
  restoreLast: true, lastFile: null, lastFolder: null, recent: [],
};
let settings = { ...defaults };
let settingsFile = '';
let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { fs.writeText(settingsFile, JSON.stringify(settings, null, 2)).catch((e) => log.error('Réglages non enregistrés', e)); }, 200);
}
function addRecent(p) {
  settings.recent = [p, ...settings.recent.filter((r) => r !== p)].slice(0, 12);
  settings.lastFile = p;
  persist();
  menubar && menubar.render();
}
const replaceRecent = (from, to) => {
  const s = path.sep();
  settings.recent = settings.recent.map((r) => (r === from ? to : r.startsWith(from + s) ? to + r.slice(from.length) : r));
  if (settings.lastFile === from) settings.lastFile = to;
  persist();
  menubar && menubar.render();
};
const dropRecent = (p) => {
  settings.recent = settings.recent.filter((r) => r !== p && !r.startsWith(p + path.sep()));
  persist();
  menubar && menubar.render();
};
/** Première ouverture de la version Tauri : on reprend les réglages et l'historique de la version Electron. */
async function migrateFromElectron() {
  if (!sys.legacy || (await fs.exists(settingsFile))) return;
  const old = path.join(sys.legacy, 'settings.json');
  if (!(await fs.exists(old))) return;
  try {
    const s = JSON.parse(await fs.readText(old));
    delete s.syncToken; delete s.bounds; delete s.maximized; // jeton chiffré par Electron : à ressaisir
    await fs.writeText(settingsFile, JSON.stringify(s, null, 2));
    const oldHist = path.join(sys.legacy, 'historique');
    if (await fs.exists(oldHist)) await fs.copy(oldHist, path.join(sys.data, 'historique'));
    log.info('Réglages et historique repris de la version précédente');
  } catch (e) { log.warn('Reprise des anciens réglages impossible', e); }
}

/* ---------- Thème et zoom ---------- */
function applyZoom() {
  getCurrentWebview().setZoom(1.2 ** (settings.zoom || 0)).catch(() => {});
}
function zoom(delta) {
  settings.zoom = delta === null ? 0 : Math.max(-3, Math.min(4, (settings.zoom || 0) + delta));
  persist();
  applyZoom();
}

/* ---------- Boîtes de dialogue (textes traduits) ---------- */
const tx = (v) => (typeof v === 'string' ? v.split('\n').map((l) => t(l)).join('\n') : v);
const mdFilters = () => [
  { name: tx('Documents (Markdown, texte, XML, journaux)'), extensions: OPEN_EXTS },
  { name: tx('Markdown'), extensions: ['md', 'markdown', 'mdown', 'mkd'] },
  { name: tx('Texte'), extensions: ['txt'] },
  { name: tx('XML'), extensions: ['xml', 'xsd', 'xsl', 'xslt'] },
  { name: tx('Journaux'), extensions: ['log'] },
  { name: tx('Tous les fichiers'), extensions: ['*'] },
];
async function confirmBox(message, detail, okLabel, kind = 'info') {
  // fenêtre de Scribis, aux couleurs du thème (plus celle de Windows)
  return askBox({ message, detail, okLabel: okLabel || 'OK', kind: kind === 'warning' ? 'danger' : kind });
}
async function askExportPath(defaultPath, name, ext) {
  return dialog.save({ defaultPath, filters: [{ name: tx(name), extensions: [ext] }] });
}

/* ---------- Fichiers ---------- */
async function uniquePath(dir, base, ext = '') {
  let p = path.join(dir, `${base}${ext}`);
  let i = 2;
  while (await fs.exists(p)) p = path.join(dir, `${base} ${i++}${ext}`);
  return p;
}
// Déplacer une note change le chemin relatif de ses images : on les recalcule.
function rewriteRelativeLinks(md, oldDir, newDir) {
  return md.replace(/(!?\[[^\]]*\]\()(<?)([^)\s>]+)(>?)/g, (m, pre, lt, url, gt) => {
    if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(url) || /^[A-Za-z]:[\\/]/.test(url)) return m;
    let decoded = url;
    try { decoded = decodeURI(url); } catch { /* tel quel */ }
    const abs = path.resolve(oldDir, decoded);
    let rel = path.relative(newDir, abs).split(/[\\/]/).join('/');
    if (/\s/.test(rel)) rel = encodeURI(rel);
    return `${pre}${lt}${rel}${gt}`;
  });
}
const isInside = (child, parent) => child === parent || child.startsWith(parent + path.sep());

async function walkTree(dir) {
  const IGNORE = new Set(['node_modules', '.git', '.svn', '$RECYCLE.BIN', 'System Volume Information']);
  const coll = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
  let count = 0;
  async function walk(d, depth) {
    if (depth > 6 || count > 3000) return [];
    let entries;
    try { entries = await fs.list(d); } catch { return []; }
    const out = [];
    for (const ent of entries) {
      if (ent.name.startsWith('.') || IGNORE.has(ent.name)) continue;
      const full = path.join(d, ent.name);
      if (ent.isDir) {
        if (ent.name === 'assets') continue; // dossier des images, pas des notes
        out.push({ type: 'dir', name: ent.name, path: full, children: await walk(full, depth + 1) });
      } else if (isDocPath(ent.name)) {
        count++;
        out.push({ type: 'file', name: ent.name, path: full });
      }
    }
    out.sort((a, b) => (a.type === b.type ? coll.compare(a.name, b.name) : a.type === 'dir' ? -1 : 1));
    return out;
  }
  return { name: path.basename(dir) || dir, path: dir, children: await walk(dir, 0) };
}

/* ---------- Recherche dans toutes les notes (sans tenir compte des majuscules ni des accents) ---------- */
function foldMap(text) {
  let folded = '';
  const map = [];
  for (let i = 0; i < text.length; i++) {
    const f = text[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (let k = 0; k < f.length; k++) map.push(i);
    folded += f;
  }
  return { folded, map };
}
function searchText(text, q) {
  const front = /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)\r?\n?/.exec(text);
  const bodyText = front ? text.slice(front[0].length) : text;
  const hits = [];
  let n = 0;
  for (const line of bodyText.split(/\r?\n/)) {
    const { folded, map } = foldMap(line);
    let from = 0;
    let i;
    while ((i = folded.indexOf(q, from)) !== -1) {
      const start = map[i];
      const end = map[i + q.length - 1] + 1;
      if (hits.length < 8) {
        const a = Math.max(0, start - 40);
        const b = Math.min(line.length, end + 60);
        hits.push({ index: n, before: (a > 0 ? '…' : '') + line.slice(a, start), match: line.slice(start, end), after: line.slice(end, b) + (b < line.length ? '…' : '') });
      }
      n++;
      from = i + q.length;
    }
  }
  return { count: n, hits };
}
async function searchFolder(dir, term) {
  const q = foldMap(String(term || '').trim()).folded;
  if (!dir || q.length < 2) return [];
  const IGNORE = new Set(['node_modules', '.git', '.svn', 'assets', '$RECYCLE.BIN', 'System Volume Information']);
  const files = [];
  async function walk(d, depth) {
    if (depth > 8 || files.length > 3000) return;
    let entries;
    try { entries = await fs.list(d); } catch { return; }
    for (const ent of entries) {
      if (ent.name.startsWith('.') || IGNORE.has(ent.name)) continue;
      const full = path.join(d, ent.name);
      if (ent.isDir) await walk(full, depth + 1);
      else if (isDocPath(ent.name)) files.push(full);
    }
  }
  await walk(dir, 0);
  const shared = vault.sharedDir(dir);
  if (await fs.exists(shared)) await walk(shared, 1);
  const out = [];
  let total = 0;
  for (const v of await vault.search()) {
    const r = searchText(v.text, q);
    if (r.count || foldMap(v.name).folded.includes(q)) { out.push({ path: v.path, name: v.name, rel: v.rel, count: r.count, hits: r.hits }); total += r.count; }
  }
  for (const f of files) {
    if (total > 600) break;
    let text;
    try { text = await fs.readText(f); } catch { continue; }
    const name = stripExt(path.basename(f));
    const nameHit = foldMap(name).folded.includes(q);
    const { count: n, hits } = searchText(text, q);
    const relDir = f.startsWith(shared) ? ['Partagé', path.relative(shared, path.dirname(f))].filter(Boolean).join(path.sep()) : path.relative(dir, path.dirname(f));
    if (n || nameHit) { out.push({ path: f, name, rel: relDir, count: n, hits }); total += n; }
  }
  out.sort((x, y) => y.count - x.count);
  return out;
}

/* ---------- Export PDF et impression ---------- */
// En-tête et pied de page : trois zones (gauche, centre, droite) dans les marges de la page (CSS @page).
function marginBoxes(zones, where) {
  if (!zones) return '';
  const str = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;
  const content = (text) => {
    const parts = String(text || '').split(/(\{pages?\})/);
    const out = parts.filter(Boolean).map((p) => (p === '{page}' ? 'counter(page)' : p === '{pages}' ? 'counter(pages)' : str(p)));
    return out.length ? out.join(' ') : '""';
  };
  const box = (pos, text, align) => (text ? `@${where}-${pos}{content:${content(text)};font:8pt 'Segoe UI',sans-serif;color:#8a8f98;text-align:${align};vertical-align:middle}` : '');
  return box('left', zones.gauche, 'left') + box('center', zones.centre, 'center') + box('right', zones.droite, 'right');
}
function pageCss({ header, footer, landscape }) {
  return `<style id="scribis-page">@page{size:A4${landscape ? ' landscape' : ''};margin:0.75in 0.8in;${marginBoxes(header, 'top')}${marginBoxes(footer, 'bottom')}}</style>`;
}
const withPageCss = (html, o) => (/<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${pageCss(o)}</head>`) : pageCss(o) + html);
/** Pour l'impression dans la fenêtre : les images du disque sont intégrées (pas d'accès file:// depuis l'interface). */
async function inlineImages(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const base = doc.querySelector('base')?.getAttribute('href') || '';
  const baseDir = base.startsWith('file:///') ? decodeURIComponent(base.slice(8)) : '';
  for (const img of doc.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src');
    if (/^(data|https?|blob):/i.test(src)) continue;
    let p = src.startsWith('file:///') ? decodeURIComponent(src.slice(8)) : src;
    try { p = decodeURI(p); } catch { /* tel quel */ }
    if (!path.isAbsolute(p) && !/^\//.test(p)) { if (!baseDir) continue; p = path.resolve(baseDir, p); }
    if (sys.platform !== 'windows' && !p.startsWith('/')) p = `/${p}`;
    const ext = path.extname(p).toLowerCase();
    const mime = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' }[ext] || 'image/png';
    try { img.setAttribute('src', `data:${mime};base64,${await fs.readB64(p)}`); } catch { /* image absente */ }
  }
  doc.querySelector('base')?.remove();
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}
function printHtml(html) {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    frame.srcdoc = html;
    frame.onload = () => {
      setTimeout(() => {
        try { frame.contentWindow.focus(); frame.contentWindow.print(); } finally {
          setTimeout(() => { frame.remove(); resolve('print'); }, 1000);
        }
      }, 400); // laisse les images et polices se charger
    };
    document.body.appendChild(frame);
  });
}
async function exportPdf({ html, defaultPath, print, header, footer, landscape, onReady }) {
  const full = withPageCss(html, { header, footer, landscape });
  if (print || !(await invoke('pdf_available'))) {
    if (!print) {
      // ni Edge ni Chrome : on passe par l'impression (choisir « Microsoft Print to PDF »)
      await infoBox('Pour créer le PDF, choisissez l’imprimante « Microsoft Print to PDF » dans la fenêtre qui va s’ouvrir.');
    }
    await printHtml(await inlineImages(full));
    return print ? 'print' : null;
  }
  // le PDF est d'abord créé à part, puis montré : on ne l'enregistre que s'il convient
  const stamp = Date.now();
  const tmp = path.join(sys.temp, `scribis-export-${stamp}.html`);
  const tmpPdf = path.join(sys.temp, `scribis-apercu-${stamp}.pdf`);
  await fs.writeText(tmp, full);
  try {
    await invoke('pdf_export', { htmlPath: tmp, outPath: tmpPdf });
    const bytes = await fs.readBytes(tmpPdf);
    if (onReady) onReady();
    let choice = 'save';
    try {
      choice = await previewPdf(bytes, path.basename(defaultPath));
    } catch (e) {
      // aperçu impossible : le PDF est tout de même proposé à l'enregistrement
      log.warn(`Aperçu du PDF impossible : ${e && e.message ? e.message : e}`);
    }
    if (choice !== 'save') return null;
    const out = await askExportPath(defaultPath, 'PDF', 'pdf');
    if (!out) return null;
    await fs.copy(tmpPdf, out);
    return out;
  } finally {
    fs.remove(tmp).catch(() => {});
    fs.remove(tmpPdf).catch(() => {});
  }
}

/* ---------- Synchronisation GitHub ---------- */
const relSafe = (root, rel) => {
  const abs = path.resolve(root, ...String(rel).split('/'));
  if (abs !== root && !abs.startsWith(root + path.sep())) throw new Error('Chemin hors du dossier des notes');
  return abs;
};

/* ---------- Images collées / glissées : copiées dans « assets » à côté du document ---------- */
let tempImgDir = '';
async function saveImage({ docPath, name, data }) {
  const bytes = new Uint8Array(data);
  if (vault.isVault(docPath)) {
    // note chiffrée : l'image est intégrée à la note (rien en clair à côté)
    const mime = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' }[path.extname(name).toLowerCase()] || 'image/png';
    return `data:${mime};base64,${fs.bytesToB64(bytes)}`;
  }
  const ext = (path.extname(name) || '.png').toLowerCase();
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const base = (path.basename(name, path.extname(name)) || 'image').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40) || 'image';
  const fileName = `${base}-${stamp}${ext}`;
  const dir = docPath ? path.join(path.dirname(docPath), 'assets') : tempImgDir;
  const target = path.join(dir, fileName);
  await fs.writeBytes(target, bytes);
  return docPath ? `assets/${fileName}` : target.replace(/\\/g, '/');
}
async function relocateImages({ markdown, docPath }) {
  if (vault.isVault(docPath)) return markdown;
  const tmp = tempImgDir.replace(/\\/g, '/');
  if (!markdown.includes(tmp)) return markdown;
  const assets = path.join(path.dirname(docPath), 'assets');
  await fs.mkdir(assets);
  const re = new RegExp(`${tmp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/([^)\\s"']+)`, 'g');
  const names = new Set();
  markdown.replace(re, (_m, n) => names.add(n));
  for (const n of names) await fs.rename(path.join(tempImgDir, n), path.join(assets, n)).catch(() => {});
  return markdown.replace(re, (_m, n) => `assets/${n}`);
}

/* ---------- La passerelle utilisée par l'interface ---------- */
let menubar = null;
let forceClose = false;
const api = {
  openDialog: async () => dialog.open({ multiple: false, directory: false, filters: mdFilters(), defaultPath: settings.lastFolder || undefined }),
  readFile: async (p) => {
    if (vault.isVault(p)) return { path: p, content: await vault.read(p) }; // jamais dans les récents
    const content = await fs.readText(p);
    addRecent(p);
    log.info(`Ouverture : ${p}`);
    return { path: p, content };
  },
  writeFile: async (p, content) => {
    let previous = null;
    if (vault.isVault(p)) {
      try { previous = await vault.read(p); } catch { /* nouvelle note */ }
      await vault.write(p, content);
    } else {
      try { previous = await fs.readText(p); } catch { /* nouveau fichier */ }
      await fs.writeText(p, content);
      addRecent(p);
      log.info(`Enregistrement : ${p} (${new TextEncoder().encode(content).length} octets)`);
    }
    try { await history.record(p, content, previous); } catch (e) { log.warn('Historique non enregistré', e); }
    return true;
  },
  saveDialog: async (suggested) => dialog.save({ defaultPath: path.join(settings.lastFolder || sys.documents, suggested || 'Sans titre.md'), filters: mdFilters() }),
  newInFolder: async (dir, name) => {
    if (vault.isVault(dir)) return vault.newFile(dir, name);
    const p = await uniquePath(dir, name, '.md');
    await fs.writeText(p, '');
    return p;
  },
  reveal: async (p) => { if (p && !vault.isVault(p)) await invoke('reveal', { path: p }); },
  mkdir: async (dir, name) => {
    if (vault.isVault(dir)) return vault.mkdir(dir, name);
    const p = await uniquePath(dir, (name || 'Nouveau dossier').replace(/[\\/:*?"<>|]/g, '').trim() || 'Nouveau dossier');
    await fs.mkdir(p);
    return p;
  },
  rename: async (from, newName) => {
    if (vault.isVault(from)) return vault.rename(from, newName);
    const isFile = (await fs.stat(from))?.isFile;
    let name = String(newName).replace(/[\\/:*?"<>|]/g, '').trim();
    if (!name) throw new Error('Nom vide');
    if (isFile && !path.extname(name)) name += path.extname(from) || '.md';
    const to = path.join(path.dirname(from), name);
    if (to === from) return from;
    if ((await fs.exists(to)) && to.toLowerCase() !== from.toLowerCase()) throw new Error(`« ${name} » existe déjà dans ce dossier.`);
    await fs.rename(from, to);
    replaceRecent(from, to);
    history.moved(from, to).catch(() => {});
    return to;
  },
  move: async (from, destDir) => {
    // passage d'un espace à l'autre : chiffrement ou déchiffrement
    if (vault.isVault(from) && vault.isVault(destDir)) return vault.move(from, destDir);
    if (vault.isVault(destDir)) {
      const to = await vault.importPlain(from, destDir, { remove: true, isMarkdownPath: isDocPath });
      dropRecent(from);
      log.info('Élément chiffré dans le coffre');
      return to;
    }
    if (vault.isVault(from)) { log.info('Élément sorti du coffre'); return vault.exportPlain(from, destDir, { remove: true, uniquePath }); }
    const to = path.join(destDir, path.basename(from));
    if (path.dirname(from) === destDir) return from;
    if (isInside(destDir, from)) throw new Error('Impossible de déplacer un dossier dans lui-même.');
    if (await fs.exists(to)) throw new Error(`« ${path.basename(from)} » existe déjà dans ce dossier.`);
    const st = await fs.stat(from);
    const isMd = st && st.isFile && isMarkdownPath(from);
    await fs.rename(from, to);
    if (isMd) {
      const md = await fs.readText(to);
      const fixed = rewriteRelativeLinks(md, path.dirname(from), destDir);
      if (fixed !== md) await fs.writeText(to, fixed);
    }
    replaceRecent(from, to);
    history.moved(from, to).catch(() => {});
    return to;
  },
  copy: async (from, destDir) => {
    if (vault.isVault(from) && vault.isVault(destDir)) return vault.copyInside(from, destDir);
    if (vault.isVault(destDir)) return vault.importPlain(from, destDir, { remove: false, isMarkdownPath: isDocPath });
    if (vault.isVault(from)) return vault.exportPlain(from, destDir, { remove: false, uniquePath });
    const isFile = (await fs.stat(from))?.isFile;
    const base = path.basename(from);
    const ext = isFile ? path.extname(base) : '';
    const stem = base.slice(0, base.length - ext.length);
    let to = path.join(destDir, base);
    if (await fs.exists(to)) to = await uniquePath(destDir, `${stem} copie`, ext);
    if (!isFile && isInside(destDir, from)) throw new Error('Impossible de copier un dossier dans lui-même.');
    await fs.copy(from, to);
    if (isFile && isMarkdownPath(from) && path.dirname(from) !== destDir) {
      const md = await fs.readText(to);
      const fixed = rewriteRelativeLinks(md, path.dirname(from), destDir);
      if (fixed !== md) await fs.writeText(to, fixed);
    }
    return to;
  },
  trash: async (p) => {
    if (vault.isVault(p)) return vault.remove(p); // pas de corbeille : rien ne doit rester en clair
    if (!(await invoke('fs_trash', { path: p }))) {
      // corbeille indisponible (disque réseau, clé USB…) : suppression définitive après confirmation
      const ok = await confirmBox('La corbeille n’est pas disponible pour cet emplacement.', `Supprimer définitivement « ${path.basename(p)} » ?`, 'Supprimer définitivement', 'warning');
      if (!ok) return false;
      await fs.remove(p);
    }
    dropRecent(p);
    return true;
  },
  // ancienne image d'un dessin modifié : à la corbeille (seulement dans un dossier « assets »)
  removeAsset: async (p) => {
    if (!/[\\/]assets[\\/][^\\/]+\.png$/i.test(p)) return false;
    if (!(await invoke('fs_trash', { path: p }))) await fs.remove(p);
    return true;
  },
  readRaw: async (p) => (vault.isVault(p) ? vault.read(p) : fs.readText(p)),
  watchFiles: (paths) => { invoke('watch_files', { paths: paths.filter((p) => !vault.isVault(p)) }).catch(() => {}); },
  watchFolder: (dir) => { invoke('watch_folder', { dir: dir || null }).catch(() => {}); },
  confirm: async (message, detail, okLabel) => confirmBox(message, detail, okLabel),
  recentList: async () => {
    const out = [];
    const gone = [];
    for (const p of settings.recent) {
      const st = await fs.stat(p);
      if (st && st.isFile) out.push({ path: p, name: stripExt(path.basename(p)), ext: extOf(p), dir: path.dirname(p), mtime: st.mtimeMs });
      else gone.push(p);
    }
    // un fichier supprimé ou déplacé sort de la liste (accueil et menu Fichier)
    if (gone.length) {
      settings.recent = settings.recent.filter((r) => !gone.includes(r));
      persist();
      menubar.render();
    }
    return out;
  },
  exists: async (p) => (vault.isVault(p) ? vault.unlocked() : fs.exists(p)),
  openExternal: async (target) => invoke('shell_open', { target }),
  openFolderDialog: async () => {
    const r = await dialog.open({ directory: true, multiple: false, defaultPath: settings.lastFolder || undefined });
    if (!r) return null;
    settings.lastFolder = r;
    persist();
    return r;
  },
  folderTree: walkTree,
  searchFolder,
  saveImage,
  relocateImages,
  exportHtml: async ({ html, defaultPath }) => {
    const out = await askExportPath(defaultPath, 'HTML', 'html');
    if (out) await fs.writeText(out, html);
    return out;
  },
  exportMd: async ({ markdown, defaultPath }) => {
    const out = await askExportPath(defaultPath, 'Markdown', 'md');
    if (out) await fs.writeText(out, markdown);
    return out;
  },
  exportPdf,
  exportPandoc: async ({ markdown, format, defaultPath, docDir }) => {
    const ext = { docx: 'docx', odt: 'odt', rtf: 'rtf', epub: 'epub', latex: 'tex' }[format];
    const out = await askExportPath(defaultPath.replace(/\.[^.]+$/, `.${ext}`), format.toUpperCase(), ext);
    if (!out) return null;
    const tmp = path.join(sys.temp, `scribis-pandoc-${Date.now()}.md`);
    await fs.writeText(tmp, markdown);
    const args = [tmp, '-f', 'gfm+tex_math_dollars+yaml_metadata_block', '-o', out, '-s'];
    if (docDir) args.push('--resource-path', docDir);
    try { await invoke('pandoc_run', { args, cwd: docDir || null }); } finally { fs.remove(tmp).catch(() => {}); }
    return out;
  },
  setSettings: async (patch) => {
    settings = { ...settings, ...patch };
    if ('lang' in patch) setLang(settings.lang);
    if ('logDetailed' in patch) logDetailed = !!settings.logDetailed;
    persist();
    if (['sidebar', 'focus', 'typewriter', 'statusbar', 'toolbar', 'theme', 'autosave', 'pageWidth', 'lang'].some((k) => k in patch)) menubar && menubar.render();
    return settings;
  },

  /* Espaces : public (dossier), privé (coffre chiffré), partagé */
  spaceInfo: async (root) => {
    if (!root) return null;
    const shared = vault.sharedDir(root);
    await fs.mkdir(shared).catch(() => {});
    const st = await vault.status(root);
    if (!st.unlocked && vault.unlocked()) vault.lock(); // autre dossier : on referme l'ancien coffre
    return { shared, vault: await vault.status(root) };
  },
  vaultCreate: async (root, password) => { await vault.create(root, password); log.info('Coffre privé créé'); return true; },
  vaultUnlock: async (root, password) => {
    const ok = await vault.unlock(root, password);
    log.info(ok ? 'Coffre déverrouillé' : 'Clé du coffre incorrecte');
    return ok;
  },
  vaultLock: async () => { vault.lock(); log.info('Coffre verrouillé'); return true; },
  vaultTree: async () => (vault.unlocked() ? vault.tree() : null),
  historyList: (p) => history.list(p),
  historyRead: (p, id) => history.read(p, id),
  openLogs: async () => invoke('shell_open', { target: sys.logs }),
  logsPath: async () => sys.logs,
  log: (level, msg) => { (log[level] || log.info)(`[interface] ${String(msg).slice(0, 4000)}`); },

  /* Synchronisation GitHub : accès aux fichiers du dossier des notes */
  syncScan: (root) => invoke('sync_scan', { root }),
  syncRead: (root, rel) => fs.readB64(relSafe(root, rel)),
  syncWrite: async (root, rel, b64) => {
    await fs.writeB64(relSafe(root, rel), b64);
    if (rel === '.scribis/prive/index.scrb') await vault.reloadIndex(vault.vaultDir(root));
    return true;
  },
  syncRemove: async (root, rel) => {
    const abs = relSafe(root, rel);
    await fs.remove(abs);
    // dossiers devenus vides
    let dir = path.dirname(abs);
    while (dir.startsWith(root + path.sep())) {
      const entries = await fs.list(dir).catch(() => null);
      if (!entries || entries.length) break;
      await fs.remove(dir).catch(() => {});
      dir = path.dirname(dir);
    }
    return true;
  },
  syncVaultConflict: async (root, rel, b64, device) => {
    if (!(await vault.status(root)).unlocked) return null;
    const remote = fs.b64ToBytes(b64);
    if (rel === '.scribis/prive/index.scrb') {
      await vault.mergeIndex(remote);
      return { sha: await invoke('git_sha_b64', { data: await fs.readB64(relSafe(root, rel)) }), changedOthers: false };
    }
    const m = /^\.scribis\/prive\/([0-9a-f]{24})\.scrb$/.exec(rel);
    if (!m) return null;
    await vault.conflictNote(m[1], remote, device);
    return { sha: await invoke('git_sha_b64', { data: b64 }), changedOthers: true };
  },
  syncDevice: async () => sys.hostname,
  // Jeton GitHub rangé dans le Gestionnaire d'identification de Windows : jamais écrit en clair
  syncTokenSet: async (token) => { await invoke('secret_set', { token: token || '' }); return true; },
  syncTokenGet: async () => invoke('secret_get'),
  syncLog: (level, msg) => { (log[level] || log.info)(msg); },

  /* Scanner du texte */
  scanCapture: () => invoke('capture_screen', { lang: getLang() }),
  scanOcr: async (dataUrl) => {
    log.info('OCR : lecture d’une image');
    const { recognize } = await import('../ocr-web.js');
    return recognize(dataUrl, (p) => emit('scan:progress', p));
  },
  onScanProgress: (cb) => {
    const list = listeners.get('scan:progress') || [];
    list.push(cb);
    listeners.set('scan:progress', list);
    return () => listeners.set('scan:progress', (listeners.get('scan:progress') || []).filter((f) => f !== cb));
  },

  showError: async (message, detail) => infoBox(message, detail, 'error'),
  pathForFile: () => '', // le glisser-déposer depuis l'explorateur ne donne pas le chemin du fichier
  fileUrl: (p) => convertFileSrc(p),
  setTitle: (title) => { win.setTitle(title).catch(() => {}); },
  confirmClose: () => { forceClose = true; win.destroy(); },
  // fenêtre de dessin à part (déplaçable, plein écran) : elle reçoit le dessin et renvoie le PNG
  openDrawWindow: async (payload) => {
    draw.pending = { ...payload, lang: getLang(), theme: document.documentElement.dataset.theme, mono: !!document.documentElement.dataset.mono, palette: document.documentElement.dataset.palette || null };
    const created = await invoke('draw_window_open');
    if (!created) emitTo('draw', 'draw:focus', {}).catch(() => {});
    return created;
  },
  onDraw: (cb) => { draw.cb = cb; },
  // mises à jour : livrables/latest.json du dépôt GitHub (installeur signé, vérifié avant installation)
  checkUpdate: async () => {
    const u = await checkUpdate();
    pendingUpdate = u;
    return u ? { version: u.version, current: u.currentVersion, notes: u.body || '' } : null;
  },
  installUpdate: async (progress) => {
    if (!pendingUpdate) throw new Error(tx('Aucune mise à jour en attente'));
    let total = 0;
    let done = 0;
    await pendingUpdate.downloadAndInstall((ev) => {
      if (ev.event === 'Started') total = ev.data.contentLength || 0;
      else if (ev.event === 'Progress') { done += ev.data.chunkLength; progress(total ? (done / total) * 100 : null, `${tx('Téléchargement…')} ${total ? `${Math.round((done / total) * 100)} %` : `${(done / 1048576).toFixed(1)} Mo`}`); } else if (ev.event === 'Finished') progress(null, tx('Installation…'));
    });
    log.info(`Mise à jour installée : ${pendingUpdate.version}`);
    await relaunch();
  },
  on: (channel, fn) => {
    if (!['menu', 'init', 'settings', 'file:changed', 'folder:changed'].includes(channel)) return;
    const list = listeners.get(channel) || [];
    list.push(fn);
    listeners.set(channel, list);
  },
};
for (const k of Object.keys(api)) if (!['on', 'onDraw', 'removeAsset', 'checkUpdate', 'installUpdate', 'log', 'syncLog', 'watchFiles', 'watchFolder', 'setTitle', 'confirmClose', 'pathForFile', 'fileUrl', 'onScanProgress'].includes(k)) api[k] = wrap(k, api[k]);
window.scribis = api;

/* ---------- Commandes des menus qui ne concernent pas le document ---------- */
const actions = {
  'recent:clear': () => { settings.recent = []; persist(); menubar.render(); },
  'settings:autosave': () => { settings.autosave = !settings.autosave; persist(); send('settings', settings); menubar.render(); },
  theme: (th) => { settings.theme = th; persist(); send('settings', settings); menubar.render(); },
  'zoom:in': () => zoom(0.5),
  'zoom:out': () => zoom(-0.5),
  'zoom:reset': () => zoom(null),
  fullscreen: async () => win.setFullscreen(!(await win.isFullscreen())),
  'logs:open': () => api.openLogs(),
  quit: () => win.close(),
  about: () => infoBox(`${APP_NAME} ${sys.version}`, `${t('Éditeur Markdown personnel.')} Tauri · ${pandocVersion || t('Pandoc : non détecté')}`),
};

/* ---------- Démarrage ---------- */
async function start() {
  sys = await invoke('app_paths');
  path.setSep(sys.sep);
  settingsFile = path.join(sys.data, 'settings.json');
  tempImgDir = path.join(sys.data, 'images-en-attente');
  await fs.mkdir(sys.data).catch(() => {});
  await migrateFromElectron();
  try { settings = { ...defaults, ...JSON.parse(await fs.readText(settingsFile)) }; } catch { /* premier lancement */ }
  setLang(settings.lang);
  logDetailed = !!settings.logDetailed;
  history.init(sys.data, sys.platform === 'windows');
  log.info(`Démarrage de ${APP_NAME} ${sys.version} (Tauri, ${sys.platform})`);
  window.addEventListener('error', (e) => log.error(`[console] ${e.message}`));
  window.addEventListener('unhandledrejection', (e) => log.error(`[console] promesse rejetée : ${e.reason && e.reason.message ? e.reason.message : e.reason}`));

  // menus (barre de menus intégrée à la fenêtre)
  menubar = createMenubar({
    host: document.getElementById('menubar'),
    getState: () => ({ settings, pandoc: !!pandocVersion }),
    command: (c, p) => send('menu', c, p),
    action: (a, p) => actions[a] && actions[a](p),
  });
  invoke('pandoc_version').then((v) => { pandocVersion = v; menubar.render(); }).catch(() => {});

  // événements venus du programme : notes modifiées sur le disque, 2e lancement avec un fichier…
  await listen('file:changed', (e) => send('file:changed', e.payload));
  await listen('folder:changed', () => send('folder:changed'));
  await listen('menu', (e) => send('menu', ...(Array.isArray(e.payload) ? e.payload : [e.payload])));
  await listen('draw:ready', () => { emitTo('draw', 'draw:init', draw.pending || {}).catch(() => {}); });
  await listen('draw:insert', (e) => draw.cb && draw.cb('insert', e.payload));
  await listen('draw:closed', () => draw.cb && draw.cb('closed'));
  await win.onCloseRequested((e) => {
    if (forceClose) return;
    e.preventDefault();
    send('menu', 'app:close');
  });
  // liens : jamais de navigation dans la fenêtre, ouverture dans le navigateur
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.closest('.ProseMirror')) return;
    const href = a.getAttribute('href');
    if (/^(https?:|mailto:)/i.test(href)) { e.preventDefault(); api.openExternal(href); }
  }, true);

  applyZoom();
  const file = await invoke('initial_file');
  const initial = file && (await fs.exists(file)) ? file : null;
  // l'interface (app.js) s'abonne à « init » pendant son chargement : on attend qu'elle soit prête
  const fire = () => send('init', { settings, file: initial, pandoc: !!pandocVersion, platform: sys.platform === 'windows' ? 'win32' : sys.platform });
  const whenReady = () => (listeners.get('init') ? fire() : setTimeout(whenReady, 20));
  whenReady();
  setTimeout(() => win.show().catch(() => {}), 60);
}
export const ready = start().catch((e) => {
  console.error(e);
  log.error('Démarrage impossible', e);
  win.show().catch(() => {});
});
