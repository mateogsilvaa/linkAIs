// Una terminal de mentira: entiende lo que escribe la app, admite teclas y guarda lo que se ve.
import { PassThrough, Writable } from 'node:stream';
import { width } from '../src/term.js';

export function vt(columns = 90, rows = 34) {
  const grid = [[]];
  let r = 0, c = 0, sgr = '', cursor = true;
  const base = () => Math.max(0, grid.length - out.rows);
  const line = () => { while (grid.length <= r) grid.push([]); return grid[r]; };
  const out = new Writable({ decodeStrings: false, write(chunk, _, ok) {
    for (const [t] of String(chunk).matchAll(/\x1b\[[?\d;]*[A-Za-z]|\x1b\][^\x07]*\x07|[^\x1b]/gsu)) {
      if (t[0] === '\x1b') {
        const m = t.match(/^\x1b\[([?\d;]*)([A-Za-z])$/);
        if (!m) continue;
        const n = Number(m[1]) || 0;
        if (m[2] === 'A') r = Math.max(base(), r - (n || 1));
        else if (m[2] === 'G') c = (n || 1) - 1;
        else if (m[2] === 'J') { if (n === 2) { grid.length = 0; r = c = 0; line(); } else { line().length = Math.min(line().length, c); grid.length = r + 1; } } else if (m[2] === 'H') { r = base(); c = 0; } else if (m[2] === 'm') sgr = m[1] === '0' ? '' : /^(39|22)$/.test(m[1]) ? sgr.split(',').filter((x) => (m[1] === '39' ? !x.startsWith('38') : x !== '1')).join(',') : [sgr, m[1]].filter(Boolean).join(',');
        else if (t === '\x1b[?25l' || t === '\x1b[?25h') cursor = t.endsWith('h');
      } else if (t === '\r') c = 0;
      else if (t === '\n') { r++; line(); } else if (t >= ' ') {
        const w = width(t);
        if (c + w > out.columns) { r++; c = 0; }
        const l = line();
        while (l.length < c) l.push([' ', '']);
        l[c] = [t, sgr];
        if (w === 2) l[c + 1] = ['', ''];
        c += w;
      }
    }
    ok();
  } });
  Object.assign(out, { isTTY: true, columns, rows });
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} });
  const text = () => grid.map((l) => l.map(([x]) => x).join('').trimEnd()).join('\n');
  return { input, output: out, text, grid, screen: () => text().split('\n').slice(base()).join('\n'), cursor: () => ({ row: r - base(), col: c, on: cursor }), type: (s) => input.write(s),
    size(w, h) { out.columns = w; out.rows = h; out.emit('resize'); } };
}
export const KEY = { up: '\x1b[A', down: '\x1b[B', left: '\x1b[D', right: '\x1b[C', enter: '\r', esc: '\x1b', altEnter: '\x1b\r', ctrlC: '\x03', back: '\x7f', tab: '\t', paste: (s) => `\x1b[200~${s}\x1b[201~` };
