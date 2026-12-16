// Petite fenêtre pour saisir les données d'un graphique (type, titre, lignes de valeurs), avec aperçu en direct.
import { t } from './i18n.js';
import { CHART_TYPES, renderChart, num } from './charts.js';
import './styles/charts.css';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const numText = (v) => (v == null ? '' : String(v).replace('.', ','));

/**
 * @param {object} spec  graphique de départ (voir charts.js)
 * @param {(spec) => void} onSave
 */
export function openChartDialog(spec, onSave) {
  const st = JSON.parse(JSON.stringify(spec));
  if (!st.rows.length) st.rows = [{ label: '', values: [null], max: null }];
  const back = document.createElement('div');
  back.className = 'chd-back';
  const box = document.createElement('div');
  box.className = 'chd';
  back.appendChild(box);
  document.body.appendChild(back);

  const nSeries = () => (st.type === 'courbe' ? Math.max(1, st.series.length, ...st.rows.map((r) => r.values.length)) : 1);
  function render() {
    const n = nSeries();
    const gauge = st.type === 'jauge';
    box.innerHTML = `
      <div class="chd-head">${t('Graphique')}</div>
      <div class="chd-types">${CHART_TYPES.map((ty) => `<button data-type="${ty.id}" class="${st.type === ty.id ? 'on' : ''}">${t(ty.label)}</button>`).join('')}</div>
      <div class="chd-line">
        <input class="chd-title" placeholder="${esc(t('Titre (facultatif)'))}" value="${esc(st.title)}">
        <input class="chd-unit" placeholder="${esc(t('Unité'))}" value="${esc(st.unit)}">
      </div>
      <div class="chd-body">
        <div class="chd-grid">
          <table>
            <thead><tr><th>${t('Étiquette')}</th>${Array.from({ length: n }, (_, s) => `<th>${st.type === 'courbe' ? `<input class="chd-series" data-s="${s}" value="${esc(st.series[s] || '')}" placeholder="${esc(t('Série'))} ${s + 1}">` : t('Valeur')}</th>`).join('')}${gauge ? `<th>${t('Maximum')}</th>` : ''}<th></th></tr></thead>
            <tbody>${st.rows.map((r, i) => `<tr data-i="${i}"><td><input data-k="label" value="${esc(r.label)}"></td>${Array.from({ length: n }, (_, s) => `<td><input data-k="v" data-s="${s}" inputmode="decimal" value="${esc(numText(r.values[s]))}"></td>`).join('')}${gauge ? `<td><input data-k="max" inputmode="decimal" placeholder="100" value="${esc(numText(r.max))}"></td>` : ''}<td><button class="chd-del" title="${esc(t('Supprimer la ligne'))}">×</button></td></tr>`).join('')}</tbody>
          </table>
          <div class="chd-add">
            <button data-act="row">+ ${t('Ligne')}</button>
            ${st.type === 'courbe' ? `<button data-act="series">+ ${t('Série')}</button>` : ''}
          </div>
        </div>
        <div class="chd-preview"></div>
      </div>
      <div class="chd-foot"><button class="btn-ghost" data-act="cancel">${t('Annuler')}</button><button class="btn-primary" data-act="ok">${t('Valider')}</button></div>`;
    preview();
  }
  function preview() { box.querySelector('.chd-preview').innerHTML = renderChart(st); }
  function read() {
    st.title = box.querySelector('.chd-title').value.trim();
    st.unit = box.querySelector('.chd-unit').value.trim();
    box.querySelectorAll('.chd-series').forEach((inp) => { st.series[+inp.dataset.s] = inp.value.trim(); });
    box.querySelectorAll('tbody tr').forEach((tr) => {
      const r = st.rows[+tr.dataset.i];
      tr.querySelectorAll('input').forEach((inp) => {
        if (inp.dataset.k === 'label') r.label = inp.value;
        else if (inp.dataset.k === 'v') r.values[+inp.dataset.s] = num(inp.value);
        else if (inp.dataset.k === 'max') r.max = num(inp.value);
      });
    });
  }
  const close = () => { back.remove(); document.removeEventListener('keydown', key, true); };
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); box.querySelector('[data-act="ok"]').click(); }
  };
  document.addEventListener('keydown', key, true);
  box.addEventListener('input', () => { read(); preview(); });
  box.addEventListener('keydown', (e) => {
    // Entrée sur la dernière ligne : nouvelle ligne
    if (e.key === 'Enter' && !e.ctrlKey && e.target.matches('tbody input')) {
      e.preventDefault();
      const tr = e.target.closest('tr');
      if (+tr.dataset.i === st.rows.length - 1) { read(); st.rows.push({ label: '', values: [], max: null }); render(); }
      const next = box.querySelector(`tbody tr[data-i="${+tr.dataset.i + 1}"] input`);
      if (next) next.focus();
    }
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    read();
    if (b.dataset.type) { st.type = b.dataset.type; render(); return; }
    if (b.classList.contains('chd-del')) { st.rows.splice(+b.closest('tr').dataset.i, 1); if (!st.rows.length) st.rows.push({ label: '', values: [], max: null }); render(); return; }
    const act = b.dataset.act;
    if (act === 'row') { st.rows.push({ label: '', values: [], max: null }); render(); box.querySelector('tbody tr:last-child input').focus(); }
    if (act === 'series') { st.series.length = nSeries() + 1; st.series[st.series.length - 1] = ''; for (const r of st.rows) r.values.length = st.series.length; render(); }
    if (act === 'cancel') close();
    if (act === 'ok') {
      st.rows = st.rows.filter((r) => String(r.label).trim() || r.values.some((v) => v != null));
      if (st.type !== 'courbe') st.series = [];
      close();
      onSave(st);
    }
  });
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  render();
  setTimeout(() => { const f = box.querySelector('tbody input'); if (f) f.focus(); }, 0);
}
