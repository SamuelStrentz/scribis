// Réglages propres à un document, rangés dans l'en-tête YAML du fichier .md
// (clés « scribis-… », valeurs JSON, ignorées par les autres logiciels).
export const META_KEYS = {
  colonnes: 'scribis-colonnes',
  alignements: 'scribis-alignements',
  couleur: 'scribis-couleur',
  entete: 'scribis-entete',
  pied: 'scribis-pied',
  images: 'scribis-images',
  orientation: 'scribis-orientation',
  pensebetes: 'scribis-pense-betes',
};

export const emptyMeta = () => ({ colonnes: [], alignements: {}, couleur: null, entete: null, pied: null, images: {}, orientation: null, pensebetes: [] });

const isEmptyValue = (v) => v == null || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.values(v).some(Boolean));

/** Sépare les clés scribis-… du reste de l'en-tête. */
export function extractMeta(front) {
  const meta = emptyMeta();
  if (!front) return { front: '', meta };
  let rest = front;
  for (const [k, key] of Object.entries(META_KEYS)) {
    const re = new RegExp(`^${key}:\\s*(.*)\\r?\\n`, 'm');
    const m = re.exec(rest);
    if (!m) continue;
    try { meta[k] = JSON.parse(m[1]); } catch { /* valeur illisible : ignorée */ }
    rest = rest.replace(re, '');
  }
  if (/^---\r?\n(?:---|\.\.\.)\r?\n?\s*$/.test(rest)) rest = '';
  if (!Array.isArray(meta.colonnes)) meta.colonnes = [];
  if (!meta.alignements || typeof meta.alignements !== 'object') meta.alignements = {};
  if (!meta.images || typeof meta.images !== 'object' || Array.isArray(meta.images)) meta.images = {};
  if (!Array.isArray(meta.pensebetes)) meta.pensebetes = [];
  if (meta.orientation !== 'paysage') meta.orientation = null;
  return { front: rest, meta };
}

/** Réinjecte les clés scribis-… (seulement celles qui ont une valeur). */
export function composeFront(front, meta) {
  const lines = Object.entries(META_KEYS)
    .filter(([k]) => meta && (k === 'entete' || k === 'pied' ? meta[k] != null : !isEmptyValue(meta[k])))
    .map(([k, key]) => `${key}: ${JSON.stringify(meta[k])}\n`)
    .join('');
  if (!lines) return front;
  if (!front) return `---\n${lines}---\n`;
  return front.replace(/\r?\n(---|\.\.\.)(\r?\n?)$/, `\n${lines}$1$2`);
}

/* ---------- Couleurs d'accent proposées ---------- */
export const ACCENTS = [
  { name: 'Corail', value: '#F0716B' },
  { name: 'Pêche', value: '#F39A5B' },
  { name: 'Ambre', value: '#D9A21B' },
  { name: 'Pistache', value: '#76B852' },
  { name: 'Menthe', value: '#34B892' },
  { name: 'Lagon', value: '#2DAFC4' },
  { name: 'Azur', value: '#5B95EE' },
  { name: 'Lavande', value: '#8C79EE' },
  { name: 'Orchidée', value: '#C26DDB' },
  { name: 'Bonbon', value: '#EE6AA7' },
];

/* ---------- En-tête et pied de page ---------- */
export const DEFAULT_FOOTER = { gauche: '', centre: '{page} / {pages}', droite: '' };
