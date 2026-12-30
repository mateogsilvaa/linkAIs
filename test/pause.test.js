// Parar, seguir y modelos saturados.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup, until, T } from './setup.js';
import { spare, wantsStop } from '../src/orchestrator.js';

const half = (o) => { fs.writeFileSync(path.join(o.cwd, 'a-medias.txt'), 'x'); o.onEvent({ kind: 'text', text: 'Llevo la mitad' }); return new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason))); };

test('pedir por chat que pare guarda el progreso sin gastar, y al reanudar sigue', async (t) => {
  let block = true;
  const x = await setup(t, { onWrite: (o) => (block ? half(o) : fs.writeFileSync(path.join(o.cwd, 'resto.txt'), 'x')) });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await until(async () => Object.values((await x.state()).activity)[0]?.includes('Llevo la mitad'), 'se ve lo que hace al abrir la app');
  const before = x.calls.length;
  await x.api('POST', `/api/projects/${x.id}/messages`, { text: 'Ve guardando el progreso que voy a parar.' });
  const p = await x.reach('paused');
  assert.equal(x.calls.length, before, 'no llama a ninguna IA');
  assert.match((await x.state()).messages.at(-1).text, /progreso está guardado \(1 archivo\)/);
  assert.match((await x.api('GET', `/api/runs/${p.id}/diff`)).stat, /a-medias/);
  block = false;
  await x.api('POST', `/api/runs/${p.id}/resume`);
  const done = await x.reach('ready');
  assert.match(x.calls.filter((c) => c.mode === 'write').at(-1).prompt, /Llevo la mitad/);
  const { stat } = await x.api('GET', `/api/runs/${p.id}/diff`);
  assert.match(stat, /a-medias/); assert.match(stat, /resto/);
  assert.equal(done.tasks[0].review.approved, true, 'la revisión ve todo el cambio');
});

test('un trabajo en pausa no impide empezar otro aparte', async (t) => {
  let block = true;
  const x = await setup(t, { onWrite: (o) => (block ? half(o) : fs.writeFileSync(path.join(o.cwd, 'otro.txt'), 'x')) });
  const a = await x.plan();
  await x.api('POST', `/api/runs/${a.id}/approve`);
  await until(() => x.calls.some((c) => c.mode === 'write'), 'escribiendo');
  await x.api('POST', `/api/runs/${a.id}/pause`); await x.reach('paused');
  block = false;
  const b = await x.plan();
  await x.api('POST', `/api/runs/${b.id}/approve`, { apart: true }); await x.reach('ready');
  await x.api('POST', `/api/runs/${b.id}/merge`);
  assert.equal((await x.state()).runs.find((r) => r.id === a.id).status, 'paused');
  await x.api('POST', `/api/runs/${a.id}/resume`);
  await until(async () => (await x.state()).runs.find((r) => r.id === a.id).status === 'ready', 'el primero termina');
});

test('si el modelo está saturado, la tarea pasa a otra IA sin esperar', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: false })], onWrite: (o, calls) => { if (calls.at(-1).id === 'codex') throw Object.assign(new Error('saturado'), { busy: true }); fs.writeFileSync(path.join(o.cwd, 'a.txt'), 'x'); } });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  assert.equal((await x.reach('ready')).tasks[0].provider, 'claude');
  assert.equal(x.calls.filter((c) => c.id === 'codex' && c.mode === 'write').length, 3, 'dos oportunidades más');
  assert.ok((await x.state()).messages.some((m) => /saturado.*pasa a Claude/.test(m.text)));
});

test('modelo de repuesto y frases para parar', () => {
  const m = [{ id: 'g-6.3-astra', isDefault: true }, { id: 'g-6.2-sol' }, { id: 'g-6.1-sol' }, { id: 'g-6-luna' }];
  assert.equal(spare(m, ['g-6.2-sol']).id, 'g-6.1-sol');
  assert.equal(spare(m, ['g-6.2-sol', 'g-6.1-sol']).id, 'g-6.3-astra');
  for (const s of ['Ve guardando el progreso que voy a parar.', 'para', 'Pausa el trabajo', 'guarda el progreso']) assert.ok(wantsStop(s), s);
  for (const s of ['Guarda el progreso del jugador en localStorage', 'para el móvil quiero otra cabecera', '¿Voy a parar aquí?', 'No voy a parar', 'pausa el vídeo al salir']) assert.ok(!wantsStop(s), s);
});
