// Lo que llega de fuera: móviles, otras webs y conectores.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import test from 'node:test';
import { codexConfig } from '../src/connections.js';
import { sweep } from '../src/config.js';
import { createRemote, COOKIE } from '../src/remote.js';
import { setup, until } from './setup.js';

const NAME = 'pc.red.ts.net';
const fakeTs = () => {
  const web = {};
  return async (args) => {
    if (args[0] === 'status') return { ok: true, out: JSON.stringify({ BackendState: 'Running', Self: { DNSName: `${NAME}.` } }), err: '' };
    if (args[1] === 'status') return { ok: true, out: JSON.stringify({ Web: web }), err: '' };
    const p = args.find((a) => a.startsWith('--https=')).slice(8);
    if (args.at(-1) === 'off') delete web[`${NAME}:${p}`]; else web[`${NAME}:${p}`] = { Handlers: { '/': { Proxy: args.at(-1) } } };
    return { ok: true, out: '', err: '' };
  };
};

test('desvincular un móvil que ha dejado de leer no tira el motor, y lo pendiente no le llega', async (t) => {
  const ts = fakeTs(), said = [];
  const x = await setup(t, { tasks: [], system: { ts }, desktop: async (n) => { said.push(n.title); return null; } });
  await x.api('POST', '/api/remote/on');
  const { code, devices: none } = await x.api('GET', '/api/remote');
  assert.equal(none.length, 0);
  const target = JSON.parse((await ts(['serve', 'status', '--json'])).out).Web[`${NAME}:443`].Handlers['/'].Proxy;
  const port = Number(new URL(target).port);
  const cookie = await new Promise((ok) => {
    const r = http.request({ port, host: '127.0.0.1', path: '/api/pair', method: 'POST', headers: { host: NAME, 'content-type': 'application/json' } }, (res) => { res.resume(); ok(res.headers['set-cookie'][0].split(';')[0]); });
    r.end(JSON.stringify({ code, name: 'Prueba' }));
  });
  assert.ok(cookie.startsWith(COOKIE));
  await until(() => said.includes('Móvil vinculado'), 'aviso en el ordenador');
  // Abre los avisos en directo y no lee nada.
  const s = net.connect(port, '127.0.0.1');
  t.after(() => s.destroy());
  s.on('error', () => {}); s.pause();
  s.write(`GET /api/events HTTP/1.1\r\nHost: ${NAME}\r\nCookie: ${cookie}\r\n\r\n`);
  const phone = async () => (await x.api('GET', '/api/remote')).devices[0];
  await until(async () => (await phone())?.online, 'móvil conectado');
  // Menos del límite que corta solo, pero más de lo que cabe en la conexión.
  for (let i = 0; i < 14; i++) x.app.emit({ type: 'relleno', text: 'x'.repeat(50_000) });
  let broke = null;
  const spy = (e) => { broke = e; };
  process.prependOnceListener('uncaughtException', spy);
  t.after(() => process.off('uncaughtException', spy));
  await x.api('POST', '/api/remote/forget', { id: (await phone()).id });
  x.app.emit({ type: 'relleno' });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(broke, null);
  assert.equal((await x.api('GET', '/api/remote')).devices.length, 0);
});

test('otra web no entra en la API cambiando la forma de la ruta', async (t) => {
  const x = await setup(t, { tasks: [] });
  const get = (p) => new Promise((ok) => http.get({ port: new URL(x.base).port, host: '127.0.0.1', path: p, headers: { host: new URL(x.base).host, 'sec-fetch-site': 'cross-site' } }, (r) => { r.destroy(); ok(r.statusCode); }));
  assert.equal(await get('/api/projects'), 403);
  assert.equal(await get('//x/api/projects'), 403);
  assert.equal(await get('/./api/projects'), 403);
  assert.equal(await get('/'), 200, 'un enlace a LinkAIs sí se puede abrir');
});

test('dos conectores no se pasan las claves en Codex', () => {
  const c = (name, env) => ({ name, kind: 'stdio', command: 'x', args: [], env });
  assert.throws(() => codexConfig([c('a', { API_KEY: '1' }), c('b', { API_KEY: '2' })]), /API_KEY/);
  assert.deepEqual(codexConfig([c('a', { API_KEY: '1' }), c('b', { API_KEY: '1', B: '3' })]).env, { API_KEY: '1', B: '3' });
  assert.throws(() => codexConfig([c('a', { OPENAI_API_KEY: '1' })]), /cambiaría la cuenta/);
});

test('el acceso del móvil solo dice que funciona si se está atendiendo, y se puede reparar', async () => {
  const kv = {}, ts = fakeTs();
  const db = { kv: (k) => kv[k], setKv: (k, v) => { kv[k] = v; } };
  const make = (listen) => createRemote({ db, listen, close() {}, ts, reg: async () => ({ out: '' }) });
  await make(async () => 5000).enable();
  // Al volver a abrir, otro programa tiene el puerto.
  let busy = true;
  const r = make(async () => { if (busy) throw new Error('ocupado'); return 5000; });
  await assert.rejects(r.start());
  assert.equal((await r.status()).working, false);
  busy = false;
  await r.enable();
  assert.equal((await r.status()).working, true);
});

test('al arrancar se borran las claves y grabaciones de un cierre brusco, y nada más', async (t) => {
  const { root } = await setup(t, { tasks: [] }), home = path.join(root, 'h');
  fs.mkdirSync(path.join(home, 'tmp'), { recursive: true }); fs.mkdirSync(path.join(home, 'voz'));
  fs.writeFileSync(path.join(home, 'tmp', 'a.json'), '{}');
  fs.writeFileSync(path.join(home, 'voz-11111111-1111-1111-1111-111111111111.wav'), 'x');
  fs.writeFileSync(path.join(home, 'voz-mia.wav'), 'x');
  sweep(home);
  assert.deepEqual(fs.readdirSync(home).sort(), ['voz', 'voz-mia.wav']);
});
