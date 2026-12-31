import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { git } from './git.js';

// Un plano del proyecto que se hace una vez y leen todas: así ninguna IA gasta cuota en explorar lo mismo.
const CODE = /\.(m?[jt]sx?|cjs|py|rb|go|rs|java|kt|swift|c|h|cc|hpp|cpp|cs|php|sql|vue|svelte|astro|html|s?css|glsl|wgsl|lua|dart|gd)$/i;
const SKIP = /(^|\/)(node_modules|dist|vendor|third_party|historico|archive|backup|\.env[^/]*)(\/|$)|\.min\.|lock\./i;
const NAMES = [/^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([\w$]+)/gm, /^(?:async\s+)?(?:def|class)\s+(\w+)/gm, /^pub\s+(?:async\s+)?(?:fn|struct|enum|trait)\s+(\w+)/gm, /^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)/gm, /^export\s*\{([^}]+)\}/gm];
const first = (text) => text.slice(0, 1200).match(/^\s*(?:#!.*\n)?\s*(?:\/\/+|#+|\/\*+|<!--|"""|\*)\s*([^\n*]{12,160})/)?.[1].replace(/(-->|\*\/|""")\s*$/, '').trim() ?? '';

export async function readMap(dir, limit = 800) {
  const files = (await git(dir, 'ls-files', '-z')).split('\0').filter((f) => CODE.test(f) && !SKIP.test(f)).slice(0, limit);
  return files.flatMap((file) => {
    try {
      const full = path.join(dir, file);
      if (fs.statSync(full).size > 400_000) return [];
      const text = fs.readFileSync(full, 'utf8');
      const names = [...new Set(NAMES.flatMap((re) => [...text.matchAll(re)].flatMap((m) => m[1].split(',').map((n) => n.trim().split(/\s+as\s+/).pop()))))].filter(Boolean);
      return [{ file, lines: text.split('\n').length, names, note: first(text), head: text.slice(0, 1800), hash: createHash('sha1').update(file).update(text).digest('hex') }];
    } catch { return []; }
  });
}

/** Frases de la IA local para los archivos que no se explican solos. Se guardan: solo se pide lo que cambia. */
export async function describe(map, { db, projectId, ask, max = 48 }) {
  const known = new Set(db.all('SELECT hash FROM notes WHERE project_id=?', projectId).map((r) => r.hash));
  const todo = map.filter((f) => !f.note && f.lines > 15 && !known.has(f.hash)).sort((a, b) => b.lines - a.lines).slice(0, max);
  for (let i = 0; i < todo.length; i += 6) {
    const part = todo.slice(i, i + 6);
    const text = await ask(`Di para qué sirve cada archivo, en español y en una frase de menos de 15 palabras. Una línea por archivo, con este formato exacto: número: frase. Nada más.\n\n${part.map((f, j) => `${j + 1}: ${f.file}\n${f.head}`).join('\n\n---\n\n')}`);
    for (const m of text.matchAll(/^\W*(\d+)\W*[:.)]\s*(.{8,200})$/gm)) { const f = part[m[1] - 1]; if (f) db.db.prepare('INSERT OR REPLACE INTO notes VALUES(?,?,?)').run(projectId, f.hash, m[2].trim()); }
  }
  // Fuera lo de versiones que ya no existen.
  const now = new Set(map.map((f) => f.hash));
  for (const h of known) if (!now.has(h)) db.db.prepare('DELETE FROM notes WHERE project_id=? AND hash=?').run(projectId, h);
}

/** En texto y con tope: primero lo de la zona de quien pregunta; del resto, lo que quepa y un recuento. */
export function drawMap(map, { notes = new Map(), near = () => false, max = 6000 } = {}) {
  if (!map.length) return '';
  const row = (f) => { const what = f.note || notes.get(f.hash); return `- ${f.file} (${f.lines} líneas)${what ? `: ${what}` : ''}${f.names.length ? ` [${f.names.slice(0, 8).join(', ')}${f.names.length > 8 ? '…' : ''}]` : ''}`; };
  const out = [], rest = {};
  for (const f of [...map].sort((a, b) => near(b) - near(a) || b.lines - a.lines)) {
    const r = row(f);
    if (r.length + 1 <= max) { max -= r.length + 1; out.push(r); } else { const d = path.posix.dirname(f.file); rest[d] = (rest[d] ?? 0) + 1; }
  }
  const more = Object.entries(rest).sort((a, b) => b[1] - a[1]).slice(0, 10);
  return out.join('\n') + (more.length ? `\nY además: ${more.map(([d, n]) => `${d} (${n})`).join(', ')}.` : '');
}
