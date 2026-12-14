// Styles de texte en plus du Markdown standard, enregistrés en HTML simple dans le fichier .md :
//   souligné      <u>…</u>
//   surligné      <mark>…</mark>  ou  <mark style="background-color:#B7F0B1">…</mark>
//   relief        <span class="relief">…</span>
// + tâches annulées « - [-] … », sauts de ligne <br> dans les cellules de tableau,
// + mise en avant des mentions « @nom ».
import { $markSchema, $remark, $prose } from '@milkdown/kit/utils';
import { extendListItemSchemaForTask } from '@milkdown/kit/preset/gfm';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { toggleMark } from '@milkdown/kit/prose/commands';
import { defaultHandlers } from 'mdast-util-to-markdown';
import { atomizeInline, htmlBlockToParagraph } from './inline.js';
import { groupLayouts, layoutStringify } from './layout.js';

/* ---------- Couleurs de surlignage ---------- */
export const HIGHLIGHTS = [
  { name: 'Jaune', value: null, css: '#FFE58A' },
  { name: 'Vert', value: '#B7F0B1', css: '#B7F0B1' },
  { name: 'Bleu', value: '#B9DDFF', css: '#B9DDFF' },
  { name: 'Rose', value: '#FFC4E1', css: '#FFC4E1' },
  { name: 'Orange', value: '#FFD3A8', css: '#FFD3A8' },
  { name: 'Violet', value: '#DCC9FF', css: '#DCC9FF' },
];
const safeColor = (c) => (c && /^#[0-9a-f]{3,8}$/i.test(c.trim()) ? c.trim().toUpperCase() : null);

/* ---------- Lecture : HTML inline -> nœuds dédiés ---------- */
const OPENERS = [
  { kind: 'u', re: /^<u>$/i, close: /^<\/u>$/i },
  { kind: 'hl', re: /^<mark(?:\s+style\s*=\s*"\s*background(?:-color)?\s*:\s*([^";]+);?\s*")?\s*>$/i, close: /^<\/mark>$/i },
  { kind: 'relief', re: /^<span\s+class\s*=\s*"relief"\s*>$/i, close: /^<\/span>$/i },
  { kind: 'flou', re: /^<span\s+class\s*=\s*"flou"\s*>$/i, close: /^<\/span>$/i },
];
function opener(node) {
  if (node.type !== 'html') return null;
  const v = node.value.trim();
  for (const o of OPENERS) {
    const m = o.re.exec(v);
    if (m) return { ...o, color: o.kind === 'hl' ? safeColor(m[1]) : null };
  }
  return null;
}
const isCloser = (node, o) => node.type === 'html' && o.close.test(node.value.trim());

function pairInline(parent) {
  const kids = parent.children;
  // 1) repérer les ouvertures qui ont bien une fermeture correspondante
  const matched = new Map(); // index ouverture -> index fermeture
  const stack = [];
  kids.forEach((k, i) => {
    const o = opener(k);
    if (o) { stack.push({ i, o }); return; }
    if (k.type === 'html' && stack.length && isCloser(k, stack[stack.length - 1].o)) {
      const top = stack.pop();
      matched.set(top.i, i);
    }
  });
  const closers = new Set(matched.values());
  // 2) regrouper
  const out = [];
  const open = [];
  const push = (n) => (open.length ? open[open.length - 1].children : out).push(n);
  kids.forEach((k, i) => {
    if (matched.has(i)) {
      const o = opener(k);
      const node = { type: 'scribisMark', kind: o.kind, color: o.color, children: [] };
      push(node);
      open.push(node);
      return;
    }
    if (closers.has(i)) { open.pop(); return; }
    if (k.type === 'html' && /^<br\s*\/?>$/i.test(k.value.trim())) { push({ type: 'break' }); return; }
    push(k);
  });
  parent.children = out;
}

function transform(node) {
  if (!node || !node.children) return;
  // tâche annulée : « [-] » en tête d'élément de liste
  if (node.type === 'listItem' && node.checked == null) {
    const p = node.children[0];
    const t = p && p.type === 'paragraph' && p.children[0];
    if (t && t.type === 'text' && /^\[-\][ \t]/.test(t.value)) {
      t.value = t.value.replace(/^\[-\][ \t]+/, '');
      if (!t.value) p.children.shift();
      node.cancelled = true;
    }
  }
  if (node.type === 'root') {
    const grouped = groupLayouts(node.children);
    if (grouped) node.children = grouped;
  }
  if (node.children.some((c) => c.type === 'html')) {
    if (['root', 'listItem', 'blockquote', 'footnoteDefinition', 'scribisCell', 'scribisCard', 'scribisColumn'].includes(node.type)) {
      // case à cocher seule sur sa ligne : le Markdown la lit comme un bloc HTML
      node.children = node.children.map((c) => (c.type === 'html' && htmlBlockToParagraph(c.value)) || c);
    } else {
      node.children = atomizeInline(node.children);
      pairInline(node);
    }
  }
  node.children.forEach(transform);
}
export const scribisRemark = $remark('scribisRemark', () => () => (tree) => { transform(tree); });

/* ---------- Écriture : nœuds dédiés -> HTML inline ---------- */
export const stringifyHandlers = {
  ...layoutStringify,
  scribisMark(node, _parent, state, info) {
    const open = node.kind === 'u' ? '<u>' : node.kind === 'relief' ? '<span class="relief">' : node.kind === 'flou' ? '<span class="flou">' : node.color ? `<mark style="background-color:${node.color}">` : '<mark>';
    const close = node.kind === 'u' ? '</u>' : node.kind === 'relief' || node.kind === 'flou' ? '</span>' : '</mark>';
    const tracker = state.createTracker(info);
    let value = tracker.move(open);
    value += tracker.move(state.containerPhrasing(node, { before: value, after: '<', ...tracker.current() }));
    value += tracker.move(close);
    return value;
  },
  // Dans une cellule de tableau, un saut de ligne s'écrit <br> (sinon le tableau serait cassé)
  break(node, parent, state, info) {
    if (state.stack.includes('tableCell')) return '<br>';
    return defaultHandlers.break(node, parent, state, info);
  },
  listItem(node, parent, state, info) {
    if (!node.cancelled) return defaultHandlers.listItem(node, parent, state, info);
    // la case « [x] » est ajoutée par le paragraphe (extension GFM) : sans « checked », on écrit « [-] » nous-mêmes
    const value = defaultHandlers.listItem({ ...node, checked: null }, parent, state, info);
    return value.replace(/^((?:[-*+]|\d+[.)])[ \t]+)/, '$1[-] ');
  },
};

/* ---------- Marques ---------- */
const markRunner = (kind) => ({
  match: (node) => node.type === 'scribisMark' && node.kind === kind,
  runner: (state, node, markType) => {
    state.openMark(markType, kind === 'hl' ? { color: node.color || null } : undefined);
    state.next(node.children);
    state.closeMark(markType);
  },
});

export const underlineSchema = $markSchema('underline', () => ({
  parseDOM: [{ tag: 'u' }, { style: 'text-decoration', getAttrs: (v) => (String(v).includes('underline') ? {} : false) }],
  toDOM: () => ['u', 0],
  parseMarkdown: markRunner('u'),
  toMarkdown: { match: (m) => m.type.name === 'underline', runner: (state, mark) => { state.withMark(mark, 'scribisMark', undefined, { kind: 'u' }); } },
}));

export const highlightSchema = $markSchema('highlight', () => ({
  attrs: { color: { default: null } },
  parseDOM: [{ tag: 'mark', getAttrs: (dom) => ({ color: safeColor(dom.dataset.color || dom.style.backgroundColor) }) }],
  toDOM: (mark) => ['mark', { class: 'hl', 'data-color': mark.attrs.color || '', style: mark.attrs.color ? `background-color:${mark.attrs.color}` : null }, 0],
  parseMarkdown: markRunner('hl'),
  toMarkdown: { match: (m) => m.type.name === 'highlight', runner: (state, mark) => { state.withMark(mark, 'scribisMark', undefined, { kind: 'hl', color: mark.attrs.color || null }); } },
}));

export const reliefSchema = $markSchema('relief', () => ({
  parseDOM: [{ tag: 'span.relief' }],
  toDOM: () => ['span', { class: 'relief' }, 0],
  parseMarkdown: markRunner('relief'),
  toMarkdown: { match: (m) => m.type.name === 'relief', runner: (state, mark) => { state.withMark(mark, 'scribisMark', undefined, { kind: 'relief' }); } },
}));

/* ---------- Tâches : troisième état « annulée » ---------- */
export const cancelledTaskSchema = extendListItemSchemaForTask.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    attrs: { ...base.attrs, cancelled: { default: false } },
    toDOM: (node) => {
      const dom = base.toDOM(node);
      if (node.attrs.cancelled && Array.isArray(dom) && dom[1] && typeof dom[1] === 'object') dom[1]['data-cancelled'] = 'true';
      return dom;
    },
    parseMarkdown: {
      match: base.parseMarkdown.match,
      runner: (state, node, type) => {
        if (!node.cancelled) { base.parseMarkdown.runner(state, node, type); return; }
        state.openNode(type, {
          label: node.label != null ? `${node.label}.` : '•',
          listType: node.label != null ? 'ordered' : 'bullet',
          spread: node.spread ?? true,
          checked: true,
          cancelled: true,
        });
        state.next(node.children);
        state.closeNode();
      },
    },
    toMarkdown: {
      match: base.toMarkdown.match,
      runner: (state, node) => {
        if (!node.attrs.cancelled) { base.toMarkdown.runner(state, node); return; }
        state.openNode('listItem', undefined, { label: node.attrs.label, listType: node.attrs.listType, spread: node.attrs.spread, checked: null, cancelled: true });
        state.next(node.content);
        state.closeNode();
      },
    },
  };
});

/** Clic sur la case : vide → cochée → annulée (croix rouge) → vide */
export function cycleTask(view, pos) {
  const node = view.state.doc.nodeAt(pos);
  if (!node || node.type.name !== 'list_item' || node.attrs.checked == null) return false;
  let next;
  if (!node.attrs.checked) next = { checked: true, cancelled: false };
  else if (!node.attrs.cancelled) next = { checked: true, cancelled: true };
  else next = { checked: false, cancelled: false };
  view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...next }));
  return true;
}

/* ---------- Commandes ---------- */
export function toggleNamedMark(view, name) {
  const type = view.state.schema.marks[name];
  if (!type) return false;
  return toggleMark(type)(view.state, view.dispatch);
}
/** Surligne la sélection dans la couleur donnée (null = jaune) ; même couleur => retire le surlignage. */
export function setHighlight(view, color) {
  const { state } = view;
  const type = state.schema.marks.highlight;
  const { from, to, empty } = state.selection;
  if (!type || empty) return false;
  let same = true;
  state.doc.nodesBetween(from, to, (n) => {
    if (n.isText) {
      const m = type.isInSet(n.marks);
      if (!m || (m.attrs.color || null) !== (color || null)) same = false;
    }
  });
  const tr = state.tr.removeMark(from, to, type);
  if (!same) tr.addMark(from, to, type.create({ color: color || null }));
  view.dispatch(tr);
  return true;
}
export function activeMarks(state) {
  const { from, to, empty } = state.selection;
  const names = new Set();
  if (empty) (state.storedMarks || state.selection.$from.marks()).forEach((m) => names.add(m.type.name));
  else state.doc.nodesBetween(from, to, (n) => { if (n.isText) n.marks.forEach((m) => names.add(m.type.name)); });
  return names;
}

/* ---------- Mentions @nom ---------- */
const MENTION_RE = /(^|[\s([{"'«])(@[\p{L}\p{N}_](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_])?)/gu;
function mentionDecos(doc) {
  const decos = [];
  doc.descendants((node, pos, parent) => {
    if (node.type.name === 'code_block') return false;
    if (!node.isText || (parent && parent.type.spec.code)) return true;
    if (node.marks.some((m) => m.type.name === 'inlineCode' || m.type.name === 'link')) return true;
    MENTION_RE.lastIndex = 0;
    let m;
    while ((m = MENTION_RE.exec(node.text))) {
      const start = pos + m.index + m[1].length;
      decos.push(Decoration.inline(start, start + m[2].length, { class: 'mention' }));
    }
    return true;
  });
  return DecorationSet.create(doc, decos);
}
// + classe « task-cancelled » sur les tâches annulées (pour la croix rouge)
function allDecos(doc) {
  const set = mentionDecos(doc);
  const extra = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'list_item' && node.attrs.cancelled) extra.push(Decoration.node(pos, pos + node.nodeSize, { class: 'task-cancelled' }));
    return node.isBlock;
  });
  return extra.length ? set.add(doc, extra) : set;
}
const mentionKey = new PluginKey('scribis-mentions');
export const mentionPlugin = $prose(() => new Plugin({
  key: mentionKey,
  state: {
    init: (_c, state) => allDecos(state.doc),
    apply: (tr, value) => (tr.docChanged ? allDecos(tr.doc) : value),
  },
  props: { decorations: (state) => mentionKey.getState(state) },
}));
/** Même règle, pour l'export HTML */
export const mentionHtml = (html) => html.replace(/(^|[\s([{"'«>])(@[\p{L}\p{N}_](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_])?)(?![^<]*>)/gu, '$1<span class="mention">$2</span>');

// Texte flouté (lisible au survol ou quand le curseur est dedans)
export const blurSchema = $markSchema('flou', () => ({
  parseDOM: [{ tag: 'span.flou' }],
  toDOM: () => ['span', { class: 'flou' }, 0],
  parseMarkdown: markRunner('flou'),
  toMarkdown: { match: (m) => m.type.name === 'flou', runner: (state, mark) => { state.withMark(mark, 'scribisMark', undefined, { kind: 'flou' }); } },
}));

export const scribisMarkPlugins = [scribisRemark, underlineSchema, highlightSchema, reliefSchema, blurSchema, cancelledTaskSchema, mentionPlugin].flat();
