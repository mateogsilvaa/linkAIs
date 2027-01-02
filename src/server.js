import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME, PORT, DEFAULT_PROJECT_SETTINGS, sweep } from './config.js';
import { openDb } from './db.js';
import { createQuota } from './quota.js';
import { createHelper } from './helper.js';
import { createFiles } from './files.js';
import { createOrchestrator } from './orchestrator.js';
import { randomUUID } from 'node:crypto';
import { prepareRepo, isRepoRoot, useApart, left, locked } from './git.js';
import { repair } from './windows.js';
import { claude } from './providers/claude.js';
import { codex } from './providers/codex.js';
import { local } from './providers/local.js';
import { createVoice, MAX_SECONDS } from './voice.js';
import { discover, publicView, addConnection } from './connections.js';
import { createRemote, COOKIE } from './remote.js';
import { createAccounts, PAID } from './accounts.js';
import { createPet } from './pet.js';
import { createNotifier, desktopNotice } from './notify.js';
import { fingerprint, loads, supervise, watch, RESTART } from './update.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const version = fingerprint(PUBLIC);
const TOUR = 2; // súbelo cuando el tutorial cambie tanto que merezca enseñarse otra vez
const int = (v, min, max, name) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name}: pon un número entre ${min} y ${max}.`);
  return n;
};
const text = (v, max, name) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new Error(`${name}: falta o es demasiado largo.`);
  return v.trim();
};

/** El audio de un dictado, tal cual llega. */
async function audioOf(req) {
  if (req.headers['content-type'] !== 'audio/wav') throw Object.assign(new Error('Se esperaba audio'), { code: 415 });
  const parts = [];
  let size = 0;
  for await (const c of req) { parts.push(c); size += c.length; if (size > (MAX_SECONDS + 5) * 32_000 + 44) throw Object.assign(new Error('El audio es demasiado largo. Díctalo por partes.'), { code: 413 }); }
  return Buffer.concat(parts);
}

/** Un archivo subido llega tal cual. El tipo obliga al navegador a pedir permiso si lo intenta otra web. */
function rawOf(req) {
  if (req.headers['content-type'] !== 'application/octet-stream') throw Object.assign(new Error('Se esperaba un archivo'), { code: 415 });
  return req;
}

async function bodyOf(req, max = 400_000) {
  const no = (code, m) => { throw Object.assign(new Error(m), { code }); };
  if (!req.headers['content-type']?.startsWith('application/json')) no(415, 'Se esperaba JSON');
  // Se juntan los trozos antes de leerlos: una letra con tilde puede llegar partida en dos.
  const parts = [];
  let size = 0;
  for await (const c of req) { parts.push(c); size += c.length; if (size > max) no(413, 'Demasiado grande'); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { return no(400, 'La petición no se entiende.'); }
}

export function createApp({ home = HOME, providers = { claude, codex, local }, pollMs, connections = discover, remotePort = PORT + 1, system = {}, login, fix = repair, connect = addConnection, voice: voiceOpts = {}, desktop, onQuit } = {}) {
  const db = openDb(path.join(home, 'aiplatform.db'));
  for (const p of db.all('SELECT path, gitdir FROM projects WHERE gitdir IS NOT NULL')) useApart(p.path, p.gitdir);
  const clients = new Map(); // respuesta abierta -> móvil, o null si es este ordenador
  const pet = createPet(db);
  const notifier = createNotifier({ db, desktop: desktop ?? desktopNotice({ root: ROOT, port: () => server.address()?.port }) });
  /** Corta una pantalla que ya no escucha o ya no puede entrar. Lo que tuviera pendiente no le llega. */
  const drop = (c) => { clients.delete(c); notifier.gone(c); c.destroy(); };
  const emit = (e) => {
    const line = `data: ${JSON.stringify(e)}\n\n`;
    for (const c of clients.keys()) {
      // Un móvil dormido no lee: antes que llenar la memoria, se corta. Al despertar se conecta y lo pide todo.
      if (c.writableLength > 1e6) drop(c); else c.write(line);
    }
    if (e.type === 'notice') notifier.notice(e).catch((x) => console.error(`Aviso: ${x.message}`));
  };
  const accounts = createAccounts({ db, providers, home, ...(login ? { login } : {}), onChange: (a) => { quota.forget(a); emit({ type: 'accounts' }); } });
  const quota = createQuota({ db, providers, accounts });
  const voice = createVoice({ home, emit, ...voiceOpts });
  providers.local.configure?.(db.kv('local'));
  const helper = createHelper({ address: () => `http://127.0.0.1:${server.address().port}` });
  const files = createFiles({ home });
  const orch = createOrchestrator({ db, files, providers, quota, accounts, emit, home, pollMs, connections, helper, onFree: (id) => next(id) });
  let closing = false, working = 0; // peticiones que cambian algo y siguen en marcha
  // El móvil necesita notar que el ordenador sigue ahí.
  const beat = setInterval(() => { for (const [c, d] of clients) if (d) c.write('data: {"type":"ping"}\n\n'); }, 20_000);
  beat.unref();
  const stop = orch.shutdown;
  orch.shutdown = () => { closing = true; clearInterval(beat); far.close(); stop(); };
  /** Atiende el mensaje y, al acabar, los que hayan llegado mientras tanto. */
  const chat = (id, message, kind, attached) => { void orch.chat(id, message, kind, attached).catch(() => {}).finally(() => next(id)); };
  const next = (id) => {
    if (closing || orch.busy(id).chatting) return;
    const [m] = db.waiting(id);
    if (m) { db.taken(m.id); chat(id, m.text, m.kind, m.files ?? []); }
  };
  /** El estado del acceso desde fuera, con los móviles que tienen LinkAIs abierto ahora. */
  const phones = async () => { const s = await remote.status(), on = new Set(clients.values()); return { ...s, devices: s.devices.map((d) => ({ ...d, online: on.has(d.id) })) }; };
  const mustProject = (id) => db.project(Number(id)) ?? (() => { throw new Error('Ese proyecto no existe.'); })();

  // Consumo de los últimos 7 días naturales, de un proyecto o de todos.
  const spending = (id) => {
    const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - 6);
    const from = `FROM usage u WHERE created_at>=? ${id ? 'AND project_id=?' : ''}`;
    const args = id ? [since.getTime(), id] : [since.getTime()];
    const tokens = 'SUM(fresh_tokens+output_tokens) tokens';
    return {
      since: since.getTime(),
      trimmed: Math.round((db.kv('trimmed') ?? 0) / 4), // tokens aproximados, a 4 caracteres cada uno
      daily: db.all(`SELECT strftime('%Y-%m-%d', created_at/1000, 'unixepoch', 'localtime') day, provider, ${tokens} ${from} GROUP BY day, provider`, ...args),
      roles: db.all(`SELECT provider, role name, COUNT(*) calls, ${tokens} ${from} GROUP BY provider, role ORDER BY tokens DESC`, ...args),
      projects: id ? [] : db.all(`SELECT (SELECT name FROM projects p WHERE p.id=u.project_id) name, COUNT(*) calls, ${tokens} ${from} GROUP BY project_id ORDER BY tokens DESC`, ...args),
    };
  };

  const routes = {
    'GET /api/projects': () => db.all('SELECT * FROM projects WHERE archived=0 ORDER BY pinned DESC, id DESC').map((p) => ({
      id: p.id, name: p.name, path: p.path, pinned: !!p.pinned,
      progress: db.get("SELECT SUM(t.status='done') done, COUNT(*) total FROM tasks t WHERE run_id=(SELECT id FROM runs WHERE project_id=? AND status IN ('running','paused') ORDER BY id DESC LIMIT 1)", p.id),
      status: db.get("SELECT status FROM runs WHERE project_id=? AND status IN ('proposed','running','paused','ready') ORDER BY id DESC", p.id)?.status ?? null,
    })),
    'POST /api/projects': async (_, b) => {
      const name = text(b.name, 80, 'Nombre');
      const raw = text(b.path, 400, 'Carpeta');
      if (!path.isAbsolute(raw)) throw new Error('Escribe la ruta completa de la carpeta.');
      const dir = path.resolve(raw);
      const step = (e) => emit({ type: 'prepare', path: raw, ...e });
      const old = db.get('SELECT * FROM projects WHERE path=? COLLATE NOCASE', dir);
      if (old && !old.archived) throw new Error('Esa carpeta ya está añadida.');
      if (old) {
        // Se había quitado de la lista: vuelve con su historial.
        if (!old.gitdir || !fs.existsSync(old.gitdir)) {
          const gitdir = path.join(home, 'local', randomUUID());
          db.update('projects', old.id, { gitdir: (await prepareRepo(dir, gitdir, step)) ? gitdir : null });
        }
        db.update('projects', old.id, { archived: 0, name });
        return { id: old.id };
      }
      const gitdir = path.join(home, 'local', randomUUID());
      const rest = await prepareRepo(dir, gitdir, step);
      const id = db.insert('projects', { name, path: dir, gitdir: rest ? gitdir : null, settings: DEFAULT_PROJECT_SETTINGS, created_at: Date.now() });
      if (rest?.big) db.insert('messages', { project_id: id, author: 'system', created_at: Date.now(), text: `${rest.big === 1 ? 'Hay un archivo' : `Hay ${rest.big} archivos`} de más de 2 GB. Las IAs pueden leerlos en tu carpeta, pero no cambiarlos.` });
      return { id };
    },
    'GET /api/projects/:id': (id) => {
      const project = mustProject(id);
      const runs = db.all('SELECT * FROM runs WHERE project_id=? ORDER BY id DESC LIMIT 30', project.id).map((r, i) => ({ ...r, tasks: db.tasks(r.id), board: i < 6 ? orch.board(r.id).slice(-60) : [] }));
      return {
        queued: db.waiting(project.id),
        project: { ...project, gitdir: undefined, local: !!project.gitdir }, ...orch.busy(project.id),
        messages: db.all('SELECT * FROM messages WHERE project_id=? ORDER BY id DESC LIMIT 200', project.id).reverse(),
        runs, activity: orch.doing(runs),
        spent: db.all('SELECT run_id, provider, SUM(fresh_tokens+output_tokens) tokens FROM usage WHERE project_id=? AND run_id IS NOT NULL GROUP BY run_id, provider', project.id),
        usage: db.all(`SELECT provider, role, COUNT(*) calls, SUM(fresh_tokens+output_tokens) tokens FROM usage WHERE project_id=? AND created_at>? GROUP BY provider, role ORDER BY tokens DESC`, project.id, Date.now() - 7 * 864e5),
      };
    },
    'POST /api/projects/:id/pin': (id, b) => { db.update('projects', mustProject(id).id, { pinned: !!b.pinned }); emit({ type: 'changed' }); return {}; },
    'POST /api/projects/:id/archive': (id, b) => {
      const p = mustProject(id);
      if (b.archived !== false && (orch.pushing(p.id) || orch.busy(p.id).chatting || db.get("SELECT id FROM runs WHERE project_id=? AND status='running'", p.id))) throw new Error('Está trabajando ahora mismo. Páusalo antes de quitarlo.');
      db.update('projects', p.id, { archived: b.archived !== false });
      emit({ type: 'changed' });
      return {};
    },
    'POST /api/projects/:id/improve': async (id, b) => ({ text: await orch.improve(mustProject(id).id, text(b.text, 4000, 'Mensaje')) }),
    'POST /api/tasks/:id/assign': async (id, b) => {
      if (!['claude', 'codex', 'local'].includes(b.provider)) throw new Error('Esa IA no existe.');
      await orch.assign(Number(id), b.provider);
      return {};
    },
    // Ayuda al escribir la ruta de un proyecto: qué hay ahí y qué carpetas siguen.
    'POST /api/path': async (_, b) => {
      const raw = String(b.path ?? '').trim();
      if (!path.isAbsolute(raw) || /^[\\/]{2}/.test(raw)) return { state: 'invalid', dirs: [] };
      const isDir = (d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
      const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !/^[.$]/.test(e.name)).map((e) => e.name); } catch { return []; } };
      const ends = /[\\/]$/.test(raw);
      const parent = ends ? raw : path.dirname(raw);
      const start = ends ? '' : path.basename(raw).toLowerCase();
      const dirs = list(parent).filter((n) => n.toLowerCase().startsWith(start) && n.toLowerCase() !== start).slice(0, 8).map((n) => path.join(parent, n));
      const dir = path.resolve(raw);
      const p = db.get('SELECT archived FROM projects WHERE path=? COLLATE NOCASE', dir);
      const state = p && !p.archived ? 'added' : !isDir(dir) ? (fs.existsSync(dir) ? 'invalid' : 'new') : (await isRepoRoot(dir)) ? 'repo' : fs.readdirSync(dir).length ? 'nogit' : 'new';
      return { state, dirs };
    },
    'GET /api/app': () => ({ app: 'LinkAIs', api: 2, tour: db.kv('tour') === TOUR, screens: clients.size, busy: !idle() }),
    /** Cierra el motor. Con trabajo en marcha, solo si se insiste: queda en pausa y guardado. */
    'POST /api/quit': (_, b) => {
      if (!onQuit) throw new Error('Este motor no se puede cerrar desde aquí.');
      if (b.force !== true && !idle(1)) throw Object.assign(new Error('Las IAs están trabajando.'), { code: 409 });
      setTimeout(onQuit, 100);
      return {};
    },
    'POST /api/tour': () => { db.setKv('tour', TOUR); return {}; },
    'POST /api/pet': (_, b) => pet.beat(b),
    'GET /api/notices': (_, b, q, phone) => notifier.status(phone?.id),
    'POST /api/notices': (_, b, q, phone) => {
      if (!phone) notifier.setDesktop(b.on === true);
      else if (b.on === true) notifier.subscribe(phone.id, b.sub);
      else notifier.forget(phone.id);
      return notifier.status(phone?.id);
    },
    'POST /api/notices/test': async (_, b, q, phone) => { const why = await notifier.test(phone?.id); if (why) throw new Error(`El aviso no ha salido. ${why}`); return {}; },
    /** Cada pantalla dice si la tienes delante, para no avisarte de lo que ya ves. */
    'POST /api/here': (_, b, q, phone) => { const c = [...clients.keys()].find((x) => x.screen && x.screen === b.screen); if (c) notifier.seen(c, phone?.id, b); return {}; },
    /** Al pulsar un aviso de Windows, la ventana va a ese proyecto. */
    'POST /api/open': (_, b) => { const p = mustProject(b.project); for (const [c, d] of clients) if (!d) c.write(`data: ${JSON.stringify({ type: 'go', projectId: p.id })}\n\n`); return {}; },
    'GET /api/remote': () => phones(),
    'POST /api/remote/on': async () => ({ ...await remote.enable(), ...await phones() }),
    'POST /api/remote/off': async () => { await remote.disable(); return phones(); },
    'POST /api/remote/code': () => { remote.newCode(); return phones(); },
    'POST /api/remote/forget': (_, b) => { remote.revoke(String(b.id)); return phones(); },
    'POST /api/remote/autostart': async (_, b) => { await remote.setAutostart(b.on === true); return remote.status(); },
    'GET /api/projects/:id/connections': async (id) => (await connections(mustProject(id).path)).map(publicView),
    // Se guarda en Claude Code con su propio programa. LinkAIs no se queda las claves.
    'POST /api/connections': async (_, b) => ({ name: await connect(b.name, text(b.paste, 8000, 'Conector')) }),
    /** Archivos que Windows no deja leer. Con `fix`, pide permiso de administrador y los recupera. */
    'POST /api/projects/:id/locked': async (id, b) => {
      const p = mustProject(id);
      let list = await locked(p.path);
      if (b.fix === true && list.length) { await fix(p.path, list); list = await locked(p.path); }
      if (!list.length && db.get("SELECT id FROM runs WHERE project_id=? AND trouble='permisos'", p.id)) { db.db.prepare("UPDATE runs SET trouble=NULL, error=NULL WHERE project_id=? AND trouble='permisos'").run(p.id); emit({ type: 'changed', projectId: p.id }); }
      return { count: list.length, files: list.slice(0, 5) };
    },
    'GET /api/record': () => db.record(),
    'POST /api/projects/:id/memory': (id, b) => {
      if (!db.remember(mustProject(id).id, text(b.text, 300, 'Decisión'), 'user')) throw new Error('Eso ya está apuntado.');
      emit({ type: 'changed', projectId: Number(id) });
      return {};
    },
    'POST /api/projects/:id/forget': (id, b) => { db.forget(mustProject(id).id, Number(b.id)); emit({ type: 'changed', projectId: Number(id) }); return {}; },
    'GET /api/local': () => providers.local.status?.() ?? { running: false, roles: [] },
    // Qué modelo hace cada cosa. Vacío: lo elige LinkAIs.
    'PUT /api/local': async (_, b) => {
      const picks = Object.fromEntries(['deep', 'fast', 'embed'].map((k) => [k, b[k]]).filter(([, v]) => typeof v === 'string' && v && v.length < 200));
      db.setKv('local', picks);
      providers.local.configure?.(picks);
      return routes['GET /api/local']();
    },
    'GET /api/voice': () => voice.status(),
    'POST /api/voice/install': () => voice.install(),
    'POST /api/projects/:id/voice': async (id, wav, q) => ({ text: await voice.transcribe(wav, { words: [mustProject(id).name], lang: /^[a-z]{2}$/.test(q.get('lang')) ? q.get('lang') : 'es' }) }),
    /** Corrige el contexto que preparó la IA local, o decide si lo leen Claude y Codex. */
    'POST /api/projects/:id/context': (id, b) => {
      const m = db.get('SELECT * FROM messages WHERE id=? AND project_id=?', Number(b.message), mustProject(id).id);
      if (!m?.meta?.context) throw new Error('Ese contexto no existe.');
      if (b.use === true) for (const x of db.all("SELECT * FROM messages WHERE project_id=? AND json_extract(meta,'$.use')=1", m.project_id)) db.update('messages', x.id, { meta: { ...x.meta, use: false } });
      db.update('messages', m.id, { ...(b.text !== undefined ? { text: text(b.text, 20_000, 'Contexto') } : {}), ...(typeof b.use === 'boolean' ? { meta: { ...m.meta, use: b.use } } : {}) });
      emit({ type: 'changed', projectId: m.project_id });
      return {};
    },
    'POST /api/local/warm': () => { providers.local.warm?.(); return {}; },
    'PUT /api/projects/:id/settings': (id, b) => {
      const p = mustProject(id);
      if (!['claude', 'codex'].includes(b.coordinator)) throw new Error('Coordinador no válido.');
      if (typeof b.notes !== 'string' || b.notes.length > 8000) throw new Error('Las notas son demasiado largas.');
      db.update('projects', p.id, { settings: {
        coordinator: b.coordinator,
        coordinatorModel: typeof b.coordinatorModel === 'string' && /^[\w.-]{0,60}$/.test(b.coordinatorModel) ? b.coordinatorModel : '',
        secondOpinion: !!b.secondOpinion, notes: b.notes,
        allow: { claude: b.allow?.claude !== false, codex: b.allow?.codex !== false },
        connections: Array.isArray(b.connections) ? [...new Set(b.connections)].filter((c) => typeof c === 'string' && /^[\w-]{1,60}$/.test(c)).slice(0, 20) : [],
        accounts: Object.fromEntries(PAID.map((x) => {
          const a = b.accounts?.[x] ?? p.settings.accounts[x];
          if (!accounts.exists(x, a)) throw new Error('Esa cuenta no existe.');
          return [x, a];
        })),
        web: b.web === true,
        fast: b.fast !== false,
        open: b.open !== false,
        auto: b.auto === undefined ? p.settings.auto : b.auto === true,
        parallel: b.parallel === undefined ? p.settings.parallel : int(b.parallel, 1, 5, 'Cuántas a la vez'),
        maxTasks: int(b.maxTasks, 1, 20, 'Máximo de tareas'),
        weeklyTokens: { claude: int(b.weeklyTokens?.claude, 0, 1e9, 'Tope de Claude'), codex: int(b.weeklyTokens?.codex, 0, 1e9, 'Tope de Codex') },
      } });
      emit({ type: 'changed', projectId: p.id });
      return {};
    },
    'POST /api/projects/:id/messages': (id, b) => {
      const p = mustProject(id);
      const attached = files.pick(p.id, b.files);
      const message = attached.length && !String(b.text ?? '').trim() ? 'Mira lo que te adjunto.' : text(b.text, 20_000, 'Mensaje');
      const kind = ['local', 'context'].includes(b.to) ? b.to : null;
      if (b.id !== undefined) {
        // Desde el móvil: puede llegar tarde, repetido o con otro mensaje a medias.
        if (typeof b.id !== 'string' || !/^[\w-]{8,64}$/.test(b.id)) throw new Error('Mensaje no válido.');
        if (db.receive(b.id, p.id, message, kind, attached)) { next(p.id); emit({ type: 'changed', projectId: p.id }); }
        return {};
      }
      // Mientras persigue un objetivo, lo que escribas espera su turno.
      if (orch.busy(p.id).kind === 'goal') { db.receive(randomUUID(), p.id, message, kind, attached); emit({ type: 'changed', projectId: p.id }); return {}; }
      if (orch.busy(p.id).chatting) throw new Error('Todavía estoy contestando al mensaje anterior.');
      chat(p.id, message, kind, attached);
      return {};
    },
    /** Sube un archivo. Se manda después, con el mensaje que lo lleve. */
    'POST /api/projects/:id/files': (id, req, q) => files.save(mustProject(id).id, q.get('name'), req),
    'POST /api/projects/:id/files/remove': (id, b) => {
      const p = mustProject(id);
      // Lo que ya va en un mensaje se queda: las IAs pueden estar leyéndolo.
      if (!orch.attached(p.id).some((f) => f.id === b.file)) files.remove(p.id, b.file);
      return {};
    },
    /** Aprobar e integrar solo, sin preguntar. Vale para lo que venga después. */
    'POST /api/projects/:id/auto': (id, b) => { const p = mustProject(id); db.update('projects', p.id, { settings: { ...p.settings, auto: b.on === true } }); emit({ type: 'changed', projectId: p.id }); return {}; },
    /** Modo «no parar»: con `text` empieza; si no, `do` es stop, resume o clear. */
    'POST /api/projects/:id/goal': (id, b) => {
      const p = mustProject(id);
      if (b.text !== undefined) orch.goal.start(p.id, text(b.text, 4000, 'Objetivo'), files.pick(p.id, b.files));
      else if (['stop', 'resume', 'clear'].includes(b.do)) orch.goal[b.do](p.id);
      else throw new Error('Petición no válida.');
      return {};
    },
    'POST /api/projects/:id/board': (id, b) => { orch.write(mustProject(id).id, text(b.text, 1500, 'Mensaje')); return {}; },
    'POST /api/projects/:id/cancel': (id) => { orch.cancelChat(mustProject(id).id); return {}; },
    'GET /api/usage': () => spending(),
    'GET /api/projects/:id/usage': (id) => spending(mustProject(id).id),
    'GET /api/quota': (_, b) => quota.snapshot(undefined, db.project(Number(b.project))),
    'POST /api/quota/refresh': (_, b) => quota.snapshot(0, db.project(Number(b.project))),
    'POST /api/accounts': (_, b) => ({ id: accounts.add(String(b.provider), text(b.name, 30, 'Nombre')) }),
    'POST /api/accounts/login': (_, b) => { accounts.connect(String(b.provider), String(b.id)); return {}; },
    'POST /api/accounts/remove': (_, b) => { accounts.remove(String(b.provider), String(b.id)); return {}; },
    'PUT /api/limits': (_, b) => {
      const one = (x, n) => ({ short: int(x?.short, 0, 100, n), week: int(x?.week, 0, 100, n) });
      db.setLimits({ claude: one(b.claude, 'Tope de Claude'), codex: one(b.codex, 'Tope de Codex') });
      emit({ type: 'changed' });
      return {};
    },
    'GET /api/models': async () => Object.fromEntries(await Promise.all(Object.values(providers).map(async (p) => [p.id, await p.models().catch(() => [])]))),
    'GET /api/runs/:id/diff': (id) => orch.diff(Number(id)),
  };
  for (const a of ['approve', 'reject', 'pause', 'resume', 'merge', 'solve', 'discard']) {
    routes[`POST /api/runs/:id/${a}`] = async (id, b) => { await orch[a](Number(id), b); return {}; };
  }

  const handler = (away) => async (req, res) => {
    const reply = (code, body, type = 'application/json; charset=utf-8') => {
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" });
      res.end(body);
    };
    const fail = (code, msg) => reply(code, JSON.stringify({ error: msg }));
    // Este servidor puede lanzar agentes: ninguna otra web abierta en el navegador debe poder hablarle.
    const port = server.address()?.port;
    const hosts = away ? [remote.host()] : [`localhost:${port}`, `127.0.0.1:${port}`];
    if (!req.headers.host || !hosts.includes(req.headers.host) || req.headers['tailscale-funnel-request']) return fail(403, 'Host no permitido');
    if (req.headers.origin && !hosts.some((h) => req.headers.origin === `${away ? 'https' : 'http'}://${h}`)) return fail(403, 'Origen no permitido');
    const url = URL.parse(req.url, 'http://localhost');
    if (!url) return fail(400, 'La petición no se entiende.');
    // Con la ruta ya leída: «//x/api/…» también acaba en la API.
    if (req.headers['sec-fetch-site'] === 'cross-site' && url.pathname.startsWith('/api/')) return fail(403, 'Origen no permitido');
    const phone = away ? remote.device(req.headers.cookie) : null;
    if (away && url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/app') return reply(200, JSON.stringify({ app: 'LinkAIs', api: 2, tour: true, paired: !!phone }));
      if (url.pathname === '/api/pair' && req.method === 'POST') {
        try {
          const b = await bodyOf(req);
          res.setHeader('set-cookie', `${COOKIE}=${remote.pair(b.code, b.name)}; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Strict`);
          emit({ type: 'phone' });
          notifier.linked(b.name);
          return reply(200, '{}');
        } catch (e) { return fail(400, e.message); }
      }
      if (!phone) return fail(401, 'Este móvil no está vinculado.');
      // Quién puede entrar solo se decide delante del ordenador.
      if (/^\/api\/(remote|tour|accounts|open|quit|voice\/install|connections)|\/locked$/.test(url.pathname)) return fail(403, 'Esto solo se puede cambiar en tu ordenador.');
    }

    // Lo que Claude y Codex piden mientras hacen una tarea, y los avisos de cada paso que dan. Nunca desde fuera.
    if (url.pathname.startsWith('/mcp/')) {
      if (away) return fail(404, 'No existe');
      if (req.method !== 'POST') return fail(405, 'No se admite');
      try {
        const r = await helper.handle(url.pathname.slice(5), await bodyOf(req, 20e6)) // un aviso lleva dentro lo que ha leído el agente;
        return r === undefined ? fail(404, 'No existe') : r ? reply(200, JSON.stringify(r)) : reply(202, '');
      } catch (e) { return fail(Number.isInteger(e.code) ? e.code : 400, e.message); }
    }
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      res.write(`data: ${JSON.stringify({ type: 'version', v: version() })}\n\n`);
      res.on('error', () => {}); // escribir en una conexión que acaba de caer no puede tirar el motor
      res.screen = url.searchParams.get('screen');
      clients.set(res, phone?.id ?? null);
      if (phone) emit({ type: 'phones' });
      req.on('close', () => { clients.delete(res); notifier.gone(res); if (phone) emit({ type: 'phones' }); });
      return;
    }
    if (!url.pathname.startsWith('/api/')) {
      const file = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : path.basename(url.pathname));
      if (req.method !== 'GET' || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return fail(404, 'No existe');
      // La página lleva su versión para saber cuándo hay otra.
      if (path.basename(file) === 'index.html') return reply(200, fs.readFileSync(file, 'utf8').replace('<html ', `<html data-v="${version()}" `), TYPES['.html']);
      return reply(200, fs.readFileSync(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
    }
    const up = req.method === 'GET' && url.pathname.match(/^\/api\/projects\/(\d+)\/files\/([0-9a-f-]{36})$/);
    if (up) {
      const f = files.find(up[1], up[2]);
      if (!f) return fail(404, 'Ese archivo ya no está.');
      const photo = files.type(f.name);
      res.writeHead(200, { 'content-type': photo ?? 'application/octet-stream', 'content-length': f.size, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox",
        'content-disposition': `${photo ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` });
      return fs.createReadStream(f.path).on('error', () => res.destroy()).pipe(res);
    }
    const change = req.method === 'GET' ? 0 : 1;
    working += change;
    try {
      const m = url.pathname.match(/^\/api\/(projects|runs|tasks)\/(\d+)(\/.*)?$/);
      const key = `${req.method} ${m ? `/api/${m[1]}/:id${m[3] ?? ''}` : url.pathname}`;
      if (!Object.hasOwn(routes, key)) return fail(404, 'No existe');
      const body = req.method === 'GET' ? Object.fromEntries(url.searchParams) : key.endsWith('/:id/voice') ? await audioOf(req) : key.endsWith('/:id/files') ? rawOf(req) : await bodyOf(req);
      reply(200, JSON.stringify(await routes[key](m?.[2], body, url.searchParams, phone)));
    } catch (e) { fail(Number.isInteger(e.code) ? e.code : 400, e.message); } finally { working -= change; }
  };
  // Tailscale y el navegador reutilizan conexiones: con los 5 s de serie, un mensaje podía salir por una que se acababa de cerrar.
  // Y subir un vídeo desde el móvil puede llevar más de los 5 minutos de serie.
  const patient = (s) => Object.assign(s, { keepAliveTimeout: 120_000, requestTimeout: 3_600_000 });
  // Ninguna petición, por rara que sea, puede tirar el motor.
  const guard = (handle) => (req, res) => handle(req, res).catch((e) => {
    console.error(e);
    if (res.headersSent) return res.destroy();
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: 'Algo ha fallado.' }));
  });
  const server = patient(http.createServer(guard(handler(false))));
  // Otra puerta, solo para lo que llega del móvil: así nada de fuera puede pasar por este ordenador.
  const far = (() => {
    let s = null, port;
    return {
      open: () => port ??= new Promise((ok, no) => {
        s = patient(http.createServer(guard(handler(true))));
        s.once('error', (e) => { port = undefined; no(new Error(e.code === 'EADDRINUSE' ? `Otro programa está usando el puerto ${remotePort}.` : e.message)); });
        s.listen(remotePort, '127.0.0.1', () => ok(s.address().port));
      }),
      close: () => { s?.closeAllConnections(); s?.close(); s = null; port = undefined; },
    };
  })();
  const remote = createRemote({ db, listen: far.open, close: far.close, exe: path.join(ROOT, 'LinkAIs.exe'), ...system,
    onRevoke: (id) => { notifier.forget(id); for (const [c, d] of clients) if (d && (id === null || d === id)) drop(c); } });
  // Hasta que el puerto no es suyo no toca nada: si LinkAIs ya está abierto, este motor se cierra sin parar el trabajo del otro.
  server.once('listening', () => {
    orch.recover();
    for (const p of db.all('SELECT DISTINCT project_id FROM inbox WHERE done=0')) next(p.project_id);
  });
  /** Nadie está esperando nada: se puede reiniciar. */
  const idle = (mine = 0) => !orch.merging() && !db.get("SELECT 1 FROM runs WHERE status='running'") && working <= mine && !db.all('SELECT id FROM projects').some((p) => orch.busy(p.id).chatting || orch.pushing(p.id));
  return { server, db, orch, quota, remote, emit, idle };
}

const MAIN = fileURLToPath(import.meta.url);
// Con la ruta real: a través de un enlace, el motor no se daría por aludido y no arrancaría.
const direct = !!process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(MAIN);
if (direct && !process.argv.includes('--motor')) supervise(MAIN);
else if (direct) {
  const { server, orch, remote, emit, idle } = createApp({ onQuit: () => bye() });
  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `El puerto ${PORT} ya está en uso: ¿la plataforma ya está abierta?` : e.message); process.exit(1); });
  server.listen(PORT, '127.0.0.1', () => {
    // Este puerto es nuestro: no hay otro motor con esta carpeta, y lo que quede de uno que se cerró de golpe sobra.
    sweep(HOME);
    console.log(`LinkAIs está en marcha en http://localhost:${PORT}`);
    remote.start().catch((e) => console.error(`Acceso desde el móvil: ${e.message}`));
  });
  const bye = () => {
    orch.shutdown();
    // Una integración a medias dejaría tu proyecto entre dos versiones: se espera a que acabe.
    const end = Date.now() + 20_000, out = () => (orch.merging() && Date.now() < end ? setTimeout(out, 200) : process.exit(0));
    setTimeout(out, 1500);
  };
  process.on('disconnect', bye);
  let trying = false;
  watch({ screen: version, engine: fingerprint(path.dirname(MAIN)), onScreen: (v) => emit({ type: 'version', v }),
    async onEngine(seen) {
      if (trying || !idle()) return;
      trying = true;
      const good = await loads(MAIN);
      trying = false;
      if (!good) return seen();
      if (!idle()) return;
      emit({ type: 'restart' });
      orch.shutdown(); setTimeout(() => process.exit(RESTART), 600);
    } });
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}
