// Dessin : rendu des éléments (traits, formes, connecteurs, textes) et géométrie (rotation, points de liaison, tracé des flèches).
// Les connecteurs reliés à des formes suivent les formes : leurs extrémités sont recalculées à chaque rendu.

import { FONT, linesOf, drawRich, richSize } from './rich.js';

export { FONT };
export const GRID = 20;
/** Teintes par défaut, sobres : gris anthracite plutôt que noir */
export const INK = '#4a515b';
export const TEXT_INK = '#3d434b';
const SOFT = 0.9; // contours et flèches à peine transparents

/* ---------- Traits à main levée (4 mines) ---------- */
let grain = null;
function pencilPattern(ctx, color) {
  if (!grain) {
    grain = document.createElement('canvas');
    grain.width = grain.height = 96;
    const g = grain.getContext('2d');
    const d = g.createImageData(96, 96);
    for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = Math.random() < 0.55 ? 120 + Math.random() * 135 : 0;
    g.putImageData(d, 0, 0);
  }
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  g.drawImage(grain, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, 96, 96);
  return ctx.createPattern(c, 'repeat');
}
function strokePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 1) { ctx.lineTo(pts[0][0] + 0.01, pts[0][1]); return; }
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const l = pts[pts.length - 1];
  ctx.lineTo(l[0], l[1]);
}
export function drawStroke(ctx, o) {
  const pts = o.pts;
  if (!pts.length) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const pressure = pts.some((p) => p[2] !== 0.5);
  if (o.pen === 'fountain') {
    // plume biseautée : le trait est large ou fin selon la direction (bec à 40°)
    const a = (-40 * Math.PI) / 180;
    ctx.fillStyle = o.color;
    ctx.strokeStyle = o.color;
    ctx.lineWidth = Math.max(0.8, o.w * 0.12);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0, p0] = pts[i - 1];
      const [x1, y1, p1] = pts[i];
      const k0 = (o.w * (pressure ? 0.4 + p0 * 1.2 : 1)) / 2;
      const k1 = (o.w * (pressure ? 0.4 + p1 * 1.2 : 1)) / 2;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(x0 + nx * k0, y0 + ny * k0);
      ctx.lineTo(x1 + nx * k1, y1 + ny * k1);
      ctx.lineTo(x1 - nx * k1, y1 - ny * k1);
      ctx.lineTo(x0 - nx * k0, y0 - ny * k0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (pts.length === 1) { ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], o.w / 3, 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  if (o.pen === 'pencil') {
    // crayon papier : grain du papier, trait un peu plus fin
    ctx.strokeStyle = pencilPattern(ctx, o.color);
    ctx.lineWidth = Math.max(1, o.w * 0.9);
    strokePath(ctx, pts);
    ctx.stroke();
    ctx.globalAlpha *= 0.35;
    ctx.strokeStyle = o.color;
    ctx.lineWidth = Math.max(0.6, o.w * 0.35);
    strokePath(ctx, pts);
    ctx.stroke();
    return;
  }
  ctx.strokeStyle = o.color;
  if (o.pen === 'ballpoint' || pressure) {
    // stylo : trait fin, un peu plus maigre quand on va vite (ou selon la pression du stylet)
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0, p0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const speed = Math.hypot(x1 - x0, y1 - y0);
      const base = o.pen === 'ballpoint' ? o.w * 0.6 : o.w;
      ctx.lineWidth = Math.max(0.7, base * (pressure ? 0.3 + p0 * 1.4 : 1) * (o.pen === 'ballpoint' ? 1 - Math.min(0.35, speed / 80) : 1));
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    if (pts.length === 1) { ctx.lineWidth = o.w; strokePath(ctx, pts); ctx.stroke(); }
    return;
  }
  ctx.lineWidth = o.w;
  strokePath(ctx, pts);
  ctx.stroke();
}

/* ---------- Formes ---------- */
// Toutes les formes sont tracées dans un repère centré sur la forme (x = -w/2, y = -h/2), puis tournées.
export const SHAPE_KINDS = [
  ['process', 'Bloc'], ['terminal', 'Début / fin'], ['decision', 'Décision'], ['data', 'Données'],
  ['document', 'Document'], ['note', 'Note'], ['ellipse', 'Ellipse'], ['circle', 'Rond'],
  ['triangle', 'Triangle'], ['hexagon', 'Hexagone'],
  ['database', 'Base de données'], ['server', 'Serveur'], ['cloud', 'Nuage'], ['user', 'Utilisateur'],
  ['screen', 'Écran'], ['brace-l', 'Accolade gauche'], ['brace-r', 'Accolade droite'],
];
const SQUARE_KINDS = new Set(['circle', 'user', 'database', 'server']);
export const defaultSize = (kind) => (kind === 'circle' ? [80, 80] : kind === 'decision' ? [120, 80] : kind === 'database' || kind === 'server' ? [70, 90] : kind === 'user' ? [60, 80] : kind.startsWith('brace') ? [30, 120] : [140, 70]);
export const keepsRatio = (kind) => SQUARE_KINDS.has(kind) && kind === 'circle';

function shapePath(ctx, kind, w, h) {
  const x = -w / 2;
  const y = -h / 2;
  const r = Math.min(w, h);
  ctx.beginPath();
  switch (kind) {
    case 'terminal': roundRect(ctx, x, y, w, h, h / 2); break;
    case 'decision': poly(ctx, [[0, y], [x + w, 0], [0, y + h], [x, 0]]); break;
    case 'data': { const k = Math.min(w * 0.22, h * 0.6); poly(ctx, [[x + k, y], [x + w, y], [x + w - k, y + h], [x, y + h]]); break; }
    case 'document': {
      const wave = Math.min(h * 0.14, 14);
      ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - wave);
      ctx.bezierCurveTo(x + w * 0.75, y + h - wave * 2.6, x + w * 0.5, y + h + wave * 0.6, x + w * 0.25, y + h - wave * 0.4);
      ctx.quadraticCurveTo(x + w * 0.1, y + h - wave * 1.2, x, y + h - wave * 0.6);
      ctx.closePath();
      break;
    }
    case 'note': { const f = Math.min(r * 0.25, 18); poly(ctx, [[x, y], [x + w - f, y], [x + w, y + f], [x + w, y + h], [x, y + h]]); break; }
    case 'ellipse': case 'circle': ctx.ellipse(0, 0, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2); break;
    case 'triangle': poly(ctx, [[0, y], [x + w, y + h], [x, y + h]]); break;
    case 'hexagon': { const k = Math.min(w * 0.22, h * 0.5); poly(ctx, [[x + k, y], [x + w - k, y], [x + w, 0], [x + w - k, y + h], [x + k, y + h], [x, 0]]); break; }
    case 'database': {
      const e = Math.min(h * 0.14, w * 0.25);
      ctx.moveTo(x, y + e);
      ctx.ellipse(0, y + e, w / 2, e, 0, Math.PI, 0, false);
      ctx.lineTo(x + w, y + h - e);
      ctx.ellipse(0, y + h - e, w / 2, e, 0, 0, Math.PI, false);
      ctx.closePath();
      break;
    }
    case 'server': roundRect(ctx, x, y, w, h, Math.min(6, r * 0.1)); break;
    case 'cloud': {
      ctx.moveTo(x + w * 0.25, y + h * 0.85);
      ctx.bezierCurveTo(x - w * 0.02, y + h * 0.85, x - w * 0.02, y + h * 0.42, x + w * 0.22, y + h * 0.42);
      ctx.bezierCurveTo(x + w * 0.22, y + h * 0.08, x + w * 0.58, y + h * 0.02, x + w * 0.64, y + h * 0.3);
      ctx.bezierCurveTo(x + w * 0.74, y + h * 0.14, x + w * 0.98, y + h * 0.22, x + w * 0.9, y + h * 0.48);
      ctx.bezierCurveTo(x + w * 1.04, y + h * 0.56, x + w * 1.0, y + h * 0.86, x + w * 0.78, y + h * 0.85);
      ctx.closePath();
      break;
    }
    case 'user': {
      const hr = Math.min(w * 0.24, h * 0.2);
      ctx.moveTo(hr, y + hr);
      ctx.arc(0, y + hr, hr, 0, Math.PI * 2);
      ctx.moveTo(x, y + h);
      ctx.bezierCurveTo(x, y + hr * 2.4, x + w, y + hr * 2.4, x + w, y + h);
      ctx.closePath();
      break;
    }
    case 'screen': roundRect(ctx, x, y, w, h * 0.78, Math.min(6, r * 0.08)); break;
    case 'brace-l': case 'brace-r': {
      const s = kind === 'brace-l' ? 1 : -1;
      const ax = s > 0 ? x + w : x;
      const bx = s > 0 ? x : x + w;
      const mx = 0;
      const q = Math.min(h * 0.12, w * 0.9);
      ctx.moveTo(ax, y);
      ctx.quadraticCurveTo(mx, y, mx, y + q);
      ctx.lineTo(mx, -q);
      ctx.quadraticCurveTo(mx, 0, bx, 0);
      ctx.quadraticCurveTo(mx, 0, mx, q);
      ctx.lineTo(mx, y + h - q);
      ctx.quadraticCurveTo(mx, y + h, ax, y + h);
      break;
    }
    default: ctx.rect(x, y, w, h);
  }
}
function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function poly(ctx, pts) {
  ctx.moveTo(pts[0][0], pts[0][1]);
  pts.slice(1).forEach((p) => ctx.lineTo(p[0], p[1]));
  ctx.closePath();
}
/** Détails intérieurs (traits en plus du contour) */
function shapeDetails(ctx, kind, w, h) {
  const x = -w / 2;
  const y = -h / 2;
  ctx.beginPath();
  if (kind === 'database') {
    const e = Math.min(h * 0.14, w * 0.25);
    ctx.ellipse(0, y + e, w / 2, e, 0, 0, Math.PI, false);
  } else if (kind === 'server') {
    for (const k of [1 / 3, 2 / 3]) { ctx.moveTo(x, y + h * k); ctx.lineTo(x + w, y + h * k); }
    ctx.stroke();
    ctx.beginPath();
    for (const k of [1 / 6, 1 / 2, 5 / 6]) { ctx.moveTo(x + w * 0.78 + 2, y + h * k); ctx.arc(x + w * 0.78, y + h * k, 2, 0, Math.PI * 2); }
    ctx.fill();
    return;
  } else if (kind === 'note') {
    const f = Math.min(Math.min(w, h) * 0.25, 18);
    ctx.moveTo(x + w - f, y); ctx.lineTo(x + w - f, y + f); ctx.lineTo(x + w, y + f);
  } else if (kind === 'screen') {
    ctx.moveTo(0, y + h * 0.78); ctx.lineTo(0, y + h * 0.92);
    ctx.moveTo(-w * 0.22, y + h); ctx.lineTo(w * 0.22, y + h);
  } else return;
  ctx.stroke();
}
export const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
export const center = (o) => [o.x + o.w / 2, o.y + o.h / 2];
/** Point du monde -> repère de la forme (centré, sans rotation) */
export function toLocal(o, px, py) {
  const [cx, cy] = center(o);
  return rot(px - cx, py - cy, -(o.rot || 0));
}
export function toWorld(o, lx, ly) {
  const [cx, cy] = center(o);
  const [x, y] = rot(lx, ly, o.rot || 0);
  return [cx + x, cy + y];
}
/** Zone de texte intérieure (pour couper les lignes du libellé) */
export function labelBox(o) {
  const k = { decision: 0.6, ellipse: 0.72, circle: 0.7, triangle: 0.55, hexagon: 0.7, cloud: 0.62, data: 0.7 }[o.kind] || 0.86;
  if (o.kind === 'user' || o.kind === 'brace-l' || o.kind === 'brace-r' || o.kind === 'database' || o.kind === 'server' || o.kind === 'screen') return null; // texte à côté
  return o.w * k;
}
export function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      const tryLine = line + word;
      if (line && ctx.measureText(tryLine.trimEnd()).width > maxW) { out.push(line.trimEnd()); line = word.trimStart(); } else line = tryLine;
    }
    out.push(line.trimEnd());
  }
  return out;
}
export function drawShape(ctx, o) {
  const [cx, cy] = center(o);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(o.rot || 0);
  ctx.lineWidth = o.lw;
  ctx.strokeStyle = o.color;
  ctx.fillStyle = o.color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  shapePath(ctx, o.kind, o.w, o.h);
  const open = o.kind.startsWith('brace');
  if (!open) {
    // l'intérieur de la forme est « percé » : les flèches passent derrière sans se voir à travers,
    // et le fond reste transparent (le dessin prend la couleur de la page, quel que soit le thème)
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    if (o.fill) { ctx.globalAlpha *= 0.18; ctx.fillStyle = o.color; ctx.fill(); }
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha *= SOFT;
  ctx.stroke();
  shapeDetails(ctx, o.kind, o.w, o.h);
  ctx.restore();
  // texte dans la forme (ou à côté pour les icônes et les accolades)
  if (o.label) {
    const size = o.fs || 14;
    const lines = linesOf(o.lrich, o.label);
    const color = o.tcolor || TEXT_INK;
    const box = labelBox(o);
    if (box) {
      const dy = o.kind === 'document' ? -o.h * 0.05 : 0;
      const al = o.align || 'center';
      const half = Math.max(20, box - 10) / 2;
      drawRich(ctx, lines, { x: al === 'left' ? -half : al === 'right' ? half : 0, y: dy, size, color, maxW: Math.max(20, box - 10), align: al, valign: 'middle' });
    } else if (o.kind.startsWith('brace')) {
      const left = o.kind === 'brace-l';
      drawRich(ctx, lines, { x: left ? -o.w / 2 - 8 : o.w / 2 + 8, y: 0, size, color, maxW: 220, align: left ? 'right' : 'left', valign: 'middle' });
    } else drawRich(ctx, lines, { x: 0, y: o.h / 2 + 6, size, color, maxW: Math.max(60, o.w * 1.8), align: 'center', valign: 'top' });
  }
  ctx.restore();
}
/** Hauteur du texte placé sous une icône (base de données, serveur…) */
function belowLabelH(o, ctx) {
  if (!o.label || labelBox(o) || o.kind.startsWith('brace')) return 0;
  return richSize(ctx, linesOf(o.lrich, o.label), o.fs || 14, Math.max(60, o.w * 1.8)).h + 6;
}
/** Légende sous la forme : plus petite, grisée */
export function drawCaption(ctx, o) {
  if (!o.caption) return;
  const b = aabb(o);
  const fs = 12;
  ctx.save();
  ctx.font = `${fs}px ${FONT}`;
  ctx.fillStyle = '#6e7781';
  ctx.globalAlpha *= 0.85;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const extra = belowLabelH(o, ctx);
  ctx.font = `${fs}px ${FONT}`;
  wrap(ctx, o.caption, Math.max(80, b.w * 1.4)).forEach((l, i) => ctx.fillText(l, b.x + b.w / 2, b.y + b.h + 6 + extra + i * fs * 1.3));
  ctx.restore();
}
/** Boîte englobante (axes) d'une forme tournée */
export function aabb(o) {
  const pts = [[-o.w / 2, -o.h / 2], [o.w / 2, -o.h / 2], [o.w / 2, o.h / 2], [-o.w / 2, o.h / 2]].map(([x, y]) => toWorld(o, x, y));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/* ---------- Points de liaison et connecteurs ---------- */
export const SIDES = ['n', 'e', 's', 'w'];
const SIDE_VEC = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
/** Point de liaison d'une forme : position et direction vers l'extérieur */
export function port(o, side) {
  const [vx, vy] = SIDE_VEC[side];
  let lx = (vx * o.w) / 2;
  let ly = (vy * o.h) / 2;
  if (o.kind === 'brace-l' && side === 'w') lx = -o.w / 2 + 0;
  if (o.kind === 'screen' && side === 's') ly = o.h / 2;
  const [x, y] = toWorld(o, lx, ly);
  const [dx, dy] = rot(vx, vy, o.rot || 0);
  return { x, y, dx, dy };
}
export const OPPOSITE = { n: 's', s: 'n', e: 'w', w: 'e' };
/** Côté d'une forme le plus proche d'un point */
export function nearestSide(o, px, py) {
  let best = 'n';
  let d = Infinity;
  for (const s of SIDES) {
    const p = port(o, s);
    const dd = Math.hypot(p.x - px, p.y - py);
    if (dd < d) { d = dd; best = s; }
  }
  return best;
}
/** Points du connecteur (extrémités suivant les formes reliées) */
export function connPath(o, byId) {
  let a = { x: o.x1, y: o.y1, dx: 0, dy: 0 };
  let b = { x: o.x2, y: o.y2, dx: 0, dy: 0 };
  const fa = o.from && byId.get(o.from.id);
  const fb = o.to && byId.get(o.to.id);
  if (fa) a = port(fa, o.from.side);
  if (fb) b = port(fb, o.to.side);
  if (o.route !== 'ortho') return [[a.x, a.y], [b.x, b.y]];
  return orthoRoute(a, b);
}
/** Tracé à angles droits entre deux points (avec la direction de sortie de chaque forme) */
function orthoRoute(a, b) {
  const STUB = 16;
  const horiz = (d) => Math.abs(d.dx) > Math.abs(d.dy);
  const da = a.dx || a.dy ? a : { dx: Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? Math.sign(b.x - a.x) || 1 : 0, dy: Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? 0 : Math.sign(b.y - a.y) || 1 };
  const s1 = [a.x + da.dx * STUB, a.y + da.dy * STUB];
  const attachedB = !!(b.dx || b.dy);
  const s2 = attachedB ? [b.x + b.dx * STUB, b.y + b.dy * STUB] : [b.x, b.y];
  const pts = [[a.x, a.y], s1];
  const ha = horiz(da);
  const hb = attachedB ? horiz(b) : !ha;
  if (ha && hb) { const mx = (s1[0] + s2[0]) / 2; pts.push([mx, s1[1]], [mx, s2[1]]); } else if (!ha && !hb) { const my = (s1[1] + s2[1]) / 2; pts.push([s1[0], my], [s2[0], my]); } else if (ha) pts.push([s2[0], s1[1]]);
  else pts.push([s1[0], s2[1]]);
  pts.push(s2);
  if (attachedB) pts.push([b.x, b.y]);
  // supprime les points inutiles (alignés ou confondus)
  const out = [];
  for (const p of pts) {
    const l = out[out.length - 1];
    if (l && Math.abs(l[0] - p[0]) < 0.5 && Math.abs(l[1] - p[1]) < 0.5) continue;
    out.push(p);
  }
  for (let i = out.length - 2; i > 0; i--) {
    const [p, q, r] = [out[i - 1], out[i], out[i + 1]];
    if ((Math.abs(p[0] - q[0]) < 0.5 && Math.abs(q[0] - r[0]) < 0.5) || (Math.abs(p[1] - q[1]) < 0.5 && Math.abs(q[1] - r[1]) < 0.5)) out.splice(i, 1);
  }
  return out;
}
function arrowHead(ctx, x, y, fromX, fromY, size) {
  const a = Math.atan2(y - fromY, x - fromX);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * Math.cos(a - 0.4), y - size * Math.sin(a - 0.4));
  ctx.lineTo(x - size * Math.cos(a + 0.4), y - size * Math.sin(a + 0.4));
  ctx.closePath();
  ctx.fill();
}
export function drawConn(ctx, o, byId) {
  const pts = connPath(o, byId);
  ctx.strokeStyle = o.color;
  ctx.fillStyle = o.color;
  ctx.lineWidth = o.lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha *= SOFT;
  const n = pts.length;
  const segLen = (i, j) => Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) || 1;
  const headEnd = o.kind !== 'line';
  const headStart = o.kind === 'double';
  const size = Math.min(Math.max(8, o.lw * 4.2), segLen(n - 1, n - 2) * 0.9, headStart ? segLen(0, 1) * 0.9 : Infinity);
  // le trait s'arrête sous la pointe pour qu'elle reste nette
  const cut = (p, q, d) => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [p[0] + ((q[0] - p[0]) * d) / l, p[1] + ((q[1] - p[1]) * d) / l]; };
  const line = pts.map((p) => [...p]);
  if (headEnd) line[n - 1] = cut(line[n - 1], line[n - 2], size * 0.7);
  if (headStart) line[0] = cut(line[0], line[1], size * 0.7);
  ctx.setLineDash(o.kind === 'dashed' ? [o.lw * 3, o.lw * 2.5] : []);
  ctx.beginPath();
  ctx.moveTo(line[0][0], line[0][1]);
  line.slice(1).forEach((p) => ctx.lineTo(p[0], p[1]));
  ctx.stroke();
  ctx.setLineDash([]);
  if (headEnd) arrowHead(ctx, pts[n - 1][0], pts[n - 1][1], pts[n - 2][0], pts[n - 2][1], size);
  if (headStart) arrowHead(ctx, pts[0][0], pts[0][1], pts[1][0], pts[1][1], size);
}

/* ---------- Textes libres ---------- */
export function measureText(ctx, o) {
  const s = richSize(ctx, linesOf(o.rich, o.text), o.size);
  return { w: Math.max(10, s.w), h: s.h };
}
function drawText(ctx, o) {
  const al = o.align || 'left';
  const w = al === 'left' ? 0 : measureText(ctx, o).w;
  drawRich(ctx, linesOf(o.rich, o.text), { x: al === 'center' ? o.x + w / 2 : al === 'right' ? o.x + w : o.x, y: o.y, size: o.size, color: o.color, align: al });
}

/* ---------- Un élément, puis toute la page ---------- */
let tmp = null;
export function drawObj(ctx, o, byId) {
  const alpha = o.a ?? 1;
  if (o.t === 's' && alpha < 1) {
    // l'intensité s'applique au trait entier (pas d'accumulation sur les croisements)
    const c = ctx.canvas;
    if (!tmp || tmp.width !== c.width || tmp.height !== c.height) { tmp = document.createElement('canvas'); tmp.width = c.width; tmp.height = c.height; }
    const g = tmp.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, tmp.width, tmp.height);
    g.save();
    g.globalAlpha = 1;
    g.setTransform(ctx.getTransform());
    drawStroke(g, o);
    g.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  if (o.t === 's') drawStroke(ctx, o);
  else if (o.t === 'sh') { drawShape(ctx, o); drawCaption(ctx, o); } else if (o.t === 'c') drawConn(ctx, o, byId);
  else if (o.t === 'tx') drawText(ctx, o);
  ctx.restore();
}
/** Les connecteurs sont toujours dessinés en premier : ils restent derrière les formes */
export function drawAll(ctx, objs, skip = -1) {
  const byId = new Map(objs.filter((o) => o.id).map((o) => [o.id, o]));
  objs.forEach((o, i) => { if (o.t === 'c' && i !== skip) drawObj(ctx, o, byId); });
  objs.forEach((o, i) => { if (o.t !== 'c' && i !== skip) drawObj(ctx, o, byId); });
}
export const mapById = (objs) => new Map(objs.filter((o) => o.id).map((o) => [o.id, o]));

/* ---------- Boîtes, sélection ---------- */
export function bounds(o, ctx, byId) {
  if (o.t === 's') {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const [x, y] of o.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const m = o.w / 2 + 1;
    return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
  }
  if (o.t === 'sh') {
    const b = aabb(o);
    const m = o.lw / 2 + 1;
    let extraW = 0;
    let extraH = 0;
    extraH += belowLabelH(o, ctx);
    if (o.label && o.kind.startsWith('brace')) extraW += 160;
    if (o.caption) extraH += 34;
    const x = o.kind === 'brace-l' ? b.x - extraW : b.x;
    return { x: x - m, y: b.y - m, w: b.w + extraW + 2 * m, h: b.h + extraH + 2 * m };
  }
  if (o.t === 'c') {
    const pts = connPath(o, byId);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const m = Math.max(o.lw, 12);
    return { x: Math.min(...xs) - m, y: Math.min(...ys) - m, w: Math.max(...xs) - Math.min(...xs) + 2 * m, h: Math.max(...ys) - Math.min(...ys) + 2 * m };
  }
  const s = measureText(ctx, o);
  return { x: o.x - 2, y: o.y - 2, w: s.w + 4, h: s.h + 4 };
}
export const distSeg = (px, py, [ax, ay], [bx, by]) => {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy || 1;
  const k = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l));
  return Math.hypot(px - ax - k * dx, py - ay - k * dy);
};
export function hit(o, x, y, ctx, tol, byId) {
  if (o.t === 's') {
    const r = o.w / 2 + tol;
    for (let i = 0; i < o.pts.length; i++) {
      if (i && distSeg(x, y, o.pts[i - 1], o.pts[i]) <= r) return true;
      if (Math.hypot(o.pts[i][0] - x, o.pts[i][1] - y) <= r) return true;
    }
    return false;
  }
  if (o.t === 'c') {
    const pts = connPath(o, byId);
    for (let i = 1; i < pts.length; i++) if (distSeg(x, y, pts[i - 1], pts[i]) <= o.lw / 2 + tol) return true;
    return false;
  }
  if (o.t === 'sh') {
    const [lx, ly] = toLocal(o, x, y);
    return Math.abs(lx) <= o.w / 2 + tol && Math.abs(ly) <= o.h / 2 + tol;
  }
  const b = bounds(o, ctx, byId);
  return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol;
}
/** Déplace ou redimensionne un trait ou un texte libre pour qu'il tienne dans le cadre « to » */
export function transform(o, from, to) {
  const sx = from.w ? to.w / from.w : 1;
  const sy = from.h ? to.h / from.h : 1;
  const X = (x) => to.x + (x - from.x) * sx;
  const Y = (y) => to.y + (y - from.y) * sy;
  if (o.t === 's') return { ...o, pts: o.pts.map(([x, y, p]) => [X(x), Y(y), p]) };
  if (o.t === 'c') return { ...o, x1: X(o.x1), y1: Y(o.y1), x2: X(o.x2), y2: Y(o.y2) };
  if (o.t === 'sh') return { ...o, x: o.x + (to.x - from.x), y: o.y + (to.y - from.y) };
  return { ...o, x: X(o.x), y: Y(o.y), size: Math.max(8, Math.round(o.size * Math.min(sx, sy) * 10) / 10 || o.size) };
}
export const snap = (v, on) => (on ? Math.round(v / GRID) * GRID : v);
