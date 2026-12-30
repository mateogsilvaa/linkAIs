// Fallos que ya han pasado o podían pasar: que no vuelvan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { setup, until, T } from './setup.js';
import { commitAll, git } from '../src/git.js';

test('si el tope llega a mitad de una tarea, la otra IA sigue donde se quedó', async (t) => {
  const pct = {};
  const x = await setup(t, { pct, tasks: [T({ needs_review: false })], onWrite: (o, calls) => {
    if (calls.at(-1).id === 'claude') return fs.writeFileSync(path.join(o.cwd, 'resto.txt'), 'x');
    fs.writeFileSync(path.join(o.cwd, 'a-medias.txt'), 'x'); o.onEvent({ kind: 'text', text: 'Llevo la mitad' });
    return new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason)));
  } });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await until(() => x.calls.some((c) => c.mode === 'write'), 'escribiendo');
  await x.api('PUT', '/api/limits', { claude: { short: 80, week: 80 }, codex: { short: 80, week: 5 } });
  assert.equal((await x.reach('ready')).tasks[0].provider, 'claude');
  assert.match(x.calls.at(-1).prompt, /se paró a medias[\s\S]*Llevo la mitad/);
  const { stat } = await x.api('GET', `/api/runs/${run.id}/diff`);
  assert.match(stat, /a-medias/); assert.match(stat, /resto/);
});

test('un tope en 0 % se explica', async (t) => {
  const x = await setup(t);
  await x.api('PUT', '/api/limits', { claude: { short: 80, week: 0 }, codex: { short: 80, week: 80 } });
  assert.match(await x.app.quota.blockedReason('claude', x.app.db.project(x.id)), /0 %.*Consumo/);
});

test('una letra partida entre dos trozos de la petición llega entera', async (t) => {
  const x = await setup(t);
  const raw = Buffer.from(JSON.stringify({ text: 'mañana' })), cut = raw.indexOf(0xc3) + 1;
  await new Promise((ok, no) => {
    const r = http.request(`${x.base}/api/projects/${x.id}/memory`, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': raw.length } }, (s) => { s.resume(); s.on('end', ok); });
    r.on('error', no); r.write(raw.subarray(0, cut)); setTimeout(() => r.end(raw.subarray(cut)), 60);
  });
  assert.equal((await x.state()).project.memory[0].text, 'mañana');
});

test('los ganchos del proyecto y un git sin nombre no paran el trabajo', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-g-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  await git(dir, 'init', '-q', '-b', 'main');
  await git(dir, 'config', 'user.email', ''); await git(dir, 'config', 'commit.gpgsign', 'true');
  fs.writeFileSync(path.join(dir, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'a.txt'), 'x');
  assert.match(await commitAll(dir, 'prueba'), /^[0-9a-f]{40}$/);
  assert.equal(await git(dir, 'log', '-1', '--format=%an'), 'LinkAIs');
});

test('si el motor falla en marcha se vuelve a abrir solo; si no arranca, no insiste', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-s-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const start = (life, name) => {
    const main = path.join(dir, `${name}.mjs`), log = path.join(dir, `${name}.log`);
    fs.writeFileSync(main, `import fs from 'node:fs'; import { supervise } from ${JSON.stringify(pathToFileURL(path.resolve('src/update.js')).href)};
      if (process.argv.includes('--motor')) { const n = fs.existsSync(${JSON.stringify(log)}) ? 2 : 1; fs.appendFileSync(${JSON.stringify(log)}, 'x'); setTimeout(() => process.exit(n === 1 ? 1 : 0), ${life}); } else supervise(${JSON.stringify(main)});`);
    return new Promise((ok) => spawn(process.execPath, [main], { stdio: 'ignore', windowsHide: true }).on('exit', (code) => ok({ code, times: fs.readFileSync(log, 'utf8').length })));
  };
  const [late, early] = await Promise.all([start(10_500, 'tarde'), start(50, 'pronto')]);
  assert.deepEqual(late, { code: 0, times: 2 });
  assert.deepEqual(early, { code: 1, times: 1 });
});
