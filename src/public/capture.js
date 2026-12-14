// Fenêtre de sélection d'une zone de l'écran (comme l'outil Capture d'écran) : glisser pour délimiter, Échap pour annuler.
const { invoke } = window.__TAURI__.core;
const TIPS = {
  fr: 'Délimitez la zone à lire, Échap pour annuler',
  en: 'Drag over the area to read, Esc to cancel',
  ja: '読み取る範囲をドラッグ、Escでキャンセル',
};
const shot = document.getElementById('shot');
const veil = document.getElementById('veil');
const sel = document.getElementById('sel');
const size = document.getElementById('size');
document.getElementById('tip').textContent = TIPS[new URLSearchParams(location.search).get('lang')] || TIPS.fr;
let done = false;
const finish = (rect) => { if (done) return; done = true; invoke('capture_done', { rect }); };
invoke('capture_image').then((url) => { shot.src = url; }).catch(() => finish(null));
let start = null;
let rect = null;
const draw = (x, y) => {
  const r = { x: Math.min(start.x, x), y: Math.min(start.y, y), w: Math.abs(x - start.x), h: Math.abs(y - start.y) };
  Object.assign(sel.style, { display: 'block', left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  Object.assign(size.style, { display: 'block', left: `${r.x}px`, top: `${Math.max(0, r.y - 22)}px` });
  size.textContent = `${Math.round(r.w)} × ${Math.round(r.h)}`;
  rect = r;
};
window.addEventListener('mousedown', (e) => {
  if (e.button !== 0) { finish(null); return; }
  start = { x: e.clientX, y: e.clientY };
  veil.classList.add('hide');
  draw(e.clientX, e.clientY);
});
window.addEventListener('mousemove', (e) => { if (start) draw(e.clientX, e.clientY); });
window.addEventListener('mouseup', () => {
  if (!start) return;
  start = null;
  finish(rect && rect.w > 6 && rect.h > 6 ? rect : null);
});
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(null); });
window.addEventListener('contextmenu', (e) => { e.preventDefault(); finish(null); });
