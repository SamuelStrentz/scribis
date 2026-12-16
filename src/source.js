// Mode source : CodeMirror sur le texte Markdown brut.
import { EditorView, keymap, drawSelection, highlightActiveLine, lineNumbers, highlightActiveLineGutter } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
import { syntaxHighlighting, defaultHighlightStyle, HighlightStyle, foldGutter, bracketMatching, foldKeymap } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { xml } from '@codemirror/lang-xml';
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

// XML coloré comme dans Notepad++ : balises en bleu, attributs en rouge, valeurs en violet, commentaires en vert
const xmlLight = HighlightStyle.define([
  { tag: [t.tagName, t.angleBracket], color: '#0000ff' },
  { tag: t.attributeName, color: '#ff0000' },
  { tag: t.attributeValue, color: '#8000ff', fontWeight: '600' },
  { tag: t.comment, color: '#008000' },
  { tag: [t.processingInstruction, t.documentMeta], color: '#c40000' },
  { tag: t.character, color: '#e8590c' },
  { tag: t.special(t.string), color: '#555', fontStyle: 'italic' },
  { tag: t.invalid, color: '#fff', backgroundColor: '#e5484d' },
  { tag: t.content, color: '#1f2328' },
]);
const xmlDark = HighlightStyle.define([
  { tag: [t.tagName, t.angleBracket], color: '#6cb6ff' },
  { tag: t.attributeName, color: '#ff7b72' },
  { tag: t.attributeValue, color: '#d2a8ff', fontWeight: '600' },
  { tag: t.comment, color: '#7ee787' },
  { tag: [t.processingInstruction, t.documentMeta], color: '#ffa198' },
  { tag: t.character, color: '#ffa657' },
  { tag: t.special(t.string), color: '#aaa', fontStyle: 'italic' },
  { tag: t.invalid, color: '#fff', backgroundColor: '#b62324' },
  { tag: t.content, color: '#d6d9de' },
]);
/** Langage du mode source : Markdown (notes) ou un langage de code (fichiers .xml…) */
function language(lang, dark) {
  if (lang === 'xml') return [xml(), syntaxHighlighting(dark ? xmlDark : xmlLight), EditorView.contentAttributes.of({ spellcheck: 'false' })];
  return [markdown({ base: markdownLanguage, codeLanguages: languages }), syntaxHighlighting(mdStyle), EditorView.lineWrapping];
}

export function createSource(parent, text, dark, onChange, lang = null) {
  destroySource();
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [
        history(),
        drawSelection(),
        highlightActiveLine(),
        lang ? [lineNumbers(), foldGutter(), bracketMatching(), highlightActiveLineGutter()] : [],
        language(lang, dark),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        dark ? oneDark : [],
        search({ top: true }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]),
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
