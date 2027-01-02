// El tablón como conversación, la puerta de salida y lo que se reparte a la IA local.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setup, T } from './setup.js';
import { createBoard } from '../src/board.js';
import { createWatch, touched } from '../src/watch.js';
import { light, chain } from '../src/orchestrator.js';
import { git } from '../src/git.js';

const W = (key, files, o = {}) => T({ key, title: key, files, needs_review: false, ...o });
const put = (o, f, s) => { fs.mkdirSync(path.dirname(path.join(o.cwd, f)), { recursive: true }); fs.writeFileSync(path.join(o.cwd, f), s); };
const keyOf = (o) => o.prompt.match(/Tu tarea: (.+)/)?.[1];
const go = async (x) => { const r = await x.plan(); await x.api('POST', `/api/runs/${r.id}/approve`); return r; };
const send = async (url, body) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const say = (o, args) => send(o.hook, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'escribir_tablon', arguments: args } }).then((r) => r.result.content[0].text);
const step = (o, m = {}) => send(o.hook, { hook_event_name: 'PostToolUse', tool_name: 'Read', tool_input: {}, ...m }).then((r) => r.hookSpecificOutput?.additionalContext ?? '');
const stop = (o, text = 'Mi resumen') => send(o.hook, { hook_event_name: 'Stop', last_assistant_message: text }).then((r) => r.reason ?? null);
const wait = async (fn) => { for (let i = 0; i < 400; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } assert.fail('no llega'); };
const num = (s, re) => Number(s.match(new RegExp(`#(\\d+) [^\\n]*${re}`))[1]);

describe('tablón', { concurrency: 4 }, () => {
test('un hilo se queda abierto hasta que se contesta o se acuerda', async (t) => {
  const x = await setup(t), b = createBoard({ db: x.app.db, emit: () => {} });
  const team = [{ id: 1, who: 'Codex 1' }, { id: 2, who: 'Claude 1' }];
  const seat = (id) => b.seat({ projectId: x.id, runId: 9, taskId: id, author: 'codex', who: team[id - 1].who, mates: () => team.filter((m) => m.id !== id) });
  const one = seat(1), two = seat(2);
  one.write({ text: '¿JSON o CSV?', kind: 'pregunta', to: 'claude 1' });
  assert.match(two.unread(), /pregunta · Codex 1 a Claude 1: ¿JSON o CSV\?  ← para ti/);
  const [q] = two.debts(); assert.equal(one.debts().length, 0);
  two.write({ text: 'JSON', kind: 'respuesta', replyTo: q.id });
  assert.equal(b.open(9).length, 0); assert.match(one.unread(), /JSON/);
  // No estar de acuerdo con algo ya dicho abre otro hilo, y toca contestar por turnos.
  one.write({ text: 'Mejor CSV: son 2 GB', kind: 'desacuerdo', replyTo: q.id });
  const [d] = two.debts(); assert.match(d.text, /^Sobre #\d+: Mejor CSV/);
  two.write({ text: 'Entonces JSON por líneas', kind: 'respuesta', replyTo: d.id });
  assert.equal(two.debts().length, 0); assert.equal(one.debts()[0].id, d.id, 'sigue abierto y ahora le toca a la otra');
  one.write({ text: 'No me sirve', kind: 'respuesta', replyTo: d.id });
  assert.match(two.write({ text: 'A mí sí', kind: 'respuesta', replyTo: d.id }), /decide «Claude 1»/);
  two.write({ text: 'JSON por líneas', kind: 'acuerdo', replyTo: d.id });
  assert.equal(b.open(9).length, 0);
  assert.match(b.digest(9), /^Acordado \(cúmplelo\):\n.*ACUERDO · Claude 1 a Codex 1 .*JSON por líneas/);
  assert.match(one.write({ text: '¿Y tú?', kind: 'pregunta', to: 'Codex 7' }), /«Codex 7» no está trabajando/);
});

test('se escriben a mitad de trabajo, no acaban sin contestar y lo acordado llega a quien cierra', async (t) => {
  const seen = {}; let asked, x;
  const both = []; const meet = (k) => { both.push(k); return wait(() => both.length >= 2); };
  x = await setup(t, { tasks: [W('ui', ['ui']), W('api', ['api']), W('cierre', ['ui', 'api'], { depends_on: ['ui', 'api'] })], onWrite: async (o) => {
    const k = keyOf(o); if (k === 'cierre') { seen.cierre = o.prompt; return put(o, 'ui/fin.txt', 'x'); }
    await meet(k);
    if (k === 'ui') {
      await say(o, { mensaje: 'Devuelves la fecha como texto: no puedo ordenar. Propongo milisegundos', tipo: 'desacuerdo', para: 'Codex 2' });
      asked = true;
      const news = await wait(() => step(o)); // le llega sin mirar el tablón
      await say(o, { mensaje: 'fecha: número en milisegundos', tipo: 'acuerdo', responde_a: num(news, 'respuesta') });
    } else {
      await wait(() => asked);
      seen.stop = await stop(o); // quiere acabar, pero le han escrito
      assert.match(seen.stop, /Contesta a cada uno[\s\S]*desacuerdo · Codex 1 a Codex 2[\s\S]*Propongo milisegundos/);
      await say(o, { mensaje: 'Tienes razón, lo cambio', responde_a: num(seen.stop, 'desacuerdo') });
      assert.equal(await stop(o), null, 'ya puede acabar');
    }
    put(o, `${k}/a.txt`, k);
  } });
  await go(x); const r = await x.reach('ready');
  assert.match(seen.cierre, /Acordado \(cúmplelo\):\n.*fecha: número en milisegundos/);
  assert.match(r.tasks[1].result, /^Mi resumen\n\n\*\*Al cerrar:\*\* hecho$/, 'se guarda el resumen, no la despedida');
  assert.ok(!r.board.some((p) => p.open));
});

test('las pruebas y la revisión se pasan con la sesión abierta, y quien escribió puede defenderse', async (t) => {
  const got = []; let n = 0;
  const x = await setup(t, { tasks: [W('uno', ['uno'], { needs_review: true })], check: 'node --test prueba.test.cjs', approve: () => ++n > 1, onWrite: async (o) => {
    if (o.mode !== 'write') return;
    put(o, 'roto.txt', 'x');
    got.push(await stop(o)); fs.rmSync(path.join(o.cwd, 'roto.txt')); put(o, 'uno/a.txt', 'a');
    got.push(await stop(o));
    await say(o, { mensaje: 'Lo otro no: rompería la API', responde_a: Number(got[1].match(/responde_a (\d+)/)[1]) }); put(o, 'uno/b.txt', 'b');
    got.push(await stop(o));
  } });
  fs.writeFileSync(path.join(x.dir, 'prueba.test.cjs'), "require('node:test')('suma',()=>{if(require('fs').existsSync('roto.txt'))throw new Error('SE ROMPE')})");
  await git(x.dir, 'add', '-A'); await git(x.dir, '-c', 'user.name=a', '-c', 'user.email=a@b', 'commit', '-m', 'p');
  await go(x); const r = await x.reach('ready');
  assert.match(got[0], /Ahora falla:[\s\S]*SE ROMPE/); assert.match(got[1], /falta algo/); assert.equal(got[2], null);
  assert.equal(x.calls.filter((c) => c.mode === 'write').length, 1, 'una sola sesión: no vuelve a leerlo todo');
  const looks = x.calls.filter((c) => c.schema?.properties.approved);
  assert.equal(looks.length, 2); assert.ok(!looks[1].prompt.includes('uno/a.txt') && looks[1].prompt.includes('uno/b.txt'), 'solo lo corregido'); assert.match(looks[0].prompt, /<peticion>\nhaz algo\n/); assert.match(looks[0].prompt, /ya ha ejecutado «node --test/); assert.match(looks[1].prompt, /segunda vuelta[\s\S]*rompería la API/);
  assert.deepEqual([r.tasks.length, r.tasks[0].review.approved, !!r.tasks[0].fixed], [1, true, true]);
  assert.deepEqual(r.board.filter((p) => p.author !== 'system').map((p) => p.kind), ['revision', 'respuesta', 'mensaje']);
});

test('si entra en la zona de otra, las dos lo saben', async (t) => {
  const seen = {}, both = [];
  const x = await setup(t, { tasks: [W('ui', ['ui/']), W('api', ['api'])], onWrite: async (o) => {
    const k = keyOf(o); both.push(k); await wait(() => both.length >= 2);
    if (k === 'ui') { seen.ui = await step(o, { tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Update File: api/ruta.js\n@@' } }); seen.done = true; } else seen.api = await wait(() => step(o));
    put(o, `${k}/a.txt`, k); await wait(() => seen.api);
  } });
  await go(x); await x.reach('ready');
  assert.match(seen.ui, /«api\/ruta\.js» es de la zona de Codex 2/);
  assert.match(seen.api, /LinkAIs a Codex 2: Codex 1 está cambiando «api\/ruta\.js»[^\n]*para ti/);
});

test('la IA local escribe lo sencillo; si no puede, lo hace otra', async (t) => {
  const local = (text) => ({ models: async () => [{ id: 'q', isDefault: true, efforts: [] }], status: async () => ({ roles: [] }), run: async (o) => ({ text: typeof text === 'function' ? text(o.prompt) : text, usage: { model: 'q', fresh: 1, cached: 0, output: 1 } }) });
  const task = W('doc', ['docs/uso.md', 'docs/datos.json'], { provider: 'local', model: 'q' });
  const file = (r, f) => fs.readFileSync(path.join(r.worktree, f), 'utf8');
  const a = await setup(t, { tasks: [task], local: local('Claro:\n=== docs/uso.md ===\n# Uso\n\nHola\n=== fin ===\n=== ./docs/datos.json ===\n```json\n[1]\n```\n=== fin ===\n=== ../fuera.md ===\nx\n=== fin ===') });
  await go(a); const r = await a.reach('ready');
  assert.deepEqual([file(r, 'docs/uso.md'), file(r, 'docs/datos.json')], ['# Uso\n\nHola\n', '[1]\n']);
  assert.ok(!a.calls.some((c) => c.mode === 'write'), 'sin gastar cuota'); assert.ok(!fs.existsSync(path.join(r.worktree, '../fuera.md')));
  const b = await setup(t, { tasks: [task], local: local('=== docs/uso.md ===\n# Uso\n=== fin ===\n=== docs/datos.json ===\n{mal\n=== fin ===') });
  await go(b); const s = await b.reach('ready');
  assert.equal(s.tasks[0].provider, 'codex'); assert.equal(b.calls.filter((c) => c.mode === 'write').length, 1);
  assert.ok((await b.state()).messages.some((m) => /La IA local no ha podido/.test(m.text)));
  const c = await setup(t, { tasks: [task], local: local((p) => `=== docs/uso.md ===\n# Uso\n=== fin ===\n=== docs/datos.json ===\n${/no es JSON válido/.test(p) ? '[2]' : '{mal'}\n=== fin ===`) });
  await go(c); const u = await c.reach('ready');
  assert.equal(file(u, 'docs/datos.json'), '[2]\n', 'se le dice qué falló y lo corrige'); assert.equal(u.tasks[0].provider, 'local');
});

test('reparto: qué es sencillo, cadenas largas y esfuerzo', async (t) => {
  assert.ok(light({ files: ['a.md', 'd/b.json'] }));
  for (const files of [[], ['a.js'], ['package.json'], ['docs/'], ['*.md'], ['a.md', 'b.md', 'c.md', 'd.md']]) assert.ok(!light({ files }), files.join());
  assert.equal(chain([W('a', []), W('b', [], { depends_on: ['a'] }), W('c', [], { depends_on: ['a', 'b'] })]), 3);
  const x = await setup(t), all = (tasks) => x.app.orch.normalizePlan({ title: 'p', summary: '', tasks }, { settings: { maxTasks: 8, connections: [] } }, [{ id: 'codex', models: [{ id: 'cx', isDefault: true, efforts: ['low'] }] }]).tasks.map((k) => k.needs_review);
  const R = { needs_review: true };
  assert.deepEqual(all([W('a', ['a'], R), W('b', ['b'], R), W('z', [], { ...R, depends_on: ['a', 'b'] })]), [false, false, true], 'una revisión del conjunto');
  assert.deepEqual(all([W('a', ['a'], R), W('b', ['b'], R)]), [true, true], 'sin quien cierre, cada una la suya');
  const models = [{ id: 'cx', isDefault: true, efforts: ['low', 'medium', 'high', 'xhigh'] }];
  const plan = (o) => x.app.orch.normalizePlan({ title: 'p', summary: '', tasks: [T({ effort: 'xhigh', ...o })] }, { settings: { maxTasks: 8, connections: [] } }, [{ id: 'codex', models }]).tasks[0].effort;
  assert.deepEqual([plan({ needs_review: false }), plan({ needs_review: true }), plan({ effort: 'low' })], ['medium', 'high', 'low']);
});

test('una lectura enorme se frena una vez, y las rutas se reconocen', (t) => {
  const dir = fs.mkdtempSync(path.join(process.env.TEMP ?? '/tmp', 'aip-watch-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'g.js'), 'x'.repeat(90_000)); fs.writeFileSync(path.join(dir, 'p.js'), 'x');
  const w = createWatch({ cwd: dir, local: true, task: {}, mates: () => [], seat: {} }), read = (f, o) => w.before({ tool_name: 'Read', tool_input: { file_path: path.join(dir, f), ...o } });
  assert.equal(read('g.js', { limit: 50 }), null); assert.match(read('g.js'), /88 KB[\s\S]*«pedir»/); assert.equal(read('g.js'), null); assert.equal(read('p.js'), null); assert.equal(read('no.js'), null);
  assert.deepEqual(touched({ tool_name: 'Edit', tool_input: { file_path: path.join(dir, 'a', 'b.js') } }, dir), ['a/b.js']);
  assert.deepEqual(touched({ tool_name: 'Edit', tool_input: { file_path: path.join(dir, '..', 'b.js') } }, dir), []);
});

test('el aviso de Codex llega, y sin LinkAIs no molesta', async (t) => {
  const got = []; const s = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { got.push(JSON.parse(b)); r.end('{"decision":"block","reason":"ñ"}'); }); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${s.address().port}/mcp/x`;
  const run = (input) => new Promise((ok) => { const c = spawn(process.execPath, [new URL('../src/hook.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1').replaceAll('%20', ' '), url]); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.on('close', (code) => ok([code, out])); c.stdin.end(input); });
  assert.deepEqual(await run('{"hook_event_name":"Stop","tool_response":"enorme"}'), [0, '{"decision":"block","reason":"ñ"}']);
  assert.deepEqual(got, [{ hook_event_name: 'Stop' }]);
  s.close(); s.closeAllConnections();
  assert.deepEqual(await run('{"hook_event_name":"Stop"}'), [0, '']); assert.deepEqual(await run('nada'), [0, '']);
});
});
