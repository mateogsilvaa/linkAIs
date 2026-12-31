import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setup, T, until } from './setup.js';
import { card, changes, terminal, COMMANDS } from '../src/cli.js';
import { Editor, fit, md, plain, safe, width, wrap } from '../src/term.js';
import { vt, KEY } from './vt.js';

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
  await c.see(/1 archivo, \+1 −0/);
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

/** Abre la terminal de verdad: con teclas, pantalla y sin otro proceso. */
function live(t, x, cwd = x.dir, size = [90, 34]) {
  const term = vt(...size);
  const over = terminal({ port: x.app.server.address().port, input: term.input, output: term.output, cwd });
  t.after(async () => { term.type(KEY.ctrlC + KEY.ctrlC + KEY.ctrlC + KEY.ctrlC); await Promise.race([over, new Promise((r) => setTimeout(r, 3000))]); });
  return { ...term, over, see: (what) => until(() => (what instanceof RegExp ? what.test(term.screen()) : term.screen().includes(what)), `ver ${what} en:\n${term.text()}`) };
}

test('con flechas y Enter: aprobar, ver los cambios e integrar sin escribir ninguna orden', async (t) => {
  const x = await setup(t, { tasks: [T({ title: 'Crear el carrito', needs_review: false })] });
  const c = live(t, x);
  c.type('añade un carrito'); c.type(KEY.enter);
  await c.see('❯ Empezar');
  assert.match(c.screen(), /Crear el carrito/);
  c.type(KEY.enter);
  await c.see('❯ Ver los cambios');
  c.type(KEY.enter);
  await c.see('1 archivo, +1');
  c.type(KEY.down); await c.see('❯ Pasarlos a mi proyecto'); c.type(KEY.enter);
  await c.see('❯ Sí, pasarlo');
  c.type(KEY.up + KEY.enter);
  await c.see('❯ Pasarlos a mi proyecto');
  assert.ok(!fs.readdirSync(x.dir).some((f) => /^f\d+\.txt$/.test(f)), 'ha dicho que no');
  c.type('/integrar' + KEY.enter);
  await c.see('❯ Sí, pasarlo'); c.type(KEY.enter);
  await until(() => c.text().includes('✓ Integrado.'), 'integrado');
  assert.ok(fs.readdirSync(x.dir).some((f) => /^f\d+\.txt$/.test(f)));
  assert.equal(c.text().split('añade un carrito').length, 2, 'lo que pides sale una vez');
  assert.equal(c.text().split('╭').length, 2, 'la caja no deja restos al redibujarse');
  c.type(KEY.ctrlC + KEY.ctrlC);
  await c.over;
});

test('la caja: varios renglones, pegar, historial, órdenes y cambio de tamaño', async (t) => {
  const x = await setup(t, { tasks: [] });
  const c = live(t, x);
  await c.see('❯ Pide lo que quieras');
  c.type(KEY.paste('uno\r\ndos\r\ntres')); await c.see(/uno +│\n│ +dos +│\n│ +tres/);
  c.type(KEY.enter);
  await until(async () => (await x.state()).messages.some((m) => m.text === 'uno\ndos\ntres'), 'un solo mensaje');
  await until(async () => !(await x.state()).chatting, 'contestado');
  c.type(KEY.up); await c.see(/❯ uno/); c.type(KEY.ctrlC);
  c.type('/cuo'); await c.see('/cuota'); c.type(KEY.tab); await c.see('❯ /cuota'); c.type(KEY.enter); await c.see('90 % libre');
  c.type('/nada' + KEY.enter); await c.see('No conozco /nada');
  c.type('hola'); await c.see('❯ hola'); c.size(50, 20); await c.see(/╰─{47}╯/);
  assert.ok(c.screen().slice(c.screen().lastIndexOf('╭')).split('\n').every((l) => width(l) <= 50));
  c.type(KEY.ctrlC); await c.see('❯ Pide lo que quieras'); c.type(KEY.ctrlC); await c.see('otra vez para salir'); c.type(KEY.ctrlC);
  await c.over;
});

test('en una carpeta sin proyecto, se elige con flechas o se añade', async (t) => {
  const x = await setup(t), other = path.join(x.root, 'nueva');
  fs.mkdirSync(other);
  const c = live(t, x, other);
  await c.see('❯ P');
  c.type(KEY.down); await c.see('❯ Añadir esta carpeta: nueva'); c.type(KEY.enter);
  await c.see('❯ Sí, añadirla'); c.type(KEY.enter);
  await until(async () => (await x.api('GET', '/api/projects')).some((p) => p.name === 'nueva'), 'añadida');
});

test('el texto se mide y se parte bien, y nada de una IA toca la terminal', () => {
  assert.deepEqual(wrap('uno dos tres', 7), ['uno dos', 'tres']);
  assert.deepEqual(wrap('abcdefgh', 3), ['abc', 'def', 'gh']);
  assert.deepEqual([width('ñandú'), width('日本'), width('👍'), width('e\u0301')], [5, 4, 2, 1]);
  assert.equal(fit('日本語', 4), '日…');
  assert.equal(safe('a\x1b[2Jb\x1b]0;x\x07c\u202ed'), 'abcd');
  assert.equal(plain(md('## Título\n- **uno** y `dos`\n```js\nx\n```')), 'Título\n• uno y dos\nx');
  const e = new Editor(); e.insert('hola mundo entero');
  assert.deepEqual(e.layout(11).rows, ['hola mundo ', 'entero']);
  e.move(-1, 11); assert.equal(e.pos, 6); e.key({ name: 'w', ctrl: true }); assert.equal(e.text, 'hola undo entero');
  const run = { title: 'x'.repeat(200), status: 'running', tasks: [{ title: 'y\x1b[2J'.repeat(60), status: 'running', provider: 'codex', who: 'Codex 1', started_at: Date.now() }] };
  for (const n of [40, 80, 110]) assert.ok(card(run, n, { now: Date.now() }).every((l) => width(l) <= n));
  assert.ok(!card(run).join('').includes('\x1b[2J'));
  assert.match(plain(changes('diff --git a/x.js b/x.js\n--- a/x.js\n+++ b/x.js\n@@ -1 +1,2 @@\n-a\n+b\n+c', 80)), /\+2 +−1 +x\.js/);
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
