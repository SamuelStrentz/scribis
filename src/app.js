import './desktop/backend.js'; // passerelle avec le programme (fichiers, menus…) : avant tout le reste
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import 'katex/dist/katex.min.css';
import './styles/fonts.css';
import './styles/document.css';
import './styles/ui.css';
import './styles/themes.css';

import { callCommand, getMarkdown } from '@milkdown/kit/utils';
import { editorViewCtx } from '@milkdown/kit/core';
import {
  wrapInHeadingCommand, createCodeBlockCommand, wrapInBlockquoteCommand, wrapInBulletListCommand,
  wrapInOrderedListCommand, insertHrCommand, toggleStrongCommand, toggleEmphasisCommand,
  toggleInlineCodeCommand, addBlockTypeCommand,
} from '@milkdown/kit/preset/commonmark';
import { insertTableCommand, toggleStrikethroughCommand } from '@milkdown/kit/preset/gfm';
import { toggleLinkCommand } from '@milkdown/kit/component/link-tooltip';
import { imageBlockSchema } from '@milkdown/kit/component/image-block';
import { undo as pmUndo, redo as pmRedo } from '@milkdown/kit/prose/history';
import { TextSelection } from '@milkdown/kit/prose/state';

import { createEditor, centerCaret, helperKey, insertImageBlock } from './editor.js';
import { setupSideSearch } from './sidesearch.js';
import { setupRipple } from './ripple.js';
import { t, setLang } from './i18n.js';
import { isDarkTheme, applyThemeAttrs, fillThemeSelect } from './themes.js';
import { showCredits } from './credits.js';
import { setXrefHost, onXrefLoaded } from './xrefs.js';
import { showUpdateCard, isNewer } from './update-card.js';
import { createSync } from './sync.js';
import { toggleNamedMark, setHighlight, HIGHLIGHTS } from './marks.js';
import { collectWidths, setupTableUi } from './tables.js';
import { setupLayoutUi } from './layout.js';
import { collectFrames, setupImageUi } from './imgframe.js';
import { createNotes } from './notes.js';
import { scanReview, prepareImage, cropImage, insertText } from './scan.js';
import { extract as extractDrawing } from './draw/png.js';
import './styles/notes.css';
import { collectAligns, setAlign, currentAlign, ALIGN_ICONS, ALIGN_LABELS } from './align.js';
import { extractMeta, composeFront, emptyMeta, ACCENTS, DEFAULT_FOOTER } from './meta.js';
import { createSource, sourceView, sourceText, sourceUndo, sourceRedo, destroySource } from './source.js';
import { codeLang, isText, isOpenable, stripExt, extOf, extFamily, sourceLangFor } from './doctypes.js';
import { setupFind } from './find.js';
import { buildHtml, splitFrontMatter } from './export.js';
import { SHORTCUTS_HTML, MARKDOWN_HTML, FORMULAS_HTML } from './help.js';

const api = window.scribis;
const $ = (id) => document.getElementById(id);
const body = document.body;

/* ---------- État ---------- */
let settings = {};
let histOpen = false; // languette « Historique des versions »
let histPath = null;
let crepe = null;
let mode = 'visual'; // visual | source
// Onglets : chaque onglet garde son propre état ; « doc » désigne l'onglet affiché.
let tabSeq = 0;
const makeTab = () => ({ id: ++tabSeq, path: null, saved: '', front: '', meta: emptyMeta(), dirty: false, body: '', scroll: 0, raw: null });
let doc = makeTab();
const tabs = [doc];
let folder = null;
let busy = Promise.resolve();
/** File d'attente des actions (onglets, menus…) : une action qui échoue ne bloque jamais les suivantes */
function queue(fn) {
  const run = busy.catch(() => {}).then(() => {
    const work = Promise.resolve().then(fn);
    // une action qui ne rend jamais la main (fenêtre restée ouverte, éditeur bloqué…) libère la file après 12 s
    const guard = new Promise((resolve) => setTimeout(() => resolve('__timeout'), 12000));
    return Promise.race([work, guard]).then((r) => { if (r === '__timeout') api.log?.('warn', 'Action trop longue : file des actions libérée'); return r; });
  }).catch((e) => { console.error(e); try { api.log?.('error', `Action en erreur : ${(e && e.stack) || e}`); } catch { /* journal indisponible */ } });
  busy = run;
  return run;
}
// Écran partagé
const PANE_ROLES = ['scroller', 'editor', 'page-header', 'page-footer', 'source'];
const panes = [...document.querySelectorAll('.pane')].map((el, i) => ({ el, i, tab: null, crepe: null }));
let activePane = 0;
let split = false;
const otherPane = () => panes[1 - activePane];

const fileName = (p) => (p ? p.split(/[\\/]/).pop() : 'Sans titre');
const dirName = (p) => (p ? p.replace(/[\\/][^\\/]*$/, '') : null);
const isDark = () => isDarkTheme(settings.theme);
const pmView = () => (crepe ? crepe.editor.action((ctx) => ctx.get(editorViewCtx)) : null);
const run = (key, payload) => crepe && crepe.editor.action(callCommand(key, payload));

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/* ---------- Thème & réglages d'affichage ---------- */
const PAGE_WIDTHS = [
  { label: 'Étroite', css: '36rem' },
  { label: 'Normale', css: '46rem' },
  { label: 'Large', css: '58rem' },
  { label: 'Très large', css: '72rem' },
  { label: 'Toute la largeur', css: '100%' },
];
function applySettingsToUi() {
  applyThemeAttrs(settings.theme);
  setLang(settings.lang || 'fr');
  syncSettingsPanel();
  body.classList.toggle('sidebar-open', !!settings.sidebar);
  body.classList.toggle('statusbar-open', settings.statusbar !== false);
  body.classList.toggle('focus-mode', !!settings.focus);
  body.classList.toggle('typewriter-mode', !!settings.typewriter);
  if (settings.sidebarWidth) document.documentElement.style.setProperty('--sidebar-w', `${settings.sidebarWidth}px`);
  const w = PAGE_WIDTHS[settings.pageWidth ?? 1] || PAGE_WIDTHS[1];
  document.documentElement.style.setProperty('--measure', w.css);
  showTab(settings.sidebarTab || 'outline');
  $('st-sidebar').classList.toggle('on', !!settings.sidebar);
  const modes = [settings.focus && 'Concentration', settings.typewriter && 'Machine à écrire'].filter(Boolean);
  $('st-mode').textContent = modes.join(' · ');
}
async function setSetting(patch) {
  settings = await api.setSettings(patch);
  applySettingsToUi();
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (settings.theme === 'system') { applySettingsToUi(); rebuildEditor(); }
});

/* ---------- Contenu ---------- */
function currentMarkdown() {
  if (mode === 'source') return sourceText();
  // Milkdown range le ratio d'affichage des images dans le texte alternatif : on le retire.
  const md = crepe ? crepe.getMarkdown().replace(/!\[1\.00\]\(/g, '![](') : '';
  const front = composeFront(doc.front, liveMeta());
  if (!front || isText(doc.path)) return md; // un .txt reste du texte, sans réglages en tête
  return `${front.replace(/\n*$/, '\n')}\n${md}`;
}

/** Métadonnées du document : réglages (couleur, en-tête…) + état des tableaux et alignements. */
function liveMeta() {
  const v = pmView();
  return {
    ...doc.meta,
    colonnes: v ? collectWidths(v.state) : doc.meta.colonnes,
    alignements: v ? collectAligns(v.state) : doc.meta.alignements,
    images: v ? collectFrames(v.state) : doc.meta.images,
  };
}

const afterChange = debounce(() => {
  updateDirty();
  updateStats();
  updateOutline();
  find.refresh();
  sideSearch.refresh();
  if (settings.autosave && doc.path && doc.dirty) save({ silent: true });
}, 250);

function updateDirty() {
  doc.dirty = currentMarkdown() !== doc.saved;
  updateTitle();
}
function updateTitle() {
  renderTabs();
  const dot = $('st-save');
  dot.classList.toggle('dirty', !!doc.dirty);
  dot.title = t(doc.dirty ? 'Modifications non enregistrées' : 'Tout est enregistré');
  const name = fileName(doc.path);
  api.setTitle(`${doc.dirty ? '• ' : ''}${name} — Scribis`);
  $('st-file').textContent = doc.path ? (isVaultPath(doc.path) ? `🔒 ${t('Privé')} › ${doc.path.slice(7)}` : doc.path) : t('Nouveau document (non enregistré)');
  if (histOpen && histPath !== doc.path) refreshHistory();
  document.querySelectorAll('.tree-item.active').forEach((el) => el.classList.remove('active'));
  if (doc.path) document.querySelector(`.tree-item[data-path="${CSS.escape(doc.path)}"]`)?.classList.add('active');
}

function resolveUrl(url) {
  if (!url) return url;
  if (/^(https?|data|blob|asset):/i.test(url)) return url;
  if (/^file:/i.test(url)) { if (!api.fileUrl) return url; url = decodeURIComponent(url.replace(/^file:\/\//i, '')).replace(/^\/([A-Za-z]:)/, '$1'); }
  let full;
  if (/^[A-Za-z]:[\\/]/.test(url)) full = url;
  else if (url.startsWith('/') || url.startsWith('\\\\')) full = url;
  else if (doc.path) full = `${dirName(doc.path)}/${url}`;
  else return url;
  full = full.replace(/\\/g, '/');
  try { full = decodeURI(full); } catch { /* déjà décodé */ }
  if (api.fileUrl) return api.fileUrl(full);
  return `file:///${encodeURI(full.replace(/^\/+/, '')).replace(/#/g, '%23').replace(/\?/g, '%3F')}`;
}

async function uploadImage(file) {
  const data = await file.arrayBuffer();
  return api.saveImage({ docPath: doc.path, name: file.name || 'image.png', data });
}

function openLink(href) {
  if (!href) return;
  if (href.startsWith('#')) {
    const target = decodeURIComponent(href.slice(1)).toLowerCase();
    const hs = [...document.querySelectorAll('#editor .ProseMirror :is(h1,h2,h3,h4,h5,h6)')];
    const slug = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    const h = hs.find((el) => el.id === target || slug(el.textContent) === target);
    if (h) scrollToEl(h);
    return;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^[A-Za-z]:[\\/]/.test(href)) { api.openExternal(href); return; }
  let p = decodeURIComponent(href.split('#')[0]);
  if (!/^[A-Za-z]:[\\/]|^[\\/]/.test(p)) {
    if (!doc.path) return;
    p = `${dirName(doc.path)}/${p}`;
  }
  if (isOpenable(p)) openPath(p);
  else api.openExternal(p);
}

async function mountEditor(markdownBody, meta = emptyMeta()) {
  leaveCode(); // onglet de code (XML, log…) fermé ou quitté : retour à l'éditeur visuel
  if (crepe) {
    const old = crepe;
    crepe = null;
    try { await old.destroy(); } catch (e) { console.error(e); }
  }
  $('editor').innerHTML = '';
  crepe = await createEditor({
    root: $('editor'),
    markdown: markdownBody,
    dark: isDark(),
    toolbar: !!settings.toolbar,
    flags: () => ({ focus: !!settings.focus, typewriter: !!settings.typewriter }),
    resolveUrl,
    uploadImage,
    openLink,
    onChange: afterChange,
    tableWidths: meta.colonnes,
    aligns: meta.alignements,
    images: meta.images,
    onMetaChange: afterChange,
  });
}

function refreshDecorations() {
  const v = pmView();
  if (v) v.dispatch(v.state.tr.setMeta('scribis-refresh', true));
}

async function loadDocument(path, content, name = path) {
  if (path) { hideHome(); setEmpty(false); }
  doc.code = sourceLangFor(name, content);
  if (doc.code) {
    // fichier de code (XML…) : toujours en mode source, coloré, enregistré tel quel
    doc.path = path;
    doc.front = '';
    doc.meta = emptyMeta();
    applyDocMeta();
    doc.eol = /\r\n/.test(content) ? '\r\n' : '\n'; // fins de ligne Windows gardées à l'enregistrement
    content = content.replace(/\r\n/g, '\n');
    showCode(content);
    doc.saved = content;
    doc.dirty = false;
    doc.titleLink = false;
    updateTitle();
    updateStats();
    updateOutline();
    find.refresh();
    renderTabs();
    watchOpenFiles();
    return;
  }
  const { front: rawFront, body: mdBody } = splitFrontMatter(content);
  const { front, meta } = extractMeta(rawFront);
  doc.path = path;
  doc.front = front;
  doc.meta = meta;
  applyDocMeta();
  if (mode === 'source') {
    mode = 'visual';
    destroySource();
    $('source').hidden = true;
    $('editor').hidden = false;
    body.classList.remove('source-mode', 'code-mode');
    $('st-source').classList.remove('on');
  }
  await mountEditor(mdBody, meta);
  // Référence « enregistrée » = rendu normalisé de l'éditeur, pour éviter un faux « modifié ».
  doc.saved = currentMarkdown();
  doc.dirty = false;
  doc.titleLink = titleMatchesName(doc.saved, doc.path);
  $('scroller').scrollTop = 0;
  updateTitle();
  updateStats();
  updateOutline();
  find.refresh();
  renderTabs();
  watchOpenFiles();
  const v = pmView();
  if (v) v.focus();
}

/* ---------- Onglets ---------- */
const isBlank = (t) => !t.path && !t.dirty && !(t === doc ? currentMarkdown() : t.saved).trim();

/** Mémorise l'état de l'onglet affiché (contenu, réglages, défilement) avant d'en changer. */
/* ---------- Références entre notes dans les tableaux : =[a;table;1;B2] ---------- */
setXrefHost({
  dir: () => (doc.path ? doc.path.replace(/[\\/][^\\/]*$/, '') : null),
  sep: navigator.userAgent.includes('Windows') ? '\\' : '/',
  read: (p) => api.readRaw(p),
});
onXrefLoaded(() => { const v = pmView(); if (v) v.dispatch(v.state.tr.setMeta('scribis-refresh', true)); });

/** Fichier de code : éditeur source coloré à la place de l'éditeur visuel */
function showCode(text) {
  mode = 'source';
  $('editor').hidden = true;
  $('source').hidden = false;
  body.classList.add('source-mode', 'code-mode');
  createSource($('source'), text, isDark(), afterChange, doc.code);
  $('st-source').classList.add('on');
}
function leaveCode() {
  if (!body.classList.contains('code-mode')) return;
  destroySource();
  mode = 'visual';
  $('source').hidden = true;
  $('editor').hidden = false;
  body.classList.remove('source-mode', 'code-mode');
  $('st-source').classList.remove('on');
}
async function stashCurrent() {
  if (doc.code && mode === 'source') {
    doc.body = sourceText();
    doc.scroll = 0;
    leaveCode();
    return;
  }
  if (mode === 'source') await toggleSource();
  if (crepe) { doc.body = crepe.getMarkdown(); doc.meta = liveMeta(); }
  doc.scroll = $('scroller').scrollTop;
}
async function activate(tab) {
  doc = tab;
  hideHome();
  applyDocMeta();
  if (tab.raw != null) {
    const raw = tab.raw;
    tab.raw = null;
    await loadDocument(tab.path, raw);
  } else if (tab.code) {
    showCode(tab.body);
  } else {
    await mountEditor(tab.body, tab.meta);
  }
  $('scroller').scrollTop = tab.scroll || 0;
  updateTitle();
  updateStats();
  updateOutline();
  find.refresh();
  watchOpenFiles();
  pmView()?.focus();
}
async function switchTab(tab) {
  if (!tab || tab === doc) return;
  if (split && (tab.code || doc.code)) { toast(t('Le côte à côte n’est disponible que pour les notes.')); return; }
  if (split && otherPane().tab === tab) { await focusPane(otherPane().i); return; } // déjà affiché dans l'autre volet
  await stashCurrent();
  await activate(tab);
}
/** Ouvre un contenu dans un nouvel onglet (ou réutilise l'onglet vide affiché). */
async function openInTab(path, content) {
  const existing = path && tabs.find((t) => t.path === path);
  if (existing) { await switchTab(existing); hideHome(); return; }
  if (split && codeLang(path)) await closeSplit({ closeActive: false });
  if (!isBlank(doc)) {
    await stashCurrent();
    const t = makeTab();
    tabs.splice(tabs.indexOf(doc) + 1, 0, t);
    doc = t;
  }
  await loadDocument(path, content);
}
async function closeTab(tab = doc) {
  if (tab !== doc) await switchTab(tab);
  if (tab !== doc) return false;
  updateDirty();
  if (doc.dirty) {
    const r = await askUnsaved(fileName(doc.path));
    if (r === 'cancel') return false;
    if (r === 'save' && !(await save())) return false;
  }
  const i = tabs.indexOf(doc);
  tabs.splice(i, 1);
  if (split) {
    // le volet affiche un autre onglet libre, sinon il se ferme
    const free = tabs.filter((t) => t !== otherPane().tab);
    if (!free.length) { await closeSplit({ closeActive: true }); return true; }
    await activate(free[Math.min(i, free.length - 1)]);
    return true;
  }
  if (!tabs.length) {
    // plus rien d'ouvert : on reste sur l'écran principal, vide, avec une invitation discrète
    const t = makeTab();
    tabs.push(t);
    doc = t;
    await loadDocument(null, '');
    setEmpty(true);
    return true;
  }
  await activate(tabs[Math.min(i, tabs.length - 1)]);
  return true;
}
function cycleTab(dir) {
  if (tabs.length < 2) return;
  const i = (tabs.indexOf(doc) + dir + tabs.length) % tabs.length;
  switchTab(tabs[i]);
}
function renderTabs() {
  const bar = $('tabbar');
  if (!bar) return;
  const strip = $('tabstrip');
  strip.innerHTML = '';
  const other = split ? otherPane().tab : null;
  for (const t of tabs) {
    const el = document.createElement('div');
    el.className = `tab${t === doc ? ' active' : ''}${t === other ? ' in-other' : ''}${t.dirty ? ' dirty' : ''}`;
    el.title = t.path || 'Nouveau document';
    const name = document.createElement('span');
    name.className = 'tab-name';
    name.textContent = stripExt(fileName(t.path));
    const close = document.createElement('button');
    close.className = 'tab-close';
    close.title = 'Fermer (Ctrl+W)';
    close.textContent = '×';
    close.onclick = (e) => { e.stopPropagation(); queue(() => closeTab(t)); };
    el.append(name, close);
    el.onclick = () => { queue(() => switchTab(t)); };
    el.onauxclick = (e) => { if (e.button === 1) { e.preventDefault(); queue(() => closeTab(t)); } };
    strip.appendChild(el);
  }
  const add = document.createElement('button');
  add.className = 'tab-add';
  add.title = 'Nouveau document (Ctrl+N)';
  add.textContent = '+';
  add.onclick = () => { queue(() => newFile()); };
  strip.appendChild(add);
  strip.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $('tt-split').classList.toggle('on', split);
}
function watchOpenFiles() {
  api.watchFiles(tabs.map((t) => t.path).filter(Boolean));
}

/* Une note ouverte a changé sur le disque (Syncthing, autre appareil, autre logiciel) */
/** Fichiers que Scribis vient lui-même de créer, renommer ou déplacer : leurs changements sur le disque sont les nôtres */
const ownChanges = new Map();
const markOwn = (p) => { if (p) ownChanges.set(p, Date.now()); };
api.on('file:changed', (p) => {
  queue(async () => {
    const t = tabs.find((x) => x.path === p);
    if (!t) return;
    if (Date.now() - (ownChanges.get(p) || 0) < 5000) return;
    let content;
    try { content = await api.readRaw(p); } catch { return; } // supprimé ou en cours d'écriture
    if (content === t.saved || content.replace(/\r\n/g, '\n') === t.saved) return; // notre propre enregistrement
    if (t === doc) updateDirty();
    if (t.dirty) {
      const reload = await api.confirm(
        `« ${fileName(p)} » a été modifié sur le disque.`,
        'Il a sans doute été mis à jour par la synchronisation. Recharger cette version ? Vos modifications non enregistrées dans Scribis seraient perdues.',
        'Recharger',
      );
      if (!reload) return;
    }
    if (split && otherPane().tab === t) await focusPane(otherPane().i);
    if (t === doc) {
      const top = $('scroller').scrollTop;
      await loadDocument(p, content);
      $('scroller').scrollTop = top;
      toast('Note mise à jour depuis le disque');
    } else {
      t.raw = content;
      t.dirty = false;
      renderTabs();
    }
  }).catch((e) => console.error(e));
});
api.on('folder:changed', () => { if (!document.querySelector('.tree-rename')) refreshTree(); });

async function rebuildEditor() {
  if (split && otherPane().crepe) {
    const back = activePane;
    await focusPane(otherPane().i);
    await rebuildOne();
    await focusPane(back);
  }
  await rebuildOne();
}
async function rebuildOne() {
  if (!crepe || mode === 'source') return;
  const top = $('scroller').scrollTop;
  const md = crepe.getMarkdown();
  await mountEditor(md, liveMeta());
  $('scroller').scrollTop = top;
  afterChange();
}

/* ---------- Fichiers ---------- */

/**
 * Nouveau fichier (accueil, « + » des onglets, Ctrl+N) : avec un dossier ouvert, il est créé tout de suite
 * dans la barre latérale, prêt à être renommé ; sans dossier, une note sans titre à enregistrer plus tard.
 */
async function newFile() {
  if (!folder) { await newDoc(); hideHome(); pmView()?.focus(); return; }
  if (!settings.sidebar || settings.sidebarTab !== 'files') await setSetting({ sidebar: true, sidebarTab: 'files' });
  const dir = selectedDir && !isVaultPath(selectedDir) ? selectedDir : folder;
  await createIn('file', dir);
}
/** Écran principal sans document : l'éditeur est caché, seul un petit texte propose de créer ou d'ouvrir un fichier */
function setEmpty(on) {
  body.classList.toggle('no-doc', on);
  $('empty-doc').hidden = !on;
}
$('empty-new').onclick = () => queue(async () => { setEmpty(false); await newFile(); });
$('empty-open').onclick = async () => { const p = await api.openDialog(); if (p) await openPath(p); };
async function newDoc() {
  setEmpty(false);
  if (!isBlank(doc)) {
    await stashCurrent();
    const t = makeTab();
    tabs.splice(tabs.indexOf(doc) + 1, 0, t);
    doc = t;
  }
  try { await loadDocument(null, ''); } catch (e) { console.error(e); await recoverEditor(); }
}

/** Message d'erreur fichier compréhensible (les codes Node sont peu parlants). */
function explainFsError(e) {
  const msg = String((e && e.message) || e);
  const code = (/\b(EPERM|EACCES|ENOENT|EBUSY|EISDIR|EMFILE)\b/.exec(msg) || [])[1];
  const human = {
    EPERM: 'Windows refuse l’accès à ce fichier. Le dossier est peut-être protégé (par exemple par l’« Accès contrôlé aux dossiers » de Sécurité Windows) : autorisez Scribis dans Sécurité Windows → Protection contre les ransomware, ou choisissez un autre dossier.',
    EACCES: 'Accès refusé : vous n’avez pas les droits sur ce fichier ou ce dossier.',
    ENOENT: 'Le fichier n’existe plus (déplacé, renommé ou supprimé).',
    EBUSY: 'Le fichier est verrouillé par un autre logiciel. Fermez-le puis réessayez.',
    EISDIR: 'C’est un dossier, pas un fichier.',
  }[code];
  return human ? `${human}\n\nDétail technique : ${msg.replace(/^Error invoking remote method '[^']+': /, '')}` : msg;
}

/** Notes du coffre ouvertes pendant cette session : listées dans l'accueil, jamais écrites sur le disque */
const privRecent = [];
async function openPath(p) {
  if (isVaultPath(p)) { const i = privRecent.indexOf(p); if (i >= 0) privRecent.splice(i, 1); privRecent.unshift(p); privRecent.length = Math.min(privRecent.length, 8); }
  if (p === doc.path) { hideHome(); return; }
  const open = tabs.find((t) => t.path === p);
  if (open) { await switchTab(open); return; }
  let content;
  try {
    ({ content } = await api.readFile(p));
  } catch (e) {
    api.showError('Impossible de lire le fichier.', `${p}\n\n${explainFsError(e)}`);
    return;
  }
  try {
    await openInTab(p, content);
  } catch (e) {
    console.error(e);
    await recoverEditor();
    api.showError('Le fichier a été lu mais n’a pas pu être affiché.', `${p}\n\n${e.message || e}`);
  }
}

/** Si l'affichage d'un document échoue, on repart sur un éditeur vide et utilisable. */
async function recoverEditor() {
  leaveCode();
  doc.code = null;
  crepe = null;
  $('editor').innerHTML = '';
  doc.path = null;
  doc.front = '';
  doc.meta = emptyMeta();
  applyDocMeta();
  try { await mountEditor(''); } catch (err) { console.error(err); }
  doc.saved = currentMarkdown();
  doc.dirty = false;
  updateTitle();
  pmView()?.focus();
}

async function openDialog() {
  const p = await api.openDialog();
  if (p) openPath(p);
}

/* ---------- Nom du fichier ↔ titre H1 ---------- */
const baseName = (p) => (p ? fileName(p).replace(/\.[^.]+$/, '') : '');
const safeName = (x) => x.replace(/[\\/:*?"<>|#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
function firstH1(md) {
  const b = splitFrontMatter(md).body;
  const m = /^\s*#[ \t]+(.+?)[ \t#]*$/m.exec(b);
  if (!m) return null;
  // seulement si le H1 est le premier bloc du document
  return b.slice(0, m.index).trim() ? null : m[1].replace(/[*_`~]/g, '').trim();
}
const linkOn = () => settings.titleLink !== false;
/** Lié si le document est vide ou si son premier titre est déjà le nom du fichier. */
function titleMatchesName(md, p) {
  if (!p) return true;
  const b = splitFrontMatter(md).body.trim();
  if (!b) return true;
  const h = firstH1(md);
  return h != null && safeName(h) === baseName(p);
}
/** Le fichier vient d'être renommé : on reporte le nom dans le titre H1 du document ouvert. */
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
  } else return;
  save({ silent: true });
}

function suggestedName() {
  const first = currentMarkdown().replace(/^---[\s\S]*?---\s*/, '').match(/^#{1,6}\s+(.+)$/m) || currentMarkdown().match(/^\s*(\S.{0,60})/);
  const base = first ? first[1].replace(/[\\/:*?"<>|#]/g, '').trim().slice(0, 60) : 'Sans titre';
  return `${base || 'Sans titre'}.md`;
}

async function save({ saveAs = false, silent = false } = {}) {
  let target = doc.path;
  if (!target || saveAs) {
    target = await api.saveDialog(doc.path ? fileName(doc.path) : suggestedName());
    if (!target) return false;
  }
  let md = currentMarkdown();
  const relocated = doc.code ? md : await api.relocateImages({ markdown: md, docPath: target });
  try {
    await api.writeFile(target, doc.code && doc.eol === '\r\n' ? relocated.replace(/\n/g, '\r\n') : relocated);
  } catch (e) {
    api.showError('Échec de l’enregistrement.', `${target}\n\n${explainFsError(e)}`);
    return false;
  }
  const firstSave = doc.path !== target;
  doc.path = target;
  // Titre H1 modifié → le fichier prend le même nom
  if (doc.code) doc.code = codeLang(target) || doc.code;
  if (!firstSave && linkOn() && doc.titleLink && !doc.code) {
    const h = firstH1(md);
    const want = h && safeName(h);
    if (want && want !== baseName(target)) {
      try {
        const ext = (/\.[^.\\/]+$/.exec(target) || ['.md'])[0];
        const to = await api.rename(target, `${want}${ext}`);
        afterPathChange(target, to);
        target = to;
        refreshTree();
      } catch (e) { console.warn('renommage d’après le titre impossible', e); }
    }
  } else if (firstSave && !doc.code) doc.titleLink = titleMatchesName(md, target);
  if (relocated !== md) {
    // Les images collées avant le premier enregistrement ont été déplacées dans « assets ».
    md = relocated;
    const { front: rawFront, body: b } = splitFrontMatter(md);
    doc.front = extractMeta(rawFront).front;
    if (mode === 'source') sourceView().dispatch({ changes: { from: 0, to: sourceView().state.doc.length, insert: md } });
    else await mountEditor(b, liveMeta());
  }
  doc.saved = md;
  doc.dirty = false;
  updateTitle();
  if (histOpen) refreshHistory();
  scheduleSync();
  if (firstSave && folder && (target.startsWith(folder) || isVaultPath(target))) refreshTree();
  if (!silent) toast('Enregistré');
  return true;
}

/* ---------- Mode source ---------- */
async function toggleSource() {
  if (doc.code) { toast(t('Ce fichier s’affiche toujours en mode source.')); return; }
  if (mode === 'visual') {
    const text = currentMarkdown();
    const top = $('scroller').scrollTop;
    mode = 'source';
    $('editor').hidden = true;
    $('source').hidden = false;
    body.classList.add('source-mode');
    createSource($('source'), text, isDark(), afterChange);
    // place grossièrement la vue au même endroit
    const cm = sourceView();
    const ratio = top / Math.max(1, $('scroller').scrollHeight);
    requestAnimationFrame(() => { cm.scrollDOM.scrollTop = ratio * cm.scrollDOM.scrollHeight; });
  } else {
    const text = sourceText();
    const { front: rawFront, body: b } = splitFrontMatter(text);
    const { front, meta } = extractMeta(rawFront);
    doc.front = front;
    doc.meta = meta;
    applyDocMeta();
    destroySource();
    mode = 'visual';
    $('source').hidden = true;
    $('editor').hidden = false;
    body.classList.remove('source-mode');
    await mountEditor(b, meta);
    pmView()?.focus();
  }
  $('st-source').classList.toggle('on', mode === 'source');
  afterChange();
}

/* ---------- Barre latérale ---------- */
function showTab(tab) {
  document.querySelectorAll('.sb-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.sb-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tab}`));
}
document.querySelectorAll('.sb-tab').forEach((b) => { b.onclick = () => setSetting({ sidebarTab: b.dataset.tab }); });

function scrollToEl(el) {
  const sc = $('scroller');
  sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 24;
}

const updateOutline = debounce(() => {
  const nav = $('outline');
  nav.innerHTML = '';
  let items = [];
  if (mode === 'source') {
    let inFence = false;
    sourceText().split('\n').forEach((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
      const m = !inFence && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (m) items.push({ level: m[1].length, text: m[2], line: i + 1 });
    });
  } else {
    items = [...document.querySelectorAll('#editor .ProseMirror :is(h1,h2,h3,h4,h5,h6)')]
      .map((el) => ({ level: Number(el.tagName[1]), text: el.textContent.trim(), el }))
      .filter((h) => h.text);
  }
  if (!items.length) {
    nav.innerHTML = '<div class="tree-empty">Les titres du document apparaîtront ici.</div>';
    return;
  }
  for (const it of items) {
    const a = document.createElement('a');
    a.textContent = it.text;
    a.dataset.level = it.level;
    a.title = it.text;
    a.onclick = () => {
      if (it.el) scrollToEl(it.el);
      else {
        const cm = sourceView();
        const line = cm.state.doc.line(it.line);
        cm.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
        cm.focus();
      }
    };
    a._target = it.el;
    nav.appendChild(a);
  }
  highlightOutline();
}, 200);

function highlightOutline() {
  const links = [...$('outline').querySelectorAll('a')];
  if (!links.length || mode === 'source') return;
  const limit = $('scroller').getBoundingClientRect().top + 90;
  let cur = null;
  for (const a of links) { if (a._target && a._target.getBoundingClientRect().top <= limit) cur = a; }
  links.forEach((a) => a.classList.toggle('current', a === cur));
}
document.querySelectorAll('.scroller').forEach((sc) => sc.addEventListener('scroll', debounce(() => { if (sc.id === 'scroller') highlightOutline(); }, 60), { passive: true }));

async function openFolder(dir) {
  const d = dir || (await api.openFolderDialog());
  if (!d) return;
  folder = d;
  api.watchFolder(folder);
  if (!dir) setSetting({ lastFolder: d, sidebar: true, sidebarTab: 'files' });
  refreshTree();
  runSync();
}

/* ---------- Arborescence : fichiers et dossiers ---------- */
const SEP = navigator.userAgent.includes('Windows') ? '\\' : '/';
let selectedDir = null; // dossier cible pour « + » (null = racine)
const ICON_EDIT = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 2.5l3 3L6 13H3v-3z"/></svg>';
const ICON_DEL = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/></svg>';
const ICON_FOLDER = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M1.5 4.5v8h13v-7H8L6.5 3.5h-5z"/></svg>';

const openDirs = new Set(JSON.parse(sessionStorage.getItem('openDirs') || '[]'));
const saveOpenDirs = () => sessionStorage.setItem('openDirs', JSON.stringify([...openDirs]));
const isInside = (p, dir) => p === dir || p.startsWith(dir + (String(dir).startsWith('vault:') ? '/' : SEP));
const isVaultPath = (p) => typeof p === 'string' && (p === 'vault:' || p.startsWith('vault:/'));
let spaces = null; // { shared, vault: { exists, unlocked } }
const closedSpaces = new Set(JSON.parse(sessionStorage.getItem('closedSpaces') || '[]'));
const ICON_LOCK = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>';
const ICON_UNLOCK = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.9-.7"/></svg>';
const ICON_GLOBE = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2 2.2 2 9.8 0 12M8 2c-2 2.2-2 9.8 0 12"/></svg>';
const ICON_CLOUD = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M4.5 12.5h7a3 3 0 0 0 .4-6 4 4 0 0 0-7.6 1A2.5 2.5 0 0 0 4.5 12.5z"/></svg>';
/** Nom lisible d'un dossier (racines des espaces comprises) */
function placeName(p) {
  if (p === folder) return t('Public');
  if (p === 'vault:') return t('Privé');
  if (spaces && p === spaces.shared) return t('Partagé');
  return p.split(/[\\/]/).pop();
}
/** Le coffre est-il ouvert ? Sinon on demande la clé. */
async function ensureVault() {
  if (spaces && spaces.vault.unlocked) return true;
  if (!spaces || !spaces.vault.exists) { await createVaultDialog(); } else { await unlockVaultDialog(); }
  return !!(spaces && spaces.vault.unlocked);
}

async function refreshTree() {
  const box = $('file-tree');
  if (!folder) {
    $('folder-name').textContent = t('Aucun dossier');
    box.innerHTML = '<div class="tree-empty">Ouvrez un dossier pour naviguer entre vos notes.<br><button id="tree-open">Ouvrir un dossier…</button></div>';
    $('tree-open').onclick = () => openFolder();
    return;
  }
  const [tree, info] = await Promise.all([api.folderTree(folder), api.spaceInfo(folder)]);
  spaces = info;
  const vtree = info.vault.unlocked ? await api.vaultTree() : null;
  const stree = await api.folderTree(info.shared);
  $('folder-name').textContent = tree.name;
  $('folder-name').title = tree.path;
  box.innerHTML = '';
  if (selectedDir && !isInside(selectedDir, folder) && !isVaultPath(selectedDir)) selectedDir = null;
  if (selectedDir && isVaultPath(selectedDir) && !info.vault.unlocked) selectedDir = null;
  const build = (nodes, parent) => {
    for (const n of nodes) {
      const row = document.createElement('div');
      row.className = 'tree-item';
      row.dataset.path = n.path;
      row.dataset.type = n.type;
      row.draggable = true;
      const label = document.createElement('span');
      label.className = 'tree-label';
      label.textContent = n.type === 'dir' ? n.name : stripExt(n.name);
      const actions = document.createElement('span');
      actions.className = 'tree-actions';
      actions.innerHTML = `<button data-act="rename" title="Renommer">${ICON_EDIT}</button><button data-act="delete" title="Supprimer">${ICON_DEL}</button>`;
      if (n.type === 'dir') {
        const wrap = document.createElement('div');
        wrap.className = `tree-dir${openDirs.has(n.path) ? ' open' : ''}`;
        row.innerHTML = `<span class="twisty">▶</span><span class="tree-icon">${ICON_FOLDER}</span>`;
        row.append(label, actions);
        row.classList.toggle('selected', selectedDir === n.path);
        const kids = document.createElement('div');
        kids.className = 'tree-children';
        build(n.children, kids);
        wrap.append(row, kids);
        parent.appendChild(wrap);
      } else {
        row.innerHTML = '<span class="twisty"></span>';
        // petite étiquette discrète du type de fichier (md, txt, xml…)
        const ext = extOf(n.name);
        const tag = document.createElement('span');
        tag.className = `tree-ext ext-${extFamily(n.name)}`;
        tag.textContent = ext;
        row.append(label, tag, actions);
        row.title = n.name;
        parent.appendChild(row);
      }
    }
  };
  // Trois espaces : public (le dossier), privé (coffre chiffré), partagé (bientôt synchronisé dans le cloud)
  const section = (key, label, icon, rootPath, extra = '') => {
    const wrap = document.createElement('div');
    wrap.className = `tree-dir space space-${key}${closedSpaces.has(key) ? '' : ' open'}`;
    const head = document.createElement('div');
    head.className = 'tree-item space-head';
    head.dataset.path = rootPath;
    head.dataset.type = 'dir';
    head.dataset.space = key;
    head.innerHTML = `<span class="twisty">▶</span><span class="space-icon">${icon}</span><span class="space-label">${label}</span>${extra}`;
    head.classList.toggle('selected', selectedDir === rootPath && rootPath !== folder);
    const kids = document.createElement('div');
    kids.className = 'tree-children space-body';
    wrap.append(head, kids);
    box.appendChild(wrap);
    return kids;
  };
  const ADD = `<button class="space-act" data-act="add" title="${t('Nouveau fichier ou dossier')}"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>`;
  const pub = section('public', t('Public'), ICON_GLOBE, folder, ADD);
  if (!tree.children.length) pub.innerHTML = `<div class="tree-empty">${t('Ce dossier est vide.')}</div>`;
  else build(tree.children, pub);
  const v = info.vault;
  const priv = section('prive', t('Privé'), v.unlocked ? ICON_UNLOCK : ICON_LOCK, 'vault:',
    v.unlocked ? `${ADD}<button class="space-act" data-act="lock" title="${t('Verrouiller le coffre')}">${ICON_LOCK}</button>` : ADD);
  if (!v.exists) priv.innerHTML = `<div class="space-hint">${t('Notes chiffrées, illisibles sans votre clé.')}<br><button class="space-btn" data-act="create-vault">${t('Créer le coffre…')}</button></div>`;
  else if (!v.unlocked) priv.innerHTML = `<div class="space-hint">${t('Coffre verrouillé.')}<br><button class="space-btn" data-act="unlock">${t('Déverrouiller…')}</button></div>`;
  else if (!vtree.children.length) priv.innerHTML = `<div class="tree-empty">${t('Glissez une note ici pour la chiffrer.')}</div>`;
  else build(vtree.children, priv);
  const synced = !!(settings.sync && settings.sync.enabled);
  const shr = section('partage', t('Partagé'), ICON_CLOUD, info.shared, `${synced ? `<span class="space-soon">${t('GitHub')}</span>` : ''}${ADD}`);
  if (!stree.children.length) shr.innerHTML = `<div class="tree-empty">${t(synced ? 'Notes à partager, synchronisées avec GitHub.' : 'Notes à partager. Activez la synchronisation GitHub dans les Paramètres.')}</div>`;
  else build(stree.children, shr);
  updateTitle();
}

// Clic : ouvrir une note / déplier un dossier ; boutons crayon et corbeille
$('file-tree').addEventListener('click', (e) => {
  const sp = e.target.closest('[data-act="create-vault"], [data-act="unlock"], [data-act="lock"], [data-act="add"]');
  if (sp) {
    e.stopPropagation();
    if (sp.dataset.act === 'add') {
      const dir = sp.closest('.space-head').dataset.path;
      const r = sp.getBoundingClientRect();
      const go = async (kind) => { if (isVaultPath(dir) && !(await ensureVault())) return; createIn(kind, dir); };
      popMenu([{ label: t('Nouveau fichier'), run: () => go('file') }, { label: t('Nouveau dossier'), run: () => go('dir') }], r.left, r.bottom + 4);
      return;
    }
    if (sp.dataset.act === 'create-vault') createVaultDialog();
    else if (sp.dataset.act === 'unlock') unlockVaultDialog();
    else lockVault();
    return;
  }
  const head = e.target.closest('.space-head');
  if (head) {
    const wrap = head.parentElement;
    wrap.classList.toggle('open');
    const k = head.dataset.space;
    if (wrap.classList.contains('open')) closedSpaces.delete(k); else closedSpaces.add(k);
    sessionStorage.setItem('closedSpaces', JSON.stringify([...closedSpaces]));
    selectedDir = head.dataset.path === folder ? null : head.dataset.path;
    document.querySelectorAll('#file-tree .tree-item.selected').forEach((el) => el.classList.remove('selected'));
    if (selectedDir) head.classList.add('selected');
    if (k === 'prive' && spaces && !spaces.vault.unlocked && wrap.classList.contains('open')) ensureVault();
    return;
  }
  const row = e.target.closest('.tree-item');
  if (!row || row.querySelector('input')) return;
  const act = e.target.closest('[data-act]');
  const p = row.dataset.path;
  if (act) {
    e.stopPropagation();
    if (act.dataset.act === 'rename') startRename(row);
    else deleteEntry(p, row.dataset.type);
    return;
  }
  if (row.dataset.type === 'dir') {
    const wrap = row.parentElement;
    wrap.classList.toggle('open');
    if (wrap.classList.contains('open')) openDirs.add(p); else openDirs.delete(p);
    saveOpenDirs();
    selectedDir = selectedDir === p && !wrap.classList.contains('open') ? null : p;
    document.querySelectorAll('#file-tree .tree-item.selected').forEach((el) => el.classList.remove('selected'));
    if (selectedDir) row.classList.add('selected');
  } else openPath(p);
});
// Clic dans le vide de l'arborescence : la cible redevient la racine
$('file-tree').addEventListener('mousedown', (e) => {
  if (e.target.id === 'file-tree') {
    selectedDir = null;
    document.querySelectorAll('#file-tree .tree-item.selected').forEach((el) => el.classList.remove('selected'));
  }
});

/** Renommage directement dans la liste */
function startRename(row) {
  const label = row.querySelector('.tree-label');
  const p = row.dataset.path;
  const isFile = row.dataset.type === 'file';
  const ext = isFile ? (/\.[^.\\/]+$/.exec(p) || [''])[0] : '';
  const input = document.createElement('input');
  input.className = 'tree-rename';
  input.value = label.textContent;
  input.spellcheck = false;
  label.replaceWith(input);
  row.draggable = false;
  input.focus();
  input.select();
  let done = false;
  const finish = async (commit) => {
    if (done) return;
    done = true;
    const name = input.value.trim();
    if (!commit || !name || name === label.textContent) { refreshTree(); return; }
    try {
      const to = await api.rename(p, isFile ? `${name}${ext}` : name);
      afterPathChange(p, to);
      if (isFile && doc.path === to) nameToTitle(baseName(to));
    } catch (err) {
      api.showError('Renommage impossible.', explainFsError(err));
    }
    refreshTree();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    e.stopPropagation();
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
}

/** Met à jour le document ouvert quand son fichier (ou un dossier parent) change de chemin */
function afterPathChange(from, to) {
  markOwn(from);
  markOwn(to);
  for (const t of tabs) if (t.path && isInside(t.path, from)) t.path = to + t.path.slice(from.length);
  updateTitle();
  watchOpenFiles();
  if (selectedDir && isInside(selectedDir, from)) selectedDir = to + selectedDir.slice(from.length);
  if (openDirs.has(from)) { openDirs.delete(from); openDirs.add(to); saveOpenDirs(); }
}

async function deleteEntry(p, type) {
  const name = p.split(/[\\/]/).pop();
  const ok = await api.confirm(
    type === 'dir' ? `Supprimer le dossier « ${name} » et tout son contenu ?` : `Supprimer « ${stripExt(name)} » ?`,
    isVaultPath(p) ? 'Élément du coffre : il est effacé définitivement (pas de corbeille, pour ne rien laisser en clair).' : 'L’élément part dans la corbeille de Windows : vous pourrez le restaurer.',
    'Supprimer',
  );
  if (!ok) return;
  try {
    if (!(await api.trash(p))) return;
  } catch (e) {
    api.showError('Suppression impossible.', explainFsError(e));
    return;
  }
  // onglets du fichier (ou du dossier) supprimé : fermés sans demander d'enregistrer
  for (const t of tabs.filter((x) => x !== doc && x.path && isInside(x.path, p))) tabs.splice(tabs.indexOf(t), 1);
  if (doc.path && isInside(doc.path, p)) {
    doc.saved = currentMarkdown();
    doc.dirty = false;
    await closeTab(doc);
  }
  renderTabs();
  watchOpenFiles();
  if (selectedDir && isInside(selectedDir, p)) selectedDir = null;
  refreshTree();
}

async function createIn(kind, dir = selectedDir || folder) {
  if (!folder) return openFolder();
  if (kind === 'dir') {
    try {
      const p = await api.mkdir(dir, 'Nouveau dossier');
      if (dir !== folder) { openDirs.add(dir); saveOpenDirs(); }
      await refreshTree();
      const row = document.querySelector(`#file-tree .tree-item[data-path="${CSS.escape(p)}"]`);
      if (row) startRename(row);
    } catch (e) { api.showError('Impossible de créer le dossier.', explainFsError(e)); }
    return;
  }
  let p;
  try { p = await api.newInFolder(dir, 'Sans titre'); markOwn(p); } catch (e) {
    api.showError('Impossible de créer le fichier dans ce dossier.', explainFsError(e));
    return;
  }
  if (dir !== folder) { openDirs.add(dir); saveOpenDirs(); }
  await refreshTree();
  await openPath(p);
  const row = document.querySelector(`#file-tree .tree-item[data-path="${CSS.escape(p)}"]`);
  if (row) startRename(row);
}

/* ---------- Scanner du texte (zone de l'écran ou image) ---------- */
function pickImageFile() {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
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
async function startScan(fromFile = false) {
  if (!needVisual()) return;
  let img;
  try { img = fromFile ? await pickImageFile() : await api.scanCapture(); } catch (e) { toast(e.message || String(e), 5000); return; }
  if (!img) return;
  // image choisie sur le disque : on recadre d'abord (la capture d'écran, elle, est déjà une zone)
  if (fromFile) { img = await cropImage(img); if (!img) return; }
  const ready = await prepareImage(img);
  scanReview({
    image: img,
    recognize: async (_img, progress) => {
      const off = api.onScanProgress(progress);
      try { return await api.scanOcr(ready); } finally { off(); }
    },
    onInsert: (text, keep) => { const v = pmView(); if (v) { insertText(v, text, keep); afterChange(); } },
  });
}
window.addEventListener('scribis-scan', () => startScan());

/* ---------- Page de dessin : insérée dans la note comme image PNG (et modifiable ensuite) ---------- */
// La page de dessin s'ouvre dans sa propre fenêtre (déplaçable sur un autre écran, plein écran).
let drawSession = null; // { origin, edit }
function startDrawing(edit = null) {
  if (!needVisual()) return;
  if (drawSession) {
    if (edit) toast(t('Un dessin est déjà ouvert : insérez-le ou fermez-le d’abord.'), null, 4000);
    api.openDrawWindow({}).catch(() => {});
    return;
  }
  drawSession = { origin: doc, edit };
  api.openDrawWindow({ edit }).catch((e) => { drawSession = null; toast(e.message || String(e), null, 5000); });
}
api.onDraw(async (what, payload) => {
  const session = drawSession;
  drawSession = null;
  if (what !== 'insert' || !session) return;
  const bytes = Uint8Array.from(atob(payload.b64), (c) => c.charCodeAt(0));
  await insertDrawing(new Blob([bytes], { type: 'image/png' }), session);
});
async function insertDrawing(blob, { origin, edit }) {
  try {
    if (doc !== origin && tabs.includes(origin)) await switchTab(origin);
    if (doc !== origin) { toast(t('Revenez sur la note d’origine pour mettre à jour le dessin.'), null, 5000); return; }
    if (mode === 'source') await toggleSource();
    const src = await uploadImage(new File([blob], 'dessin.png', { type: 'image/png' }));
    const v = pmView();
    if (!v) return;
    let pos = null;
    if (edit) v.state.doc.descendants((n, p) => { if (pos == null && n.type.name === 'image-block' && n.attrs.src === edit.src) pos = p; return pos == null; });
    if (pos != null) {
      // remplace l'image du dessin modifié, puis met l'ancien fichier à la corbeille
      v.dispatch(v.state.tr.setNodeMarkup(pos, null, { ...v.state.doc.nodeAt(pos).attrs, src, alt: 'Dessin' }));
      if (doc.path && !/^(data|https?|blob|asset):/i.test(edit.src) && !/^vault:/.test(doc.path)) {
        const sep = doc.path.includes('\\') ? '\\' : '/';
        let rel = edit.src;
        try { rel = decodeURI(rel); } catch { /* tel quel */ }
        const abs = /^([A-Za-z]:[\\/]|\/)/.test(rel) ? rel : doc.path.replace(/[\\/][^\\/]*$/, '') + sep + rel.replace(/\//g, sep);
        if (api.removeAsset) api.removeAsset(abs).catch(() => {});
      }
    } else insertImageBlock(v, src, 'Dessin');
    v.focus();
    afterChange();
  } catch (e) { toast(e.message || String(e), null, 5000); }
}
window.addEventListener('scribis-draw-edit', async (e) => {
  const { src, url } = e.detail;
  try {
    const data = extractDrawing(await (await fetch(url)).arrayBuffer());
    if (!data) { toast(t('Cette image n’a pas été faite avec la page de dessin de Scribis : elle ne peut pas être modifiée.'), null, 5000); return; }
    startDrawing({ src, data });
  } catch (err) { toast(err.message || String(err), null, 5000); }
});
window.addEventListener('scribis-draw', () => startDrawing());
$('st-draw').onclick = () => startDrawing();
$('st-scan').onclick = () => startScan();

window.addEventListener('scribis-help', (e) => { if (e.detail === 'formulas') modal(FORMULAS_HTML); });

/* ---------- Fermeture sans enregistrer : boîte dans le style de Scribis ---------- */
function askUnsaved(name) {
  return new Promise((resolve) => {
    const box = $('modal');
    const esc = (x) => String(x).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    box.querySelector('.modal-body').innerHTML = `
      <div class="unsaved">
        <div class="unsaved-ico"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3.5h11l3.5 3.5v13H5z"/><path d="M8 3.5v5h7v-5M8 20.5v-6h8v6"/></svg></div>
        <h2>${t('Enregistrer les modifications ?')}</h2>
        <p>${esc(`Les modifications de « ${name} » seront perdues si vous ne les enregistrez pas.`)}</p>
        <div class="form-actions"><button class="btn-ghost" data-r="discard">${t('Ne pas enregistrer')}</button><span class="sp"></span><button class="btn-ghost" data-r="cancel">${t('Annuler')}</button><button class="btn-primary" data-r="save">${t('Enregistrer')}</button></div>
      </div>`;
    box.classList.add('form');
    box.hidden = false;
    const done = (r) => { box._cancel = null; box.hidden = true; box.classList.remove('form'); window.removeEventListener('keydown', key, true); resolve(r); };
    box._cancel = () => done('cancel'); // clic à côté, croix, Échap : la question reçoit toujours une réponse
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done('cancel'); } if (e.key === 'Enter') { e.preventDefault(); done('save'); } };
    window.addEventListener('keydown', key, true);
    box.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => done(b.dataset.r); });
    box.querySelector('.modal-close').onclick = () => done('cancel');
    setTimeout(() => box.querySelector('[data-r="save"]').focus(), 30);
  });
}

/* ---------- Coffre de l'espace privé ---------- */
function randomKey() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const chars = [...bytes].map((b) => abc[b % abc.length]).join('');
  return chars.match(/.{4}/g).join('-');
}
function formDialog(html, onSubmit) {
  return new Promise((resolve) => {
    const box = $('modal');
    box.querySelector('.modal-body').innerHTML = html;
    box.hidden = false;
    box.classList.add('form');
    const form = box.querySelector('form');
    const err = box.querySelector('.form-error');
    const finish = (v) => { box._cancel = null; box.hidden = true; box.classList.remove('form'); resolve(v); };
    box._cancel = () => finish(false);
    box.querySelector('.modal-close').onclick = () => finish(false);
    form.querySelector('[data-cancel]')?.addEventListener('click', () => finish(false));
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      err.textContent = '';
      try {
        const r = await onSubmit(form);
        if (r === true) finish(true); else { err.textContent = t(r || 'Erreur'); btn.disabled = false; }
      } catch (ex) { err.textContent = String(ex.message || ex).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); btn.disabled = false; }
    };
    setTimeout(() => form.querySelector('input')?.focus(), 30);
  });
}
async function createVaultDialog() {
  if (!folder) return false;
  const ok = await formDialog(`
    <h2>${t('Créer le coffre privé')}</h2>
    <p class="form-text">${t('Les notes de l’espace privé sont chiffrées (AES-256) : sans la clé, elles sont illisibles, dans Scribis comme depuis Windows.')}</p>
    <form>
      <label>${t('Clé du coffre')}<span class="form-row"><input name="k1" type="text" autocomplete="off" spellcheck="false" minlength="8" required><button type="button" class="btn-ghost" data-gen>${t('Générer')}</button></span></label>
      <label>${t('Confirmer la clé')}<input name="k2" type="password" autocomplete="off" required></label>
      <p class="form-warn">${t('Notez cette clé dans un endroit sûr (gestionnaire de mots de passe). Si vous la perdez, personne ne pourra récupérer vos notes.')}</p>
      <p class="form-error"></p>
      <div class="form-actions"><button type="button" class="btn-ghost" data-cancel>${t('Annuler')}</button><button type="submit" class="btn-primary">${t('Créer le coffre')}</button></div>
    </form>`, async (form) => {
    if (form.k1.value.length < 8) return 'La clé doit faire au moins 8 caractères.';
    if (form.k1.value !== form.k2.value) return 'Les deux saisies ne sont pas identiques.';
    await api.vaultCreate(folder, form.k1.value);
    return true;
  });
  const gen = document.querySelector('#modal [data-gen]');
  if (gen) gen.onclick = null;
  if (ok) { toast(t('Coffre créé et ouvert')); await refreshTree(); }
  return ok;
}
// bouton « Générer » (délégué : la boîte est recréée à chaque ouverture)
document.addEventListener('click', (e) => {
  const gen = e.target.closest('#modal [data-gen]');
  if (!gen) return;
  const form = gen.closest('form');
  const k = randomKey();
  form.k1.value = k;
  form.k2.value = k;
  navigator.clipboard.writeText(k).then(() => toast(t('Clé copiée dans le presse-papiers'))).catch(() => {});
});
async function unlockVaultDialog() {
  if (!folder) return false;
  const ok = await formDialog(`
    <h2>${t('Déverrouiller l’espace privé')}</h2>
    <form>
      <label>${t('Clé du coffre')}<input name="k" type="password" autocomplete="off" required></label>
      <p class="form-error"></p>
      <div class="form-actions"><button type="button" class="btn-ghost" data-cancel>${t('Annuler')}</button><button type="submit" class="btn-primary">${t('Déverrouiller')}</button></div>
    </form>`, async (form) => ((await api.vaultUnlock(folder, form.k.value)) ? true : 'Clé incorrecte.'));
  if (ok) await refreshTree();
  return ok;
}
async function lockVault() {
  // les notes chiffrées ouvertes sont enregistrées puis fermées
  for (const tab of tabs.filter((x) => isVaultPath(x.path))) {
    await switchTab(tab);
    updateDirty();
    if (doc.dirty) await save({ silent: true });
    doc.dirty = false;
    await closeTab(doc);
  }
  await api.vaultLock();
  toast(t('Coffre verrouillé'));
  await refreshTree();
}

/* Copier / coller / dupliquer */
let clipboardEntry = null;
async function copyEntry(from, destDir) {
  try {
    const to = await api.copy(from, destDir);
    if (destDir !== folder) { openDirs.add(destDir); saveOpenDirs(); }
    await refreshTree();
    const row = document.querySelector(`#file-tree .tree-item[data-path="${CSS.escape(to)}"]`);
    if (row) { row.scrollIntoView({ block: 'nearest' }); startRename(row); }
  } catch (e) {
    if (!(await api.exists(from))) clipboardEntry = null;
    api.showError('Copie impossible.', explainFsError(e));
  }
}

/* Petit menu (bouton + et clic droit) */
function popMenu(items, x, y) {
  const m = $('ctxmenu');
  m.innerHTML = '';
  for (const it of items) {
    if (it === '-') { m.appendChild(Object.assign(document.createElement('div'), { className: 'ctx-sep' })); continue; }
    const b = document.createElement('button');
    b.textContent = it.label;
    if (it.danger) b.classList.add('danger');
    b.onclick = () => { m.hidden = true; it.run(); };
    m.appendChild(b);
  }
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.min(x, window.innerWidth - r.width - 8)}px`;
  m.style.top = `${Math.min(y, window.innerHeight - r.height - 8)}px`;
}
window.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctxmenu')) $('ctxmenu').hidden = true; }, true);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('ctxmenu').hidden = true; });

$('btn-new-in-folder').onclick = (e) => {
  if (!folder) return openFolder();
  const target = selectedDir || folder;
  if (isVaultPath(target) && !(spaces && spaces.vault.unlocked)) { ensureVault(); return; }
  const where = target === folder ? '' : ` dans « ${placeName(target)} »`;
  const r = e.currentTarget.getBoundingClientRect();
  popMenu([
    { label: `Nouveau fichier${where}`, run: () => createIn('file', target) },
    { label: `Nouveau dossier${where}`, run: () => createIn('dir', target) },
  ], r.left, r.bottom + 4);
};

$('file-tree').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (!folder) return;
  const row = e.target.closest('.tree-item');
  if (!row) {
    const items = [
      { label: 'Nouveau fichier', run: () => createIn('file', folder) },
      { label: 'Nouveau dossier', run: () => createIn('dir', folder) },
    ];
    if (clipboardEntry) items.push('-', { label: 'Coller', run: () => copyEntry(clipboardEntry, folder) });
    popMenu(items, e.clientX, e.clientY);
    return;
  }
  const p = row.dataset.path;
  const isDir = row.dataset.type === 'dir';
  const pasteDir = isDir ? p : p.replace(/[\\/][^\\/]*$/, '');
  if (row.classList.contains('space-head')) {
    const items = [];
    if (row.dataset.space === 'prive' && !(spaces && spaces.vault.unlocked)) {
      items.push(spaces && spaces.vault.exists ? { label: t('Déverrouiller…'), run: () => unlockVaultDialog() } : { label: t('Créer le coffre…'), run: () => createVaultDialog() });
    } else {
      items.push({ label: t('Nouveau fichier ici'), run: () => createIn('file', p) }, { label: t('Nouveau dossier ici'), run: () => createIn('dir', p) });
      if (clipboardEntry) items.push('-', { label: t('Coller'), run: () => copyEntry(clipboardEntry, p) });
      if (row.dataset.space === 'prive') items.push('-', { label: t('Verrouiller le coffre'), run: () => lockVault() });
      if (row.dataset.space !== 'prive') items.push('-', { label: t('Afficher dans l’explorateur'), run: () => api.openExternal(p) });
    }
    popMenu(items, e.clientX, e.clientY);
    return;
  }
  const items = isDir
    ? [
      { label: 'Nouveau fichier ici', run: () => createIn('file', p) },
      { label: 'Nouveau dossier ici', run: () => createIn('dir', p) },
      '-',
    ]
    : [{ label: 'Ouvrir', run: () => openPath(p) }, '-'];
  items.push(
    { label: 'Dupliquer', run: () => copyEntry(p, p.replace(/[\\/][^\\/]*$/, '')) },
    { label: 'Copier', run: () => { clipboardEntry = p; toast(`« ${p.split(/[\\/]/).pop()} » copié`); } },
  );
  if (clipboardEntry) items.push({ label: `Coller${isDir ? ' dans ce dossier' : ''}`, run: () => copyEntry(clipboardEntry, pasteDir) });
  items.push(
    '-',
    { label: 'Renommer', run: () => startRename(row) },
    ...(isVaultPath(p) ? [] : [{ label: 'Afficher dans l’explorateur', run: () => api.reveal(p) }]),
    '-',
    { label: 'Supprimer', danger: true, run: () => deleteEntry(p, row.dataset.type) },
  );
  popMenu(items, e.clientX, e.clientY);
});

/* Glisser-déposer : déplacer une note ou un dossier dans un autre dossier */
let dragPath = null;
$('file-tree').addEventListener('dragstart', (e) => {
  const row = e.target.closest('.tree-item');
  if (!row || row.classList.contains('space-head')) { e.preventDefault(); return; }
  dragPath = row.dataset.path;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/x-scribis-path', dragPath);
  row.classList.add('dragging');
});
$('file-tree').addEventListener('dragend', () => {
  dragPath = null;
  document.querySelectorAll('#file-tree .dragging, #file-tree .drop-target, #file-tree.drop-target').forEach((el) => el.classList.remove('dragging', 'drop-target'));
});
const dropDirOf = (e) => {
  const row = e.target.closest('.tree-item');
  if (row) return row.dataset.type === 'dir' ? { dir: row.dataset.path, el: row } : null;
  return e.target.closest('#file-tree') ? { dir: folder, el: $('file-tree') } : null;
};
$('file-tree').addEventListener('dragover', (e) => {
  if (!dragPath) return;
  const t = dropDirOf(e);
  document.querySelectorAll('#file-tree .drop-target, #file-tree.drop-target').forEach((el) => el.classList.remove('drop-target'));
  if (!t || isInside(t.dir, dragPath)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  t.el.classList.add('drop-target');
  // un dossier survolé un instant s'ouvre tout seul
  if (t.el.classList.contains('tree-item') && !t.el.parentElement.classList.contains('open')) {
    clearTimeout(t.el._openTimer);
    t.el._openTimer = setTimeout(() => { t.el.parentElement.classList.add('open'); openDirs.add(t.dir); saveOpenDirs(); }, 700);
  }
});
$('file-tree').addEventListener('drop', async (e) => {
  if (!dragPath) return;
  e.preventDefault();
  e.stopPropagation();
  const t = dropDirOf(e);
  const from = dragPath;
  dragPath = null;
  if (!t || isInside(t.dir, from)) return;
  if (isVaultPath(t.dir) && !(await ensureVault())) return;
  if (isVaultPath(t.dir) !== isVaultPath(from)) {
    const name = from.split(/[\\/]/).pop();
    const ok = await api.confirm(
      isVaultPath(t.dir) ? `Chiffrer « ${name} » dans l’espace privé ?` : `Sortir « ${name} » de l’espace privé ?`,
      isVaultPath(t.dir) ? 'La note est chiffrée dans le coffre et l’original en clair est effacé du disque. Les images liées sont intégrées à la note.' : 'La note sera enregistrée en clair, lisible par n’importe quel logiciel.',
      isVaultPath(t.dir) ? 'Chiffrer' : 'Déplacer',
    );
    if (!ok) return;
  }
  try {
    if (doc.path === from && doc.dirty) await save({ silent: true });
    const to = await api.move(from, t.dir);
    afterPathChange(from, to);
    if (doc.path === to && mode === 'visual') {
      // les liens relatifs (images) ont pu être recalculés : on recharge la note
      const { content } = await api.readFile(to);
      const top = $('scroller').scrollTop;
      await loadDocument(to, content);
      $('scroller').scrollTop = top;
    }
    if (t.dir !== folder) { openDirs.add(t.dir); saveOpenDirs(); }
  } catch (err) {
    api.showError('Déplacement impossible.', explainFsError(err));
  }
  refreshTree();
});

$('btn-open-folder').onclick = () => openFolder();
$('btn-refresh').onclick = () => refreshTree();

/* ---------- Écran d'accueil ---------- */
const fmtDate = (ms) => {
  const d = new Date(ms);
  const diff = (Date.now() - ms) / 60000;
  if (diff < 1) return 'à l’instant';
  if (diff < 60) return `il y a ${Math.round(diff)} min`;
  if (diff < 60 * 24 && d.getDate() === new Date().getDate()) return `aujourd’hui, ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};
async function showHome() {
  $('home-version').textContent = `Version ${__APP_VERSION__}`;
  const list = await api.recentList();
  const box = $('home-list');
  box.innerHTML = '';
  // fichiers récents rangés par espace : Public, Privé (coffre), Partagé (synchronisé)
  const shared = spaces && spaces.shared;
  const inShared = (p) => shared && (p === shared || p.startsWith(shared + (p.includes('\\') ? '\\' : '/')));
  const item = (f) => {
    const b = document.createElement('button');
    b.className = 'home-item';
    const name = document.createElement('span');
    name.className = 'home-name';
    name.textContent = f.name;
    const meta = document.createElement('span');
    meta.className = 'home-meta';
    meta.textContent = [f.where, f.mtime ? fmtDate(f.mtime) : ''].filter(Boolean).join(' · ');
    if (f.dir) meta.title = f.dir;
    b.append(name, meta);
    b.onclick = async () => { await openPath(f.path); if (doc.path === f.path) hideHome(); };
    return b;
  };
  const group = (label, icon, files, empty) => {
    if (!files.length && !empty) return;
    const h = document.createElement('div');
    h.className = 'home-group';
    h.innerHTML = `${icon}<span>${t(label)}</span>`;
    box.appendChild(h);
    if (!files.length) { const p = document.createElement('p'); p.className = 'home-empty'; p.textContent = t(empty); box.appendChild(p); return; }
    for (const f of files) box.appendChild(item(f));
  };
  const pub = [];
  const shr = [];
  for (const f of list.slice(0, 16)) (inShared(f.path) ? shr : pub).push({ ...f, where: f.dir.split(/[\\/]/).slice(-2).join(' › ') });
  const v = spaces && spaces.vault;
  const priv = v && v.unlocked ? privRecent.map((p) => ({ path: p, name: p.split('/').pop().replace(/\.[^.]+$/, ''), where: p.replace(/^vault:\/?/, '').split('/').slice(0, -1).join(' › ') })) : [];
  group('Public', ICON_GLOBE, pub.slice(0, 10), list.length ? '' : 'Aucun document récent.');
  group('Privé', ICON_LOCK, priv, v && v.exists ? (v.unlocked ? 'Aucune note du coffre ouverte depuis le démarrage.' : 'Coffre verrouillé.') : '');
  group('Partagé', ICON_CLOUD, shr.slice(0, 10), '');
  const back = $('home-back');
  back.hidden = !doc.path;
  if (doc.path) back.textContent = `← Revenir à « ${fileName(doc.path).replace(/\.[^.]+$/, '')} »`;
  body.classList.add('home-open');
  $('home').hidden = false;
}
$('home-back').onclick = () => { hideHome(); pmView()?.focus(); };
// le logo ouvre la fenêtre de crédits
// seuls le logo et le nom ouvrent les crédits (pas la roue des paramètres à côté)
document.querySelectorAll('.sb-brand > img, .sb-brand > span, .home-brand').forEach((el) => { el.onclick = (e) => { e.stopPropagation(); showCredits(__APP_VERSION__); }; });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('home').hidden && doc.path) hideHome(); });
// fichier supprimé pendant que l'accueil est affiché : la liste se met à jour
const refreshHome = () => { if (!$('home').hidden) showHome(); };
window.addEventListener('focus', refreshHome);
api.on('folder:changed', refreshHome);
function hideHome() {
  body.classList.remove('home-open');
  $('home').hidden = true;
}
$('home-new').onclick = () => { queue(() => newFile()); };
$('home-open').onclick = async () => { const p = await api.openDialog(); if (p) { await openPath(p); if (doc.path === p) hideHome(); } };
$('home-folder').onclick = async () => { await openFolder(); if (folder) hideHome(); };

// Redimensionnement de la barre latérale
$('sidebar-resizer').addEventListener('mousedown', (e) => {
  e.preventDefault();
  const move = (ev) => {
    const w = Math.max(180, Math.min(480, ev.clientX));
    document.documentElement.style.setProperty('--sidebar-w', `${w}px`);
  };
  const up = (ev) => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    setSetting({ sidebarWidth: Math.max(180, Math.min(480, ev.clientX)) });
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
});

/* ---------- Statistiques ---------- */
const fmt = new Intl.NumberFormat('fr-FR');
const updateStats = debounce(() => {
  let text;
  if (mode === 'source') text = sourceText();
  else {
    const v = pmView();
    text = v ? v.state.doc.textBetween(0, v.state.doc.content.size, '\n', '\n') : '';
  }
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;
  const chars = text.replace(/\n/g, '').length;
  const lines = text ? text.split('\n').length : 0;
  const minutes = Math.max(1, Math.round(words / 230));
  $('st-count').textContent = `${fmt.format(words)} mot${words > 1 ? 's' : ''} · ${fmt.format(chars)} caractères · ${words ? `${minutes} min de lecture` : '0 min'}`;
  $('st-count').title = `${fmt.format(lines)} lignes`;
}, 300);

/* ---------- Commandes d'édition ---------- */
function needVisual() {
  if (mode === 'source') { toast('Commande disponible en mode visuel (Ctrl+/)'); return false; }
  return !!crepe;
}
function currentHeadingLevel() {
  const v = pmView();
  const p = v.state.selection.$from.parent;
  return p.type.name === 'heading' ? p.attrs.level : 0;
}
function makeTaskList() {
  run(wrapInBulletListCommand.key);
  const v = pmView();
  const { $from } = v.state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d);
    if (node.type.name === 'list_item') {
      v.dispatch(v.state.tr.setNodeMarkup($from.before(d), undefined, { ...node.attrs, checked: false }));
      break;
    }
  }
}

const blockCommands = {
  'block:heading': (n) => run(wrapInHeadingCommand.key, n),
  'block:heading-up': () => { const l = currentHeadingLevel(); run(wrapInHeadingCommand.key, l === 0 ? 6 : Math.max(1, l - 1)); },
  'block:heading-down': () => { const l = currentHeadingLevel(); if (l) run(wrapInHeadingCommand.key, l === 6 ? 0 : l + 1); },
  'block:table': () => run(insertTableCommand.key, { row: 3, col: 3 }),
  'block:code': () => run(createCodeBlockCommand.key, ''),
  'block:math': () => run(createCodeBlockCommand.key, 'LaTeX'),
  'block:mermaid': () => run(createCodeBlockCommand.key, 'mermaid'),
  'block:quote': () => run(wrapInBlockquoteCommand.key),
  'block:ol': () => run(wrapInOrderedListCommand.key),
  'block:ul': () => run(wrapInBulletListCommand.key),
  'block:task': makeTaskList,
  'block:hr': () => run(insertHrCommand.key),
  'block:image': () => crepe.editor.action((ctx) => callCommand(addBlockTypeCommand.key, { nodeType: imageBlockSchema.type(ctx) })(ctx)),
  'mark:strong': () => run(toggleStrongCommand.key),
  'mark:em': () => run(toggleEmphasisCommand.key),
  'mark:code': () => run(toggleInlineCodeCommand.key),
  'mark:strike': () => run(toggleStrikethroughCommand.key),
  'mark:link': () => run(toggleLinkCommand.key),
  'mark:math': () => run('ToggleLatex'),
};

/* ---------- Export ---------- */
async function doExport(kind) {
  const md = currentMarkdown();
  const base = doc.path ? doc.path.replace(/\.[^.\\/]+$/, '') : `${settings.lastFolder ? `${settings.lastFolder}/` : ''}${suggestedName().replace(/\.md$/, '')}`;
  const title = doc.path ? fileName(doc.path).replace(/\.[^.]+$/, '') : suggestedName().replace(/\.md$/, '');
  try {
    toast('Export en cours…', null, 60000);
    let out = null;
    if (kind === 'pdf' || kind === 'print') {
      const html = await buildHtml(md, { title, baseDir: dirName(doc.path) });
      const { meta } = extractMeta(splitFrontMatter(md).front);
      const fill = (z) => z && Object.fromEntries(Object.entries(z).map(([k, v]) => [k, fillVars(v)]));
      out = await api.exportPdf({
        html, defaultPath: `${base}.pdf`, print: kind === 'print',
        header: fill(meta.entete), footer: fill(meta.pied ?? DEFAULT_FOOTER), landscape: meta.orientation === 'paysage',
        onReady: hideToast, // l'aperçu s'affiche : le message « Export en cours » disparaît
      });
      if (kind === 'print') { hideToast(); return; }
    } else if (kind === 'md') {
      out = await api.exportMd({ markdown: cleanMarkdown(md), defaultPath: `${base}-export.md` });
    } else if (kind === 'html' || kind === 'html-plain') {
      const html = await buildHtml(md, { title, styled: kind === 'html' });
      out = await api.exportHtml({ html, defaultPath: `${base}.html` });
    } else {
      out = await api.exportPandoc({ markdown: md, format: kind, defaultPath: `${base}.${kind}`, docDir: dirName(doc.path) });
    }
    if (out) toast(`Exporté : ${fileName(out)}`, { label: 'Ouvrir', fn: () => api.openExternal(out) }, 6000);
    else hideToast();
  } catch (e) {
    hideToast();
    api.showError('L’export a échoué.', String(e.message || e));
  }
}

/** Markdown « propre » : sans les réglages scribis-… de l'en-tête. */
function cleanMarkdown(md) {
  const { front, body: b } = splitFrontMatter(md);
  const f = extractMeta(front).front;
  const rest = b.replace(/^\n+/, '');
  return f ? `${f.replace(/\n*$/, '\n')}\n${rest}` : rest;
}

const docTitle = () => {
  const m = /^title:\s*["']?(.+?)["']?\s*$/m.exec(doc.front || '');
  if (m) return m[1];
  return doc.path ? fileName(doc.path).replace(/\.[^.]+$/, '') : 'Sans titre';
};
const fillVars = (t, title = docTitle()) => String(t || '')
  .replace(/\{titre\}/g, title)
  .replace(/\{date\}/g, new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }));

/* ---------- Réglages du document : couleur, en-tête / pied de page ---------- */
const notes = createNotes({
  host: $('panes'),
  get: () => doc.meta.pensebetes,
  set: (list) => {
    doc.meta = { ...liveMeta(), pensebetes: list };
    if (mode === 'source') { const v = sourceView(); const md = sourceText(); const { front, body } = splitFrontMatter(md); const nf = composeFront(extractMeta(front).front, doc.meta); v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: nf ? `${nf.replace(/\n*$/, '\n')}\n${body}` : body } }); }
    afterChange();
  },
});
$('tt-note').onclick = () => notes.compose();

function applyDocMeta() {
  notes.render();
  $('scroller').classList.toggle('orient-paysage', doc.meta.orientation === 'paysage');
  const c = doc.meta.couleur;
  // la couleur suit le volet (écran partagé : chaque document garde la sienne)
  if (c) $('scroller').style.setProperty('--doc-accent', c);
  else $('scroller').style.removeProperty('--doc-accent');
  const render = (el, z) => {
    el.hidden = !z || !Object.values(z).some(Boolean);
    if (el.hidden) return;
    el.innerHTML = '';
    for (const k of ['gauche', 'centre', 'droite']) {
      const span = document.createElement('span');
      span.textContent = fillVars(z[k]).replace(/\{page\}/g, '1').replace(/\{pages\}/g, '…');
      el.appendChild(span);
    }
  };
  render($('page-header'), doc.meta.entete);
  render($('page-footer'), doc.meta.pied);
}
function setDocMeta(patch) {
  doc.meta = { ...doc.meta, ...patch };
  applyDocMeta();
  afterChange();
}

function openAccentDialog() {
  const cur = doc.meta.couleur;
  modal(`<h2>Couleur du document</h2>
    <p class="modal-hint">Appliquée aux titres et au filet des citations de ce document (et à ses exports).</p>
    <div class="swatches">${ACCENTS.map((a) => `<button class="swatch${cur && cur.toLowerCase() === a.value.toLowerCase() ? ' on' : ''}" data-c="${a.value}" title="${a.name}" style="--c:${a.value}"><span></span>${a.name}</button>`).join('')}</div>
    <div class="modal-row">
      <label class="custom-color">Nuance personnalisée <input type="color" id="accent-custom" value="${cur || '#5B95EE'}"></label>
      <button class="btn-ghost" id="accent-reset">Par défaut (sans couleur)</button>
    </div>`);
  const box = $('modal');
  box.querySelectorAll('.swatch').forEach((b) => {
    b.onclick = () => {
      box.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('on', x === b));
      setDocMeta({ couleur: b.dataset.c });
    };
  });
  $('accent-custom').oninput = (e) => {
    box.querySelectorAll('.swatch').forEach((x) => x.classList.remove('on'));
    setDocMeta({ couleur: e.target.value.toUpperCase() });
  };
  $('accent-reset').onclick = () => {
    box.querySelectorAll('.swatch').forEach((x) => x.classList.remove('on'));
    setDocMeta({ couleur: null });
  };
}

function openPageDialog() {
  const h = doc.meta.entete || { gauche: '', centre: '', droite: '' };
  const f = doc.meta.pied || DEFAULT_FOOTER;
  const row = (id, z) => ['gauche', 'centre', 'droite'].map((k) => `<input id="${id}-${k}" type="text" placeholder="${k[0].toUpperCase() + k.slice(1)}" value="${(z[k] || '').replace(/"/g, '&quot;')}" spellcheck="false">`).join('');
  modal(`<h2>En-tête et pied de page</h2>
    <p class="modal-hint">Utilisés à l'export PDF et à l'impression. Variables : <code>{titre}</code> <code>{date}</code> <code>{page}</code> <code>{pages}</code></p>
    <h3>En-tête</h3><div class="hf-row">${row('hf-h', h)}</div>
    <h3>Pied de page</h3><div class="hf-row">${row('hf-f', f)}</div>
    <div class="modal-row end">
      <button class="btn-ghost" id="hf-reset">Rétablir par défaut</button>
      <button class="btn-primary" id="hf-ok">Appliquer</button>
    </div>`);
  const read = (id) => Object.fromEntries(['gauche', 'centre', 'droite'].map((k) => [k, $(`${id}-${k}`).value.trim()]));
  $('hf-ok').onclick = () => {
    const entete = read('hf-h');
    const pied = read('hf-f');
    const same = (a, b) => ['gauche', 'centre', 'droite'].every((k) => (a[k] || '') === (b[k] || ''));
    setDocMeta({
      entete: Object.values(entete).some(Boolean) ? entete : null,
      pied: same(pied, DEFAULT_FOOTER) ? null : pied,
    });
    $('modal').hidden = true;
    toast('Mise en page appliquée');
  };
  $('hf-reset').onclick = () => {
    for (const k of ['gauche', 'centre', 'droite']) { $(`hf-h-${k}`).value = ''; $(`hf-f-${k}`).value = DEFAULT_FOOTER[k]; }
  };
}


/* ---------- Toast & aide ---------- */
let toastTimer;
function toast(msg, action, ms = 1800) {
  const t = $('toast');
  t.innerHTML = '';
  const s = document.createElement('span');
  s.textContent = msg;
  t.appendChild(s);
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { action.fn(); hideToast(); };
    t.appendChild(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}
function hideToast() { $('toast').hidden = true; }

function modal(html) {
  const box = $('modal');
  if (box._cancel) box._cancel(); // une question restée ouverte reçoit « Annuler » avant d'être remplacée
  box.querySelector('.modal-body').innerHTML = html;
  box.hidden = false;
}
/** Ferme la fenêtre : une question en attente (enregistrer ?, coffre…) reçoit « Annuler », sinon la file des actions resterait bloquée */
function closeModal() {
  const box = $('modal');
  if (box._cancel) { box._cancel(); return; }
  box.hidden = true;
}
$('modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('.modal-close')) closeModal(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('modal').hidden) closeModal(); });

/* ---------- Tableaux ---------- */
for (const p of panes) {
  setupTableUi({ scroller: p.el.querySelector('[data-role="scroller"]'), getView: () => viewOfPane(p) });
  setupLayoutUi({ scroller: p.el.querySelector('[data-role="scroller"]'), getView: () => viewOfPane(p) });
  setupImageUi({ scroller: p.el.querySelector('[data-role="scroller"]'), getView: () => viewOfPane(p) });
}

/* ---------- Recherche ---------- */
const find = setupFind({ getPmView: pmView, getCmView: sourceView, isSource: () => mode === 'source' });

/* ---------- Glisser-déposer de fichiers .md ---------- */
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  const files = [...(e.dataTransfer?.files || [])];
  const md = files.find((f) => isOpenable(f.name));
  if (md) {
    e.preventDefault();
    e.stopPropagation();
    const p = api.pathForFile(md);
    if (p) openPath(p);
    else {
      // chemin inconnu (version PC actuelle) : la note s'ouvre comme un nouveau document, à enregistrer
      md.text().then(async (text) => { await newDoc(); hideHome(); await loadDocument(null, text, md.name); toast(t('Note ouverte comme nouveau document : Fichier › Ouvrir pour la modifier sur place.'), null, 5000); });
    }
  } else if (!e.defaultPrevented && !e.target.closest('#editor')) e.preventDefault();
}, true);

/* ---------- Clic sur une formule / un diagramme : ouvre sa source ---------- */
document.querySelectorAll('[data-role="editor"]').forEach((ed) => ed.addEventListener('mousedown', (e) => {
  const block = e.target.closest('.milkdown-code-block');
  if (!block || block.matches(':focus-within') || !e.target.closest('.preview-panel')) return;
  const cm = block.querySelector('.cm-content');
  if (cm) { e.preventDefault(); cm.focus(); }
}));

/* ---------- Clic dans les marges de la page : place le curseur dans le document ---------- */
document.querySelectorAll('.scroller').forEach((sc) => sc.addEventListener('mousedown', (e) => {
  if (mode !== 'visual' || sc.id !== 'scroller') return;
  const t = e.target;
  if (t !== $('scroller') && t !== $('editor') && !t.classList.contains('milkdown')) return;
  const v = pmView();
  if (!v) return;
  e.preventDefault();
  const r = v.dom.getBoundingClientRect();
  const pos = v.posAtCoords({ left: Math.min(Math.max(e.clientX, r.left + 50), r.right - 50), top: Math.min(e.clientY, r.bottom - 10) });
  v.focus();
  if (pos) v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(pos.pos))));
}));
for (const id of ['page-header', 'page-footer']) document.querySelectorAll(`[data-role="${id}"]`).forEach((el) => { el.onclick = () => openPageDialog(); });

/* ---------- Écran partagé : deux documents côte à côte ---------- */
// Le volet actif porte les identifiants (#scroller, #editor…) : tout le reste du code s'adresse à lui.
function viewOfPane(p) {
  if (p.i === activePane) return mode === 'visual' ? pmView() : null;
  return p.crepe ? p.crepe.editor.action((ctx) => ctx.get(editorViewCtx)) : null;
}
function assignIds() {
  for (const p of panes) {
    for (const r of PANE_ROLES) {
      const el = p.el.querySelector(`[data-role="${r}"]`);
      el.id = p.i === activePane ? r : `${r}2`;
    }
    p.el.classList.toggle('active', p.i === activePane);
  }
}
function focusPane(i) {
  if (!split || i === activePane) return Promise.resolve();
  if (mode === 'source') return toggleSource().then(() => focusPane(i));
  if (crepe) updateDirty();
  const v = pmView();
  if (v) v.dispatch(v.state.tr.setMeta(helperKey, { find: { matches: [], current: -1 } }));
  panes[activePane].crepe = crepe;
  panes[activePane].tab = doc;
  activePane = i;
  crepe = panes[i].crepe;
  doc = panes[i].tab;
  assignIds();
  applyDocMeta();
  updateTitle();
  updateStats();
  updateOutline();
  find.refresh();
  sideSearch.refresh();
  return Promise.resolve();
}
async function toggleSplit() {
  if (split) { await closeSplit({ closeActive: false }); return; }
  if (doc.code) { toast(t('Le côte à côte n’est disponible que pour les notes.')); return; }
  if (!$('home').hidden) hideHome();
  if (mode === 'source') await toggleSource();
  updateDirty();
  // l'autre volet montre l'onglet suivant, ou un nouveau document
  const notes = tabs.filter((x) => x === doc || !x.code);
  const next = notes.length > 1 ? notes[(notes.indexOf(doc) + 1) % notes.length] : null;
  panes[activePane].crepe = crepe;
  panes[activePane].tab = doc;
  split = true;
  body.classList.add('split');
  const target = panes[1 - activePane];
  target.el.hidden = false;
  activePane = target.i;
  crepe = null;
  assignIds();
  if (next) {
    doc = next;
    await activate(next);
  } else {
    const t = makeTab();
    tabs.push(t);
    doc = t;
    await loadDocument(null, '');
  }
  renderTabs();
}
/** Ferme un volet : l'autre (closeActive=false) ou celui où l'on travaille. */
async function closeSplit({ closeActive }) {
  if (!split) return;
  if (mode === 'source') await toggleSource();
  if (closeActive) {
    const gone = activePane;
    await focusPane(1 - gone);
  }
  const o = otherPane();
  if (o.crepe) {
    const v = o.crepe.editor.action((ctx) => ctx.get(editorViewCtx));
    if (o.tab && tabs.includes(o.tab)) {
      o.tab.body = o.crepe.getMarkdown();
      o.tab.meta = { ...o.tab.meta, colonnes: collectWidths(v.state), alignements: collectAligns(v.state), images: collectFrames(v.state) };
      o.tab.scroll = o.el.querySelector('[data-role="scroller"]').scrollTop;
    }
    try { await o.crepe.destroy(); } catch (e) { console.error(e); }
    o.el.querySelector('[data-role="editor"]').innerHTML = '';
  }
  o.crepe = null;
  o.tab = null;
  o.el.hidden = true;
  split = false;
  body.classList.remove('split');
  renderTabs();
  pmView()?.focus();
}
for (const p of panes) {
  const go = () => { if (split && p.i !== activePane) queue(() => focusPane(p.i)); };
  p.el.addEventListener('pointerdown', go, true);
  p.el.addEventListener('focusin', go);
  p.el.querySelector('.pane-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    queue(() => (p.i === activePane ? closeSplit({ closeActive: true }) : closeSplit({ closeActive: false })));
  });
}
$('tt-split').onclick = () => { queue(() => toggleSplit()); };

/* ---------- Largeur de la page ---------- */
$('tt-width').onclick = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  const cur = settings.pageWidth ?? 1;
  popMenu(PAGE_WIDTHS.map((w, i) => ({ label: `${i === cur ? '● ' : '○ '}${w.label}`, run: () => setSetting({ pageWidth: i }) })), r.right - 200, r.bottom + 4);
};

/* ---------- Recherche de la barre latérale ---------- */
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
        sc.scrollTop += c.top - r.top - r.height * 0.35;
      } catch { /* hors écran */ }
    });
  },
  searchFolder: (term) => (folder ? api.searchFolder(folder, term) : Promise.resolve(null)),
  openFile: (p) => openPath(p),
  onActive: (on) => body.classList.toggle('searching', on),
});

/* ---------- Barre d'état ---------- */
$('st-sidebar').onclick = () => handleMenu('view:sidebar');
$('st-source').onclick = () => handleMenu('view:source');

setupRipple();

/* ---------- Paramètres (roue crantée) ---------- */
function syncSettingsPanel() {
  const box = $('settings');
  if (!box) return;
  box.querySelectorAll('.seg').forEach((seg) => {
    const k = seg.dataset.key;
    const v = String(settings[k] ?? (k === 'pageWidth' ? 1 : k === 'lang' ? 'fr' : 'system'));
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  });
  box.querySelectorAll('input[type="checkbox"][data-key]').forEach((c) => { c.checked = !!settings[c.dataset.key]; });
  fillThemeSelect($('set-theme'), settings.theme || 'system', 'Suivre Windows');
  const v = spaces && spaces.vault;
  $('set-vault-state').textContent = !folder ? t('Aucun dossier ouvert') : !v || !v.exists ? t('Pas encore de coffre') : v.unlocked ? t('Coffre déverrouillé') : t('Coffre verrouillé');
  const btn = $('set-vault');
  btn.hidden = !folder;
  btn.textContent = !v || !v.exists ? t('Créer le coffre…') : v.unlocked ? t('Verrouiller le coffre') : t('Déverrouiller…');
}
async function openSettings() {
  fillSyncForm();
  const gear = $('btn-settings');
  gear.classList.add('spin');
  setTimeout(() => gear.classList.remove('spin'), 500);
  syncSettingsPanel();
  $('set-version').textContent = `Scribis ${__APP_VERSION__}`;
  try { $('set-logs-path').textContent = await api.logsPath(); } catch { /* sans importance */ }
  const box = $('settings');
  box.hidden = false;
  requestAnimationFrame(() => box.classList.add('open'));
}
function closeSettings() {
  const box = $('settings');
  box.classList.remove('open');
  setTimeout(() => { box.hidden = true; }, 180);
}
$('btn-settings').onclick = () => openSettings();
$('settings').addEventListener('mousedown', (e) => { if (e.target.id === 'settings') closeSettings(); });
$('settings').querySelector('.set-close').onclick = () => closeSettings();
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('settings').hidden) closeSettings(); });
$('settings').querySelectorAll('.seg').forEach((seg) => {
  seg.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const k = seg.dataset.key;
    const val = k === 'pageWidth' ? Number(b.dataset.v) : b.dataset.v;
    const wasDark = isDark();
    await setSetting({ [k]: val });
    if (k === 'theme' && isDark() !== wasDark) await rebuildEditor();
    if (k === 'lang') await rebuildEditor(); // libellés de l'éditeur (texte indicatif, menus)
  });
});
$('set-theme').addEventListener('change', async (e) => {
  const wasDark = isDark();
  await setSetting({ theme: e.target.value });
  if (isDark() !== wasDark) await rebuildEditor();
});
$('settings').querySelectorAll('input[type="checkbox"][data-key]').forEach((c) => {
  c.addEventListener('change', async () => {
    await setSetting({ [c.dataset.key]: c.checked });
    if (c.dataset.key === 'toolbar') await rebuildEditor();
  });
});
$('set-logs').onclick = () => api.openLogs();
$('set-vault').onclick = async () => {
  const v = spaces && spaces.vault;
  if (!v || !v.exists) await createVaultDialog(); else if (v.unlocked) await lockVault(); else await unlockVaultDialog();
  syncSettingsPanel();
};

/* ---------- Historique des versions (languette à droite) ---------- */
let histSel = null;
const fmtWhen = (ms) => {
  const d = new Date(ms);
  const today = new Date();
  const time = d.toLocaleTimeString(document.documentElement.lang || 'fr', { hour: '2-digit', minute: '2-digit' });
  const day = d.toDateString() === today.toDateString() ? t('Aujourd’hui') : d.toDateString() === new Date(Date.now() - 86400000).toDateString() ? t('Hier') : d.toLocaleDateString(document.documentElement.lang || 'fr', { day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
  return `${day}, ${time}`;
};
const fmtSize = (n) => (n < 1024 ? `${n} o` : `${(n / 1024).toFixed(1).replace('.', ',')} Ko`);
async function refreshHistory() {
  const panel = $('history');
  histPath = doc.path;
  histSel = null;
  panel.querySelector('.hp-preview').hidden = true;
  panel.querySelector('.hp-doc').textContent = doc.path ? stripExt(fileName(doc.path)) : '';
  const list = panel.querySelector('.hp-list');
  if (!doc.path) { list.innerHTML = `<div class="hp-empty">${t('Enregistrez le document pour garder un historique de ses versions.')}</div>`; return; }
  let items = [];
  try { items = await api.historyList(doc.path); } catch { /* coffre fermé… */ }
  if (histPath !== doc.path) return;
  if (!items.length) { list.innerHTML = `<div class="hp-empty">${t('Aucune version pour l’instant : une version est gardée à chaque enregistrement.')}</div>`; return; }
  list.innerHTML = items.map((it, i) => `<button class="hp-item" data-id="${it.id}"><span class="hp-date">${fmtWhen(it.id)}</span><span class="hp-meta">${i === 0 ? `<b>${t('Dernière version')}</b> · ` : ''}${fmtSize(it.size)}</span></button>`).join('');
  list.querySelectorAll('.hp-item').forEach((b) => { b.onclick = () => showVersion(Number(b.dataset.id), b); });
}
async function showVersion(id, el) {
  const panel = $('history');
  panel.querySelectorAll('.hp-item.on').forEach((x) => x.classList.remove('on'));
  el.classList.add('on');
  const md = await api.historyRead(doc.path, id);
  histSel = { id, md };
  const html = await buildHtml(md, { title: fileName(doc.path), styled: false });
  const inner = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
  panel.querySelector('.hp-content').innerHTML = inner;
  panel.querySelector('.hp-when').textContent = fmtWhen(id);
  panel.querySelector('.hp-preview').hidden = false;
}
$('history').querySelector('.hp-restore').onclick = async () => {
  if (!histSel || !doc.path) return;
  updateDirty();
  const ok = await api.confirm(
    `Restaurer la version du ${fmtWhen(histSel.id)} ?`,
    doc.dirty ? 'Vos modifications non enregistrées seront perdues. La version actuelle reste dans l’historique.' : 'La version actuelle reste dans l’historique : vous pourrez y revenir.',
    'Restaurer',
  );
  if (!ok) return;
  await api.writeFile(doc.path, histSel.md);
  const top = $('scroller').scrollTop;
  await loadDocument(doc.path, histSel.md);
  $('scroller').scrollTop = top;
  toast(t('Version restaurée'));
  refreshHistory();
};
function toggleHistory(force) {
  histOpen = force ?? !histOpen;
  const panel = $('history');
  panel.classList.toggle('open', histOpen);
  panel.setAttribute('aria-hidden', String(!histOpen));
  $('tt-info').classList.toggle('on', histOpen);
  body.classList.toggle('history-open', histOpen);
  if (histOpen) refreshHistory();
}
$('tt-info').onclick = () => toggleHistory();
$('history').querySelector('.hp-close').onclick = () => toggleHistory(false);

/* ---------- Synchronisation avec un dépôt GitHub privé ---------- */
let syncToken = '';
let syncTimer = null;
let lastSync = 0;
const syncCfg = () => (settings.sync && settings.sync.enabled && folder && syncToken
  ? { repo: settings.sync.repo, token: syncToken, device: settings.sync.device || 'PC', scopes: settings.sync.scopes || {} } : null);
const syncEngine = createSync({
  config: syncCfg,
  adapter: {
    key: () => folder,
    scan: () => api.syncScan(folder),
    read: (p) => api.syncRead(folder, p),
    write: (p, b64) => api.syncWrite(folder, p, b64),
    remove: (p) => api.syncRemove(folder, p),
    vaultConflict: (p, b64) => api.syncVaultConflict(folder, p, b64, (settings.sync && settings.sync.device) || 'PC'),
  },
  onStatus: renderSyncStatus,
  log: (m, level = 'info') => api.syncLog(level, m),
});
function renderSyncStatus(st) {
  const b = $('st-sync');
  b.hidden = st.state === 'off';
  b.className = `st-sync ${st.state}`;
  const time = st.at ? new Date(st.at).toLocaleTimeString(document.documentElement.lang || 'fr', { hour: '2-digit', minute: '2-digit' }) : '';
  if (st.state === 'sync') { b.innerHTML = `<span class="sync-ico">↻</span>${t('Synchronisation…')}`; b.title = t('Synchronisation en cours'); }
  else if (st.state === 'ok') {
    b.innerHTML = `<span class="sync-ico">✓</span>${t('Synchronisé')}`;
    b.title = `${t('Dernière synchronisation')} : ${time}${st.conflicts ? ` · ${st.conflicts} ${t('conflit(s) : copies gardées')}` : ''}${st.skipped && st.skipped.length ? ` · ${t('coffre à déverrouiller pour finir')}` : ''}`;
  } else if (st.state === 'error') { b.innerHTML = `<span class="sync-ico">⚠</span>${t('Synchro')}`; b.title = `${t(st.message)} (${time}) — ${t('cliquer pour réessayer')}`; }
  const el = $('sync-state');
  if (el) el.textContent = st.state === 'ok' ? `${t('Dernière synchronisation')} : ${time}` : st.state === 'error' ? t(st.message) : st.state === 'sync' ? t('Synchronisation…') : t('Désactivée');
}
async function runSync() {
  if (!syncCfg()) { renderSyncStatus({ state: 'off' }); return; }
  lastSync = Date.now();
  const r = await syncEngine.now();
  if (!r) return;
  if (r.downloaded.length) {
    await refreshTree();
    // notes chiffrées ouvertes : relues si elles ont changé (les autres sont surveillées par le système)
    if (r.downloaded.some((p) => p.startsWith('.scribis/prive/'))) {
      for (const tab of tabs.filter((x) => isVaultPath(x.path) && !x.dirty)) {
        try {
          const { content } = await api.readFile(tab.path);
          if (tab === doc) { if (content !== doc.saved) { const top = $('scroller').scrollTop; await loadDocument(tab.path, content); $('scroller').scrollTop = top; } } else { tab.raw = content; tab.body = null; }
        } catch { /* supprimée */ }
      }
    }
    if (r.conflicts) toast(t('Conflit de synchronisation : les deux versions sont gardées'), 5000);
  }
}
function scheduleSync(ms = 4000) {
  if (!syncCfg()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(runSync, ms);
}
window.addEventListener('focus', () => { if (Date.now() - lastSync > 20000) runSync(); });
setInterval(() => { if (document.visibilityState === 'visible') runSync(); }, 3 * 60 * 1000);
$('st-sync').onclick = () => runSync();

// Réglages
const normRepo = (v) => v.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
async function fillSyncForm() {
  const sc = (settings.sync && settings.sync.scopes) || {};
  $('sync-repo').value = (settings.sync && settings.sync.repo) || '';
  $('sync-token').value = syncToken ? '••••••••••••' : '';
  $('sync-device').value = (settings.sync && settings.sync.device) || (await api.syncDevice());
  document.querySelectorAll('[data-scope]').forEach((c) => { c.checked = sc[c.dataset.scope] !== false; });
  const on = !!(settings.sync && settings.sync.enabled);
  $('sync-on').textContent = on ? t('Enregistrer') : t('Activer');
  $('sync-off').hidden = !on;
  $('sync-now').hidden = !on;
  if (!on) $('sync-state').textContent = t('Désactivée');
}
$('sync-on').onclick = async () => {
  const repo = normRepo($('sync-repo').value);
  const typed = $('sync-token').value.trim();
  const token = typed && !typed.startsWith('•') ? typed : syncToken;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { $('sync-state').textContent = t('Indiquez le dépôt sous la forme compte/nom'); return; }
  if (!token) { $('sync-state').textContent = t('Collez le jeton d’accès'); return; }
  if (!folder) { $('sync-state').textContent = t('Ouvrez d’abord le dossier de vos notes'); return; }
  $('sync-state').textContent = t('Vérification…');
  const scopes = {};
  document.querySelectorAll('[data-scope]').forEach((c) => { scopes[c.dataset.scope] = c.checked; });
  const cfg = { repo, token, device: $('sync-device').value.trim() || 'PC', scopes };
  const probe = createSync({ config: () => cfg, adapter: { key: () => folder } });
  try { await probe.test(); } catch (e) { $('sync-state').textContent = t(e.message); return; }
  syncToken = token;
  await api.syncTokenSet(token);
  await setSetting({ sync: { enabled: true, repo, device: cfg.device, scopes } });
  await fillSyncForm();
  runSync();
};
$('sync-off').onclick = async () => {
  await setSetting({ sync: { ...(settings.sync || {}), enabled: false } });
  renderSyncStatus({ state: 'off' });
  await fillSyncForm();
};
$('sync-now').onclick = () => runSync();

/* ---------- Journal : erreurs de l'interface ---------- */
window.addEventListener('error', (e) => api.log('error', `${e.message} (${e.filename}:${e.lineno})`));
window.addEventListener('unhandledrejection', (e) => api.log('error', `Promesse rejetée : ${e.reason && (e.reason.stack || e.reason.message || e.reason)}`));

/* ---------- Aiguillage des commandes du menu ---------- */
async function handleMenu(command, payload) {
  if (blockCommands[command]) {
    if (needVisual()) blockCommands[command](payload);
    return;
  }
  switch (command) {
    case 'file:new': await newFile(); return;
    case 'help:update': return checkForUpdate(true);
    case 'app:home': return showHome();
    case 'file:open': return openDialog();
    case 'file:open-path': return openPath(payload);
    case 'folder:open': return openFolder();
    case 'file:save': return save();
    case 'file:save-as': return save({ saveAs: true });
    case 'file:reveal': return doc.path ? api.reveal(doc.path) : toast('Document non enregistré');
    case 'export': return doExport(payload);
    case 'print': return doExport('print');
    case 'edit:undo': {
      if (mode === 'source') return sourceUndo();
      const v = pmView(); return v && pmUndo(v.state, v.dispatch);
    }
    case 'edit:redo': {
      if (mode === 'source') return sourceRedo();
      const v = pmView(); return v && pmRedo(v.state, v.dispatch);
    }
    case 'edit:copy-md': {
      let text = currentMarkdown();
      if (mode === 'visual') {
        const v = pmView();
        const { from, to } = v.state.selection;
        if (to > from) text = crepe.editor.action(getMarkdown({ from, to }));
      } else {
        const cm = sourceView();
        const s = cm.state.selection.main;
        if (!s.empty) text = cm.state.sliceDoc(s.from, s.to);
      }
      await navigator.clipboard.writeText(text);
      return toast('Markdown copié');
    }
    case 'find:open': return find.open(false);
    case 'find:replace': return find.open(true);
    case 'find:next': return find.next();
    case 'find:prev': return find.prev();
    case 'view:sidebar': return setSetting({ sidebar: !settings.sidebar });
    case 'view:outline': return setSetting({ sidebar: true, sidebarTab: 'outline' });
    case 'view:files': return setSetting({ sidebar: true, sidebarTab: 'files' });
    case 'view:source': return toggleSource();
    case 'view:focus': await setSetting({ focus: !settings.focus }); return refreshDecorations();
    case 'view:typewriter': {
      await setSetting({ typewriter: !settings.typewriter });
      const v = pmView();
      if (settings.typewriter && v && mode === 'visual') centerCaret(v);
      return;
    }
    case 'view:statusbar': return setSetting({ statusbar: settings.statusbar === false });
    case 'view:toolbar': await setSetting({ toolbar: !settings.toolbar }); return rebuildEditor();
    case 'format:align': { if (!needVisual()) return; setAlign(pmView(), payload); return; }
    case 'format:accent': return openAccentDialog();
    case 'layout:header-footer': return openPageDialog();
    case 'help:shortcuts': return modal(SHORTCUTS_HTML);
    case 'help:formulas': return modal(FORMULAS_HTML);
    case 'app:settings': return openSettings();
    case 'view:history': return toggleHistory();
    case 'help:markdown': return modal(MARKDOWN_HTML);
    case 'app:close': {
      // chaque onglet modifié : proposer d'enregistrer
      updateDirty();
      for (const t of [...tabs]) {
        if (!t.dirty) continue;
        await switchTab(t);
        const r = await askUnsaved(fileName(t.path));
        if (r === 'cancel') return;
        if (r === 'save' && !(await save())) return;
      }
      api.confirmClose();
      return;
    }
    case 'tab:close': return closeTab();
    case 'view:split': return toggleSplit();
    case 'notes:new': return notes.compose();
    case 'scan:start': return startScan();
    case 'draw:new': return startDrawing();
    case 'scan:file': return startScan(true);
    case 'notes:show': return notes.showAll();
    case 'view:orientation': {
      const want = payload === 'paysage' ? 'paysage' : null;
      if ((doc.meta.orientation || null) === want) return;
      doc.meta = { ...liveMeta(), orientation: want };
      applyDocMeta();
      afterChange();
      toast(t(want ? 'Page en paysage' : 'Page en portrait'));
      return;
    }
    case 'view:width': return setSetting({ pageWidth: payload });
    case 'find:sidebar': await setSetting({ sidebar: true }); return sideSearch.focus();
    case 'tab:next': return cycleTab(1);
    case 'tab:prev': return cycleTab(-1);
    case 'mark:underline': if (needVisual()) toggleNamedMark(pmView(), 'underline'); return;
    case 'mark:relief': if (needVisual()) toggleNamedMark(pmView(), 'relief'); return;
    case 'mark:blur': if (needVisual()) toggleNamedMark(pmView(), 'flou'); return;
    case 'mark:highlight': {
      if (!needVisual()) return;
      const v = pmView();
      if (payload < 0) { const { from, to } = v.state.selection; v.dispatch(v.state.tr.removeMark(from, to, v.state.schema.marks.highlight)); return; }
      setHighlight(v, HIGHLIGHTS[payload].value);
      return;
    }
    default:
  }
}
api.on('menu', (c, p) => {
  // fermer la fenêtre ne doit jamais attendre une autre action
  if (c === 'app:close') { handleMenu(c, p).catch((e) => { console.error(e); api.confirmClose(); }); return; }
  queue(() => handleMenu(c, p));
});

api.on('settings', async (s) => {
  const themeChanged = s.theme !== settings.theme;
  settings = s;
  applySettingsToUi();
  if (themeChanged) {
    if (mode === 'source') { const t = sourceText(); createSource($('source'), t, isDark(), afterChange, doc.code); }
    else await rebuildEditor();
  }
});

/* ---------- Mises à jour ---------- */
// Au démarrage (et par Aide › Rechercher une mise à jour) : la dernière version publiée sur GitHub.
async function checkForUpdate(manual = false) {
  let u = null;
  try { u = await api.checkUpdate(); } catch (e) {
    if (manual) api.showError('Impossible de vérifier les mises à jour.', String(e && e.message ? e.message : e));
    return;
  }
  if (!u || !isNewer(u.version, __APP_VERSION__)) { if (manual) toast(t('Scribis est à jour.')); return; }
  // « Plus tard » : la même version n'est reproposée qu'au bout d'un jour
  const later = settings.updateLater;
  if (!manual && later && later.version === u.version && Date.now() - later.at < 86400000) return;
  showUpdateCard({
    version: u.version,
    current: __APP_VERSION__,
    notes: u.notes,
    install: async (progress) => {
      if (tabs.some((x) => x.dirty && x.path)) {
        for (const x of tabs.filter((y) => y.dirty && y.path)) { if (x !== doc) await switchTab(x); await save({ silent: true }); }
      }
      await api.installUpdate(progress);
    },
    onLater: () => setSetting({ updateLater: { version: u.version, at: Date.now() } }),
  });
}

api.on('init', async ({ settings: s, file }) => {
  settings = s;
  applySettingsToUi();
  setTimeout(() => checkForUpdate(false), 4000);
  if (settings.lastFolder && (await api.exists(settings.lastFolder))) { folder = settings.lastFolder; api.watchFolder(folder); }
  refreshTree();
  api.syncTokenGet().then((tk) => { syncToken = tk; runSync(); });
  if (file) {
    try {
      const { content } = await api.readFile(file);
      await loadDocument(file, content);
      return;
    } catch { /* fichier disparu */ }
  }
  await loadDocument(null, '');
  showHome();
});
