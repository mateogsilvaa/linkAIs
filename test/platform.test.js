import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { git, prepareRepo } from '../src/git.js';
import { citedFiles } from '../src/providers/local.js';
import { T, until, setup } from './setup.js';

describe('plataforma', { concurrency: 5 }, () => {
test('plan, aprobación, revisión cruzada e integración', async (t) => {
  const x = await setup(t);
  const run = await x.plan();
  assert.equal(run.status, 'proposed');
  assert.ok(!x.calls.some((c) => c.mode === 'write'), 'nada escribe antes de aprobar');
  await x.api('POST', `/api/runs/${run.id}/approve`);
  const ready = await x.reach('ready');
  assert.equal(ready.tasks[0].review.by, 'claude');
  assert.equal(fs.readdirSync(x.dir).filter((f) => f.endsWith('.txt')).length, 0, 'el proyecto no cambia hasta integrar');
  assert.match((await x.api('GET', `/api/runs/${run.id}/diff`)).diff, /new file/);
  await x.api('POST', `/api/runs/${run.id}/merge`);
  assert.equal(fs.readdirSync(x.dir).filter((f) => f.endsWith('.txt')).length, 1);
  assert.equal(await git(x.dir, 'branch', '--list', 'aip/*'), '');
  assert.ok(!fs.existsSync(ready.worktree));
  assert.ok((await x.state()).usage.length >= 3);
  const [one, all] = await Promise.all([x.api('GET', `/api/projects/${x.id}/usage`), x.api('GET', '/api/usage')]);
  const sum = (rows) => rows.reduce((a, r) => a + r.tokens, 0);
  assert.equal(sum(one.daily), 110 * x.calls.length);
  assert.equal(sum(all.projects), sum(one.roles));
});

test('sin la otra IA la autorrevisión queda marcada y no cuenta como acierto', async (t) => {
  const x = await setup(t);
  const run = await x.plan();
  await x.api('PUT', '/api/limits', { claude: { short: 5, week: 5 }, codex: { short: 80, week: 80 } });
  await x.api('POST', `/api/runs/${run.id}/approve`);
  const r = await x.reach('ready');
  assert.equal(r.tasks[0].provider, 'codex');
  assert.equal(r.tasks[0].review.by, 'codex');
  assert.match(r.tasks[0].review.self, /Claude ha llegado a tu tope/);
  assert.match((await x.state()).messages.at(-1).text, /Sin revisión cruzada en una tarea/);
  const [rec] = await x.api('GET', '/api/record');
  assert.deepEqual([rec.n, rec.reviewed, rec.first, rec.bad], [1, 0, 0, 0]);
});

test('la carga de la IA local no cuenta en el límite de «Mejorar»', async (t) => {
  const { createServer } = await import('node:http');
  let load = 300, write = 0;
  const ollama = createServer(async (q, r) => {
    for await (const _ of q);
    await new Promise((ok) => setTimeout(ok, q.url === '/api/generate' ? load : write));
    r.end(JSON.stringify(q.url === '/api/chat' ? { model: 'm', message: { content: 'mejor' } } : q.url === '/api/tags' ? { models: [{ name: 'm', size: 1 }] } : {}));
  });
  await new Promise((r) => ollama.listen(0, '127.0.0.1', r));
  t.after(() => { ollama.closeAllConnections(); ollama.close(); });
  process.env.AIP_OLLAMA = `http://127.0.0.1:${ollama.address().port}`;
  const { local } = await import('../src/providers/local.js?limite');
  delete process.env.AIP_OLLAMA;
  assert.equal((await local.run({ prompt: 'x', model: 'm', writeMs: 150 })).text, 'mejor');
  load = 0; write = 400;
  await assert.rejects(local.run({ prompt: 'x', model: 'm', writeMs: 150 }), { name: 'TimeoutError' });
});

test('una revisión negativa provoca una corrección y otra revisión', async (t) => {
  let n = 0;
  const x = await setup(t, { approve: () => ++n > 1 });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  const r = await x.reach('ready');
  assert.equal(r.tasks[0].review.approved, true);
  assert.equal(x.calls.filter((c) => c.mode === 'write').length, 2);
});

test('si una IA llega al tope, la tarea pasa a la otra; si llegan las dos, se pausa y se reanuda', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: false })] });
  const run = await x.plan();
  await x.api('PUT', '/api/limits', { claude: { short: 80, week: 80 }, codex: { short: 80, week: 5 } });
  await x.api('POST', `/api/runs/${run.id}/approve`);
  assert.equal((await x.reach('ready')).tasks[0].provider, 'claude');
  await x.api('POST', `/api/runs/${run.id}/discard`);
  await x.api('PUT', '/api/limits', { claude: { short: 80, week: 80 }, codex: { short: 80, week: 80 } });
  const run2 = await x.plan();
  await x.api('PUT', '/api/limits', { claude: { short: 5, week: 5 }, codex: { short: 5, week: 5 } });
  await x.api('POST', `/api/runs/${run2.id}/approve`);
  assert.match((await x.reach('paused')).error, /tope/);
  await x.api('PUT', '/api/limits', { claude: { short: 80, week: 80 }, codex: { short: 80, week: 80 } });
  await x.api('POST', `/api/runs/${run2.id}/resume`);
  await x.reach('ready');
});

test('el tope corta una tarea a medias y al reanudar sigue con lo que había', async (t) => {
  let block = true;
  const x = await setup(t, { tasks: [T({ needs_review: false })], onWrite: (o) => {
    if (!block) return fs.writeFileSync(path.join(o.cwd, 'bueno.txt'), 'x');
    fs.writeFileSync(path.join(o.cwd, 'a-medias.txt'), 'x');
    return new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(o.signal.reason)));
  } });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await until(() => x.calls.some((c) => c.mode === 'write'), 'escribiendo');
  await x.api('PUT', '/api/limits', { claude: { short: 5, week: 5 }, codex: { short: 5, week: 5 } });
  assert.equal((await x.reach('paused')).tasks[0].status, 'pending');
  block = false;
  await x.api('PUT', '/api/limits', { claude: { short: 80, week: 80 }, codex: { short: 80, week: 80 } });
  await x.api('POST', `/api/runs/${run.id}/resume`);
  await x.reach('ready');
  const { stat } = await x.api('GET', `/api/runs/${run.id}/diff`);
  assert.match(stat, /bueno/);
  assert.match(stat, /a-medias/);
  assert.match(x.calls.at(-1).prompt, /se paró a medias/);
});

test('tope de tokens por proyecto', async (t) => {
  const x = await setup(t, { tasks: [] });
  const { project } = await x.state();
  await x.api('PUT', `/api/projects/${x.id}/settings`, { ...project.settings, weeklyTokens: { claude: 50, codex: 50 } });
  await x.plan(); await x.plan(); await x.plan();
  assert.match((await x.state()).messages.at(-1).text, /tope semanal de este proyecto/);
  assert.equal(x.calls.length, 2);
});

test('un plan nuevo continúa sobre un resultado sin integrar', async (t) => {
  const x = await setup(t);
  const a = await x.plan();
  await x.api('POST', `/api/runs/${a.id}/approve`);
  await x.reach('ready');
  const b = await x.plan();
  await x.api('POST', `/api/runs/${b.id}/approve`);
  await x.reach('ready');
  await x.api('POST', `/api/runs/${b.id}/merge`);
  assert.equal(fs.readdirSync(x.dir).filter((f) => f.endsWith('.txt')).length, 2);
});

test('integrar no pisa cambios sin guardar ni deja un conflicto a medias', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: false })], onWrite: (o) => fs.writeFileSync(path.join(o.cwd, 'c.txt'), 'agente\n') });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await x.reach('ready');
  fs.writeFileSync(path.join(x.dir, 'c.txt'), 'persona\n');
  await git(x.dir, 'add', 'c.txt');
  await assert.rejects(x.api('POST', `/api/runs/${run.id}/merge`), /aún no lo tiene guardado/);
  await git(x.dir, 'commit', '-m', 'mio');
  await assert.rejects(x.api('POST', `/api/runs/${run.id}/merge`), /Hay que juntar las dos versiones/);
  assert.equal(await git(x.dir, 'status', '--porcelain'), '');
  assert.equal(fs.readFileSync(path.join(x.dir, 'c.txt'), 'utf8').trim(), 'persona');
});

test('planes no válidos: ciclos, exceso de tareas y modelos inventados', async (t) => {
  const x = await setup(t);
  const project = (await x.state()).project;
  const squad = [{ id: 'codex', blocked: null, models: [{ id: 'cx', isDefault: true, efforts: ['low'] }] }];
  const norm = (tasks) => x.app.orch.normalizePlan({ title: 'P', summary: '', tasks }, project, squad);
  assert.throws(() => norm([T({ depends_on: ['t2'] }), T({ key: 't2', depends_on: ['t1'] })]), /circulares/);
  assert.throws(() => norm(Array.from({ length: 9 }, (_, i) => T({ key: `k${i}` }))), /máximo/);
  const [r] = norm([T({ provider: 'claude', model: 'inventado', effort: 'ultra' })]).tasks;
  assert.deepEqual([r.provider, r.model, r.effort], ['codex', 'cx', '']);
});

test('carpeta local sin git: trabaja, integra y no deja nada suyo dentro', async (t) => {
  const x = await setup(t, { onWrite: (o) => fs.writeFileSync(path.join(o.cwd, 'a.txt'), 'de la IA\r\n') });
  const d = path.join(x.root, 'local [1]');
  fs.mkdirSync(path.join(d, 'node_modules'), { recursive: true }); fs.mkdirSync(path.join(d, 'datos'));
  fs.writeFileSync(path.join(d, 'a.txt'), 'antes\r\n'); fs.writeFileSync(path.join(d, '.env'), 'CLAVE=1');
  fs.writeFileSync(path.join(d, 'node_modules', 'x.js'), ''); fs.writeFileSync(path.join(d, 'datos', 'grande.bin'), Buffer.alloc(21e6));
  const { id } = await x.api('POST', '/api/projects', { name: 'L', path: d });
  const state = () => x.api('GET', `/api/projects/${id}`);
  assert.equal((await state()).project.local, true);
  assert.equal((await state()).messages.length, 0);
  const work = async () => {
    await x.api('POST', `/api/projects/${id}/messages`, { text: 'haz algo' });
    await until(async () => !(await state()).chatting, 'chat');
    const run = (await state()).runs[0];
    await x.api('POST', `/api/runs/${run.id}/approve`);
    return until(async () => { const r = (await state()).runs[0]; return ['ready', 'paused'].includes(r.status) && r; }, 'listo');
  };
  fs.writeFileSync(path.join(d, 'mio.txt'), 'escrito a mano');
  const run = await work();
  assert.equal(run.status, 'ready', run.error);
  assert.deepEqual(fs.readdirSync(run.worktree).sort(), ['.git', 'a.txt', 'datos', 'mio.txt']);
  assert.equal(fs.statSync(path.join(run.worktree, 'datos', 'grande.bin')).size, 21e6);
  assert.doesNotMatch((await x.api('GET', `/api/runs/${run.id}/diff`)).stat, /grande/);
  assert.match(x.calls.find((c) => c.mode === 'write').prompt, /carpeta original.*sí lleva 1 archivos pesados/);
  assert.equal(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'antes\r\n');
  fs.writeFileSync(path.join(d, 'mio.txt'), 'cambiado mientras tanto');
  await x.api('POST', `/api/runs/${run.id}/merge`);
  assert.equal(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'de la IA\r\n');
  assert.equal(fs.readFileSync(path.join(d, 'mio.txt'), 'utf8'), 'cambiado mientras tanto');
  assert.deepEqual(fs.readdirSync(d).sort(), ['.env', 'a.txt', 'datos', 'mio.txt', 'node_modules']);
});

test('carpeta local: al prepararla cuenta cómo va', async (t) => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-avance-')), dir = path.join(top, 'mía');
  t.after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
  fs.mkdirSync(dir);
  for (let i = 0; i < 400; i++) fs.writeFileSync(path.join(dir, `año ${i}.txt`), `${i}`.repeat(50));
  const steps = [];
  await prepareRepo(dir, path.join(top, 'git'), (e) => steps.push(e));
  assert.deepEqual([...new Set(steps.map((e) => e.phase))], ['scan', 'copy', 'save']);
  const copy = steps.filter((e) => e.phase === 'copy');
  assert.ok(copy.length > 1 && copy.at(-1).done > 0, 'el avance se mueve');
  assert.ok(copy.every((e) => e.total === 400 && e.done <= 400 && e.part >= 0 && e.part <= 1));
});

test('carpeta local: las IAs cambian un archivo pesado, sin pisar uno que tú hayas tocado', async (t) => {
  const x = await setup(t, { onWrite: (o) => fs.writeFileSync(path.join(o.cwd, 'ñ [1] #.bin'), 'nuevo') });
  const d = path.join(x.root, 'local'); fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'a.txt'), 'x'); fs.writeFileSync(path.join(d, 'ñ [1] #.bin'), Buffer.alloc(21e6));
  const { id } = await x.api('POST', '/api/projects', { name: 'L', path: d });
  const last = async () => (await x.api('GET', `/api/projects/${id}`));
  await x.api('POST', `/api/projects/${id}/messages`, { text: 'haz algo' });
  await until(async () => !(await last()).chatting, 'chat');
  const run = (await last()).runs[0];
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await until(async () => (await last()).runs[0].status === 'ready', 'listo');
  const big = path.join(d, 'ñ [1] #.bin'), was = fs.statSync(big);
  assert.equal(was.size, 21e6);
  assert.match((await x.api('GET', `/api/runs/${run.id}/diff`)).diff, /Binary files/);
  fs.writeFileSync(big, Buffer.alloc(22e6, 1));
  await assert.rejects(x.api('POST', `/api/runs/${run.id}/merge`), /queda como estaba.*Has cambiado/);
  assert.equal(fs.statSync(big).size, 22e6);
  fs.writeFileSync(big, Buffer.alloc(21e6)); fs.utimesSync(big, was.atime, was.mtimeMs / 1000);
  await x.api('POST', `/api/runs/${run.id}/merge`);
  assert.equal(fs.readFileSync(big, 'utf8'), 'nuevo');
  const kept = (await last()).messages.at(-1).text.match(/como era en (.*)$/)[1];
  assert.equal(fs.statSync(path.join(kept, 'ñ [1] #.bin')).size, 21e6);
});

test('actualizar la cuota la vuelve a leer al momento', async (t) => {
  const x = await setup(t);
  const pct = async (m, u) => (await x.api(m, u)).codex.windows[0].pct;
  assert.equal(await pct('GET', '/api/quota'), 10);
  x.pct.codex = 55;
  assert.equal(await pct('GET', '/api/quota'), 10);
  assert.equal(await pct('POST', '/api/quota/refresh'), 55);
});

test('no acepta peticiones de otras webs', async (t) => {
  const x = await setup(t);
  assert.equal((await fetch(`${x.base}/api/projects`, { headers: { origin: 'http://malo.example' } })).status, 403);
  assert.equal((await fetch(`${x.base}/api/projects`, { method: 'POST', body: '{}' })).status, 415);
  const code = await new Promise((r) => http.get({ port: new URL(x.base).port, host: '127.0.0.1', path: '/api/projects', headers: { host: 'malo.example' } }, (q) => { q.resume(); r(q.statusCode); }));
  assert.equal(code, 403);
});

const LOCAL = {
  status: async () => ({ running: true, roles: [{ id: 'embed', ready: true }] }),
  models: async () => [{ id: 'grande', isDefault: true, efforts: [] }, { id: 'chico', efforts: [] }],
  // Vector de juguete: cuántas veces sale cada palabra.
  embed: async (xs) => xs.map((x) => ['reserva', 'factura', 'mapa'].map((w) => x.toLowerCase().split(w).length - 1 + 0.01)),
};

test('la búsqueda local señala los archivos relacionados', async (t) => {
  const x = await setup(t, { tasks: [], local: LOCAL });
  fs.writeFileSync(path.join(x.dir, 'a.js'), '// reserva reserva: guarda la reserva del cliente');
  fs.writeFileSync(path.join(x.dir, 'b.js'), '// factura factura: calcula la factura del mes');
  await git(x.dir, 'add', '.');
  await x.api('POST', `/api/projects/${x.id}/messages`, { text: 'arregla la factura' });
  await until(async () => !(await x.state()).chatting, 'chat');
  const p = x.calls[0].prompt;
  assert.ok(p.indexOf('- b.js:1') > 0 && p.indexOf('- b.js:1') < p.indexOf('- a.js:1'));
});

test('sin cuota contesta la IA local, sin proponer planes', async (t) => {
  const x = await setup(t, { local: LOCAL });
  await x.api('PUT', '/api/limits', { claude: { short: 5, week: 5 }, codex: { short: 5, week: 5 } });
  assert.equal(await x.plan(), undefined);
  assert.equal((await x.state()).messages.at(-1).author, 'local');
});

test('reasignar tareas solo antes de aprobar, y nunca escritura a la IA local', async (t) => {
  const x = await setup(t, { local: LOCAL });
  const run = await x.plan();
  const url = `/api/tasks/${run.tasks[0].id}/assign`;
  await assert.rejects(x.api('POST', url, { provider: 'local' }), /solo puede escribir textos/);
  await x.api('POST', url, { provider: 'claude' });
  assert.equal((await x.state()).runs[0].tasks[0].provider, 'claude');
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await assert.rejects(x.api('POST', url, { provider: 'codex' }), /estado/);
  const r = await x.reach('ready');
  assert.ok(r.tasks[0].finished_at >= r.tasks[0].started_at);
});

test('fijar, quitar de la lista y recuperar con su historial', async (t) => {
  const x = await setup(t, { tasks: [] });
  await x.plan();
  await x.api('POST', `/api/projects/${x.id}/pin`, { pinned: true });
  assert.equal((await x.api('GET', '/api/projects'))[0].pinned, true);
  await x.api('POST', `/api/projects/${x.id}/archive`);
  assert.equal((await x.api('GET', '/api/projects')).length, 0);
  assert.ok(fs.existsSync(x.dir));
  assert.equal((await x.api('POST', '/api/path', { path: x.dir })).state, 'repo');
  assert.equal((await x.api('POST', '/api/projects', { name: 'P', path: x.dir })).id, x.id);
  assert.equal((await x.state()).messages.length, 2);
  assert.equal((await x.api('POST', '/api/path', { path: x.dir })).state, 'added');
});

test('la IA local solo ve archivos citados dentro del proyecto', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-c-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.mkdirSync(path.join(d, 'p/src'), { recursive: true });
  fs.writeFileSync(path.join(d, 'fuera.txt'), 'secreto');
  fs.writeFileSync(path.join(d, 'p/.env.local'), 'clave');
  fs.writeFileSync(path.join(d, 'p/src/a.js'), 'hola');
  assert.deepEqual(citedFiles(path.join(d, 'p'), 'Lee `src/a.js`, ../fuera.txt, .env.local y no-existe.js').map((f) => f.name), ['src/a.js']);
});
});

test('una dirección rara no tira el motor', async (t) => {
  const x = await setup(t);
  const get = (path) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port: x.app.server.address().port, path }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no));
  for (const path of ['//', '//[', '/%', '/api/%2e%2e']) assert.ok((await get(path)) < 500, path);
  assert.equal(await get('/api/app'), 200);
});
