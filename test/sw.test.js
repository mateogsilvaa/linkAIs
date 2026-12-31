// La copia guardada en el móvil: nunca puede mezclar archivos de dos versiones.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function worker(net) {
  const on = {}, store = new Map([['/', 'html viejo'], ['/app.js', 'js viejo']]);
  const wrap = (body) => ({ ok: true, body, clone: () => wrap(body), text: async () => body });
  const caches = { open: async () => ({ addAll: async (l) => { const all = await Promise.all(l.map(async (r) => { const [ms, b] = net[new URL(r.url).pathname] ?? [1, 'otro']; await new Promise((ok) => setTimeout(ok, ms)); if (!b) throw new Error('sin red'); return [new URL(r.url).pathname, b]; })); for (const [k, b] of all) store.set(k, b); } }), match: async (k) => (store.has(k) ? wrap(store.get(k)) : undefined) };
  // Los 2,5 s de paciencia se quedan en 25 ms.
  vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { caches, URL, Request: class { constructor(u) { this.url = `https://pc${u}`; } }, Set, Map, Promise, Error, String, location: { origin: 'https://pc' }, addEventListener: (k, f) => { on[k] = f; }, setTimeout: (f, ms) => setTimeout(f, ms / 100), fetch: async (r) => { const [ms, body] = net[new URL(r.url).pathname]; await new Promise((ok) => setTimeout(ok, ms)); if (!body) throw new Error('sin red'); return wrap(body); }, clients: {}, registration: {}, skipWaiting() {} });
  const get = async (path, mode, ids) => { let answer; on.fetch({ request: { url: `https://pc${path}`, method: 'GET', mode }, ...ids, respondWith: (p) => { answer = p; }, waitUntil: (p) => { w.idle = p; } }); return (await answer).body; };
  const w = { store, open: (id) => get('/', 'navigate', { resultingClientId: id }), file: (id) => get('/app.js', 'no-cors', { clientId: id }) };
  return w;
}

test('si la página es nueva se espera a sus archivos, aunque tarden', async () => {
  const w = worker({ '/': [1, 'html nuevo'], '/app.js': [60, 'js nuevo'] });
  assert.equal(await w.open('a'), 'html nuevo'); assert.equal(await w.file('a'), 'js nuevo');
  await w.idle; assert.deepEqual([w.store.get('/'), w.store.get('/app.js')], ['html nuevo', 'js nuevo'], 'y queda guardada entera');
});
test('si el ordenador se va a media carga, no se rellena con archivos de la versión anterior', async () => {
  const w = worker({ '/': [1, 'html nuevo'], '/app.js': [5, null] });
  assert.equal(await w.open('a'), 'html nuevo'); await assert.rejects(w.file('a'));
  await w.idle; assert.deepEqual([...w.store.values()], ['html viejo', 'js viejo']);
  const same = worker({ '/': [1, 'html viejo'], '/app.js': [5, null] });
  await same.open('a'); assert.equal(await same.file('a'), 'js viejo');
});
test('si la página sale de la copia, sus archivos también, y la copia no cambia a medias', async () => {
  const w = worker({ '/': [60, 'html nuevo'], '/app.js': [1, 'js nuevo'] });
  assert.equal(await w.open('a'), 'html viejo'); assert.equal(await w.file('a'), 'js viejo');
  await new Promise((r) => setTimeout(r, 90));
  assert.deepEqual([...w.store.values()], ['html viejo', 'js viejo']);
});
test('con el ordenador apagado se abre igual', async () => {
  const w = worker({ '/': [1, null], '/app.js': [1, null] });
  assert.equal(await w.open('a'), 'html viejo'); assert.equal(await w.file('a'), 'js viejo');
});
