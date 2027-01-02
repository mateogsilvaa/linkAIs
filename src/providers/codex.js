import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tempFile } from '../config.js';
import { runJsonl, ask, killTree } from '../proc.js';
import { codexConfig } from '../connections.js';

const envOf = (account) => (account?.home ? { CODEX_HOME: account.home } : {});
/** El ejecutable, para abrirlo en una ventana aparte. */
const bin = () => (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, process.platform === 'win32' ? 'codex.exe' : 'codex')).find((p) => fs.existsSync(p));

/** Con npm en Windows no hay codex.exe en el PATH, sino un .cmd que llama a este archivo con Node. */
function launch() {
  if (process.platform !== 'win32' || bin()) return ['codex'];
  const js = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).filter((d) => fs.existsSync(path.join(d, 'codex.cmd'))).map((d) => path.join(d, 'node_modules', '@openai', 'codex', 'bin', 'codex.js')).find((p) => fs.existsSync(p));
  return js ? [process.execPath, js] : ['codex'];
}
const start = (run, args, opts) => { const [cmd, ...pre] = launch(); return run(cmd, [...pre, ...args], opts); };

const rpc = (method, params = {}, account) => start(ask, ['app-server'], {
  env: envOf(account),
  first: [{ id: 1, method: 'initialize', params: { clientInfo: { name: 'aiplatform', version: '0.1.0' } } }],
  onMessage(m, send) {
    if (m.id === 1) { send({ method: 'initialized' }); send({ id: 2, method, params }); }
    if (m.id === 2) { if (m.error) throw new Error(m.error.message); return m.result; }
  },
});

/** El modo que ya tienes en tu Codex (por ejemplo, el rápido). Sin él, OpenAI atiende por la cola normal, que se satura antes. */
export function tierOf(account, main = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')) {
  for (const home of [account?.home, main].filter(Boolean)) {
    try {
      const m = fs.readFileSync(path.join(home, 'config.toml'), 'utf8').split(/^\s*\[/m)[0].match(/^\s*service_tier\s*=\s*["']([\w-]+)["']/m);
      if (m) return m[1];
    } catch { /* sin configuración */ }
  }
  return null;
}

const HOOK = fileURLToPath(new URL('../hook.mjs', import.meta.url));
/** Las versiones que no conocen los avisos trabajan sin ellos: el tablón se lee con sus herramientas y la revisión va después. */
let known;
const knowsHooks = () => (known ??= new Promise((ok) => {
  const [cmd, ...pre] = launch();
  execFile(cmd, [...pre, 'exec', '--help'], { windowsHide: true, timeout: 15_000 }, (e, out) => ok(!e && out.includes('--dangerously-bypass-hook-trust')));
}));
/** Codex solo sabe avisar ejecutando una orden. El permiso es para esta llamada y para estos avisos: la configuración personal y la del proyecto no se cargan. */
function hooksFor(url) {
  // En Windows la orden pasa por PowerShell, que necesita «&» delante de una ruta entre comillas.
  const q = (s) => `"${s.replaceAll('\\', '/')}"`, cmd = `${process.platform === 'win32' ? '& ' : ''}${q(process.execPath)} ${q(HOOK)} ${url}`;
  const on = (event, timeout) => ['-c', `hooks.${event}=[{hooks=[{type="command",command=${JSON.stringify(cmd)},timeout=${timeout}}]}]`];
  return ['--dangerously-bypass-hook-trust', ...on('PostToolUse', 10), ...on('Stop', 3600)];
}

const modelCache = new Map();
export const codex = {
  id: 'codex',
  login: (account) => {
    const [exe, ...pre] = launch(), cmd = pre.length ? exe : bin();
    if (!cmd) throw new Error('No encuentro Codex. Instálalo y vuelve a abrir LinkAIs.');
    return { cmd, args: [...pre, 'login'], env: envOf(account) };
  },
  /** Cada cuenta puede tener modelos distintos. */
  async models(account) {
    const key = account?.id ?? 'main';
    if (modelCache.has(key)) return modelCache.get(key);
    const r = await rpc('model/list', {}, account);
    const models = r.data.map((m) => ({
      id: m.id, isDefault: m.isDefault, hint: (m.description ?? '').slice(0, 120),
      efforts: (m.supportedReasoningEfforts ?? []).map((e) => e.reasoningEffort).filter((e) => ['low', 'medium', 'high', 'xhigh', 'max'].includes(e)),
    }));
    modelCache.set(key, models);
    return models;
  },

  async run({ prompt, cwd, model, effort, mode, schema, subagents, web, fast = true, connections = [], look, hook, account, onEvent = () => {}, signal }) {
    // Sin la configuración personal: no arrastra tus MCP ni gasta su contexto.
    const args = ['exec', '--json', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '-c', 'approval_policy="never"',
      '-s', mode === 'write' ? 'workspace-write' : 'read-only', '-C', cwd, subagents ? '--subagents' : '--no-subagents'];
    // Cada paso vuelve a leer toda la conversación: se resume antes y los registros largos se recortan.
    args.push('-c', 'model_auto_compact_token_limit=80000', '-c', 'tool_output_token_limit=5000');
    if (process.platform === 'win32') args.push('-c', 'windows.sandbox="elevated"');
    args.push('-c', `web_search="${web ? 'live' : 'disabled'}"`);
    const tier = fast && tierOf(account);
    if (tier) args.push('-c', `service_tier="${tier}"`);
    const mcp = codexConfig(connections);
    args.push(...mcp.args);
    if (hook && await knowsHooks()) args.push(...hooksFor(hook));
    if (model) args.push('-m', model);
    if (effort) args.push('--effort', effort);
    let schemaFile;
    if (schema) {
      schemaFile = tempFile('json');
      fs.writeFileSync(schemaFile, JSON.stringify(schema));
      args.push('--output-schema', schemaFile);
    }
    let text = '';
    let error;
    let completed = false;
    let busy = false;
    const usage = { model, fresh: 0, cached: 0, output: 0 };
    try {
      const { code, stderr } = await start(runJsonl, [...args, '-'], {
        cwd, input: prompt, signal, env: { ...look, ...mcp.env, ...envOf(account) },
        onJson(m, child) {
          const it = m.item;
          if (m.type === 'turn.started') onEvent({ kind: 'tool', text: 'Pensando…' });
          // Con el modelo saturado, Codex espera más de cinco minutos entre intentos sin decir nada: se corta y se cambia de modelo.
          if (m.type === 'error' && /at capacity|overloaded/i.test(m.message)) { busy = true; killTree(child); }
          else if (m.type === 'error' && /^Reconnecting/i.test(m.message)) onEvent({ kind: 'tool', text: 'Reconectando con OpenAI…' });
          if (m.type === 'item.started' && it?.type === 'command_execution') onEvent({ kind: 'tool', text: it.command });
          if (m.type === 'item.started' && it?.type === 'mcp_tool_call') onEvent({ kind: 'tool', text: `${it.server} · ${it.tool}` });
          if (m.type === 'item.completed' && it?.type === 'collab_tool_call' && it.tool === 'spawn_agent' && it.status === 'completed') onEvent({ kind: 'agents', n: 1 });
          if (m.type === 'item.completed' && it?.type === 'sub_agent_activity' && /complet|fail|interrupt|cancel/.test(it.kind)) onEvent({ kind: 'agents', n: -1 });
          if (m.type === 'item.started' && it?.type === 'web_search') onEvent({ kind: 'tool', text: `Busca en internet ${it.query ?? ''}`.trim() });
          if (m.type === 'item.completed' && it?.type === 'file_change') onEvent({ kind: 'tool', text: `Edita ${(it.changes ?? []).map((c) => c.path).join(', ')}` });
          if (m.type === 'item.completed' && it?.type === 'agent_message') { text = it.text; if (!schema) onEvent({ kind: 'text', text }); }
          if (m.type === 'turn.completed') {
            completed = true;
            const u = m.usage ?? {};
            usage.cached += u.cached_input_tokens ?? 0;
            usage.fresh += (u.input_tokens ?? 0) - (u.cached_input_tokens ?? 0);
            usage.output += u.output_tokens ?? 0;
          }
          if (m.type === 'turn.failed') error = m.error?.message ?? 'turno fallido';
          if (m.type === 'error') error ??= m.message;
        },
      });
      if (!completed && (busy || /at capacity|overloaded/i.test(error ?? ''))) throw Object.assign(new Error('Codex: el modelo está saturado'), { usage, busy: true });
      if (!completed || code !== 0) throw Object.assign(new Error(`Codex: ${error ?? (stderr || `código ${code}`)}`), { usage });
      let json;
      if (schema) {
        try { json = JSON.parse(text); } catch { throw Object.assign(new Error('Codex no ha respetado el formato pedido'), { usage }); }
      }
      return { text, json, usage };
    } finally { if (schemaFile) fs.rmSync(schemaFile, { force: true }); }
  },

  async quota(account) {
    const r = await rpc('account/rateLimits/read', {}, account);
    const rl = r.rateLimits;
    const windows = [rl.primary, rl.secondary].filter(Boolean).map((w) => {
      const week = w.windowDurationMins >= 1440;
      return { id: week ? 'week' : 'short', label: week ? 'Semana' : `${Math.round(w.windowDurationMins / 60)} horas`, pct: w.usedPercent, resetsAt: w.resetsAt ? w.resetsAt * 1000 : null };
    });
    const blocked = r.ordinaryUsageAllowed === false || rl.spendControlReached ? 'OpenAI no permite más uso ahora mismo' : null;
    return { plan: rl.planType, windows, blocked };
  },
};
