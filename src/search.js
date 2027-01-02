import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { git } from './git.js';

const CODE = /\.(m?[jt]sx?|cjs|py|rb|go|rs|java|kt|swift|c|h|cpp|cs|php|sql|vue|svelte|astro|html|css|scss|md|toml|ya?ml|sh|ps1)$/i;
const SKIP = /(^|\/)(node_modules|dist|vendor|\.env[^/]*)(\/|$)|\.min\.|lock\./i;
const LINES = 60;
const MAX_CHUNKS = 1500;

/** Búsqueda por significado en los archivos con seguimiento de git. Solo recalcula lo que ha cambiado. */
export function createSearch({ db, embed, embedder = async () => '' }) {
  const pending = new Map();
  async function index(project, dir, signal) {
    const files = (await git(dir, 'ls-files', '-z')).split('\0').filter((f) => CODE.test(f) && !SKIP.test(f));
    const by = await embedder();
    const known = new Map(db.all('SELECT hash, vec FROM chunks WHERE project_id=?', project.id).map((r) => [r.hash, r.vec]));
    const chunks = [];
    for (const file of files) {
      let text;
      try { if (fs.statSync(path.join(dir, file)).size > 200_000) continue; text = fs.readFileSync(path.join(dir, file), 'utf8'); } catch { continue; }
      const lines = text.split('\n');
      for (let i = 0; i < lines.length && chunks.length < MAX_CHUNKS; i += LINES) {
        const body = `${file}\n${lines.slice(i, i + LINES).join('\n')}`.slice(0, 3500);
        if (body.trim().length > file.length + 20) chunks.push({ file, line: i + 1, body, hash: createHash('sha1').update(by + body).digest('hex') });
      }
    }
    const fresh = chunks.filter((c) => !known.has(c.hash));
    for (let i = 0; i < fresh.length; i += 16) {
      const part = fresh.slice(i, i + 16);
      const vecs = await embed(part.map((c) => c.body), signal);
      part.forEach((c, j) => {
        const vec = new Uint8Array(Float32Array.from(vecs[j]).buffer);
        known.set(c.hash, vec);
        db.saveChunk(project.id, c.hash, vec);
      });
    }
    db.pruneChunks(project.id, new Set(chunks.map((c) => c.hash)));
    return chunks.map((c) => ({ ...c, vec: toFloats(known.get(c.hash)) }));
  }
  const toFloats = (u8) => new Float32Array(u8.slice().buffer);
  const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return d / Math.sqrt(x * y || 1); };
  return async function search(project, dir, query, signal) {
    // Dos búsquedas a la vez en un proyecto comparten índice.
    const key = `${project.id}:${dir}`;
    if (!pending.has(key)) pending.set(key, index(project, dir, signal).finally(() => pending.delete(key)));
    const chunks = await pending.get(key);
    if (!chunks.length) return [];
    const [q] = await embed([`Instruct: Given a request about a software project, retrieve the relevant files\nQuery: ${query.slice(0, 2000)}`], signal);
    const best = new Map();
    for (const c of chunks) {
      const score = cos(q, c.vec);
      if (score > (best.get(c.file)?.score ?? 0)) best.set(c.file, { file: c.file, line: c.line, score, body: c.body.slice(c.file.length + 1) });
    }
    return [...best.values()].sort((a, b) => b.score - a.score).slice(0, 8);
  };
}
