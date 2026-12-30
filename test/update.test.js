// Ponerse al día solo: qué cambio recarga la pantalla y cuál reinicia el motor.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fingerprint, loads, watch } from '../src/update.js';
import { until } from './setup.js';

test('actualizar: distingue la pantalla del motor y espera si hay trabajo', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-act-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const d of ['public', 'src']) { fs.mkdirSync(path.join(dir, d)); fs.writeFileSync(path.join(dir, d, 'a.js'), '1'); }
  const seen = []; let busy = true;
  const stop = watch({ screen: fingerprint(path.join(dir, 'public')), engine: fingerprint(path.join(dir, 'src')), every: 20, onScreen: () => seen.push('pantalla'), onEngine: (ok) => { if (!busy) { seen.push('motor'); ok(); } } });
  t.after(stop);
  fs.writeFileSync(path.join(dir, 'public', 'a.js'), '22');
  await until(() => seen.length === 1, 'pantalla');
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), '22');
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(seen, ['pantalla'], 'con trabajo en marcha no se reinicia');
  busy = false;
  await until(() => seen.length === 2, 'motor');
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual(seen, ['pantalla', 'motor'], 'cada cambio cuenta una vez');
});

test('actualizar: un motor roto no se llega a abrir', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-act-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'bien.mjs'), 'export const a = 1;'); fs.writeFileSync(path.join(dir, 'mal.mjs'), "import { b } from './bien.mjs';");
  assert.equal(await loads(path.join(dir, 'bien.mjs')), true);
  assert.equal(await loads(path.join(dir, 'mal.mjs')), false);
});
