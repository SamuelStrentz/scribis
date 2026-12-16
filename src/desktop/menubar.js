// Barre de menus de la version PC, dessinée dans la fenêtre (mêmes menus et raccourcis qu'avant).
// Les raccourcis clavier sont gérés ici ; ceux de l'éditeur (Ctrl+Z, Ctrl+C…) restent ceux du navigateur.
import { getLang } from '../i18n.js';
import { THEMES } from '../themes.js';

const ITEMS = (s, pandoc) => [
  {
    label: 'Fichier', key: 'F',
    sub: [
      { label: 'Accueil', cmd: 'app:home' },
      { label: 'Nouveau', accel: 'Ctrl+N', cmd: 'file:new' },
      { label: 'Ouvrir…', accel: 'Ctrl+O', cmd: 'file:open' },
      { label: 'Ouvrir un dossier…', accel: 'Ctrl+Shift+O', cmd: 'folder:open' },
      {
        label: 'Fichiers récents',
        sub: s.recent.length
          ? [...s.recent.map((p) => ({ label: p, raw: true, cmd: 'file:open-path', p })), '-', { label: 'Vider la liste', act: 'recent:clear' }]
          : [{ label: 'Aucun fichier récent', enabled: false }],
      },
      '-',
      { label: 'Fermer l’onglet', accel: 'Ctrl+W', cmd: 'tab:close' },
      { label: 'Onglet suivant', accel: 'Ctrl+Tab', cmd: 'tab:next' },
      { label: 'Onglet précédent', accel: 'Ctrl+Shift+Tab', cmd: 'tab:prev' },
      '-',
      { label: 'Enregistrer', accel: 'Ctrl+S', cmd: 'file:save' },
      { label: 'Enregistrer sous…', accel: 'Ctrl+Shift+S', cmd: 'file:save-as' },
      { label: 'Enregistrement automatique', type: 'check', checked: s.autosave, act: 'settings:autosave' },
      '-',
      {
        label: 'Exporter',
        sub: [
          { label: 'PDF', accel: 'Ctrl+Shift+P', cmd: 'export', p: 'pdf' },
          { label: 'HTML', cmd: 'export', p: 'html' },
          { label: 'HTML (sans styles)', cmd: 'export', p: 'html-plain' },
          { label: 'Markdown (.md)', cmd: 'export', p: 'md' },
          '-',
          { label: pandoc ? 'Avec Pandoc :' : 'Pandoc non installé (formats ci-dessous indisponibles)', enabled: false },
          { label: 'Word (.docx)', enabled: pandoc, cmd: 'export', p: 'docx' },
          { label: 'OpenDocument (.odt)', enabled: pandoc, cmd: 'export', p: 'odt' },
          { label: 'RTF', enabled: pandoc, cmd: 'export', p: 'rtf' },
          { label: 'EPUB', enabled: pandoc, cmd: 'export', p: 'epub' },
          { label: 'LaTeX', enabled: pandoc, cmd: 'export', p: 'latex' },
        ],
      },
      { label: 'Imprimer…', accel: 'Ctrl+P', cmd: 'print' },
      '-',
      { label: 'Afficher dans l’explorateur', cmd: 'file:reveal' },
      '-',
      { label: 'Quitter', accel: 'Alt+F4', native: true, act: 'quit' },
    ],
  },
  {
    label: 'Édition', key: 'E',
    sub: [
      { label: 'Annuler', accel: 'Ctrl+Z', native: true, cmd: 'edit:undo' },
      { label: 'Rétablir', accel: 'Ctrl+Y', native: true, cmd: 'edit:redo' },
      '-',
      { label: 'Couper', accel: 'Ctrl+X', native: true, edit: 'cut' },
      { label: 'Copier', accel: 'Ctrl+C', native: true, edit: 'copy' },
      { label: 'Coller', accel: 'Ctrl+V', native: true, edit: 'paste' },
      { label: 'Coller en texte brut', accel: 'Ctrl+Shift+V', native: true, edit: 'paste-plain' },
      { label: 'Copier en Markdown', accel: 'Ctrl+Shift+C', cmd: 'edit:copy-md' },
      { label: 'Tout sélectionner', accel: 'Ctrl+A', native: true, edit: 'selectAll' },
      '-',
      { label: 'Rechercher', accel: 'Ctrl+F', cmd: 'find:open' },
      { label: 'Remplacer', accel: 'Ctrl+H', cmd: 'find:replace' },
      { label: 'Occurrence suivante', accel: 'F3', cmd: 'find:next' },
      { label: 'Occurrence précédente', accel: 'Shift+F3', cmd: 'find:prev' },
      { label: 'Rechercher dans la barre latérale', accel: 'Ctrl+Shift+F', cmd: 'find:sidebar' },
    ],
  },
  {
    label: 'Paragraphe', key: 'P',
    sub: [
      ...[1, 2, 3, 4, 5, 6].map((n) => ({ label: `Titre ${n}`, accel: `Ctrl+${n}`, cmd: 'block:heading', p: n })),
      { label: 'Paragraphe', accel: 'Ctrl+0', cmd: 'block:heading', p: 0 },
      '-',
      { label: 'Monter le niveau de titre', accel: 'Ctrl+=', cmd: 'block:heading-up' },
      { label: 'Baisser le niveau de titre', accel: 'Ctrl+-', cmd: 'block:heading-down' },
      '-',
      { label: 'Tableau', accel: 'Ctrl+T', cmd: 'block:table' },
      { label: 'Bloc de code', accel: 'Ctrl+Shift+K', cmd: 'block:code' },
      { label: 'Bloc de formule', accel: 'Ctrl+Shift+M', cmd: 'block:math' },
      { label: 'Diagramme (Mermaid)', cmd: 'block:mermaid' },
      '-',
      { label: 'Citation', accel: 'Ctrl+Shift+Q', cmd: 'block:quote' },
      { label: 'Liste numérotée', accel: 'Ctrl+Shift+[', cmd: 'block:ol' },
      { label: 'Liste à puces', accel: 'Ctrl+Shift+]', cmd: 'block:ul' },
      { label: 'Liste de tâches', accel: 'Ctrl+Shift+X', cmd: 'block:task' },
      '-',
      { label: 'Ligne horizontale', cmd: 'block:hr' },
      { label: 'Image', accel: 'Ctrl+Shift+I', cmd: 'block:image' },
    ],
  },
  {
    label: 'Format', key: 'O',
    sub: [
      { label: 'Gras', accel: 'Ctrl+B', cmd: 'mark:strong' },
      { label: 'Italique', accel: 'Ctrl+I', cmd: 'mark:em' },
      { label: 'Code', accel: 'Ctrl+Shift+`', cmd: 'mark:code' },
      { label: 'Barré', accel: 'Alt+Shift+5', cmd: 'mark:strike' },
      { label: 'Souligné', accel: 'Ctrl+U', cmd: 'mark:underline' },
      {
        label: 'Surligner',
        sub: [
          { label: 'Jaune', accel: 'Ctrl+Shift+H', cmd: 'mark:highlight', p: 0 },
          { label: 'Vert', cmd: 'mark:highlight', p: 1 },
          { label: 'Bleu', cmd: 'mark:highlight', p: 2 },
          { label: 'Rose', cmd: 'mark:highlight', p: 3 },
          { label: 'Orange', cmd: 'mark:highlight', p: 4 },
          { label: 'Violet', cmd: 'mark:highlight', p: 5 },
          '-',
          { label: 'Retirer le surlignage', cmd: 'mark:highlight', p: -1 },
        ],
      },
      { label: 'Relief', accel: 'Ctrl+Shift+R', cmd: 'mark:relief' },
      { label: 'Flou', accel: 'Ctrl+Shift+B', cmd: 'mark:blur' },
      { label: 'Lien', accel: 'Ctrl+K', cmd: 'mark:link' },
      { label: 'Formule en ligne', accel: 'Ctrl+Shift+E', cmd: 'mark:math' },
      '-',
      {
        label: 'Alignement',
        sub: [
          { label: 'Gauche', accel: 'Ctrl+L', cmd: 'format:align', p: 'left' },
          { label: 'Centré', accel: 'Ctrl+E', cmd: 'format:align', p: 'center' },
          { label: 'Droite', accel: 'Ctrl+R', cmd: 'format:align', p: 'right' },
          { label: 'Justifié', accel: 'Ctrl+J', cmd: 'format:align', p: 'justify' },
        ],
      },
      '-',
      { label: 'Couleur du document…', cmd: 'format:accent' },
    ],
  },
  {
    label: 'Mise en page', key: 'M',
    sub: [
      { label: 'En-tête et pied de page…', cmd: 'layout:header-footer' },
      '-',
      { label: 'Nouveau dessin…', accel: 'Ctrl+Shift+D', cmd: 'draw:new' },
      { label: 'Scanner du texte à l’écran…', accel: 'Ctrl+Shift+J', cmd: 'scan:start' },
      { label: 'Scanner le texte d’une image…', cmd: 'scan:file' },
      '-',
      { label: 'Nouveau pense-bête…', accel: 'Ctrl+Shift+N', cmd: 'notes:new' },
      { label: 'Afficher les pense-bêtes rangés', cmd: 'notes:show' },
    ],
  },
  {
    label: 'Affichage', key: 'A',
    sub: [
      { label: 'Barre latérale', type: 'check', checked: s.sidebar, accel: 'Ctrl+Shift+L', cmd: 'view:sidebar' },
      { label: 'Plan', accel: 'Ctrl+Shift+1', cmd: 'view:outline' },
      { label: 'Fichiers', accel: 'Ctrl+Shift+2', cmd: 'view:files' },
      '-',
      { label: 'Mode source', accel: 'Ctrl+/', cmd: 'view:source' },
      { label: 'Mode concentration', type: 'check', checked: s.focus, accel: 'F8', cmd: 'view:focus' },
      { label: 'Mode machine à écrire', type: 'check', checked: s.typewriter, accel: 'F9', cmd: 'view:typewriter' },
      '-',
      { label: 'Barre d’état', type: 'check', checked: s.statusbar, cmd: 'view:statusbar' },
      { label: 'Barre d’outils flottante', type: 'check', checked: s.toolbar, cmd: 'view:toolbar' },
      '-',
      { label: 'Écran partagé', accel: 'Ctrl+Alt+S', cmd: 'view:split' },
      {
        label: 'Orientation de la page',
        sub: [
          { label: 'Portrait', cmd: 'view:orientation', p: 'portrait' },
          { label: 'Paysage', cmd: 'view:orientation', p: 'paysage' },
        ],
      },
      {
        label: 'Largeur de la page',
        sub: ['Étroite', 'Normale', 'Large', 'Très large', 'Toute la largeur'].map((label, i) => ({ label, type: 'radio', checked: (s.pageWidth ?? 1) === i, cmd: 'view:width', p: i })),
      },
      '-',
      { label: 'Zoom avant', accel: 'Ctrl+Shift+=', act: 'zoom:in' },
      { label: 'Zoom arrière', accel: 'Ctrl+Shift+-', act: 'zoom:out' },
      { label: 'Taille réelle', accel: 'Ctrl+Shift+0', act: 'zoom:reset' },
      '-',
      { label: 'Plein écran', accel: 'F11', act: 'fullscreen' },
    ],
  },
  {
    label: 'Thème', key: 'T',
    sub: [
      ...['system', 'light', 'dark', 'mono'].map((th) => ({
        label: { system: 'Suivre Windows', light: 'Clair', dark: 'Sombre', mono: 'Monochrome' }[th],
        type: 'radio', checked: s.theme === th, act: 'theme', p: th,
      })),
      '-',
      ...THEMES.filter((th) => th.palette).map((th) => ({ label: `${th.label}${th.dark ? ' (sombre)' : ' (clair)'}`, type: 'radio', checked: s.theme === th.id, act: 'theme', p: th.id })),
    ],
  },
  {
    label: 'Aide', key: 'D',
    sub: [
      { label: 'Raccourcis clavier', accel: 'F1', cmd: 'help:shortcuts' },
      { label: 'Rechercher une mise à jour…', cmd: 'help:update' },
      { label: 'Aide-mémoire Markdown', cmd: 'help:markdown' },
      { label: 'Fonctions des formules', cmd: 'help:formulas' },
      '-',
      { label: 'Paramètres…', accel: 'Ctrl+,', cmd: 'app:settings' },
      { label: 'Ouvrir le dossier des journaux', act: 'logs:open' },
      '-',
      { label: 'À propos de Scribis', act: 'about' },
    ],
  },
];

/* ---------- Raccourcis ---------- */
const KEYS = { '=': ['Equal', '=', '+'], '-': ['Minus', '-', '_', 'NumpadSubtract'], '/': ['Slash', '/', ':'], '[': ['BracketLeft', '['], ']': ['BracketRight', ']'], '`': ['Backquote', '`'], ',': ['Comma', ','], Tab: ['Tab'] };
function parse(accel) {
  const parts = accel.split('+');
  const key = parts.pop() || '+';
  return { ctrl: parts.includes('Ctrl'), shift: parts.includes('Shift'), alt: parts.includes('Alt'), key };
}
function matches(e, a) {
  if (e.ctrlKey !== a.ctrl || e.shiftKey !== a.shift || e.altKey !== a.alt) return false;
  const k = a.key;
  if (/^F\d+$/.test(k)) return e.key === k;
  if (/^\d$/.test(k)) return e.code === `Digit${k}` || e.code === `Numpad${k}` || e.key === k;
  if (/^[A-Z]$/.test(k)) return e.key.toUpperCase() === k || (e.code === `Key${k}` && !/^[a-z]$/i.test(e.key));
  const alts = KEYS[k] || [k];
  return alts.includes(e.code) || alts.includes(e.key);
}
const showAccel = (a) => (getLang() === 'fr' ? a.replace(/Shift/g, 'Maj') : a);

/**
 * @param {object} o
 * @param {HTMLElement} o.host
 * @param {() => { settings, pandoc }} o.getState
 * @param {(cmd, payload) => void} o.command   commande pour l'interface (même liste qu'avant)
 * @param {(action, payload) => void} o.action réglages, zoom, plein écran…
 */
export function createMenubar({ host, getState, command, action }) {
  let items = [];
  let open = -1;
  let shortcuts = [];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function run(it) {
    close();
    if (it.enabled === false) return;
    if (it.edit) return editAction(it.edit);
    if (it.act) return action(it.act, it.p);
    if (it.cmd) return command(it.cmd, it.p);
  }
  async function editAction(kind) {
    if (kind === 'paste' || kind === 'paste-plain') {
      try { const text = await navigator.clipboard.readText(); document.execCommand('insertText', false, text); } catch { /* le raccourci Ctrl+V reste disponible */ }
      return;
    }
    document.execCommand(kind);
  }

  function itemHtml(it, i) {
    if (it === '-') return '<div class="mb-sep"></div>';
    const check = it.type ? `<span class="mb-check">${it.checked ? (it.type === 'radio' ? '●' : '✓') : ''}</span>` : '<span class="mb-check"></span>';
    const accel = it.accel && !it.hideAccel ? `<span class="mb-accel no-i18n">${showAccel(it.accel)}</span>` : it.sub ? '<span class="mb-arrow">›</span>' : '<span class="mb-accel"></span>';
    return `<button class="mb-item${it.enabled === false ? ' disabled' : ''}${it.sub ? ' has-sub' : ''}" data-i="${i}" ${it.enabled === false ? 'disabled' : ''}>${check}<span class="mb-label${it.raw ? ' no-i18n' : ''}">${esc(it.label)}</span>${accel}</button>`;
  }
  function panel(list) {
    const el = document.createElement('div');
    el.className = 'mb-panel';
    el.innerHTML = list.map(itemHtml).join('');
    el.addEventListener('mousedown', (e) => e.preventDefault()); // l'éditeur garde le focus et la sélection
    el.addEventListener('click', (e) => {
      const b = e.target.closest('.mb-item');
      if (!b) return;
      const it = list[Number(b.dataset.i)];
      if (it.sub) { openSub(b, it.sub); return; }
      run(it);
    });
    el.addEventListener('mouseover', (e) => {
      const b = e.target.closest('.mb-item');
      if (!b || b.parentElement !== el) return;
      el.querySelectorAll('.mb-item.hot').forEach((x) => x.classList.remove('hot'));
      b.classList.add('hot');
      const it = list[Number(b.dataset.i)];
      clearTimeout(el.subTimer);
      el.subTimer = setTimeout(() => { if (it.sub) openSub(b, it.sub); else closeSubs(el); }, 140);
    });
    return el;
  }
  function closeSubs(parent) {
    let sub = parent.child;
    while (sub) { const next = sub.child; sub.remove(); sub = next; }
    parent.child = null;
  }
  function openSub(btn, list) {
    const parent = btn.parentElement;
    if (parent.child && parent.child.owner === btn) return;
    closeSubs(parent);
    const el = panel(list);
    el.owner = btn;
    document.body.appendChild(el);
    const r = btn.getBoundingClientRect();
    const w = el.offsetWidth;
    el.style.left = `${r.right + w > window.innerWidth ? Math.max(0, r.left - w) : r.right - 2}px`;
    el.style.top = `${Math.max(0, Math.min(window.innerHeight - el.offsetHeight - 4, r.top - 4))}px`;
    parent.child = el;
  }
  let root = null;
  function openMenu(i) {
    closePanels();
    open = i;
    host.querySelectorAll('.mb-top').forEach((b, k) => b.classList.toggle('on', k === i));
    if (i < 0) return;
    root = panel(items[i].sub);
    document.body.appendChild(root);
    const r = host.querySelectorAll('.mb-top')[i].getBoundingClientRect();
    root.style.left = `${Math.min(r.left, window.innerWidth - root.offsetWidth - 4)}px`;
    root.style.top = `${r.bottom}px`;
  }
  function closePanels() {
    if (root) { closeSubs(root); root.remove(); root = null; }
  }
  function close() {
    closePanels();
    open = -1;
    host.querySelectorAll('.mb-top.on').forEach((b) => b.classList.remove('on'));
    host.classList.remove('alt');
  }

  function render() {
    const { settings, pandoc } = getState();
    items = ITEMS(settings, pandoc);
    shortcuts = [];
    const collect = (list) => {
      for (const it of list) {
        if (it === '-') continue;
        if (it.sub) collect(it.sub);
        else if (it.accel && !it.native && it.enabled !== false) shortcuts.push([parse(it.accel), it]);
      }
    };
    items.forEach((m) => collect(m.sub));
    const wasOpen = open;
    close();
    host.innerHTML = items.map((m, i) => `<button class="mb-top" data-i="${i}"><span>${esc(m.label)}</span></button>`).join('');
    if (wasOpen >= 0) openMenu(wasOpen);
  }
  host.addEventListener('mousedown', (e) => e.preventDefault());
  host.addEventListener('click', (e) => {
    const b = e.target.closest('.mb-top');
    if (!b) return;
    const i = Number(b.dataset.i);
    if (open === i) close(); else openMenu(i);
  });
  host.addEventListener('mouseover', (e) => {
    const b = e.target.closest('.mb-top');
    if (b && open >= 0 && Number(b.dataset.i) !== open) openMenu(Number(b.dataset.i));
  });
  document.addEventListener('mousedown', (e) => {
    if (open < 0) return;
    if (e.target.closest('.mb-panel') || e.target.closest('#menubar')) return;
    close();
  }, true);
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);

  // Clavier : raccourcis des menus, Alt+lettre pour ouvrir un menu, flèches dans un menu ouvert
  window.addEventListener('keydown', (e) => {
    if (open >= 0) {
      const panelEl = (() => { let p = root; while (p && p.child) p = p.child; return p; })();
      const btns = [...panelEl.querySelectorAll(':scope > .mb-item:not(.disabled)')];
      const hot = panelEl.querySelector(':scope > .mb-item.hot');
      const k = btns.indexOf(hot);
      if (e.key === 'Escape') { e.preventDefault(); if (panelEl !== root) { let p = root; while (p.child !== panelEl) p = p.child; closeSubs(p); } else close(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = btns.length ? btns[(k + (e.key === 'ArrowDown' ? 1 : btns.length - 1) + (k < 0 && e.key === 'ArrowUp' ? 1 : 0)) % btns.length] : null;
        if (hot) hot.classList.remove('hot');
        if (n) n.classList.add('hot');
        return;
      }
      if (e.key === 'ArrowRight') { e.preventDefault(); if (hot && hot.classList.contains('has-sub')) hot.click(); else openMenu((open + 1) % items.length); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); openMenu((open + items.length - 1) % items.length); return; }
      if (e.key === 'Enter' && hot) { e.preventDefault(); hot.click(); return; }
    }
    if (e.altKey && !e.ctrlKey && !e.shiftKey && /^[a-z]$/i.test(e.key)) {
      const i = items.findIndex((m) => m.key === e.key.toUpperCase());
      if (i >= 0) { e.preventDefault(); openMenu(i); return; }
    }
    if (e.key === 'Alt' && !e.repeat) { host.classList.toggle('alt'); return; }
    if (e.defaultPrevented || document.querySelector('.draw-page')) return; // la page de dessin a ses propres raccourcis
    for (const [a, it] of shortcuts) {
      if (matches(e, a)) {
        e.preventDefault();
        e.stopPropagation();
        run(it);
        return;
      }
    }
  }, true);

  render();
  return { render, close };
}
