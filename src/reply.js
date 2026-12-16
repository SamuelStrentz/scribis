// « Répondre » à un paragraphe ou à une liste, comme dans une messagerie :
// le bloc d'origine est recopié en petit dans un encadré estompé (une citation qui commence par ↩),
// et la réponse s'écrit juste en dessous.
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';

export const REPLY_MARK = '↩';
const key = new PluginKey('scribis-reply');

/** Une citation est une réponse si son premier paragraphe commence par ↩ */
export const isReplyQuote = (node) => node.type.name === 'blockquote' && node.firstChild && node.firstChild.type.name === 'paragraph' && node.firstChild.textContent.startsWith(REPLY_MARK);

function decorations(doc, sel) {
  const decos = [];
  doc.descendants((node, pos) => {
    if (!isReplyQuote(node)) return true;
    // citation longue : coupée en bas, en fondu (dépliée quand le curseur y entre)
    let items = 0;
    node.descendants((n) => { if (n.isTextblock) items++; return true; });
    const long = items > 5 || node.textContent.length > 320;
    const inside = sel && sel.from > pos && sel.to < pos + node.nodeSize;
    decos.push(Decoration.node(pos, pos + node.nodeSize, { class: `reply-quote${long ? ' long' : ''}${inside ? ' open' : ''}` }));
    const start = pos + 2; // début du texte du premier paragraphe
    decos.push(Decoration.inline(start, start + REPLY_MARK.length, { class: 'reply-mark' }));
    // marque seule (liste, code…) : elle se place à côté du contenu, sans ligne à elle
    if (node.firstChild.textContent.trim() === REPLY_MARK) decos.push(Decoration.node(pos + 1, pos + 1 + node.firstChild.nodeSize, { class: 'reply-solo' }));
    return false;
  });
  return DecorationSet.create(doc, decos);
}
export const replyPlugin = $prose(() => new Plugin({
  key,
  state: {
    init: (_, { doc, selection }) => decorations(doc, selection),
    apply: (tr, old, prev, next) => (tr.docChanged || !prev.selection.eq(next.selection) ? decorations(next.doc, next.selection) : old),
  },
  props: { decorations: (state) => key.getState(state) },
}));

/** Bloc principal (au premier niveau du document) à la position donnée ; null pour un tableau ou une image */
export function replyTarget(state, pos = state.selection.from) {
  const $p = state.doc.resolve(Math.min(Math.max(pos, 0), state.doc.content.size));
  if ($p.depth < 1) return null;
  const node = $p.node(1);
  if (!node || !node.content.size) return null;
  if (['table', 'image-block', 'image', 'hr', 'horizontal_rule'].includes(node.type.name)) return null;
  if (node.isTextblock && !node.textContent.trim()) return null;
  if (isReplyQuote(node)) return null; // déjà une citation de réponse
  return { node, from: $p.before(1), to: $p.after(1) };
}

/** Transforme le bloc visé en citation (marquée ↩) et ouvre une ligne vide dessous pour la réponse. */
export function replyTo(view, pos) {
  const { state } = view;
  const target = replyTarget(state, pos);
  if (!target) return false;
  const { schema } = state;
  const { blockquote, paragraph } = schema.nodes;
  const { node } = target;
  let quoted;
  if (node.isTextblock && node.type.name !== 'code_block') {
    // paragraphe ou titre : son texte, avec sa mise en forme
    quoted = [paragraph.create(null, [schema.text(`${REPLY_MARK} `), ...contentArray(node)])];
  } else {
    // liste, bloc de code… : recopié tel quel sous la marque
    quoted = [paragraph.create(null, schema.text(REPLY_MARK)), node.copy(node.content)];
  }
  let quote;
  try { quote = blockquote.create(null, quoted); } catch { return false; }
  // le bloc d'origine devient lui-même la citation (pas de doublon), la réponse s'écrit juste dessous
  const tr = state.tr.replaceWith(target.from, target.to, quote);
  const after = target.from + quote.nodeSize;
  const next = tr.doc.resolve(after).nodeAfter;
  if (next && next.type.name === 'paragraph' && !next.content.size) {
    tr.setSelection(TextSelection.create(tr.doc, after + 1));
  } else {
    tr.insert(after, paragraph.create());
    tr.setSelection(TextSelection.create(tr.doc, after + 1));
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
  return true;
}
function contentArray(node) {
  const out = [];
  node.content.forEach((c) => out.push(c));
  return out;
}
