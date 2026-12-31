import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setup, T, until } from './setup.js';
import { card, wrap, COMMANDS } from '../src/cli.js';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.js');

function open(t, x, cwd = x.dir) {
  const child = spawn(process.execPath, [CLI], { cwd, env: { ...process.env, AIP_PORT: String(x.app.server.address().port), NO_COLOR: '1' } });
  let text = '';
  child.stdout.on('data', (d) => { text += d; });
  child.stderr.on('data', (d) => { text += d; });
  t.after(() => child.kill());
  return { say: (l) => child.stdin.write(`${l}\n`), see: (what) => until(() => (what instanceof RegExp ? what.test(text) : text.includes(what)), `ver ${what} en:\n${text}`), end: () => new Promise((ok) => { child.on('exit', ok); child.stdin.end(); }), text: () => text };
}

test('desde la terminal se pide, se aprueba, se ve el trabajo y se integra', async (t) => {
  const x = await setup(t, { tasks: [T({ title: 'Crear el carrito', needs_review: false })] });
  const c = open(t, x);
  await c.see('Proyecto P');
  c.say('añade un carrito');
  await c.see('Crear el carrito');
  await c.see('espera tu visto bueno');
  c.say('/aprobar');
  await c.see('listo para revisar');
  c.say('/cambios');
  await c.see(/file.*changed/);
  c.say('/integrar');
  await c.see('(s/n)');
  c.say('s');
  await c.see('Integrado.');
  assert.ok(fs.readdirSync(x.dir).some((f) => /^f\d+\.txt$/.test(f)));
  c.say('/cuota');
  await c.see('90 % libre');
  c.say('/nada');
  await c.see('No conozco /nada');
  assert.equal(await c.end(), 0);
});

test('los renglones no parten palabras y la tarjeta no se descuadra', () => {
  assert.deepEqual(wrap('uno dos tres', 7), ['uno dos', 'tres']);
  assert.deepEqual(wrap('abcdefgh', 3), ['abc', 'def', 'gh']);
  const run = { title: 'x'.repeat(200), status: 'running', tasks: [{ title: 'y\x1b[2J'.repeat(60), status: 'running', provider: 'codex', who: 'Codex 1' }] };
  const lines = card(run).trimEnd().split('\n').map((l) => l.replace(/\x1b\[[0-9;]*m/g, ''));
  assert.equal(new Set(lines.map((l) => l.length)).size, 1);
  assert.ok(!card(run).includes('\x1b[2J'));
  assert.ok(COMMANDS.length > 15);
});

test('entrando por un enlace a la carpeta, abre ese proyecto', async (t) => {
  const x = await setup(t);
  const link = path.join(x.root, 'atajo');
  fs.symlinkSync(x.dir, link, 'junction');
  const c = open(t, x, link);
  await c.see('Proyecto P');
  assert.equal(await c.end(), 0);
});
