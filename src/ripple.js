// Effet « pierre dans l'eau » au clic sur les boutons, onglets et éléments de la barre latérale.
const SELECTOR = [
  'button', '.tree-item', '.tab', '.home-item', '.sb-tab', '.sheet-item', '.toolbar-item',
  '#outline a', '.ss-hit', '.ss-file-name', '.dr-new',
].join(',');

export function setupRipple() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const host = e.target.closest && e.target.closest(SELECTOR);
    if (!host || host.closest('.ProseMirror, .tbl-layer, .no-ripple') || host.disabled) return;
    const r = host.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return;
    const size = Math.max(r.width, r.height) * 2.2;
    const cs = getComputedStyle(host);
    if (cs.position === 'static') host.classList.add('rpl-rel');
    host.classList.add('rpl-clip');
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.width = dot.style.height = `${size}px`;
    dot.style.left = `${e.clientX - r.left - size / 2}px`;
    dot.style.top = `${e.clientY - r.top - size / 2}px`;
    host.appendChild(dot);
    const done = () => {
      dot.remove();
      if (!host.querySelector('.ripple')) host.classList.remove('rpl-clip', 'rpl-rel');
    };
    dot.addEventListener('animationend', done, { once: true });
    setTimeout(done, 900);
  }, true);
}
