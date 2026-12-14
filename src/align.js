// Alignement des blocs (gauche / centre / droite / justifié).
// Le Markdown ne sait pas le noter : on le garde par bloc dans l'état du plugin
// (positions suivies au fil des modifications) et on l'enregistre dans l'en-tête YAML.
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';

export const alignKey = new PluginKey('scribis-align');
export const ALIGNS = ['left', 'center', 'right', 'justify'];

/** @param {{ initial: Record<string,string>, onChange: () => void }} o  initial : { indexDuBloc: alignement } */
export function alignPlugin({ initial = {}, onChange }) {
  return $prose(() => new Plugin({
    key: alignKey,
    state: {
      init(_c, state) {
        const map = new Map();
        state.doc.forEach((node, offset, index) => {
          const a = initial[index];
          if (ALIGNS.includes(a) && a !== 'left') map.set(offset, a);
        });
        return map;
      },
      apply(tr, value, _old, state) {
        let map = value;
        if (tr.docChanged && value.size) {
          map = new Map();
          for (const [pos, a] of value) {
            const r = tr.mapping.mapResult(pos, 1);
            if (r.deleted) continue;
            // le bloc doit toujours être au premier niveau
            const $p = state.doc.resolve(Math.min(r.pos, state.doc.content.size));
            if ($p.depth === 0 && state.doc.nodeAt(r.pos)) map.set(r.pos, a);
          }
        }
        const meta = tr.getMeta(alignKey);
        if (meta) {
          map = new Map(map);
          for (const { pos, align } of meta) {
            if (!align || align === 'left') map.delete(pos);
            else map.set(pos, align);
          }
        }
        return map;
      },
    },
    props: {
      decorations(state) {
        const map = alignKey.getState(state);
        if (!map.size) return null;
        const decos = [];
        for (const [pos, a] of map) {
          const node = state.doc.nodeAt(pos);
          if (node) decos.push(Decoration.node(pos, pos + node.nodeSize, { class: `align-${a}` }));
        }
        return DecorationSet.create(state.doc, decos);
      },
    },
    view: () => ({
      update(view, prev) {
        if (alignKey.getState(prev) !== alignKey.getState(view.state) && onChange) onChange();
      },
    }),
  }));
}

/** Blocs de premier niveau touchés par la sélection. */
function topBlocks(state) {
  const { from, to } = state.selection;
  const out = [];
  state.doc.forEach((node, offset) => {
    const end = offset + node.nodeSize;
    if (end > from && offset < Math.max(to, from + 1)) out.push(offset);
    else if (from === to && offset <= from && from <= end) out.push(offset);
  });
  return [...new Set(out)];
}

export function currentAlign(state) {
  const map = alignKey.getState(state);
  const blocks = topBlocks(state);
  if (!map || !blocks.length) return 'left';
  return map.get(blocks[0]) || 'left';
}

/** Applique un alignement à la sélection (un second clic sur le même revient à gauche). */
export function setAlign(view, align) {
  const { state } = view;
  const blocks = topBlocks(state);
  if (!blocks.length) return;
  const next = currentAlign(state) === align && align !== 'left' ? 'left' : align;
  view.dispatch(state.tr.setMeta(alignKey, blocks.map((pos) => ({ pos, align: next }))));
}

/** { indexDuBloc: alignement } pour l'enregistrement. */
export function collectAligns(state) {
  const map = alignKey.getState(state);
  const out = {};
  if (!map || !map.size) return out;
  state.doc.forEach((_node, offset, index) => {
    const a = map.get(offset);
    if (a) out[index] = a;
  });
  return out;
}

export const ALIGN_ICONS = {
  left: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M4 10h10M4 14h16M4 18h10"/></svg>',
  center: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg>',
  right: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M10 10h10M4 14h16M10 18h10"/></svg>',
  justify: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M4 10h16M4 14h16M4 18h16"/></svg>',
};
export const ALIGN_LABELS = { left: 'Aligner à gauche', center: 'Centrer', right: 'Aligner à droite', justify: 'Justifier' };
