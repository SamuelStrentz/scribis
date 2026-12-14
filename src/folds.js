// Listes repliables : une petite flèche apparaît à gauche d'un élément qui a des sous-éléments ;
// un clic replie ou déplie le niveau en dessous (affichage seulement, le fichier n'est pas modifié).
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';

export const foldKey = new PluginKey('scribis-folds');
const LISTS = ['bullet_list', 'ordered_list'];
const hasSublist = (node) => {
  let found = false;
  node.forEach((c) => { if (LISTS.includes(c.type.name)) found = true; });
  return found;
};

function build(doc, folded) {
  const decos = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'list_item') return true;
    if (!hasSublist(node)) return true;
    const closed = folded.has(pos);
    if (closed) decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'li-folded' }));
    decos.push(Decoration.widget(pos + 1, (view, getPos) => {
      const b = document.createElement('span');
      b.className = `li-fold${closed ? ' closed' : ''}`;
      b.title = closed ? 'Déplier' : 'Replier';
      b.setAttribute('contenteditable', 'false');
      b.innerHTML = '<svg viewBox="0 0 12 12" width="10" height="10"><path d="M3.5 2.5l4 3.5-4 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const p = getPos();
        if (p == null) return;
        view.dispatch(view.state.tr.setMeta(foldKey, { toggle: p - 1 }));
      });
      return b;
    }, { side: -1, key: `fold-${pos}-${closed}`, stopEvent: () => true, ignoreSelection: true }));
    return true;
  });
  return DecorationSet.create(doc, decos);
}

export const foldPlugin = $prose(() => new Plugin({
  key: foldKey,
  state: {
    init: (_c, state) => ({ folded: new Set(), decos: build(state.doc, new Set()) }),
    apply(tr, value) {
      let folded = value.folded;
      const meta = tr.getMeta(foldKey);
      if (tr.docChanged) {
        const next = new Set();
        for (const p of folded) {
          const r = tr.mapping.mapResult(p, 1);
          const n = !r.deleted && tr.doc.nodeAt(r.pos);
          if (n && n.type.name === 'list_item') next.add(r.pos);
        }
        folded = next;
      }
      if (meta && meta.toggle != null) {
        folded = new Set(folded);
        if (folded.has(meta.toggle)) folded.delete(meta.toggle); else folded.add(meta.toggle);
      }
      if (!tr.docChanged && folded === value.folded) return value;
      return { folded, decos: build(tr.doc, folded) };
    },
  },
  props: { decorations: (state) => foldKey.getState(state).decos },
}));
