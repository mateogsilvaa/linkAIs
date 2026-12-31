// Piezas de la terminal: colores, medidas, texto con formato, la zona viva de abajo y la caja de escribir.
import { stripVTControlCharacters as plain } from 'node:util';
export { plain };

let color = true;
export const setColor = (on) => { color = on; };
const code = (open, close) => (s) => (color ? `\x1b[${open}m${s}\x1b[${close}m` : String(s));
const rgb = (r, g, b) => code(`38;2;${r};${g};${b}`, 39);
export const claude = rgb(236, 90, 52), codex = rgb(77, 124, 255), local = rgb(201, 138, 0), good = rgb(43, 182, 115), bad = rgb(229, 64, 90), mute = rgb(140, 137, 150), line = rgb(96, 94, 108);
export const bold = code(1, 22);
export const NAMES = { claude: 'Claude', codex: 'Codex', local: 'IA local', user: 'Tú', system: 'LinkAIs' };
export const tint = (who) => ({ claude, codex, local, user: bold }[who] ?? mute);

/* ---------- Medidas ---------- */
const FLAG = /[\u{1f1e6}-\u{1f1ff}]/u, WIDE = /\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u, ZERO = /[\p{Mn}\p{Me}\u200b-\u200d\ufe0f]/u;
const cell = (ch) => (ZERO.test(ch) ? 0 : FLAG.test(ch) ? 1 : WIDE.test(ch) ? 2 : 1);
export const width = (s) => { let n = 0; for (const ch of plain(String(s))) n += cell(ch); return n; };
/** Recorta texto sin formato para que quepa. */
export function fit(s, n) {
  if (width(s) <= n) return s;
  let out = '', w = 0;
  for (const ch of s) { if (w + cell(ch) > n - 1) break; out += ch; w += cell(ch); }
  return `${out.trimEnd()}…`;
}
export const pad = (s, n) => s + ' '.repeat(Math.max(0, n - width(s)));
/** Parte en renglones sin cortar palabras. Si un color queda abierto al final de uno, sigue en el siguiente. */
export function wrap(text, n) {
  const out = [];
  let open = [];
  const push = (l) => {
    const start = open.join('');
    for (const [m, c] of l.matchAll(/\x1b\[([\d;]*)m/g)) { if (c === '39') open = open.filter((x) => !x.includes('[38')); else if (c === '22') open = open.filter((x) => x !== '\x1b[1m'); else open.push(m); }
    out.push(start + l + (open.length ? '\x1b[0m' : ''));
  };
  for (const row of String(text ?? '').replace(/\r/g, '').split('\n')) {
    // `some`: ya hay algo en el renglón, aunque sea la sangría.
    let cur = '', w = 0, some = false;
    const inked = () => plain(cur).trim() !== '', codes = () => (cur.match(/\x1b\[[\d;]*m/g) ?? []).join('');
    for (let word of row.split(' ')) {
      let ww = width(word);
      while (ww > n) {
        if (inked()) { push(cur); cur = ''; } else word = codes() + word;
        cur = ''; w = 0; some = false;
        let k = 0, i = 0;
        for (const [part] of word.matchAll(/\x1b\[[\d;]*m|./gsu)) { const c = part.startsWith('\x1b') ? 0 : cell(part); if (k + c > n) break; k += c; i += part.length; }
        push(word.slice(0, i)); word = word.slice(i); ww = width(word);
      }
      if (some && w + 1 + ww > n) { if (inked()) { push(cur); cur = word; } else cur = codes() + word; w = ww; some = word !== ''; } else { cur += (some ? ' ' : '') + word; w += (some ? 1 : 0) + ww; some = true; }
    }
    push(cur);
  }
  return out;
}
/** Lo que escriben las IAs no puede mover el cursor ni cambiar la terminal. */
export const safe = (s) => String(s ?? '').replace(/\x1b(\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(\x07|\x1b\\)|.)?/g, '').replace(/\t/g, '  ').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '');
/** El formato que usan las IAs: negritas, código, títulos y listas. */
export function md(text) {
  let fence = false;
  return safe(text).split('\n').flatMap((l) => {
    if (/^\s*```/.test(l)) { fence = !fence; return []; }
    if (fence) return [mute(l)];
    const t = l.replace(/^(\s*)[-*]\s+/, '$1• ').replace(/^#{1,6}\s+(.*)$/, (_, x) => bold(x));
    return [t.replace(/\*\*(.+?)\*\*/g, (_, x) => bold(x)).replace(/`([^`]+)`/g, (_, x) => local(x)).replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_, x, u) => `${x} ${mute(u)}`)];
  }).join('\n');
}

/* ---------- Dibujos con medios bloques ---------- */
const DROP = [[6, 24], [6, 13, 14, 6, 23, 6], [31, 6, 34, 12, 31, 17], [28, 22, 20, 21, 18, 28], [17, 33, 19, 37, 15, 38], [9, 39, 6, 32, 6, 24]];
const SHAPE = (() => { const p = [DROP[0]]; for (const [a, b, c, d, e, f] of DROP.slice(1)) { const [x, y] = p.at(-1); for (let i = 1; i <= 10; i++) { const t = i / 10, u = 1 - t; p.push([u ** 3 * x + 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 * e, u ** 3 * y + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * f]); } } return p; })();
const inside = (x, y) => { let r = false; for (let i = 0, j = SHAPE.length - 1; i < SHAPE.length; j = i++) { const [a, b] = SHAPE[i], [c, d] = SHAPE[j]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) r = !r; } return r; };
const PAINT = { c: '236;90;52', b: '77;124;255', k: '21;20;29' };
const hit = (p, x, y) => { const a = -p.turn * Math.PI / 180, dx = x - p.x, dy = y - p.y; return inside((dx * Math.cos(a) - dy * Math.sin(a)) / (p.size * p.flip) + 19, (dx * Math.sin(a) + dy * Math.cos(a)) / p.size + 22); };
/** Pinta gotas del logo: cada carácter son dos puntos, uno encima del otro. */
export function drawDrops(parts, eyes, { cols, rows, box, gap = 0 }) {
  const [bx, by, bw, bh] = box, get = (px, py) => {
    const x = bx + (px + .5) * bw / cols, y = by + (py + .5) * bh / (rows * 2);
    if (eyes.some(([ex, ey]) => Math.abs(x - ex) <= bw / cols * .52 && Math.abs(y - ey) <= bh / rows * .52)) return 'k';
    for (const p of [...parts].reverse()) {
      if (hit(p, x, y)) return p.color === '#4d7cff' ? 'b' : 'c';
      // El hueco del logo entre una pieza y la de debajo.
      if (gap && [0, 1, 2, 3, 4, 5, 6, 7].some((i) => hit(p, x + gap * Math.cos(i * Math.PI / 4), y + gap * Math.sin(i * Math.PI / 4)))) return '';
    }
    return '';
  };
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => {
    const t = get(c, r * 2), b = get(c, r * 2 + 1);
    if (!color) return t || b ? '█' : ' ';
    if (!t && !b) return ' ';
    if (t && b) return t === b ? `\x1b[38;2;${PAINT[t]}m█\x1b[0m` : `\x1b[38;2;${PAINT[t]};48;2;${PAINT[b]}m▀\x1b[0m`;
    return `\x1b[38;2;${PAINT[t || b]}m${t ? '▀' : '▄'}\x1b[0m`;
  }).join(''));
}
const half = (turn, col) => ({ color: col, x: 24 + (turn ? 5 : -5), y: 24 + (turn ? 2 : -2), turn, size: 1, flip: 1 });
export const logo = () => drawDrops([half(0, '#ec5a34'), half(180, '#4d7cff')], [], { cols: 14, rows: 7, box: [4, 4, 40, 40], gap: 1.5 });

/* ---------- Zona viva: lo de abajo se redibuja; lo de arriba queda en el historial ---------- */
export class Screen {
  constructor(out) { this.out = out; this.lines = []; this.at = 0; this.cur = { row: 0, col: 0 }; }
  get cols() { return Math.max(24, (this.out.columns || 80) - 1); }
  get rows() { return this.out.rows || 24; }
  /** Dibuja la zona viva. Con `above`, deja antes ese texto escrito para siempre. */
  draw(lines, cur, above) {
    const over = Math.max(0, lines.length - (this.rows - 1));
    if (over) { lines = lines.slice(over); cur = { ...cur, row: Math.max(0, cur.row - over) }; }
    if (above === undefined && lines.join('\n') === this.lines.join('\n') && cur.row === this.cur.row && cur.col === this.cur.col) return;
    const up = lines.length - 1 - cur.row;
    this.out.write(`\x1b[?2026h\x1b[?25l${this.at ? `\x1b[${this.at}A` : ''}\r\x1b[J${above === undefined ? '' : `${above.replace(/\r?\n/g, '\r\n')}\r\n`}${lines.join('\r\n')}${up > 0 ? `\x1b[${up}A` : ''}\x1b[${cur.col + 1}G${cur.hide ? '' : '\x1b[?25h'}\x1b[?2026l`);
    this.lines = lines; this.at = cur.row; this.cur = cur;
  }
  /** Al cambiar el ancho, la terminal ha vuelto a partir los renglones: hay que contar otra vez cuántos ocupan. */
  resized() { const n = this.out.columns || 80; this.at = this.lines.slice(0, this.at).reduce((s, l) => s + Math.max(1, Math.ceil(width(l) / n)), 0); this.lines = []; }
  clear() { if (this.at) this.out.write(`\x1b[${this.at}A`); this.out.write('\r\x1b[J'); this.lines = []; this.at = 0; }
}

/* ---------- Caja de escribir ---------- */
export class Editor {
  text = ''; pos = 0; past = []; back = 0; draft = '';
  set(text) { this.text = text; this.pos = text.length; }
  insert(s) { this.text = this.text.slice(0, this.pos) + s + this.text.slice(this.pos); this.pos += s.length; }
  take() { const t = this.text; if (t.trim() && this.past.at(-1) !== t) this.past.push(t); this.set(''); this.back = 0; return t; }
  #cut(a, b) { this.text = this.text.slice(0, a) + this.text.slice(b); this.pos = a; }
  #prev() { const c = [...this.text.slice(0, this.pos)].at(-1); return this.pos - (c?.length ?? 0); }
  #next() { const c = [...this.text.slice(this.pos)][0]; return this.pos + (c?.length ?? 0); }
  #wordBack() { return this.text.slice(0, this.pos).replace(/\S*\s*$/, '').length; }
  #wordOn() { return this.pos + this.text.slice(this.pos).match(/^\s*\S*/)[0].length; }
  /** Los renglones que se ven, sin partir palabras, y dónde está el cursor. */
  layout(n) {
    const rows = []; // [dónde empieza, dónde acaba]
    let from = 0, w = 0, i = 0, gap = -1;
    for (const ch of this.text) {
      if (ch === '\n') { rows.push([from, i]); from = i + 1; w = 0; gap = -1; } else {
        if (w + cell(ch) > n) { const cut = ch === ' ' || gap <= from ? i : gap; rows.push([from, cut]); from = cut; w = width(this.text.slice(cut, i)); gap = -1; }
        w += cell(ch);
        if (ch === ' ') gap = i + 1;
      }
      i += ch.length;
    }
    rows.push([from, i]);
    if (w >= n) rows.push([i, i]);
    let row = rows.findLastIndex(([a]) => a <= this.pos);
    if (row < 0) row = 0;
    return { rows: rows.map(([a, b]) => this.text.slice(a, b)), from: rows.map(([a]) => a), row, col: Math.min(n, width(this.text.slice(rows[row][0], this.pos))) };
  }
  /** Sube o baja de renglón. Falso si ya no hay más. */
  move(d, n) {
    const { rows, from, row, col } = this.layout(n), to = row + d;
    if (to < 0 || to >= rows.length) return false;
    const was = this.pos, end = from[to + 1] ?? Infinity;
    let p = from[to], w = 0;
    for (const ch of rows[to]) { if (p + ch.length >= end || Math.abs(w + cell(ch) - col) >= Math.abs(w - col)) break; p += ch.length; w += cell(ch); }
    this.pos = p;
    return this.pos !== was;
  }
  history(d) {
    const to = this.back - d;
    if (to < 0 || to > this.past.length) return;
    if (!this.back) this.draft = this.text;
    this.back = to;
    this.set(to ? this.past.at(-to) : this.draft);
  }
  /** Teclas de edición. Devuelve si la ha usado. */
  key(k, ch) {
    const word = k.ctrl || k.meta;
    if (k.name === 'left') this.pos = word ? this.#wordBack() : this.#prev();
    else if (k.name === 'right') this.pos = word ? this.#wordOn() : this.#next();
    else if (k.name === 'home' || (k.ctrl && k.name === 'a')) this.pos = this.text.lastIndexOf('\n', this.pos - 1) + 1;
    else if (k.name === 'end' || (k.ctrl && k.name === 'e')) { const i = this.text.indexOf('\n', this.pos); this.pos = i < 0 ? this.text.length : i; } else if ((k.ctrl && k.name === 'w') || (k.name === 'backspace' && word)) this.#cut(this.#wordBack(), this.pos);
    else if (k.name === 'backspace') this.#cut(this.#prev(), this.pos);
    else if (k.name === 'delete') { const p = this.pos; this.#cut(p, this.#next()); } else if (k.ctrl && k.name === 'u') this.#cut(0, this.pos);
    else if (k.ctrl && k.name === 'k') this.#cut(this.pos, this.text.length);
    else if (ch && !k.ctrl && !k.meta && !/[\x00-\x1f\x7f]/.test(ch)) this.insert(ch);
    else return false;
    return true;
  }
}
