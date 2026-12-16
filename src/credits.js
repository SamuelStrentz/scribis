// Petite fenêtre « À propos » au centre de l'écran : crédits de Scribis et du groupe Isara.
import { t } from './i18n.js';
import logo from './assets/logo.png';
import './styles/credits.css';

// Monogramme Isara (à remplacer par src/assets/isara.svg si un logo officiel existe)
const ISARA = `<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><rect x="2" y="2" width="44" height="44" rx="12" fill="currentColor" opacity=".08"/><circle cx="24" cy="14.5" r="3" fill="currentColor"/><path d="M24 21v14" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><path d="M14 35.5c3.2-3.6 6.5-5.4 10-5.4s6.8 1.8 10 5.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".55"/></svg>`;

export function showCredits(version) {
  if (document.querySelector('.crd-back')) return;
  const back = document.createElement('div');
  back.className = 'crd-back';
  back.innerHTML = `<div class="crd" role="dialog" aria-modal="true">
    <img class="crd-logo" src="${logo}" alt="">
    <div class="crd-name">Scribis</div>
    <div class="crd-ver">${t('Version')} ${version}</div>
    <p class="crd-text">${t('Tous droits réservés à Samuel Strentz et Noémie Hudry.')}</p>
    <div class="crd-sep"></div>
    <div class="crd-isara">${ISARA}<div><b>${t('Une application du groupe Isara')}</b><span>${t('Isara fait des applications locales pour dépanner la vie des gens.')}</span></div></div>
    <button class="btn-primary crd-ok">${t('Fermer')}</button>
  </div>`;
  document.body.appendChild(back);
  const close = () => { back.classList.remove('in'); setTimeout(() => back.remove(), 160); document.removeEventListener('keydown', key, true); };
  const key = (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true);
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('.crd-ok')) close(); });
  requestAnimationFrame(() => back.classList.add('in'));
}
