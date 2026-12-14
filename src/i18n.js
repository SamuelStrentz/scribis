// Langue de l'interface (français, anglais, japonais). Le texte français sert de clé :
// les dictionnaires sont dans src/i18n/*.json.
// Les textes affichés sont traduits à la volée (MutationObserver), sans toucher au contenu des notes.
import en from './i18n/en.json';
import ja from './i18n/ja.json';

const DICTS = { en, ja };
let lang = 'fr';
const compiled = {};
function compile(dict) {
  const exact = new Map();
  const patterns = [];
  for (const [k, v] of Object.entries(dict)) {
    if (k.startsWith('re:')) patterns.push([new RegExp(`^${k.slice(3)}$`, 'u'), v]);
    else exact.set(k, v);
  }
  return { exact, patterns };
}
export function t(fr) {
  if (lang === 'fr' || typeof fr !== 'string') return fr;
  const s = fr.trim();
  if (!s) return fr;
  const d = compiled[lang] || (compiled[lang] = compile(DICTS[lang] || {}));
  if (d.exact.has(s)) return fr.replace(s, d.exact.get(s));
  for (const [re, v] of d.patterns) if (re.test(s)) return fr.replace(s, s.replace(re, v));
  return fr;
}
export const getLang = () => lang;

// Zones jamais traduites : contenu des notes, noms de fichiers, résultats de recherche…
const SKIP = '.ProseMirror, .cm-editor, .tree-label, .tab-name, #outline, .ss-snip, .ss-file-name, .md-export, #st-file, #folder-name, .home-name, .home-meta, #doc-title, .hist-name, .no-i18n';
const ATTRS = ['title', 'placeholder', 'aria-label'];
const origText = new WeakMap();
const origAttr = new WeakMap();
let busy = false;

// On mémorise le texte d'origine (français) et la dernière traduction posée : si l'appli
// change le texte entre-temps, le nouveau texte devient l'origine.
function doText(node) {
  const p = node.parentElement;
  if (!p || p.closest(SKIP) || /^(SCRIPT|STYLE)$/.test(p.tagName)) return;
  let m = origText.get(node);
  if (!m || (node.data !== m.orig && node.data !== m.applied)) { m = { orig: node.data, applied: node.data }; origText.set(node, m); }
  const want = t(m.orig);
  m.applied = want;
  if (node.data !== want) node.data = want;
}
function doEl(el) {
  if (el.closest(SKIP)) return;
  let o = origAttr.get(el);
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const cur = el.getAttribute(a);
    if (!o) { o = {}; origAttr.set(el, o); }
    if (!o[a] || (cur !== o[a].orig && cur !== o[a].applied)) o[a] = { orig: cur, applied: cur };
    const want = t(o[a].orig);
    o[a].applied = want;
    if (cur !== want) el.setAttribute(a, want);
  }
}
function walk(root) {
  if (root.nodeType === 3) { doText(root); return; }
  if (root.nodeType !== 1) return;
  if (root.closest && root.closest(SKIP)) return;
  doEl(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  while (w.nextNode()) { const n = w.currentNode; if (n.nodeType === 3) doText(n); else doEl(n); }
}
const observer = new MutationObserver((muts) => {
  if (busy) return;
  busy = true;
  try {
    for (const m of muts) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doEl(m.target);
    }
  } finally { busy = false; }
});

export function setLang(l) {
  const next = ['en', 'ja'].includes(l) ? l : 'fr';
  document.documentElement.lang = next;
  if (next === lang && observer._on) return;
  lang = next;
  busy = true;
  try { walk(document.body); } finally { busy = false; }
  if (!observer._on) {
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    observer._on = true;
  }
}
