// Acceso desde el móvil, con Tailscale y el registro de Windows simulados.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { setup, until } from './setup.js';

const HOST = 'pc.red.ts.net';
function fakeTailscale({ state = 'Running', serve = {} } = {}) {
  const f = { state, serve, calls: [] };
  f.ts = async (a) => {
    f.calls.push(a.join(' '));
    if (f.state === 'missing') return { ok: false, missing: true, out: '', err: '' };
    if (a[0] === 'status') return { ok: true, out: JSON.stringify({ BackendState: f.state, Self: { DNSName: `${HOST}.` } }), err: '' };
    if (a[1] === 'status') return { ok: true, out: JSON.stringify(f.serve), err: '' };
    const port = a.join(' ').match(/--https=(\d+)/)[1];
    if (a.at(-1) === 'off') { delete f.serve.TCP?.[port]; delete f.serve.Web?.[`${HOST}:${port}`]; return { ok: true, out: '', err: '' }; }
    if (f.link) return { ok: false, out: `Serve is not enabled on your tailnet.\nTo enable, visit:\n\n ${f.link}\n`, err: '' };
    f.serve.TCP = { ...f.serve.TCP, [port]: { HTTPS: true } };
    f.serve.Web = { ...f.serve.Web, [`${HOST}:${port}`]: { Handlers: { '/': { Proxy: a.at(-1) } } } };
    return { ok: true, out: '', err: '' };
  };
  return f;
}
// Como lo haría Tailscale: habla con el puerto local conservando el nombre público.
const from = (f, port = 443) => (method, url, { body, cookie, host = HOST, headers = {} } = {}) => new Promise((ok, no) => {
  const r = http.request(f.serve.Web[`${HOST}:${port}`].Handlers['/'].Proxy + url, { method, headers: { host, ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers } }, async (res) => {
    let raw = ''; for await (const c of res) raw += c;
    ok({ status: res.statusCode, cookie: res.headers['set-cookie']?.[0], data: (() => { try { return JSON.parse(raw); } catch { return raw; } })() });
  });
  r.on('error', no); r.end(body && JSON.stringify(body));
});

test('móvil: se vincula una vez con un código y nadie más entra', async (t) => {
  const f = fakeTailscale(), x = await setup(t, { system: { ts: f.ts } });
  const on = await x.api('POST', '/api/remote/on');
  assert.equal(on.url, `https://${HOST}`); assert.equal(on.working, true); assert.match(on.code, /^[A-Z2-9]{8}$/);
  const phone = from(f);
  assert.equal((await phone('GET', '/')).status, 200);
  assert.equal((await phone('GET', '/api/projects')).status, 401);
  assert.equal((await phone('GET', '/api/events')).status, 401);
  assert.equal((await phone('GET', '/api/projects', { host: new URL(x.base).host })).status, 403, 'no vale hacerse pasar por este ordenador');
  assert.equal((await phone('POST', '/api/pair', { body: { code: on.code }, headers: { origin: 'https://malo.example' } })).status, 403);
  assert.equal((await phone('GET', '/', { headers: { 'tailscale-funnel-request': '?1' } })).status, 403);
  const paired = await phone('POST', '/api/pair', { body: { code: on.code.toLowerCase(), name: 'iPhone<script>' } });
  assert.equal(paired.status, 200);
  for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict']) assert.ok(paired.cookie.includes(flag));
  const cookie = paired.cookie.split(';')[0];
  assert.equal((await phone('GET', '/api/projects', { cookie })).data[0].name, 'P');
  assert.equal((await phone('POST', '/api/pair', { body: { code: on.code } })).status, 400, 'el código sirve una vez');
  for (const url of ['/api/remote/off', '/api/remote/code', '/api/remote/on', '/api/accounts', '/api/accounts/login', '/api/accounts/remove']) assert.equal((await phone('POST', url, { body: {}, cookie })).status, 403);
  const s = await x.api('GET', '/api/remote');
  assert.equal(s.devices[0].name, 'iPhonescript'); assert.equal(s.devices[0].hash, undefined);
  assert.ok(!JSON.stringify(x.app.db.kv('remote')).includes(cookie.split('=')[1]), 'la llave no se guarda');
  await x.api('POST', '/api/remote/forget', { id: s.devices[0].id });
  assert.equal((await phone('GET', '/api/projects', { cookie })).status, 401);
});

test('móvil: cinco códigos fallidos anulan el bueno', async (t) => {
  const f = fakeTailscale(), x = await setup(t, { system: { ts: f.ts } });
  const { code } = await x.api('POST', '/api/remote/on');
  for (let i = 0; i < 5; i++) assert.equal((await from(f)('POST', '/api/pair', { body: { code: 'AAAAAAAA' } })).status, 400);
  assert.equal((await from(f)('POST', '/api/pair', { body: { code } })).status, 400);
});

test('móvil: respeta lo que ya compartas y explica lo que falta', async (t) => {
  const f = fakeTailscale({ state: 'NeedsLogin' }), x = await setup(t, { system: { ts: f.ts } });
  await assert.rejects(x.api('POST', '/api/remote/on'), /inicia sesión/);
  f.state = 'missing'; assert.equal((await x.api('GET', '/api/remote')).state, 'missing');
  f.state = 'Running'; f.link = 'https://login.tailscale.com/f/serve?node=x';
  const need = await x.api('POST', '/api/remote/on');
  assert.equal(need.link, f.link); assert.equal(need.on, false);
  f.link = null;
  f.serve = { TCP: { 443: { HTTPS: true }, 8443: { HTTPS: true } }, Web: { [`${HOST}:443`]: { Handlers: { '/': { Proxy: 'http://127.0.0.1:3000' } } } }, AllowFunnel: { [`${HOST}:8443`]: true } };
  assert.equal((await x.api('POST', '/api/remote/on')).url, `https://${HOST}:10000`);
  assert.equal((await from(f, 10000)('GET', '/', { host: `${HOST}:10000` })).status, 200);
  const off = await x.api('POST', '/api/remote/off');
  assert.equal(off.on, false); assert.equal(f.serve.Web[`${HOST}:443`].Handlers['/'].Proxy, 'http://127.0.0.1:3000');
  assert.equal(f.serve.TCP[10000], undefined);
});

test('móvil: lo escrito sin conexión llega una sola vez y en orden', async (t) => {
  const f = fakeTailscale(), x = await setup(t, { tasks: [], system: { ts: f.ts } });
  const { code } = await x.api('POST', '/api/remote/on'), phone = from(f);
  const cookie = (await phone('POST', '/api/pair', { body: { code } })).cookie.split(';')[0];
  const send = (id, text) => phone('POST', `/api/projects/${x.id}/messages`, { body: { id, text }, cookie });
  for (const [id, text] of [['mensaje-1', 'uno'], ['mensaje-2', 'dos'], ['mensaje-1', 'uno'], ['mensaje-3', 'tres']]) assert.equal((await send(id, text)).status, 200);
  await until(async () => { const s = await x.state(); return !s.chatting && !s.queued.length; }, 'cola vacía');
  assert.deepEqual((await x.state()).messages.filter((m) => m.author === 'user').map((m) => m.text), ['uno', 'dos', 'tres']);
  assert.equal((await send('mensaje-2', 'dos')).status, 200);
  assert.equal((await x.state()).messages.filter((m) => m.text === 'dos').length, 1);
});

test('abrir con Windows: solo si lo activas', async (t) => {
  const calls = []; let value = '';
  const reg = async (a) => { calls.push(a[0]); if (a[0] === 'add') value = a[a.indexOf('/d') + 1]; if (a[0] === 'delete') value = ''; return { ok: true, out: value, err: '' }; };
  const x = await setup(t, { system: { ts: fakeTailscale().ts, reg, exe: process.execPath } });
  assert.equal((await x.api('GET', '/api/remote')).autostart, false); assert.ok(!calls.includes('add'));
  assert.equal((await x.api('POST', '/api/remote/autostart', { on: true })).autostart, true); assert.match(value, /" --inicio$/);
  assert.equal((await x.api('POST', '/api/remote/autostart', { on: false })).autostart, false);
});

test('móvil: el ordenador sabe cuál está conectado ahora', async (t) => {
  const f = fakeTailscale(), x = await setup(t, { system: { ts: f.ts } });
  const { code } = await x.api('POST', '/api/remote/on'), phone = from(f);
  const cookie = (await phone('POST', '/api/pair', { body: { code } })).cookie.split(';')[0];
  const online = async () => (await x.api('GET', '/api/remote')).devices[0].online;
  assert.equal(await online(), false);
  const r = http.get(f.serve.Web[`${HOST}:443`].Handlers['/'].Proxy + '/api/events', { headers: { host: HOST, cookie } }, (res) => res.on('error', () => {}).resume());
  r.on('error', () => {});
  await until(online, 'conectado');
  r.destroy();
  await until(async () => !(await online()), 'desconectado');
});
