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

/** Entiende lo que suelen dar las webs de los conectores: una dirección, un comando o un bloque JSON. */
export function readPaste(name, paste) {
  const t = paste.trim();
  let def;
  if (/^[{"]/.test(t)) {
    let o;
    try { o = JSON.parse(t.startsWith('{') ? t : `{${t.replace(/,\s*$/, '')}}`); } catch { throw new Error('Ese bloque está incompleto. Cópialo entero, con sus llaves.'); }
    const all = o.mcpServers ?? o.servers ?? (o.command || o.url ? { [name || 'conector']: o } : o), [first, more] = Object.entries(all);
    if (!first || more) throw new Error('Pega un solo conector cada vez.');
    name ||= first[0]; def = first[1];
    if (def?.url) def = { ...def, type: def.type === 'sse' ? 'sse' : 'http' };
  } else if (/^https?:\/\/\S+$/i.test(t)) {
    const u = new URL(t);
    if (u.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(u.hostname)) throw new Error('Esa dirección no es segura: tiene que empezar por https.');
    def = { type: 'http', url: t }; name ||= u.hostname.replace(/^(www|mcp|api)\./, '').split('.')[0];
  } else {
    // «claude mcp add nombre -- comando» y «codex mcp add…» también valen: interesa lo de detrás.
    const add = t.match(/^(?:claude|codex)\s+mcp\s+add\s+([\s\S]*)$/);
    if (add && !/\s--\s/.test(add[1])) {
      const url = add[1].match(/https?:\/\/\S+/)?.[0], n = add[1].replace(/--?(transport|scope|header|url|t|s|H)\s+("[^"]*"|\S+)/g, ' ').match(/[\w-]+/)?.[0];
      if (!url) throw new Error('No encuentro la dirección en ese comando.');
      const headers = Object.fromEntries([...add[1].matchAll(/(?:--header|-H)\s+"([^":]+):\s*([^"]*)"/g)].map((m) => [m[1], m[2]]));
      def = { type: 'http', url, ...(Object.keys(headers).length ? { headers } : {}) }; name ||= n;
    } else {
      if (add) name ||= add[1].replace(/--?(transport|scope|env|t|s|e)\s+\S+/g, ' ').match(/[\w-]+/)?.[0];
      const words = [...(add ? add[1].split(/\s--\s/)[1] : t).matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
      if (words.length < 2) throw new Error('No reconozco ese conector. Pega su dirección https, su comando completo o el bloque que empieza por { }.');
      const env = {}; if (add) for (const m of add[1].split(/\s--\s/)[0].matchAll(/(?:--env|-e)\s+(\w+)=(\S+)/g)) env[m[1]] = m[2];
      def = { type: 'stdio', command: words[0], args: words.slice(1), ...(Object.keys(env).length ? { env } : {}) };
      name ||= words.findLast((w) => /[a-z]/i.test(w) && !w.startsWith('-'))?.split(/[\\/]/).pop().replace(/@.*$/, '');
    }
  }
  name = String(name ?? '').trim().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  if (!NAME.test(name)) throw new Error('Ponle un nombre, solo con letras y números.');
  if (!def || (typeof def.command !== 'string' && !/^https?:/.test(def.url ?? ''))) throw new Error('A ese conector le falta el comando o la dirección.');
  if (def.type === 'sse') throw new Error('Ese conector usa un sistema antiguo (SSE) que LinkAIs no admite. Busca su dirección «HTTP» en su web.');
  // En Windows npx y compañía son .cmd: sin esto, no arrancan.
  if (process.platform === 'win32' && /^(npx|npm|pnpm|yarn|bunx)$/i.test(def.command ?? '')) def = { ...def, command: 'cmd', args: ['/c', def.command, ...(def.args ?? [])] };
  return { name, def };
}
export async function addConnection(rawName, paste) {
  const { name, def } = readPaste(typeof rawName === 'string' ? rawName.trim() : '', paste);
  const { claudeBin } = await import('./providers/claude.js');
  await new Promise((ok, no) => {
    const child = execFile(claudeBin(), ['mcp', 'add-json', '-s', 'user', name, '-'], { env: agentEnv(), windowsHide: true, timeout: 30_000 }, (e, out, err) => {
      if (!e) return ok();
      const why = `${err}${out}`.trim();
      no(new Error(/already exists/i.test(why) ? `Ya tienes un conector llamado ${name}. Ponle otro nombre.` : `Claude Code no ha podido guardarlo. ${why.split('\n')[0].slice(0, 200)}`));
    });
    // Puede llevar una clave: va por la entrada, no en la línea de comandos.
    child.stdin.on('error', () => {}); child.stdin.end(JSON.stringify(def));
  });
  return name;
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
      // Codex solo tiene un entorno: con el mismo nombre, un conector recibiría la clave del otro.
      for (const [k, v] of Object.entries(d.env)) {
        if (/^(OPENAI_|CODEX_API_KEY)/i.test(k)) throw new Error(`El conector ${d.name} usa la variable ${k}, que cambiaría la cuenta de Codex. Dale esa tarea a Claude.`);
        if (Object.hasOwn(env, k) && env[k] !== v) throw new Error(`Dos conectores usan la misma variable, ${k}, con valores distintos. No pueden ir juntos en una tarea de Codex: sepáralos o dásela a Claude.`);
        env[k] = v;
      }
      if (Object.keys(d.env).length) set(d, 'env_vars', list(Object.keys(d.env)));
    }
    if (d.timeout) set(d, 'tool_timeout_sec', d.timeout);
    // El permiso lo has dado tú al aprobar un plan que nombra esta conexión.
    set(d, 'default_tools_approval_mode', '"approve"');
  });
  return { args, env };
}
