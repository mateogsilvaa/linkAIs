import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJsonl, ask } from '../proc.js';
import { CLAUDE_MODELS, tempFile } from '../config.js';
import { claudeConfig } from '../connections.js';

// El de este proyecto o, en la versión descargada, el Claude Code que ya tengas instalado.
const PKG = 'node_modules/@anthropic-ai/claude-code/bin/claude.exe';
function bin() {
  // En Mac y Linux el programa se llama `claude`, sin extensión.
  const names = process.platform === 'win32' ? ['claude.exe'] : ['claude'];
  const places = [path.join(path.dirname(fileURLToPath(import.meta.url)), '../..', PKG), ...names.map((n) => path.join(os.homedir(), '.local/bin', n)),
    ...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean).flatMap((d) => [...names.map((n) => path.join(d, n)), path.join(d, PKG)])];
  const found = places.find((p) => fs.existsSync(p));
  if (!found) throw new Error('No encuentro Claude Code. Instálalo, inicia sesión y vuelve a abrir LinkAIs.');
  return found;
}
export const claudeBin = bin;
const envOf = (account) => (account?.home ? { CLAUDE_CONFIG_DIR: account.home } : {});
// Cada paso vuelve a leer toda la conversación, así que lo caro es dejarla crecer: se resume antes y los registros largos se recortan.
const LEAN = { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '80000', BASH_MAX_OUTPUT_LENGTH: '12000', CLAUDE_CODE_SUBAGENT_MODEL: 'haiku' };
/** LinkAIs se entera de cada paso y puede contestar: así llega el tablón a mitad de tarea y nadie acaba sin cerrar lo suyo. */
const hooksFor = (url) => { const to = (timeout, matcher) => [{ ...(matcher ? { matcher } : {}), hooks: [{ type: 'http', url, timeout }] }]; return { hooks: { PreToolUse: to(10, 'Read'), PostToolUse: to(10), Stop: to(3600) } }; };
const ISOLATED = ['--strict-mcp-config', '--setting-sources', 'project'];

// Claude no tiene sandbox en Windows. Con `open` usa el modo automático de Claude Code, que decide qué es seguro;
// sin él, fuera de esta lista solo pasan los comandos que Claude Code considera de solo lectura.
const COMMANDS = ['npm test *', 'npm test', 'npm run *', 'npm ci', 'npm install *', 'npm install', 'node --test *', 'python -m pytest *', 'pytest *',
  'git status *', 'git diff *', 'git log *', 'git show *'];

export const claude = {
  id: 'claude',
  models: async () => CLAUDE_MODELS,
  login: (account) => ({ cmd: bin(), args: ['auth', 'login'], env: envOf(account) }),

  async run({ prompt, cwd, model, effort, mode, schema, subagents, web, connections = [], readAlso, open, test, look, hook, account, onEvent = () => {}, signal }) {
    const tools = ['Read', 'Glob', 'Grep'];
    const auto = open && (mode === 'write' || test);
    if (mode === 'write') tools.push('Edit', 'Write');
    if (mode === 'write' || test || look) tools.push('Bash');
    if (subagents) tools.push('Agent');
    if (web) tools.push('WebSearch', 'WebFetch');
    // Para mirar el historial no hace falta permiso: Claude Code ya deja leer con git y corta lo que escribe.
    const allowed = [...(mode === 'write' || auto ? COMMANDS : []).map((c) => `Bash(${c})`), ...(web ? ['WebSearch', 'WebFetch'] : []), ...connections.map((c) => `mcp__${c.name}`),
      // Solo lectura en la carpeta original, para lo que no cabe en la copia, y en lo que ha subido la persona.
      ...[readAlso ?? []].flat().map((d) => `Read(/${d.replace(/^(\w):/, (_, l) => `/${l.toLowerCase()}`).replaceAll('\\', '/')}/**)`)];
    const args = ['-p', '--output-format', 'stream-json', '--verbose', ...ISOLATED, '--no-session-persistence',
      '--tools', tools.join(','), '--permission-mode', auto ? 'auto' : mode === 'write' ? 'acceptEdits' : 'dontAsk'];
    if (allowed.length) args.push('--allowedTools', allowed.join(','));
    if (model) args.push('--model', model);
    if (effort) args.push('--effort', effort);
    if (hook) args.push('--settings', JSON.stringify(hooksFor(hook)));
    if (schema) args.push('--json-schema', JSON.stringify(schema));
    // Puede llevar claves: va en un archivo temporal, no en la línea de comandos.
    const mcpFile = connections.length ? tempFile('json') : null;
    if (mcpFile) { fs.writeFileSync(mcpFile, JSON.stringify(claudeConfig(connections)), { mode: 0o600 }); args.push('--mcp-config', mcpFile); }
    let result;
    const helpers = new Set();
    const { code, stderr } = await runJsonl(bin(), args, {
      cwd, input: prompt, signal, env: { ...LEAN, ...look, ...envOf(account) },
      onJson(m) {
        if (m.type === 'assistant') {
          for (const b of m.message?.content ?? []) {
            // Lo que dice un subagente es avance, no el resultado de la tarea.
            if (b.type === 'text' && b.text.trim()) onEvent({ kind: m.parent_tool_use_id ? 'tool' : 'text', text: b.text });
            if (b.type === 'tool_use' && b.name === 'Agent') { helpers.add(b.id); onEvent({ kind: 'agents', n: 1 }); }
            if (b.type === 'tool_use' && b.name !== 'StructuredOutput') {
              const i = b.input ?? {};
              onEvent({ kind: 'tool', text: `${b.name} ${i.file_path ?? i.command ?? i.pattern ?? i.description ?? ''}`.trim() });
            }
          }
        }
        if (m.type === 'user' && Array.isArray(m.message?.content)) for (const b of m.message.content) if (b.type === 'tool_result' && helpers.delete(b.tool_use_id)) onEvent({ kind: 'agents', n: -1 });
        if (m.type === 'system' && m.subtype === 'init') for (const s of m.mcp_servers ?? []) if (s.status === 'failed' || s.status === 'needs-auth') onEvent({ kind: 'text', text: `No se ha podido usar la conexión ${s.name}` });
        if (m.type === 'system' && m.subtype === 'api_retry') onEvent({ kind: 'tool', text: 'Anthropic está saturado. Reintentando…' });
        if (m.type === 'result') result = m;
      },
    }).finally(() => { if (mcpFile) fs.rmSync(mcpFile, { force: true }); });
    if (!result) throw new Error(`Claude terminó sin resultado (código ${code}). ${stderr}`.trim());
    const u = result.usage ?? {};
    const usage = {
      model: Object.keys(result.modelUsage ?? {}).join(', ') || model,
      fresh: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
      cached: u.cache_read_input_tokens ?? 0,
      output: u.output_tokens ?? 0,
    };
    // modelUsage incluye también a los subagentes.
    const per = Object.values(result.modelUsage ?? {});
    if (per.length) {
      usage.fresh = per.reduce((a, x) => a + x.inputTokens + x.cacheCreationInputTokens, 0);
      usage.cached = per.reduce((a, x) => a + x.cacheReadInputTokens, 0);
      usage.output = per.reduce((a, x) => a + x.outputTokens, 0);
    }
    if (result.is_error || (schema && !result.structured_output)) {
      throw Object.assign(new Error(`Claude: ${result.result || result.subtype || stderr || 'error desconocido'}`), { usage, busy: !!result.is_error && /\b529\b|overloaded/i.test(result.result ?? '') });
    }
    return { text: result.result ?? '', json: result.structured_output, usage };
  },

  async quota(account) {
    const res = await ask(bin(), ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', ...ISOLATED, '--no-session-persistence'], {
      env: envOf(account),
      first: [
        { type: 'control_request', request_id: 'init', request: { subtype: 'initialize' } },
        { type: 'control_request', request_id: 'usage', request: { subtype: 'get_usage' } },
      ],
      onMessage(m) {
        if (m.type !== 'control_response' || m.response?.request_id !== 'usage') return;
        if (m.response.subtype !== 'success') throw new Error(m.response.error || 'No se pudo leer la cuota');
        return m.response.response;
      },
    });
    const rl = res.rate_limits;
    if (!rl?.five_hour && !rl?.seven_day) throw new Error('Claude no ha devuelto su cuota. ¿Has iniciado sesión?');
    const w = (id, label, x) => x && { id, label, pct: x.utilization, resetsAt: x.resets_at ? Date.parse(x.resets_at) : null };
    return { plan: res.subscription_type, windows: [w('short', '5 horas', rl.five_hour), w('week', 'Semana', rl.seven_day)].filter(Boolean), blocked: null };
  },
};
