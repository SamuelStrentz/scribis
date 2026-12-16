// Types de fichiers ouverts par Scribis : Markdown et texte (éditeur visuel),
// fichiers de code (XML pour l'instant) toujours affichés en mode source, colorés.
export const MD_EXTS = ['md', 'markdown', 'mdown', 'mkd'];
export const TEXT_EXTS = ['txt'];
/** Langage de coloration de chaque extension de code */
export const CODE_EXTS = { xml: 'xml', xsd: 'xml', xsl: 'xml', xslt: 'xml', log: 'log' };
export const OPEN_EXTS = [...MD_EXTS, ...TEXT_EXTS, ...Object.keys(CODE_EXTS)];

export const extOf = (p) => { const m = /\.([^./\\]+)$/.exec(String(p || '')); return m ? m[1].toLowerCase() : ''; };
export const isOpenable = (p) => OPEN_EXTS.includes(extOf(p));
export const isMarkdown = (p) => MD_EXTS.includes(extOf(p));
export const isText = (p) => TEXT_EXTS.includes(extOf(p));
/** 'xml'… pour un fichier de code, sinon null */
export const codeLang = (p) => CODE_EXTS[extOf(p)] || null;
/** Nom affiché : sans l'extension d'un fichier que Scribis ouvre */
export const stripExt = (name) => (isOpenable(name) ? String(name).replace(/\.[^./\\]+$/, '') : String(name));
/** Famille de l'étiquette discrète affichée après le nom (couleur) */
export const extFamily = (p) => (isMarkdown(p) ? 'md' : isText(p) ? 'txt' : codeLang(p) ? 'code' : 'other');
/** Texte trop long pour l'éditeur visuel : affiché en mode source (instantané, même pour des milliers de lignes) */
export const BIG_TEXT = { chars: 150000, lines: 2500 };
export const isBigText = (s) => s.length > BIG_TEXT.chars || (s.length > 20000 && s.split('\n', BIG_TEXT.lines + 1).length > BIG_TEXT.lines);
/** Langage du mode source pour ce fichier : 'xml', 'log', 'text' (gros .txt) ou null (éditeur visuel) */
export const sourceLangFor = (name, content) => codeLang(name) || (isText(name) && content != null && isBigText(content) ? 'text' : null);
export const OPEN_RE = new RegExp(`\\.(${OPEN_EXTS.join('|')})$`, 'i');
