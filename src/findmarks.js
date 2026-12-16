// Marques de couleur posées par « Marquer tout » dans la barre de recherche (comme Notepad++).
// Elles suivent le texte pendant la frappe et restent jusqu'à « Effacer les marques » ; elles ne sont pas enregistrées.
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';

export const markKey = new PluginKey('scribis-find-marks');
export const MARK_COLORS = ['jaune', 'vert', 'bleu', 'rose', 'orange'];

export const findMarksPlugin = $prose(() => new Plugin({
  key: markKey,
  state: {
    init: () => DecorationSet.empty,
    apply(tr, set) {
      let next = set.map(tr.mapping, tr.doc);
      const meta = tr.getMeta(markKey);
      if (meta && meta.clear) next = DecorationSet.empty;
      if (meta && meta.add) {
        next = next.add(tr.doc, meta.add.filter((m) => m.to > m.from).map((m) => Decoration.inline(m.from, m.to, { class: `find-mark fm-${meta.color}` })));
      }
      return next;
    },
  },
  props: { decorations: (state) => markKey.getState(state) },
}));

export const countMarks = (state) => markKey.getState(state).find().length;
