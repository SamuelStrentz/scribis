// Barre Rechercher / Remplacer, commune au mode WYSIWYG et au mode source.
import { TextSelection } from '@milkdown/kit/prose/state';
import { helperKey } from './editor.js';
import { markKey, countMarks } from './findmarks.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);

export function setupFind({ getPmView, getCmView, isSource }) {
  const bar = $('findbar');
  const input = $('find-input');
  const repl = $('replace-input');
  const count = $('find-count');
  const opts = { caseSensitive: false, regex: false, word: false, inSel: false };
  let selRange = null; // « Dans la sélection » : zone figée au moment où l'option est activée
  const plural = (n, one, many) => `${n} ${t(n > 1 ? many : one)}`;
  let matches = [];
  let current = -1;

  function buildRegex() {
    const q = input.value;
    if (!q) return null;
    try {
      let src = opts.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // mot entier : pas de lettre, de chiffre ni de _ juste avant ou juste après
      if (opts.word) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`;
      return new RegExp(src, opts.caseSensitive ? 'gu' : 'giu');
    } catch {
      return null;
    }
  }

  function collect() {
    collectAll();
    if (opts.inSel && selRange) matches = matches.filter((m) => m.from >= selRange.from && m.to <= selRange.to);
  }
  function collectAll() {
    const re = buildRegex();
    matches = [];
    if (!re) return;
    if (isSource()) {
      const cm = getCmView();
      if (!cm) return;
      const text = cm.state.doc.toString();
      let m;
      while ((m = re.exec(text))) {
        if (!m[0].length) { re.lastIndex++; continue; }
        matches.push({ from: m.index, to: m.index + m[0].length, text: m[0] });
      }
      return;
    }
    const view = getPmView();
    if (!view) return;
    view.state.doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      let text = '';
      const map = [];
      node.forEach((child, offset) => {
        if (child.isText) {
          for (let i = 0; i < child.text.length; i++) map.push(pos + 1 + offset + i);
          text += child.text;
        } else {
          map.push(pos + 1 + offset);
          text += '￼';
        }
      });
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        if (!m[0].length) { re.lastIndex++; continue; }
        matches.push({ from: map[m.index], to: map[m.index + m[0].length - 1] + 1, text: m[0] });
      }
      return false;
    });
  }

  function render(scroll = true) {
    count.textContent = input.value ? (matches.length ? (current >= 0 ? `${current + 1}/${matches.length}` : plural(matches.length, 'trouvé', 'trouvés')) : t('Aucun résultat')) : '';
    input.classList.toggle('no-hit', !!input.value && !matches.length);
    if (isSource()) {
      const cm = getCmView();
      if (cm && scroll && current >= 0) {
        const m = matches[current];
        cm.dispatch({ selection: { anchor: m.from, head: m.to }, scrollIntoView: true });
      }
      return;
    }
    const view = getPmView();
    if (!view) return;
    let tr = view.state.tr.setMeta(helperKey, { find: { matches: bar.hidden ? [] : matches, current } });
    if (scroll && current >= 0) {
      const m = matches[current];
      tr = tr.setSelection(TextSelection.create(tr.doc, m.from, m.to)).scrollIntoView();
    }
    view.dispatch(tr);
  }

  function search(keepIndex = false) {
    collect();
    if (!matches.length) current = -1;
    else if (!keepIndex || current < 0) {
      // Première occurrence après la position du curseur
      const head = isSource() ? getCmView()?.state.selection.main.from ?? 0 : getPmView()?.state.selection.from ?? 0;
      current = Math.max(0, matches.findIndex((m) => m.from >= head));
    } else current = Math.min(current, matches.length - 1);
    render();
  }

  function step(dir) {
    if (bar.hidden) open(false);
    collect();
    if (!matches.length) { current = -1; render(false); return; }
    current = (current + dir + matches.length) % matches.length;
    render();
  }

  function replacementFor(m) {
    if (!opts.regex) return repl.value;
    const re = buildRegex();
    return m.text.replace(new RegExp(re.source, re.flags.replace('g', '')), repl.value);
  }

  function replaceOne() {
    collect();
    if (!matches.length) return;
    if (current < 0 || current >= matches.length) current = 0;
    const m = matches[current];
    const text = replacementFor(m);
    if (selRange) selRange.to += text.length - (m.to - m.from); // la zone « dans la sélection » suit le remplacement
    if (isSource()) getCmView().dispatch({ changes: { from: m.from, to: m.to, insert: text } });
    else {
      const view = getPmView();
      view.dispatch(view.state.tr.insertText(text, m.from, m.to));
    }
    collect();
    if (current >= matches.length) current = 0;
    render();
  }

  function replaceAll() {
    collect();
    if (!matches.length) return;
    const n = matches.length;
    if (isSource()) {
      getCmView().dispatch({ changes: matches.map((m) => ({ from: m.from, to: m.to, insert: replacementFor(m) })) });
    } else {
      const view = getPmView();
      let tr = view.state.tr;
      for (const m of [...matches].reverse()) tr = tr.insertText(replacementFor(m), m.from, m.to);
      view.dispatch(tr);
    }
    collect();
    current = -1;
    render(false);
    count.textContent = plural(n, 'remplacé', 'remplacés');
    if (opts.inSel && selRange) toggleInSel(false); // la sélection a changé de taille
  }

  /* --- Compter, marquer (comme Notepad++) --- */
  function countAll() {
    collect();
    count.textContent = input.value ? plural(matches.length, 'occurrence', 'occurrences') : '';
    input.classList.toggle('no-hit', !!input.value && !matches.length);
    flash(count);
  }
  function markAll(color) {
    if (isSource()) { count.textContent = t('Marques : mode visuel seulement'); return; }
    collect();
    const view = getPmView();
    if (!view || !matches.length) { count.textContent = input.value ? t('Aucun résultat') : ''; return; }
    view.dispatch(view.state.tr.setMeta(markKey, { add: matches.map((m) => ({ from: m.from, to: m.to })), color }));
    count.textContent = plural(matches.length, 'marquée', 'marquées');
    updateMarks();
    flash(count);
  }
  function clearMarks() {
    const view = getPmView();
    if (view) view.dispatch(view.state.tr.setMeta(markKey, { clear: true }));
    updateMarks();
  }
  function updateMarks() {
    const b = $('find-unmark');
    const view = getPmView();
    if (b) b.disabled = !view || !countMarks(view.state);
  }
  function flash(el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  function toggleInSel(on) {
    if (on) {
      let from = 0;
      let to = 0;
      if (isSource()) { const cm = getCmView(); if (cm) ({ from, to } = cm.state.selection.main); } else { const v = getPmView(); if (v) ({ from, to } = v.state.selection); }
      if (to <= from) { count.textContent = t('Sélectionnez d’abord du texte'); return; }
      selRange = { from, to };
    } else selRange = null;
    opts.inSel = !!selRange;
    $('find-insel')?.classList.toggle('on', opts.inSel);
    search();
  }

  function open(withReplace) {
    bar.hidden = false;
    updateMarks();
    $('replace-row').hidden = !withReplace && $('replace-row').hidden;
    if (withReplace) $('replace-row').hidden = false;
    $('find-expand')?.classList.toggle('on', !$('replace-row').hidden);
    // Pré-remplit avec la sélection courante
    let sel = '';
    if (isSource()) {
      const cm = getCmView();
      if (cm) sel = cm.state.sliceDoc(cm.state.selection.main.from, cm.state.selection.main.to);
    } else {
      const v = getPmView();
      if (v) sel = v.state.doc.textBetween(v.state.selection.from, v.state.selection.to, ' ');
    }
    if (sel && !sel.includes('\n') && sel.length < 200 && !opts.inSel) input.value = sel;
    input.focus();
    input.select();
    if (input.value) search();
  }

  function close() {
    bar.hidden = true;
    if (opts.inSel) { selRange = null; opts.inSel = false; $('find-insel')?.classList.remove('on'); }
    matches = [];
    current = -1;
    render(false);
    if (isSource()) getCmView()?.focus();
    else getPmView()?.focus();
  }

  input.addEventListener('input', () => search());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
    if (e.key === 'Escape') close();
  });
  repl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (e.ctrlKey) replaceAll(); else replaceOne(); }
    if (e.key === 'Escape') close();
  });
  bar.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !bar.hidden && !e.defaultPrevented && document.getElementById('modal').hidden) close();
  });
  $('find-next').onclick = () => step(1);
  $('find-prev').onclick = () => step(-1);
  $('find-close').onclick = close;
  $('replace-one').onclick = replaceOne;
  $('replace-all').onclick = replaceAll;
  if ($('find-count-btn')) $('find-count-btn').onclick = countAll;
  if ($('find-unmark')) $('find-unmark').onclick = clearMarks;
  bar.querySelectorAll('[data-mark]').forEach((b) => { b.onclick = () => markAll(b.dataset.mark); });
  if ($('find-insel')) $('find-insel').onclick = () => toggleInSel(!opts.inSel);
  if ($('find-expand')) {
    $('find-expand').onclick = () => {
      $('replace-row').hidden = !$('replace-row').hidden;
      $('find-expand').classList.toggle('on', !$('replace-row').hidden);
      ($('replace-row').hidden ? input : repl).focus();
    };
  }
  for (const [id, key] of [['find-case', 'caseSensitive'], ['find-regex', 'regex'], ['find-word', 'word']]) {
    if (!$(id)) continue;
    $(id).onclick = () => {
      opts[key] = !opts[key];
      $(id).classList.toggle('on', opts[key]);
      search();
      input.focus();
    };
  }

  return { open, close, next: () => step(1), prev: () => step(-1), refresh: () => { if (!bar.hidden && input.value) { collect(); render(false); } } };
}
