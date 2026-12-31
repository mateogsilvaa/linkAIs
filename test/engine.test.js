// Trabajo que se podía perder o quedarse atascado.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync, spawn } from 'node:child_process';
import * as G from '../src/git.js';
import { createApp } from '../src/server.js';
import { runProof } from '../src/proof.js';
import { runJsonl } from '../src/proc.js';
import { setup, until, T } from './setup.js';

const sh = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const repo = (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-')), dir = path.join(root, 'mi repo');
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  fs.mkdirSync(dir); sh(dir, 'init', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n'); sh(dir, 'add', '.'); sh(dir, 'commit', '-m', 'uno');
  return { root, dir, wt: path.join(root, 'copia'), branch: 'aip/1' };
};
const hook = (dir, name) => fs.writeFileSync(path.join(dir, '.git', 'hooks', name), '#!/bin/sh\nexit 1\n', { mode: 0o755 });

test('un repositorio que cree la IA dentro del trabajo no se pierde al integrar', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: false })], onWrite: (o) => {
    for (const [d, commit] of [['uno', true], ['dos', false]]) {
      const at = path.join(o.cwd, d); fs.mkdirSync(at); fs.writeFileSync(path.join(at, 'dentro.txt'), d);
      sh(at, 'init'); if (commit) { sh(at, 'add', '.'); sh(at, 'commit', '-m', 'x'); }
    }
  } });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await x.reach('ready');
  await x.api('POST', `/api/runs/${run.id}/merge`);
  for (const d of ['uno', 'dos']) assert.equal(fs.readFileSync(path.join(x.dir, d, 'dentro.txt'), 'utf8'), d);
});

test('un plan aprobado mientras se recogen las copias no se da por hecho', async (t) => {
  const x = await setup(t, { tasks: [T({ key: 'a', title: 'A', needs_review: false }), T({ key: 'b', title: 'B', needs_review: false })] });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  // Se cuela otro justo cuando todo lo demás ha terminado y aún se están borrando las copias.
  const late = x.app.db.insert('runs', { project_id: x.id, title: 'Tarde', summary: '', status: 'proposed', created_at: Date.now() });
  x.app.db.insert('tasks', { ...T({ key: 'z', title: 'Z', needs_review: false }), files: [], run_id: late, status: 'pending' });
  let joined = false;
  const spy = setInterval(() => {
    if (joined || !x.app.db.tasks(run.id).every((k) => k.status === 'done')) return;
    joined = true; clearInterval(spy); x.app.orch.approve(late).catch(() => {});
  }, 1);
  t.after(() => clearInterval(spy));
  await until(() => joined, 'sumado');
  await until(async () => ['ready', 'paused'].includes(x.app.db.run(run.id).status), 'terminado');
  const last = x.app.db.run(late) ? late : run.id;
  await until(() => x.app.db.run(last).status === 'ready', 'también lo sumado');
  assert.deepEqual(x.app.db.tasks(last).map((k) => k.status).filter((s) => s !== 'done'), []);
});

test('los ganchos del proyecto no paran una copia de trabajo, y un intento a medias no impide aprobar', async (t) => {
  const { dir, wt, branch } = repo(t);
  hook(dir, 'post-checkout'); hook(dir, 'prepare-commit-msg');
  // Un cierre brusco dejó la rama y media carpeta.
  sh(dir, 'branch', branch); fs.mkdirSync(wt); fs.writeFileSync(path.join(wt, 'resto.txt'), 'x');
  await G.addWorktree(dir, wt, branch);
  assert.deepEqual(fs.readdirSync(wt).sort(), ['.git', 'a.txt']);
  fs.writeFileSync(path.join(wt, 'b.txt'), 'b');
  assert.ok(await G.commitAll(wt, 'dos'));
});

test('un archivo tuyo que git ignora no se pisa aunque la IA llegue a él cambiando otro de nombre', async (t) => {
  const { dir, wt, branch } = repo(t);
  fs.writeFileSync(path.join(dir, 'ajustes.json'), '{ "de": "la IA", "relleno": "0123456789" }\n'); fs.writeFileSync(path.join(dir, '.gitignore'), 'local/\n');
  sh(dir, 'add', '.'); sh(dir, 'commit', '-m', 'dos');
  fs.mkdirSync(path.join(dir, 'local')); fs.writeFileSync(path.join(dir, 'local', 'ajustes.json'), 'mío');
  const { base, sha } = await G.addWorktree(dir, wt, branch);
  fs.writeFileSync(path.join(wt, '.gitignore'), ''); fs.mkdirSync(path.join(wt, 'local'));
  fs.renameSync(path.join(wt, 'ajustes.json'), path.join(wt, 'local', 'ajustes.json'));
  await G.commitAll(wt, 'mueve');
  await assert.rejects(G.mergeRun(dir, { id: 1, title: 'x', branch, base, base_sha: sha, worktree: wt }), (e) => e.kind === 'tuyos');
  assert.equal(fs.readFileSync(path.join(dir, 'local', 'ajustes.json'), 'utf8'), 'mío');
});

test('una copia que otro programa tiene abierta se puede descartar', async (t) => {
  const { dir, wt, branch } = repo(t);
  await G.addWorktree(dir, wt, branch);
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { cwd: wt, stdio: 'ignore' });
  t.after(() => child.kill());
  await new Promise((r) => setTimeout(r, 300));
  await G.removeWorktree(dir, { worktree: wt, branch }, { force: true });
  assert.equal(sh(dir, 'branch', '--list', branch), '');
  child.kill(); await new Promise((r) => child.once('close', r));
  await G.addWorktree(dir, wt, branch);
  assert.ok(fs.existsSync(path.join(wt, 'a.txt')));
});

test('lo que una IA cambia en un archivo pesado no aparece en la copia de otra', async (t) => {
  const { root } = repo(t), disk = fs.statfsSync(root);
  if (disk.bavail * disk.bsize < 11e9) return t.skip('con el disco casi lleno se comparten');
  const dir = path.join(root, 'sin git'), wt = path.join(root, 'w'), slot = path.join(root, 'w-a');
  fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'a.txt'), 'a'); fs.writeFileSync(path.join(dir, 'datos.bin'), Buffer.alloc(21e6, 1));
  await G.prepareRepo(dir, path.join(root, 'g'));
  const { sha } = await G.addWorktree(dir, wt, 'aip/1');
  await G.addSlot(dir, slot, 'aip/1-a', sha, wt);
  const f = fs.openSync(path.join(slot, 'datos.bin'), 'r+'); fs.writeSync(f, Buffer.from([9]), 0, 1, 0); fs.closeSync(f);
  assert.equal(fs.readFileSync(path.join(wt, 'datos.bin'))[0], 1);
  assert.ok(await G.commitAll(slot, 'cambia'));
  assert.equal(await G.commitAll(wt, 'nada'), null);
});

const LEAVES = "const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},15000)'],{detached:true,cwd:require('os').tmpdir(),stdio:['ignore',1,2]});c.unref();";
test('un programa que acaba y deja otro abierto no bloquea el trabajo', async (t) => {
  const { dir } = repo(t);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node deja.cjs' } }));
  fs.writeFileSync(path.join(dir, 'deja.cjs'), LEAVES);
  const at = Date.now();
  const [a, b] = await Promise.all([runProof(dir, { dir: '', cmd: 'npm test' }), runJsonl(process.execPath, ['-e', `console.log('{"ok":1}');${LEAVES}`], { cwd: dir, onJson() {} })]);
  assert.equal(a.ok, true); assert.equal(b.code, 0);
  assert.ok(Date.now() - at < 12_000, `ha tardado ${Date.now() - at} ms`);
});

test('una respuesta que no se entiende falla sola, sin tirar el motor', async () => {
  await assert.rejects(runJsonl(process.execPath, ['-e', "console.log('null');setTimeout(()=>{},20000)"], { onJson: (m) => m.type }), /No entiendo/);
});

test('lo que deja quien revisa no entra en el trabajo', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: true })], approve: (calls) => { if (calls.filter((c) => c.schema?.properties.approved).length > 1) return true; fs.writeFileSync(path.join(calls.at(-1).cwd, 'basura.log'), 'x'); return false; } });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await x.reach('ready');
  assert.doesNotMatch((await x.api('GET', `/api/runs/${run.id}/diff`)).stat, /basura/);
});

test('un objetivo que no puede empezar por git no vuelve a pagar el plan', async (t) => {
  const x = await setup(t, { goal: () => ({ tasks: [T()] }) });
  sh(x.dir, 'checkout', '--detach');
  await x.api('POST', `/api/projects/${x.id}/goal`, { text: 'algo' });
  await until(async () => (await x.state()).project.goal?.state === 'paused', 'en pausa');
  assert.equal(x.calls.filter((c) => c.schema?.properties.state).length, 1);
});

test('abrir LinkAIs otra vez no para lo que está en marcha; tras un cierre de verdad sí queda en pausa', async (t) => {
  let go; const gate = new Promise((r) => { go = r; });
  const x = await setup(t, { tasks: [T({ needs_review: false })], onWrite: async (o) => { await gate; fs.writeFileSync(path.join(o.cwd, 'a.txt'), 'x'); } });
  t.after(() => go());
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await until(() => x.calls.some((c) => c.mode === 'write'), 'escribiendo');
  const status = () => [x.app.db.run(run.id).status, x.app.db.tasks(run.id)[0].status];
  const again = () => createApp({ home: path.join(x.root, 'home'), providers: Object.fromEntries(['claude', 'codex', 'local'].map((id) => [id, { id }])), pollMs: 1e6, connections: async () => [], remotePort: 0, desktop: async () => null });
  const second = again();
  const code = await new Promise((r) => { second.server.once('error', (e) => r(e.code)); second.server.listen(x.app.server.address().port, '127.0.0.1'); });
  assert.equal(code, 'EADDRINUSE');
  assert.deepEqual(status(), ['running', 'running']);
  second.orch.shutdown(); second.db.close();
  go(); await x.reach('ready');
  x.app.db.update('runs', run.id, { status: 'running' }); x.app.db.update('tasks', x.app.db.tasks(run.id)[0].id, { status: 'running' });
  const third = again();
  await new Promise((r) => third.server.listen(0, '127.0.0.1', r));
  assert.deepEqual(status(), ['paused', 'pending']);
  third.orch.shutdown(); third.server.closeAllConnections(); await new Promise((r) => third.server.close(r)); third.db.close();
});

test('un acceso a un repositorio de fuera, u otra copia del proyecto, ni se toca ni se integra', async (t) => {
  const { root, dir, wt, branch } = repo(t), other = path.join(root, 'Otro repo'), plain = path.join(root, 'suelta');
  fs.mkdirSync(other); sh(other, 'init'); fs.writeFileSync(path.join(other, 'x.txt'), 'x'); sh(other, 'add', '.'); sh(other, 'commit', '-m', 'x');
  fs.mkdirSync(plain); fs.writeFileSync(path.join(plain, 'y.txt'), 'y');
  await G.addWorktree(dir, wt, branch);
  fs.mkdirSync(path.join(wt, 'node_modules'));
  fs.symlinkSync(other, path.join(wt, 'node_modules', 'Otro [1]'), 'junction');
  fs.symlinkSync(dir, path.join(wt, 'raiz'), 'junction');
  sh(wt, 'worktree', 'add', '-b', 'otra', path.join(wt, '.claude', 't'));
  const heads = (n = 3) => [other, dir, path.join(wt, '.claude', 't')].slice(0, n).map((d) => sh(d, 'rev-parse', 'HEAD'));
  const was = heads();
  const tracked = () => sh(wt, 'ls-files').split('\n').filter((f) => !['node_modules/Otro [1]', 'raiz'].includes(f)); // fuera de Windows son enlaces normales
  await G.commitAll(wt, 'nada'); assert.deepEqual(tracked(), ['a.txt']);
  fs.mkdirSync(path.join(wt, 'Mío')); sh(path.join(wt, 'Mío'), 'init'); fs.writeFileSync(path.join(wt, 'Mío', 'b.txt'), 'b');
  assert.ok(await G.commitAll(wt, 'algo'));
  assert.equal(tracked().length, 2); assert.deepEqual(heads(), was);
  // Limpiar y borrar la copia tampoco siguen los accesos.
  fs.symlinkSync(plain, path.join(wt, 'acceso'), 'junction');
  await G.resetWorktree(wt, dir);
  await G.removeWorktree(dir, { worktree: wt, branch }, { force: true });
  assert.ok(fs.existsSync(path.join(plain, 'y.txt'))); assert.ok(fs.existsSync(path.join(other, 'x.txt'))); assert.deepEqual(heads(2), was.slice(0, 2));
});

test('una copia de otro trabajo con el mismo número no se borra: se aparta', async (t) => {
  const { root, dir, wt } = repo(t);
  await G.addWorktree(dir, wt, 'aip/1-viejo'); fs.writeFileSync(path.join(wt, 'sin guardar.txt'), 'x');
  await G.addWorktree(dir, wt, 'aip/1-nuevo');
  const kept = fs.readdirSync(root).find((f) => f.startsWith('copia-antes-'));
  assert.equal(sh(path.join(root, kept), 'branch', '--show-current'), 'aip/1-viejo'); assert.ok(fs.existsSync(path.join(root, kept, 'sin guardar.txt'))); assert.ok(!fs.existsSync(path.join(wt, 'sin guardar.txt')));
});
