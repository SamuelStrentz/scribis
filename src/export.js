// Conversion Markdown -> document HTML autonome (pour HTML, PDF et impression).
import { Marked } from 'marked';
import hljs from 'highlight.js/lib/common';
import katex from 'katex';
import docCss from './styles/document.css?inline';
import hljsCss from 'highlight.js/styles/github.css?inline';
import interUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import interExtUrl from '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url';
import advRegUrl from './fonts/texgyreadventor-regular.woff2?url';
import advBoldUrl from './fonts/texgyreadventor-bold.woff2?url';
import monoUrl from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';
import { renderMermaid } from './editor.js';
import { extractMeta } from './meta.js';
import { evaluateGrid, isFormula, isTotalRow } from './formulas.js';
import { resolveTable } from './xrefs.js';
import { CHART_LANG, parseChart, renderChart } from './charts.js';
import { countdownLabel, countdownTitle } from './inline.js';
import { iconSvg } from './icons.js';

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function slugify(text, used) {
  let s = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
  let out = s;
  let i = 1;
  while (used.has(out)) out = `${s}-${i++}`;
  used.add(out);
  return out;
}

const tex = (src, display) => katex.renderToString(src, { displayMode: display, output: 'mathml', throwOnError: false });

function buildMarked() {
  const used = new Set();
  const m = new Marked({ gfm: true, breaks: false, async: true });
  m.use({
    extensions: [
      {
        name: 'mathBlock',
        level: 'block',
        start: (src) => src.indexOf('$$'),
        tokenizer(src) {
          const r = /^\$\$\s*\n?([\s\S]+?)\n?\s*\$\$(?:\n|$)/.exec(src);
          if (r) return { type: 'mathBlock', raw: r[0], text: r[1].trim() };
        },
        renderer: (t) => `<div class="math-block">${tex(t.text, true)}</div>\n`,
      },
      {
        name: 'mathInline',
        level: 'inline',
        start: (src) => src.indexOf('$'),
        tokenizer(src) {
          const r = /^\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(src);
          if (r) return { type: 'mathInline', raw: r[0], text: r[1] };
        },
        renderer: (t) => tex(t.text, false),
      },
    ],
    async walkTokens(token) {
      if (token.type === 'code' && /^mermaid$/i.test(token.lang || '')) {
        try { token.svg = await renderMermaid(token.text, false); } catch (e) { token.svgError = String(e.message || e); }
      }
    },
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        const plain = text.replace(/<[^>]+>/g, '');
        return `<h${depth} id="${slugify(plain, used)}">${text}</h${depth}>\n`;
      },
      code(token) {
        const lang = (token.lang || '').trim().split(/\s+/)[0].toLowerCase();
        if (lang === 'mermaid') {
          if (token.svg) return `<figure class="diagram">${token.svg}</figure>\n`;
          return `<pre class="diagram-error">${escapeHtml(token.svgError || '')}</pre>\n`;
        }
        if (lang === CHART_LANG) return `<figure class="chart">${renderChart(parseChart(token.text))}</figure>\n`;
        if (lang === 'latex' || lang === 'math' || lang === 'tex') return `<div class="math-block">${tex(token.text, true)}</div>\n`;
        let html;
        try {
          html = lang && hljs.getLanguage(lang) ? hljs.highlight(token.text, { language: lang }).value : escapeHtml(token.text);
        } catch { html = escapeHtml(token.text); }
        return `<pre><code class="hljs${lang ? ` language-${lang}` : ''}">${html}</code></pre>\n`;
      },
    },
  });
  return m;
}

export function splitFrontMatter(text) {
  const r = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)\r?\n?/.exec(text);
  if (!r) return { front: '', body: text };
  return { front: r[0], body: text.slice(r[0].length) };
}

function frontTitle(front) {
  const r = /^title:\s*["']?(.+?)["']?\s*$/m.exec(front);
  return r ? r[1] : null;
}

let fontCssCache = null;
async function embeddedFonts() {
  if (fontCssCache) return fontCssCache;
  const toData = async (u) => {
    const buf = await (await fetch(u)).arrayBuffer();
    let bin = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:font/woff2;base64,${btoa(bin)}`;
  };
  const [a, b, c, d, e] = await Promise.all([toData(interUrl), toData(interExtUrl), toData(monoUrl), toData(advRegUrl), toData(advBoldUrl)]);
  fontCssCache = `
@font-face{font-family:'Inter Variable';font-style:normal;font-display:swap;font-weight:100 900;src:url(${a}) format('woff2-variations');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:'Inter Variable';font-style:normal;font-display:swap;font-weight:100 900;src:url(${b}) format('woff2-variations');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}
@font-face{font-family:'TeX Gyre Adventor';font-style:normal;font-weight:400;src:url(${d}) format('woff2')}
@font-face{font-family:'TeX Gyre Adventor';font-style:normal;font-weight:700;src:url(${e}) format('woff2')}
@font-face{font-family:'JetBrains Mono Variable';font-style:normal;font-display:swap;font-weight:100 800;src:url(${c}) format('woff2-variations')}`;
  return fontCssCache;
}

/**
 * @param {string} markdown  contenu complet (front matter compris)
 * @param {object} o  { title, baseDir, styled }
 */
export async function buildHtml(markdown, { title, baseDir, styled = true }) {
  const { front, body } = splitFrontMatter(markdown);
  const docTitle = frontTitle(front) || title || 'Document';
  const { meta } = extractMeta(front);
  // Rendu bloc par bloc : permet d'appliquer l'alignement choisi dans Scribis (par index de bloc)
  const m = buildMarked();
  const tokens = m.lexer(body);
  await Promise.all(m.walkTokens(tokens, m.defaults.walkTokens));
  const blocks = tokens.filter((t) => t.type !== 'space' && t.type !== 'def');
  const parts = blocks.map((t, i) => {
    const list = Object.assign([t], { links: tokens.links });
    const html = m.parser(list);
    const a = meta.alignements[i];
    return a && a !== 'left' ? `<div class="align-${a}">${html}</div>\n` : html;
  });
  let content = parts.join('');
  // Largeurs de colonnes réglées dans Scribis
  let ti = 0;
  content = content.replace(/<table>/g, () => {
    const w = meta.colonnes[ti++];
    if (!Array.isArray(w)) return '<table>';
    return `<table style="table-layout:fixed"><colgroup>${w.map((x) => `<col style="width:${x}%">`).join('')}</colgroup>`;
  });
  content = enhanceHtml(content, meta);
  const landscape = meta.orientation === 'paysage' ? '@page{size:A4 landscape}' : '';
  const accent = /^#[0-9a-f]{6}$/i.test(meta.couleur || '') ? `:root{--doc-accent:${meta.couleur}}` : '';
  const base = baseDir ? `<base href="file:///${baseDir.replace(/\\/g, '/').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:')}/">` : '';
  if (!styled) {
    return `<!doctype html>\n<html lang="fr">\n<head>\n<meta charset="utf-8">\n<title>${escapeHtml(docTitle)}</title>\n</head>\n<body>\n${content}</body>\n</html>\n`;
  }
  const css = `${await embeddedFonts()}\n${docCss}\n${hljsCss}\n${EXPORT_CSS}\n${accent}\n${landscape}`;
  return `<!doctype html>
<html lang="fr" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(docTitle)}</title>
${base}
<style>${css}</style>
</head>
<body class="export">
<article class="md-export">
${content}</article>
</body>
</html>
`;
}

/* Éléments propres à Scribis : formules calculées, ligne de total, cases seules, décomptes du jour,
   tâches annulées et mentions @nom. */
const CB_TEXT = (inp) => (inp.dataset.etat === 'annule' ? 'ANNULÉ' : inp.hasAttribute('checked') ? 'VRAI' : 'FAUX');
const isOwnCheckbox = (el) => el.matches('input[type=checkbox]') && !el.hasAttribute('disabled');
function cellPlain(td) {
  const c = td.cloneNode(true);
  c.querySelectorAll('input[type=checkbox]').forEach((i) => i.replaceWith(CB_TEXT(i)));
  c.querySelectorAll('br').forEach((b) => b.replaceWith(' '));
  return c.textContent;
}
const MENTION = /(^|[\s([{"'«])(@[\p{L}\p{N}_](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_])?)/gu;
function enhanceHtml(html, meta = {}) {
  if (typeof DOMParser === 'undefined') return html;
  const dom = new DOMParser().parseFromString(`<div id="scribis-root">${html}</div>`, 'text/html');
  const root = dom.getElementById('scribis-root');
  for (const t of root.querySelectorAll('table')) {
    const rows = [...t.rows];
    const grid = rows.map((r) => [...r.cells].map(cellPlain));
    if (grid.some((r) => r.some(isFormula))) {
      const res = evaluateGrid(grid, { ext: resolveTable });
      rows.forEach((r, ri) => [...r.cells].forEach((td, ci) => {
        const v = res.get(`${ri},${ci}`);
        if (!v) return;
        td.textContent = '';
        const span = dom.createElement('span');
        span.className = v.error ? 'fx-val fx-err' : 'fx-val';
        span.textContent = v.display;
        td.appendChild(span);
      }));
    }
    if (rows.length > 2 && isTotalRow([grid[grid.length - 1][0]])) rows[rows.length - 1].classList.add('tbl-total');
  }
  root.querySelectorAll('input[type=checkbox]').forEach((inp) => {
    if (!isOwnCheckbox(inp)) return;
    const span = dom.createElement('span');
    span.className = `cb cb-${inp.dataset.etat === 'annule' ? 'annule' : inp.hasAttribute('checked') ? 'oui' : 'non'}`;
    inp.replaceWith(span);
  });
  // réponses (citations qui commencent par ↩)
  root.querySelectorAll('blockquote').forEach((q) => {
    const p = q.firstElementChild;
    if (!p || p.tagName !== 'P' || !p.textContent.startsWith('↩')) return;
    q.classList.add('reponse');
    if (p.textContent.trim() === '↩') p.classList.add('reply-solo');
    const first = p.firstChild;
    if (first && first.nodeType === 3) {
      first.nodeValue = first.nodeValue.slice(1);
      const mark = dom.createElement('span');
      mark.className = 'reply-mark';
      mark.textContent = '↩';
      p.insertBefore(mark, first);
    }
  });
  // cadrage des images réglé dans Scribis
  const frames = meta.images || {};
  root.querySelectorAll('img[src]').forEach((img) => {
    const f = frames[img.getAttribute('src')];
    if (!f) return;
    if (f.cadre) img.dataset.cadre = f.cadre;
    if (f.largeur) img.style.width = `${f.largeur}%`;
  });
  root.querySelectorAll('span.icone[data-icone]').forEach((el) => { el.innerHTML = iconSvg(el.dataset.icone, 18); });
  root.querySelectorAll('span.decompte').forEach((el) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(el.dataset.cible || '')) return;
    el.textContent = countdownLabel(el.dataset.cible, el.dataset.depuis || null);
    el.title = countdownTitle(el.dataset.cible, el.dataset.depuis || null);
  });
  root.querySelectorAll('li').forEach((li) => {
    const host = li.firstElementChild && li.firstElementChild.tagName === 'P' && !li.firstChild.textContent.trim() ? li.firstElementChild : li;
    const first = [...host.childNodes].find((n) => n.nodeType !== 3 || n.data.trim());
    if (first && first.nodeType === 3 && /^\s*\[-\]\s/.test(first.data)) {
      first.data = first.data.replace(/^\s*\[-\]\s+/, '');
      li.classList.add('task-cancelled');
      const box = dom.createElement('span');
      box.className = 'cancel-box';
      host.insertBefore(box, first);
    }
  });
  const walker = dom.createTreeWalker(root, 4);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  for (const tn of texts) {
    if (tn.parentElement.closest('code, pre, a, script, style, svg, math')) continue;
    MENTION.lastIndex = 0;
    if (!MENTION.test(tn.data)) continue;
    MENTION.lastIndex = 0;
    const frag = dom.createDocumentFragment();
    let last = 0;
    let m;
    while ((m = MENTION.exec(tn.data))) {
      const start = m.index + m[1].length;
      frag.append(tn.data.slice(last, start));
      const sp = dom.createElement('span');
      sp.className = 'mention';
      sp.textContent = m[2];
      frag.append(sp);
      last = start + m[2].length;
    }
    frag.append(tn.data.slice(last));
    tn.replaceWith(frag);
  }
  return root.innerHTML;
}

// Mise en page propre à l'export (écran + impression)
const EXPORT_CSS = `
html{background:#fff}
body.export{margin:0;background:var(--bg);color:var(--text)}
.md-export{max-width:var(--measure);margin:0 auto;padding:56px 32px 80px}
.md-export pre code.hljs{background:transparent;padding:0}
.md-export .math-block{margin:0 0 var(--space-block);overflow-x:auto;text-align:center}
.md-export math[display="block"]{margin:.4em 0}
.md-export figure.diagram{margin:0 0 var(--space-block);text-align:center}
.md-export figure.diagram svg{max-width:100%;height:auto}
@media print{
  body.export{background:#fff}
  .md-export{max-width:none;padding:0 1px}
  .md-export h1,.md-export h2,.md-export h3,.md-export h4{break-after:avoid}
  .md-export pre,.md-export blockquote,.md-export table,.md-export img,.md-export figure{break-inside:avoid}
  .md-export p,.md-export li{orphans:3;widows:3}
  .md-export a{color:inherit}
}
@page{size:A4}
`;
