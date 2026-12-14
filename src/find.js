// Barre Rechercher / Remplacer, commune au mode WYSIWYG et au mode source.
import { TextSelection } from '@milkdown/kit/prose/state';
import { helperKey } from './editor.js';

const $ = (id) => document.getElementById(id);

export function setupFind({ getPmView, getCmView, isSource }) {
  const bar = $('findbar');
  const input = $('find-input');
  const repl = $('replace-input');
  const count = $('find-count');
  const opts = { caseSensitive: false, regex: false };
  let matches = [];
  let current = -1;

  function buildRegex() {
    const q = input.value;
    if (!q) return null;
    try {
      return new RegExp(opts.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), opts.caseSensitive ? 'gu' : 'giu');
    } catch {
      return null;
    }
  }

  function collect() {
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
    count.textContent = input.value ? (matches.length ? (current >= 0 ? `${current + 1}/${matches.length}` : `${matches.length} trouvé${matches.length > 1 ? 's' : ''}`) : 'Aucun résultat') : '';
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
    count.textContent = `${n} remplacé${n > 1 ? 's' : ''}`;
  }

  function open(withReplace) {
    bar.hidden = false;
    $('replace-row').hidden = !withReplace && $('replace-row').hidden;
    if (withReplace) $('replace-row').hidden = false;
    // Pré-remplit avec la sélection courante
    let sel = '';
    if (isSource()) {
      const cm = getCmView();
      if (cm) sel = cm.state.sliceDoc(cm.state.selection.main.from, cm.state.selection.main.to);
    } else {
      const v = getPmView();
      if (v) sel = v.state.doc.textBetween(v.state.selection.from, v.state.selection.to, ' ');
    }
    if (sel && !sel.includes('\n') && sel.length < 200) input.value = sel;
    input.focus();
    input.select();
    if (input.value) search();
  }

  function close() {
    bar.hidden = true;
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
  for (const [id, key] of [['find-case', 'caseSensitive'], ['find-regex', 'regex']]) {
    $(id).onclick = () => {
      opts[key] = !opts[key];
      $(id).classList.toggle('on', opts[key]);
      search();
      input.focus();
    };
  }

  return { open, close, next: () => step(1), prev: () => step(-1), refresh: () => { if (!bar.hidden && input.value) { collect(); render(false); } } };
}
