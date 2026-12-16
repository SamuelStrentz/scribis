// Texte mis en forme du dessin (zones de texte et texte des formes) : gras, italique, souligné, barré,
// code, couleur, surlignage, relief, flou. Le texte est une liste de lignes, chaque ligne une liste de morceaux
// { text, b, i, u, s, code, color, hl, relief, flou }. Il est édité dans un bloc modifiable et tracé sur le canevas.
export const FONT = "'Inter Variable', 'Segoe UI', sans-serif";
export const MONO = "'JetBrains Mono Variable', Consolas, monospace";
export const STYLE_KEYS = ['b', 'i', 'u', 's', 'code', 'color', 'hl', 'relief', 'flou'];

const styleOf = (r) => { const o = {}; for (const k of STYLE_KEYS) if (r[k]) o[k] = r[k]; return o; };
const sameStyle = (a, b) => STYLE_KEYS.every((k) => (a[k] || null) === (b[k] || null));

/** Texte simple -> lignes de morceaux sans mise en forme */
export const plainRich = (text) => String(text || '').split('\n').map((l) => [{ text: l }]);
export const richText = (lines) => lines.map((l) => l.map((r) => r.text).join('')).join('\n');
export const hasStyle = (lines) => lines.some((l) => l.some((r) => STYLE_KEYS.some((k) => r[k])));
/** Lignes d'un élément : sa mise en forme si elle existe, sinon son texte simple */
export const linesOf = (rich, text) => (Array.isArray(rich) && rich.length ? rich : plainRich(text));

export function normalize(lines) {
  return lines.map((l) => {
    const out = [];
    for (const r of l) {
      if (!r.text) continue;
      const last = out[out.length - 1];
      if (last && sameStyle(last, r)) last.text += r.text;
      else out.push({ ...styleOf(r), text: r.text });
    }
    return out.length ? out : [{ text: '' }];
  });
}

/** Découpe aux positions de caractères (les sauts de ligne comptent pour un caractère) */
function splitAt(lines, pos) {
  let at = 0;
  for (const l of lines) {
    for (let k = 0; k < l.length; k++) {
      const r = l[k];
      if (pos > at && pos < at + r.text.length) {
        const cut = pos - at;
        l.splice(k, 1, { ...r, text: r.text.slice(0, cut) }, { ...r, text: r.text.slice(cut) });
        return;
      }
      at += r.text.length;
    }
    at += 1;
  }
}
function eachInRange(lines, from, to, fn) {
  let at = 0;
  for (const l of lines) {
    for (const r of l) {
      const end = at + r.text.length;
      if (r.text && at >= from && end <= to) fn(r);
      at = end;
    }
    at += 1;
  }
}
/** État de la mise en forme dans la plage (pour allumer les boutons) */
export function styleAt(lines, from, to) {
  const all = from === to ? [0, richText(lines).length] : [from, to];
  const st = {};
  let n = 0;
  eachInRange(lines, all[0], all[1], (r) => {
    n++;
    for (const k of STYLE_KEYS) {
      if (n === 1) st[k] = r[k] || null;
      else if ((st[k] || null) !== (r[k] || null)) st[k] = null;
    }
  });
  return st;
}
/** Applique un style à la plage (toute la zone si la plage est vide). value undefined : bascule. */
export function applyStyle(lines, from, to, key, value) {
  const copy = lines.map((l) => l.map((r) => ({ ...r })));
  if (from === to) { from = 0; to = richText(copy).length; }
  splitAt(copy, from);
  splitAt(copy, to);
  if (value === undefined) {
    let all = true;
    eachInRange(copy, from, to, (r) => { if (!r[key]) all = false; });
    value = !all;
  }
  eachInRange(copy, from, to, (r) => { if (value) r[key] = value; else delete r[key]; });
  return normalize(copy);
}
export function clearStyles(lines, from, to) {
  let out = lines;
  for (const k of STYLE_KEYS) out = applyStyle(out, from, to, k, null);
  return out;
}

/* ---------- Édition dans un bloc modifiable ---------- */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function cssOf(r) {
  const css = [];
  if (r.b) css.push('font-weight:650');
  if (r.i) css.push('font-style:italic');
  const deco = [r.u && 'underline', r.s && 'line-through'].filter(Boolean);
  if (deco.length) css.push(`text-decoration:${deco.join(' ')}`);
  if (r.code) css.push(`font-family:${MONO.replace(/"/g, "'")};font-size:0.9em;background:rgba(127,127,127,.13);border-radius:3px`);
  if (r.color) css.push(`color:${r.color}`);
  if (r.hl) css.push(`background:${r.hl}`);
  if (r.relief) css.push('text-shadow:1px 1px 0 rgba(0,0,0,.1),2px 3px 5px rgba(0,0,0,.32)');
  if (r.flou) css.push('filter:blur(2px)');
  return css.join(';');
}
export function toHtml(lines) {
  return lines.map((l) => `<div>${l.map((r) => (r.text ? `<span data-s="${esc(JSON.stringify(styleOf(r)))}" style="${cssOf(r)}">${esc(r.text)}</span>` : '')).join('') || '<br>'}</div>`).join('');
}
/** Bloc modifiable -> lignes (chaque morceau garde le style de la balise qui l'entoure) */
export function fromDom(root) {
  const lines = [];
  let cur = null;
  const ensure = () => { if (!cur) { cur = []; lines.push(cur); } return cur; };
  const isBlock = (el) => el.tagName === 'DIV' || el.tagName === 'P';
  const walk = (node, style) => {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { if (c.nodeValue) ensure().push({ ...style, text: c.nodeValue.replace(/\u00a0/g, ' ') }); continue; }
      if (c.nodeType !== 1) continue;
      if (c.tagName === 'BR') {
        // un <br> en fin de ligne ne fait que garder la ligne ouverte
        const last = !c.nextSibling && node !== root && isBlock(node);
        ensure();
        if (!last) cur = null;
        continue;
      }
      let s = style;
      if (c.dataset && c.dataset.s) { try { s = { ...style, ...JSON.parse(c.dataset.s) }; } catch { /* style illisible */ } }
      if (isBlock(c)) { cur = null; ensure(); walk(c, s); cur = null; } else walk(c, s);
    }
  };
  walk(root, {});
  return normalize(lines.length ? lines : [[]]);
}
/** Position du curseur en caractères (sauts de ligne compris) */
export function getOffsets(root) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !root.contains(sel.anchorNode)) return null;
  const off = (node, o) => {
    const r = document.createRange();
    r.selectNodeContents(root);
    r.setEnd(node, o);
    return rangeLen(root, r);
  };
  const a = off(sel.anchorNode, sel.anchorOffset);
  const f = off(sel.focusNode, sel.focusOffset);
  return [Math.min(a, f), Math.max(a, f)];
}
function rangeLen(root, range) {
  // texte de la plage, avec un saut de ligne entre deux lignes (div)
  const frag = range.cloneContents();
  const tmp = document.createElement('div');
  tmp.appendChild(frag);
  return richText(fromDom(tmp)).length;
}
export function setOffsets(root, from, to) {
  const find = (pos) => {
    let at = 0;
    const divs = [...root.children];
    for (let li = 0; li < divs.length; li++) {
      const walker = document.createTreeWalker(divs[li], NodeFilter.SHOW_TEXT);
      let n;
      let last = null;
      while ((n = walker.nextNode())) {
        last = n;
        if (pos <= at + n.nodeValue.length) return [n, pos - at];
        at += n.nodeValue.length;
      }
      if (pos <= at) return last ? [last, last.nodeValue.length] : [divs[li], 0];
      at += 1;
    }
    return [root, root.childNodes.length];
  };
  const [a, ao] = find(from);
  const [b, bo] = find(to);
  const r = document.createRange();
  r.setStart(a, ao);
  r.setEnd(b, bo);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

/* ---------- Tracé sur le canevas ---------- */
const fontOf = (r, size) => `${r.i ? 'italic ' : ''}${r.b ? 650 : 400} ${r.code ? size * 0.9 : size}px ${r.code ? MONO : FONT}`;
/** Coupe les lignes à la largeur voulue (mot par mot, en gardant les styles) */
export function layout(ctx, lines, size, maxW = Infinity) {
  const out = [];
  for (const l of lines) {
    let row = [];
    let w = 0;
    const tokens = [];
    for (const r of l) for (const part of r.text.split(/(\s+)/)) if (part) tokens.push({ r, text: part });
    for (const tk of tokens) {
      ctx.font = fontOf(tk.r, size);
      const tw = ctx.measureText(tk.text).width;
      const space = /^\s+$/.test(tk.text);
      if (row.length && !space && w + tw > maxW) {
        while (row.length && /^\s+$/.test(row[row.length - 1].text)) w -= row.pop().w;
        out.push({ items: row, w });
        row = [];
        w = 0;
      }
      if (space && !row.length) continue;
      row.push({ r: tk.r, text: tk.text, w: tw });
      w += tw;
    }
    while (row.length && /^\s+$/.test(row[row.length - 1].text)) w -= row.pop().w;
    out.push({ items: row, w });
  }
  return out;
}
export function richSize(ctx, lines, size, maxW = Infinity) {
  const rows = layout(ctx, lines, size, maxW);
  return { w: Math.max(0, ...rows.map((r) => r.w)), h: rows.length * size * 1.3, rows };
}
/**
 * Trace le texte. x, y : point d'ancrage ; align : left | center | right (x = bord gauche, centre ou bord droit) ;
 * valign : top | middle (y = haut ou milieu du bloc).
 */
export function drawRich(ctx, lines, { x, y, size, color, maxW = Infinity, align = 'left', valign = 'top' }) {
  const lh = size * 1.3;
  const rows = layout(ctx, lines, size, maxW);
  let top = valign === 'middle' ? y - (rows.length * lh) / 2 : y;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (const row of rows) {
    let cx = align === 'center' ? x - row.w / 2 : align === 'right' ? x - row.w : x;
    const mid = top + lh / 2;
    for (const it of row.items) {
      const r = it.r;
      ctx.font = fontOf(r, size);
      if (r.hl || r.code) {
        ctx.save();
        ctx.globalAlpha *= r.hl ? 0.85 : 0.5;
        ctx.fillStyle = r.hl || 'rgba(127,127,127,0.25)';
        ctx.fillRect(cx - 1, mid - size * 0.62, it.w + 2, size * 1.24);
        ctx.restore();
      }
      ctx.save();
      ctx.fillStyle = r.color || color;
      if (r.relief) { ctx.shadowColor = 'rgba(0,0,0,0.32)'; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 3; ctx.shadowBlur = 5; }
      if (r.flou) ctx.filter = 'blur(2.5px)';
      ctx.fillText(it.text, cx, mid);
      ctx.restore();
      if (r.u || r.s) {
        ctx.save();
        ctx.strokeStyle = r.color || color;
        ctx.lineWidth = Math.max(1, size / 16);
        ctx.beginPath();
        if (r.u) { ctx.moveTo(cx, mid + size * 0.55); ctx.lineTo(cx + it.w, mid + size * 0.55); }
        if (r.s) { ctx.moveTo(cx, mid + size * 0.02); ctx.lineTo(cx + it.w, mid + size * 0.02); }
        ctx.stroke();
        ctx.restore();
      }
      cx += it.w;
    }
    top += lh;
  }
  ctx.restore();
  return rows.length * lh;
}
