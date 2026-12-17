// Petite fenêtre « À propos » au centre de l'écran : crédits de Scribis et du groupe Isara.
import { t } from './i18n.js';
import logo from './assets/logo.png';
import './styles/credits.css';

import isara from './assets/isara.png';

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
    <div class="crd-isara"><img class="crd-isara-logo" src="${isara}" alt="Isara"><div><b>${t('Une application du groupe Isara')}</b><span>${t('Isara fait des applications locales pour dépanner la vie des gens.')}</span></div></div>
    <button class="btn-primary crd-ok">${t('Fermer')}</button>
  </div>`;
  document.body.appendChild(back);
  const close = () => { back.classList.remove('in'); setTimeout(() => back.remove(), 160); document.removeEventListener('keydown', key, true); };
  const key = (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true);
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('.crd-ok')) close(); });
  requestAnimationFrame(() => back.classList.add('in'));
}
