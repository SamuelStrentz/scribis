// Création de l'éditeur WYSIWYG (Milkdown Crepe) et du plugin maison
// (recherche, mode concentration, images collées, liens Ctrl+clic, machine à écrire).
import { Crepe } from '@milkdown/crepe';
import '@milkdown/crepe/theme/common/style.css';
import { $prose, replaceRange } from '@milkdown/kit/utils';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { remarkStringifyOptionsCtx, commandsCtx, editorViewCtx } from '@milkdown/kit/core';
import { alignPlugin, setAlign, currentAlign, ALIGNS, ALIGN_ICONS, ALIGN_LABELS } from './align.js';
import { clearTextInCurrentBlockCommand, setBlockTypeCommand, codeBlockSchema } from '@milkdown/kit/preset/commonmark';
import { insertTableCommand } from '@milkdown/kit/preset/gfm';
import { tableWidthsPlugin } from './tables.js';
import { inlinePlugins, handleInlinePointer, insertInline } from './inline.js';
import { calcPlugin, handlePickMouseDown, handleCellContextMenu, showMenu, keepSelectionOnRightClick, hasTotalRow, insertRowAt } from './tablecalc.js';
import { foldPlugin } from './folds.js';
import { layoutPlugins, insertCanvas, insertKanban, LAYOUTS } from './layout.js';
import { t } from './i18n.js';
import { imageFramePlugin } from './imgframe.js';
import { findMarksPlugin } from './findmarks.js';
import { replyPlugin, replyTo, replyTarget } from './reply.js';
import { tableClipPlugin } from './tableclip.js';
import { shift, size } from '@floating-ui/dom';
import { CHART_LANG, parseChart, serializeChart, renderChart } from './charts.js';
import { openChartDialog } from './chart-dialog.js';
import { hardbreakFilterNodes } from '@milkdown/kit/preset/commonmark';
import {
  scribisMarkPlugins, stringifyHandlers, cycleTask, toggleNamedMark, setHighlight, activeMarks, HIGHLIGHTS,
} from './marks.js';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView as CMView } from '@codemirror/view';

const TABLE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10M15 9.5v10"/></svg>';
const STATUS_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="7.5" width="18" height="9" rx="4.5"/><circle cx="7.6" cy="12" r="1.4" fill="currentColor" stroke="none"/><path d="M11 12h6" stroke-linecap="round"/></svg>';
const CHECK_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.2l2.8 2.8L16.2 9"/></svg>';
const COUNTDOWN_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4M9 15h6"/></svg>';
const ICON_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z"/></svg>';
const TAG_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l7.9 7.9a1.4 1.4 0 0 1 0 2l-6.1 6.1a1.4 1.4 0 0 1-2 0z"/><circle cx="8" cy="8" r="1.3"/></svg>';
const KANBAN_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="4" width="5" height="12" rx="1.2"/><rect x="9.5" y="4" width="5" height="8" rx="1.2"/><rect x="16" y="4" width="5" height="15" rx="1.2"/></svg>';
const CANVAS_ICONS = {
  2: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="8" height="14" rx="1.5"/><rect x="13" y="5" width="8" height="14" rx="1.5"/></svg>',
  'titre-2': '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3.5" width="18" height="6" rx="1.5"/><rect x="3" y="11.5" width="8" height="9" rx="1.5"/><rect x="13" y="11.5" width="8" height="9" rx="1.5"/></svg>',
  3: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2.5" y="5" width="5.3" height="14" rx="1.3"/><rect x="9.35" y="5" width="5.3" height="14" rx="1.3"/><rect x="16.2" y="5" width="5.3" height="14" rx="1.3"/></svg>',
  4: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>',
};
const CHART_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v9h9"/><path d="M20.5 15A9 9 0 1 1 9 3.5"/></svg>';
const CHART_EDIT_ICON = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 13.5l.8-3.2L11 2.6a1.5 1.5 0 0 1 2.1 0l.3.3a1.5 1.5 0 0 1 0 2.1L5.7 12.7z"/><path d="M9.8 3.8l2.4 2.4"/></svg>';
const CHART_DEL_ICON = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9"/></svg>';
const DIAGRAM_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="7" height="5" rx="1"/><rect x="14" y="15" width="7" height="5" rx="1"/><path d="M6.5 9v4a2 2 0 0 0 2 2H14"/></svg>';

export const helperKey = new PluginKey('scribis-helper');

let mermaidMod = null;
let mermaidSeq = 0;
let mermaidQueue = Promise.resolve();
async function renderMermaid(code, dark) {
  if (!mermaidMod) mermaidMod = (await import('mermaid')).default;
  mermaidMod.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'neutral', securityLevel: 'strict', fontFamily: 'Inter Variable, sans-serif' });
  const { svg } = await mermaidMod.render(`mmd-${Date.now()}-${mermaidSeq++}`, code);
  return svg;
}
export { renderMermaid };

/**
 * @param {object} o
 * @param {HTMLElement} o.root
 * @param {string} o.markdown
 * @param {boolean} o.dark
 * @param {boolean} o.toolbar
 * @param {() => object} o.flags   { focus, typewriter }
 * @param {(url:string) => string} o.resolveUrl
 * @param {(file: File) => Promise<string>} o.uploadImage
 * @param {(href: string) => void} o.openLink
 * @param {(md: string) => void} o.onChange
 * @param {() => void} o.onSelection
 */
export async function createEditor(o) {
  const crepe = new Crepe({
    root: o.root,
    defaultValue: o.markdown,
    features: {
      [Crepe.Feature.TopBar]: false,
      [Crepe.Feature.AI]: false,
      [Crepe.Feature.Table]: false, // remplacé par notre propre gestion (tables.js)
      [Crepe.Feature.Toolbar]: o.toolbar,
    },
    featureConfigs: {
      // Curseur virtuel désactivé : il s'insère dans le flux et fait sauter l'écran au clic / à la sélection.
      [Crepe.Feature.Cursor]: { virtual: false },
      [Crepe.Feature.Placeholder]: { text: t('Commencez à écrire...'), mode: 'doc' },
      // Menu « / » : insertion de blocs (la poignée de glisser-déposer est masquée en CSS)
      [Crepe.Feature.BlockEdit]: {
        // menu « / » : toujours dans l'écran (décalé si besoin, hauteur limitée à la place disponible)
        slashMenu: { middleware: [
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply({ availableHeight, elements }) {
              elements.floating.style.setProperty('--slash-max-h', `${Math.max(160, Math.min(380, availableHeight - 52))}px`);
            },
          }),
        ] },
        textGroup: {
          label: 'Texte',
          text: { label: 'Paragraphe' },
          h1: { label: 'Titre 1' }, h2: { label: 'Titre 2' }, h3: { label: 'Titre 3' },
          h4: { label: 'Titre 4' }, h5: { label: 'Titre 5' }, h6: { label: 'Titre 6' },
          quote: { label: 'Citation' },
          divider: { label: 'Ligne horizontale' },
        },
        listGroup: {
          label: 'Listes',
          bulletList: { label: 'Liste à puces' },
          orderedList: { label: 'Liste numérotée' },
          taskList: { label: 'Liste de tâches' },
        },
        advancedGroup: {
          label: 'Insérer',
          image: { label: 'Image' },
          codeBlock: { label: 'Bloc de code' },
          math: { label: 'Formule' },
        },
        buildMenu: (builder) => {
          const inline = (kind) => (ctx) => {
            ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
            insertInline(ctx.get(editorViewCtx), kind);
          };
          builder.getGroup('advanced').addItem('countdown', { label: 'Décompte (J-X)', icon: COUNTDOWN_ICON, onRun: inline('countdown') });
          builder.getGroup('advanced').addItem('icon', { label: 'Icône', icon: ICON_ICON, onRun: inline('icon') });
          builder.getGroup('advanced').addItem('tag', { label: 'Étiquette', icon: TAG_ICON, onRun: inline('tag') });
          builder.getGroup('advanced').addItem('draw', {
            label: 'Dessin',
            icon: DRAW_ICON,
            onRun: (ctx) => { ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key); window.dispatchEvent(new CustomEvent('scribis-draw')); },
          });
          builder.getGroup('advanced').addItem('scan', {
            label: 'Scanner du texte',
            icon: SCAN_ICON,
            onRun: (ctx) => { ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key); window.dispatchEvent(new CustomEvent('scribis-scan')); },
          });
          builder.getGroup('advanced').addItem('mermaid', {
            label: 'Diagramme',
            icon: DIAGRAM_ICON,
            onRun: (ctx) => {
              const commands = ctx.get(commandsCtx);
              commands.call(clearTextInCurrentBlockCommand.key);
              commands.call(setBlockTypeCommand.key, { nodeType: codeBlockSchema.type(ctx), attrs: { language: 'mermaid' } });
            },
          });
          builder.getGroup('advanced').addItem('chart', {
            label: 'Graphique',
            icon: CHART_ICON,
            onRun: (ctx) => {
              ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key);
              const v = ctx.get(editorViewCtx);
              openChartDialog({ type: 'camembert', title: '', unit: '', series: [], rows: [] }, (spec) => insertChart(v, spec));
            },
          });
          const tb = builder.addGroup('tableau', 'Tableau');
          tb.addItem('table', {
            label: 'Tableau',
            icon: TABLE_ICON,
            onRun: (ctx) => {
              const commands = ctx.get(commandsCtx);
              commands.call(clearTextInCurrentBlockCommand.key);
              commands.call(insertTableCommand.key, { row: 3, col: 3 });
            },
          });
          tb.addItem('status', { label: 'Étiquette de statut', icon: STATUS_ICON, onRun: inline('status') });
          tb.addItem('check', { label: 'Case à cocher', icon: CHECK_ICON, onRun: inline('check') });
          const lay = builder.addGroup('layout', 'Mise en page');
          const block = (fn) => (ctx) => { ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key); fn(ctx.get(editorViewCtx)); };
          for (const [k, l] of Object.entries(LAYOUTS)) lay.addItem(`canvas-${k}`, { label: l.label, icon: CANVAS_ICONS[k], onRun: block((v) => insertCanvas(v, k)) });
          lay.addItem('kanban', { label: 'Kanban', icon: KANBAN_ICON, onRun: block((v) => insertKanban(v)) });
        },
      },
      [Crepe.Feature.CodeMirror]: {
        theme: o.dark ? oneDark : [],
        extensions: [CMView.lineWrapping],
        searchPlaceholder: t('Rechercher un langage'),
        noResultText: t('Aucun résultat'),
        copyText: t('Copier'),
        previewLabel: t('Aperçu'),
        previewOnlyByDefault: false,
        previewToggleText: (previewOnly) => t(previewOnly ? 'Modifier' : 'Masquer'),
        renderPreview: (language, content, apply) => {
          if (language.toLowerCase() === CHART_LANG) {
            return `<div class="chart-preview">${renderChart(parseChart(content))}<div class="chart-tools"><button class="chart-edit" type="button" title="${t('Modifier le graphique')}">${CHART_EDIT_ICON}</button><button class="chart-del" type="button" title="${t('Supprimer le graphique')}">${CHART_DEL_ICON}</button></div></div>`;
          }
          if (language.toLowerCase() !== 'mermaid' || !content.trim()) return null;
          // File d'attente : les rendus s'appliquent dans l'ordre de frappe (le dernier gagne).
          mermaidQueue = mermaidQueue
            .then(() => renderMermaid(content, o.dark))
            .then((svg) => apply(`<div class="mermaid-preview">${svg}</div>`))
            .catch((err) => apply(`<div class="mermaid-error">Diagramme invalide : ${String(err.message || err).split('\n')[0]}</div>`));
          return undefined;
        },
      },
      [Crepe.Feature.ImageBlock]: {
        onUpload: o.uploadImage,
        proxyDomURL: o.resolveUrl,
        inlineUploadButton: t('Importer'),
        inlineUploadPlaceholderText: t('ou coller un lien'),
        blockUploadButton: t('Importer une image'),
        blockUploadPlaceholderText: t('ou coller un lien'),
        blockCaptionPlaceholderText: t('Légende de l’image'),
        blockConfirmButton: 'OK',
        inlineConfirmButton: 'OK',
      },
      [Crepe.Feature.LinkTooltip]: { inputPlaceholder: t('Coller un lien…') },
      [Crepe.Feature.Latex]: { katexOptions: { throwOnError: false } },
      [Crepe.Feature.Toolbar]: {
        boldLabel: 'Gras', italicLabel: 'Italique', strikethroughLabel: 'Barré',
        codeLabel: 'Code', linkLabel: 'Lien', latexLabel: 'Formule',
        // Alignement du bloc sélectionné, ajouté à la barre flottante
        buildToolbar: (builder) => {
          const st = builder.addGroup('style', 'Style');
          st.addItem('underline', {
            icon: ICON_UNDERLINE, label: 'Souligné (Ctrl+U)',
            active: (ctx) => activeMarks(ctx.get(editorViewCtx).state).has('underline'),
            onRun: (ctx) => toggleNamedMark(ctx.get(editorViewCtx), 'underline'),
          });
          st.addItem('highlight', {
            icon: ICON_HIGHLIGHT, label: 'Surligner',
            active: (ctx) => activeMarks(ctx.get(editorViewCtx).state).has('highlight'),
            onRun: (ctx) => openHighlightPicker(ctx.get(editorViewCtx)),
          });
          st.addItem('relief', {
            icon: ICON_RELIEF, label: 'Relief',
            active: (ctx) => activeMarks(ctx.get(editorViewCtx).state).has('relief'),
            onRun: (ctx) => toggleNamedMark(ctx.get(editorViewCtx), 'relief'),
          });
          st.addItem('flou', {
            icon: ICON_BLUR, label: 'Flou (Ctrl+Maj+B)',
            active: (ctx) => activeMarks(ctx.get(editorViewCtx).state).has('flou'),
            onRun: (ctx) => toggleNamedMark(ctx.get(editorViewCtx), 'flou'),
          });
          const g = builder.addGroup('align', 'Alignement');
          for (const a of ALIGNS) {
            g.addItem(`align-${a}`, {
              icon: ALIGN_ICONS[a],
              label: ALIGN_LABELS[a],
              active: (ctx) => currentAlign(ctx.get(editorViewCtx).state) === a,
              onRun: (ctx) => setAlign(ctx.get(editorViewCtx), a),
            });
          }
        },
      },
    },
  });

  const helper = $prose(() => new Plugin({
    key: helperKey,
    state: {
      init: () => ({ matches: [], current: -1 }),
      apply(tr, value) {
        const meta = tr.getMeta(helperKey);
        if (meta && meta.find) return meta.find;
        if (tr.docChanged && value.matches.length) {
          return {
            matches: value.matches.map((m) => ({ ...m, from: tr.mapping.map(m.from), to: tr.mapping.map(m.to) })),
            current: value.current,
          };
        }
        return value;
      },
    },
    props: {
      decorations(state) {
        const decos = [];
        const { matches, current } = helperKey.getState(state);
        matches.forEach((m, i) => {
          if (m.to > m.from) decos.push(Decoration.inline(m.from, m.to, { class: i === current ? 'find-hit find-current' : 'find-hit' }));
        });
        if (o.flags().focus) {
          const $from = state.selection.$from;
          if ($from.depth >= 1) {
            const pos = $from.before(1);
            const node = state.doc.nodeAt(pos);
            if (node) decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'is-focused' }));
          }
        }
        return DecorationSet.create(state.doc, decos);
      },
      // Comme Typora : ``` / ```lang / $$ / |a|b| suivis d'Entrée créent le bloc correspondant.
      handleKeyDown(view, event) {
        if (event.key === 'Tab' && event.shiftKey && !event.ctrlKey && !event.altKey) return outdent(view);
        if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey) return false;
        const { $from, empty } = view.state.selection;
        const para = $from.parent;
        if (!empty || para.type.name !== 'paragraph' || $from.parentOffset !== para.content.size) return false;
        const text = para.textContent;
        const start = $from.before();
        const end = $from.after();
        const code = view.state.schema.nodes.code_block;
        let m = /^```([\w+#.-]*)$/.exec(text);
        if (m || text === '$$') {
          const language = m ? m[1] : 'LaTeX';
          const tr = view.state.tr.replaceWith(start, end, code.create({ language }));
          view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1))).scrollIntoView());
          return true;
        }
        m = /^\|(.+)\|$/.exec(text);
        if (m) {
          const cells = m[1].split('|').map((c) => c.trim());
          if (cells.length < 2) return false;
          const md = `| ${cells.map((c) => c || ' ').join(' | ')} |\n|${cells.map(() => ' --- ').join('|')}|\n|${cells.map(() => '   ').join('|')}|\n`;
          crepe.editor.action(replaceRange(md, { from: start, to: end }));
          return true;
        }
        return false;
      },
      handlePaste(view, event) {
        const files = [...(event.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
        if (!files.length) return false;
        event.preventDefault();
        insertImages(view, files, null);
        return true;
      },
      handleDrop(view, event) {
        const files = [...(event.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
        if (!files.length) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY });
        insertImages(view, files, pos ? pos.pos : null);
        return true;
      },
      handleDOMEvents: {
        click(_view, event) {
          const a = event.target.closest && event.target.closest('a[href]');
          if (!a) return false;
          event.preventDefault();
          if (event.ctrlKey || event.metaKey) o.openLink(a.getAttribute('href'));
          return true;
        },
      },
    },
    view: () => ({
      update(view, prev) {
        if (prev && prev.selection.eq(view.state.selection) && prev.doc.eq(view.state.doc)) return;
        if (o.onSelection) o.onSelection();
        // Machine à écrire : on recentre seulement quand on tape ou navigue au clavier,
        // jamais pendant une sélection à la souris (sinon l'écran saute).
        if (o.flags().typewriter && view.hasFocus() && lastInput === 'key') centerCaret(view);
      },
    }),
  }));

  async function insertImages(view, files, pos) {
    for (const file of files) {
      const src = await o.uploadImage(file);
      const type = view.state.schema.nodes['image-block'] || view.state.schema.nodes.image;
      const node = type.create({ src, alt: '' });
      const tr = pos == null ? view.state.tr.replaceSelectionWith(node) : view.state.tr.insert(pos, node);
      view.dispatch(tr.scrollIntoView());
    }
  }

  crepe.editor.use(helper)
    .use(findMarksPlugin)
    .use(replyPlugin)
    .use(tableClipPlugin)
    .use(scribisMarkPlugins)
    .use(inlinePlugins)
    .use(layoutPlugins)
    .use(calcPlugin)
    .use(foldPlugin)
    .use(tableWidthsPlugin({ initial: o.tableWidths || [], onChange: o.onMetaChange }))
    .use(alignPlugin({ initial: o.aligns || {}, onChange: o.onMetaChange }))
    .use(imageFramePlugin({ initial: o.images || {}, onChange: o.onMetaChange }));
  // Markdown écrit comme Typora : --- pour les lignes, - pour les puces, * pour l'italique.
  crepe.editor.config((ctx) => {
    ctx.update(remarkStringifyOptionsCtx, (prev) => ({
      ...prev, rule: '-', bullet: '-', emphasis: '*', strong: '*', fence: '`',
      handlers: { ...prev.handlers, ...stringifyHandlers },
    }));
    // Maj+Entrée autorisé dans les tableaux (saut de ligne <br> dans la cellule)
    ctx.set(hardbreakFilterNodes.key, ['code_block']);
  });
  crepe.on((api) => {
    api.markdownUpdated((_ctx, md, prev) => { if (md !== prev) o.onChange(md); });
  });

  await crepe.create();
  const getView = () => crepe.editor.action((ctx) => ctx.get(editorViewCtx));
  // l'élément racine est réutilisé d'un document à l'autre : on retire les écouteurs de l'éditeur précédent
  if (o.root._scribisCleanup) o.root._scribisCleanup();
  const listeners = [];
  const listen = (type, fn) => { o.root.addEventListener(type, fn, true); listeners.push([type, fn]); };
  o.root._scribisCleanup = () => { for (const [t, f] of listeners) o.root.removeEventListener(t, f, true); };

  // Statut, case seule, décompte ; puis cases des listes de tâches : 3 états (vide → cochée → annulée).
  listen('pointerdown', (e) => {
    if (handleInlinePointer(getView(), e)) { e.stopPropagation(); return; }
    const wrap = e.target.closest && e.target.closest('.label-wrapper');
    const block = wrap && wrap.closest('.milkdown-list-item-block');
    if (!block) return;
    const view = getView();
    let p;
    try { p = view.posAtDOM(block, 0); } catch { return; }
    let node = view.state.doc.nodeAt(p);
    if (!node || node.type.name !== 'list_item') {
      const $p = view.state.doc.resolve(p);
      for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === 'list_item') { p = $p.before(d); break; }
      node = view.state.doc.nodeAt(p);
    }
    if (!node || node.type.name !== 'list_item' || node.attrs.checked == null) return;
    e.preventDefault();
    e.stopPropagation();
    cycleTask(view, p);
  });

  // Tableaux : clic droit conservant la sélection, choix d'une plage pour une formule, menu contextuel
  listen('mousedown', (e) => {
    const view = getView();
    if (keepSelectionOnRightClick(view, e)) return;
    if (handlePickMouseDown(view, e)) return;
    // La barre de mise en forme n'apparaît qu'au relâchement du clic
    if (e.button === 0) {
      document.body.classList.add('sel-dragging');
      window.addEventListener('mouseup', () => document.body.classList.remove('sel-dragging'), { once: true, capture: true });
    }
  });
  listen('click', (e) => {
    const b = e.target.closest && e.target.closest('.chart-edit, .chart-del');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const block = b.closest('.milkdown-code-block') || b;
    if (b.classList.contains('chart-del')) deleteChartAt(getView(), block);
    else editChartAt(getView(), block);
  });
  listen('contextmenu', (e) => {
    const view = getView();
    if (handleCellContextMenu(view, e)) return;
    if (o.textMenu === false || e.shiftKey) return; // Maj + clic droit : menu habituel (correcteur d'orthographe)
    const at = view.posAtCoords({ left: e.clientX, top: e.clientY });
    if (!at) return;
    e.preventDefault();
    const sel = view.state.selection;
    const has = !sel.empty;
    // clic hors de la sélection : le curseur y va, comme d'habitude
    if (!has || at.pos < sel.from || at.pos > sel.to) {
      try { view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos)))); } catch { /* position hors texte */ }
    }
    const items = [];
    if (replyTarget(view.state, at.pos)) items.push({ label: t('Répondre'), run: () => replyTo(view, at.pos) }, '-');
    const sel2 = view.state.selection;
    if (!sel2.empty) {
      items.push({ label: t('Couper'), run: () => { view.focus(); document.execCommand('cut'); } });
      items.push({ label: t('Copier'), run: () => { view.focus(); document.execCommand('copy'); } });
    }
    items.push({
      label: t('Coller'),
      run: async () => {
        view.focus();
        if (document.execCommand('paste')) return;
        try { const text = await navigator.clipboard.readText(); if (text) view.dispatch(view.state.tr.insertText(text).scrollIntoView()); } catch { /* presse-papiers inaccessible */ }
      },
    });
    items.push({ label: t('Tout sélectionner'), run: () => { view.focus(); document.execCommand('selectAll'); } });
    items.push('-', { note: t('Maj + clic droit : menu habituel (orthographe)') });
    showMenu(e.clientX, e.clientY, items);
  });

  // Clavier dans les tableaux : Tab en dernière cellule ajoute une ligne, Ctrl+A sélectionne la cellule puis tout.
  listen('keydown', (e) => {
    const view = getView();
    if (!view.hasFocus()) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'u') {
      e.preventDefault(); e.stopPropagation(); toggleNamedMark(view, 'underline'); return;
    }
    const cell = cellAt(view.state);
    if (!cell) return;
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && cell.isLastData) {
      // nouvelle ligne en bas (au-dessus de la ligne de total s'il y en a une)
      e.preventDefault();
      e.stopPropagation();
      insertRowAt(view, cell.tablePos, cell.rowIndex + 1);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
      const { from, to } = view.state.selection;
      if (from === cell.from && to === cell.to) return; // 2e appui : tout le document
      e.preventDefault();
      e.stopPropagation();
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, cell.from, cell.to)));
    }
  });

  return crepe;
}

// Maj+Tab dans le texte : retire l'indentation (jusqu'à 4 espaces ou une tabulation)
// juste avant le curseur, sinon en début de ligne. Listes, tableaux et code gardent leur propre comportement.
/** Ajoute une image comme bloc : à la place d'un paragraphe vide, sinon juste après le bloc courant (sans couper la phrase). */
/** Bloc « graphique » : remplace le paragraphe vide du curseur, sinon s'ajoute après le bloc (pos : après ce bloc-là) */
export function insertChart(view, spec, pos = null) {
  const { state } = view;
  const node = state.schema.nodes.code_block.create({ language: CHART_LANG }, state.schema.text(serializeChart(spec)));
  const tr = state.tr;
  const { $from } = state.selection;
  if (pos != null) tr.insert(pos, node);
  else if ($from.depth >= 1 && $from.parent.isTextblock && !$from.parent.textContent.trim() && $from.parent.type.name !== 'code_block') tr.replaceWith($from.before(), $from.after(), node);
  else if ($from.depth >= 1) tr.insert($from.after(1), node);
  else tr.replaceSelectionWith(node);
  view.dispatch(tr.scrollIntoView());
}
/** Position du bloc de code d'un graphique à partir de son élément affiché */
function chartPos(view, dom) {
  let pos;
  try { pos = view.posAtDOM(dom, 0); } catch { return null; }
  const $p = view.state.doc.resolve(pos);
  for (let d = $p.depth; d >= 0; d--) if ($p.node(d).type.name === 'code_block') return $p.before(d);
  const n = view.state.doc.nodeAt(pos);
  if (n && n.type.name === 'code_block') return pos;
  if ($p.nodeBefore && $p.nodeBefore.type.name === 'code_block') return pos - $p.nodeBefore.nodeSize;
  return null;
}
export function deleteChartAt(view, dom) {
  const at = chartPos(view, dom);
  if (at == null) return;
  const n = view.state.doc.nodeAt(at);
  view.dispatch(view.state.tr.delete(at, at + n.nodeSize).scrollIntoView());
  view.focus();
}
/** Modifier un graphique existant (icône crayon au survol) */
export function editChartAt(view, dom) {
  const at = chartPos(view, dom);
  if (at == null) return;
  const node = view.state.doc.nodeAt(at);
  openChartDialog(parseChart(node.textContent), (spec) => {
    const n = view.state.doc.nodeAt(at);
    if (!n || n.type.name !== 'code_block') return;
    const text = serializeChart(spec);
    view.dispatch(view.state.tr.replaceWith(at + 1, at + n.nodeSize - 1, text ? view.state.schema.text(text) : []));
  });
}

export function insertImageBlock(view, src, alt = '') {
  const { state } = view;
  const type = state.schema.nodes['image-block'] || state.schema.nodes.image;
  const node = type.create({ src, alt });
  const { $from } = state.selection;
  const tr = state.tr;
  if ($from.depth >= 1 && $from.parent.isTextblock && !$from.parent.textContent.trim()) tr.replaceWith($from.before(), $from.after(), node);
  else if ($from.depth >= 1) tr.insert($from.after(1), node);
  else tr.replaceSelectionWith(node);
  view.dispatch(tr.scrollIntoView());
}

export function outdent(view) {
  const { $from, empty } = view.state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d).type.name;
    if (n === 'list_item' || n === 'table_cell' || n === 'table_header' || n === 'code_block') return false;
  }
  if (!$from.parent.isTextblock) return false;
  const start = $from.start();
  const text = $from.parent.textBetween(0, $from.parentOffset, '\n', '\ufffc');
  // 1) indentation juste avant le curseur
  let m = empty && /(\t| {1,4})$/.exec(text);
  if (m) {
    view.dispatch(view.state.tr.delete($from.pos - m[1].length, $from.pos));
    return true;
  }
  // 2) indentation en début de paragraphe
  const full = $from.parent.textContent;
  m = /^(\t| {1,4})/.exec(full);
  if (m) {
    view.dispatch(view.state.tr.delete(start, start + m[1].length));
    return true;
  }
  return true; // rien à retirer : on évite de quitter l'éditeur
}

/** Cellule de tableau contenant le curseur : positions utiles, ou null. */
function cellAt(state) {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 2; d--) {
    const n = $from.node(d);
    if (n.type.name === 'table_cell' || n.type.name === 'table_header') {
      const table = $from.node(d - 2);
      const cellPos = $from.before(d);
      const rowIndex = $from.index(d - 2);
      const colIndex = $from.index(d - 1);
      const lastData = table.childCount - (hasTotalRow(table) ? 2 : 1);
      return {
        table,
        tablePos: $from.before(d - 2),
        rowIndex,
        from: cellPos + 2,
        to: cellPos + n.nodeSize - 2,
        isLastData: rowIndex === lastData && colIndex === table.child(rowIndex).childCount - 1,
      };
    }
  }
  return null;
}

/* ---------- Choix de la couleur de surlignage ---------- */
const ICON_UNDERLINE = '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/></svg>';
const ICON_HIGHLIGHT = '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M14.5 4.5l5 5-8 8H6.5v-5z"/><path fill="none" d="M4 21h16" stroke="#E6B800" stroke-width="3" stroke-linecap="round"/></svg>';
const ICON_RELIEF = '<svg viewBox="0 0 24 24" width="24" height="24"><text x="12" y="17" text-anchor="middle" font-size="15" font-weight="700" font-family="sans-serif" fill="currentColor" style="text-shadow:1.5px 1.5px 2px rgba(0,0,0,.45)">A</text></svg>';
export const DRAW_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>';
export const SCAN_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M8 9.5h8M8 12h8M8 14.5h5"/></svg>';
const ICON_BLUR = '<svg viewBox="0 0 24 24" width="24" height="24"><defs><filter id="sc-flou" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.1"/></filter></defs><text x="12" y="17" text-anchor="middle" font-size="15" font-weight="700" font-family="sans-serif" fill="currentColor" filter="url(#sc-flou)">A</text></svg>';
export { ICON_UNDERLINE, ICON_HIGHLIGHT, ICON_RELIEF, ICON_BLUR };

let hlPop = null;
/** Petite palette de surlignage, sous la sélection (ou au-dessus d'un rectangle donné). */
export function openHighlightPicker(view, anchor) {
  if (!hlPop) {
    hlPop = document.createElement('div');
    hlPop.className = 'hl-pop';
    document.body.appendChild(hlPop);
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.hl-pop')) hlPop.hidden = true; }, true);
  }
  hlPop.innerHTML = HIGHLIGHTS.map((h, i) => `<button data-i="${i}" title="${h.name}" style="--c:${h.css}"></button>`).join('')
    + '<button data-i="-1" class="hl-none" title="Retirer le surlignage">✕</button>';
  hlPop.querySelectorAll('button').forEach((b) => {
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.onclick = () => {
      const i = Number(b.dataset.i);
      if (i < 0) {
        const { from, to } = view.state.selection;
        view.dispatch(view.state.tr.removeMark(from, to, view.state.schema.marks.highlight));
      } else setHighlight(view, HIGHLIGHTS[i].value);
      hlPop.hidden = true;
      view.focus();
    };
  });
  hlPop.hidden = false;
  let r = anchor;
  if (!r) {
    const c = view.coordsAtPos(view.state.selection.to);
    r = { left: c.left, top: c.top, bottom: c.bottom };
  }
  const w = hlPop.offsetWidth;
  const h = hlPop.offsetHeight;
  hlPop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left - w / 2))}px`;
  const below = r.bottom + 8;
  hlPop.style.top = `${below + h < window.innerHeight - 8 ? below : r.top - h - 8}px`;
}

let lastInput = 'mouse';
window.addEventListener('keydown', () => { lastInput = 'key'; }, true);
window.addEventListener('mousedown', () => { lastInput = 'mouse'; }, true);

export function centerCaret(view) {
  const scroller = document.getElementById('scroller');
  try {
    const c = view.coordsAtPos(view.state.selection.head);
    const r = scroller.getBoundingClientRect();
    const target = r.top + r.height * 0.45;
    scroller.scrollTop += c.top - target;
  } catch { /* position hors vue */ }
}
