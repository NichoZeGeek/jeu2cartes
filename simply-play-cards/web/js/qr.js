// Repris de Cuenta mi ! (js/qr.js).
// Générateur de QR code (mode octets, correction M, versions 1 à 10 : jusqu'à ~210 caractères), sans dépendance.
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLK = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
const rsDiv = n => { const r = new Array(n).fill(0); r[n - 1] = 1; let root = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = mul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = mul(root, 2); } return r; };
const rsRem = (data, div) => { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; };
const raw = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const a = Math.floor(v / 7) + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; } return r; };
const bit = (x, i) => ((x >>> i) & 1) !== 0;
export function qrMatrix(text) {
  const utf = [...new TextEncoder().encode(text)];
  let ver = 1; for (; ver <= 10; ver++) { const cap = Math.floor(raw(ver) / 8) - ECC[ver] * BLK[ver]; if (4 + (ver < 10 ? 8 : 16) + utf.length * 8 <= cap * 8) break; }
  if (ver > 10) throw new Error('qr_too_long');
  const cap = Math.floor(raw(ver) / 8) - ECC[ver] * BLK[ver], bits = [];
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(utf.length, ver < 10 ? 8 : 16); utf.forEach(b => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < cap; pad ^= 0xec ^ 0x11) data.push(pad);
  // blocs + correction d'erreurs, entrelacés
  const nb = BLK[ver], ec = ECC[ver], rawCw = Math.floor(raw(ver) / 8), nShort = nb - (rawCw % nb), shortLen = Math.floor(rawCw / nb), div = rsDiv(ec), blocks = []; let k = 0;
  for (let i = 0; i < nb; i++) { const d = data.slice(k, k + shortLen - ec + (i < nShort ? 0 : 1)); k += d.length; const e = rsRem(d, div); if (i < nShort) d.push(0); blocks.push(d.concat(e)); }
  const out = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ec || j >= nShort) out.push(b[i]); });
  const size = ver * 4 + 17, M = Array.from({ length: size }, () => new Array(size).fill(false)), F = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
  for (let i = 0; i < size; i++) { fn(6, i, i % 2 === 0); fn(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < size && y >= 0 && y < size) fn(x, y, d !== 2 && d !== 4); } };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const na = ver === 1 ? 0 : Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2, pos = [6]; for (let p = size - 7; pos.length < na; p -= step) pos.splice(1, 0, p);
  for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) { if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fn(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
  const fmt = mask => { // correction M = 0
    const d = mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) fn(8, i, bit(b, i)); fn(8, 7, bit(b, 6)); fn(8, 8, bit(b, 7)); fn(7, 8, bit(b, 8)); for (let i = 9; i < 15; i++) fn(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) fn(size - 1 - i, 8, bit(b, i)); for (let i = 8; i < 15; i++) fn(8, size - 15 + i, bit(b, i)); fn(8, size - 8, true); };
  fmt(0);
  if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (ver << 12) | r; for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), c = Math.floor(i / 3); fn(a, c, bit(b, i)); fn(c, a, bit(b, i)); } }
  let n = 0; for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - v : v; if (!F[y][x] && n < out.length * 8) { M[y][x] = bit(out[n >>> 3], 7 - (n & 7)); n++; } } }
  const MK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const pen = G => { let p = 0, dark = 0; for (let t = 0; t < 2; t++) for (let a = 0; a < size; a++) { let run = 1; for (let b = 1; b < size; b++) { const c = t ? G[b][a] : G[a][b], d = t ? G[b - 1][a] : G[a][b - 1]; if (c === d) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (G[y][x]) dark++; if (x && y && G[y][x] === G[y][x - 1] && G[y][x] === G[y - 1][x] && G[y][x] === G[y - 1][x - 1]) p += 3; }
    return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10; };
  let best = 0, bestP = Infinity, bestG = null;
  for (let m = 0; m < 8; m++) { const G = M.map((row, y) => row.map((v, x) => (!F[y][x] && MK[m](x, y)) ? !v : v)); const p = pen(G); if (p < bestP) { bestP = p; best = m; bestG = G; } }
  const R = bestG; // les bits de format dépendent du masque retenu
  const fm = mask => { let r = mask; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((mask << 10) | r) ^ 0x5412, s = (x, y, d) => { R[y][x] = d; };
    for (let i = 0; i <= 5; i++) s(8, i, bit(b, i)); s(8, 7, bit(b, 6)); s(8, 8, bit(b, 7)); s(7, 8, bit(b, 8)); for (let i = 9; i < 15; i++) s(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) s(size - 1 - i, 8, bit(b, i)); for (let i = 8; i < 15; i++) s(8, size - 15 + i, bit(b, i)); s(8, size - 8, true); };
  fm(best);
  return R;
}
// SVG du QR code (zone de silence de 4 modules), `fg` couleur des modules
export function qrSvg(text, px = 220, fg = '#14301f', label = 'QR code') {
  const m = qrMatrix(text), n = m.length; let d = '';
  m.forEach((row, y) => { let x = 0; while (x < n) { if (row[x]) { let w = 1; while (x + w < n && row[x + w]) w++; d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`; x += w; } else x++; } });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="${label}"><rect width="${n + 8}" height="${n + 8}" fill="#fff"/><path d="${d}" fill="${fg}"/></svg>`;
}

// QR dessiné directement sur un canvas (fond blanc, marge de 4 modules) : sert à l'enregistrement en image PNG
export function qrCanvas(text, px = 1000, fg = '#14301f') {
  const m = qrMatrix(text), n = m.length, q = 4, k = Math.floor(px / (n + 2 * q)), size = k * (n + 2 * q), c = document.createElement('canvas');
  c.width = c.height = size; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = fg;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) g.fillRect((x + q) * k, (y + q) * k, k, k);
  return c;
}
