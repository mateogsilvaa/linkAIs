// Código QR (modo bytes, corrección M, versiones 1 a 9): basta para un enlace y no hace falta ninguna librería.
const EC = [10, 16, 26, 18, 24, 16, 18, 22, 22];
const BLOCKS = [[16], [28], [44], [32, 32], [43, 43], [27, 27, 27, 27], [31, 31, 31, 31], [38, 38, 39, 39], [36, 36, 36, 37, 37]];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x & 128 ? (x << 1) ^ 285 : x << 1; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function remainder(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) { const next = [...g, 0]; g.forEach((c, j) => { next[j + 1] ^= mul(c, EXP[i]); }); g = next; }
  const r = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((c, j) => { r[i + j] ^= mul(c, f); }); }
  return r.slice(data.length);
}
const bch = (v, poly, bits) => { let r = v << bits; const top = 31 - Math.clz32(poly); for (let i = 31 - Math.clz32(r || 1); i >= top; i--) if (r >> i & 1) r ^= poly << (i - top); return (v << bits) | r; };
const MASKS = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2];

function penalty(m) {
  const n = m.length; let p = 0, dark = 0;
  const line = (at) => {
    let run = 1, s = '';
    for (let i = 0; i < n; i++) { s += at(i); if (i && at(i) === at(i - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; }
    for (const x of ['10111010000', '00001011101']) for (let i = s.indexOf(x); i >= 0; i = s.indexOf(x, i + 1)) p += 40;
  };
  for (let i = 0; i < n; i++) { line((j) => m[i][j]); line((j) => m[j][i]); }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { dark += m[r][c]; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3; }
  return p + Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5) * 10;
}

/** Devuelve las filas del código: 1 es oscuro. */
export function qr(text, forced) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = BLOCKS.findIndex((b) => b.reduce((a, x) => a + x, 0) >= bytes.length + 2) + 1;
  if (!v) throw new Error('Demasiado largo para un código QR.');
  const blocks = BLOCKS[v - 1], total = blocks.reduce((a, x) => a + x, 0);
  let bits = `0100${bytes.length.toString(2).padStart(8, '0')}${bytes.map((b) => b.toString(2).padStart(8, '0')).join('')}`;
  bits += '0'.repeat(Math.min(4, total * 8 - bits.length)); bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < total; i++) data.push(i % 2 ? 17 : 236);
  let from = 0;
  const parts = blocks.map((n) => data.slice(from, from += n)), ecs = parts.map((p) => remainder(p, EC[v - 1])), stream = [];
  for (let i = 0; i < Math.max(...blocks); i++) for (const p of parts) if (i < p.length) stream.push(p[i]);
  for (let i = 0; i < EC[v - 1]; i++) for (const e of ecs) stream.push(e[i]);

  const n = 17 + 4 * v, m = Array.from({ length: n }, () => Array(n).fill(null));
  const finder = (r0, c0) => { for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) if (m[r0 + r]?.[c0 + c] !== undefined) { const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); m[r0 + r][c0 + c] = Number(d !== 2 && d < 4); } };
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
  for (const r of ALIGN[v - 1]) for (const c of ALIGN[v - 1]) if (m[r][c] === null) for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) m[r + i][c + j] = Number(Math.max(Math.abs(i), Math.abs(j)) !== 1);
  for (let i = 8; i < n - 8; i++) m[6][i] = m[i][6] = Number(i % 2 === 0);
  if (v > 6) { const info = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const b = info >> i & 1, r = Math.floor(i / 3), c = i % 3 + n - 11; m[r][c] = m[c][r] = b; } }
  const format = (g, mask) => {
    const f = bch(mask, 0x537, 10) ^ 0x5412; // Corrección M = 00
    for (let i = 0; i < 15; i++) {
      const b = f >> i & 1;
      g[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = b;
      g[8][i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i] = b;
    }
    g[n - 8][8] = 1;
  };
  format(m, 0);
  const path = [];
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < n; i++) for (const x of [c, c - 1]) { const r = up ? n - 1 - i : i; if (m[r][x] === null) path.push([r, x]); } }
  const draw = (mask) => {
    const g = m.map((r) => [...r]);
    path.forEach(([r, c], i) => { g[r][c] = ((stream[i >> 3] ?? 0) >> (7 - i % 8) & 1) ^ Number(MASKS[mask](r, c) === 0); });
    format(g, mask);
    return g;
  };
  if (forced !== undefined) return draw(forced);
  return [0, 1, 2, 3, 4, 5, 6, 7].map(draw).map((g) => [penalty(g), g]).sort((a, b) => a[0] - b[0])[0][1];
}
/** Trazo SVG del código, con su margen de cuatro módulos. */
export const qrPath = (rows) => rows.map((r, y) => r.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('');
