// Trabajar sin preguntar: aprobar solo, y no parar hasta el objetivo o el tope.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { T, until, setup } from './setup.js';

const says = (s, re) => s.messages.some((m) => re.test(m.text));
const done = (x) => until(async () => { const s = await x.state(); return s.project.goal?.state !== 'on' && !s.chatting && s; }, 'objetivo parado');
const start = (x, text = 'que haya dos archivos') => x.api('POST', `/api/projects/${x.id}/goal`, { text });
const txt = (x) => fs.readdirSync(x.dir).filter((f) => f.endsWith('.txt')).length;

describe('sin preguntar', { concurrency: 5 }, () => {
test('aprobar solo: el plan empieza y se integra cuando pasa la revisión', async (t) => {
  const x = await setup(t);
  assert.equal((await x.state()).project.settings.auto, false, 'viene apagado');
  await x.api('POST', `/api/projects/${x.id}/auto`, { on: true });
  await x.plan(); await x.reach('merged');
  assert.equal(txt(x), 1);
  await x.api('PUT', `/api/projects/${x.id}/settings`, { ...(await x.state()).project.settings, auto: undefined });
  assert.equal((await x.state()).project.settings.auto, true, 'guardar los ajustes no lo apaga');
});

test('aprobar solo no integra lo que la revisión no aprueba', async (t) => {
  const x = await setup(t, { approve: () => false });
  await x.api('POST', `/api/projects/${x.id}/auto`, { on: true });
  await x.plan();
  await until(async () => says(await x.state(), /No integro .* no tiene el visto bueno/), 'aviso');
  assert.equal((await x.state()).runs[0].status, 'ready');
  assert.equal(txt(x), 0);
});

test('aprobar solo: un choque con tus cambios se resuelve y se integra', async (t) => {
  let x;
  x = await setup(t, { onWrite: (o, calls) => { const f = path.join(o.cwd, 'a.txt'); if (/choque|<<<<|git no ha sabido/.test(o.prompt)) return fs.writeFileSync(f, 'las dos\n'); fs.writeFileSync(f, 'IA\n'); fs.writeFileSync(path.join(x.dir, 'a.txt'), 'mía\n'); return import('../src/git.js').then(async ({ git }) => { await git(x.dir, 'add', '-A'); await git(x.dir, '-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-m', 'mía'); }); } });
  await x.api('POST', `/api/projects/${x.id}/auto`, { on: true });
  await x.plan(); await x.reach('merged');
  assert.equal(fs.readFileSync(path.join(x.dir, 'a.txt'), 'utf8').trim(), 'las dos');
});

test('no parar: da vueltas, lo confirma la otra IA y no toca tu carpeta', async (t) => {
  const x = await setup(t, { goal: (calls) => (calls.filter((c) => c.mode === 'write').length < 2 ? { tasks: [T({ needs_review: false })] } : { state: 'conseguido' }) });
  await start(x);
  await assert.rejects(start(x, 'otro'), /Ya hay un objetivo/);
  const s = await done(x);
  assert.equal(s.project.goal.state, 'done');
  assert.equal(s.project.goal.rounds, 2);
  assert.ok(says(s, /Objetivo conseguido en 2 vueltas\. Mira/));
  assert.deepEqual(x.calls.filter((c) => c.schema?.properties.state).slice(-2).map((c) => c.id).sort(), ['claude', 'codex']);
  assert.equal(s.runs[0].status, 'ready');
  assert.equal(s.runs[1].status, 'continued', 'cada vuelta sigue sobre la anterior');
  assert.equal(txt(x), 0);
});

test('el reparto cuenta con las dos IAs y con la cuota que les queda', async (t) => {
  const all = ['t1', 't2', 't3'].map((key) => T({ key, title: key }));
  const x = await setup(t, { tasks: all, pct: { claude: 42, codex: 19 } });
  await x.plan();
  const plan = x.calls.find((c) => c.schema?.properties.has_plan).prompt;
  assert.match(plan, /claude \[margen hasta su tope: 38 puntos \(semana\)\]/);
  assert.match(plan, /codex \[margen hasta su tope: 61 puntos \(semana\)\]/);
  const second = (y) => y.calls.find((c) => c.schema?.properties.changed).prompt;
  assert.match(second(x), /no da a "claude" ninguna tarea "write"/);
  const y = await setup(t, { tasks: all, pct: { claude: 77, codex: 19 } });
  await y.plan();
  assert.doesNotMatch(second(y), /ninguna tarea "write", y tiene margen/, 'sin margen no se le carga trabajo');
});

test('sin pulsar nada, el aviso de «Copiando…» termina', async (t) => {
  const x = await setup(t);
  const stop = new AbortController(); t.after(() => stop.abort());
  const steps = [];
  const events = await fetch(x.base + '/api/events', { signal: stop.signal });
  void (async () => {
    let text = '';
    for await (const c of events.body.pipeThrough(new TextDecoderStream())) {
      text += c; const parts = text.split('\n\n'); text = parts.pop();
      for (const p of parts) { const e = p.startsWith('data: ') && JSON.parse(p.slice(6)); if (e?.type === 'prepare' && e.runId) steps.push(e.phase); }
    }
  })().catch(() => {});
  await x.api('POST', `/api/projects/${x.id}/auto`, { on: true });
  await x.plan(); await x.reach('merged');
  await until(() => steps.at(-1) === 'end', 'fin del aviso');
  assert.ok(steps.length > 1);
});

test('no parar y aprobar solo juntos: al llegar al objetivo se integra', async (t) => {
  const x = await setup(t, { goal: (calls) => (calls.some((c) => c.mode === 'write') ? { state: 'conseguido' } : { tasks: [T()] }) });
  await x.api('POST', `/api/projects/${x.id}/auto`, { on: true });
  await start(x); await x.reach('merged');
  assert.equal(txt(x), 1);
});

test('si solo hay una IA, dice que nadie más lo ha comprobado', async (t) => {
  const x = await setup(t, { pct: { claude: 95 }, goal: () => ({ state: 'conseguido' }) });
  await start(x);
  assert.ok(says(await done(x), /Objetivo conseguido\. La otra IA no estaba disponible/));
});

test('si la otra IA ve que falta algo, sigue', async (t) => {
  let n = 0;
  const x = await setup(t, { goal: (calls, o) => (/La otra IA dice que ya/.test(o.prompt) && n++ === 0 ? { tasks: [T({ needs_review: false })] } : { state: 'conseguido' }) });
  await start(x);
  assert.equal((await done(x)).project.goal.rounds, 1);
});

test('se para al llegar al tope de cuota y se puede seguir después', async (t) => {
  let x, once = false;
  x = await setup(t, { goal: () => (once ? { state: 'conseguido' } : { tasks: [T({ needs_review: false })] }), onWrite: async (o) => { fs.writeFileSync(path.join(o.cwd, 'a.txt'), 'x'); once = true; await x.api('PUT', '/api/limits', { claude: { short: 5, week: 5 }, codex: { short: 5, week: 5 } }); } });
  await start(x);
  const s = await done(x);
  assert.equal(s.project.goal.state, 'paused');
  assert.match(s.project.goal.why, /tope/);
  await x.api('PUT', '/api/limits', { claude: { short: 80, week: 80 }, codex: { short: 80, week: 80 } });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await x.state()).project.goal.state, 'paused', 'no vuelve a gastar sin que se lo pidas');
  await x.api('POST', `/api/projects/${x.id}/goal`, { do: 'resume' });
  assert.equal((await done(x)).project.goal.state, 'done');
});

test('no gasta sin fin: para si no avanza, si necesita algo o si falla siempre', async (t) => {
  const [a, b, c] = await Promise.all([
    setup(t, { goal: () => ({ tasks: [T({ needs_review: false })] }), onWrite: () => {} }),
    setup(t, { goal: () => ({ state: 'bloqueado' }) }),
    setup(t, { goal: () => ({ tasks: [T()] }), onWrite: () => { throw new Error('se ha roto'); } }),
  ]);
  await Promise.all([a, b, c].map((x) => start(x)));
  const [sa, sb, sc] = await Promise.all([a, b, c].map(done));
  assert.match(sa.project.goal.why, /dos vueltas sin cambiar nada/);
  assert.match(sb.project.goal.why, /Necesita algo de ti/);
  assert.match(sc.project.goal.why, /se ha roto/);
  assert.equal(c.calls.filter((k) => k.mode === 'write').length, 4, 'tres reintentos');
});

test('lo paras tú, y lo que escribes mientras tanto se atiende', async (t) => {
  let free; const hold = new Promise((r) => { free = r; });
  const x = await setup(t, { tasks: [], goal: () => ({ tasks: [T()] }), onWrite: (o) => Promise.race([hold, new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason)))]) });
  await start(x);
  await until(async () => (await x.state()).runs[0]?.status === 'running' && x.calls.some((c) => c.mode === 'write'), 'trabajando');
  await x.api('POST', `/api/projects/${x.id}/messages`, { text: '¿cómo va?' });
  await until(async () => says(await x.state(), /^Vale$/), 'respuesta');
  await x.api('POST', `/api/projects/${x.id}/goal`, { do: 'stop' });
  const s = await done(x); free();
  assert.equal(s.project.goal.state, 'paused');
  assert.equal((await x.reach('paused')).status, 'paused');
  await x.api('POST', `/api/projects/${x.id}/goal`, { do: 'clear' });
  assert.equal((await x.state()).project.goal, null);
});
});
