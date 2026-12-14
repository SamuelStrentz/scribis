// Champ de recherche de la barre latérale : dans le document ouvert (icône trois traits)
// ou dans toutes les notes du dossier (icône livre). Majuscules et accents ignorés.
import { TextSelection } from '@milkdown/kit/prose/state';
import { helperKey } from './editor.js';

const ICON_DOC = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3 4.5h10M3 8h10M3 11.5h6.5"/></svg>';
const ICON_BOOK = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><path d="M8 4.2C6.6 3 4.6 2.6 2 2.8v9.6c2.6-.2 4.6.2 6 1.4 1.4-1.2 3.4-1.6 6-1.4V2.8c-2.6-.2-4.6.2-6 1.4zM8 4.2v9.6"/></svg>';

export function foldMap(text) {
  let folded = '';
  const map = [];
  for (let i = 0; i < text.length; i++) {
    const f = text[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    for (let k = 0; k < f.length; k++) map.push(i);
    folded += f;
  }
  return { folded, map };
}
/** Occurrences dans le texte brut d'une note (recherche dans le dossier, côté téléphone). */
export function searchInText(text, term, maxHits = 8) {
  const q = foldMap(term.trim()).folded;
  const hits = [];
  let n = 0;
  if (!q) return { count: 0, hits };
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)\r?\n?/, '');
  for (const line of body.split(/\r?\n/)) {
    const { folded, map } = foldMap(line);
    let from = 0;
    let i;
    while ((i = folded.indexOf(q, from)) !== -1) {
      const s = map[i];
      const e = map[i + q.length - 1] + 1;
      if (hits.length < maxHits) {
        const a = Math.max(0, s - 40);
        const b = Math.min(line.length, e + 60);
        hits.push({ index: n, before: (a > 0 ? '…' : '') + line.slice(a, s), match: line.slice(s, e), after: line.slice(e, b) + (b < line.length ? '…' : '') });
      }
      n++;
      from = i + q.length;
    }
  }
  return { count: n, hits };
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Occurrences dans un document ProseMirror : [{ from, to, before, match, after }] */
export function searchDoc(view, term) {
  const q = foldMap(term.trim()).folded;
  const out = [];
  if (!view || !q) return out;
  view.state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = '';
    const at = [];
    node.forEach((child, offset) => {
      if (child.isText) { for (let i = 0; i < child.text.length; i++) at.push(pos + 1 + offset + i); text += child.text; } else { at.push(pos + 1 + offset); text += ' '; }
    });
    const { folded, map } = foldMap(text);
    let from = 0;
    let i;
    while ((i = folded.indexOf(q, from)) !== -1) {
      const s = map[i];
      const e = map[i + q.length - 1] + 1;
      const a = Math.max(0, s - 32);
      const b = Math.min(text.length, e + 48);
      out.push({ from: at[s], to: at[e - 1] + 1, before: (a > 0 ? '…' : '') + text.slice(a, s), match: text.slice(s, e), after: text.slice(e, b) + (b < text.length ? '…' : '') });
      from = i + q.length;
    }
    return false;
  });
  return out;
}

/**
 * @param {object} o
 *  input, clear, scope, results : éléments
 *  getView()           vue ProseMirror du document affiché (ou null)
 *  scrollTo(view, pos) amène la position à l'écran
 *  searchFolder(term)  Promise<[{ path, name, rel, count, hits }]> (null si aucun dossier)
 *  openFile(path)      Promise
 *  onActive(bool)      la recherche remplace (ou non) le contenu du panneau
 */
export function setupSideSearch(o) {
  let scopeAll = false;
  let seq = 0;
  let timer = null;
  const setScope = (all) => {
    scopeAll = all;
    o.scope.innerHTML = all ? ICON_BOOK : ICON_DOC;
    o.scope.title = all ? 'Recherche dans tout le dossier — cliquer pour chercher dans le document' : 'Recherche dans le document — cliquer pour chercher dans tout le dossier';
    o.scope.classList.toggle('all', all);
    o.input.placeholder = all ? 'Chercher dans le dossier' : 'Chercher dans la note';
    run();
  };
  const mark = (view, list, current) => {
    if (!view) return;
    view.dispatch(view.state.tr.setMeta(helperKey, { find: { matches: list.map((m) => ({ from: m.from, to: m.to })), current } }));
  };
  const jump = (view, list, i) => {
    const m = list[i];
    if (!view || !m) return;
    mark(view, list, i);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, m.from, m.to)));
    o.scrollTo(view, m.from);
  };
  const snippet = (h) => `<span class="ss-snip">${esc(h.before)}<mark>${esc(h.match)}</mark>${esc(h.after)}</span>`;

  async function run() {
    const term = o.input.value;
    const my = ++seq;
    o.clear.hidden = !term;
    o.onActive(!!term.trim());
    const view = o.getView();
    if (!term.trim()) { o.results.innerHTML = ''; mark(view, [], -1); return; }
    if (!scopeAll) {
      const list = searchDoc(view, term);
      mark(view, list, -1);
      o.results.innerHTML = list.length
        ? `<div class="ss-count">${list.length} résultat${list.length > 1 ? 's' : ''} dans le document</div>${list.map((m, i) => `<button class="ss-hit" data-i="${i}">${snippet(m)}</button>`).join('')}`
        : '<div class="ss-empty">Aucun résultat dans ce document.</div>';
      o.results.querySelectorAll('.ss-hit').forEach((b) => {
        b.onclick = () => {
          o.results.querySelectorAll('.ss-hit.on').forEach((x) => x.classList.remove('on'));
          b.classList.add('on');
          jump(o.getView(), searchDoc(o.getView(), o.input.value), Number(b.dataset.i));
        };
      });
      return;
    }
    if (foldMap(term.trim()).folded.length < 2) { o.results.innerHTML = '<div class="ss-empty">Tapez au moins deux lettres.</div>'; return; }
    o.results.innerHTML = '<div class="ss-empty">Recherche…</div>';
    const files = await o.searchFolder(term);
    if (my !== seq) return;
    if (files == null) { o.results.innerHTML = '<div class="ss-empty">Ouvrez d’abord un dossier.</div>'; return; }
    const count = files.reduce((a, f) => a + f.count, 0);
    o.results.innerHTML = files.length
      ? `<div class="ss-count">${count} résultat${count > 1 ? 's' : ''} dans ${files.length} note${files.length > 1 ? 's' : ''}</div>${files.map((f, fi) => `
        <div class="ss-file">
          <button class="ss-file-name" data-f="${fi}" title="${esc(f.path)}"><span>${esc(f.name)}</span>${f.rel ? `<small>${esc(f.rel)}</small>` : ''}<b>${f.count || ''}</b></button>
          ${f.hits.map((h) => `<button class="ss-hit" data-f="${fi}" data-i="${h.index}">${snippet(h)}</button>`).join('')}
          ${f.count > f.hits.length ? `<div class="ss-more">et ${f.count - f.hits.length} autre${f.count - f.hits.length > 1 ? 's' : ''}…</div>` : ''}
        </div>`).join('')}`
      : '<div class="ss-empty">Aucune note ne contient ce mot.</div>';
    o.results.querySelectorAll('[data-f]').forEach((b) => {
      b.onclick = async () => {
        const f = files[Number(b.dataset.f)];
        o.results.querySelectorAll('.on').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        await o.openFile(f.path);
        const v = o.getView();
        const list = searchDoc(v, o.input.value);
        if (list.length) jump(v, list, Math.min(Number(b.dataset.i || 0), list.length - 1));
      };
    });
  }

  o.input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, scopeAll ? 260 : 120); });
  o.input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { o.input.value = ''; run(); o.input.blur(); }
    if (e.key === 'Enter') { const first = o.results.querySelector('.ss-hit.on + .ss-hit, .ss-hit'); if (first) first.click(); }
  });
  o.clear.onclick = () => { o.input.value = ''; run(); o.input.focus(); };
  o.scope.onclick = () => setScope(!scopeAll);
  setScope(false);
  return {
    refresh: () => { if (o.input.value.trim() && !scopeAll) run(); },
    focus: () => { o.input.focus(); o.input.select(); },
  };
}
