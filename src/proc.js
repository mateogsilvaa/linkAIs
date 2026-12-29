import { spawn, execFile } from 'node:child_process';
import readline from 'node:readline';
import { agentEnv } from './config.js';

export function killTree(child) {
  if (child.exitCode !== null || !child.pid) return;
  if (process.platform === 'win32') execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else child.kill('SIGTERM');
}

/** Lanza un CLI que emite JSON por líneas. Resuelve con {code, stderr}. */
export function runJsonl(cmd, args, { cwd, input, env, onJson, signal, timeoutMs = 60 * 60_000 }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const child = spawn(cmd, args, { cwd, env: { ...agentEnv(), ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stderr = '';
    let stopped = null;
    const stop = (reason) => { stopped = reason; killTree(child); };
    const onAbort = () => stop(signal.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => stop(new Error('La IA ha superado el tiempo máximo')), timeoutMs);
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    child.stdin.on('error', () => {});
    readline.createInterface({ input: child.stdout }).on('line', (l) => {
      let m;
      try { m = JSON.parse(l); } catch { return; }
      onJson(m, child);
    });
    const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); };
    child.on('error', (e) => { done(); reject(e); });
    child.on('close', (code) => { done(); stopped ? reject(stopped) : resolve({ code, stderr }); });
    if (input !== undefined) child.stdin.end(input);
  });
}

/** Conversación corta por stdin/stdout: envía mensajes y espera a que pick() devuelva algo. */
export async function ask(cmd, args, { first, onMessage, timeoutMs = 25_000 }) {
  const child = spawn(cmd, args, { env: agentEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const send = (o) => child.stdin.write(JSON.stringify(o) + '\n');
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Sin respuesta')), timeoutMs);
      child.stdin.on('error', () => {});
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('close', () => { clearTimeout(timer); reject(new Error('El CLI se cerró sin responder')); });
      readline.createInterface({ input: child.stdout }).on('line', (l) => {
        let m;
        try { m = JSON.parse(l); } catch { return; }
        try {
          const r = onMessage(m, send);
          if (r !== undefined) { clearTimeout(timer); resolve(r); }
        } catch (e) { clearTimeout(timer); reject(e); }
      });
      first.forEach(send);
    });
  } finally { killTree(child); }
}
