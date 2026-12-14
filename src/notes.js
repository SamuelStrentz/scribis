// Pense-bêtes : petites notes collées à droite du document.
// Saisie dans une fenêtre au fond flouté ; ✓ la colle dans la colonne de droite, l'œil la range
// dans une bulle qui dépasse sous la barre du haut (3 bulles au plus, un clic les ressort toutes).
// Rangés avec le document (en-tête YAML, clé scribis-pense-betes).
import { t } from './i18n.js';

export const NOTE_COLORS = ['jaune', 'rose', 'vert', 'bleu', 'violet'];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const EYE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const BIN = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * @param {object} o
 * @param {HTMLElement} o.host       zone du document (les notes sont placées dans sa colonne de droite)
 * @param {() => Array} o.get        notes du document courant [{ t, c, h }]
 * @param {(notes: Array) => void} o.set  enregistre les notes dans le document
 * @param {boolean} [o.touch]
 */
export function createNotes({ host, get, set, touch = false }) {
  const layer = document.createElement('div');
  layer.className = `notes-layer${touch ? ' touch' : ''}`;
  const bubbles = document.createElement('div');
  bubbles.className = 'notes-bubbles';
  host.append(layer, bubbles);

  const list = () => (get() || []).map((n) => ({ t: String(n.t || ''), c: NOTE_COLORS.includes(n.c) ? n.c : 'jaune', h: !!n.h }));

  function render() {
    const notes = list();
    layer.innerHTML = '';
    notes.forEach((n, i) => {
      if (n.h) return;
      const el = document.createElement('div');
      el.className = `sticky note-${n.c}`;
      el.dataset.i = i;
      el.innerHTML = `<button class="st-eye" title="${esc(t('Ranger dans une bulle'))}">${EYE}</button><button class="st-del" title="${esc(t('Supprimer le pense-bête'))}">${BIN}</button><div class="st-text no-i18n">${esc(n.t)}</div>`;
      el.querySelector('.st-eye').onclick = (e) => { e.stopPropagation(); hide(i); };
      el.querySelector('.st-del').onclick = (e) => { e.stopPropagation(); remove(i); };
      el.ondblclick = () => compose(i);
      if (touch) el.onclick = (e) => { if (!e.target.closest('button')) el.classList.toggle('show-tools'); };
      layer.appendChild(el);
    });
    const hidden = notes.map((n, i) => ({ ...n, i })).filter((n) => n.h);
    bubbles.innerHTML = '';
    bubbles.classList.toggle('empty', !hidden.length);
    hidden.slice(-3).forEach((n, k, arr) => {
      const b = document.createElement('button');
      b.className = `note-bubble note-${n.c}`;
      b.style.setProperty('--k', arr.length - 1 - k);
      b.title = t('Afficher les pense-bêtes');
      if (k === arr.length - 1 && hidden.length > 3) b.dataset.more = `+${hidden.length - 3}`;
      bubbles.appendChild(b);
    });
    bubbles.onclick = showAll;
  }

  /* --- Fenêtre de saisie --- */
  function compose(editIndex = null) {
    if (document.querySelector('.note-compose')) return;
    const notes = list();
    const cur = editIndex != null ? notes[editIndex] : { t: '', c: 'jaune' };
    let color = cur.c;
    const ov = document.createElement('div');
    ov.className = 'note-compose';
    ov.innerHTML = `<div class="nc-card sticky note-${color}">
        <div class="nc-colors">${NOTE_COLORS.map((c) => `<button data-c="${c}" class="note-${c}${c === color ? ' on' : ''}" title="${esc(t(c[0].toUpperCase() + c.slice(1)))}"></button>`).join('')}</div>
        <textarea class="no-i18n" placeholder="${esc(t('Pense-bête…'))}" spellcheck="true">${esc(cur.t)}</textarea>
        <div class="nc-actions"><button class="nc-close" title="${esc(t('Fermer (Échap)'))}">${CROSS}</button><button class="nc-ok" title="${esc(t('Coller le pense-bête (Ctrl+Entrée)'))}">${CHECK}</button></div>
      </div>`;
    document.body.appendChild(ov);
    const card = ov.querySelector('.nc-card');
    const ta = ov.querySelector('textarea');
    requestAnimationFrame(() => ov.classList.add('in'));
    setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 60);
    ov.querySelector('.nc-colors').onclick = (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      card.classList.remove(`note-${color}`);
      color = b.dataset.c;
      card.classList.add(`note-${color}`);
      ov.querySelectorAll('.nc-colors button').forEach((x) => x.classList.toggle('on', x === b));
      ta.focus();
    };
    const close = () => {
      ov.classList.remove('in');
      ov.classList.add('out');
      setTimeout(() => ov.remove(), 220);
      document.removeEventListener('keydown', key, true);
    };
    const ok = () => {
      const text = ta.value.trim();
      if (!text) { close(); return; }
      const next = list();
      let index;
      if (editIndex != null) { next[editIndex] = { ...next[editIndex], t: text, c: color }; index = editIndex; } else { next.push({ t: text, c: color, h: false }); index = next.length - 1; }
      set(next);
      render();
      document.removeEventListener('keydown', key, true);
      const target = layer.querySelector(`.sticky[data-i="${index}"]`);
      if (!target || reduced()) { ov.remove(); return; }
      // la carte rétrécit et glisse jusqu'à sa place dans la colonne de droite
      target.style.visibility = 'hidden';
      const from = card.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      card.style.transformOrigin = 'top left';
      card.style.transition = 'transform 0.5s cubic-bezier(.2,.8,.2,1), opacity 0.5s';
      ov.classList.add('flying');
      requestAnimationFrame(() => {
        card.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`;
      });
      setTimeout(() => { target.style.visibility = ''; target.classList.add('landed'); ov.remove(); }, 520);
    };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ok(); }
    };
    document.addEventListener('keydown', key, true);
    ov.querySelector('.nc-close').onclick = close;
    ov.querySelector('.nc-ok').onclick = ok;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  }

  /* --- Ranger dans une bulle / ressortir --- */
  function fly(el, toRect, done) {
    if (reduced() || !el) { done(); return; }
    const r = el.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.classList.add('sticky-ghost');
    Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    document.body.appendChild(ghost);
    el.style.visibility = 'hidden';
    requestAnimationFrame(() => {
      ghost.style.transform = `translate(${toRect.left + toRect.width / 2 - r.left - r.width / 2}px, ${toRect.top + toRect.height / 2 - r.top - r.height / 2}px) scale(${toRect.width / r.width})`;
      ghost.style.borderRadius = '50%';
      ghost.style.opacity = '0.4';
    });
    setTimeout(() => { ghost.remove(); done(); }, 480);
  }
  function hide(i) {
    const el = layer.querySelector(`.sticky[data-i="${i}"]`);
    const br = bubbles.getBoundingClientRect();
    const target = { left: br.right - 22, top: br.top - 18, width: 18, height: 18 };
    fly(el, target, () => {
      const next = list();
      next[i].h = true;
      set(next);
      render();
      const last = bubbles.lastElementChild;
      if (last) last.classList.add('pop');
    });
  }
  function showAll() {
    const next = list();
    const shown = [];
    next.forEach((n, i) => { if (n.h) { n.h = false; shown.push(i); } });
    if (!shown.length) return;
    const br = bubbles.getBoundingClientRect();
    set(next);
    render();
    if (reduced()) return;
    for (const i of shown) {
      const el = layer.querySelector(`.sticky[data-i="${i}"]`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      el.animate([
        { transform: `translate(${br.right - 12 - r.left - r.width / 2}px, ${br.top - r.top - r.height / 2}px) scale(0.1)`, borderRadius: '50%', opacity: 0.3 },
        { transform: 'none', borderRadius: '6px', opacity: 1 },
      ], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)', delay: 40 * shown.indexOf(i), fill: 'backwards' });
    }
  }
  function remove(i) {
    const el = layer.querySelector(`.sticky[data-i="${i}"]`);
    const finish = () => { const next = list(); next.splice(i, 1); set(next); render(); };
    if (!el || reduced()) { finish(); return; }
    el.classList.add('leaving');
    setTimeout(finish, 220);
  }

  render();
  return { render, compose, showAll };
}
