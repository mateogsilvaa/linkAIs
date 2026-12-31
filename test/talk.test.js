import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { setup, until } from './setup.js';
import { createVoice, seconds } from '../src/voice.js';
import { fakeLm } from './lmstudio.js';

const wav = (secs) => { const n = Math.round(secs * 32_000), b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16_000, 24); b.writeUInt32LE(32_000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
const LOCAL = { models: async () => [{ id: 'mini', isDefault: true, efforts: [] }], status: async () => ({ running: true, roles: [] }) };
const quiet = async (x) => until(async () => { const s = await x.state(); return !s.chatting && !s.queued.length && s; }, 'respuesta');

test('hablar con la IA local: contesta ella y las grandes leen lo hablado', async (t) => {
  const x = await setup(t, { tasks: [], local: LOCAL });
  await x.api('POST', `/api/projects/${x.id}/messages`, { text: 'qué hace a.js', to: 'local' });
  let s = await quiet(x);
  assert.deepEqual(x.calls.map((c) => c.id), ['local']);
  assert.equal(s.messages.at(-1).author, 'local'); assert.equal(s.messages.at(-1).text, 'hecho');
  await x.api('POST', `/api/projects/${x.id}/messages`, { text: 'ahora tú' });
  s = await quiet(x);
  assert.equal(x.calls[1].id, 'claude'); assert.match(x.calls[1].prompt, /\[Persona\] qué hace a\.js[\s\S]*\[IA local\] hecho/);
});

test('contexto: lo escribe la local, lo leen las grandes entero y se puede corregir o quitar', async (t) => {
  const doc = `# Reservas\n${'dato importante. '.repeat(400)}FIN`;
  const x = await setup(t, { tasks: [], local: { ...LOCAL, run: async (o) => { seen.push(o); return { text: `\`\`\`markdown\n${doc}\n\`\`\``, usage: { model: 'm', fresh: 1, cached: 0, output: 1 } }; } } }), seen = [];
  const ask = async (text, to) => { await x.api('POST', `/api/projects/${x.id}/messages`, { text, to }); return quiet(x); };
  let s = await ask('las reservas', 'context');
  const m = s.messages.at(-1), ctx = `/api/projects/${x.id}/context`;
  assert.equal(m.text, doc); assert.deepEqual(m.meta, { context: true, use: true }); assert.match(seen[0].prompt, /Tema: las reservas/);
  await ask('hazlo');
  assert.ok(x.calls.at(-1).prompt.includes(`<contexto>\n${doc}\n</contexto>`)); assert.equal(x.calls.at(-1).prompt.split('dato importante').length, 401);
  await x.api('POST', ctx, { message: m.id, text: '# Corregido' }); await ask('otra vez');
  assert.ok(x.calls.at(-1).prompt.includes('<contexto>\n# Corregido\n</contexto>'));
  await x.api('POST', ctx, { message: m.id, use: false }); await ask('y otra');
  assert.ok(!x.calls.at(-1).prompt.includes('<contexto>'));
  await x.api('POST', ctx, { message: m.id, use: true }); s = await ask('pagos', 'context');
  assert.equal(s.messages.filter((y) => y.meta?.use).length, 1); assert.equal(s.messages.at(-1).meta.use, true);
  await assert.rejects(x.api('POST', ctx, { message: s.messages[0].id, use: true }), /no existe/);
});

test('sin IA local se explica cómo abrirla', async (t) => {
  const x = await setup(t, { tasks: [] });
  await x.api('POST', `/api/projects/${x.id}/messages`, { text: 'hola', to: 'local' });
  assert.match((await quiet(x)).messages.at(-1).text, /Abre Ollama o LM Studio/); assert.equal(x.calls.length, 0);
});

test('LM Studio: se detecta solo, contesta, busca y avisa si algo falla', async (t) => {
  const lm = fakeLm(), port = await lm.listen(); t.after(() => { lm.s.closeAllConnections(); lm.s.close(); });
  process.env.AIP_LMSTUDIO = `http://127.0.0.1:${port}`; process.env.AIP_OLLAMA = 'http://127.0.0.1:1';
  const { local, assign } = await import('../src/providers/local.js?lm');
  const s = await local.status();
  assert.deepEqual(s.apps.map((a) => [a.id, a.running, a.n]), [['ollama', false, 0], ['lmstudio', true, 2]]);
  assert.ok(s.roles.every((r) => r.ready)); assert.equal((await local.models()).length, 1);
  const said = [], r = await local.run({ prompt: 'hola', onEvent: (e) => said.push(e.text) });
  assert.equal(r.text, 'Hola, soy ñandú.'); assert.deepEqual(r.usage, { model: 'google/gemma-4-12b', fresh: 12, cached: 0, output: 7 });
  assert.match(said[0], /Abriendo el modelo/);
  const sent = lm.seen.find((q) => q.url === '/api/v1/chat').b;
  assert.equal(sent.context_length, 16384); assert.equal(sent.reasoning, 'off'); assert.equal(sent.store, false);
  assert.deepEqual(await local.embed(['a', 'bbb']), [[1, 1], [3, 1]]); assert.equal(await local.embedder(), 'nomic-embed');
  local.configure({ deep: 'no-existe' }); assert.equal((await local.status()).roles[0].picked, false);
  local.configure({ deep: 'google/gemma-4-12b' }); assert.equal((await local.status()).roles[0].picked, true);
  await assert.rejects(local.run({ prompt: 'x'.repeat(60_000) }), /poco contexto/);
  // Sin elegir nada: el más capaz que quepa en la mitad de la memoria; para redactar, el más ligero.
  const M = (id, gb, o) => ({ id, bytes: gb * 1e9, ...o });
  const a = assign([M('gordo', 40), M('medio', 9), M('ligero', 3)], {}, 32e9); assert.equal(a.deep.id, 'medio'); assert.equal(a.fast.id, 'ligero');
  assert.equal(assign([M('gordo', 40), M('ligero', 3, { loaded: 8192 })], {}, 32e9).deep.id, 'ligero');
});

test('LM Studio: con clave o cortado a medias no se queda colgado', async (t) => {
  for (const [o, k] of [[{ locked: true }, 'clave'], [{ cut: true }, 'corte']]) {
    const lm = fakeLm(o), port = await lm.listen(); t.after(() => { lm.s.closeAllConnections(); lm.s.close(); });
    process.env.AIP_LMSTUDIO = `http://127.0.0.1:${port}`; process.env.AIP_OLLAMA = 'http://127.0.0.1:1';
    const { local } = await import(`../src/providers/local.js?${k}`);
    if (o.locked) { const s = await local.status(); assert.equal(s.apps[1].locked, true); assert.ok(!s.roles[0].ready); } else await assert.rejects(local.run({ prompt: 'hola' }));
  }
});

test('voz: descarga comprobada, transcripción y nada guardado', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'voz-')); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const zip = Buffer.from('zip'), model = Buffer.from('modelo'), sha = (b) => createHash('sha256').update(b).digest('hex'), ran = [];
  const files = [{ name: 'programa.zip', bytes: 3, sha: sha(zip), url: 'z' }, { name: 'modelo.bin', bytes: 6, sha: 'otra', url: 'm' }];
  const run = async (cmd, args) => { ran.push({ cmd, args }); if (/tar/.test(cmd)) { const r = path.join(args.at(-1), 'Release'); fs.mkdirSync(r); for (const n of ['whisper-cli.exe', 'whisper.dll', 'ggml-cpu-x64.dll', 'sobra.exe']) fs.writeFileSync(path.join(r, n), ''); return {}; } assert.ok(fs.existsSync(args[3])); return { stdout: said }; };
  let said = '\n Hola,  equipo.\n';
  const v = createVoice({ home, files, run, supported: true, download: async (u) => new Response(u === 'z' ? zip : model) });
  assert.equal(v.status().state, 'missing'); assert.throws(() => v.transcribe(wav(1)), /Activa antes/);
  v.install(); await v.settled(); assert.match(v.status().error, /no es el esperado/); assert.equal(v.status().state, 'missing'); assert.deepEqual(fs.readdirSync(home), []);
  files[1].sha = sha(model); v.install(); await v.settled(); assert.equal(v.status().state, 'ready');
  assert.deepEqual(fs.readdirSync(path.join(home, 'voz')).sort(), ['ggml-cpu-x64.dll', 'modelo.bin', 'whisper-cli.exe', 'whisper.dll']);
  assert.equal(await v.transcribe(wav(2), { words: ['mitienda'] }), 'Hola, equipo.'); assert.match(ran.at(-1).args.join(' '), /mitienda/);
  said = ' T'; assert.equal(await v.transcribe(wav(2)), ''); assert.equal(await v.transcribe(wav(0.2)), '');
  await assert.rejects(v.transcribe(Buffer.from('nada'))); assert.throws(() => seconds(Buffer.alloc(100)), /No entiendo/);
  assert.deepEqual(fs.readdirSync(home), ['voz']);
});

test('voz por la red: solo audio, con tope de tamaño', async (t) => {
  const x = await setup(t, {}), url = `${x.base}/api/projects/${x.id}/voice`;
  const post = (type, body) => fetch(url, { method: 'POST', headers: { 'content-type': type }, body });
  assert.equal((await post('text/plain', 'x')).status, 415);
  assert.match((await (await post('audio/wav', wav(1))).json()).error, /Activa antes/);
});
