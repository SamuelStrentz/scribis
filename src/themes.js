// Thèmes de Scribis : automatique, clair, sombre, monochrome, et six thèmes sobres (trois clairs, trois sombres).
// Les couleurs sont dans styles/themes.css ([data-palette]).
export const THEMES = [
  { id: 'system', label: 'Auto' },
  { id: 'light', label: 'Clair' },
  { id: 'dark', label: 'Sombre', dark: true },
  { id: 'mono', label: 'Monochrome' },
  { id: 'blanc', label: 'Blanc pur', palette: true, bg: '#ffffff', ink: '#111111' },
  { id: 'papier', label: 'Papier', palette: true, bg: '#f7f4ee', ink: '#2e2a25' },
  { id: 'brume', label: 'Brume', palette: true, bg: '#f2f4f5', ink: '#2c3238' },
  { id: 'graphite', label: 'Graphite', palette: true, dark: true, bg: '#1e1e1e', ink: '#dcdcdc' },
  { id: 'encre', label: 'Encre', palette: true, dark: true, bg: '#0b0b0b', ink: '#e8e8e8' },
  { id: 'nuit', label: 'Nuit', palette: true, dark: true, bg: '#131820', ink: '#d5dce6' },
];
const byId = Object.fromEntries(THEMES.map((th) => [th.id, th]));
export function isDarkTheme(theme) {
  if (theme === 'system' || !byId[theme]) return matchMedia('(prefers-color-scheme: dark)').matches;
  return !!byId[theme].dark;
}
/** Pose les attributs de la page : data-theme (clair / sombre), data-mono, data-palette */
export function applyThemeAttrs(theme) {
  const root = document.documentElement;
  root.dataset.theme = isDarkTheme(theme) ? 'dark' : 'light';
  if (theme === 'mono') root.dataset.mono = '1'; else delete root.dataset.mono;
  if (byId[theme] && byId[theme].palette) root.dataset.palette = theme; else delete root.dataset.palette;
}

/** Menu déroulant du thème (Paramètres) : thèmes de base, puis les thèmes sobres clairs et sombres */
export function fillThemeSelect(sel, current, autoLabel = 'Auto', tr = (x) => x) {
  if (!sel) return;
  const opt = (th) => `<option value="${th.id}"${th.id === current ? ' selected' : ''}>${tr(th.id === 'system' ? autoLabel : th.label)}</option>`;
  sel.innerHTML = `<optgroup label="${tr('Général')}">${THEMES.filter((th) => !th.palette).map(opt).join('')}</optgroup>`
    + `<optgroup label="${tr('Sobres, clairs')}">${THEMES.filter((th) => th.palette && !th.dark).map(opt).join('')}</optgroup>`
    + `<optgroup label="${tr('Sobres, sombres')}">${THEMES.filter((th) => th.palette && th.dark).map(opt).join('')}</optgroup>`;
}
