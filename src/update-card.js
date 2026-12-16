// Petite carte « Mise à jour disponible » (PC et téléphone) : un appui sur « Mettre à jour » télécharge
// et installe la nouvelle version, avec l'avancement affiché dans la carte.
import { t } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** a > b ? (numéros de version « 1.9.8 ») */
export function isNewer(a, b) {
  const pa = String(a || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}

/** Nouveautés de la version : les premières puces des notes (texte du CHANGELOG) */
function highlights(notes) {
  return String(notes || '').split('\n').map((l) => l.trim()).filter((l) => /^[-*]\s/.test(l)).slice(0, 4).map((l) => l.replace(/^[-*]\s+/, ''));
}

/**
 * @param {{ version: string, current: string, notes?: string, install: (progress: (pct: number|null, label: string) => void) => Promise<void>, onLater?: () => void }} o
 */
export function showUpdateCard(o) {
  document.querySelector('.upd-card')?.remove();
  const card = document.createElement('div');
  card.className = 'upd-card';
  const items = highlights(o.notes);
  card.innerHTML = `
    <div class="upd-head"><span class="upd-dot"></span><b>${t('Mise à jour disponible')}</b></div>
    <div class="upd-ver">Scribis ${esc(o.version)} <span>· ${t('installée')} : ${esc(o.current)}</span></div>
    ${items.length ? `<ul class="upd-notes">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <div class="upd-progress" hidden><div class="upd-bar"><i></i></div><span class="upd-label"></span></div>
    <div class="upd-acts"><button class="btn-ghost" data-act="later">${t('Plus tard')}</button><button class="btn-primary" data-act="go">${t('Mettre à jour')}</button></div>`;
  document.body.appendChild(card);
  requestAnimationFrame(() => card.classList.add('in'));
  const close = () => { card.classList.remove('in'); setTimeout(() => card.remove(), 200); };
  const prog = card.querySelector('.upd-progress');
  const bar = card.querySelector('.upd-bar i');
  const label = card.querySelector('.upd-label');
  const progress = (pct, text) => {
    prog.hidden = false;
    bar.style.width = pct == null ? '100%' : `${Math.max(2, Math.min(100, pct))}%`;
    bar.classList.toggle('indet', pct == null);
    label.textContent = text;
  };
  card.querySelector('[data-act="later"]').onclick = () => { close(); if (o.onLater) o.onLater(); };
  card.querySelector('[data-act="go"]').onclick = async () => {
    card.querySelector('.upd-acts').hidden = true;
    progress(0, t('Téléchargement…'));
    try {
      await o.install(progress);
    } catch (e) {
      progress(100, `${t('La mise à jour a échoué')} : ${e && e.message ? e.message : e}`);
      card.classList.add('err');
      card.querySelector('.upd-acts').hidden = false;
      card.querySelector('[data-act="go"]').textContent = t('Réessayer');
    }
  };
  return { close };
}
