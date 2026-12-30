import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { discover, publicView, claudeConfig, codexConfig } from '../src/connections.js';
import { T, setup } from './setup.js';

const SAVE = { coordinator: 'claude', coordinatorModel: '', secondOpinion: true, notes: '', maxTasks: 8, weeklyTokens: { claude: 0, codex: 0 } };
describe('conexiones, memoria y privacidad', { concurrency: 5 }, () => {
test('conexiones: solo las activadas, solo tras aprobar, y sin enseñar claves', async (t) => {
  const link = { name: 'agenda', from: ['claude'], kind: 'stdio', command: 'C:/x/node.exe', args: ['s.js', '--token=SECRETO'], env: { CLAVE: 'SECRETO' } };
  const x = await setup(t, { links: [link], tasks: [T({ connections: ['agenda', 'inventada'] })] });
  assert.deepEqual((await x.plan()).tasks[0].connections, [], 'sin activarla no entra en el plan');
  await x.api('PUT', `/api/projects/${x.id}/settings`, { ...SAVE, connections: ['agenda'], web: true });
  assert.doesNotMatch(JSON.stringify(await x.api('GET', `/api/projects/${x.id}/connections`)), /SECRETO/);
  const run = await x.plan();
  assert.deepEqual(run.tasks[0].connections, ['agenda']);
  assert.ok(x.calls.every((c) => !c.connections?.length), 'antes de aprobar ninguna IA la recibe');
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await x.reach('ready');
  const w = x.calls.find((c) => c.mode === 'write');
  assert.equal(w.connections[0].name, 'agenda');
  assert.equal(w.web, true);
  assert.ok(x.calls.filter((c) => c.schema?.properties.approved).every((c) => !c.connections?.length), 'quien revisa tampoco');
});

test('si falta una conexión del plan, el trabajo se pausa sin empezar', async (t) => {
  const links = [{ name: 'agenda', from: ['codex'], kind: 'http', url: 'https://x.test/mcp', headers: {} }];
  const x = await setup(t, { links, tasks: [T({ connections: ['agenda'] })] });
  await x.api('PUT', `/api/projects/${x.id}/settings`, { ...SAVE, connections: ['agenda'] });
  const run = await x.plan();
  links.length = 0;
  await x.api('POST', `/api/runs/${run.id}/approve`);
  assert.match((await x.reach('paused')).error, /Faltan conexiones.*agenda/);
  assert.ok(!x.calls.some((c) => c.mode === 'write'));
});

test('lee las conexiones de los dos programas y no pone claves en la línea de comandos', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-home-'));
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { a: { command: 'node', args: ['a.js'], env: { K: 'SECRETO' } }, 'mal nombre': { command: 'x' } } }));
  const listCodex = async () => [{ name: 'a', enabled: true, transport: { type: 'stdio', command: 'otro' } }, { name: 'web', enabled: true, transport: { type: 'streamable_http', url: 'https://x.test/mcp?k=SECRETO', http_headers: { Auth: 'SECRETO' } } }, { name: 'node_repl', enabled: true, transport: { type: 'stdio', command: 'x' } }];
  const defs = await discover(null, { home, listCodex });
  fs.rmSync(home, { recursive: true });
  assert.deepEqual(defs.map((d) => [d.name, d.from]), [['a', ['claude', 'codex']], ['web', ['codex']]]);
  assert.doesNotMatch(JSON.stringify(defs.map(publicView)), /SECRETO/);
  const c = codexConfig([defs[0], { ...defs[1], url: 'https://x.test/mcp' }]);
  assert.doesNotMatch(c.args.join(' '), /SECRETO/);
  assert.equal(c.env.K, 'SECRETO');
  assert.equal(claudeConfig(defs).mcpServers.a.env.K, 'SECRETO');
});

test('Claude y Codex pueden pedir cosas pequeñas a la IA local, solo mientras dura la tarea', async (t) => {
  let url, asked, first, leaked, gone;
  const rpc = async (method, params) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); return r.ok ? (await r.json()).result : r.status; };
  const pedir = (args) => rpc('tools/call', { name: 'pedir', arguments: args });
  const x = await setup(t, {
    local: { models: async () => [{ id: 'q', isDefault: true, efforts: [] }], room: async () => 3000, run: async (o) => { asked = o.prompt; return { text: 'resumen', usage: { model: 'q', fresh: 7, cached: 0, output: 3 } }; } },
    onWrite: async (o) => {
      if (o.mode !== 'write') return;
      url = o.connections.find((c) => c.name === 'ia_local').url;
      assert.match(o.prompt, /«pedir»/);
      fs.writeFileSync(path.join(o.cwd, 'a.txt'), 'x'); fs.writeFileSync(path.join(o.cwd, '.env'), 'CLAVE=1');
      fs.writeFileSync(path.join(o.cwd, 'largo.log'), `INICIO${'.'.repeat(9000)}FIN`);
      assert.equal((await rpc('tools/list')).tools[0].name, 'pedir');
      first = await pedir({ encargo: 'Resume', archivos: ['largo.log', 'no-existe.txt'] });
      leaked = await pedir({ encargo: 'Lee', archivos: ['.env', '../../fuera.txt'] });
      fs.rmSync(path.join(o.cwd, '.env'));
    },
  });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`); await x.reach('ready');
  assert.match(first.content[0].text, /^resumen[\s\S]*principio y el final de: largo\.log[\s\S]*no-existe\.txt/);
  assert.match(asked, /INICIO[\s\S]*FIN/); assert.ok(asked.length < 3000);
  assert.ok(leaked.isError, 'ni secretos ni nada de fuera');
  gone = await rpc('tools/list'); assert.equal(gone, 404);
  assert.ok((await x.state()).usage.some((u) => u.provider === 'local' && u.role === 'ayudar'));
});

test('privacidad: una IA sin permiso no recibe nada del proyecto', async (t) => {
  const x = await setup(t, { tasks: [T(), T({ key: 't2', kind: 'research', provider: 'claude' })] });
  await x.api('PUT', `/api/projects/${x.id}/settings`, { ...SAVE, allow: { claude: false, codex: true } });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await x.reach('ready');
  assert.ok(x.calls.length >= 4);
  assert.ok(x.calls.every((c) => c.id === 'codex'));
});

test('memoria y resultados llegan a la siguiente planificación', async (t) => {
  let n = 0;
  const x = await setup(t, { remember: ['Usamos SQLite, no Postgres'], approve: () => ++n > 1 });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await x.reach('ready');
  assert.match(x.calls.find((c) => c.mode === 'write').prompt, /SQLite, no Postgres/);
  const [r] = await x.api('GET', '/api/record');
  assert.deepEqual([r.provider, r.n, r.reviewed, r.first, r.bad, r.tokens], ['codex', 1, 1, 0, 0, 220]);
  await x.plan();
  const p = x.calls.filter((c) => c.schema?.properties.has_plan).at(-1).prompt;
  assert.match(p, /0 de 1 aprobadas a la primera/);
  const { memory } = (await x.state()).project;
  assert.equal(memory.length, 1, 'no se repite');
  await x.api('POST', `/api/projects/${x.id}/forget`, { id: memory[0].id });
  assert.equal((await x.state()).project.memory.length, 0);
});
});
