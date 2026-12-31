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
  assert.deepEqual([c.input.raw.at(0), c.input.raw.at(-1), c.cursor().on], [true, false, true], 'la terminal queda como estaba');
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
  assert.deepEqual([width('✅'), width('⚡'), width('🇪🇸')], [2, 2, 2]);
  assert.deepEqual(wrap('  si x:\n      haz\n\ta', 20).slice(0, 2), ['  si x:', '      haz']);
  assert.deepEqual(wrap('    uno dos tres', 9), ['    uno', 'dos tres']);
  assert.match(plain(changes('diff --git a/x.js b/x.js\n@@ -1 +1 @@\n+b', 80, true, [{ name: 'x.js', add: 9, del: 0 }, { name: 'y.js', add: 5, del: 1 }])), /y\.js[^]*2 archivos, \+14 −1[^]*falta 1 archivo/);
  const long = new Editor(); long.insert('palabra '.repeat(2500)); const at = Date.now();
  for (let i = 0; i < 20; i++) long.move(-1, 80);
  assert.ok(Date.now() - at < 2000 && long.pos < 20_000 - 1500, 'subir por un texto largo no se atasca');
});

test('entrando por un enlace a la carpeta, abre ese proyecto', async (t) => {
  const x = await setup(t);
  const link = path.join(x.root, 'atajo');
  fs.symlinkSync(x.dir, link, 'junction');
  const c = open(t, x, link);
  await c.see('Proyecto P');
  assert.equal(await c.end(), 0);
});

/** Lanza la terminal con todo lo escrito de golpe, como en un guion. */
const piped = (x, input, args = [], cwd = x.dir) => new Promise((ok) => {
  const child = spawn(process.execPath, [CLI, ...args], { cwd, env: { ...process.env, AIP_PORT: String(x.app.server.address().port), NO_COLOR: '1' } });
  let text = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { text += d; });
  const late = setTimeout(() => child.kill(), 30_000);
  child.on('exit', (code) => { clearTimeout(late); ok({ code, text }); });
  child.stdin.end(input);
});

test('en un guion, la respuesta puede llegar antes que la pregunta y solo un sí es un sí', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: false })] });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await x.reach('ready');
  const no = await piped(x, '/descartar\n/cuota\n');
  assert.equal(no.code, 0); assert.match(no.text, /90 % libre/);
  assert.equal((await x.state()).runs[0].status, 'ready');
  const sub = path.join(x.dir, 'src'); fs.mkdirSync(sub);
  const yes = await piped(x, '/tareas\n/integrar\ns\n', [], sub);
  assert.match(yes.text, /cx · esfuerzo low · x[^]*Integrado\./, 'también desde una carpeta de dentro');
  assert.equal(yes.code, 0);
});

test('una opción mal escrita no se manda como petición', async (t) => {
  const x = await setup(t);
  const [bad, v] = await Promise.all([piped(x, '', ['--stop']), piped(x, '', ['--version'])]);
  assert.equal(bad.code, 1); assert.match(v.text, /^\d+\.\d+\.\d+/);
  assert.equal(x.calls.length, 0); assert.equal((await x.state()).messages.length, 0);
});

test('varios mensajes seguidos salen una vez, y uno enviado durante un corte llega', async (t) => {
  const x = await setup(t, { tasks: [] });
  const c = live(t, x);
  await c.see('❯ Pide lo que quieras');
  const { address, port } = x.app.server.address();
  for (const m of ['primero', 'segundo', 'tercero']) c.type(m + KEY.enter);
  await until(async () => { const s = await x.state(); return s.messages.filter((m) => m.author === 'user').length === 3 && !s.chatting; }, 'los tres');
  await until(() => c.text().split('Vale').length > 3, 'contestados');
  for (const m of ['primero', 'segundo', 'tercero']) assert.equal(c.text().split(m).length, 2, m);
  // El motor se reinicia: un momento sin nadie en el puerto.
  x.app.server.closeAllConnections(); await new Promise((r) => x.app.server.close(r));
  c.type('durante el corte' + KEY.enter);
  await new Promise((r) => setTimeout(r, 700));
  await new Promise((r) => x.app.server.listen(port, address, r));
  await until(async () => (await x.state()).messages.filter((m) => m.text === 'durante el corte').length === 1, 'enviado');
});

test('lo que se pide sin proyecto espera en la caja, y borrar no está ya elegido', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: false, title: 'Emojis ✅⚡⭐ '.repeat(9) })] }), other = path.join(x.root, 'suelta');
  fs.mkdirSync(other);
  const term = vt(80, 24), over = terminal({ argv: ['añade cupones'], port: x.app.server.address().port, input: term.input, output: term.output, cwd: other });
  const see = (w) => until(() => term.screen().includes(w), () => `ver ${w} en:\n${term.text()}`);
  await see('¿Con qué proyecto'); await new Promise((r) => setTimeout(r, 300));
  term.type(KEY.enter); await see('❯ añade cupones');
  assert.equal(x.calls.length, 0);
  term.type(KEY.enter); await see('❯ Empezar'); term.type(KEY.enter); await see('❯ Ver los cambios');
  assert.equal(term.text().split('╭').length, 2, 'los emojis no descolocan el dibujo');
  term.type(KEY.up); await see('❯ Descartarlos'); term.type(KEY.enter); await see('❯ No');
  term.type(KEY.enter); await see('❯ Descartarlos');
  assert.equal((await x.state()).runs[0].status, 'ready');
  term.type(KEY.ctrlC + KEY.ctrlC); await over;
});
