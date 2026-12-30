// Varias cuentas de la misma IA.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup, until, T } from './setup.js';

test('cada proyecto usa su cuenta, con su sesión y su cuota, y nunca salta a otra', async (t) => {
  let finish; const opened = [];
  const x = await setup(t, { tasks: [T({ needs_review: false })], pct: {}, login: (title, how) => { opened.push({ title, ...how }); return new Promise((ok) => { finish = ok; }); } });
  const { id } = await x.api('POST', '/api/accounts', { provider: 'codex', name: 'Trabajo' });
  assert.match(opened[0].env.home, /cuentas/, 'la sesión va en su propia carpeta');
  assert.ok(fs.existsSync(opened[0].env.home));
  assert.equal((await x.api('GET', `/api/quota?project=${x.id}`)).codex.accounts[1].opening, true);
  await assert.rejects(x.api('POST', '/api/accounts/login', { provider: 'codex', id }), /ventana abierta/);
  finish(); await until(async () => !(await x.api('GET', '/api/quota')).codex.accounts[1].opening, 'ventana cerrada');
  await assert.rejects(x.api('POST', '/api/accounts', { provider: 'codex', name: 'trabajo' }), /ese nombre/);
  await assert.rejects(x.api('POST', '/api/accounts', { provider: 'local', name: 'x' }), /no existe/);

  const { settings } = (await x.state()).project;
  await assert.rejects(x.api('PUT', `/api/projects/${x.id}/settings`, { ...settings, accounts: { codex: '../fuera' } }), /no existe/);
  await x.api('PUT', `/api/projects/${x.id}/settings`, { ...settings, accounts: { claude: 'main', codex: id } });
  assert.equal((await x.api('GET', `/api/quota?project=${x.id}`)).codex.id, id);
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`); await x.reach('ready');
  const wrote = x.calls.find((c) => c.mode === 'write');
  assert.equal(wrote.account.id, id); assert.equal(wrote.account.home, opened[0].env.home);
  assert.equal(x.calls.find((c) => c.id === 'claude').account.home, null, 'la principal es la de siempre');

  await assert.rejects(x.api('POST', '/api/accounts/remove', { provider: 'codex', id }), /La usa «P»/);
  await assert.rejects(x.api('POST', '/api/accounts/remove', { provider: 'codex', id: 'main' }), /principal/);
  await x.api('POST', `/api/projects/${x.id}/archive`);
  await x.api('POST', '/api/accounts/remove', { provider: 'codex', id });
  assert.ok(!fs.existsSync(opened[0].env.home));
  await x.api('POST', `/api/projects/${x.id}/archive`, { archived: false });
  assert.match(await x.app.quota.blockedReason('codex', x.app.db.project(x.id)), /ya no existe/, 'no usa otra sin avisar');
});
