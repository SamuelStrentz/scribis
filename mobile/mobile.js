// Scribis pour téléphone (Android, via Capacitor). Réutilise l'éditeur et la mise en page de la version PC.
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import 'katex/dist/katex.min.css';
import '../src/styles/fonts.css';
import '../src/styles/document.css';
import '../src/styles/ui.css';
import '../src/styles/themes.css';
import './mobile.css';

import { App } from '@capacitor/app';
import { Share } from '@capacitor/share';
import { Keyboard } from '@capacitor/keyboard';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { callCommand } from '@milkdown/kit/utils';
import { editorViewCtx } from '@milkdown/kit/core';
import {
  wrapInHeadingCommand, createCodeBlockCommand, wrapInBlockquoteCommand, wrapInBulletListCommand,
  wrapInOrderedListCommand, insertHrCommand, toggleStrongCommand, toggleEmphasisCommand,
  toggleInlineCodeCommand, addBlockTypeCommand, sinkListItemCommand, liftListItemCommand,
} from '@milkdown/kit/preset/commonmark';
import { insertTableCommand, toggleStrikethroughCommand } from '@milkdown/kit/preset/gfm';
import { toggleLinkCommand } from '@milkdown/kit/component/link-tooltip';
import { imageBlockSchema } from '@milkdown/kit/component/image-block';
import { undo as pmUndo, redo as pmRedo } from '@milkdown/kit/prose/history';

import { createEditor, outdent, openHighlightPicker, ICON_UNDERLINE, ICON_HIGHLIGHT, ICON_RELIEF, ICON_BLUR, insertImageBlock } from '../src/editor.js';
import { toggleNamedMark, activeMarks } from '../src/marks.js';
import { createSource, sourceView, sourceText, destroySource } from '../src/source.js';
import { setupFind } from '../src/find.js';
import { buildHtml, splitFrontMatter } from '../src/export.js';
import { collectWidths, setupTableUi } from '../src/tables.js';
import { setupLayoutUi } from '../src/layout.js';
import { collectFrames, setupImageUi, deleteImage } from '../src/imgframe.js';
import { createNotes } from '../src/notes.js';
import '../src/styles/notes.css';
import * as vault from './vault.js';
import { scanReview, shrinkImage, cropImage, insertText } from '../src/scan.js';
import { openDrawing } from '../src/draw.js';
import { replyTo } from '../src/reply.js';
import { isDarkTheme, applyThemeAttrs, fillThemeSelect } from '../src/themes.js';
import { showCredits } from '../src/credits.js';
import { setXrefHost, onXrefLoaded } from '../src/xrefs.js';
import { showUpdateCard, isNewer } from '../src/update-card.js';
import { codeLang, isOpenable, stripExt, extOf, extFamily, isText, sourceLangFor } from '../src/doctypes.js';
import { extract as extractDrawing } from '../src/draw/png.js';
import { registerPlugin } from '@capacitor/core';

// Lecture du texte des photos : ML Kit de Google, embarqué dans l'APK (android/…/ScribisOcrPlugin.java)
const OcrNative = registerPlugin('ScribisOcr');
// Widgets de l'écran d'accueil : dossier des notes, mise à jour après un enregistrement, note renommée
const WidgetNative = registerPlugin('ScribisWidget');
const WIDGET_THEME = { system: 'auto', light: 'blanc', dark: 'graphite', mono: 'brume' };
const widget = {
  folder: () => { if (fs.isNative) WidgetNative.setFolder({ folder: notesFolder(), theme: WIDGET_THEME[settings.theme] || settings.theme || 'auto' }).catch(() => {}); },
  /** Fichier ouvert : en tête des récents (widget « Fichiers récents ») */
  opened(p) {
    if (!p || vault.isVault(p)) return;
    settings.recentFiles = [p, ...(settings.recentFiles || []).filter((x) => x !== p)].slice(0, 10);
    saveSettings();
    if (fs.isNative) WidgetNative.setRecent({ paths: settings.recentFiles }).catch(() => {});
  },
  timer: null,
  refresh() { if (!fs.isNative) return; clearTimeout(this.timer); this.timer = setTimeout(() => WidgetNative.refresh().catch(() => {}), 1500); },
  renamed: (from, to) => { if (fs.isNative && !vault.isVault(from)) WidgetNative.renamed({ from, to }).catch(() => {}); },
};
import { collectAligns, setAlign, currentAlign, ALIGNS, ALIGN_ICONS } from '../src/align.js';
import { extractMeta, composeFront, emptyMeta, ACCENTS } from '../src/meta.js';
import { MARKDOWN_HTML, FORMULAS_HTML } from '../src/help.js';
import * as fs from './fs.js';
import { setupSideSearch, searchInText } from '../src/sidesearch.js';
import { setupRipple } from '../src/ripple.js';
import { t as tr, setLang } from '../src/i18n.js';
import { createSync, gitSha, spaceOf } from '../src/sync.js';

const $ = (id) => document.getElementById(id);
const body = document.body;

/* ---------- Réglages (gardés dans la WebView) ---------- */
const SETTINGS_KEY = 'scribis-mobile';
let settings = { theme: 'system', folder: null, lastFile: null, tab: 'files' };
try { settings = { ...settings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; } catch { /* défaut */ }
const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ } };

/* ---------- État ---------- */
let crepe = null;
let mode = 'visual';
let storageRoot = '/storage/emulated/0';
// Onglets : chaque note ouverte garde son chemin (ou son adresse content:// si elle vient d'une autre appli).
let tabSeq = 0;
const makeTab = (extra = {}) => ({ id: ++tabSeq, path: null, uri: null, name: null, saved: '', disk: null, front: '', meta: emptyMeta(), dirty: false, text: null, scroll: 0, ...extra });
let doc = makeTab(); // document affiché (hors liste tant qu'aucune note n'est ouverte)
const tabs = [];

const isDark = () => isDarkTheme(settings.theme);
const pmView = () => (crepe ? crepe.editor.action((ctx) => ctx.get(editorViewCtx)) : null);
const run = (key, payload) => crepe && crepe.editor.action(callCommand(key, payload));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const noteName = (p) => (p ? stripExt(fs.baseName(p)) : 'Sans titre');
const tabLabel = (t) => (t.path ? noteName(t.path) : stripExt(t.name || 'Sans titre'));
const notesFolder = () => settings.folder || `${storageRoot}/Documents/Scribis`;

/* ---------- Lecture / écriture : dossier ou coffre chiffré (espace Privé) ---------- */
const readNote = (p) => (vault.isVault(p) ? vault.read(p) : fs.readText(p));
const writeNote = (p, c) => (vault.isVault(p) ? vault.write(p, c) : fs.writeText(p, c));
const dirOf = (p) => (vault.isVault(p) ? (p.includes('/', 7) ? p.slice(0, p.lastIndexOf('/')) : vault.PREFIX) : fs.dirName(p));

/* ---------- Références entre notes dans les tableaux : =[a;table;1;B2] ---------- */
setXrefHost({ dir: () => (doc.path ? dirOf(doc.path) : null), sep: '/', read: (p) => readNote(p) });
onXrefLoaded(() => { const v = pmView(); if (v) v.dispatch(v.state.tr.setMeta('scribis-refresh', true)); });

/* ---------- Thème ---------- */
function applyTheme() {
  applyThemeAttrs(settings.theme);
  widget.folder(); // les widgets Récents et Dictée suivent le thème de l'appli
  setLang(settings.lang || 'fr');
  SystemBars.setStyle({ style: isDark() ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (settings.theme === 'system') { applyTheme(); remount(); }
});

/* ---------- Contenu ---------- */
function liveMeta() {
  const v = pmView();
  return { ...doc.meta, colonnes: v ? collectWidths(v.state) : doc.meta.colonnes, alignements: v ? collectAligns(v.state) : doc.meta.alignements, images: v ? collectFrames(v.state) : doc.meta.images };
}
function currentMarkdown() {
  if (mode === 'source') return sourceText();
  const md = crepe ? crepe.getMarkdown().replace(/!\[1\.00\]\(/g, '![](') : '';
  const front = composeFront(doc.front, liveMeta());
  return front && !isText(doc.path || doc.name) ? `${front.replace(/\n*$/, '\n')}\n${md}` : md;
}
const notes = createNotes({
  host: document.body,
  touch: true,
  get: () => doc.meta.pensebetes,
  set: (list) => { doc.meta = { ...liveMeta(), pensebetes: list }; afterChange(); },
});
function placeNotes() {
  const top = $('topbar').getBoundingClientRect().bottom + ($('tabbar').hidden ? 0 : $('tabbar').offsetHeight);
  document.documentElement.style.setProperty('--notes-top', `${Math.round(top)}px`);
}
window.addEventListener('resize', placeNotes);
function applyDocMeta() {
  notes.render();
  placeNotes();
  $('scroller').classList.toggle('orient-paysage', doc.meta.orientation === 'paysage');
  if (doc.meta.couleur) document.documentElement.style.setProperty('--doc-accent', doc.meta.couleur);
  else document.documentElement.style.removeProperty('--doc-accent');
}

function resolveUrl(url) {
  if (!url || /^(https?|data|blob):/i.test(url)) return url;
  let p = url.replace(/^file:\/\//, '');
  try { p = decodeURI(p); } catch { /* déjà décodé */ }
  if (!p.startsWith('/')) {
    if (!doc.path || vault.isVault(doc.path)) return url;
    p = fs.join(fs.dirName(doc.path), p);
  }
  return fs.fileSrc(p);
}

async function uploadImage(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  const ext = (file.name.match(/\.\w+$/) || ['.jpg'])[0].toLowerCase();
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const name = `${/^dessin/i.test(file.name || '') ? 'dessin' : 'image'}-${stamp}${ext}`;
  if (!doc.path) throw new Error('Enregistrez d’abord la note dans un dossier pour y ajouter des images.');
  // note du coffre : l'image est intégrée à la note (sinon elle resterait en clair à côté)
  if (vault.isVault(doc.path)) return `data:${file.type || 'image/jpeg'};base64,${btoa(bin)}`;
  const dir = fs.join(fs.dirName(doc.path), 'assets');
  await fs.mkdir(dir);
  await fs.writeBase64(fs.join(dir, name), btoa(bin));
  return `assets/${name}`;
}

function openLink(href) {
  if (!href) return;
  if (/^(https?|mailto):/i.test(href)) { window.open(href, '_system'); return; }
  if (/\.(md|markdown|txt)$/i.test(href) && doc.path) openPath(vault.isVault(doc.path) ? `${dirOf(doc.path)}/${decodeURIComponent(href)}` : fs.join(fs.dirName(doc.path), decodeURIComponent(href)));
}

const afterChange = debounce(() => {
  const md = currentMarkdown();
  doc.dirty = md !== doc.saved;
  updateTitle();
  updateOutline();
  find.refresh();
  sideSearch.refresh();
  tableUi.refresh();
  if (doc.dirty) scheduleSave();
}, 200);

async function mountEditor(markdownBody, meta = emptyMeta()) {
  if (body.classList.contains('code-mode')) leaveSourceUi(); // onglet de code fermé : retour à l'éditeur visuel
  if (crepe) {
    const old = crepe;
    crepe = null;
    try { await old.destroy(); } catch (e) { console.error(e); }
  }
  $('editor').innerHTML = '';
  crepe = await createEditor({
    textMenu: false,
    root: $('editor'),
    markdown: markdownBody,
    dark: isDark(),
    toolbar: false, // Android a déjà son propre menu de sélection
    flags: () => ({ focus: false, typewriter: false }),
    resolveUrl,
    uploadImage,
    openLink,
    onChange: afterChange,
    tableWidths: meta.colonnes,
    aligns: meta.alignements,
    images: meta.images,
    onMetaChange: afterChange,
    onSelection: () => { tableUi.refresh(); layoutUi.refresh(); imageUi.refresh(); updateToolbarState(); },
  });
}

async function remount() {
  if (!crepe || mode !== 'visual') return;
  const top = $('scroller').scrollTop;
  await mountEditor(crepe.getMarkdown(), liveMeta());
  $('scroller').scrollTop = top;
}

async function loadDocument(path, content) {
  doc.disk = content;
  doc.loadedAt = Date.now();
  doc.code = sourceLangFor(path || doc.name, content);
  if (doc.code) {
    // fichier de code (XML…) : toujours en mode source, coloré, enregistré tel quel
    if (mode === 'source') leaveSourceUi();
    doc.path = path;
    doc.front = '';
    doc.meta = emptyMeta();
    applyDocMeta();
    doc.eol = /\r\n/.test(content) ? '\r\n' : '\n';
    content = content.replace(/\r\n/g, '\n');
    mode = 'source';
    $('editor').hidden = true;
    $('source').hidden = false;
    body.classList.add('source-mode', 'code-mode');
    tableUi.hide();
    createSource($('source'), content, isDark(), afterChange, doc.code);
    doc.saved = content;
    doc.dirty = false;
    doc.titleLink = false;
    setSaveState('ok');
    if (path) { settings.lastFile = path; saveSettings(); }
    updateTitle();
    renderTabs();
    updateOutline();
    markActiveFile();
    return;
  }
  const { front: rawFront, body: mdBody } = splitFrontMatter(content);
  const { front, meta } = extractMeta(rawFront);
  if (mode === 'source') leaveSourceUi();
  doc.path = path;
  doc.front = front;
  doc.meta = meta;
  applyDocMeta();
  await mountEditor(mdBody, meta);
  doc.saved = currentMarkdown();
  doc.dirty = false;
  doc.titleLink = titleMatchesName(doc.saved, path);
  setSaveState('ok');
  if (path) { settings.lastFile = path; saveSettings(); }
  $('scroller').scrollTop = 0;
  updateTitle();
  renderTabs();
  updateOutline();
  markActiveFile();
}

/* ---------- Enregistrement automatique ---------- */
let saveTimer = null;
let saving = Promise.resolve();
function setSaveState(st) {
  const el = $('save-state');
  el.className = st === 'ok' ? '' : st;
  el.textContent = st === 'error' ? tr('⚠ non enregistré') : '';
  el.title = tr(st === 'ok' ? 'Tout est enregistré' : st === 'dirty' ? 'Modifications non enregistrées' : 'Échec de l’enregistrement');
}
function scheduleSave() {
  clearTimeout(saveTimer);
  setSaveState('dirty');
  saveTimer = setTimeout(() => saveNow(), 900);
}
function saveNow() {
  clearTimeout(saveTimer);
  const t = doc;
  if (!tabs.includes(t) || (!t.path && !t.uri) || (!crepe && !t.code)) return saving;
  const md = currentMarkdown();
  saving = saving.then(async () => {
    if (md === t.saved) return;
    // sécurité : jamais d'enregistrement automatique d'une note vide par-dessus une note pleine juste après l'ouverture
    if (!md.trim() && (t.saved || '').trim() && Date.now() - (t.loadedAt || 0) < 5000) return;
    try {
      const out = t.code && t.eol === '\r\n' ? md.replace(/\n/g, '\r\n') : md; // fins de ligne Windows gardées
      if (t.path) await writeNote(t.path, out);
      else await fs.writeUri(t.uri, out);
      t.saved = md;
      t.disk = md;
      widget.refresh();
      t.dirty = t === doc ? currentMarkdown() !== md : false;
      setSaveState(t === doc && t.dirty ? 'dirty' : 'ok');
      scheduleSync();
    } catch (e) {
      setSaveState('error');
      toast(`Échec de l’enregistrement : ${fs.explain(e)}`, 5000);
    }
  });
  return saving;
}
function updateTitle() {
  $('doc-title').textContent = tabLabel(doc);
}

/* ---------- Onglets (volets en bas de l'écran) ---------- */
function renderTabs() {
  const bar = $('tabbar');
  bar.innerHTML = '';
  bar.hidden = tabs.length < 2 && !drawing;
  const drawOn = drawing && !drawing.ctl.el.hidden;
  for (const t of tabs) {
    const el = document.createElement('div');
    el.className = `tab${t === doc && !drawOn ? ' active' : ''}`;
    const name = document.createElement('span');
    name.className = 'tab-name';
    name.textContent = tabLabel(t);
    const close = document.createElement('button');
    close.className = 'tab-close';
    close.setAttribute('aria-label', 'Fermer l’onglet');
    close.textContent = '×';
    close.onclick = (e) => { e.stopPropagation(); queue(() => closeTab(t)); };
    el.append(name, close);
    el.onclick = () => { hideDrawing(); queue(() => switchTab(t)); };
    bar.appendChild(el);
  }
  if (drawing) {
    const el = document.createElement('div');
    el.className = `tab tab-draw${drawOn ? ' active' : ''}`;
    el.innerHTML = `<span class="tab-name">✎ ${tr('Dessin')}</span><button class="tab-close" aria-label="${tr('Fermer')}">×</button>`;
    el.querySelector('.tab-close').onclick = (e) => { e.stopPropagation(); showDrawing(); drawing.ctl.el.querySelector('.dw-close').click(); };
    el.onclick = showDrawing;
    bar.appendChild(el);
  }
  bar.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  placeNotes();
}
let busy = Promise.resolve();
const queue = (fn) => { busy = busy.then(fn).catch((e) => console.error(e)); return busy; };

/** Range la note affichée (enregistrée) avant d'en afficher une autre. */
async function stash() {
  if (!tabs.includes(doc) || (!crepe && !doc.code)) return;
  if (mode === 'source' && !doc.code) await toggleSource();
  await saveNow();
  await titleToName(doc);
  doc.text = currentMarkdown();
  doc.scroll = $('scroller').scrollTop;
  if (doc.code) leaveSourceUi();
}
async function activate(t) {
  doc = t;
  let content = t.text ?? '';
  if (t.path) { try { content = await readNote(t.path); } catch { /* on garde la dernière version connue */ } }
  await loadDocument(t.path, content);
  $('scroller').scrollTop = t.scroll || 0;
  markActiveFile();
}
async function switchTab(t) {
  closeDrawer();
  hideHome();
  if (t === doc) return;
  await stash();
  await activate(t);
}
async function openInTab(path, content, extra = {}) {
  await stash();
  const t = makeTab({ path, ...extra });
  const i = tabs.indexOf(doc);
  tabs.splice(i < 0 ? tabs.length : i + 1, 0, t);
  doc = t;
  await loadDocument(path, content);
  markActiveFile();
}
async function closeTab(t, { save = true } = {}) {
  if (t === doc && save) { await saveNow(); await titleToName(t); }
  const i = tabs.indexOf(t);
  if (i < 0) return;
  tabs.splice(i, 1);
  if (t === doc) {
    if (tabs.length) await activate(tabs[Math.min(i, tabs.length - 1)]);
    else { doc = makeTab(); await showHome(); }
  }
  renderTabs();
  markActiveFile();
}

/* ---------- Fichiers ---------- */
async function uniquePath(dir, base) {
  let p = fs.join(dir, `${base}.md`);
  let i = 2;
  while (await fs.exists(p)) p = fs.join(dir, `${base} ${i++}.md`);
  return p;
}

async function newNote(dir = selectedDir || notesFolder()) {
  await saveNow();
  if (vault.isVault(dir) && !(await ensureVault())) return;
  try {
    let p;
    if (vault.isVault(dir)) p = await vault.newFile(dir, 'Sans titre');
    else {
      await fs.mkdir(dir);
      p = await uniquePath(dir, 'Sans titre');
      await fs.writeText(p, '');
    }
    await openInTab(p, '');
    await refreshTree();
    closeDrawer();
    hideHome();
    pmView()?.focus();
  } catch (e) {
    toast(`Impossible de créer la note : ${fs.explain(e)}`, 5000);
  }
}

async function newFolder(dir = selectedDir || notesFolder()) {
  const name = await prompt('Nom du nouveau dossier', 'Nouveau dossier');
  const clean = name && name.replace(/[\\/:*?"<>|]/g, '').trim();
  if (!clean) return;
  if (vault.isVault(dir)) {
    if (!(await ensureVault())) return;
    try { selectedDir = await vault.mkdir(dir, clean); openDirs.add(dir); await refreshTree(); } catch (e) { toast(tr(e.message), 5000); }
    return;
  }
  const p = fs.join(dir, clean);
  if (await fs.exists(p)) { toast('Ce dossier existe déjà.'); return; }
  try {
    await fs.mkdir(p);
    openDirs.add(dir);
    selectedDir = p;
    await refreshTree();
  } catch (e) { toast(`Impossible de créer le dossier : ${fs.explain(e)}`, 5000); }
}

function openPath(p) { return queue(() => openPathNow(p)); }
/** Notes du coffre ouvertes pendant cette session : listées dans l'accueil, jamais écrites sur le disque */
const privRecent = [];
async function openPathNow(p) {
  if (vault.isVault(p)) { const i = privRecent.indexOf(p); if (i >= 0) privRecent.splice(i, 1); privRecent.unshift(p); privRecent.length = Math.min(privRecent.length, 8); }
  widget.opened(p);
  const open = tabs.find((t) => t.path === p);
  if (open) { await switchTab(open); return; }
  if (vault.isVault(p) && !vault.unlocked() && !(await ensureVault())) return;
  let content;
  try { content = await readNote(p); } catch (e) { toast(`Impossible d’ouvrir : ${fs.explain(e)}`, 5000); return; }
  try { await openInTab(p, content); } catch (e) {
    console.error(e);
    toast('Le fichier n’a pas pu être affiché.', 4000);
  }
  closeDrawer();
  hideHome();
}

const isInside = (p, dir) => p === dir || p.startsWith(`${dir}/`);
/** Le document ouvert suit son fichier (ou son dossier parent) quand il change de chemin. */
function afterPathChange(from, to) {
  widget.renamed(from, to);
  if (settings.recentFiles) settings.recentFiles = settings.recentFiles.map((x) => (x === from ? to : x.startsWith(`${from}/`) ? to + x.slice(from.length) : x));
  for (const t of tabs) {
    if (t.path && isInside(t.path, from)) t.path = to + t.path.slice(from.length);
  }
  if (doc.path) { settings.lastFile = doc.path; saveSettings(); }
  updateTitle();
  renderTabs();
  if (selectedDir && isInside(selectedDir, from)) selectedDir = to + selectedDir.slice(from.length);
}

async function renameEntry(p, isDir) {
  if (/\/\.scribis\/partage$/.test(arguments[0])) { toast(tr('L’espace Partagé ne peut pas être renommé ni supprimé.')); return; }
  const current = isDir ? fs.baseName(p) : noteName(p);
  const name = await prompt(isDir ? 'Renommer le dossier' : 'Renommer la note', current);
  const clean = name && name.replace(/[\\/:*?"<>|]/g, '').trim();
  if (!clean || clean === current) return;
  if (p === doc.path) await saveNow();
  if (vault.isVault(p)) {
    try { const to = await vault.rename(p, clean); afterPathChange(p, to); if (!isDir && doc.path === to) nameToTitle(noteName(to)); refreshTree(); } catch (e) { toast(tr(e.message), 5000); }
    return;
  }
  const ext = isDir ? '' : ((p.match(/\.[^./]+$/) || ['.md'])[0]);
  const target = fs.join(fs.dirName(p), `${clean}${ext}`);
  if (await fs.exists(target)) { toast('Ce nom est déjà utilisé.'); return; }
  try {
    await fs.rename(p, target);
    afterPathChange(p, target);
    if (!isDir && doc.path === target) nameToTitle(noteName(target));
    refreshTree();
  } catch (e) { toast(`Renommage impossible : ${fs.explain(e)}`, 5000); }
}
const renameCurrent = () => doc.path && renameEntry(doc.path, false);

async function deleteEntry(p, isDir) {
  if (/\/\.scribis\/partage$/.test(arguments[0])) { toast(tr('L’espace Partagé ne peut pas être renommé ni supprimé.')); return; }
  const label = isDir ? `le dossier « ${fs.baseName(p)} » et tout son contenu` : `« ${noteName(p)} »`;
  if (!(await confirmBox(`Supprimer ${label} ?`, 'Supprimer'))) return;
  try {
    if (vault.isVault(p)) await vault.remove(p); else await fs.remove(p, isDir);
    if (selectedDir && isInside(selectedDir, p)) selectedDir = null;
    for (const t of tabs.filter((x) => x.path && isInside(x.path, p))) {
      t.path = null; // plus rien à enregistrer
      await closeTab(t, { save: false });
    }
    refreshTree();
  } catch (e) { toast(`Suppression impossible : ${fs.explain(e)}`, 5000); }
}

/** Déplace une note ou un dossier ; recalcule les liens relatifs (images) d'une note déplacée. */
function relPath(fromDir, toAbs) {
  const a = fromDir.split('/').filter(Boolean);
  const b = toAbs.split('/').filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
}
function rewriteLinks(md, oldDir, newDir) {
  return md.replace(/(!?\[[^\]]*\]\()(<?)([^)\s>]+)(>?)/g, (m, pre, lt, url, gt) => {
    if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(url)) return m;
    let u = url;
    try { u = decodeURI(url); } catch { /* tel quel */ }
    const parts = [];
    for (const seg of `${oldDir}/${u}`.split('/')) {
      if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg);
    }
    let rel = relPath(newDir, `/${parts.join('/')}`);
    if (/\s/.test(rel)) rel = encodeURI(rel);
    return `${pre}${lt}${rel}${gt}`;
  });
}
async function moveEntry(from, destDir) {
  if (vault.isVault(from) || vault.isVault(destDir)) { toast(tr('Sur le téléphone, les notes ne passent pas d’un espace à l’autre : faites-le depuis le PC.'), 4500); return; }
  if (fs.dirName(from) === destDir || isInside(destDir, from)) return;
  const to = fs.join(destDir, fs.baseName(from));
  if (await fs.exists(to)) { toast('Un élément porte déjà ce nom dans ce dossier.'); return; }
  try {
    const tab = tabs.find((t) => t.path === from);
    if (tab === doc) await saveNow();
    await fs.rename(from, to);
    afterPathChange(from, to);
    if (MD_RE.test(to)) {
      const md = await fs.readText(to);
      const fixed = rewriteLinks(md, fs.dirName(from), destDir);
      if (fixed !== md) await fs.writeText(to, fixed);
      if (tab && fixed !== md) {
        if (tab === doc) { const top = $('scroller').scrollTop; await loadDocument(to, fixed); $('scroller').scrollTop = top; } else tab.text = fixed;
      }
    }
    openDirs.add(destDir);
    await refreshTree();
    toast(`Déplacé dans « ${destDir === notesFolder() ? 'racine' : fs.baseName(destDir)} »`);
  } catch (e) { toast(`Déplacement impossible : ${fs.explain(e)}`, 5000); }
}

/* ---------- Dupliquer, copier, coller ---------- */
let clipboardEntry = null; // { path, isDir }
async function uniqueCopy(destDir, name, isDir) {
  const ext = isDir ? '' : ((name.match(/\.[^.]+$/) || [''])[0]);
  const stem = isDir ? name : name.slice(0, name.length - ext.length);
  let p = fs.join(destDir, `${stem}${ext}`);
  if (!(await fs.exists(p))) return p;
  p = fs.join(destDir, `${stem} copie${ext}`);
  let i = 2;
  while (await fs.exists(p)) p = fs.join(destDir, `${stem} copie ${i++}${ext}`);
  return p;
}
async function copyEntry(from, isDir, destDir) {
  if (vault.isVault(from) || vault.isVault(destDir)) {
    if (!(vault.isVault(from) && vault.isVault(destDir)) || isDir) { toast(tr('Sur le téléphone, les notes ne passent pas d’un espace à l’autre : faites-le depuis le PC.'), 4500); return; }
    try { if (doc.path === from) await saveNow(); await vault.newFile(destDir, `${noteName(from)} copie`, await vault.read(from)); await refreshTree(); } catch (e) { toast(tr(e.message), 5000); }
    return;
  }
  if (isDir && isInside(destDir, from)) { toast('Impossible de coller un dossier dans lui-même.'); return; }
  try {
    if (tabs.some((t) => t.path === from) && doc.path === from) await saveNow();
    const to = await uniqueCopy(destDir, fs.baseName(from), isDir);
    await fs.copy(from, to);
    if (!isDir && MD_RE.test(to) && fs.dirName(from) !== destDir) {
      const md = await fs.readText(to);
      const fixed = rewriteLinks(md, fs.dirName(from), destDir);
      if (fixed !== md) await fs.writeText(to, fixed);
    }
    openDirs.add(destDir);
    await refreshTree();
    toast(`« ${fs.baseName(to).replace(MD_RE, '')} » créé`);
  } catch (e) { toast(`Copie impossible : ${fs.explain(e)}`, 5000); }
}

/* ---------- Tiroir : fichiers et plan ---------- */
const MD_RE = /\.(md|markdown|mdown|mkd|txt)$/i;
let selectedDir = null; // dossier cible des boutons « Nouvelle note / Nouveau dossier »
const openDirs = new Set();
async function walk(dir, depth = 0) {
  if (depth > 5) return [];
  let entries;
  try { entries = await fs.list(dir); } catch { return []; }
  const out = [];
  for (const e of entries) {
    if (e.name.startsWith('.') || e.name === 'assets' || e.name.endsWith('.scribis-tmp')) continue;
    const p = fs.join(dir, e.name);
    if (e.dir) out.push({ type: 'dir', name: e.name, path: p, children: await walk(p, depth + 1) });
    else if (isOpenable(e.name)) out.push({ type: 'file', name: e.name, path: p, mtime: e.mtime || 0 });
  }
  const coll = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
  return out.sort((a, b) => (a.type === b.type ? coll.compare(a.name, b.name) : a.type === 'dir' ? -1 : 1));
}
const flatten = (nodes) => nodes.flatMap((n) => (n.type === 'file' ? [n] : flatten(n.children)));
async function firstNote() {
  const files = flatten(await walk(notesFolder())).sort((a, b) => b.mtime - a.mtime);
  return files.length ? files[0].path : null;
}

const ICON_GLOBE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';
const ICON_LOCK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICON_UNLOCK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.7-1.5"/></svg>';
const ICON_CLOUD = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z"/></svg>';
const ICON_PLUS = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const closedSpaces = new Set(settings.closedSpaces || []);
const sharedRoot = () => fs.join(notesFolder(), '.scribis/partage');

async function refreshTree() {
  const box = $('file-tree');
  $('folder-name').textContent = notesFolder().replace(storageRoot, 'Stockage');
  const tree = await walk(notesFolder());
  const vs = await vault.status(notesFolder()).catch(() => ({ exists: false, unlocked: false }));
  const vtree = vs.unlocked ? vault.tree().children : [];
  const stree = (await fs.exists(sharedRoot())) ? await walk(sharedRoot()) : [];
  box.innerHTML = '';
  if (selectedDir && !vault.isVault(selectedDir) && !(await fs.exists(selectedDir))) selectedDir = null;
  updateTargetLabel();
  const build = (nodes, parent) => {
    for (const n of nodes) {
      const row = document.createElement('div');
      row.className = 'tree-item';
      row.dataset.path = n.path;
      row.dataset.type = n.type;
      if (n.type === 'dir') {
        const wrap = document.createElement('div');
        wrap.className = `tree-dir${openDirs.has(n.path) ? ' open' : ''}`;
        row.innerHTML = '<span class="twisty">▶</span><span class="tree-icon">📁</span>';
        row.append(n.name);
        row.classList.toggle('selected', selectedDir === n.path);
        const kids = document.createElement('div');
        kids.className = 'tree-children';
        build(n.children, kids);
        wrap.append(row, kids);
        parent.appendChild(wrap);
      } else {
        row.innerHTML = '<span class="twisty"></span>';
        const tag = document.createElement('span');
        tag.className = `tree-ext ext-${extFamily(n.name)}`;
        tag.textContent = extOf(n.name);
        row.append(stripExt(n.name), tag);
        parent.appendChild(row);
      }
    }
  };
  // Trois espaces, comme sur PC : Public (le dossier), Privé (coffre chiffré), Partagé
  const section = (key, label, icon, root, extra = '') => {
    const wrap = document.createElement('div');
    wrap.className = `tree-dir space space-${key}${closedSpaces.has(key) ? '' : ' open'}`;
    const head = document.createElement('div');
    head.className = 'tree-item space-head';
    head.dataset.path = root;
    head.dataset.type = 'dir';
    head.dataset.space = key;
    head.innerHTML = `<span class="twisty">▶</span><span class="space-icon">${icon}</span><span class="space-label">${label}</span>${extra}<button class="space-act" data-act="add" aria-label="${tr('Nouvelle note ou nouveau dossier')}">${ICON_PLUS}</button>`;
    head.classList.toggle('selected', selectedDir === root && root !== notesFolder());
    const kids = document.createElement('div');
    kids.className = 'tree-children space-body';
    wrap.append(head, kids);
    box.appendChild(wrap);
    return kids;
  };
  const pub = section('public', tr('Public'), ICON_GLOBE, notesFolder());
  if (!tree.length) pub.innerHTML = `<div class="tree-empty">${tr('Aucune note dans ce dossier.')}</div>`;
  else build(tree, pub);
  const priv = section('prive', tr('Privé'), vs.unlocked ? ICON_UNLOCK : ICON_LOCK, vault.PREFIX,
    vs.unlocked ? `<button class="space-act" data-act="lock" aria-label="${tr('Verrouiller le coffre')}">${ICON_LOCK}</button>` : '');
  if (!vs.exists) priv.innerHTML = `<div class="space-hint">${tr('Notes chiffrées, illisibles sans votre clé.')}<br><button class="space-btn" data-act="create-vault">${tr('Créer le coffre…')}</button></div>`;
  else if (!vs.unlocked) priv.innerHTML = `<div class="space-hint">${tr('Coffre verrouillé.')}<br><button class="space-btn" data-act="unlock">${tr('Déverrouiller…')}</button></div>`;
  else if (!vtree.length) priv.innerHTML = `<div class="tree-empty">${tr('Aucune note dans le coffre.')}</div>`;
  else build(vtree, priv);
  const shr = section('partage', tr('Partagé'), ICON_CLOUD, sharedRoot(), syncCfg() ? `<span class="space-soon">GitHub</span>` : '');
  if (!stree.length) shr.innerHTML = `<div class="tree-empty">${tr(syncCfg() ? 'Notes à partager, synchronisées avec GitHub.' : 'Notes à partager. Activez la synchronisation GitHub dans les Paramètres.')}</div>`;
  else build(stree, shr);
  markActiveFile();
}
/* Bouton + d'un espace (ou du dossier) : nouvelle note ou nouveau dossier */
function spaceAdd(dir) {
  const where = dir === notesFolder() ? tr('Public') : vault.isVault(dir) ? tr('Privé') : dir === sharedRoot() ? tr('Partagé') : fs.baseName(dir);
  sheet(`<div class="sheet-title">${where.replace(/</g, '&lt;')}</div>
    <button class="sheet-item" data-a="note">＋&nbsp; ${tr('Nouvelle note')}</button>
    <button class="sheet-item" data-a="dir">＋&nbsp; ${tr('Nouveau dossier')}</button>`);
  $('sheet').querySelectorAll('[data-a]').forEach((b) => {
    b.onclick = async () => {
      closeSheet();
      if (dir === sharedRoot()) await fs.mkdir(dir).catch(() => {});
      if (b.dataset.a === 'note') newNote(dir); else newFolder(dir);
    };
  });
}
function markActiveFile() {
  document.querySelectorAll('#file-tree .tree-item').forEach((el) => el.classList.toggle('active', el.dataset.path === doc.path));
}
function updateTargetLabel() {
  $('btn-paste').hidden = !clipboardEntry;
}
function tapRow(row, e) {
  const p = row.dataset.path;
  const act = e && e.target.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'add') spaceAdd(p);
    else if (a === 'lock') { lockVault(); }
    else if (a === 'unlock') ensureVault();
    else if (a === 'create-vault') createVaultDialog();
    return;
  }
  if (row.classList.contains('space-head')) {
    const wrap = row.parentElement;
    wrap.classList.toggle('open');
    if (wrap.classList.contains('open')) closedSpaces.delete(row.dataset.space); else closedSpaces.add(row.dataset.space);
    settings.closedSpaces = [...closedSpaces];
    saveSettings();
    selectedDir = row.dataset.space === 'public' ? null : p;
    return;
  }
  if (row.dataset.type === 'dir') {
    const wrap = row.parentElement;
    wrap.classList.toggle('open');
    if (wrap.classList.contains('open')) openDirs.add(p); else openDirs.delete(p);
    selectedDir = selectedDir === p && !wrap.classList.contains('open') ? null : p;
    document.querySelectorAll('#file-tree .tree-item.selected').forEach((el) => el.classList.remove('selected'));
    if (selectedDir) row.classList.add('selected');
    updateTargetLabel();
  } else openPath(p);
}

/* Appui long : menu ; appui long puis glisser : déplacer dans un dossier */
const treeBox = $('file-tree');
let press = null;
const LONG = 450;
treeBox.addEventListener('touchstart', (e) => {
  const row = e.target.closest('.tree-item');
  if (!row) return;
  const t = e.touches[0];
  press = { row, x: t.clientX, y: t.clientY, armed: false, dragging: false, ghost: null, target: null };
  press.timer = setTimeout(() => {
    if (!press) return;
    press.armed = true;
    row.classList.add('pressed');
    if (navigator.vibrate) navigator.vibrate(15);
  }, LONG);
}, { passive: true });
treeBox.addEventListener('touchmove', (e) => {
  if (!press) return;
  const t = e.touches[0];
  const moved = Math.hypot(t.clientX - press.x, t.clientY - press.y) > 8;
  if (!press.armed) { if (moved) { clearTimeout(press.timer); press = null; } return; } // défilement normal
  e.preventDefault();
  if (!press.dragging && moved) {
    press.dragging = true;
    press.ghost = document.createElement('div');
    press.ghost.className = 'drag-ghost';
    press.ghost.textContent = press.row.textContent.replace('▶', '').trim();
    document.body.appendChild(press.ghost);
  }
  if (press.dragging) {
    press.ghost.style.transform = `translate(${t.clientX + 12}px, ${t.clientY - 18}px)`;
    const under = document.elementFromPoint(t.clientX, t.clientY);
    const dirRow = under && under.closest('#file-tree .tree-item[data-type="dir"]');
    const inTree = under && under.closest('#file-tree');
    const target = dirRow ? dirRow.dataset.path : inTree ? notesFolder() : null;
    document.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
    if (target && !isInside(target, press.row.dataset.path)) {
      press.target = target;
      (dirRow || treeBox).classList.add('drop-target');
    } else press.target = null;
  }
}, { passive: false });
treeBox.addEventListener('touchend', (e) => {
  if (!press) return;
  clearTimeout(press.timer);
  const p = press;
  press = null;
  p.row.classList.remove('pressed');
  document.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
  if (p.ghost) p.ghost.remove();
  if (p.dragging) {
    e.preventDefault();
    if (p.target) moveEntry(p.row.dataset.path, p.target);
  } else if (p.armed) {
    e.preventDefault();
    entryActions(p.row);
  }
  // simple appui : laissé à l'événement « click »
});
treeBox.addEventListener('click', (e) => {
  const hint = e.target.closest('.space-hint [data-act]');
  if (hint) { if (hint.dataset.act === 'unlock') ensureVault(); else createVaultDialog(); return; }
  const row = e.target.closest('.tree-item');
  if (row) tapRow(row, e);
});
treeBox.addEventListener('contextmenu', (e) => e.preventDefault()); // le menu est géré par l'appui long

function entryActions(row) {
  const p = row.dataset.path;
  const isDir = row.dataset.type === 'dir';
  if (row.classList.contains('space-head')) { spaceAdd(p); return; }
  const title = isDir ? fs.baseName(p) : noteName(p);
  sheet(`<div class="sheet-title">${title.replace(/</g, '&lt;')}</div>
    ${isDir ? `<button class="sheet-item" data-a="note">＋&nbsp; ${tr('Nouvelle note ici')}</button><button class="sheet-item" data-a="dir">＋&nbsp; ${tr('Nouveau dossier ici')}</button><div class="sheet-sep"></div>` : `<button class="sheet-item" data-a="open">${tr('Ouvrir')}</button>`}
    <button class="sheet-item" data-a="dup">⧉&nbsp; ${tr('Dupliquer')}</button>
    <button class="sheet-item" data-a="copy">⎘&nbsp; ${tr('Copier')}</button>
    ${clipboardEntry ? `<button class="sheet-item" data-a="paste">📋&nbsp; Coller « ${stripExt(fs.baseName(clipboardEntry.path)).replace(/</g, '&lt;')} »${isDir ? ' dans ce dossier' : ' à côté'}</button>` : ''}
    <button class="sheet-item" data-a="rename">✎&nbsp; ${tr('Renommer')}</button>
    <button class="sheet-item danger" data-a="delete">🗑&nbsp; ${tr('Supprimer')}</button>
    <p class="sheet-hint">Astuce : appui long puis glisser pour déplacer dans un dossier.</p>`);
  const act = {
    open: () => openPath(p), note: () => newNote(p), dir: () => newFolder(p),
    rename: () => renameEntry(p, isDir), delete: () => deleteEntry(p, isDir),
    dup: () => copyEntry(p, isDir, dirOf(p)),
    copy: () => { clipboardEntry = { path: p, isDir }; toast('Copié : appui long sur un dossier → Coller'); },
    paste: () => copyEntry(clipboardEntry.path, clipboardEntry.isDir, isDir ? p : dirOf(p)),
  };
  $('sheet').querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => { closeSheet(); act[b.dataset.a](); }; });
}

const updateOutline = debounce(() => {
  const nav = $('outline');
  nav.innerHTML = '';
  const hs = [...document.querySelectorAll('#editor .ProseMirror :is(h1,h2,h3,h4,h5,h6)')].filter((h) => h.textContent.trim());
  if (!hs.length) { nav.innerHTML = '<div class="tree-empty">Les titres du document apparaîtront ici.</div>'; return; }
  for (const h of hs) {
    const a = document.createElement('a');
    a.textContent = h.textContent.trim();
    a.dataset.level = h.tagName[1];
    a.onclick = () => {
      closeDrawer();
      const sc = $('scroller');
      sc.scrollTop += h.getBoundingClientRect().top - sc.getBoundingClientRect().top - 16;
    };
    nav.appendChild(a);
  }
}, 250);

function showTab(tab) {
  settings.tab = tab;
  saveSettings();
  document.querySelectorAll('.dr-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.dr-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tab}`));
}
document.querySelectorAll('.dr-tab').forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });

/* ---------- Recherche dans la note ou dans tout le dossier ---------- */
const sideSearch = setupSideSearch({
  input: $('sb-search-input'),
  clear: $('sb-search-clear'),
  scope: $('sb-search-scope'),
  results: $('search-results'),
  getView: () => (mode === 'visual' ? pmView() : null),
  scrollTo: (view) => {
    requestAnimationFrame(() => {
      try {
        const c = view.coordsAtPos(view.state.selection.from);
        const sc = $('scroller');
        const r = sc.getBoundingClientRect();
        sc.scrollTop += c.top - r.top - r.height * 0.3;
      } catch { /* hors écran */ }
    });
  },
  searchFolder: async (term) => {
    const out = [];
    for (const f of flatten(await walk(notesFolder()))) {
      let text;
      try { text = await fs.readText(f.path); } catch { continue; }
      const r = searchInText(text, term);
      const name = stripExt(f.name);
      if (r.count) {
        const rel = fs.dirName(f.path).slice(notesFolder().length).replace(/^\//, '');
        out.push({ path: f.path, name, rel, count: r.count, hits: r.hits });
      }
    }
    return out.sort((a, b) => b.count - a.count);
  },
  openFile: async (p) => { await openPath(p); },
  onActive: (on) => body.classList.toggle('searching', on),
});
setupRipple();

function openDrawer() {
  pmView()?.dom.blur();
  saveNow().then(() => titleToName(doc));
  body.classList.add('drawer-open');
  $('scrim').hidden = false;
  refreshTree();
}
function closeDrawer() {
  body.classList.remove('drawer-open');
  $('scrim').hidden = true;
}
$('btn-menu').onclick = openDrawer;
$('scrim').onclick = closeDrawer;
$('dr-add').onclick = () => spaceAdd(selectedDir || notesFolder());
$('dr-refresh').onclick = async () => { const b = $('dr-refresh'); b.classList.add('spin'); await refreshTree(); runSync(); setTimeout(() => b.classList.remove('spin'), 500); };
$('dr-settings').onclick = () => openSettings();
// le logo ouvre la fenêtre de crédits
$('dr-logo').onclick = () => showCredits(__APP_VERSION__);
document.querySelector('#home .home-brand').onclick = () => showCredits(__APP_VERSION__);
// appui long sur une image : la supprimer (ou modifier le dessin)
window.addEventListener('scribis-image-menu', (e) => {
  const { block, drawing } = e.detail;
  const v = pmView();
  if (!v) return;
  v.dom.blur();
  sheet(`<div class="sheet-title">${tr('Image')}</div>
    ${drawing ? `<button class="sheet-item" data-a="draw">✎&nbsp; ${tr('Modifier le dessin')}</button>` : ''}
    <button class="sheet-item danger" data-a="del">🗑&nbsp; ${tr('Supprimer l’image')}</button>`);
  $('sheet').querySelectorAll('[data-a]').forEach((b) => {
    b.onclick = () => {
      closeSheet();
      if (b.dataset.a === 'del') { if (deleteImage(v, block)) { afterChange(); toast(tr('Image supprimée'), 2500); } }
      if (b.dataset.a === 'draw') {
        const img = block.querySelector('img[src]');
        let src = img.getAttribute('src');
        try { const pos = v.posAtDOM(block, 0); const n = v.state.doc.nodeAt(pos) || v.state.doc.nodeAt(pos - 1); if (n && n.attrs.src) src = n.attrs.src; } catch { /* attribut affiché */ }
        window.dispatchEvent(new CustomEvent('scribis-draw-edit', { detail: { src, url: img.currentSrc || img.src } }));
      }
    };
  });
});
$('btn-paste').onclick = () => clipboardEntry && copyEntry(clipboardEntry.path, clipboardEntry.isDir, selectedDir || notesFolder());
$('title-wrap').onclick = renameCurrent;

// Balayer vers la droite pour ouvrir le tiroir, vers la gauche pour le fermer.
// Ignoré dans les tableaux, blocs de code et zones qui défilent horizontalement.
let swipe = null;
window.addEventListener('touchstart', (e) => {
  const t = e.touches[0];
  const blocked = e.touches.length > 1 || e.target.closest('table, .milkdown-code-block, .cm-editor, #toolbar, #findbar, #sheet, #modal, .tbl-layer, #file-tree .tree-item.pressed, .note-compose, .sticky, .draw-page, .milkdown-image-block');
  swipe = blocked ? null : { x: t.clientX, y: t.clientY, open: body.classList.contains('drawer-open'), panel: body.classList.contains('panel-open'), at: Date.now() };
}, { passive: true });
window.addEventListener('touchend', (e) => {
  if (!swipe || press) { swipe = null; return; }
  const t = e.changedTouches[0];
  const dx = t.clientX - swipe.x;
  const dy = Math.abs(t.clientY - swipe.y);
  const quick = Date.now() - swipe.at < 600;
  const sel = window.getSelection();
  const selecting = sel && !sel.isCollapsed && !swipe.open;
  if (quick && !selecting && dy < Math.abs(dx) * 0.5) {
    if (swipe.panel) { if (dx > 60) closePanel(); }
    else if (swipe.open) { if (dx < -70) closeDrawer(); }
    else if (dx > 70 && $('home').hidden) openDrawer();
    else if (dx < -70 && $('home').hidden) openPanel();
  }
  swipe = null;
}, { passive: true });

/* ---------- Choix du dossier des notes ---------- */
async function pickFolder() {
  let cur = notesFolder();
  if (!(await fs.exists(cur))) cur = storageRoot;
  const render = async () => {
    let entries = [];
    try { entries = (await fs.list(cur)).filter((e) => e.dir && !e.name.startsWith('.')); } catch { /* illisible */ }
    entries.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
    const up = cur !== storageRoot ? '<button data-up="1">⬑ Dossier parent</button>' : '';
    modal(`<h2>Dossier des notes</h2>
      <p class="folder-path">${cur.replace(storageRoot, 'Stockage interne')}</p>
      <div class="folder-list">${up}${entries.map((e) => `<button data-name="${e.name.replace(/"/g, '&quot;')}">📁 ${e.name}</button>`).join('') || '<p style="padding:12px;color:var(--text-faint)">Aucun sous-dossier</p>'}</div>
      <div class="modal-row">
        <button class="btn-ghost" id="fold-new">Nouveau dossier</button>
        <button class="btn-primary" id="fold-ok">Choisir ce dossier</button>
      </div>`);
    const box = $('modal');
    box.querySelectorAll('.folder-list button').forEach((b) => {
      b.onclick = () => { cur = b.dataset.up ? fs.dirName(cur) : fs.join(cur, b.dataset.name); render(); };
    });
    $('fold-new').onclick = async () => {
      const name = await prompt('Nom du nouveau dossier', 'Scribis');
      if (!name) return render();
      cur = fs.join(cur, name.replace(/[\\/:*?"<>|]/g, ''));
      await fs.mkdir(cur);
      render();
    };
    $('fold-ok').onclick = async () => {
      settings.folder = cur;
      widget.folder();
      saveSettings();
      closeModal();
      await refreshTree();
      toast('Dossier des notes changé');
    };
  };
  render();
}

/* ---------- Barre d'outils ---------- */
const I = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const TOOLS = [
  ['undo', I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'), 'Annuler'],
  ['redo', I('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'), 'Rétablir'],
  'sep',
  ['nextcell', I('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 5v14"/><path d="M14.5 12h5M17.5 9.5l2.5 2.5-2.5 2.5"/>'), 'Case suivante du tableau'],
  ['heading', 'H', 'Titre (H1 → H2 → H3 → texte)'],
  ['strong', 'B', 'Gras'],
  ['em', '<i style="font-family:serif">I</i>', 'Italique'],
  ['strike', '<s>S</s>', 'Barré'],
  ['underline', ICON_UNDERLINE, 'Souligné'],
  ['highlight', ICON_HIGHLIGHT, 'Surligner'],
  ['relief', ICON_RELIEF, 'Relief'],
  ['flou', ICON_BLUR, 'Flou'],
  ['code', I('<path d="M8 8l-4 4 4 4M16 8l4 4-4 4"/>'), 'Code'],
  ['link', I('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'), 'Lien'],
  'sep',
  ['ul', I('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>'), 'Liste à puces'],
  ['ol', I('<path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 14.5a1.5 1.5 0 0 1 3 .5c0 1-3 2.5-3 3.5h3"/>'), 'Liste numérotée'],
  ['task', I('<rect x="3.5" y="4" width="6" height="6" rx="1.2"/><path d="M5 7l1.2 1.2L8.3 6M13 7h8M3.5 14h6v6h-6zM13 17h8"/>'), 'Liste de tâches'],
  ['outdent', I('<path d="M21 6H11M21 12H11M21 18H11M7 9l-3 3 3 3"/>'), 'Désindenter'],
  ['indent', I('<path d="M21 6H11M21 12H11M21 18H11M4 9l3 3-3 3"/>'), 'Indenter'],
  'sep',
  ['quote', I('<path d="M7 7H4v6h4v-2c0 3-1 4-3 5M17 7h-3v6h4v-2c0 3-1 4-3 5"/>'), 'Citation'],
  ['codeblock', I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 10l-2 2 2 2M15 10l2 2-2 2"/>'), 'Bloc de code'],
  ['table', I('<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10M15 9.5v10"/>'), 'Tableau'],
  ['math', I('<path d="M18 5H7l5 7-5 7h11"/>'), 'Formule'],
  ['image', I('<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8 8"/>'), 'Image'],
  ['reply', I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5V20"/>'), 'Répondre'],
  ['draw', I('<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/>'), 'Dessin'],
  ['scan', I('<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M8 9.5h8M8 12h8M8 14.5h5"/>'), 'Scanner du texte'],
  ['hr', I('<path d="M4 12h16"/>'), 'Ligne horizontale'],
  ['align', ALIGN_ICONS.left, 'Alignement'],
];
const bar = $('toolbar');
bar.innerHTML = TOOLS.map((t) => (t === 'sep' ? '<span class="sep"></span>' : `<button data-t="${t[0]}" aria-label="${t[2]}">${t[1]}</button>`)).join('');
bar.querySelector('[data-t="nextcell"]').hidden = true;
bar.addEventListener('mousedown', (e) => e.preventDefault()); // garde le clavier ouvert
bar.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-t]');
  if (!b || mode !== 'visual' || !crepe) return;
  const v = pmView();
  if (!v.hasFocus()) v.focus();
  tool(b.dataset.t, v);
  updateToolbarState();
});

function headingLevel(v) {
  const p = v.state.selection.$from.parent;
  return p.type.name === 'heading' ? p.attrs.level : 0;
}
function inList(v) {
  const { $from } = v.state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'list_item') return true;
  return false;
}
function tool(t, v) {
  switch (t) {
    case 'undo': return pmUndo(v.state, v.dispatch);
    case 'redo': return pmRedo(v.state, v.dispatch);
    case 'nextcell': // comme Tab : case suivante, nouvelle ligne depuis la dernière case
      return v.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true }));
    case 'scan': return startScan();
    case 'draw': return startDrawing();
    case 'reply': { const v = pmView(); if (v && !replyTo(v)) toast(tr('Placez le curseur dans un paragraphe ou une liste pour y répondre.'), 3500); return; }
    case 'heading': { const l = headingLevel(v); return run(wrapInHeadingCommand.key, l === 0 ? 1 : l >= 3 ? 0 : l + 1); }
    case 'strong': return run(toggleStrongCommand.key);
    case 'em': return run(toggleEmphasisCommand.key);
    case 'strike': return run(toggleStrikethroughCommand.key);
    case 'underline': return toggleNamedMark(v, 'underline');
    case 'relief': return toggleNamedMark(v, 'relief');
    case 'flou': return toggleNamedMark(v, 'flou');
    case 'highlight': {
      if (v.state.selection.empty) { toast('Sélectionnez d’abord du texte à surligner.'); return undefined; }
      const r = bar.querySelector('[data-t="highlight"]').getBoundingClientRect();
      return openHighlightPicker(v, { left: r.left + r.width / 2, top: r.top, bottom: Infinity }); // toujours au-dessus de la barre
    }
    case 'code': return run(toggleInlineCodeCommand.key);
    case 'link': return run(toggleLinkCommand.key);
    case 'ul': return run(wrapInBulletListCommand.key);
    case 'ol': return run(wrapInOrderedListCommand.key);
    case 'task': {
      run(wrapInBulletListCommand.key);
      const { $from } = v.state.selection;
      for (let d = $from.depth; d > 0; d--) {
        const node = $from.node(d);
        if (node.type.name === 'list_item') { v.dispatch(v.state.tr.setNodeMarkup($from.before(d), undefined, { ...node.attrs, checked: false })); break; }
      }
      return undefined;
    }
    case 'indent': return inList(v) ? run(sinkListItemCommand.key) : v.dispatch(v.state.tr.insertText('    '));
    case 'outdent': return inList(v) ? run(liftListItemCommand.key) : outdent(v);
    case 'quote': return run(wrapInBlockquoteCommand.key);
    case 'codeblock': return run(createCodeBlockCommand.key, '');
    case 'table': return run(insertTableCommand.key, { row: 3, col: 3 });
    case 'math': return run(createCodeBlockCommand.key, 'LaTeX');
    case 'image': return crepe.editor.action((ctx) => callCommand(addBlockTypeCommand.key, { nodeType: imageBlockSchema.type(ctx) })(ctx));
    case 'hr': return run(insertHrCommand.key);
    case 'align': {
      const cur = currentAlign(v.state);
      return setAlign(v, ALIGNS[(ALIGNS.indexOf(cur) + 1) % ALIGNS.length]);
    }
    default: return undefined;
  }
}
function updateToolbarState() {
  const v = pmView();
  if (!v) return;
  const l = headingLevel(v);
  const $f = v.state.selection.$from;
  let inTable = false;
  for (let d = $f.depth; d > 0; d--) if ($f.node(d).type.name === 'table') { inTable = true; break; }
  bar.querySelector('[data-t="nextcell"]').hidden = !inTable;
  const hb = bar.querySelector('[data-t="heading"]');
  hb.textContent = l ? `H${l}` : 'H';
  hb.classList.toggle('on', l > 0);
  const marks = v.state.storedMarks || v.state.selection.$from.marks();
  const has = (name) => marks.some((m) => m.type.name === name);
  bar.querySelector('[data-t="strong"]').classList.toggle('on', has('strong'));
  bar.querySelector('[data-t="em"]').classList.toggle('on', has('emphasis'));
  bar.querySelector('[data-t="strike"]').classList.toggle('on', has('strike_through'));
  bar.querySelector('[data-t="code"]').classList.toggle('on', has('inlineCode'));
  const act = activeMarks(v.state);
  for (const n of ['underline', 'highlight', 'relief', 'flou']) bar.querySelector(`[data-t="${n}"]`).classList.toggle('on', act.has(n));
  bar.querySelector('[data-t="align"]').innerHTML = ALIGN_ICONS[currentAlign(v.state)];
}

// Clavier fermé (bouton retour) : on quitte aussi la zone de texte, sans faire défiler la note
function releaseEditorFocus() {
  const a = document.activeElement;
  if (!a || !a.closest('#editor, #source')) return;
  const sc = $('scroller');
  const top = sc.scrollTop;
  a.blur();
  window.getSelection()?.removeAllRanges();
  requestAnimationFrame(() => { sc.scrollTop = top; });
}
// La page elle-même ne défile jamais (seule la note défile) : évite les recadrages à l'ouverture du clavier
window.addEventListener('scroll', () => { if (window.scrollY || window.scrollX) window.scrollTo(0, 0); });

// Clavier : si la WebView n'est pas redimensionnée par Android (mode bord à bord),
// on remonte la barre d'outils de la hauteur du clavier.
let baseHeight = window.innerHeight;
window.addEventListener('orientationchange', () => setTimeout(() => { baseHeight = window.innerHeight; }, 400));
if (fs.isNative) {
  Keyboard.addListener('keyboardDidShow', (info) => {
    setTimeout(() => {
      const shrink = Math.max(0, baseHeight - window.innerHeight);
      const kb = Math.max(0, (info.keyboardHeight || 0) - shrink);
      document.documentElement.style.setProperty('--kb', `${kb > 40 ? kb : 0}px`);
      body.classList.add('kb-open');
      tableUi.refresh();
    }, 120);
  }).catch(() => {});
  Keyboard.addListener('keyboardWillHide', () => {
    document.documentElement.style.setProperty('--kb', '0px');
    body.classList.remove('kb-open');
    releaseEditorFocus();
  }).catch(() => {});
} else if (window.visualViewport) {
  let wasOpen = false;
  const onVV = () => {
    const kb = Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop);
    document.documentElement.style.setProperty('--kb', `${kb > 80 ? kb : 0}px`);
    if (wasOpen && kb <= 80) releaseEditorFocus();
    wasOpen = kb > 80;
  };
  window.visualViewport.addEventListener('resize', onVV);
  window.visualViewport.addEventListener('scroll', onVV);
}

/* ---------- Mode source ---------- */
function leaveSourceUi() {
  destroySource();
  mode = 'visual';
  $('source').hidden = true;
  $('editor').hidden = false;
  body.classList.remove('source-mode', 'code-mode');
}
async function toggleSource() {
  if (doc.code) { toast(tr('Ce fichier s’affiche toujours en mode source.')); return; }
  if (mode === 'visual') {
    const text = currentMarkdown();
    mode = 'source';
    $('editor').hidden = true;
    $('source').hidden = false;
    body.classList.add('source-mode');
    tableUi.hide();
    createSource($('source'), text, isDark(), afterChange);
  } else {
    const { front: rawFront, body: b } = splitFrontMatter(sourceText());
    const { front, meta } = extractMeta(rawFront);
    doc.front = front;
    doc.meta = meta;
    applyDocMeta();
    leaveSourceUi();
    await mountEditor(b, meta);
  }
  afterChange();
}

/* ---------- Partage / export ---------- */
async function shareFile(name, content, mime) {
  if (!fs.isNative) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name;
    a.click();
    return;
  }
  const dir = await fs.cacheDir();
  const p = fs.join(dir, name);
  await fs.writeText(p, content);
  await Share.share({ title: name, files: [`file://${p}`], dialogTitle: 'Partager' });
}
function cleanMarkdown(md) {
  const { front, body: b } = splitFrontMatter(md);
  const f = extractMeta(front).front;
  const rest = b.replace(/^\n+/, '');
  return f ? `${f.replace(/\n*$/, '\n')}\n${rest}` : rest;
}
async function shareMarkdown() {
  await saveNow();
  try { await shareFile(`${tabLabel(doc)}.md`, cleanMarkdown(currentMarkdown()), 'text/markdown'); } catch (e) { if (!/cancel/i.test(String(e))) toast(String(e.message || e)); }
}
async function shareHtml() {
  try {
    toast('Préparation…');
    const html = await buildHtml(currentMarkdown(), { title: tabLabel(doc) });
    await shareFile(`${tabLabel(doc)}.html`, html, 'text/html');
  } catch (e) { if (!/cancel/i.test(String(e))) toast(String(e.message || e)); }
}

/* ---------- Menu ⋮ ---------- */
function sheet(html) {
  const card = $('sheet').querySelector('.sheet-card');
  card.innerHTML = html;
  card.style.transform = '';
  $('sheet').hidden = false;
  card.scrollTop = 0;
}
const closeSheet = () => { $('sheet').hidden = true; };
$('sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
// La languette du haut se tire vers le bas pour fermer (comme partout ailleurs sur Android)
{
  const card = $('sheet').querySelector('.sheet-card');
  let drag = null;
  card.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    const r = card.getBoundingClientRect();
    // depuis la languette (haut de la carte), ou n'importe où si la carte est tout en haut de son défilement
    if (e.touches.length > 1 || e.target.closest('select, input, textarea')) return;
    if (t.clientY - r.top > 44 && card.scrollTop > 0) return;
    drag = { y: t.clientY, at: Date.now(), dy: 0, fromGrip: t.clientY - r.top <= 44 };
  }, { passive: true });
  card.addEventListener('touchmove', (e) => {
    if (!drag) return;
    const dy = e.touches[0].clientY - drag.y;
    if (!drag.fromGrip && (card.scrollTop > 0 || dy < 0)) { drag = null; card.style.transform = ''; return; }
    drag.dy = Math.max(0, dy);
    card.style.transition = 'none';
    card.style.transform = `translateY(${drag.dy}px)`;
    if (drag.dy > 4 && e.cancelable) e.preventDefault();
  }, { passive: false });
  const end = () => {
    if (!drag) return;
    const fast = drag.dy > 40 && Date.now() - drag.at < 250;
    const shut = drag.dy > Math.min(140, card.offsetHeight * 0.3) || fast;
    card.style.transition = 'transform 0.18s ease';
    card.style.transform = shut ? 'translateY(100%)' : '';
    drag = null;
    if (shut) setTimeout(() => { closeSheet(); card.style.transform = ''; card.style.transition = ''; }, 180);
  };
  card.addEventListener('touchend', end);
  card.addEventListener('touchcancel', end);
}

/* ---------- Page de dessin : ouverte comme un onglet, insérée dans la note en PNG (et modifiable ensuite) ---------- */
let drawing = null; // { ctl, origin }
function startDrawing(edit = null) {
  if (drawing) { showDrawing(); return; }
  if (mode !== 'visual' || !crepe) return;
  pmView()?.dom.blur();
  const origin = doc;
  const ctl = openDrawing({
    mode: 'tab',
    initial: edit && edit.data,
    onInsert: async (blob) => {
      try {
        if (doc !== origin && tabs.includes(origin)) await queue(() => switchTab(origin));
        if (doc !== origin) return;
        const src = await uploadImage(new File([blob], 'dessin.png', { type: 'image/png' }));
        const v = pmView();
        if (!v) return;
        let pos = null;
        if (edit) v.state.doc.descendants((n, p) => { if (pos == null && n.type.name === 'image-block' && n.attrs.src === edit.src) pos = p; return pos == null; });
        if (pos != null) {
          v.dispatch(v.state.tr.setNodeMarkup(pos, null, { ...v.state.doc.nodeAt(pos).attrs, src, alt: 'Dessin' }));
          // l'ancienne image du dessin est supprimée (elle est remplacée)
          if (doc.path && !vault.isVault(doc.path) && /^assets\/dessin-[^/]+\.png$/i.test(edit.src)) fs.remove(fs.join(fs.dirName(doc.path), edit.src)).catch(() => {});
        } else insertImageBlock(v, src, 'Dessin');
        afterChange();
      } catch (e) { toast(tr(e.message || String(e)), 5000); }
    },
    onClose: () => { drawing = null; renderTabs(); },
  });
  drawing = { ctl, origin };
  renderTabs();
}
function showDrawing() {
  if (!drawing) return;
  hideHome();
  drawing.ctl.show();
  renderTabs();
}
function hideDrawing() {
  if (drawing && !drawing.ctl.el.hidden) { drawing.ctl.hide(); renderTabs(); }
}
window.addEventListener('scribis-draw-edit', async (e) => {
  const { src, url } = e.detail;
  if (drawing) { showDrawing(); toast(tr('Un dessin est déjà ouvert : insérez-le ou fermez-le d’abord.'), 4000); return; }
  try {
    const data = extractDrawing(await (await fetch(url)).arrayBuffer());
    if (!data) { toast(tr('Cette image n’a pas été faite avec la page de dessin de Scribis : elle ne peut pas être modifiée.'), 5000); return; }
    startDrawing({ src, data });
  } catch (err) { toast(tr(err.message || String(err)), 5000); }
});

/* ---------- Scanner du texte : photo → lecture → relecture → insertion ---------- */
function pickPhoto(camera) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    if (camera) inp.setAttribute('capture', 'environment');
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      if (!f) return resolve(null);
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.readAsDataURL(f);
    };
    inp.click();
  });
}
async function startScan() {
  if (mode !== 'visual' || !crepe) return;
  pmView()?.dom.blur();
  sheet(`<div class="sheet-title">${tr('Scanner du texte')}</div>
    <button class="sheet-item" data-a="camera">📷&nbsp; ${tr('Prendre une photo')}</button>
    <button class="sheet-item" data-a="gallery">🖼&nbsp; ${tr('Choisir une image')}</button>`);
  $('sheet').querySelectorAll('[data-a]').forEach((b) => {
    b.onclick = () => { closeSheet(); scanFrom(b.dataset.a === 'camera'); };
  });
}
/** Photo → recadrage → lecture → relecture ; « Reprendre la photo » relance depuis le début. */
async function scanFrom(camera) {
  const img = await pickPhoto(camera);
  if (!img) return;
  const small = await shrinkImage(img, 2400);
  const cropped = await cropImage(small, { retake: camera });
  if (cropped === 'retake') { scanFrom(camera); return; }
  if (!cropped) return;
  const ready = await shrinkImage(cropped); // ML Kit lit mieux la photo en couleurs, juste réduite
  scanReview({
    image: ready,
    recognize: async () => (await OcrNative.recognize({ image: ready })).text,
    onInsert: (text, keep) => { const v = pmView(); if (v) { insertText(v, text, keep); afterChange(); } },
    onRetake: () => scanFrom(camera),
  });
}

/* ---------- Panneau de droite (balayer de droite à gauche) : actions sur la note ---------- */
const PI = (d) => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
function renderPanel() {
  const paysage = doc.meta.orientation === 'paysage';
  const items = [
    ['home', PI('<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'), 'Accueil'],
    ['new', PI('<path d="M12 5v14M5 12h14"/>'), 'Nouvelle note'],
    tabs.includes(doc) && ['close', PI('<path d="M6 6l12 12M18 6L6 18"/>'), 'Fermer cet onglet'],
    doc.path && ['rename', PI('<path d="M4 20h4L19 9l-4-4L4 16z"/>'), 'Renommer'],
    '-',
    ['note', PI('<path d="M4 4h16v10l-6 6H4z"/><path d="M20 14h-6v6"/>'), 'Nouveau pense-bête'],
    (doc.meta.pensebetes || []).some((n) => n.h) && ['notes-show', PI('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'), 'Afficher les pense-bêtes rangés'],
    ['orient', PI(paysage ? '<rect x="7" y="3" width="10" height="18" rx="2"/>' : '<rect x="3" y="7" width="18" height="10" rx="2"/>'), paysage ? 'Page en portrait' : 'Page en paysage'],
    ['color', PI('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'), 'Couleur du document'],
    ['source', PI('<path d="M8 8l-4 4 4 4M16 8l4 4-4 4"/>'), mode === 'source' ? 'Revenir au mode visuel' : 'Mode source'],
    '-',
    ['share-md', PI('<path d="M12 15V3M7 8l5-5 5 5M5 14v6h14v-6"/>'), 'Partager (Markdown)'],
    ['share-html', PI('<path d="M12 15V3M7 8l5-5 5 5M5 14v6h14v-6"/>'), 'Exporter en HTML'],
    '-',
    ['formulas', PI('<path d="M5 5h9l-5 7 5 7H5"/><path d="M17 10l4 4M21 10l-4 4"/>'), 'Fonctions des formules'],
    ['help', PI('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.9.7c0 1.6-2.4 2-2.4 3.3M12 17v.1"/>'), 'Aide-mémoire Markdown'],
    doc.path && '-',
    doc.path && ['delete', PI('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'), 'Supprimer cette note', 'danger'],
  ].filter(Boolean);
  $('side-panel').querySelector('.sp-body').innerHTML = `<div class="sp-title no-i18n">${tabLabel(doc).replace(/</g, '&lt;')}</div>${items.map((it) => (it === '-' ? '<div class="sp-sep"></div>' : `<button class="sp-item ${it[3] || ''}" data-a="${it[0]}">${it[1]}<span>${tr(it[2])}</span></button>`)).join('')}<p class="sp-hint">${tr('Balayez vers la droite pour fermer')}</p>`;
}
function openPanel() {
  pmView()?.dom.blur();
  renderPanel();
  body.classList.add('panel-open');
  $('scrim-right').hidden = false;
}
function closePanel() {
  body.classList.remove('panel-open');
  $('scrim-right').hidden = true;
}
$('scrim-right').onclick = closePanel;
$('side-panel').addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  closePanel();
  ({
    home: () => { saveNow(); showHome(); }, new: () => newNote(), rename: renameCurrent, 'share-md': shareMarkdown, 'share-html': shareHtml,
    source: toggleSource, color: openAccentDialog, help: () => modal(MARKDOWN_HTML), formulas: () => modal(FORMULAS_HTML),
    delete: () => doc.path && deleteEntry(doc.path, false), close: () => tabs.includes(doc) && queue(() => closeTab(doc)),
    note: () => notes.compose(), 'notes-show': () => notes.showAll(),
    orient: () => { doc.meta = { ...liveMeta(), orientation: doc.meta.orientation === 'paysage' ? null : 'paysage' }; applyDocMeta(); afterChange(); toast(tr(doc.meta.orientation ? 'Page en paysage' : 'Page en portrait')); },
  })[b.dataset.a]();
});

/* ---------- Paramètres (roue crantée du tiroir) ---------- */
async function openSettings() {
  pmView()?.dom.blur();
  const langs = [['fr', 'Français'], ['en', 'English'], ['ja', '日本語']];
  const vs = await vault.status(notesFolder()).catch(() => ({ exists: false, unlocked: false }));
  sheet(`
    <div class="sheet-title">${tr('Paramètres')}</div>
    <div class="sheet-title">${tr('Thème')}</div>
    <div class="sheet-pad"><select id="set-theme" class="set-select"></select></div>
    <div class="sheet-title">${tr('Langue')}</div>
    <div class="sheet-seg no-i18n">${langs.map(([k, l]) => `<button data-lang="${k}" class="${(settings.lang || 'fr') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="sheet-sep"></div>
    <button class="sheet-item" data-a="folder">▤&nbsp; ${tr('Dossier des notes')}<small class="sheet-sub no-i18n">${notesFolder().replace(storageRoot, 'Stockage').replace(/</g, '&lt;')}</small></button>
    <button class="sheet-item" data-a="sync">☁&nbsp; ${tr('Synchronisation GitHub')}</button>
    <button class="sheet-item" data-a="vault">🔒&nbsp; ${tr(!vs.exists ? 'Créer le coffre…' : vs.unlocked ? 'Verrouiller le coffre' : 'Déverrouiller…')}</button>
    <label class="sheet-item sheet-check"><input type="checkbox" id="set-titlelink" ${settings.titleLink === false ? '' : 'checked'}> ${tr('Le nom du fichier suit le titre principal (H1), et inversement')}</label>
    <button class="sheet-item" data-a="update">⟳&nbsp; ${tr('Rechercher une mise à jour')}</button>
    <p class="sheet-hint">Scribis ${__APP_VERSION__}</p>`);
  const card = $('sheet');
  fillThemeSelect(card.querySelector('#set-theme'), settings.theme || 'system', 'Auto', tr);
  card.querySelector('#set-theme').onchange = async (e) => {
    settings.theme = e.target.value;
    saveSettings();
    applyTheme();
    if (mode === 'source') createSource($('source'), sourceText(), isDark(), afterChange, doc.code);
    else await remount();
  };
  card.querySelector('#set-titlelink').onchange = (e) => { settings.titleLink = e.target.checked; saveSettings(); };
  card.querySelectorAll('[data-a]').forEach((b) => {
    b.onclick = () => {
      closeSheet();
      ({
        folder: pickFolder, sync: openSyncDialog, update: () => checkForUpdate(true),
        vault: () => (!vs.exists ? createVaultDialog() : vs.unlocked ? lockVault() : ensureVault()),
      })[b.dataset.a]();
    };
  });
  card.querySelectorAll('[data-lang]').forEach((b) => {
    b.onclick = async () => {
      settings.lang = b.dataset.lang;
      saveSettings();
      setLang(settings.lang);
      closeSheet();
      if (mode === 'visual') await remount();
    };
  });
}

/* ---------- Coffre de l'espace Privé ---------- */
function vaultForm(title, text, confirm) {
  return new Promise((resolve) => {
    modal(`<h2>${tr(title)}</h2><p class="sync-help">${tr(text)}</p>
      <input class="text-input" id="vk1" type="password" placeholder="${tr('Clé du coffre')}" autocomplete="off">
      ${confirm ? `<input class="text-input" id="vk2" type="password" placeholder="${tr('Confirmer la clé')}" autocomplete="off" style="margin-top:8px">` : ''}
      <p id="vk-err" class="sync-state"></p>
      <div class="modal-row end"><button class="btn-ghost" id="vk-cancel">${tr('Annuler')}</button><button class="btn-primary" id="vk-ok">${tr('OK')}</button></div>`);
    setTimeout(() => $('vk1').focus(), 60);
    const err = (m) => { $('vk-err').textContent = tr(m); };
    $('vk-cancel').onclick = () => { closeModal(); resolve(false); };
    const ok = async () => {
      const k = $('vk1').value;
      if (confirm && k !== $('vk2').value) { err('Les deux clés ne sont pas identiques.'); return; }
      $('vk-ok').disabled = true;
      err('Un instant…');
      try {
        const r = await (confirm ? vault.create(notesFolder(), k) : vault.unlock(notesFolder(), k));
        if (!r) { err('Clé incorrecte.'); $('vk-ok').disabled = false; return; }
        closeModal();
        resolve(true);
      } catch (e) { err(e.message || String(e)); $('vk-ok').disabled = false; }
    };
    $('vk-ok').onclick = ok;
    $('modal').querySelectorAll('input').forEach((i) => { i.onkeydown = (e) => { if (e.key === 'Enter') ok(); }; });
  });
}
async function createVaultDialog() {
  const ok = await vaultForm('Créer le coffre', 'Choisissez une clé d’au moins 8 caractères. Sans elle, les notes du coffre sont illisibles : notez-la en lieu sûr, elle ne peut pas être retrouvée.', true);
  if (ok) { closedSpaces.delete('prive'); toast(tr('Coffre créé')); refreshTree(); }
  return ok;
}
async function ensureVault() {
  if (vault.unlocked()) return true;
  const vs = await vault.status(notesFolder());
  if (!vs.exists) return createVaultDialog();
  const ok = await vaultForm('Déverrouiller le coffre', 'Saisissez la clé du coffre de l’espace Privé.', false);
  if (ok) { closedSpaces.delete('prive'); refreshTree(); }
  return ok;
}
async function lockVault() {
  if (doc.path && vault.isVault(doc.path)) await saveNow();
  for (const t of tabs.filter((x) => vault.isVault(x.path))) await closeTab(t);
  vault.lock();
  if (selectedDir && vault.isVault(selectedDir)) selectedDir = null;
  toast(tr('Coffre verrouillé'));
  refreshTree();
}

/* ---------- Nom du fichier ↔ titre H1 ---------- */
const linkOn = () => settings.titleLink !== false;
const safeName = (x) => x.replace(/[\\/:*?"<>|#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
function firstH1(md) {
  const b = splitFrontMatter(md).body;
  const m = /^\s*#[ \t]+(.+?)[ \t#]*$/m.exec(b);
  if (!m || b.slice(0, m.index).trim()) return null;
  return m[1].replace(/[*_`~]/g, '').trim();
}
function titleMatchesName(md, p) {
  if (!p) return true;
  const b = splitFrontMatter(md).body.trim();
  if (!b) return true;
  const h = firstH1(md);
  return h != null && safeName(h) === noteName(p);
}
/** Le fichier vient d'être renommé : on reporte son nom dans le titre H1. */
function nameToTitle(name) {
  if (!linkOn() || !doc.titleLink || mode !== 'visual') return;
  const v = pmView();
  if (!v) return;
  const { state } = v;
  const first = state.doc.firstChild;
  const heading = state.schema.nodes.heading;
  if (first && first.type === heading && first.attrs.level === 1) {
    if (first.textContent === name) return;
    v.dispatch(state.tr.replaceWith(1, first.nodeSize - 1, name ? state.schema.text(name) : []));
  } else if (!state.doc.textContent.trim() && state.doc.childCount <= 1) {
    v.dispatch(state.tr.replaceWith(0, state.doc.content.size, heading.create({ level: 1 }, state.schema.text(name))));
  }
}
/** Le titre H1 a changé : le fichier prend le même nom (quand on quitte la note, ou que l'appli passe en arrière-plan). */
async function titleToName(t = doc) {
  if (!linkOn() || !t.titleLink || !t.path || !tabs.includes(t)) return;
  const md = t === doc ? currentMarkdown() : t.text;
  const h = md && firstH1(md);
  const want = h && safeName(h);
  if (!want || want === noteName(t.path)) return;
  const from = t.path;
  try {
    let to;
    if (vault.isVault(from)) to = await vault.rename(from, want);
    else {
      to = fs.join(fs.dirName(from), `${want}${(from.match(/\.[^./]+$/) || ['.md'])[0]}`);
      if (await fs.exists(to)) return;
      await fs.rename(from, to);
    }
    afterPathChange(from, to);
    refreshTree();
  } catch (e) { console.warn('renommage d’après le titre impossible', e); }
}

/* ---------- Couleur du document ---------- */
function openAccentDialog() {
  const cur = doc.meta.couleur;
  modal(`<h2>Couleur du document</h2>
    <p class="modal-hint">Appliquée aux titres et au filet des citations de cette note.</p>
    <div class="swatches">${ACCENTS.map((a) => `<button class="swatch${cur && cur.toLowerCase() === a.value.toLowerCase() ? ' on' : ''}" data-c="${a.value}" style="--c:${a.value}"><span></span>${a.name}</button>`).join('')}</div>
    <div class="modal-row">
      <label class="custom-color">Nuance <input type="color" id="accent-custom" value="${cur || '#5B95EE'}"></label>
      <button class="btn-ghost" id="accent-reset">Sans couleur</button>
    </div>`);
  const setColor = (c) => { doc.meta = { ...doc.meta, couleur: c }; applyDocMeta(); afterChange(); };
  $('modal').querySelectorAll('.swatch').forEach((b) => {
    b.onclick = () => { $('modal').querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === b)); setColor(b.dataset.c); };
  });
  $('accent-custom').oninput = (e) => setColor(e.target.value.toUpperCase());
  $('accent-reset').onclick = () => { $('modal').querySelectorAll('.swatch').forEach((x) => x.classList.remove('on')); setColor(null); };
}

/* ---------- Fenêtres, toasts ---------- */
function modal(html) {
  $('modal').querySelector('.modal-body').innerHTML = html;
  $('modal').hidden = false;
}
function closeModal() { $('modal').hidden = true; }
$('modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('.modal-close')) closeModal(); });

function prompt(title, value = '') {
  return new Promise((resolve) => {
    modal(`<h2>${title}</h2><input class="text-input" id="prompt-input" type="text" value="${String(value).replace(/"/g, '&quot;')}" enterkeyhint="done">
      <div class="modal-row end"><button class="btn-ghost" id="prompt-cancel">Annuler</button><button class="btn-primary" id="prompt-ok">OK</button></div>`);
    const input = $('prompt-input');
    setTimeout(() => { input.focus(); input.select(); }, 50);
    const done = (v) => { closeModal(); resolve(v); };
    $('prompt-ok').onclick = () => done(input.value.trim());
    $('prompt-cancel').onclick = () => done(null);
    input.onkeydown = (e) => { if (e.key === 'Enter') done(input.value.trim()); };
  });
}
function confirmBox(text, okLabel = 'OK') {
  return new Promise((resolve) => {
    modal(`<h2>${text}</h2><div class="modal-row end"><button class="btn-ghost" id="cf-no">Annuler</button><button class="btn-primary" id="cf-yes" style="background:#d1242f">${okLabel}</button></div>`);
    $('cf-yes').onclick = () => { closeModal(); resolve(true); };
    $('cf-no').onclick = () => { closeModal(); resolve(false); };
  });
}
let toastTimer;
function toast(msg, ms = 2200) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

/* ---------- Recherche ---------- */
const find = setupFind({ getPmView: pmView, getCmView: sourceView, isSource: () => mode === 'source' });
$('btn-find').onclick = () => { find.open(false); $('replace-row').hidden = true; };
$('find-toggle-replace').onclick = () => { $('replace-row').hidden = !$('replace-row').hidden; };

/* ---------- Tableaux (mode tactile) ---------- */
const tableUi = setupTableUi({ scroller: $('scroller'), getView: () => (mode === 'visual' ? pmView() : null), touch: true });
/* Tableaux : gardent leur taille d'origine, glisser pour les faire défiler, pincer pour zoomer */
let pinch = null;
$('scroller').addEventListener('touchstart', (e) => {
  if (e.touches.length !== 2) return;
  const tbl = e.target.closest('#editor .ProseMirror table');
  if (!tbl) return;
  const [a, b] = e.touches;
  pinch = { tbl, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: parseFloat(tbl.style.getPropertyValue('--z')) || 1, sl: tbl.scrollLeft, cx: (a.clientX + b.clientX) / 2 - tbl.getBoundingClientRect().left };
}, { passive: true });
$('scroller').addEventListener('touchmove', (e) => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const [a, b] = e.touches;
  const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const z = Math.min(2.5, Math.max(0.4, pinch.z * (d / pinch.d)));
  pinch.tbl.style.setProperty('--z', z.toFixed(3));
  // garde le point entre les deux doigts à la même place
  pinch.tbl.scrollLeft = (pinch.sl + pinch.cx) * (z / pinch.z) - pinch.cx;
  tableUi.refresh();
}, { passive: false });
$('scroller').addEventListener('touchend', (e) => { if (pinch && e.touches.length < 2) pinch = null; }, { passive: true });
document.addEventListener('scroll', (e) => { if (e.target && e.target.tagName === 'TABLE') { tableUi.refresh(); layoutUi.refresh(); } }, true);
const layoutUi = setupLayoutUi({ scroller: $('scroller'), getView: () => (mode === 'visual' ? pmView() : null), touch: true });
const imageUi = setupImageUi({ scroller: $('scroller'), getView: () => (mode === 'visual' ? pmView() : null), touch: true });

/* ---------- Bouton retour, mise en arrière-plan ---------- */
App.addListener('backButton', () => {
  if (!$('modal').hidden) return closeModal();
  if (!$('sheet').hidden) return closeSheet();
  if (body.classList.contains('drawer-open')) return closeDrawer();
  if (body.classList.contains('panel-open')) return closePanel();
  if (document.querySelector('.note-compose')) return document.querySelector('.note-compose .nc-close').click();
  if (document.querySelector('.scan-review')) return document.querySelector('.scan-review .sr-x').click();
  if (document.querySelector('.draw-page:not([hidden])')) return document.querySelector('.draw-page .dw-close').click();
  if (document.querySelector('.scan-crop')) return document.querySelector('.scan-crop [data-a="cancel"], .scan-crop [data-a="retake"]').click();
  if (!$('findbar').hidden) return find.close();
  if (mode === 'source') return toggleSource();
  if ($('home').hidden) { saveNow(); return showHome(); }
  return App.minimizeApp();
}).catch(() => {});
App.addListener('pause', () => { saveNow().then(() => titleToName(doc)); }).catch(() => {});
// Au retour dans l'appli : si la note a été modifiée ailleurs (synchronisation avec le PC), on la recharge.
// Vérifié aussi toutes les 4 secondes tant que l'appli est affichée (Syncthing peut écrire à tout moment).
async function checkExternal() {
  await saving;
  const t = doc;
  if (!tabs.includes(t) || !t.path || mode !== 'visual' || !crepe) return;
  if (currentMarkdown() !== t.saved) return; // frappe en cours : l'enregistrement automatique va passer
  let content;
  if (vault.isVault(t.path) && !vault.unlocked()) return;
  try { content = await readNote(t.path); } catch { return; } // fichier disparu ou en cours d'écriture
  if (t !== doc || content === t.disk || content === t.saved) return;
  const top = $('scroller').scrollTop;
  await loadDocument(t.path, content);
  $('scroller').scrollTop = top;
  toast('Note mise à jour depuis un autre appareil');
}
App.addListener('resume', () => { queue(checkExternal); if (!$('home').hidden) showHome(); else refreshTree(); runSync(); }).catch(() => {});

/* ---------- Synchronisation avec le dépôt GitHub privé ---------- */
const SHA_KEY = 'scribis-sha-cache';
let shaCache = {};
try { shaCache = JSON.parse(localStorage.getItem(SHA_KEY) || '{}'); } catch { shaCache = {}; }
const syncToken = () => { try { return localStorage.getItem('scribis-sync-token') || ''; } catch { return ''; } };
const syncCfg = () => (settings.sync && settings.sync.enabled && syncToken()
  ? { repo: settings.sync.repo, token: syncToken(), device: settings.sync.device || 'Téléphone', scopes: settings.sync.scopes || {} } : null);
async function syncScan() {
  const root = notesFolder();
  const out = [];
  const seen = {};
  async function rec(dir, rel, depth) {
    if (depth > 10) return;
    let entries;
    try { entries = await fs.list(dir); } catch { return; }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.dir) {
        if (e.name.startsWith('.') && !(rel === '' && e.name === '.scribis')) continue;
        await rec(fs.join(dir, e.name), r, depth + 1);
        continue;
      }
      if (!spaceOf(r)) continue;
      const abs = fs.join(dir, e.name);
      const c = shaCache[abs];
      let sha = c && c.m === e.mtime && e.mtime ? c.sha : null;
      let size = c ? c.size : 0;
      if (!sha) {
        let b64;
        try { b64 = await fs.readBase64(abs); } catch { continue; }
        size = Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
        sha = await gitSha(b64);
      }
      seen[abs] = { m: e.mtime, sha, size };
      out.push({ path: r, sha, size });
    }
  }
  await rec(root, '', 0);
  shaCache = seen;
  try { localStorage.setItem(SHA_KEY, JSON.stringify(shaCache)); } catch { /* plein */ }
  return out;
}
const syncEngine = createSync({
  config: syncCfg,
  adapter: {
    key: () => notesFolder(),
    scan: syncScan,
    read: (p) => fs.readBase64(fs.join(notesFolder(), p)),
    write: (p, b64) => fs.writeBase64(fs.join(notesFolder(), p), b64),
    remove: (p) => fs.remove(fs.join(notesFolder(), p)),
    vaultConflict: async (p, b64) => {
      if (!vault.unlocked()) return null;
      const abs = fs.join(notesFolder(), p);
      if (p === '.scribis/prive/index.scrb') {
        await vault.mergeIndex(b64);
        return { sha: await gitSha(await fs.readBase64(abs)), changedOthers: false };
      }
      const m = /^\.scribis\/prive\/([0-9a-f]{24})\.scrb$/.exec(p);
      if (!m) return null;
      await vault.conflictNote(m[1], b64, (settings.sync && settings.sync.device) || 'Téléphone');
      return { sha: await gitSha(b64), changedOthers: true };
    },
  },
  onStatus: renderSyncStatus,
});
let syncTimer = null;
function renderSyncStatus(st) {
  const b = $('dr-sync');
  b.hidden = st.state === 'off';
  b.className = `dr-sync ${st.state}`;
  const time = st.at ? new Date(st.at).toLocaleTimeString(document.documentElement.lang || 'fr', { hour: '2-digit', minute: '2-digit' }) : '';
  b.textContent = st.state === 'sync' ? '↻' : st.state === 'ok' ? `✓ ${time}` : st.state === 'error' ? '⚠' : '';
  b.dataset.msg = st.state === 'error' ? st.message : '';
  const el = document.getElementById('sync-state');
  if (el) el.textContent = st.state === 'ok' ? `${tr('Dernière synchronisation')} : ${time}` : st.state === 'error' ? tr(st.message) : st.state === 'sync' ? tr('Synchronisation…') : tr('Désactivée');
}
async function runSync() {
  if (!syncCfg()) { renderSyncStatus({ state: 'off' }); return; }
  await saving;
  const r = await syncEngine.now();
  if (r && r.downloaded.length) {
    if (r.downloaded.some((x) => String(x.path || x).startsWith('.scribis/prive/'))) await vault.reloadIndex();
    refreshTree();
    queue(checkExternal);
    if (r.conflicts) toast(tr('Conflit de synchronisation : les deux versions sont gardées'), 5000);
  }
}
function scheduleSync(ms = 5000) {
  if (!syncCfg()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(runSync, ms);
}
setInterval(() => { if (document.visibilityState === 'visible') runSync(); }, 3 * 60 * 1000);
$('dr-sync').onclick = () => { if ($('dr-sync').dataset.msg) toast(tr($('dr-sync').dataset.msg), 5000); runSync(); };

function openSyncDialog() {
  const sc = (settings.sync && settings.sync.scopes) || {};
  const on = !!(settings.sync && settings.sync.enabled);
  modal(`<h2>${tr('Synchronisation GitHub')}</h2>
    <p class="sync-help">${tr('Vos notes sont copiées dans un dépôt GitHub privé : chaque appareil relié envoie ses modifications et récupère celles des autres. Les notes de l’espace Privé partent chiffrées.')}</p>
    <label class="sync-field">${tr('Dépôt privé')}<input class="text-input" id="sync-repo" placeholder="compte/scribis-notes" value="${(settings.sync && settings.sync.repo) || ''}" autocapitalize="off" spellcheck="false"></label>
    <label class="sync-field">${tr('Jeton d’accès')}<input class="text-input" id="sync-token" type="password" placeholder="github_pat_…" value="${syncToken() ? '••••••••••••' : ''}" autocapitalize="off" spellcheck="false"></label>
    <label class="sync-field">${tr('Nom de cet appareil')}<input class="text-input" id="sync-device" value="${(settings.sync && settings.sync.device) || 'Téléphone'}"></label>
    <div class="sync-scopes">${[['public', 'Public'], ['prive', 'Privé (chiffré)'], ['partage', 'Partagé']].map(([k, l]) => `<label><input type="checkbox" data-scope="${k}" ${sc[k] === false ? '' : 'checked'}> ${tr(l)}</label>`).join('')}</div>
    <p id="sync-state" class="sync-state"></p>
    <div class="modal-actions">${on ? `<button class="btn-ghost" id="sync-off">${tr('Désactiver')}</button>` : ''}<button class="btn-primary" id="sync-on">${tr(on ? 'Enregistrer' : 'Activer')}</button></div>`);
  renderSyncStatus(on ? { state: 'ok' } : { state: 'off' });
  if (on) document.getElementById('sync-state').textContent = '';
  $('sync-on').onclick = async () => {
    const repo = $('sync-repo').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
    const typed = $('sync-token').value.trim();
    const token = typed && !typed.startsWith('•') ? typed : syncToken();
    const st = $('sync-state');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { st.textContent = tr('Indiquez le dépôt sous la forme compte/nom'); return; }
    if (!token) { st.textContent = tr('Collez le jeton d’accès'); return; }
    st.textContent = tr('Vérification…');
    const scopes = {};
    $('modal').querySelectorAll('[data-scope]').forEach((c) => { scopes[c.dataset.scope] = c.checked; });
    const cfg = { repo, token, device: $('sync-device').value.trim() || 'Téléphone', scopes };
    try { await createSync({ config: () => cfg, adapter: { key: notesFolder } }).test(); } catch (e) { st.textContent = tr(e.message); return; }
    try { localStorage.setItem('scribis-sync-token', token); } catch { /* ignore */ }
    settings.sync = { enabled: true, repo, device: cfg.device, scopes };
    saveSettings();
    closeModal();
    toast(tr('Synchronisation activée'));
    runSync();
  };
  const off = document.getElementById('sync-off');
  if (off) off.onclick = () => { settings.sync = { ...settings.sync, enabled: false }; saveSettings(); renderSyncStatus({ state: 'off' }); closeModal(); };
}
setInterval(() => {
  if (document.visibilityState === 'visible' && $('home').hidden && $('modal').hidden) queue(checkExternal);
}, 4000);

/* ---------- Démarrage ---------- */
async function ensureAccess() {
  const r = await fs.hasAccess();
  if (r.root) storageRoot = r.root;
  if (r.granted) return true;
  return new Promise((resolve) => {
    modal(`<h2>Bienvenue dans Scribis</h2>
      <p>Pour lire et enregistrer vos notes <code>.md</code> dans le dossier de votre choix (par exemple un dossier synchronisé avec votre PC), Scribis a besoin de l’autorisation <b>« Accès à tous les fichiers »</b>.</p>
      <p class="modal-hint">Android va ouvrir la page de réglage : activez l’interrupteur pour Scribis, puis revenez dans l’appli.</p>
      <div class="modal-row end"><button class="btn-primary" id="grant">Autoriser</button></div>`);
    $('modal').querySelector('.modal-close').hidden = true;
    $('grant').onclick = () => fs.requestAccess();
    const check = async () => {
      const s = await fs.hasAccess();
      if (s.granted) {
        $('modal').querySelector('.modal-close').hidden = false;
        closeModal();
        resolve(true);
      } else setTimeout(check, 800);
    };
    check();
  });
}

/* ---------- Écran d'accueil ---------- */
const fmtDate = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  const diff = (Date.now() - ms) / 60000;
  if (diff < 1) return 'à l’instant';
  if (diff < 60) return `il y a ${Math.round(diff)} min`;
  if (diff < 60 * 24 && d.getDate() === new Date().getDate()) return `aujourd’hui, ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};
async function showHome() {
  hideDrawing();
  closeDrawer();
  pmView()?.dom.blur();
  // récents rangés par espace : Public, Privé (coffre), Partagé (synchronisé)
  const root = notesFolder();
  const pub = flatten(await walk(root)).sort((a, b) => b.mtime - a.mtime).slice(0, 10);
  const shr = (await fs.exists(sharedRoot())) ? flatten(await walk(sharedRoot())).sort((a, b) => b.mtime - a.mtime).slice(0, 10) : [];
  const vs = await vault.status(root).catch(() => ({ exists: false, unlocked: false }));
  const box = $('home-list');
  box.innerHTML = '';
  const item = (path, sub, mtime) => {
    const b = document.createElement('button');
    b.className = 'home-item';
    const name = document.createElement('span');
    name.className = 'home-name';
    name.textContent = noteName(path);
    const meta = document.createElement('span');
    meta.className = 'home-meta';
    meta.textContent = [sub, mtime ? fmtDate(mtime) : ''].filter(Boolean).join(' · ');
    b.append(name, meta);
    b.onclick = () => openPath(path);
    return b;
  };
  const group = (label, icon, items, empty) => {
    if (!items.length && !empty) return;
    const h = document.createElement('div');
    h.className = 'home-group';
    h.innerHTML = `${icon}<span>${tr(label)}</span>`;
    box.appendChild(h);
    if (!items.length) { const p = document.createElement('p'); p.className = 'home-empty'; p.textContent = tr(empty); box.appendChild(p); return; }
    items.forEach((x) => box.appendChild(x));
  };
  const rel = (p, base) => fs.dirName(p).slice(base.length).replace(/^\//, '').replace(/\//g, ' › ');
  group('Public', ICON_GLOBE, pub.map((f) => item(f.path, rel(f.path, root), f.mtime)), 'Aucune note pour l’instant.');
  group('Privé', ICON_LOCK, vs.unlocked ? privRecent.map((p) => item(p, '', 0)) : [], vs.exists ? (vs.unlocked ? 'Aucune note du coffre ouverte depuis le démarrage.' : 'Coffre verrouillé.') : '');
  group('Partagé', ICON_CLOUD, shr.map((f) => item(f.path, rel(f.path, sharedRoot()), f.mtime)), '');
  $('home').hidden = false;
  body.classList.add('home-open');
  $('home-version').textContent = `Version ${__APP_VERSION__}`;
}
function hideHome() {
  $('home').hidden = true;
  body.classList.remove('home-open');
  renderTabs();
}
$('home-new').onclick = () => newNote(notesFolder());
$('home-open').onclick = () => browseFile();

/* ---------- Ouvrir un fichier .md n'importe où dans le téléphone ---------- */
async function browseFile() {
  let cur = doc.path ? fs.dirName(doc.path) : notesFolder();
  if (!(await fs.exists(cur))) cur = storageRoot;
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const render = async () => {
    let entries = [];
    try { entries = (await fs.list(cur)).filter((e) => !e.name.startsWith('.') && (e.dir || isOpenable(e.name))); } catch { /* illisible */ }
    const coll = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
    entries.sort((a, b) => (a.dir === b.dir ? coll.compare(a.name, b.name) : a.dir ? -1 : 1));
    const up = cur !== storageRoot ? '<button data-up="1">⬑ Dossier parent</button>' : '';
    modal(`<h2>Ouvrir un fichier</h2>
      <p class="folder-path">${esc(cur.replace(storageRoot, 'Stockage interne'))}</p>
      <div class="folder-list">${up}${entries.map((e) => `<button data-name="${esc(e.name)}" data-dir="${e.dir ? 1 : ''}">${e.dir ? '📁' : '📄'} ${esc(e.name)}</button>`).join('') || '<p style="padding:12px;color:var(--text-faint)">Ni dossier ni fichier Markdown ici</p>'}</div>`);
    $('modal').querySelectorAll('.folder-list button').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.up) { cur = fs.dirName(cur); render(); } else if (b.dataset.dir) { cur = fs.join(cur, b.dataset.name); render(); } else { closeModal(); openPath(fs.join(cur, b.dataset.name)); }
      };
    });
  };
  render();
}

/* ---------- « Ouvrir avec Scribis » depuis une autre appli ---------- */
/* ---------- Mises à jour : livrables/latest.json du dépôt GitHub ---------- */
const UPDATE_URL = 'https://raw.githubusercontent.com/SamuelStrentz/scribis/main/livrables/latest.json';
const UpdateNative = registerPlugin('ScribisUpdate');
let updateRetry = null; // installation à relancer au retour des réglages d'Android
async function checkForUpdate(manual = false) {
  if (!fs.isNative) return;
  let info;
  try {
    const r = await fetch(`${UPDATE_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    info = await r.json();
  } catch (e) { if (manual) toast(tr('Impossible de vérifier les mises à jour.'), 4000); return; }
  const a = info.android;
  if (!a || !a.url || !isNewer(a.version || info.version, __APP_VERSION__)) { if (manual) toast(tr('Scribis est à jour.')); return; }
  const later = settings.updateLater;
  if (!manual && later && later.version === a.version && Date.now() - later.at < 86400000) return;
  showUpdateCard({
    version: a.version || info.version,
    current: __APP_VERSION__,
    notes: info.notes,
    install: async (progress) => {
      await saveNow();
      const { allowed } = await UpdateNative.canInstall();
      if (!allowed) {
        // une seule fois : Android demande d'autoriser Scribis à installer ses mises à jour
        progress(null, tr('Autorisez « Installer des applis inconnues » pour Scribis, puis revenez : la mise à jour continuera.'));
        updateRetry = () => checkForUpdate(true);
        await UpdateNative.openInstallSettings();
        return;
      }
      const sub = await UpdateNative.addListener('progress', (p) => progress(p.pct >= 0 ? p.pct : null, `${tr('Téléchargement…')} ${p.pct >= 0 ? `${p.pct} %` : `${(p.done / 1048576).toFixed(1)} Mo`}`));
      try { await UpdateNative.install({ url: a.url }); } finally { sub.remove(); }
      progress(100, tr('Confirmez l’installation dans la fenêtre d’Android.'));
    },
    onLater: () => { settings.updateLater = { version: a.version, at: Date.now() }; saveSettings(); },
  });
}
App.addListener('resume', () => { if (updateRetry) { const f = updateRetry; updateRetry = null; f(); } }).catch(() => {});

// Démarrage : une note demandée par un widget ou une autre appli n'est ouverte qu'une fois l'éditeur prêt
// (sinon l'éditeur vide du démarrage la remplaçait, et l'enregistrement automatique vidait le fichier).
let markReady;
const appReady = new Promise((r) => { markReady = r; });
let lastUrl = { url: null, at: 0 };
async function openExternalUri(url) {
  await appReady;
  // au démarrage, la même adresse peut arriver deux fois (lancement + événement) : une seule ouverture
  if (url && url === lastUrl.url && Date.now() - lastUrl.at < 3000) return;
  lastUrl = { url, at: Date.now() };
  // note affichée par un widget : scribis://open?path=…
  if (url && /^scribis:/i.test(url)) {
    const p = new URL(url).searchParams.get('path');
    if (p) await openPath(p);
    return;
  }
  if (!url || !/^(content|file):/i.test(url)) return;
  try {
    const r = await fs.openUri(url);
    if (r.path) { await openPath(r.path); return; }
    await queue(async () => {
      const open = tabs.find((t) => t.uri === url);
      if (open) { await switchTab(open); return; }
      await openInTab(null, r.data || '', { uri: url, name: r.name });
      closeDrawer();
      hideHome();
    });
  } catch (e) { toast(`Impossible d’ouvrir ce fichier : ${fs.explain(e)}`, 5000); }
}
App.addListener('appUrlOpen', (e) => openExternalUri(e.url)).catch(() => {});

(async function start() {
  applyTheme();
  showTab(settings.tab || 'files');
  await ensureAccess();
  try { await fs.mkdir(notesFolder()); } catch { /* existe déjà */ }
  widget.folder();
  await mountEditor(''); // éditeur prêt en arrière-plan
  markReady();
  const launch = fs.isNative ? await App.getLaunchUrl().catch(() => null) : null;
  if (launch && launch.url) await openExternalUri(launch.url);
  else await showHome();
  refreshTree();
  runSync();
  setTimeout(() => checkForUpdate(false), 4000);
})();
