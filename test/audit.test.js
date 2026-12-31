import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { runProof } from '../src/proof.js';
import { createVoice } from '../src/voice.js';
import { setup, until, T } from './setup.js';

test('tus ajustes de git y los nombres con tildes no estropean la vista de cambios ni la integración', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: true })], onWrite: (o) => fs.writeFileSync(path.join(o.cwd, 'año ñ.txt'), 'uno\n') });
  const git = (...a) => execFileSync('git', a, { cwd: x.dir });
  for (const [k, v] of [['diff.noprefix', 'true'], ['color.ui', 'always'], ['diff.mnemonicPrefix', 'true'], ['core.quotepath', 'on'], ['diff.external', 'no-existe']]) git('config', k, v);
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await until(async () => (await x.state()).runs[0].status === 'ready', 'terminado');
  const { diff } = await x.api('GET', `/api/runs/${run.id}/diff`);
  assert.match(diff, /^diff --git a\/año ñ\.txt b\/año ñ\.txt$/m);
  assert.ok(x.calls.find((c) => c.schema?.properties.approved).prompt.includes('b/año ñ.txt'), 'quien revisa también lo lee');
  await x.api('POST', `/api/runs/${run.id}/merge`);
  assert.equal(fs.readFileSync(path.join(x.dir, 'año ñ.txt'), 'utf8').trim(), 'uno');
});

test('unas pruebas colgadas se cortan con todo lo que hayan abierto', async (t) => {
  const x = await setup(t);
  fs.writeFileSync(path.join(x.dir, 'package.json'), JSON.stringify({ scripts: { test: 'node cuelga.js' } }));
  fs.writeFileSync(path.join(x.dir, 'cuelga.js'), "require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' }); setInterval(() => {}, 1000);");
  const at = Date.now(), r = await runProof(x.dir, { dir: '', cmd: 'npm test' }, undefined, 2500);
  assert.equal(r.ok, false);
  assert.ok(Date.now() - at < 20_000, `ha tardado ${Date.now() - at} ms`);
});

test('el motor solo se cierra desde fuera si no hay nadie trabajando', async (t) => {
  let release;
  const x = await setup(t, { onWrite: () => new Promise((ok) => { release = ok; }) });
  assert.equal((await x.api('GET', '/api/app')).busy, false);
  await assert.rejects(x.api('POST', '/api/quit'), /no se puede cerrar/);
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await until(() => release, 'trabajando');
  assert.equal((await x.api('GET', '/api/app')).busy, true);
  release();
  await until(async () => (await x.state()).runs[0].status === 'ready', 'terminado');
});

test('si falla el disco al bajar el dictado, se avisa y el motor sigue', async (t) => {
  const x = await setup(t);
  const v = createVoice({ home: path.join(x.dir, 'v'), supported: true, files: [{ name: 'no/existe/a.bin', bytes: 3, sha: 'x', url: 'https://x' }], download: async () => new Response('abc') });
  v.install(); await v.settled();
  assert.ok(v.status().error);
});
