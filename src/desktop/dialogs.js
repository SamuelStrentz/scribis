// Fenêtres de confirmation et d'erreur de la version PC, dans l'interface de Scribis (et non celles de Windows).
import { t } from '../i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DANGER = /^(Supprimer|Effacer|Vider|Recharger|Écraser)/i;

/**
 * @returns {Promise<boolean>} true si l'utilisateur confirme
 * @param {{ message: string, detail?: string, okLabel?: string, cancelLabel?: string|null, kind?: 'info'|'error'|'danger' }} o
 */
export function askBox({ message, detail = '', okLabel = 'OK', cancelLabel = 'Annuler', kind = 'info' }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const back = document.createElement('div');
    back.className = 'sbx-back';
    const danger = kind === 'danger' || (kind !== 'error' && DANGER.test(okLabel));
    back.innerHTML = `<div class="sbx ${kind === 'error' ? 'sbx-error' : ''}" role="dialog" aria-modal="true">
      ${kind === 'error' ? '<div class="sbx-icon">!</div>' : ''}
      <div class="sbx-msg">${esc(t(message))}</div>
      ${detail ? `<div class="sbx-detail">${esc(t(detail))}</div>` : ''}
      <div class="sbx-foot">
        ${cancelLabel ? `<button class="btn-ghost" data-v="0">${esc(t(cancelLabel))}</button>` : ''}
        <button class="${danger ? 'btn-danger' : 'btn-primary'}" data-v="1">${esc(t(okLabel))}</button>
      </div></div>`;
    document.body.appendChild(back);
    const done = (v) => {
      document.removeEventListener('keydown', key, true);
      back.classList.remove('in');
      setTimeout(() => back.remove(), 120);
      try { prev && prev.focus && prev.focus(); } catch { /* élément disparu */ }
      resolve(v);
    };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(!cancelLabel); }
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
    };
    document.addEventListener('keydown', key, true);
    back.addEventListener('mousedown', (e) => { if (e.target === back && cancelLabel) done(false); });
    back.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => done(b.dataset.v === '1'); });
    requestAnimationFrame(() => { back.classList.add('in'); back.querySelector('[data-v="1"]').focus(); });
  });
}
export const infoBox = (message, detail, kind = 'info') => askBox({ message, detail, okLabel: 'OK', cancelLabel: null, kind });
