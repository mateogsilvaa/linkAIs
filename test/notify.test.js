import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { createNotifier, seal } from '../src/notify.js';
import { setup, T, until } from './setup.js';

const raw = (s) => Buffer.from(s, 'base64url');
const store = () => { const kv = {}; return { kv: (k) => (kv[k] ? structuredClone(kv[k]) : null), setKv: (k, v) => { kv[k] = structuredClone(v); }, all: kv }; };
function phone() {
  const k = createECDH('prime256v1'); k.generateKeys();
  const auth = randomBytes(16), keys = { p256dh: k.getPublicKey('base64url'), auth: auth.toString('base64url') };
  const open = (b) => {
    const salt = b.subarray(0, 16), from = b.subarray(21, 86), body = b.subarray(86);
    const ikm = Buffer.from(hkdfSync('sha256', k.computeSecret(from), auth, Buffer.concat([Buffer.from('WebPush: info\0'), k.getPublicKey(), from]), 32));
    const d = createDecipheriv('aes-128-gcm', Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16)), Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12)));
    d.setAuthTag(body.subarray(-16));
    return JSON.parse(Buffer.concat([d.update(body.subarray(0, -16)), d.final()]).subarray(0, -1).toString());
  };
  return { keys, open };
}

test('el cifrado es el del estándar: da el resultado del ejemplo de la RFC 8291', () => {
  const out = seal({ p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    'When I grow up, I want to be a watermelon', { salt: raw('DGv6ra1nlYgDCS1FRnbzlw'), secret: raw('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw') });
  assert.equal(out.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('avisa a cada móvil y al ordenador, y calla si ya lo estás mirando', async () => {
  const db = store(), a = phone(), sent = [], pc = [];
  let t = 1e12, status = 201;
  const n = createNotifier({ db, now: () => t, desktop: async (x) => { pc.push(x); return null; }, send: async (url, o) => { sent.push([url, o]); return { ok: status < 300, status }; } });
  n.subscribe('m1', { endpoint: 'https://web.push.apple.com/abc', keys: a.keys });
  const ev = { projectId: 3, project: 'Tienda', title: 'Plan listo', body: '**Añadir** cupones' };
  await n.notice(ev);
  assert.deepEqual(a.open(sent[0][1].body), { projectId: 3, title: 'Plan listo · Tienda', body: 'Añadir cupones' });
  assert.match(sent[0][1].headers.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]{86}, k=/);
  assert.equal(pc.length, 1);

  n.seen('x', null, { project: 3, active: true });
  await n.notice(ev);
  assert.equal(pc.length, 1, 'lo tienes delante');
  await n.notice({ ...ev, projectId: 4 });
  assert.equal(pc.length, 2, 'estás en otro proyecto');
  t += 121_000;
  await n.notice(ev);
  assert.equal(pc.length, 3, 'llevas dos minutos sin tocar nada');

  n.setDesktop(false);
  await n.notice(ev);
  assert.equal(pc.length, 3); assert.equal(sent.length, 4);
  status = 410;
  await n.notice(ev);
  assert.equal(n.status('m1').on, false, 'quitó el permiso');
});

test('solo manda a servicios de avisos conocidos', () => {
  const n = createNotifier({ db: store(), desktop: async () => null }), { keys } = phone();
  for (const endpoint of ['http://web.push.apple.com/a', 'https://127.0.0.1/a', 'https://push.apple.com.evil.test/a', 'https://web.push.apple.com:8443/a', 'https://a@web.push.apple.com/a', '']) assert.throws(() => n.subscribe('m', { endpoint, keys }), /no conozco/);
  assert.throws(() => n.subscribe('m', { endpoint: 'https://fcm.googleapis.com/a', keys: { p256dh: 'AA', auth: 'AA' } }), /incompleto/);
  assert.throws(() => n.subscribe(null, { endpoint: 'https://fcm.googleapis.com/a', keys }));
});

test('avisa al pedir el visto bueno y al terminar, una vez cada cosa', async (t) => {
  const got = [];
  const x = await setup(t, { tasks: [T({ title: 'Crear el carrito', needs_review: false })], desktop: async (n) => { got.push(n); return null; } });
  await x.plan();
  await until(() => got.length, 'aviso del plan');
  assert.equal(got[0].projectId, x.id);
  assert.match(got[0].title, /visto bueno/);
  await x.api('POST', `/api/runs/${(await x.state()).runs[0].id}/approve`);
  await x.reach('ready');
  await until(() => got.length > 1, 'aviso del final');
  assert.match(got[1].title, /Terminado/);
  await x.api('POST', `/api/runs/${(await x.state()).runs[0].id}/merge`);
  assert.equal(got.length, 2, 'lo que haces tú no se avisa');
});

test('parar algo tú no avisa; que falle, sí', async (t) => {
  const got = [];
  const x = await setup(t, { tasks: [T({ needs_review: false })], desktop: async (n) => { got.push(n); return null; }, onWrite: async () => { throw new Error('se ha roto'); } });
  const run = await x.plan();
  await x.api('POST', `/api/runs/${run.id}/approve`);
  await x.reach('paused');
  await until(() => got.some((n) => /pausa/.test(n.title)), 'aviso de la pausa');
  assert.match(got.at(-1).body, /se ha roto/);
});
