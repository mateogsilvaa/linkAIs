// Avisos: cuando hace falta tu visto bueno, cuando algo termina o cuando se atasca.
// Salen del motor, así que llegan aunque la ventana esté cerrada. Si ya lo estás mirando, no molestan.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';

const b64 = (b) => Buffer.from(b).toString('base64url'), raw = (s) => Buffer.from(String(s), 'base64url');
const CURVE = 'prime256v1';
/** Los servicios de avisos de los navegadores. A ninguna otra dirección se manda nada. */
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;
const AWAKE_MS = 120_000; // sin tocar nada en dos minutos, es que ya no estás delante

/** Cifra un aviso para un móvil concreto (RFC 8291): Google y Apple lo reparten sin poder leerlo. */
export function seal(keys, text, { salt = randomBytes(16), secret } = {}) {
  const me = createECDH(CURVE), theirs = raw(keys.p256dh);
  if (secret) me.setPrivateKey(secret); else me.generateKeys();
  const mine = me.getPublicKey();
  const ikm = Buffer.from(hkdfSync('sha256', me.computeSecret(theirs), raw(keys.auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]), 32));
  const key = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const c = createCipheriv('aes-128-gcm', key, nonce);
  return Buffer.concat([salt, Buffer.from([0, 0, 16, 0, mine.length]), mine, c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}

/** Aviso del sistema en este ordenador. El texto va por variables de entorno: nunca se ejecuta. */
export function desktopNotice({ root, port }) {
  const icon = path.join(root, 'public', 'icon-192.png'), exe = path.join(root, 'LinkAIs.exe');
  const PS = `$ErrorActionPreference='Stop'
$k='HKCU:\\Software\\Classes\\AppUserModelId\\LinkAIs'
if(-not(Test-Path $k)){New-Item $k -Force|Out-Null}
Set-ItemProperty $k DisplayName 'LinkAIs'; Set-ItemProperty $k IconUri $env:LK_ICON
if($env:LK_EXE){$p='HKCU:\\Software\\Classes\\linkais'
New-Item "$p\\shell\\open\\command" -Force|Out-Null
Set-ItemProperty $p '(default)' 'URL:LinkAIs'; Set-ItemProperty $p 'URL Protocol' ''
Set-ItemProperty "$p\\shell\\open\\command" '(default)' ('"'+$env:LK_EXE+'" "%1"')}
$e={param($s)[Security.SecurityElement]::Escape($s)}
[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom.XmlDocument,ContentType=WindowsRuntime]
$x=New-Object Windows.Data.Xml.Dom.XmlDocument
$x.LoadXml('<toast activationType="protocol" launch="'+(&$e $env:LK_URL)+'"><visual><binding template="ToastGeneric"><text>'+(&$e $env:LK_TITLE)+'</text><text>'+(&$e $env:LK_BODY)+'</text></binding></visual></toast>')
$t=New-Object Windows.UI.Notifications.ToastNotification $x
$t.Tag=$env:LK_TAG; $t.Group='linkais'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('LinkAIs').Show($t)`;
  const run = (cmd, args, env = {}) => new Promise((ok) => {
    const c = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, timeout: 20_000, env: { ...process.env, ...env } });
    let err = '';
    c.stderr.on('data', (d) => { err += d; });
    c.once('error', (e) => ok(e.message)); c.once('close', (code) => ok(code ? err.trim().slice(0, 300) || `código ${code}` : null));
  });
  /** Devuelve null si ha salido, o por qué no. */
  return ({ title, body, projectId }) => {
    const clean = (s, n) => String(s ?? '').replace(/[\x00-\x1f\x7f\ufffe\uffff]+/g, ' ').trim().slice(0, n);
    const t = clean(title, 100), b = clean(body, 240);
    if (process.platform === 'win32') {
      const app = fs.existsSync(exe);
      return run(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')],
        { LK_TITLE: t, LK_BODY: b, LK_ICON: icon, LK_EXE: app ? exe : '', LK_TAG: `p${projectId ?? 0}`, LK_URL: app ? `linkais://p/${projectId ?? 0}` : `http://localhost:${port()}/${projectId ? `#${projectId}/chat` : ''}` });
    }
    if (process.platform === 'darwin') return run('/usr/bin/osascript', ['-e', 'on run a', '-e', 'display notification (item 2 of a) with title (item 1 of a) sound name "Glass"', '-e', 'end run', '--', t, b]);
    return run('notify-send', ['--app-name=LinkAIs', `--icon=${icon}`, '--', t, b]);
  };
}

export function createNotifier({ db, desktop, send = fetch, now = Date.now }) {
  const here = new Map(); // pantalla abierta -> { device, project, at }
  const subs = () => db.kv('push') ?? [];
  const prefs = () => ({ desktop: true, ...db.kv('notices') });
  function vapid() {
    let v = db.kv('vapid');
    if (!v) {
      const k = createECDH(CURVE); k.generateKeys();
      const secret = Buffer.concat([Buffer.alloc(32), k.getPrivateKey()]).subarray(-32);
      db.setKv('vapid', v = { pub: b64(k.getPublicKey()), key: b64(secret) });
    }
    return v;
  }
  /** Quién manda el aviso, firmado. Se identifica con la web del proyecto, no contigo. */
  function auth(endpoint) {
    const v = vapid(), p = raw(v.pub);
    const key = createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: v.key, x: b64(p.subarray(1, 33)), y: b64(p.subarray(33)) } });
    const head = `${b64('{"typ":"JWT","alg":"ES256"}')}.${b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now() / 1000) + 12 * 3600, sub: 'https://github.com/mateogsilvaa/linkAIs' }))}`;
    return `vapid t=${head}.${b64(sign('sha256', Buffer.from(head), { key, dsaEncoding: 'ieee-p1363' }))}, k=${v.pub}`;
  }
  async function push(sub, note) {
    try {
      const r = await send(sub.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000), body: seal(sub.keys, JSON.stringify(note)),
        headers: { authorization: auth(sub.endpoint), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '43200', urgency: 'high', topic: `p${note.projectId ?? 0}` } });
      // El móvil ha quitado el permiso o la app: no se insiste.
      if (r.status === 404 || r.status === 410) db.setKv('push', subs().filter((s) => s.endpoint !== sub.endpoint));
      return r.ok ? null : `El servicio de avisos ha contestado ${r.status}.`;
    } catch (e) { return `No he podido llegar al servicio de avisos: ${e.message}`; }
  }
  const watching = (projectId) => [...here.values()].some((s) => s.project === projectId && now() - s.at < AWAKE_MS);
  const cut = (s, n) => { const t = String(s ?? '').replace(/[*`#_]+/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

  return {
    /** Lo que cuenta cada pantalla: si la tienes delante y qué proyecto mira. */
    seen(key, device, { project, active } = {}) { if (active) here.set(key, { device, project: Number(project) || null, at: now() }); else here.delete(key); },
    gone: (key) => here.delete(key),
    status: (device) => ({ key: vapid().pub, desktop: prefs().desktop, on: !!device && subs().some((s) => s.device === device) }),
    setDesktop: (on) => db.setKv('notices', { ...prefs(), desktop: on === true }),
    subscribe(device, sub) {
      if (!device) throw new Error('Los avisos de este ordenador no necesitan permiso del navegador.');
      const u = URL.parse(String(sub?.endpoint ?? ''));
      if (u?.protocol !== 'https:' || u.port || u.username || !PUSH_HOSTS.test(u.hostname) || u.href.length > 1000) throw new Error('Este navegador usa un servicio de avisos que no conozco.');
      const keys = { p256dh: String(sub.keys?.p256dh ?? ''), auth: String(sub.keys?.auth ?? '') };
      if (raw(keys.p256dh).length !== 65 || raw(keys.p256dh)[0] !== 4 || raw(keys.auth).length !== 16) throw new Error('El permiso de avisos ha llegado incompleto. Vuelve a intentarlo.');
      db.setKv('push', [...subs().filter((s) => s.device !== device && s.endpoint !== u.href), { device, endpoint: u.href, keys }]);
    },
    /** Sin móvil, se olvidan todos. */
    forget: (device) => db.setKv('push', device == null ? [] : subs().filter((s) => s.device !== device)),
    /** De prueba: solo a quien lo pide. Devuelve por qué ha fallado, o null. */
    async test(device) {
      const note = { projectId: null, title: 'Los avisos funcionan', body: 'Te escribiré cuando algo termine o necesite tu visto bueno.' };
      if (!device) return desktop(note);
      const sub = subs().find((s) => s.device === device);
      return sub ? push(sub, note) : 'Este móvil no tiene los avisos activados.';
    },
    /** Un móvil nuevo puede hacer casi todo: si no has sido tú, conviene que se vea. */
    linked: (name) => prefs().desktop && Promise.resolve(desktop({ projectId: null, title: 'Móvil vinculado', body: `${cut(name, 40) || 'Un móvil'} ya puede entrar en LinkAIs. Si no has sido tú, desvincúlalo en Ajustes, Móvil.` })).then((why) => { if (why) console.error(`Aviso: ${why}`); }),
    async notice({ projectId, project, title, body }) {
      if (watching(projectId)) return;
      const note = { projectId, title: cut(`${title} · ${project}`, 100), body: cut(body, 240) };
      const jobs = subs().map((s) => push(s, note));
      if (prefs().desktop) jobs.push(desktop(note));
      for (const why of await Promise.all(jobs)) if (why) console.error(`Aviso: ${why}`);
    },
  };
}
