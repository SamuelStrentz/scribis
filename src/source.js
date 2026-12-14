// Mode source : CodeMirror sur le texte Markdown brut.
import { EditorView, keymap, drawSelection, highlightActiveLine } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
import { syntaxHighlighting, defaultHighlightStyle, HighlightStyle } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { search } from '@codemirror/search';
import { oneDark } from '@codemirror/theme-one-dark';

let view = null;

// Coloration sobre du Markdown brut (proche du mode source de Typora)
const mdStyle = HighlightStyle.define([
  { tag: t.heading, fontWeight: '700', color: 'var(--text)' },
  { tag: t.heading1, fontSize: '1.15em' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: 'var(--accent)' },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], color: 'var(--text-faint)' },
  { tag: t.monospace, color: 'var(--code-inline)' },
  { tag: t.quote, color: 'var(--text-soft)' },
]);

export function createSource(parent, text, dark, onChange) {
  destroySource();
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [
        history(),
        drawSelection(),
        highlightActiveLine(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        syntaxHighlighting(mdStyle),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        dark ? oneDark : [],
        search({ top: true }),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        EditorState.tabSize.of(4),
        EditorView.updateListener.of((u) => { if (u.docChanged) onChange(u.state.doc.toString()); }),
      ],
    }),
  });
  view.focus();
  return view;
}

export function sourceView() { return view; }
export function sourceText() { return view ? view.state.doc.toString() : ''; }
export function sourceUndo() { if (view) undo(view); }
export function sourceRedo() { if (view) redo(view); }
export function destroySource() {
  if (view) { view.destroy(); view = null; }
}
