import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { trim, trimmed } from '../src/trim.js';
import { lookup, codeFiles } from '../src/symbols.js';

const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\n');

test('recorte: de las pruebas solo quedan los fallos', () => {
  const s = trim('npm test', `${many(200, (i) => `✔ va bien el caso ${i} (1ms)`)}\n✖ suma mal\n  Error: 2 !== 3\n  at suma.test.js:4\nℹ pass 200\nℹ fail 1`);
  assert.match(s, /✖ suma mal\n  Error: 2 !== 3\n  at suma\.test\.js:4\nℹ pass 200/); assert.match(s, /200 líneas de pruebas que pasan/); assert.ok(!/va bien/.test(s) && s.length < 400);
});
test('recorte: repetidas, progreso, colores y líneas enormes', () => {
  const s = trim('npm install', `\u001b[32mhola\u001b[0m\n${many(100, () => 'esperando al servidor')}\n${many(300, (i) => `${i} %\r`).replaceAll('\n', '')}listo\n${'x'.repeat(5000)}`);
  assert.match(s, /^hola\nesperando al servidor\n\[… la misma línea 99 veces más …\]\nlisto\nx{500} \[… 4500 caracteres más\]/);
});
test('recorte: lo largo guarda principio, final y los errores de en medio', () => {
  const s = trim('node build.js', `INICIO\n${many(2000, (i) => `paso ${i} con algo de texto`)}\nError: falta la clave\n${many(2000, (i) => `otro ${i} con algo de texto`)}\nFINAL`);
  assert.ok(s.length < 10_000); for (const x of ['INICIO', 'Error: falta la clave', 'FINAL']) assert.ok(s.includes(x), x);
});
test('recorte: no toca lo corto ni lo que se pide leer, y no cuelga', () => {
  assert.equal(trim('ls', 'a\nb'), null);
  const file = many(900, (i) => `ok ${i} línea distinta del archivo`);
  for (const c of ['cat a.txt', 'Get-Content a.txt', 'git diff HEAD', 'cd x && sed -n 1,900p a']) assert.equal(trim(c, file), null, c);
  const t = Date.now(); trim('x', 'a '.repeat(500_000)); trim('x', `${'\u001b['.repeat(200_000)}`); assert.ok(Date.now() - t < 2000);
});
test('recorte: cada programa recibe la respuesta en su formato', () => {
  const out = many(300, () => 'igual que antes'), m = { tool_name: 'Bash', tool_input: { command: 'x' } };
  const c = trimmed({ ...m, tool_response: { stdout: out, stderr: 'ojo', interrupted: false, isImage: false } }, 'claude');
  assert.equal(c.hookSpecificOutput.updatedToolOutput.stderr, 'ojo'); assert.match(c.hookSpecificOutput.updatedToolOutput.stdout, /299 veces/); assert.ok(c.saved > 3000);
  const x = trimmed({ ...m, tool_response: out }, 'codex'); assert.equal(x.decision, 'block'); assert.match(x.reason, /299 veces/);
  for (const r of [undefined, null, 3, { stdout: 1 }, 'corto', { stdout: out, isImage: true }]) assert.equal(trimmed({ ...m, tool_response: r }, 'claude'), null);
  assert.equal(trimmed({ ...m, tool_name: 'Read', tool_response: out }, 'codex'), null);
});
test('ver código: definición entera y usos, sin secretos ni rutas raras', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aip-sym-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
  put('src/a.js', 'export function sumar(a, b) {\n  if (a) {\n    return a + b;\n  }\n  return b;\n}\nconst otra = 1;\n');
  put('src/b.js', "import { sumar } from './a.js';\nclass Caja {\n  total() {\n    return sumar(1, 2);\n  }\n  vacia() {}\n}\n");
  put('m.py', 'def sumar(a):\n    x = a\n\n    return x\n\nprint(1)\n'); put('.env', 'sumar=secreto'); put('node_modules/z.js', 'sumar()');
  execFileSync('git', ['init', '-q'], { cwd: dir }); execFileSync('git', ['add', 'src', 'm.py'], { cwd: dir });
  const s = await lookup(dir, ['sumar()', 'Caja.total', '--open-files-in-pager=x', 'noexiste']);
  assert.match(s, /src\/a\.js:1-6\nexport function sumar\(a, b\) \{[\s\S]*return b;\n\}/); assert.ok(!/const otra/.test(s)); assert.match(s, /m\.py:1-4\ndef sumar/);
  assert.match(s, /src\/b\.js:4: return sumar\(1, 2\);/); assert.match(s, /## total\nsrc\/b\.js:3-5/); assert.match(s, /## noexiste\nNo aparece/); assert.ok(!/secreto|node_modules|pager/.test(s));
  assert.equal(await codeFiles(dir), 3);
});
