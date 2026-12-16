// Le dessin modifiable voyage dans l'image elle-même : ses éléments sont rangés dans un bloc texte du PNG
// (« scribis-dessin »), invisible pour les autres logiciels. Rien à côté du fichier, ça marche aussi dans le coffre.
const KEY = 'scribis-dessin';
let table = null;
function crc32(bytes) {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
function b64(str) {
  const bytes = new TextEncoder().encode(str);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s) {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(u);
}

/** Ajoute les données du dessin au PNG (juste avant la fin du fichier). */
export async function embed(blob, data) {
  const png = new Uint8Array(await blob.arrayBuffer());
  const text = new TextEncoder().encode(`${KEY}\0${b64(JSON.stringify(data))}`);
  const chunk = new Uint8Array(12 + text.length);
  const len = text.length;
  chunk.set([len >>> 24, (len >>> 16) & 255, (len >>> 8) & 255, len & 255], 0);
  chunk.set([116, 69, 88, 116], 4); // tEXt
  chunk.set(text, 8);
  const crc = crc32(chunk.subarray(4, 8 + len));
  chunk.set([crc >>> 24, (crc >>> 16) & 255, (crc >>> 8) & 255, crc & 255], 8 + len);
  const iend = png.length - 12; // le bloc IEND fait toujours 12 octets
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, iend), 0);
  out.set(chunk, iend);
  out.set(png.subarray(iend), iend + chunk.length);
  return new Blob([out], { type: 'image/png' });
}

/** Relit les données du dessin d'un PNG ; null si l'image n'est pas un dessin de Scribis. */
export function extract(buffer) {
  const b = new Uint8Array(buffer);
  if (b.length < 20 || b[1] !== 80 || b[2] !== 78 || b[3] !== 71) return null;
  let i = 8;
  while (i + 12 <= b.length) {
    const len = u32(b, i);
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    if (type === 'tEXt') {
      const body = b.subarray(i + 8, i + 8 + len);
      const z = body.indexOf(0);
      if (z > 0 && new TextDecoder().decode(body.subarray(0, z)) === KEY) {
        try { return JSON.parse(unb64(new TextDecoder().decode(body.subarray(z + 1)))); } catch { return null; }
      }
    }
    if (type === 'IEND') break;
    i += 12 + len;
  }
  return null;
}
