import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup, until, T } from './setup.js';
import { cleanName, createFiles } from '../src/files.js';

const up = async (x, name, body, headers = {}) => {
  const r = await fetch(`${x.base}/api/projects/${x.id}/files?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', ...headers }, body });
  return { status: r.status, ...(await r.json()) };
};
const quiet = async (x) => until(async () => { const s = await x.state(); return !s.chatting && !s.queued.length && s; }, 'respuesta');

test('los nombres no pueden salirse de su carpeta ni romper Windows', () => {
  assert.equal(cleanName('../../a\\b/..\\informe final.pdf'), 'informe final.pdf');
  assert.equal(cleanName('C:\\x\\foto?.png'), 'foto.png');
  assert.equal(cleanName('con.txt'), '_con.txt'); assert.equal(cleanName('.part'), 'part'); assert.equal(cleanName('...'), 'archivo');
  assert.equal(cleanName('a\u202egnp.exe'), 'agnp.exe'); assert.ok(cleanName(`${'ñ'.repeat(400)}.jpeg`).length < 110); assert.match(cleanName(`${'a'.repeat(400)}.jpeg`), /\.jpeg$/);
});

test('se sube, se manda, y la IA que coordina y la que trabaja saben dónde está y pueden leerlo', async (t) => {
  const x = await setup(t, { tasks: [T({ needs_review: false })] });
  const f = await up(x, 'estilo ñ.md', '# Cine');
  assert.equal(f.status, 200); assert.equal(f.size, 6); assert.equal(f.path, undefined);
  await x.api('POST', `/api/projects/${x.id}/messages`, { text: '', files: [f.id] });
  const s = await quiet(x), m = s.messages.find((y) => y.author === 'user');
  assert.equal(m.text, 'Mira lo que te adjunto.'); assert.deepEqual(m.meta.files, [{ id: f.id, name: 'estilo ñ.md', size: 6 }]);
  const dir = path.join(x.root, 'home', 'files', String(x.id)), file = path.join(dir, f.id, 'estilo ñ.md');
  assert.equal(fs.readFileSync(file, 'utf8'), '# Cine');
  const lead = x.calls.find((c) => c.schema?.properties?.has_plan);
  assert.ok(lead.prompt.includes(file)); assert.match(lead.prompt, /\(adjunta: estilo ñ\.md\)/); assert.deepEqual(lead.readAlso, [dir]);
  await x.api('POST', `/api/runs/${s.runs[0].id}/approve`); await x.reach('ready');
  const work = x.calls.find((c) => c.mode === 'write');
  assert.ok(work.prompt.includes(file)); assert.ok(work.readAlso.includes(dir));
  // Lo enviado no se puede quitar por debajo.
  await x.api('POST', `/api/projects/${x.id}/files/remove`, { file: f.id }); assert.ok(fs.existsSync(file));
});

test('sin archivos no cambia nada: ni permisos ni instrucciones', async (t) => {
  const x = await setup(t, { tasks: [] });
  await x.plan();
  assert.deepEqual(x.calls[0].readAlso, []); assert.ok(!x.calls[0].prompt.includes('ha subido la persona'));
  assert.equal((await x.state()).messages[0].meta, null);
});

test('un objetivo lleva sus archivos en todas las vueltas, aunque la conversación crezca', async (t) => {
  const x = await setup(t, { goal: (calls) => ({ state: calls.filter((c) => c.schema?.properties?.state).length > 1 ? 'conseguido' : 'sigue', tasks: [T({ needs_review: false })] }) });
  const f = await up(x, 'guia.txt', 'hola');
  await x.api('POST', `/api/projects/${x.id}/goal`, { text: 'que quede bien', files: [f.id] });
  await until(async () => (await x.state()).project.goal?.state === 'done', 'objetivo');
  const looks = x.calls.filter((c) => c.schema?.properties?.state);
  assert.ok(looks.length > 1 && looks.every((c) => c.prompt.includes('guia.txt')));
});

test('desde el móvil, el mensaje en cola conserva sus archivos', async (t) => {
  const x = await setup(t, { tasks: [] });
  const f = await up(x, 'a.txt', 'a');
  const b = { id: 'mensaje-0001', text: 'mira', files: [f.id] };
  await x.api('POST', `/api/projects/${x.id}/messages`, b); await x.api('POST', `/api/projects/${x.id}/messages`, b);
  const s = await quiet(x), mine = s.messages.filter((m) => m.author === 'user');
  assert.equal(mine.length, 1); assert.equal(mine[0].meta.files[0].id, f.id);
});

test('límites: tamaño, tipo, otra web, otro proyecto, demasiados y sin inventar', async (t) => {
  const x = await setup(t, { tasks: [] }), post = (files) => x.api('POST', `/api/projects/${x.id}/messages`, { text: 'a', files });
  assert.equal((await up(x, 'a', 'x', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await up(x, 'a', 'x', { origin: 'https://malo.example' })).status, 403);
  await assert.rejects(post(['../../aiplatform.db']), /ya no está/); await assert.rejects(post(Array(11).fill('x')), /hasta 10/);
  const f = await up(x, 'a.txt', 'x');
  const otro = await x.api('POST', '/api/projects', { name: 'Q', path: path.join(x.root, 'otro') });
  await assert.rejects(x.api('POST', `/api/projects/${otro.id}/messages`, { text: 'a', files: [f.id] }), /ya no está/);
  await x.api('POST', `/api/projects/${x.id}/files/remove`, { file: f.id }); await assert.rejects(post([f.id]), /ya no está/);
  // El tope se cumple también si no se avisa del tamaño, y no deja restos.
  const small = createFiles({ home: path.join(x.root, 'h2'), max: 10 });
  await assert.rejects(small.save(1, 'g.bin', { headers: {}, async* [Symbol.asyncIterator]() { yield Buffer.alloc(8); yield Buffer.alloc(8); } }), /pesa demasiado/);
  assert.deepEqual(fs.readdirSync(small.dir(1)), []);
});

test('solo las fotos se abren en la página; lo demás se descarga', async (t) => {
  const x = await setup(t, { tasks: [] });
  for (const [name, type, how] of [['f.PNG', 'image/png', /^inline/], ['p.html', 'application/octet-stream', /^attachment/], ['d.svg', 'application/octet-stream', /^attachment/]]) {
    const f = await up(x, name, '<script>1</script>'), r = await fetch(`${x.base}/api/projects/${x.id}/files/${f.id}`);
    assert.equal(r.headers.get('content-type'), type); assert.match(r.headers.get('content-disposition'), how); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.match(r.headers.get('content-security-policy'), /sandbox/);
    assert.equal(await r.text(), '<script>1</script>'); assert.equal(!!f.photo, how.source.includes('inline'));
  }
  assert.equal((await fetch(`${x.base}/api/projects/${x.id}/files/00000000-0000-0000-0000-000000000000`)).status, 404);
});
