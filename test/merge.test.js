// Integrar: qué pasa cuando algo se cruza, y que siempre se pueda salir del paso.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { git, locked } from '../src/git.js';
import { repair, repairLines } from '../src/windows.js';
import { readPaste } from '../src/connections.js';
import { T, until, setup } from './setup.js';

const win = process.platform === 'win32';
const shut = (f) => execFileSync('icacls', [f, '/inheritance:r', '/grant:r', '*S-1-5-18:F'], { stdio: 'ignore' });
/** Como administrador, que es como prueba GitHub, Windows puede leerlo todo y no hay nada que bloquear. */
const seesAll = (f) => {
  try { fs.closeSync(fs.openSync(f, 'r')); } catch { return false; }
  try { execFileSync('fltmc', { stdio: 'ignore' }); return true; } catch { return false; }
};
/** Un proyecto sin git, con un trabajo terminado que escribe en datos/a.json. */
async function apart(t, body = 'IA\n', seen = []) {
  const x = await setup(t, { tasks: [T({ needs_review: false })], onWrite: (o) => { const at = path.join(o.cwd, 'datos', 'a.json'); seen.push(fs.existsSync(at) ? fs.readFileSync(at, 'utf8') : ''); fs.mkdirSync(path.join(o.cwd, 'datos'), { recursive: true }); fs.writeFileSync(path.join(o.cwd, 'datos', 'a.json'), body); } });
  const d = path.join(x.root, 'sin git'); fs.mkdirSync(path.join(d, 'datos'), { recursive: true }); fs.writeFileSync(path.join(d, 'x.txt'), 'x');
  const { id } = await x.api('POST', '/api/projects', { name: 'L', path: d });
  const last = () => x.api('GET', `/api/projects/${id}`);
  const say = async (text) => { await x.api('POST', `/api/projects/${id}/messages`, { text }); await until(async () => !(await last()).chatting, 'chat'); };
  const finish = async () => { await say('haz algo'); const r = (await last()).runs[0]; await x.api('POST', `/api/runs/${r.id}/approve`); await until(async () => (await last()).runs[0].status === 'ready', 'listo'); return r.id; };
  return { x, d, id, last, say, finish, file: path.join(d, 'datos', 'a.json') };
}

describe('integrar', { concurrency: 4 }, () => {
test('un archivo que Windows no deja leer se explica, se arregla y se integra', { skip: !win }, async (t) => {
  const p = await apart(t);
  fs.writeFileSync(p.file, 'IA\n'); shut(p.file);
  if (seesAll(p.file)) return t.skip('como administrador no se puede bloquear un archivo');
  const run = await p.finish();
  await assert.rejects(p.x.api('POST', `/api/runs/${run}/merge`), /Windows no deja leer ni cambiar «datos.a\.json»/);
  const s = await p.last();
  assert.equal(s.runs[0].trouble, 'permisos');
  assert.match(s.messages.at(-1).text, /No he podido integrar.*no se ha perdido/, 'queda en la conversación, donde lo leen las IAs');
  const odd = path.join(p.d, 'datos', 'ñ (1), b.txt'), inside = path.join(p.d, 'otra carpeta');
  fs.writeFileSync(odd, 'x'); shut(odd); fs.mkdirSync(inside); fs.writeFileSync(path.join(inside, 'c.txt'), 'x'); shut(path.join(inside, 'c.txt')); shut(inside);
  assert.deepEqual((await locked(p.d)).sort(), [path.join('datos', 'a.json'), path.join('datos', 'ñ (1), b.txt'), 'otra carpeta'].sort());
  // Lo mismo que haría el permiso de administrador, sin abrir el aviso.
  await repair(p.d, await locked(p.d), async (line) => { execFileSync(process.env.ComSpec, ['/d', '/s', '/c', `"${line}"`], { windowsVerbatimArguments: true, stdio: 'ignore' }); return true; });
  assert.deepEqual(await locked(p.d), []);
  await p.x.api('POST', `/api/runs/${run}/merge`);
  assert.equal((await p.last()).runs[0].status, 'merged');
});

test('si choca con tus cambios, una IA junta las dos versiones y luego se integra', async (t) => {
  const seen = [], p = await apart(t, 'IA\n', seen);
  const run = await p.finish();
  fs.writeFileSync(p.file, 'mía\n');
  await assert.rejects(p.x.api('POST', `/api/runs/${run}/merge`), /Hay que juntar las dos versiones/);
  assert.equal(fs.readFileSync(p.file, 'utf8'), 'mía\n', 'tu archivo sigue igual');
  await p.x.api('POST', `/api/runs/${run}/solve`);
  await until(async () => (await p.last()).runs[0].status === 'ready', 'resuelto');
  const r = (await p.last()).runs[0], call = p.x.calls.at(-1);
  assert.match(r.tasks.at(-1).title, /Juntar tus cambios/);
  assert.match(call.prompt, /datos\/a\.json/);
  assert.match(seen.at(-1), /mía/); assert.match(seen.at(-1), /IA/);
  assert.equal(r.trouble, null);
  await p.x.api('POST', `/api/runs/${run}/merge`);
  assert.equal(fs.readFileSync(p.file, 'utf8').trim(), 'IA');
});

test('no se integra con marcas de choque dentro', async (t) => {
  const p = await apart(t, '<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\n');
  const run = await p.finish();
  await assert.rejects(p.x.api('POST', `/api/runs/${run}/merge`), /marcas de un choque/);
  assert.ok(!fs.existsSync(p.file));
  await p.x.api('POST', `/api/runs/${run}/solve`);
  await until(async () => (await p.last()).runs[0].status === 'ready', 'otra vuelta');
  assert.match((await p.last()).runs[0].tasks.at(-1).title, /Juntar/, 'pide que se resuelvan, no lo da por bueno');
});

test('en un repositorio, un archivo tuyo que git no conocía no se pisa; si es igual, no estorba', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: false })], onWrite: (o) => fs.writeFileSync(path.join(o.cwd, 'n.txt'), 'uno') });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`); await x.reach('ready');
  assert.match((await x.state()).messages.at(-1).text, /Ha cambiado 1 archivo: 1 de datos/);
  fs.writeFileSync(path.join(x.dir, 'n.txt'), 'dos');
  await assert.rejects(x.api('POST', `/api/runs/${run.id}/merge`), /ya hay otra versión de «n\.txt»/);
  assert.equal(fs.readFileSync(path.join(x.dir, 'n.txt'), 'utf8'), 'dos');
  fs.writeFileSync(path.join(x.dir, 'n.txt'), 'uno');
  await x.api('POST', `/api/runs/${run.id}/merge`);
  assert.equal(await git(x.dir, 'status', '--porcelain'), '');
});

test('quien coordina puede mirar el historial, también si está aparte', async (t) => {
  const p = await apart(t);
  await p.say('¿qué ha pasado?');
  const c = p.x.calls.find((q) => q.schema?.properties.has_plan);
  assert.equal(c.mode, 'read');
  assert.equal(c.look.GIT_WORK_TREE, p.d);
  assert.ok(fs.existsSync(path.join(c.look.GIT_DIR, 'HEAD')));
});

test('los conectores se entienden como los dan las webs', () => {
  const ok = (paste, name, part) => { const r = readPaste('', paste); assert.equal(r.name, name); for (const k in part) assert.deepEqual(r.def[k], part[k]); };
  ok('https://mcp.notion.com/mcp', 'notion', { type: 'http', url: 'https://mcp.notion.com/mcp' });
  ok('{"mcpServers":{"gh":{"command":"C:/x.exe","args":["a"]}}}', 'gh', { command: 'C:/x.exe' });
  ok('claude mcp add --transport http linear https://mcp.linear.app/mcp', 'linear', { url: 'https://mcp.linear.app/mcp' });
  ok('claude mcp add db --env CLAVE=1 -- node s.js', 'db', { command: 'node', args: ['s.js'], env: { CLAVE: '1' } });
  if (win) ok('npx -y @modelcontextprotocol/server-memory', 'server-memory', { command: 'cmd', args: ['/c', 'npx', '-y', '@modelcontextprotocol/server-memory'] });
  for (const bad of ['hola', '{"a":', 'http://inseguro.example/mcp']) assert.throws(() => readPaste('', bad));
});

test('las órdenes de administrador no salen del proyecto ni admiten nombres raros', () => {
  assert.deepEqual(repairLines('C:\\p', ['..\\otro', 'a%PATH%.txt', 'x&y.txt']), []);
  assert.equal(repairLines('C:\\p', Array.from({ length: 46 }, (_, i) => `build\\0\\geo-intake\\work\\lib\\paquete-${i}`)).length, 1, 'un solo aviso de Windows');
});
});
