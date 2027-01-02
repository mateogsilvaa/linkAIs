import test from 'node:test';
import assert from 'node:assert/strict';
import { createPet, KINDS, EGG_AT } from '../src/pet.js';

test('el huevo sale a las 5 horas y de él, una de siete mascotas', () => {
  const kv = {};
  let t = 1e12, r = 0;
  const pet = createPet({ kv: (k) => kv[k], setKv: (k, v) => { kv[k] = v; } }, { now: () => t, pick: () => r });
  const spend = (s) => { let v; for (let i = 0; i < s; i += 30) { t += 30_000; v = pet.beat(); } return v; };
  pet.beat();
  assert.equal(spend(EGG_AT - 30).stage, 'none');
  assert.equal(pet.beat({ hatch: true }).stage, 'none', 'no se abre antes de tiempo');
  assert.equal(spend(30).stage, 'egg');
  r = 0.999;
  assert.deepEqual(pet.beat({ hatch: true }), { kind: KINDS[6], stage: 'pet', hidden: false, name: null });
  assert.equal(pet.beat({ name: '  Don   Pulpo de los Mares  ' }).name, 'Don Pulpo de los');
  assert.equal(pet.beat({ name: ' ' }).name, null);
  assert.equal(pet.beat({ hatch: true }).kind, KINDS[6], 'ya no cambia');
  assert.equal(pet.beat({ hidden: true }).hidden, true);
  assert.equal(KINDS.length, 7);
});

test('el tiempo con la app cerrada no cuenta, ni se cuenta doble con dos pantallas', () => {
  const kv = {};
  let t = 1e12;
  const pet = createPet({ kv: (k) => kv[k], setKv: (k, v) => { kv[k] = v; } }, { now: () => t });
  pet.beat();
  t += 3 * 3600_000; pet.beat();
  assert.equal(kv.pet.seconds, 0);
  for (let i = 0; i < 4; i++) { t += 15_000; pet.beat(); }
  assert.equal(kv.pet.seconds, 60);
});

test('cada mascota del motor tiene su dibujo, y solo usa los dos colores del logo', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../public/pet.js', import.meta.url), 'utf8');
  const names = [...src.matchAll(/^  (\w+): \{ name: '/gm)].map((m) => m[1]);
  assert.deepEqual(names, KINDS);
  assert.deepEqual([...new Set(src.match(/#[0-9a-f]{6}/g))].sort(), ['#15141d', '#4d7cff', '#ec5a34']);
});

test('la mascota descansa: nada suyo se anima sin parar, que eso ocupa un núcleo', async () => {
  const css = (await import('node:fs')).readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const rules = [...css.matchAll(/([^{}]*#pet[^{}]*)\{([^{}]*)\}/g)];
  assert.ok(rules.some(([, , body]) => /animation:/.test(body)));
  assert.deepEqual(rules.filter(([, , body]) => /infinite/.test(body)).map(([, sel]) => sel.trim()), []);
});
