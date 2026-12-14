// Petits éléments insérés dans le texte (menu « / », catégorie Tableau ou Insérer) :
//   étiquette de statut   <span class="statut" data-statut="en-cours">En cours</span>
//   case à cocher seule   <input type="checkbox">  /  checked  /  data-etat="annule"
//   décompte J-X          <span class="decompte" data-cible="2026-12-25">J-15</span>
// Le texte entre les balises n'est qu'un repli pour les autres logiciels : Scribis le recalcule.
import { $nodeSchema } from '@milkdown/kit/utils';
import { ICONS, iconSvg } from './icons.js';
import { t } from './i18n.js';

export const STATUSES = [
  { id: 'a-faire', label: 'À faire' },
  { id: 'en-cours', label: 'En cours' },
  { id: 'en-attente', label: 'En attente' },
  { id: 'bloque', label: 'Bloqué' },
  { id: 'termine', label: 'Terminé' },
  { id: 'annule', label: 'Annulé' },
];
const statusLabelFr = (id) => (STATUSES.find((s) => s.id === id) || STATUSES[0]).label;
const statusLabel = (id) => t(statusLabelFr(id));
export const TAG_COLORS = ['gris', 'bleu', 'vert', 'jaune', 'orange', 'rouge', 'violet', 'rose'];
const safeColor = (c) => (TAG_COLORS.includes(c) ? c : 'bleu');
export const COLOR_HEX = { gris: '#6e7781', bleu: '#0969da', vert: '#1a7f37', jaune: '#b08800', orange: '#d1600a', rouge: '#cf222e', violet: '#8250df', rose: '#bf3989' };
// Statuts personnalisés déjà créés : proposés de nouveau dans la liste
const CUSTOM_KEY = 'scribis-statuts-perso';
const customStatuses = () => { try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]'); } catch { return []; } };
function rememberStatus(label, color) {
  const list = customStatuses().filter((x) => x.label.toLowerCase() !== label.toLowerCase());
  list.unshift({ label, color });
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list.slice(0, 8))); } catch { /* plein */ }
}
const safeStatus = (id) => (id === 'perso' || STATUSES.some((s) => s.id === id) ? id : 'a-faire');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- Décompte ---------- */
const DAY = 86400000;
const toDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function countdownLabel(cible, depuis) {
  if (!cible) return 'J-?';
  const n = Math.round((toDay(cible) - toDay(depuis || todayIso())) / DAY);
  if (n === 0) return 'Jour J';
  return n > 0 ? `J-${n}` : `J+${-n}`;
}
const longDate = (iso) => new Date(toDay(iso)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const countdownTitle = (cible, depuis) => `Jusqu’au ${longDate(cible)}${depuis ? `, depuis le ${longDate(depuis)}` : ''}`;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/* ---------- Lecture du Markdown (HTML inline -> nœuds) ---------- */
const STATUS_OPEN = /^<span\s+class="statut"\s+data-statut="([\w-]+)"(?:\s+data-couleur="([\w-]+)")?\s*>$/i;
const CD_OPEN = /^<span\s+class="decompte"\s+data-cible="(\d{4}-\d{2}-\d{2})"(?:\s+data-depuis="(\d{4}-\d{2}-\d{2})")?\s*>$/i;
const CHECK = /^<input\s+type="checkbox"(\s+checked)?(?:\s+data-etat="(annule)")?\s*\/?>$/i;
const ICON_OPEN = /^<span\s+class="icone"\s+data-icone="([\w-]+)"\s*>$/i;
const TAG_OPEN = /^<span\s+class="etiquette"\s+data-couleur="([\w-]+)"\s*>$/i;
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const checkNode = (m) => ({ type: 'scribisCheck', state: m[2] ? 'annule' : m[1] ? 'oui' : 'non' });

/** Remplace, dans une suite de nœuds « phrasing », les balises reconnues par des nœuds Scribis. */
export function atomizeInline(children) {
  const out = [];
  for (let i = 0; i < children.length; i++) {
    const n = children[i];
    if (n.type === 'html') {
      const v = n.value.trim();
      let m = CHECK.exec(v);
      if (m) { out.push(checkNode(m)); continue; }
      const st = STATUS_OPEN.exec(v);
      const cd = !st && CD_OPEN.exec(v);
      const ic = !st && !cd && ICON_OPEN.exec(v);
      const tg = !st && !cd && !ic && TAG_OPEN.exec(v);
      if (st || cd || ic || tg) {
        let j = i + 1;
        let text = '';
        while (j < children.length && children[j].type === 'text' && j < i + 3) { text += children[j].value; j++; }
        if (j < children.length && children[j].type === 'html' && /^<\/span>$/i.test(children[j].value.trim())) {
          if (st) out.push(st[1] === 'perso' ? { type: 'scribisStatus', value: 'perso', label: unescape(text).trim() || 'Statut', color: safeColor(st[2]) } : { type: 'scribisStatus', value: safeStatus(st[1]) });
          else if (cd) out.push({ type: 'scribisCountdown', cible: cd[1], depuis: cd[2] || null });
          else if (ic) out.push({ type: 'scribisIcon', name: ic[1] });
          else out.push({ type: 'scribisTag', color: safeColor(tg[1]), text: unescape(text) });
          i = j;
          continue;
        }
      }
    }
    out.push(n);
  }
  return out;
}

const BLOCK_PIECE = /(<input\s+type="checkbox"[^>]*>|<span\s+class="(?:statut|decompte|icone|etiquette)"[^>]*>[^<]*<\/span>)/i;
/** Ligne de HTML seule (ex. une case à cocher en début de ligne) -> paragraphe, si elle ne contient que nos éléments. */
export function htmlBlockToParagraph(value) {
  const pieces = value.trim().split(BLOCK_PIECE).filter((p) => p !== '');
  if (!pieces.some((p) => BLOCK_PIECE.test(p))) return null;
  const nodes = [];
  for (const p of pieces) {
    if (!BLOCK_PIECE.test(p)) {
      if (/[<>]/.test(p)) return null;
      nodes.push({ type: 'text', value: p });
      continue;
    }
    const m = /^(<span[^>]*>)([^<]*)(<\/span>)$/i.exec(p);
    const parts = m ? [{ type: 'html', value: m[1] }, ...(m[2] ? [{ type: 'text', value: m[2] }] : []), { type: 'html', value: m[3] }] : [{ type: 'html', value: p }];
    const atoms = atomizeInline(parts);
    if (atoms.length !== 1 || atoms[0].type === 'html') return null;
    nodes.push(atoms[0]);
  }
  return { type: 'paragraph', children: nodes };
}

/* ---------- Schémas ---------- */
const html = (state, value) => state.addNode('html', undefined, value);

export const statusSchema = $nodeSchema('scribis_status', () => ({
  group: 'inline', inline: true, atom: true, selectable: true,
  attrs: { value: { default: 'a-faire' }, label: { default: null }, color: { default: null } },
  parseDOM: [{
    tag: 'span.statut',
    getAttrs: (d) => (d.dataset.statut === 'perso' ? { value: 'perso', label: d.textContent, color: safeColor(d.dataset.couleur) } : { value: safeStatus(d.dataset.statut) }),
  }],
  toDOM: (n) => (n.attrs.value === 'perso'
    ? ['span', { class: 'statut statut-perso', 'data-statut': 'perso', 'data-couleur': n.attrs.color, style: `--st:${COLOR_HEX[n.attrs.color] || COLOR_HEX.bleu}`, title: t('Cliquer pour changer le statut') }, n.attrs.label || ' ']
    : ['span', { class: `statut statut-${n.attrs.value}`, 'data-statut': n.attrs.value, title: t('Cliquer pour changer le statut') }, statusLabel(n.attrs.value)]),
  parseMarkdown: { match: (n) => n.type === 'scribisStatus', runner: (state, n, type) => { state.addNode(type, { value: n.value, label: n.label || null, color: n.color || null }); } },
  toMarkdown: {
    match: (n) => n.type.name === 'scribis_status',
    runner: (state, n) => {
      const a = n.attrs;
      html(state, a.value === 'perso'
        ? `<span class="statut" data-statut="perso" data-couleur="${safeColor(a.color)}">${esc(a.label || 'Statut')}</span>`
        : `<span class="statut" data-statut="${a.value}">${esc(statusLabelFr(a.value))}</span>`);
    },
  },
}));

export const checkSchema = $nodeSchema('scribis_check', () => ({
  group: 'inline', inline: true, atom: true, selectable: true,
  attrs: { state: { default: 'non' } },
  parseDOM: [
    { tag: 'span.cb[data-etat]', getAttrs: (d) => ({ state: ['oui', 'annule'].includes(d.dataset.etat) ? d.dataset.etat : 'non' }) },
    { tag: 'input[type=checkbox]', getAttrs: (d) => ({ state: d.dataset.etat === 'annule' ? 'annule' : d.checked || d.hasAttribute('checked') ? 'oui' : 'non' }) },
  ],
  toDOM: (n) => ['span', { class: `cb cb-${n.attrs.state}`, 'data-etat': n.attrs.state, role: 'checkbox', 'aria-checked': n.attrs.state === 'oui' ? 'true' : 'false' }],
  parseMarkdown: { match: (n) => n.type === 'scribisCheck', runner: (state, n, type) => { state.addNode(type, { state: n.state }); } },
  toMarkdown: {
    match: (n) => n.type.name === 'scribis_check',
    runner: (state, n) => {
      const s = n.attrs.state;
      html(state, s === 'oui' ? '<input type="checkbox" checked>' : s === 'annule' ? '<input type="checkbox" data-etat="annule">' : '<input type="checkbox">');
    },
  },
}));

export const countdownSchema = $nodeSchema('scribis_countdown', () => ({
  group: 'inline', inline: true, atom: true, selectable: true,
  attrs: { cible: { default: null }, depuis: { default: null } },
  parseDOM: [{ tag: 'span.decompte', getAttrs: (d) => ({ cible: ISO.test(d.dataset.cible || '') ? d.dataset.cible : null, depuis: ISO.test(d.dataset.depuis || '') ? d.dataset.depuis : null }) }],
  toDOM: (n) => ['span', {
    class: 'decompte', 'data-cible': n.attrs.cible || '', 'data-depuis': n.attrs.depuis || '',
    title: n.attrs.cible ? `${countdownTitle(n.attrs.cible, n.attrs.depuis)} — cliquer pour modifier` : 'Cliquer pour choisir la date',
  }, countdownLabel(n.attrs.cible, n.attrs.depuis)],
  parseMarkdown: { match: (n) => n.type === 'scribisCountdown', runner: (state, n, type) => { state.addNode(type, { cible: n.cible, depuis: n.depuis }); } },
  toMarkdown: {
    match: (n) => n.type.name === 'scribis_countdown',
    runner: (state, n) => {
      const { cible, depuis } = n.attrs;
      html(state, `<span class="decompte" data-cible="${cible || todayIso()}"${depuis ? ` data-depuis="${depuis}"` : ''}>${countdownLabel(cible, depuis)}</span>`);
    },
  },
}));

export const iconSchema = $nodeSchema('scribis_icon', () => ({
  group: 'inline', inline: true, atom: true, selectable: true,
  attrs: { name: { default: 'star' } },
  parseDOM: [{ tag: 'span.icone', getAttrs: (d) => ({ name: ICONS[d.dataset.icone] ? d.dataset.icone : 'star' }) }],
  toDOM: (n) => {
    const span = document.createElement('span');
    span.className = 'icone';
    span.dataset.icone = n.attrs.name;
    span.title = t((ICONS[n.attrs.name] || {}).label || '');
    span.innerHTML = iconSvg(n.attrs.name, 18);
    return span;
  },
  parseMarkdown: { match: (n) => n.type === 'scribisIcon', runner: (state, n, type) => { state.addNode(type, { name: ICONS[n.name] ? n.name : 'star' }); } },
  toMarkdown: { match: (n) => n.type.name === 'scribis_icon', runner: (state, n) => { html(state, `<span class="icone" data-icone="${n.attrs.name}"></span>`); } },
}));

export const tagSchema = $nodeSchema('scribis_tag', () => ({
  group: 'inline', inline: true, atom: true, selectable: true,
  attrs: { text: { default: 'Étiquette' }, color: { default: 'bleu' } },
  parseDOM: [{ tag: 'span.etiquette', getAttrs: (d) => ({ text: d.textContent, color: safeColor(d.dataset.couleur) }) }],
  toDOM: (n) => ['span', { class: `etiquette etiquette-${n.attrs.color}`, 'data-couleur': n.attrs.color, title: t('Cliquer pour modifier l’étiquette') }, n.attrs.text || ' '],
  parseMarkdown: { match: (n) => n.type === 'scribisTag', runner: (state, n, type) => { state.addNode(type, { text: n.text || 'Étiquette', color: n.color }); } },
  toMarkdown: {
    match: (n) => n.type.name === 'scribis_tag',
    runner: (state, n) => { html(state, `<span class="etiquette" data-couleur="${n.attrs.color}">${esc(n.attrs.text || ' ')}</span>`); },
  },
}));

export const inlinePlugins = [statusSchema, checkSchema, countdownSchema, iconSchema, tagSchema].flat();

/* ---------- Interactions ---------- */
const NEXT_CHECK = { non: 'oui', oui: 'annule', annule: 'non' };

function nodePosFromDom(view, el, name) {
  let pos;
  try { pos = view.posAtDOM(el, 0); } catch { return null; }
  for (const p of [pos, pos - 1, pos + 1]) {
    const n = p >= 0 && view.state.doc.nodeAt(p);
    if (n && n.type.name === name) return p;
  }
  return null;
}

let pop = null;
function closePop() { if (pop) { pop.remove(); pop = null; } }
document.addEventListener('pointerdown', (e) => { if (pop && !e.target.closest('.sc-pop')) closePop(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) { closePop(); e.stopPropagation(); } }, true);

function openPop(rect, html) {
  closePop();
  pop = document.createElement('div');
  pop.className = 'sc-pop';
  pop.innerHTML = html;
  document.body.appendChild(pop);
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, rect.left))}px`;
  const below = rect.bottom + 6;
  pop.style.top = `${below + h < window.innerHeight - 8 ? below : Math.max(8, rect.top - h - 6)}px`;
  return pop;
}

/** Liste des statuts ; onPick(id). */
/** Liste des statuts, puis les statuts personnalisés déjà créés, puis « Personnalisé… ». onPick(attrs). */
export function openStatusPicker(rect, current, onPick) {
  const customs = customStatuses();
  const html = STATUSES.map((s) => `<button data-s="${s.id}" class="${s.id === current.value ? 'on' : ''}"><span class="statut statut-${s.id}">${t(s.label)}</span></button>`).join('')
    + (customs.length ? `<div class="sc-sep"></div>${customs.map((c, i) => `<button data-c="${i}" class="${current.value === 'perso' && current.label === c.label ? 'on' : ''}"><span class="statut statut-perso" style="--st:${COLOR_HEX[c.color] || COLOR_HEX.bleu}">${esc(c.label)}</span></button>`).join('')}` : '')
    + `<div class="sc-sep"></div><button data-new="1" class="sc-custom">＋ ${t('Personnalisé…')}</button>`;
  const p = openPop(rect, html);
  p.classList.add('sc-status');
  p.querySelectorAll('button').forEach((b) => {
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.onclick = () => {
      if (b.dataset.s) { closePop(); onPick({ value: b.dataset.s, label: null, color: null }); return; }
      if (b.dataset.c) { const c = customs[Number(b.dataset.c)]; closePop(); onPick({ value: 'perso', label: c.label, color: c.color }); return; }
      openTagDialog(rect, { text: current.value === 'perso' ? current.label : '', color: current.color || 'violet' }, ({ text, color }) => {
        rememberStatus(text, color);
        onPick({ value: 'perso', label: text, color });
      });
    };
  });
}

/** Choix des dates d'un décompte ; onOk({cible, depuis}). */
export function openCountdownDialog(rect, attrs, onOk, onRemove) {
  const dynamic = !attrs.depuis;
  const p = openPop(rect, `
    <div class="cd-title">Décompte</div>
    <label>Date de départ
      <span class="cd-row"><input type="date" class="cd-depuis" value="${attrs.depuis || todayIso()}" ${dynamic ? 'disabled' : ''}>
      <label class="cd-today"><input type="checkbox" class="cd-dyn" ${dynamic ? 'checked' : ''}> Aujourd’hui</label></span>
    </label>
    <label>Date cible <input type="date" class="cd-cible" value="${attrs.cible || ''}"></label>
    <div class="cd-preview"></div>
    <div class="cd-actions">${onRemove ? '<button class="cd-del">Supprimer</button>' : ''}<button class="cd-ok btn-primary">OK</button></div>`);
  p.classList.add('sc-countdown');
  const dyn = p.querySelector('.cd-dyn');
  const dep = p.querySelector('.cd-depuis');
  const cib = p.querySelector('.cd-cible');
  const prev = p.querySelector('.cd-preview');
  const refresh = () => {
    dep.disabled = dyn.checked;
    if (dyn.checked) dep.value = todayIso();
    prev.textContent = ISO.test(cib.value) ? countdownLabel(cib.value, dyn.checked ? null : dep.value) : 'Choisissez la date cible';
  };
  dyn.onchange = refresh; dep.oninput = refresh; cib.oninput = refresh;
  refresh();
  const ok = () => {
    if (!ISO.test(cib.value)) { cib.focus(); return; }
    closePop();
    onOk({ cible: cib.value, depuis: dyn.checked || !ISO.test(dep.value) ? null : dep.value });
  };
  p.querySelector('.cd-ok').onclick = ok;
  p.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
  if (onRemove) p.querySelector('.cd-del').onclick = () => { closePop(); onRemove(); };
  setTimeout(() => (attrs.cible ? cib : cib).focus(), 0);
}

/** Grille d'icônes avec recherche ; onPick(nom). */
export function openIconPicker(rect, onPick) {
  const items = Object.entries(ICONS);
  const p = openPop(rect, `<input class="ic-search" type="text" placeholder="${t('Chercher une icône')}" spellcheck="false"><div class="ic-grid">${items.map(([k, v]) => `<button data-k="${k}" title="${esc(t(v.label))}">${iconSvg(k, 20)}</button>`).join('')}</div>`);
  p.classList.add('sc-icons');
  const search = p.querySelector('.ic-search');
  const fold = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  search.oninput = () => {
    const q = fold(search.value.trim());
    p.querySelectorAll('.ic-grid button').forEach((b) => { b.hidden = !!q && !fold(`${b.title} ${b.dataset.k}`).includes(q); });
  };
  p.querySelectorAll('.ic-grid button').forEach((b) => {
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.onclick = () => { closePop(); onPick(b.dataset.k); };
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = [...p.querySelectorAll('.ic-grid button')].find((b) => !b.hidden); if (first) first.click(); }
  });
  setTimeout(() => search.focus(), 0);
}

/** Texte et couleur d'une étiquette ; onOk({text, color}). */
export function openTagDialog(rect, attrs, onOk, onRemove) {
  let color = attrs.color || 'bleu';
  const p = openPop(rect, `
    <input class="tg-text" type="text" value="${esc(attrs.text || '')}" placeholder="${t('Texte de l’étiquette')}" spellcheck="false">
    <div class="tg-colors">${TAG_COLORS.map((c) => `<button data-c="${c}" class="etiquette etiquette-${c}${c === color ? ' on' : ''}" title="${t(c)}"></button>`).join('')}</div>
    <div class="cd-actions">${onRemove ? `<button class="cd-del">${t('Supprimer')}</button>` : ''}<button class="cd-ok btn-primary">OK</button></div>`);
  p.classList.add('sc-tag');
  const input = p.querySelector('.tg-text');
  p.querySelectorAll('.tg-colors button').forEach((b) => {
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.onclick = () => { color = b.dataset.c; p.querySelectorAll('.tg-colors button').forEach((x) => x.classList.toggle('on', x === b)); };
  });
  const ok = () => { const text = input.value.trim(); if (!text) { input.focus(); return; } closePop(); onOk({ text, color }); };
  p.querySelector('.cd-ok').onclick = ok;
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
  if (onRemove) p.querySelector('.cd-del').onclick = () => { closePop(); onRemove(); };
  setTimeout(() => { input.focus(); input.select(); }, 0);
}

/** Clic sur une case, un statut, un décompte ou une étiquette dans l'éditeur. Renvoie true si traité. */
export function handleInlinePointer(view, e) {
  const el = e.target.closest && e.target.closest('.cb, .statut, .decompte, .etiquette, .icone');
  if (!el || !view.dom.contains(el)) return false;
  if (el.classList.contains('etiquette')) {
    const pos = nodePosFromDom(view, el, 'scribis_tag');
    if (pos == null) return false;
    e.preventDefault();
    openTagDialog(el.getBoundingClientRect(), view.state.doc.nodeAt(pos).attrs, (attrs) => {
      const n = view.state.doc.nodeAt(pos);
      if (n && n.type.name === 'scribis_tag') view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, attrs));
      view.focus();
    }, () => {
      const n = view.state.doc.nodeAt(pos);
      if (n) view.dispatch(view.state.tr.delete(pos, pos + n.nodeSize));
      view.focus();
    });
    return true;
  }
  if (el.classList.contains('icone')) {
    const pos = nodePosFromDom(view, el, 'scribis_icon');
    if (pos == null) return false;
    e.preventDefault();
    openIconPicker(el.getBoundingClientRect(), (name) => {
      const n = view.state.doc.nodeAt(pos);
      if (n && n.type.name === 'scribis_icon') view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { name }));
      view.focus();
    });
    return true;
  }
  if (el.classList.contains('cb')) {
    const pos = nodePosFromDom(view, el, 'scribis_check');
    if (pos == null) return false;
    e.preventDefault();
    const n = view.state.doc.nodeAt(pos);
    view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { state: NEXT_CHECK[n.attrs.state] || 'oui' }));
    return true;
  }
  if (el.classList.contains('statut')) {
    const pos = nodePosFromDom(view, el, 'scribis_status');
    if (pos == null) return false;
    e.preventDefault();
    openStatusPicker(el.getBoundingClientRect(), view.state.doc.nodeAt(pos).attrs, (attrs) => {
      const n = view.state.doc.nodeAt(pos);
      if (n && n.type.name === 'scribis_status') view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, attrs));
      view.focus();
    });
    return true;
  }
  const pos = nodePosFromDom(view, el, 'scribis_countdown');
  if (pos == null) return false;
  e.preventDefault();
  openCountdownDialog(el.getBoundingClientRect(), view.state.doc.nodeAt(pos).attrs, (attrs) => {
    const n = view.state.doc.nodeAt(pos);
    if (n && n.type.name === 'scribis_countdown') view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, attrs));
    view.focus();
  }, () => {
    const n = view.state.doc.nodeAt(pos);
    if (n) view.dispatch(view.state.tr.delete(pos, pos + n.nodeSize));
    view.focus();
  });
  return true;
}

const caretRect = (view) => {
  const c = view.coordsAtPos(view.state.selection.from);
  return { left: c.left, top: c.top, bottom: c.bottom };
};

/** Insertion depuis le menu « / » (le texte « /… » a déjà été effacé). */
export function insertInline(view, kind) {
  const { schema } = view.state;
  if (kind === 'check') {
    view.dispatch(view.state.tr.replaceSelectionWith(schema.nodes.scribis_check.create({ state: 'non' }), false).scrollIntoView());
    return;
  }
  if (kind === 'status') {
    const at = view.state.selection.from;
    view.dispatch(view.state.tr.replaceSelectionWith(schema.nodes.scribis_status.create({ value: 'a-faire' }), false));
    openStatusPicker(caretRect(view), { value: 'a-faire' }, (attrs) => {
      const n = view.state.doc.nodeAt(at);
      if (n && n.type.name === 'scribis_status') view.dispatch(view.state.tr.setNodeMarkup(at, undefined, attrs));
      view.focus();
    });
    return;
  }
  if (kind === 'icon') {
    const at = view.state.selection.from;
    openIconPicker(caretRect(view), (name) => {
      view.dispatch(view.state.tr.insert(Math.min(at, view.state.doc.content.size), schema.nodes.scribis_icon.create({ name })));
      view.focus();
    });
    return;
  }
  if (kind === 'tag') {
    const at = view.state.selection.from;
    openTagDialog(caretRect(view), { text: '', color: 'bleu' }, (attrs) => {
      view.dispatch(view.state.tr.insert(Math.min(at, view.state.doc.content.size), schema.nodes.scribis_tag.create(attrs)));
      view.focus();
    });
    return;
  }
  if (kind === 'countdown') {
    const at = view.state.selection.from;
    openCountdownDialog(caretRect(view), { cible: null, depuis: null }, (attrs) => {
      const pos = Math.min(at, view.state.doc.content.size);
      view.dispatch(view.state.tr.insert(pos, schema.nodes.scribis_countdown.create(attrs)));
      view.focus();
    });
  }
}

/** Texte d'une cellule pour les formules (statut = son libellé, case = VRAI/FAUX). */
export function inlineText(node) {
  if (node.type.name === 'scribis_status') return node.attrs.value === 'perso' ? node.attrs.label || '' : statusLabelFr(node.attrs.value);
  if (node.type.name === 'scribis_check') return node.attrs.state === 'oui' ? 'VRAI' : node.attrs.state === 'annule' ? 'ANNULÉ' : 'FAUX';
  if (node.type.name === 'scribis_countdown') return countdownLabel(node.attrs.cible, node.attrs.depuis);
  if (node.type.name === 'scribis_tag') return node.attrs.text;
  return '';
}
