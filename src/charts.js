// Graphiques : bloc de code « graphique » dans la note, dessiné en SVG (camembert, courbes, jauges).
//   ```graphique
//   type: camembert          (camembert | courbe | jauge)
//   titre: Budget
//   séries: Prévu; Réel      (courbes : nom de chaque série)
//   - Loyer: 800             (une donnée par ligne « - étiquette: valeur » ; plusieurs valeurs séparées par ; pour les courbes)
//   - CPU: 72 / 100          (jauge : valeur / maximum, 100 par défaut)
//   ```
export const CHART_LANG = 'graphique';
export const CHART_TYPES = [
  { id: 'camembert', label: 'Camembert' },
  { id: 'courbe', label: 'Courbe' },
  { id: 'jauge', label: 'Jauges' },
];
export const PALETTE = ['#4682b6', '#e07a3f', '#3f9d6b', '#8a6bc9', '#c75a8c', '#b8962e', '#2f9a9a', '#7d8590'];

/** Nombre écrit à la française ou non : « 1 234,5 € », « 1.234,5 », « −3 », « 45 % » */
export const num = (s) => {
  let t = String(s ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(/[€$%£]/g, '').replace(/−/g, '-');
  if (t.includes(',') && t.includes('.')) t = t.replace(/\./g, '');
  t = t.replace(',', '.');
  return t === '' || Number.isNaN(Number(t)) ? null : Number(t);
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Texte du bloc -> { type, title, series[], rows: [{ label, values[], max }] } */
export function parseChart(text) {
  const spec = { type: 'camembert', title: '', unit: '', series: [], rows: [] };
  for (const raw of String(text || '').split('\n')) {
    let line = raw.trim();
    if (!line) continue;
    // « - étiquette: valeur » : toujours une donnée (même si l'étiquette s'appelle « Type » ou commence par #)
    const isData = /^-\s/.test(line);
    if (isData) line = line.replace(/^-\s+/, '');
    const m = /^([^:]+?)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].trim().toLowerCase();
    const val = m[2].trim();
    if (isData) { /* donnée */ } else if (key === 'type') { const v = val.toLowerCase(); spec.type = /jauge/.test(v) ? 'jauge' : /courbe|ligne|lin/.test(v) ? 'courbe' : 'camembert'; continue; }
    else if (key === 'titre' || key === 'title') { spec.title = val; continue; }
    else if (key === 'unité' || key === 'unite' || key === 'unit') { spec.unit = val; continue; }
    else if (key === 'séries' || key === 'series' || key === 'serie' || key === 'série') { spec.series = val.split(';').map((x) => x.trim()).filter(Boolean); continue; }
    const g = /^(.*?)\s*\/\s*([\d\s.,]+)$/.exec(val);
    const values = (g ? g[1] : val).split(';').map(num);
    spec.rows.push({ label: m[1].trim(), values, max: g ? num(g[2]) : null });
  }
  return spec;
}
export function serializeChart(spec) {
  const out = [`type: ${spec.type}`];
  if (spec.title) out.push(`titre: ${spec.title}`);
  if (spec.unit) out.push(`unité: ${spec.unit}`);
  if (spec.type === 'courbe' && spec.series.length) out.push(`séries: ${spec.series.join('; ')}`);
  for (const r of spec.rows) {
    const label = String(r.label || '').replace(/:/g, ' ').trim() || '—';
    const vals = r.values.map((v) => (v == null ? '' : String(v).replace('.', ','))).join('; ');
    out.push(spec.type === 'jauge' && r.max != null ? `- ${label}: ${vals} / ${String(r.max).replace('.', ',')}` : `- ${label}: ${vals}`);
  }
  return out.join('\n');
}

const NF = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const fmt = (v, unit) => (v == null ? '' : `${NF.format(v)}${unit ? ` ${unit}` : ''}`);

/** SVG du graphique (le texte prend la couleur de la page : currentColor) */
export function renderChart(spec) {
  const rows = spec.rows.filter((r) => r.values.some((v) => v != null));
  if (!rows.length) return '<div class="chart-empty">Graphique sans données</div>';
  const title = spec.title ? `<text x="50%" y="20" text-anchor="middle" class="ch-title">${esc(spec.title)}</text>` : '';
  const top = spec.title ? 34 : 8;
  if (spec.type === 'jauge') return gauges(rows, spec, title, top);
  if (spec.type === 'courbe') return lines(rows, spec, title, top);
  return pie(rows, spec, title, top);
}

function svg(w, h, body) {
  return `<svg class="chart-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg" font-family="Inter Variable, Segoe UI, sans-serif" font-size="12" fill="currentColor">${body}</svg>`;
}

function pie(rows, spec, title, top) {
  const items = rows.map((r) => ({ label: r.label, v: Math.max(0, r.values.find((x) => x != null) || 0) })).filter((x) => x.v > 0);
  const total = items.reduce((a, b) => a + b.v, 0) || 1;
  const R = 92;
  const cx = 20 + R;
  const cy = top + 8 + R;
  let a = -Math.PI / 2;
  let body = title;
  items.forEach((it, i) => {
    const frac = it.v / total;
    const color = PALETTE[i % PALETTE.length];
    if (frac >= 0.9999) { body += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${color}"/>`; return; }
    const a2 = a + frac * Math.PI * 2;
    const large = frac > 0.5 ? 1 : 0;
    const p = (ang) => `${(cx + R * Math.cos(ang)).toFixed(2)} ${(cy + R * Math.sin(ang)).toFixed(2)}`;
    body += `<path d="M${cx} ${cy}L${p(a)}A${R} ${R} 0 ${large} 1 ${p(a2)}Z" fill="${color}" style="stroke:var(--bg, #fff)" stroke-width="1.5"/>`;
    // pourcentage dans la part si elle est assez grande
    if (frac > 0.07) {
      const m = (a + a2) / 2;
      body += `<text x="${(cx + R * 0.64 * Math.cos(m)).toFixed(1)}" y="${(cy + R * 0.64 * Math.sin(m)).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="#fff" font-weight="600" font-size="11.5">${Math.round(frac * 100)} %</text>`;
    }
    a = a2;
  });
  // légende
  const lx = cx + R + 28;
  const ly = Math.max(top + 10, cy - (items.length * 22) / 2);
  items.forEach((it, i) => {
    const y = ly + i * 22;
    body += `<rect x="${lx}" y="${y}" width="10" height="10" rx="2.5" fill="${PALETTE[i % PALETTE.length]}"/>`;
    body += `<text x="${lx + 17}" y="${y + 9}">${esc(it.label)} <tspan fill-opacity="0.55">${fmt(it.v, spec.unit)}</tspan></text>`;
  });
  const longest = Math.max(...items.map((it) => (it.label.length + fmt(it.v, spec.unit).length) * 6.6));
  const w = Math.max(lx + 30 + longest, 320);
  const h = Math.max(cy + R + 12, ly + items.length * 22 + 8);
  return svg(Math.ceil(w), Math.ceil(h), body);
}

function niceTicks(min, max, n = 5) {
  if (min === max) { min -= 1; max += 1; }
  const step0 = (max - min) / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= step0) || 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1e9) / 1e9);
  return out;
}

function lines(rows, spec, title, top) {
  const nSeries = Math.max(...rows.map((r) => r.values.length));
  const all = rows.flatMap((r) => r.values).filter((v) => v != null);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(...all));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const W = 600;
  const H = 300 + top;
  const left = 14 + Math.max(...ticks.map((v) => fmt(v).length)) * 7;
  const right = 16;
  const bottom = 46 + (nSeries > 1 ? 22 : 0);
  const pw = W - left - right;
  const ph = H - top - bottom - 8;
  const x = (i) => left + (rows.length === 1 ? pw / 2 : (i * pw) / (rows.length - 1));
  const y = (v) => top + 8 + ph - ((v - lo) / (hi - lo)) * ph;
  let body = title;
  for (const v of ticks) {
    body += `<line x1="${left}" x2="${W - right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="currentColor" stroke-opacity="${v === 0 ? 0.3 : 0.1}"/>`;
    body += `<text x="${left - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" fill-opacity="0.55" font-size="11">${fmt(v)}</text>`;
  }
  const every = Math.ceil(rows.length / 12);
  rows.forEach((r, i) => {
    if (i % every) return;
    body += `<text x="${x(i).toFixed(1)}" y="${top + 8 + ph + 18}" text-anchor="middle" fill-opacity="0.6" font-size="11">${esc(r.label.length > 12 ? `${r.label.slice(0, 11)}…` : r.label)}</text>`;
  });
  for (let s = 0; s < nSeries; s++) {
    const color = PALETTE[s % PALETTE.length];
    const pts = rows.map((r, i) => (r.values[s] == null ? null : [x(i), y(r.values[s])]));
    let d = '';
    let pen = false;
    for (const p of pts) { if (!p) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`; pen = true; }
    body += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
    for (const p of pts) if (p) body += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" style="fill:var(--bg, #fff)" stroke="${color}" stroke-width="2"/>`;
  }
  if (nSeries > 1) {
    let lx = left;
    const ly = H - 14;
    for (let s = 0; s < nSeries; s++) {
      const name = spec.series[s] || `Série ${s + 1}`;
      body += `<rect x="${lx}" y="${ly - 9}" width="14" height="3" rx="1.5" fill="${PALETTE[s % PALETTE.length]}"/><text x="${lx + 20}" y="${ly - 4}" font-size="11.5">${esc(name)}</text>`;
      lx += 34 + name.length * 6.6;
    }
  }
  if (spec.unit) body += `<text x="${left}" y="${top + 2}" fill-opacity="0.5" font-size="10.5">${esc(spec.unit)}</text>`;
  return svg(W, H, body);
}

function gauges(rows, spec, title, top) {
  const R = 62;
  const cell = R * 2 + 36;
  const per = Math.min(rows.length, 4);
  const lines_ = Math.ceil(rows.length / per);
  const W = per * cell + 8;
  const H = top + lines_ * (R + 70);
  let body = title;
  rows.forEach((r, i) => {
    const v = r.values.find((x) => x != null) ?? 0;
    const max = r.max != null && r.max > 0 ? r.max : 100;
    const frac = Math.max(0, Math.min(1, v / max));
    const cx = 4 + (i % per) * cell + cell / 2;
    const cy = top + Math.floor(i / per) * (R + 70) + R + 10;
    const color = frac >= 0.9 ? '#c4554d' : frac >= 0.7 ? '#d08a2e' : PALETTE[0];
    const arc = (f) => { const a = Math.PI + f * Math.PI; return `${(cx + R * Math.cos(a)).toFixed(2)} ${(cy + R * Math.sin(a)).toFixed(2)}`; };
    body += `<path d="M${arc(0)}A${R} ${R} 0 0 1 ${arc(1)}" fill="none" stroke="currentColor" stroke-opacity="0.12" stroke-width="13" stroke-linecap="round"/>`;
    if (frac > 0) body += `<path d="M${arc(0)}A${R} ${R} 0 0 1 ${arc(frac)}" fill="none" stroke="${color}" stroke-width="13" stroke-linecap="round"/>`;
    const shown = r.max != null ? fmt(v, spec.unit) : `${NF.format(v)}${spec.unit ? ` ${spec.unit}` : ' %'}`;
    body += `<text x="${cx}" y="${cy - 6}" text-anchor="middle" font-size="19" font-weight="650">${esc(shown)}</text>`;
    if (r.max != null) body += `<text x="${cx}" y="${cy + 12}" text-anchor="middle" font-size="10.5" fill-opacity="0.5">/ ${fmt(max, spec.unit)}</text>`;
    body += `<text x="${cx}" y="${cy + 34}" text-anchor="middle" font-size="12.5" fill-opacity="0.8">${esc(r.label)}</text>`;
  });
  return svg(W, H, body);
}

/** Tableau (grille de texte) -> graphique : 1re colonne = étiquettes, colonnes suivantes = séries */
export function chartFromGrid(grid, headerRow = true) {
  const rows = headerRow ? grid.slice(1) : grid;
  const head = headerRow ? grid[0] : null;
  const width = Math.max(...grid.map((r) => r.length));
  // colonnes de nombres (hors 1re colonne d'étiquettes)
  const firstNumeric = rows.every((r) => num(r[0]) != null) && width === 1;
  const labelCol = firstNumeric ? -1 : 0;
  const cols = [];
  for (let c = labelCol + 1; c < width; c++) if (rows.some((r) => num(r[c]) != null)) cols.push(c);
  const spec = {
    type: cols.length > 1 ? 'courbe' : 'camembert',
    title: '',
    unit: '',
    series: head ? cols.map((c) => head[c] || '') : [],
    rows: rows.filter((r) => r.some((x) => String(x).trim())).map((r, i) => ({ label: labelCol < 0 ? String(i + 1) : String(r[0] || '').trim() || `Ligne ${i + 1}`, values: cols.map((c) => num(r[c])), max: null })),
  };
  const unit = rows.map((r) => String(r[cols[0]] || '')).find((x) => /[€$%]/.test(x));
  if (unit) spec.unit = unit.includes('€') ? '€' : unit.includes('$') ? '$' : '%';
  return spec;
}
