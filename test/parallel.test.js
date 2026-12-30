// Un solo trabajo abierto, subagentes y modo rápido de Codex.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup, until, T } from './setup.js';
import { helps } from '../src/orchestrator.js';
import { tierOf } from '../src/providers/codex.js';

test('un plan aprobado con otro en marcha se suma a él', async (t) => {
  let free;
  const gate = new Promise((r) => { free = r; });
  const x = await setup(t, { onWrite: async (o, calls) => { const n = calls.length; await gate; fs.writeFileSync(path.join(o.cwd, `f${n}.txt`), 'x'); } });
  const a = await x.plan();
  await x.api('POST', `/api/runs/${a.id}/approve`);
  await until(() => x.calls.some((c) => c.mode === 'write'), 'escribiendo');
  const b = await x.plan();
  assert.notEqual(a.id, b.id);
  const ask = x.calls.filter((c) => c.schema?.properties.has_plan).at(-1);
  assert.match(ask.prompt, /Trabajo abierto: «Plan».*Crear a \(en curso\)/s);
  assert.notEqual(ask.cwd, x.dir, 'mira la copia del trabajo abierto');
  await x.api('POST', `/api/runs/${b.id}/approve`);
  const s = await x.state();
  assert.deepEqual(s.runs.map((r) => [r.id, r.status, r.tasks.length]), [[a.id, 'running', 2]]);
  assert.match(s.messages.at(-1).text, /Añadido a «Plan»: Crear a/);
  free();
  assert.ok((await x.reach('ready')).tasks.every((k) => k.status === 'done'));
});

test('sumar un plan a un trabajo en pausa lo reanuda, con el modelo del plan', async (t) => {
  let busy = true;
  const wait = (o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason)));
  const x = await setup(t, { models: [{ id: 'cx', isDefault: true, efforts: ['low'] }, { id: 'cx2', efforts: ['low'] }], onWrite: async (o, calls) => {
    if (busy && o.model === 'cx') throw Object.assign(new Error('saturado'), { busy: true });
    if (busy) { o.onEvent({ kind: 'agents', n: 1 }); o.onEvent({ kind: 'agents', n: 1 }); o.onEvent({ kind: 'tool', text: 'leyendo' }); return wait(o); }
    fs.writeFileSync(path.join(o.cwd, `f${calls.length}.txt`), 'x');
  } });
  const a = await x.plan();
  await x.api('POST', `/api/runs/${a.id}/approve`);
  await until(async () => Object.values((await x.state()).activity).some((v) => /2 subagentes a la vez · leyendo/.test(v)), 'se ven los subagentes');
  assert.equal((await x.state()).runs[0].tasks[0].model, 'cx2');
  await x.api('POST', `/api/runs/${a.id}/pause`);
  assert.equal((await x.reach('paused')).tasks[0].model, 'cx', 'al reanudar vuelve al modelo del plan');
  busy = false;
  const b = await x.plan();
  await x.api('POST', `/api/runs/${b.id}/approve`);
  const done = await x.reach('ready');
  assert.equal(done.id, a.id); assert.equal(done.tasks.length, 2);
});

test('subagentes en todo menos lo sencillo, y el modo rápido sale de tu Codex', (t) => {
  assert.ok(helps(T({ effort: 'medium' }))); assert.ok(helps(T({ kind: 'research', effort: 'high' })));
  assert.ok(!helps(T({ effort: 'low' }))); assert.ok(!helps(T({ provider: 'local', effort: 'high' })));
  const dir = fs.mkdtempSync(path.join(process.env.TEMP ?? '/tmp', 'aip-tier-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(tierOf(null, dir), null);
  fs.writeFileSync(path.join(dir, 'config.toml'), 'model = "x"\nservice_tier = "priority"\n[perfil]\nservice_tier = "flex"\n');
  assert.equal(tierOf(null, dir), 'priority');
  fs.writeFileSync(path.join(dir, 'config.toml'), '[perfil]\nservice_tier = "flex"\n');
  assert.equal(tierOf(null, dir), null);
});
