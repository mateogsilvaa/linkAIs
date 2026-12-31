// Acceso desde el móvil. LinkAIs sigue escuchando solo en este ordenador: Tailscale le lleva las peticiones
// de tus propios dispositivos, con HTTPS y siempre en la misma dirección. Cada móvil se vincula una vez.
import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const INSTALLED = path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Tailscale', 'tailscale.exe');
const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { windowsHide: true, timeout: 20_000, encoding: 'utf8' }, (e, out, err) => resolve({ ok: !e, missing: e?.code === 'ENOENT', out: out ?? '', err: err ?? '' }));
});
const MAC = '/Applications/Tailscale.app/Contents/MacOS/Tailscale';
const tailscale = (args) => run([INSTALLED, MAC].find((p) => fs.existsSync(p)) ?? 'tailscale', args);
const registry = (args) => run('reg', args);
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const hash = (s) => createHash('sha256').update(s).digest('hex');
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
// Sin letras ni números que se confundan al copiarlos.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_MS = 10 * 60_000;
export const COOKIE = '__Host-linkais';

export function createRemote({ db, listen, close, onRevoke = () => {}, exe, ts = tailscale, reg = registry }) {
  const conf = () => ({ on: false, https: 443, host: '', devices: [], ...db.kv('remote') });
  const save = (v) => db.setKv('remote', { ...conf(), ...v });
  let code = null, port = null; // el puerto en el que se atiende al móvil, si está abierto

  /** Qué falta para poder conectarse: missing, login o ready. */
  async function network() {
    const r = await ts(['status', '--json']);
    if (r.missing) return { state: 'missing' };
    const s = parse(r.out), name = s?.Self?.DNSName?.replace(/\.$/, '');
    return s?.BackendState === 'Running' && name ? { state: 'ready', name } : { state: 'login' };
  }
  const served = async () => parse((await ts(['serve', 'status', '--json'])).out) ?? {};
  const targetOf = (s, name, port) => s.Web?.[`${name}:${port}`]?.Handlers?.['/']?.Proxy;
  const urlOf = (c) => `https://${c.host}${c.https === 443 ? '' : `:${c.https}`}`;

  async function status() {
    const c = conf(), n = await network();
    const live = c.on && code && code.until > Date.now() ? { code: code.value, until: code.until } : {};
    const working = c.on && n.state === 'ready' && c.host === n.name && !!port && targetOf(await served(), n.name, c.https) === `http://127.0.0.1:${port}`;
    return { on: c.on, state: n.state, working, url: c.on ? urlOf(c) : null, ...live, devices: c.devices.map(({ id, name, at, seen }) => ({ id, name, at, seen })), autostart: await autostart() };
  }

  async function enable() {
    const n = await network();
    if (n.state === 'missing') throw new Error('Primero instala Tailscale en este ordenador.');
    if (n.state !== 'ready') throw new Error('Abre Tailscale en este ordenador e inicia sesión.');
    port = await listen();
    const target = `http://127.0.0.1:${port}`;
    const s = await served();
    // Nunca se pisa algo que ya compartas, ni se usa un puerto abierto a todo internet.
    const at = [443, 8443, 10000].find((p) => !s.AllowFunnel?.[`${n.name}:${p}`] && (!s.TCP?.[p] || targetOf(s, n.name, p) === target));
    const undo = () => { if (!conf().on) { close(); port = null; } };
    if (!at) { undo(); throw new Error('Tailscale ya usa sus tres puertos para otras cosas. Libera uno y vuelve a intentarlo.'); }
    const r = await ts(['serve', '--bg', '--yes', `--https=${at}`, target]);
    if (!r.ok || targetOf(await served(), n.name, at) !== target) {
      undo();
      // La primera vez, Tailscale pide activar HTTPS en su web.
      const link = `${r.out}\n${r.err}`.match(/https:\/\/login\.tailscale\.com\/\S+/)?.[0];
      if (link) return { link };
      throw new Error(`Tailscale no ha podido crear el enlace. ${r.err.trim().slice(0, 200)}`.trim());
    }
    save({ on: true, https: at, host: n.name });
    newCode();
    return {};
  }

  async function disable() {
    const c = conf();
    code = null;
    save({ on: false, devices: [] });
    close(); port = null;
    await ts(['serve', `--https=${c.https}`, 'off']);
    onRevoke(null);
  }

  function newCode() {
    if (!conf().on) throw new Error('Activa primero el acceso desde el móvil.');
    code = { value: Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join(''), until: Date.now() + CODE_MS, tries: 0 };
  }

  /** Cambia el código, que sirve una vez, por una llave que solo guarda ese móvil. Aquí queda su huella. */
  function pair(given, name) {
    const bad = () => { throw new Error('Ese código no vale o ha caducado. Pide otro en tu ordenador.'); };
    if (!code || code.until < Date.now()) return bad();
    if (String(given ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '') !== code.value) { if (++code.tries >= 5) code = null; return bad(); }
    code = null;
    const token = randomBytes(32).toString('base64url');
    const clean = String(name ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40) || 'Móvil';
    save({ devices: [...conf().devices, { id: randomUUID(), name: clean, hash: hash(token), at: Date.now(), seen: Date.now() }] });
    return token;
  }

  function device(cookies) {
    const token = cookies?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (!token) return null;
    const { devices } = conf(), mark = hash(token), d = devices.find((x) => x.hash === mark);
    if (d && Date.now() - d.seen > 60_000) save({ devices: devices.map((x) => (x === d ? { ...x, seen: Date.now() } : x)) });
    return d ?? null;
  }
  function revoke(id) { save({ devices: conf().devices.filter((d) => d.id !== id) }); onRevoke(id); }

  /** Abrir LinkAIs al entrar en Windows. Se ve y se quita también en el Administrador de tareas. */
  async function autostart() {
    if (!exe || !fs.existsSync(exe)) return null;
    return (await reg(['query', RUN_KEY, '/v', 'LinkAIs'])).out.toLowerCase().includes(exe.toLowerCase());
  }
  async function setAutostart(on) {
    if (await autostart() === null) throw new Error('Para esto necesitas la app: compílala con npm run app:build.');
    const r = await reg(on ? ['add', RUN_KEY, '/v', 'LinkAIs', '/t', 'REG_SZ', '/d', `"${exe}" --inicio`, '/f'] : ['delete', RUN_KEY, '/v', 'LinkAIs', '/f']);
    if (!r.ok) throw new Error('Windows no ha permitido el cambio.');
  }

  return {
    status, enable, disable, newCode, pair, device, revoke, setAutostart,
    host: () => { const c = conf(); return c.on ? urlOf(c).slice(8) : null; },
    /** Al abrir LinkAIs: vuelve a atender en la misma dirección que ya conocen tus móviles. */
    start: async () => { if (conf().on) port = await listen(); },
  };
}
