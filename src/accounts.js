// Varias cuentas de la misma IA. Cada una es una carpeta con su propia sesión, que gestiona el programa oficial:
// LinkAIs nunca ve la contraseña. La principal es la que ya usas en este ordenador.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { agentEnv } from './config.js';

export const MAIN = 'main';
export const PAID = ['claude', 'codex'];
const NAMES = { claude: 'Claude', codex: 'Codex' };

const quote = (s) => `'${String(s).replaceAll("'", `'\\''`)}'`;
/** Lo que se ejecuta en la terminal de Mac o Linux. Al acabar deja una marca, para saber que has terminado. */
export const loginScript = ({ cmd, args, env }, done) => ['#!/bin/sh', 'unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN OPENAI_API_KEY CODEX_API_KEY',
  ...Object.entries(env ?? {}).map(([k, v]) => `export ${k}=${quote(v)}`), [cmd, ...args].map(quote).join(' '), `: > ${quote(done)}`, ''].join('\n');
const TERMINALS = [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['konsole', '-e'], ['xfce4-terminal', '-x'], ['xterm', '-e']];
async function openUnix(login) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linkais-'));
  const file = path.join(dir, 'entrar.command'), done = path.join(dir, 'hecho');
  fs.writeFileSync(file, loginScript(login, done), { mode: 0o700 });
  const start = ([cmd, ...args]) => new Promise((ok) => {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => ok(false)); child.on('spawn', () => { child.unref(); ok(true); });
  });
  let opened = false;
  for (const t of process.platform === 'darwin' ? [['open', '-a', 'Terminal']] : TERMINALS) if ((opened = await start([...t, file]))) break;
  for (const end = Date.now() + 10 * 60_000; opened && Date.now() < end && !fs.existsSync(done);) await new Promise((r) => setTimeout(r, 1000));
  fs.rmSync(dir, { recursive: true, force: true });
}

/** Abre una ventana con el inicio de sesión oficial y espera a que se cierre. */
const openLogin = (title, { cmd, args, env }) => process.platform !== 'win32' ? openUnix({ cmd, args, env }) : new Promise((ok) => {
  const q = (s) => `"${s}"`;
  const child = spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"start ${q(title)} /wait ${q(cmd)} ${args.map((a) => (/\s/.test(a) ? q(a) : a)).join(' ')}"`],
    { env: { ...agentEnv(), ...env }, windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore' });
  child.on('error', () => ok()); child.on('close', () => ok());
});

export function createAccounts({ db, providers, home, onChange = () => {}, login = openLogin }) {
  const extra = (p) => (db.kv('accounts') ?? {})[p] ?? [];
  const save = (p, list) => db.setKv('accounts', { ...db.kv('accounts'), [p]: list });
  const dir = (p, id) => path.join(home, 'cuentas', `${p}-${id}`);
  const list = (p) => [{ id: MAIN, name: 'Principal' }, ...extra(p)].map((a) => ({ ...a, provider: p, home: a.id === MAIN ? null : dir(p, a.id) }));
  const get = (p, id) => list(p).find((a) => a.id === id);
  const opening = new Set();
  const must = (p, id) => { const a = PAID.includes(p) && get(p, id); if (!a) throw new Error('Esa cuenta no existe.'); return a; };
  const chosen = (project, p) => project?.settings.accounts?.[p] ?? MAIN;

  function connect(p, id) {
    const a = must(p, id), key = `${p}:${id}`;
    if (opening.has(key)) throw new Error('Ya hay una ventana abierta para iniciar sesión en esa cuenta.');
    if (!providers[p].login) throw new Error('No se puede iniciar sesión desde aquí.');
    const how = providers[p].login(a);
    if (a.home) fs.mkdirSync(a.home, { recursive: true });
    opening.add(key);
    void login(`${NAMES[p]} - ${a.name}`.replace(/[^\p{L}\p{N} .-]/gu, ''), how).finally(() => { opening.delete(key); onChange(a); });
  }

  return {
    list, connect,
    /** La cuenta que usa un proyecto. Nunca se cambia por otra: podría ser la del trabajo. */
    of(project, p) {
      if (!PAID.includes(p)) return null;
      const a = get(p, chosen(project, p));
      if (!a) throw new Error(`La cuenta de ${NAMES[p]} de este proyecto ya no existe. Elige otra en Ajustes.`);
      return a;
    },
    exists: (p, id) => !!get(p, id),
    opening: (p, id) => opening.has(`${p}:${id}`),
    add(p, name) {
      if (!PAID.includes(p)) throw new Error('Esa IA no existe.');
      if (list(p).length >= 6) throw new Error(`Ya tienes seis cuentas de ${NAMES[p]}.`);
      if (list(p).some((a) => a.name.toLowerCase() === name.toLowerCase())) throw new Error('Ya hay una cuenta con ese nombre.');
      const id = randomUUID().slice(0, 8);
      save(p, [...extra(p), { id, name }]);
      try { connect(p, id); } catch (e) { save(p, extra(p).filter((a) => a.id !== id)); throw e; }
      return id;
    },
    /** Borra la sesión guardada en este ordenador. La cuenta en sí no cambia. */
    remove(p, id) {
      const a = must(p, id);
      if (id === MAIN) throw new Error('La cuenta principal no se puede quitar.');
      if (opening.has(`${p}:${id}`)) throw new Error('Cierra antes la ventana de inicio de sesión.');
      const used = db.all('SELECT id FROM projects WHERE archived=0').map((x) => db.project(x.id)).filter((x) => chosen(x, p) === id);
      if (used.length) throw new Error(`La usa «${used[0].name}»${used.length > 1 ? ` y ${used.length - 1} más` : ''}. Elige antes otra cuenta en sus Ajustes.`);
      fs.rmSync(a.home, { recursive: true, force: true, maxRetries: 3 });
      save(p, extra(p).filter((x) => x.id !== id));
      onChange(a);
    },
  };
}
