import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { agentEnv } from './config.js';

// Servidores MCP que ya tienes en Claude y en Codex. Aquí solo se guardan sus nombres:
// las claves se quedan en los archivos de cada programa y nunca llegan al panel.
const NAME = /^[\w-]{1,60}$/;
// Piezas internas de la app de Codex: ejecutan código o manejan el ordenador, y no sirven fuera de ella.
const INTERNAL = new Set(['node_repl', 'cua_repl', 'codex_app']);
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const strings = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => typeof v === 'string'));

function fromClaude(def) {
  if (def.command) return { kind: 'stdio', command: def.command, args: def.args ?? [], env: strings(def.env) };
  if (def.url && def.type !== 'sse') return { kind: 'http', url: def.url, headers: strings(def.headers) };
  return null;
}
function fromCodex({ transport: t }) {
  if (t?.type === 'stdio') {
    const env = strings(t.env);
    for (const v of t.env_vars ?? []) { const k = typeof v === 'string' ? v : v?.name; if (k && process.env[k]) env[k] ??= process.env[k]; }
    return { kind: 'stdio', command: t.command, args: t.args ?? [], env, cwd: t.cwd ?? undefined };
  }
  if (t?.type === 'streamable_http') {
    const headers = strings(t.http_headers);
    for (const [h, v] of Object.entries(t.env_http_headers ?? {})) if (process.env[v]) headers[h] = process.env[v];
    if (t.bearer_token_env_var && process.env[t.bearer_token_env_var]) headers.Authorization = `Bearer ${process.env[t.bearer_token_env_var]}`;
    return { kind: 'http', url: t.url, headers };
  }
  return null;
}
// Codex tarda un par de segundos en contestar: se recuerda medio minuto.
let memo = { at: 0 };
const codexList = () => { if (Date.now() - memo.at > 30_000) memo = { at: Date.now(), list: askCodex() }; return memo.list; };
const askCodex = () => new Promise((resolve) => {
  execFile('codex', ['mcp', 'list', '--json'], { env: agentEnv(), windowsHide: true, timeout: 15_000 }, (e, out) => {
    try { resolve(e ? [] : JSON.parse(out)); } catch { resolve([]); }
  });
});

/** Todas las conexiones, por nombre. Si está en los dos programas, vale la primera y se anotan ambos. */
export async function discover(projectDir, { home = os.homedir(), listCodex = codexList } = {}) {
  const found = new Map();
  const add = (name, def, from) => {
    if (!def || !NAME.test(name)) return;
    const old = found.get(name);
    if (old) { if (!old.from.includes(from)) old.from.push(from); } else found.set(name, { name, from: [from], ...def });
  };
  const c = json(path.join(home, '.claude.json'));
  const own = Object.entries(c.projects ?? {}).find(([dir]) => projectDir && same(dir, projectDir))?.[1];
  for (const [n, d] of Object.entries({ ...c.mcpServers, ...own?.mcpServers })) add(n, fromClaude(d), 'claude');
  for (const s of await listCodex()) if (s.enabled !== false && !INTERNAL.has(s.name)) add(s.name, fromCodex(s), 'codex');
  if (projectDir) for (const [n, d] of Object.entries(json(path.join(projectDir, '.mcp.json')).mcpServers ?? {})) add(n, fromClaude(d), 'proyecto');
  return [...found.values()];
}

/** Lo que puede ver el panel: ni argumentos, ni variables, ni cabeceras. */
export const publicView = (d) => {
  let where = '';
  try { where = d.kind === 'http' ? new URL(d.url).host : path.basename(d.command); } catch { /* dirección rara */ }
  return { name: d.name, from: d.from, kind: d.kind, where };
};

export const claudeConfig = (defs) => ({
  mcpServers: Object.fromEntries(defs.map((d) => [d.name, d.kind === 'http'
    ? { type: 'http', url: d.url, headers: d.headers }
    : { type: 'stdio', command: d.command, args: d.args, env: d.env }])),
});

/** Para Codex: los secretos van por el entorno del proceso, no en la línea de comandos. */
export function codexConfig(defs) {
  const args = [];
  const env = {};
  const set = (d, k, v) => args.push('-c', `mcp_servers.${d.name}.${k}=${v}`);
  const list = (a) => `[${a.map((x) => JSON.stringify(String(x))).join(',')}]`;
  defs.forEach((d, i) => {
    if (d.kind === 'http') {
      set(d, 'url', JSON.stringify(d.url));
      const pairs = Object.entries(d.headers).map(([h, v], j) => { const k = `AIP_MCP_${i}_${j}`; env[k] = v; return `${JSON.stringify(h)}=${JSON.stringify(k)}`; });
      if (pairs.length) set(d, 'env_http_headers', `{${pairs.join(',')}}`);
    } else {
      set(d, 'command', JSON.stringify(d.command));
      set(d, 'args', list(d.args));
      if (d.cwd) set(d, 'cwd', JSON.stringify(d.cwd));
      Object.assign(env, d.env);
      if (Object.keys(d.env).length) set(d, 'env_vars', list(Object.keys(d.env)));
    }
    // El permiso lo has dado tú al aprobar un plan que nombra esta conexión.
    set(d, 'default_tools_approval_mode', '"approve"');
  });
  return { args, env };
}
