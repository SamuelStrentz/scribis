// Mode source : CodeMirror sur le texte Markdown brut.
import { EditorView, keymap, drawSelection, highlightActiveLine, lineNumbers, highlightActiveLineGutter } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
import { syntaxHighlighting, defaultHighlightStyle, HighlightStyle, foldGutter, bracketMatching, foldKeymap, StreamLanguage } from '@codemirror/language';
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
// Journaux (.log) : dates et heures, niveaux (ERROR, WARN, INFO, DEBUG), nombres, chaînes, identifiants entre crochets
const LEVEL_ERR = /^\[?\s*(?:FATAL|CRITICAL|SEVERE|ERROR|ERREUR|ERR|EXCEPTION|FAIL(?:ED|URE)?)\b\s*\]?/i;
const LEVEL_WARN = /^\[?\s*(?:WARN(?:ING)?|ATTENTION|AVERTISSEMENT)\b\s*\]?/i;
const LEVEL_INFO = /^\[?\s*(?:INFO|NOTICE)\b\s*\]?/i;
const LEVEL_DEBUG = /^\[?\s*(?:DEBUG|TRACE|VERBOSE|FINE(?:ST|R)?)\b\s*\]?/i;
const logLanguage = StreamLanguage.define({
  name: 'log',
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}([.,]\d+)?)?(Z|[+-]\d{2}:?\d{2})?/) || stream.match(/^\d{2}[/.-]\d{2}[/.-]\d{2,4}/) || stream.match(/^\d{2}:\d{2}:\d{2}([.,]\d+)?/)) return 'meta';
    if (stream.match(LEVEL_ERR)) return 'invalid';
    if (stream.match(LEVEL_WARN)) return 'keyword';
    if (stream.match(LEVEL_INFO)) return 'atom';
    if (stream.match(LEVEL_DEBUG)) return 'comment';
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^'(?:[^'\\]|\\.)*'?/)) return 'string';
    if (stream.match(/^\[[^\]]{1,80}\]/)) return 'labelName';
    if (stream.match(/^(?:https?:\/\/|[A-Za-z]:\\|\/)[^\s"'<>]+/)) return 'link';
    if (stream.match(/^(?:at |Caused by:)/)) return 'invalid';
    if (stream.match(/^0x[0-9a-f]+\b/i) || stream.match(/^-?\d+(?:[.,]\d+)?\b/)) return 'number';
    stream.match(/^[\p{L}_][\p{L}\p{N}_.$]*/u) || stream.next();
    return null;
  },
});
const logLight = HighlightStyle.define([
  { tag: t.meta, color: '#6e7781' },
  { tag: t.invalid, color: '#cf222e', fontWeight: '700' },
  { tag: t.keyword, color: '#bc4c00', fontWeight: '700' },
  { tag: t.atom, color: '#1a7f37', fontWeight: '600' },
  { tag: t.comment, color: '#8c959f' },
  { tag: t.string, color: '#0a3069' },
  { tag: t.labelName, color: '#8250df' },
  { tag: t.link, color: '#0550ae', textDecoration: 'underline' },
  { tag: t.number, color: '#0550ae' },
]);
const logDark = HighlightStyle.define([
  { tag: t.meta, color: '#8b949e' },
  { tag: t.invalid, color: '#ff7b72', fontWeight: '700' },
  { tag: t.keyword, color: '#ffa657', fontWeight: '700' },
  { tag: t.atom, color: '#7ee787', fontWeight: '600' },
  { tag: t.comment, color: '#6e7681' },
  { tag: t.string, color: '#a5d6ff' },
  { tag: t.labelName, color: '#d2a8ff' },
  { tag: t.link, color: '#79c0ff', textDecoration: 'underline' },
  { tag: t.number, color: '#79c0ff' },
]);

/** Langage du mode source : Markdown (notes) ou un langage de code (fichiers .xml…) */
function language(lang, dark) {
  const noSpell = EditorView.contentAttributes.of({ spellcheck: 'false' });
  if (lang === 'xml') return [xml(), syntaxHighlighting(dark ? xmlDark : xmlLight), noSpell];
  if (lang === 'log') return [logLanguage, syntaxHighlighting(dark ? logDark : logLight), noSpell];
  if (lang === 'text') return [noSpell, EditorView.lineWrapping]; // gros .txt : brut, sans coloration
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
