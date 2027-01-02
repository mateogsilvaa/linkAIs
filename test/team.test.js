// Varias IAs escribiendo a la vez, el tablón, el debate y las pruebas sin gastar cuota.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup, until, T } from './setup.js';
import { overlap, startable } from '../src/zones.js';
import { parseProof, gist } from '../src/proof.js';
import { drawMap, describe as explain } from '../src/map.js';

const W = (key, files, o = {}) => T({ key, title: key, files, needs_review: false, ...o });
const go = async (x) => { const r = await x.plan(); await x.api('POST', `/api/runs/${r.id}/approve`); return r; };
const put = (o, f, s) => { fs.mkdirSync(path.dirname(path.join(o.cwd, f)), { recursive: true }); fs.writeFileSync(path.join(o.cwd, f), s); };
const keyOf = (o) => o.prompt.match(/Tu tarea: (.+)/)?.[1];
const rpc = (o) => async (name, args = {}) => (await (await fetch(o.connections.find((c) => c.name === 'linkais').url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json()).result.content[0].text;
/** Una puerta que se abre cuando han llegado todas: si no van a la vez, no se abre nunca. */
const gate = (n) => { let c = 0, open; const all = new Promise((r) => { open = r; }); return () => { if (++c >= n) open(); return Promise.race([all, new Promise((_, no) => setTimeout(() => no(new Error('no van a la vez')), 30_000).unref())]); }; };

test('zonas: qué se pisa y qué puede empezar', () => {
  const o = (a, b) => overlap({ files: a }, { files: b });
  assert.ok(!o(['src/ui/'], ['src/api'])); assert.ok(o(['src'], ['./src/ui/a.js'])); assert.ok(o(['src/*.css'], ['src/a.js']));
  assert.ok(!o(['src/ui'], ['src/ui2'])); assert.ok(o([], ['a'])); assert.ok(o(['/'], ['a'])); assert.ok(o(['A\\b'], ['a/B/c.js']));
  let id = 0; const t = (key, files, o = {}) => ({ id: ++id, key, kind: 'write', files, depends_on: [], status: 'pending', slot: null, ...o });
  const names = (l) => l.map((x) => `${x.task.key}${x.slot ?? ''}`);
  const all = [t('a', ['a']), t('b', ['b']), t('c', ['b/x']), t('d', ['d']), t('z', ['a', 'b', 'd'], { depends_on: ['a', 'b', 'c', 'd'] })];
  assert.deepEqual(names(startable(all, new Map(), 3)), ['aa', 'bb', 'dc'], 'c espera a b');
  assert.deepEqual(names(startable(all, new Map(), 1)), ['a'], 'de una en una, sin copias');
  all[3].provider = 'local'; assert.deepEqual(names(startable(all, new Map(), 2)), ['aa', 'bb', 'dc'], 'la local no quita el turno'); delete all[3].provider;
  Object.assign(all[0], { status: 'pending', base_sha: 'x', slot: 'b' });
  assert.deepEqual(names(startable(all, new Map(), 2)), ['ab', 'ba'], 'lo que quedó a medias sigue en su copia');
  for (const x of all.slice(0, 4)) x.status = 'done';
  assert.deepEqual(names(startable(all, new Map(), 3)), ['z'], 'la que cierra va en la copia común');
});

test('pruebas: solo órdenes conocidas y dentro del proyecto', () => {
  const d = path.resolve('/p');
  assert.deepEqual(parseProof('cd build/1 && npm test', d), { dir: 'build/1', cmd: 'npm test' });
  assert.deepEqual(parseProof('node --test test/*.test.js', d), { dir: '', cmd: 'node --test test/*.test.js' });
  for (const bad of ['', 'rm -rf /', 'npm test && del x', 'cd ../otro && npm test', 'npm run a;b', 'node --test $(x)', 'npm install x', 'npm test\ndel x']) assert.equal(parseProof(bad, d), null, bad);
  assert.match(gist(`${'ok\n'.repeat(900)}not ok 3 - suma\n  esperaba 4\n${'ok\n'.repeat(900)}`), /not ok 3[\s\S]*esperaba 4/);
  assert.ok(gist('x\n'.repeat(9000)).length < 100);
});

test('plano: primero la zona de cada una, y la IA local solo explica lo que cambia', async (t) => {
  const f = (file, lines, note = '') => ({ file, lines, names: ['hola'], note, head: 'x', hash: file + lines });
  const map = [f('b/grande.js', 900), f('a/mia.js', 20, 'Lo mío')];
  assert.match(drawMap(map, { near: (x) => x.file.startsWith('a/'), max: 60 }), /^- a\/mia\.js \(20 líneas\): Lo mío \[hola\]\nY además: b \(1\)\.$/);
  const x = await setup(t);
  let asked = 0; const ask = async () => { asked++; return '1: Dibuja la pantalla principal'; };
  for (let i = 0; i < 2; i++) await explain(map, { db: x.app.db, projectId: x.id, ask });
  assert.equal(asked, 1);
  assert.equal(x.app.db.get('SELECT text FROM notes').text, 'Dibuja la pantalla principal');
});

describe('equipo', { concurrency: 4 }, () => {
test('escriben a la vez, cada una en su copia, y se hablan por el tablón', async (t) => {
  const meet = gate(3), seen = {}; let x;
  x = await setup(t, { tasks: [W('ui', ['ui']), W('api', ['api']), W('datos', ['datos'], { provider: 'claude', model: 'sonnet' }), W('cierre', ['ui', 'api', 'datos'], { depends_on: ['ui', 'api', 'datos'] })],
    onWrite: async (o) => {
      const k = keyOf(o); seen[k] = o;
      if (k === 'cierre') { assert.deepEqual(['ui', 'api', 'datos'].map((d) => fs.existsSync(path.join(o.cwd, d, 'a.txt'))), [true, true, true]); return put(o, 'ui/fin.txt', 'x'); }
      await meet();
      const say = rpc(o);
      // Otra puede terminar antes y dejar su aviso primero: se lee hasta que llega el mensaje.
      if (k === 'ui') for (let i = 0, a = ''; i < 4 && !/La ruta es/.test(a); i++) seen.answer = a += await say('leer_tablon', { esperar: 20 });
      if (k === 'api') { await new Promise((r) => setTimeout(r, 300)); await say('escribir_tablon', { mensaje: 'La ruta es /datos' }); }
      put(o, `${k}/a.txt`, k);
    } });
  await go(x);
  const r = await x.reach('ready');
  assert.equal(new Set(Object.values(seen).filter((o) => o.cwd).map((o) => o.cwd)).size, 4, 'cuatro copias distintas');
  assert.match(seen.answer, /Codex 2: La ruta es \/datos/);
  assert.match(seen.ui.prompt, /«Codex 1»[\s\S]*Tu zona: ui/);
  assert.match(seen.cierre.prompt, /La ruta es \/datos[\s\S]*He terminado «ui»/, 'quien cierra lee lo hablado');
  assert.deepEqual(r.tasks.map((k) => [k.who, k.status]), [['Codex 1', 'done'], ['Codex 2', 'done'], ['Claude 1', 'done'], ['Codex 1', 'done']]);
  assert.equal(fs.readdirSync(path.join(x.root, 'home', 'worktrees')).length, 1, 'no quedan copias sueltas');
  await x.api('POST', `/api/runs/${r.id}/merge`);
  assert.equal(fs.readFileSync(path.join(x.dir, 'api/a.txt'), 'utf8'), 'api');
});

test('si dos cambian lo mismo, lo junta quien acaba después, sin perder nada', async (t) => {
  const meet = gate(2);
  const x = await setup(t, { tasks: [W('uno', ['uno']), W('dos', ['dos'])], onWrite: async (o) => {
    if (/git no ha sabido unir/.test(o.prompt)) { assert.match(fs.readFileSync(path.join(o.cwd, 'comun.txt'), 'utf8'), /<<<<<<</); return put(o, 'comun.txt', 'uno y dos\n'); }
    await meet(); put(o, 'comun.txt', `${keyOf(o)}\n`);
  } });
  await go(x); const r = await x.reach('ready');
  assert.equal(x.calls.filter((c) => /git no ha sabido unir/.test(c.prompt)).length, 1);
  assert.equal(fs.readFileSync(path.join(r.worktree, 'comun.txt'), 'utf8').trim(), 'uno y dos');
  assert.ok(r.board.some((p) => p.kind === 'choque'));
});

test('parar con dos a medias y seguir: cada una continúa en su copia', async (t) => {
  let hold = true; const resumed = [];
  const x = await setup(t, { tasks: [W('uno', ['uno']), W('dos', ['dos'])], onWrite: async (o) => {
    const k = keyOf(o);
    if (hold) { put(o, `${k}/medio.txt`, k); await new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason))); }
    resumed.push([fs.existsSync(path.join(o.cwd, k, 'medio.txt')), /se paró a medias/.test(o.prompt)]); put(o, `${k}/fin.txt`, k);
  } });
  const run = await go(x);
  await until(() => x.calls.filter((c) => c.mode === 'write').length === 2, 'dos escribiendo');
  await until(() => fs.readdirSync(path.join(x.root, 'home', 'worktrees')).filter((d) => ['uno', 'dos'].some((k) => fs.existsSync(path.join(x.root, 'home', 'worktrees', d, k, 'medio.txt')))).length === 2, 'archivos a medias');
  await x.api('POST', `/api/runs/${run.id}/pause`); await x.reach('paused');
  hold = false;
  await x.api('POST', `/api/runs/${run.id}/resume`);
  const r = await x.reach('ready');
  assert.deepEqual(resumed, [[true, true], [true, true]]);
  for (const f of ['uno/medio.txt', 'uno/fin.txt', 'dos/medio.txt', 'dos/fin.txt']) assert.ok(fs.existsSync(path.join(r.worktree, f)), f);
});

test('si una falla, las demás guardan lo suyo antes de parar', async (t) => {
  const meet = gate(2);
  const x = await setup(t, { tasks: [W('uno', ['uno']), W('dos', ['dos'])], onWrite: async (o) => { await meet(); if (keyOf(o) === 'uno') throw new Error('se ha roto'); await new Promise((r) => setTimeout(r, 400)); put(o, 'dos/a.txt', 'x'); } });
  await go(x); const r = await x.reach('paused');
  assert.deepEqual(r.tasks.map((k) => k.status), ['failed', 'done']);
  assert.ok(fs.existsSync(path.join(r.worktree, 'dos/a.txt')));
  await x.api('POST', `/api/runs/${r.id}/discard`);
  assert.deepEqual(fs.readdirSync(path.join(x.root, 'home', 'worktrees')), []);
});

test('la persona escribe en el tablón y los agentes lo leen', async (t) => {
  let got; const x = await setup(t, { onWrite: async (o) => { got = await rpc(o)('leer_tablon', { esperar: 30 }); put(o, 'a.txt', 'x'); } });
  await assert.rejects(x.api('POST', `/api/projects/${x.id}/board`, { text: 'hola' }), /no hay nadie trabajando/);
  await go(x);
  await until(() => x.calls.some((c) => c.mode === 'write'), 'escribiendo');
  await x.api('POST', `/api/projects/${x.id}/board`, { text: 'Hazlo azul' });
  assert.equal((await x.reach('ready')).board[0].author, 'user');
  assert.match(got, /La persona: Hazlo azul/);
});

test('un plan que se suma no espera si no se pisa con lo que está en marcha', async (t) => {
  const meet = gate(3);
  const x = await setup(t, { tasks: [W('uno', ['uno']), W('dos', ['dos'])], onWrite: async (o) => { await meet(); put(o, `${keyOf(o)}/a.txt`, 'x'); } });
  await go(x);
  await until(() => x.calls.filter((c) => c.mode === 'write').length === 2, 'dos escribiendo');
  const b = await x.plan();
  await x.app.db.update('tasks', b.tasks[0].id, { title: 'tres', files: ['tres'] });
  await x.api('POST', `/api/runs/${b.id}/approve`);
  assert.equal((await x.reach('ready')).tasks.length, 4);
});

test('las pruebas las pasa LinkAIs: si algo se rompe, encarga el arreglo con el fallo', async (t) => {
  const spec = "const t=require('node:test');t('suma',()=>{if(require('fs').existsSync('roto.txt'))throw new Error('SE ROMPE')})";
  const x = await setup(t, { tasks: [W('uno', ['uno'])], check: 'node --test prueba.test.cjs', onWrite: async (o) => { if (/falla\. Encuentra/.test(o.prompt)) return fs.rmSync(path.join(o.cwd, 'roto.txt')); put(o, 'roto.txt', 'x'); } });
  fs.writeFileSync(path.join(x.dir, 'prueba.test.cjs'), spec);
  const { git } = await import('../src/git.js');
  await git(x.dir, 'add', '-A'); await git(x.dir, '-c', 'user.name=a', '-c', 'user.email=a@b', 'commit', '-m', 'p');
  await go(x); const r = await x.reach('ready');
  assert.deepEqual(r.tasks.map((k) => k.status), ['done', 'done']);
  assert.match(r.tasks[1].instructions, /SE ROMPE/);
  assert.deepEqual([r.proof.tries, !!r.proof.bad], [1, false]);
  assert.ok(!fs.existsSync(path.join(r.worktree, 'roto.txt')));
});

test('debate: una propone, la otra contesta y la primera cierra; quien trabaja lo ve', async (t) => {
  const x = await setup(t, { tasks: [W('t1', ['a']), W('t2', ['b'])], opinion: (n) => (n === 1 ? { comment: 'Me quedo la interfaz', changed: true, tasks: [W('t1', ['a'], { title: 'contra' }), W('t3', ['c'])], drop: [] } : { comment: 'De acuerdo, con un ajuste', changed: true, tasks: [W('t1', ['a'], { title: 'final' })], drop: ['t3'] }) });
  const r = await go(x);
  assert.deepEqual(r.tasks.map((k) => k.title), ['final', 't2'], 'solo cambia lo que se dice');
  const debate = x.calls.filter((c) => c.schema?.properties.changed);
  assert.deepEqual(debate.map((c) => c.id), ['codex', 'claude']);
  await x.reach('ready');
  assert.match(x.calls.find((c) => c.mode === 'write').prompt, /Acordado[\s\S]*Claude: De acuerdo[\s\S]*Claude: Propongo este reparto[\s\S]*Codex: Me quedo la interfaz/);
});

test('la tarea que cierra se revisa con lo que hicieron las demás', async (t) => {
  const x = await setup(t, { tasks: [W('uno', ['uno']), W('dos', ['dos']), W('fin', ['uno', 'dos'], { depends_on: ['t0', 'uno', 'dos'], needs_review: true })], onWrite: async (o) => put(o, `${keyOf(o)}/a.txt`, 'x') });
  await go(x); await x.reach('ready');
  const [r, ...more] = x.calls.filter((c) => c.schema?.properties.approved);
  assert.equal(more.length, 0, 'una sola revisión');
  for (const f of ['uno/a.txt', 'dos/a.txt', 'fin/a.txt']) assert.match(r.prompt, new RegExp(`diff --git a/${f}`));
});

const roomy = (d) => { const q = fs.statfsSync(d); return q.bavail * q.bsize > 11e9; }; // con el disco casi lleno se comparten
test('en una carpeta sin git, con archivos pesados, cada copia lleva los suyos', async (t) => {
  const meet = gate(2), dir2 = {};
  const x = await setup(t, { tasks: [W('uno', ['uno']), W('dos', ['dos'])], onWrite: async (o) => { await meet(); const k = keyOf(o); const b = fs.statSync(path.join(o.cwd, 'pesado.bin')); assert.equal(b.size, 21e6); if (roomy(o.cwd)) assert.equal(b.nlink, 1, 'lo que escriba encima no lo ve nadie más'); assert.equal(fs.statSync(path.join(dir2.path, 'pesado.bin')).nlink, 1); await new Promise((ok) => setTimeout(ok, 300)); put(o, `${k}/a.txt`, k); if (k === 'dos') put(o, 'pesado.bin', 'nuevo'); } });
  dir2.path = path.join(x.root, 'sin git'); fs.mkdirSync(dir2.path);
  fs.writeFileSync(path.join(dir2.path, 'hola.js'), 'export const a = 1;\n'); fs.writeFileSync(path.join(dir2.path, 'pesado.bin'), Buffer.alloc(21e6));
  const { id } = await x.api('POST', '/api/projects', { name: 'Q', path: dir2.path });
  const st = () => x.api('GET', `/api/projects/${id}`);
  await x.api('POST', `/api/projects/${id}/messages`, { text: 'haz algo' });
  const plan = await until(async () => { const s = await st(); return !s.chatting && s.runs[0]; }, 'plan');
  await x.api('POST', `/api/runs/${plan.id}/approve`);
  const r = await until(async () => { const q = (await st()).runs[0]; assert.notEqual(q.status, 'paused', q.error); return q.status === 'ready' && q; }, 'listo');
  await x.api('POST', `/api/runs/${r.id}/merge`);
  assert.deepEqual(['uno/a.txt', 'dos/a.txt', 'pesado.bin'].map((f) => fs.readFileSync(path.join(dir2.path, f), 'utf8')), ['uno', 'dos', 'nuevo']);
  assert.ok(!fs.existsSync(path.join(dir2.path, '.git')));
});
});
