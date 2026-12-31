import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { agentEnv } from './config.js';
import { GROUP, killTree, letGo } from './proc.js';

// Comprobar no necesita una IA: LinkAIs ejecuta las pruebas del proyecto y solo gasta cuota si algo falla.
const SAFE = /^(npm test|npm run [\w:-]+|node --test(?: [\w./*-]+)*|python -m pytest(?: [\w./-]+)*|cargo test|go test \.\/\.\.\.)$/;
/** «cd build/1 && npm test» → carpeta y orden. Lo que no esté en la lista no se ejecuta. */
export function parseProof(text, dir) {
  const m = String(text ?? '').trim().match(/^(?:cd ([\w./ -]+?) && )?(.+)$/);
  if (!m || !SAFE.test(m[2])) return null;
  const at = path.resolve(dir, m[1] ?? '.');
  if (at !== path.resolve(dir) && !at.startsWith(path.resolve(dir) + path.sep)) return null;
  return { dir: (m[1] ?? '').trim(), cmd: m[2] };
}
export function runProof(root, { dir, cmd }, signal, ms = 240_000) {
  const cwd = path.join(root, dir);
  if (!fs.existsSync(cwd)) return Promise.resolve({ ok: false, log: `No existe la carpeta ${dir}` });
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    let log = '', late = false;
    // La orden ya ha pasado la lista: con intérprete, porque npm en Windows es un .cmd.
    const child = spawn(cmd, { cwd, shell: true, windowsHide: true, ...GROUP, env: { ...agentEnv(), CI: '1', NODE_TEST_CONTEXT: undefined }, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { log = (log + d).slice(-60_000); });
    const timer = setTimeout(() => { late = true; killTree(child); }, ms);
    const cut = () => killTree(child);
    signal?.addEventListener('abort', cut, { once: true });
    const end = (code) => { clearTimeout(timer); signal?.removeEventListener('abort', cut); signal?.aborted ? reject(signal.reason) : resolve({ ok: code === 0 && !late, log: late ? `${log}\n(cortado: tardaba más de ${ms / 60_000} minutos)` : log }); };
    child.on('error', (e) => { log += e.message; end(1); });
    child.on('close', end);
    letGo(child);
  });
}
/** Del registro, los fallos con algo de contexto; si no se reconocen, el final. */
export function gist(log, max = 4000) {
  const lines = log.replace(/\x1b\[[\d;]*m/g, '').split(/\r?\n/), keep = new Set();
  lines.forEach((l, i) => { if (/\bnot ok\b|✖|\bFAIL|Error:|AssertionError|Traceback|panicked/.test(l)) for (let j = i - 1; j <= i + 6; j++) keep.add(j); });
  const picked = [...keep].sort((a, b) => a - b).map((i) => lines[i]).filter((l) => l?.trim());
  const text = picked.length ? picked.join('\n') : lines.filter((l) => l.trim()).slice(-40).join('\n');
  return text.length > max ? text.slice(0, max) : text;
}
