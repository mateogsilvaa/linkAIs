// Ponerse al día sin que nadie cierre ni abra nada: la pantalla se recarga y el motor se reinicia cuando no hay trabajo.
import { createHash } from 'node:crypto';
import { execFile, fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const RESTART = 75;
const files = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort();

/** Huella del contenido de una carpeta. Solo relee los archivos si alguno ha cambiado. */
export function fingerprint(dir) {
  let stamp, hash;
  return () => {
    try {
      const list = files(dir), now = list.map((f) => { const s = fs.statSync(f); return `${f}|${s.size}|${s.mtimeMs}`; }).join();
      if (now !== stamp) {
        const h = createHash('sha256');
        for (const f of list) h.update(path.relative(dir, f)).update(fs.readFileSync(f));
        hash = h.digest('hex').slice(0, 12); stamp = now;
      }
    } catch { /* se está guardando ahora mismo: vale la anterior */ }
    return hash;
  };
}

/** Avisa cuando un cambio lleva dos vueltas quieto, para no pillar los archivos a medio guardar. */
export function watch({ screen, engine, onScreen, onEngine, every = 3000 }) {
  let shown = screen(), ran = engine(), last = `${shown}${ran}`;
  const timer = setInterval(() => {
    const s = screen(), e = engine(), still = `${s}${e}` === last;
    last = `${s}${e}`;
    if (!still) return;
    if (e !== ran) return onEngine(() => { ran = e; });
    if (s !== shown) { shown = s; onScreen(s); }
  }, every);
  timer.unref();
  return () => clearInterval(timer);
}

/** ¿Se puede cargar el motor nuevo? Así un archivo roto no deja a nadie sin LinkAIs. */
export const loads = (main) => new Promise((ok) => {
  execFile(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(main).href)}); process.exit(0)`], { windowsHide: true, timeout: 20_000 }, (e) => ok(!e));
});

/** Mantiene el motor en marcha y lo vuelve a abrir cuando se cierra para actualizarse. */
export function supervise(main) {
  let child, falls = [];
  const run = () => {
    const born = Date.now();
    child = fork(main, ['--motor'], { stdio: 'inherit', windowsHide: true });
    child.on('exit', (code) => {
      if (code === RESTART) return run();
      // Si falla ya en marcha se vuelve a abrir solo; si no llega a arrancar o falla sin parar, se avisa.
      falls = [...falls.filter((t) => born - t < 10 * 60_000), born];
      if (code && Date.now() - born > 10_000 && falls.length <= 3) { console.error(`El motor ha fallado (código ${code}). Lo vuelvo a abrir.`); return run(); }
      process.exit(code ?? 1);
    });
  };
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
  run();
}
