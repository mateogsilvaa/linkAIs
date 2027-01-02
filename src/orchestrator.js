import fs from 'node:fs';
import path from 'node:path';
import * as G from './git.js';
import * as P from './prompts.js';
import { createSearch } from './search.js';
import { discover } from './connections.js';
import { createBoard, line } from './board.js';
import { startable, beside, after, SLOTS } from './zones.js';
import { parseProof, runProof, gist } from './proof.js';
import { readMap, describe, drawMap } from './map.js';
import { createWatch } from './watch.js';
import { codeFiles } from './symbols.js';
import { citedFiles } from './providers/local.js';

class Paused extends Error {}
const clip = (s, n) => (s && s.length > n ? `${s.slice(0, n)}\n[…recortado]` : s ?? '');
const NAMES = { claude: 'Claude', codex: 'Codex', local: 'IA local' };
const STATUS = { proposed: 'espera el visto bueno', running: 'en marcha', paused: 'en pausa, con su progreso guardado', ready: 'terminado, sin integrar', merged: 'integrado', discarded: 'descartado', continued: 'sigue en otro trabajo' };
const other = (id) => (id === 'claude' ? 'codex' : 'claude');

/** Otro modelo de la misma IA: primero de la misma gama, después el recomendado. */
export const spare = (models, tried) => {
  const rest = models.filter((m) => !tried.includes(m.id)), tier = (id) => id?.split('-').at(-1);
  return rest.find((m) => tier(m.id) === tier(tried[0])) ?? rest.find((m) => m.isDefault) ?? rest[0];
};
/** Los subagentes releen el proyecto: solo si el plan los pide. Para ir a la vez hay varios agentes. */
export const helps = (t) => t.provider !== 'local' && !!t.subagents;
/** Lo que la IA local puede escribir sin riesgo: hasta tres archivos de texto o de datos, con su ruta exacta. El código, no. */
const LIGHT = /^[^*?[{]+\.(md|txt|csv|json|ya?ml|xml|srt|po)$/i;
export const light = (t) => t.files?.length > 0 && t.files.length <= 3 && t.files.every((f) => LIGHT.test(f.trim()) && !/(^|[\\/])(package(-lock)?|tsconfig[^/]*|\.[^/]*)\.json$/i.test(f));
/** Cuántas tareas van una detrás de otra en la cadena más larga. */
export const chain = (tasks) => { const deep = (t) => 1 + Math.max(0, ...t.depends_on.map((k) => tasks.find((x) => x.key === k)).filter(Boolean).map(deep)); return Math.max(0, ...tasks.map(deep)); };
/** «Voy a parar, guarda el progreso»: se hace al momento, sin preguntar a ninguna IA. */
export const wantsStop = (t) => t.length < 120 && !/[?¿]/.test(t) && !/^\s*no\b/i.test(t) && /\bvoy a (parar|cerrar|apagar)\b|^\s*(para|pausa|det[eé]n(te)?|p[aá]ralo|p[aá]usalo)(\s+(ya|todo|el trabajo|esto))?[\s.!]*$|\bguarda(r|ndo)?\s+(el\s+|mi\s+)?progreso(\s+(actual|y\s+(para|pausa)))?[\s.!]*$/i.test(t);

export function createOrchestrator({ db, files, providers, quota, accounts, emit, home, pollMs = 45_000, connections = discover, helper = null, onFree = () => {} }) {
  /** null si esa IA puede trabajar en el proyecto: primero tu permiso, después la cuota. */
  const blockedReason = async (id, project, maxAge) => (project?.settings.allow?.[id] === false ? `${NAMES[id]} no tiene permiso para ver este proyecto` : quota.blockedReason(id, project, maxAge));
  const modelsOf = (id, project) => providers[id].models(accounts.of(project, id));
  const board = createBoard({ db, emit });
  const bells = new Map(); // runId -> avisa de que hay tareas nuevas
  const lines = new Map(); // operaciones de git que van de una en una
  const active = new Map(); // runId -> AbortController
  const chatting = new Map(); // projectId -> AbortController
  const search = providers.local?.embed && createSearch({ db, embed: (i, s) => providers.local.embed(i, s), embedder: providers.local.embedder });
  const doing = new Map(); // tarea -> qué está haciendo, para quien abra la app a mitad
  let closing = false;
  const locks = new Set(); // proyectos con una operación de git en curso
  const due = new Set(); // trabajos terminados que se integran solos
  const changed = (projectId) => emit({ type: 'changed', projectId });
  const say = (projectId, author, text, extra = {}) => {
    db.insert('messages', { project_id: projectId, author, text, created_at: Date.now(), ...extra });
    changed(projectId);
  };
  /** Avisa a quien no esté mirando: hace falta tu visto bueno, algo ha terminado o se ha atascado. */
  const tell = (projectId, title, body) => { if (!closing) emit({ type: 'notice', projectId, project: db.project(projectId)?.name ?? '', title, body }); };
  const setRun = (run, row) => { db.update('runs', run.id, row); Object.assign(run, row); changed(run.project_id); };
  /** El trabajo abierto: el que está en marcha o, si no, el último en pausa. */
  const openRun = (projectId) => db.get("SELECT * FROM runs WHERE project_id=? AND status IN ('running','paused') ORDER BY status='running' DESC, id DESC", projectId);
  /** Espera su turno: dos IAs que acaban a la vez no pueden juntar su trabajo al mismo tiempo. */
  function inLine(key, fn) {
    const turn = (lines.get(key) ?? Promise.resolve()).then(fn);
    lines.set(key, turn.catch(() => {}));
    return turn;
  }
  const slotDir = (run, slot) => path.join(home, 'worktrees', `${run.project_id}-${run.id}-${slot}`);
  const slotBranch = (run, slot) => `aip/${run.id}-${run.created_at.toString(36)}-${slot}`;
  /** Dónde trabaja: su copia propia o la común. */
  const placeOf = (run, task) => (task.slot ? slotDir(run, task.slot) : run.worktree);
  const setTask = (run, task, row) => { db.update('tasks', task.id, row); Object.assign(task, row); changed(run.project_id); };

  /** Al arrancar: lo que quedó en marcha se cortó con el proceso anterior. Solo si este es el único motor: otro podría estar trabajando en ello. */
  function recover() {
    for (const r of db.all("SELECT * FROM runs WHERE status='running'")) {
      db.update('runs', r.id, { status: 'paused', error: 'La plataforma se cerró mientras trabajaba. Lo que llevaba hecho sigue ahí.' });
      for (const t of db.tasks(r.id)) if (t.status === 'running') db.update('tasks', t.id, { status: 'pending' });
    }
    for (const p of db.all('SELECT * FROM projects WHERE goal IS NOT NULL')) if (p.goal.state === 'on') db.update('projects', p.id, { goal: { ...p.goal, state: 'paused', why: 'LinkAIs se cerró.' } });
  }

  const goalOf = (projectId) => db.get('SELECT goal FROM projects WHERE id=?', projectId)?.goal ?? null;
  const pushing = (projectId) => goalOf(projectId)?.state === 'on';
  const setGoal = (projectId, row) => { const g = goalOf(projectId); if (g) { db.update('projects', projectId, { goal: { ...g, ...row } }); changed(projectId); } };
  const park = (projectId, why) => { if (pushing(projectId)) setGoal(projectId, { state: 'paused', why }); };

  /** Pone en claro por qué no se ha podido integrar y lo deja en la conversación, donde también lo leen las IAs. */
  async function merge(run) {
    const project = db.project(run.project_id);
    let kept;
    try { kept = await G.mergeRun(project.path, run); } catch (e) {
      setRun(run, { error: e.message, trouble: e.kind ?? 'otro' });
      say(project.id, 'system', `No he podido integrar «${run.title}». ${e.message} Tu proyecto sigue como estaba y el trabajo no se ha perdido.`, { run_id: run.id });
      throw e;
    }
    setRun(run, { status: 'merged', error: null, trouble: null });
    say(project.id, 'system', `«${run.title}» ya está integrado en la rama ${run.base}.${kept ? ` ${kept.count === 1 ? 'El archivo pesado que ha cambiado está guardado como era' : `Los ${kept.count} archivos pesados que han cambiado están guardados como eran`} en ${kept.dir}` : ''}`, { run_id: run.id });
    await G.removeWorktree(project.path, run).catch((e) => say(project.id, 'system', `Integrado, pero no he podido borrar la copia de trabajo: ${e.message}`));
  }
  /** Junta los cambios del proyecto con los del trabajo. Si no chocan, integra; si chocan, una IA los resuelve y tú lo revisas. */
  async function solve(run) {
    const project = db.project(run.project_id);
    const { sha, files } = await G.bringBase(project.path, run);
    if (!files.length) { setRun(run, { base_sha: sha }); return merge(run); }
    const head = await G.git(run.worktree, 'rev-parse', 'HEAD'), n = db.tasks(run.id).filter((t) => t.key.startsWith('choque')).length;
    db.insert('tasks', { run_id: run.id, key: `choque${n + 1}`, title: 'Juntar tus cambios con los de este trabajo', kind: 'write', provider: 'codex', model: '', effort: 'medium', subagents: false, needs_review: true, depends_on: [], connections: [], status: 'pending', base_sha: head, reason: 'El proyecto cambió mientras las IAs trabajaban.',
      files: [], instructions: `Al traer los cambios del proyecto a esta copia, git no ha sabido juntar estos archivos:\n${files.map((f) => `- ${f}`).join('\n')}\n\nQuita las marcas <<<<<<<, ======= y >>>>>>> dejando lo que hace falta de las dos versiones: HEAD es el trabajo de las IAs y la otra es lo que hay ahora en el proyecto. No descartes ninguna sin motivo. Pasa después las pruebas del proyecto y di en el resumen qué has conservado de cada una.` });
    setRun(run, { base_sha: sha, trouble: null, error: null });
    say(project.id, 'system', `Tu proyecto y este trabajo han cambiado ${files.length === 1 ? 'el mismo archivo' : `los mismos ${files.length} archivos`}. Una IA está juntando las dos versiones. Cuando acabe, revísalo e integra.`, { run_id: run.id });
    void work(run);
  }

  /** Contextos que las IAs grandes tienen que leer enteros. */
  const contexts = (projectId) => db.all("SELECT * FROM messages WHERE project_id=? AND json_extract(meta,'$.context')=1 AND json_extract(meta,'$.use')=1 ORDER BY id DESC", projectId);

  async function team(project) {
    return (await Promise.all(Object.values(providers).map(async (p) => {
      let models = [];
      let blocked = null;
      try { models = await modelsOf(p.id, project); } catch (e) { blocked = e.message; }
      if (p.id === 'local' && !models.length) return null;
      blocked = (project.settings.allow?.[p.id] === false ? await blockedReason(p.id, project) : blocked) ?? await blockedReason(p.id, project);
      const room = blocked ? null : await quota.room(p.id, project);
      return { id: p.id, models, blocked, left: room?.left ?? null, usage: room?.text };
    }))).filter(Boolean);
  }

  /** Ejecuta una IA registrando su consumo y cortándola si llega al tope a mitad de trabajo. */
  async function call(providerId, opts, ctx) {
    const { project, task, role, signal } = ctx, tried = [];
    for (let again = 0; ;) {
      try { return await once(providerId, opts, ctx); } catch (e) {
        if (!e.busy || signal?.aborted) throw e;
        // Las saturaciones suelen durar segundos: dos oportunidades más y, si no, otro modelo.
        if (again < 2) { again++; await new Promise((r) => setTimeout(r, Math.min(again * 5000, pollMs))); continue; }
        const models = await modelsOf(providerId, project).catch(() => []);
        const now = opts.model || models.find((m) => m.isDefault)?.id;
        tried.push(now);
        const next = spare(models, tried);
        if (!next || tried.length > 3) throw Object.assign(new Paused(`${NAMES[providerId]} está saturado ahora mismo. Reanuda dentro de un rato.`), { busy: true });
        say(project.id, 'system', `${now ?? NAMES[providerId]} está saturado. Sigo con ${next.id}.`);
        opts = { ...opts, model: next.id, effort: next.efforts.includes(opts.effort) ? opts.effort : undefined };
        if (task && ['hacer', 'corregir'].includes(role)) task.planned ??= { model: task.model, effort: task.effort };
        if (task && ['hacer', 'corregir'].includes(role)) setTask(ctx.run, task, { model: next.id, effort: opts.effort ?? '' });
      }
    }
  }
  async function once(providerId, opts, { project, run, task, role, signal }) {
    const reason = await blockedReason(providerId, project);
    if (reason) throw Object.assign(new Paused(reason), { limit: true });
    const account = accounts.of(project, providerId);
    const ctl = new AbortController();
    const onAbort = () => ctl.abort(signal.reason);
    if (signal?.aborted) throw signal.reason;
    signal?.addEventListener('abort', onAbort, { once: true });
    let heard = Date.now(), said = '', agents = 0;
    const tell = (now, kind) => {
      const text = agents ? `${agents} ${agents === 1 ? 'subagente trabajando' : 'subagentes a la vez'} · ${now}` : now;
      if (task) doing.set(task.id, `${NAMES[providerId]}: ${text}`);
      emit({ type: 'activity', projectId: project.id, runId: run?.id, taskId: task?.id, provider: providerId, role, kind, text });
    };
    const poll = setInterval(async () => {
      const mins = Math.floor((Date.now() - heard) / 60_000);
      if (mins >= 3 && !holding.has(task?.id)) tell(`Sin novedades desde hace ${mins} min. Lo último: ${said || 'empezar'}`, 'tool');
      const r = await blockedReason(providerId, db.project(project.id), pollMs / 2).catch(() => null);
      if (r) ctl.abort(Object.assign(new Paused(r), { limit: true }));
    }, pollMs);
    const record = (u) => u && db.insert('usage', {
      project_id: project.id, run_id: run?.id, task_id: task?.id, role, provider: providerId, model: u.model,
      fresh_tokens: u.fresh, cached_tokens: u.cached, output_tokens: u.output, created_at: Date.now(),
    });
    try {
      const r = await providers[providerId].run({
        ...opts, model: opts.model || undefined, effort: opts.effort || undefined, account, fast: project.settings.fast, signal: ctl.signal,
        onEvent: (e) => { heard = Date.now(); if (e.kind === 'agents') { agents = Math.max(0, agents + e.n); return tell(said || 'Reparte el trabajo', 'tool'); } said = clip(e.text, 400); if (e.kind === 'text' && task) task.last = clip(e.text, 3000); tell(said, e.kind); },
      });
      record(r.usage);
      return r;
    } catch (e) {
      record(e.usage);
      throw e;
    } finally {
      clearInterval(poll);
      if (task) doing.delete(task.id);
      signal?.removeEventListener('abort', onAbort);
      changed(project.id);
    }
  }

  /** Pensar mucho en todo es lo que más alarga un trabajo: el esfuerzo alto queda para lo delicado, que es lo que se revisa. */
  const effortOf = (t, model) => { const want = /^(high|xhigh|max)$/.test(t.effort) ? (t.needs_review ? 'high' : 'medium') : t.effort; return model?.efforts.includes(want) ? want : model?.efforts.includes(t.effort) ? t.effort : ''; };
  /** Comprueba lo que ha propuesto una IA: nunca se confía en que el plan sea válido. */
  function normalizePlan(plan, project, squad) {
    const byId = Object.fromEntries(squad.map((t) => [t.id, t]));
    const usable = squad.filter((t) => !t.blocked);
    const tasks = plan.tasks.filter((t) => t.title?.trim() && t.instructions?.trim());
    if (!tasks.length) throw new Error('El plan no tiene tareas');
    if (tasks.length > project.settings.maxTasks) throw new Error(`El plan tiene ${tasks.length} tareas y el máximo del proyecto es ${project.settings.maxTasks}`);
    const keys = new Set(tasks.map((t) => t.key));
    if (keys.size !== tasks.length) throw new Error('El plan repite claves de tarea');
    const out = tasks.map((t) => {
      let provider = t.provider;
      if (!byId[provider] || byId[provider].blocked || (provider === 'local' && t.kind === 'write' && !light(t))) {
        provider = (usable.find((x) => x.id === 'codex') ?? usable.find((x) => x.id === 'claude') ?? byId.codex ?? squad[0]).id;
      }
      const model = byId[provider].models.find((m) => m.id === t.model) ?? byId[provider].models.find((m) => m.isDefault || m.id === 'sonnet') ?? byId[provider].models[0];
      return { ...t, provider, model: model?.id ?? '', effort: effortOf(t, model),
        subagents: helps({ ...t, provider }), files: (Array.isArray(t.files) ? t.files : []).map(String).filter((f) => f.trim() && f.length < 200).slice(0, 20), depends_on: [...new Set(t.depends_on)].filter((k) => keys.has(k) && k !== t.key),
        connections: provider === 'local' ? [] : [...new Set(t.connections ?? [])].filter((c) => project.settings.connections.includes(c)) };
    });
    // Si una tarea cierra el trabajo y se revisa, esa revisión mira también lo de las demás: revisar cada una aparte era pagar y esperar dos veces.
    const writing = out.filter((t) => t.kind === 'write'), last = writing.length > 2 && writing.find((t) => t.needs_review && writing.every((u) => u === t || after(t, u, out)));
    if (last) for (const t of writing) if (t !== last) t.needs_review = false;
    const done = new Set();
    while (done.size < out.length) {
      const next = out.filter((t) => !done.has(t.key) && t.depends_on.every((k) => done.has(k)));
      if (!next.length) throw new Error('El plan tiene dependencias circulares');
      next.forEach((t) => done.add(t.key));
    }
    return { title: plan.title.trim().slice(0, 100) || 'Trabajo', summary: plan.summary, check: typeof plan.check === 'string' ? plan.check : '', tasks: out };
  }

  /** Archivos relacionados con la petición. Es una ayuda: si falla o tarda, se sigue sin ella. */
  async function hintsFor(project, dir, text, signal) {
    if (!search) return [];
    try {
      if (!(await providers.local.status()).roles.some((r) => r.id === 'embed' && r.ready)) return [];
      return await search(project, dir, text, AbortSignal.any([signal, AbortSignal.timeout(40_000)]));
    } catch (e) {
      if (signal.aborted) throw e;
      return [];
    }
  }

  /** El plano del proyecto para una IA: primero su zona. Es una ayuda: si falla, se sigue sin él. */
  async function mapFor(project, dir, zone = [], max = 6000) {
    try {
      const notes = new Map(db.all('SELECT hash, text FROM notes WHERE project_id=?', project.id).map((n) => [n.hash, n.text]));
      const mine = zone.map((z) => z.replaceAll('\\', '/').replace(/^\.\//, '').replace(/[*].*$/, ''));
      return drawMap(await readMap(dir), { notes, max, near: (f) => mine.some((z) => z && f.file.startsWith(z)) });
    } catch { return ''; }
  }
  const holding = new Set(); // tareas cuya IA espera a que se compruebe lo suyo
  const proven = new Map(); // trabajo -> versión con la que ya han pasado las pruebas
  const studying = new Set();
  /** La IA local explica, sin prisa y gratis, los archivos que no se explican solos. */
  async function study(project, dir) {
    if (studying.has(project.id) || !providers.local) return;
    studying.add(project.id);
    try {
      const fast = (await modelsOf('local', project)).at(-1);
      if (fast) await describe(await readMap(dir), { db, projectId: project.id, ask: async (prompt) => (await call('local', { model: fast.id, mode: 'read', writeMs: 60_000, prompt }, { project, role: 'plano', signal: AbortSignal.timeout(240_000) })).text });
    } catch { /* sin frases, el plano sigue valiendo */ } finally { studying.delete(project.id); }
  }

  /** La IA local contesta, o prepara un contexto, con lo último de la conversación que le quepa. */
  async function askLocal(project, text, kind, ctl, stage) {
    const room = await providers.local.room?.() ?? 30_000;
    let left = room * 0.45;
    const recent = [];
    for (const m of db.all('SELECT * FROM messages WHERE project_id=? ORDER BY id DESC LIMIT 20', project.id)) {
      if (m.author === 'plan' || (kind === 'context' && m.meta?.to === 'context') || m.meta?.context) continue;
      const line = `[${m.author === 'user' ? 'Persona' : NAMES[m.author] ?? 'Plataforma'}] ${clip(m.text, 2000)}${withFiles(m)}`;
      if (recent.length && line.length > left) break;
      left -= line.length; recent.unshift(line.slice(0, room * 0.45));
    }
    const near = await hintsFor(project, project.path, text, ctl.signal);
    stage('pensar');
    const history = recent.join('\n\n'), context = kind === 'context';
    return call('local', { cwd: project.path, mode: 'read', attach: uploads(project.id).slice(0, 5), cite: `${text}\n${near.slice(0, context ? 6 : 4).map((f) => f.file).join('\n')}`,
      prompt: context ? P.contextPrompt({ project, history, topic: clip(text, 3000) }) : P.localAnswerPrompt({ project, history, asked: kind === 'local' }) },
    { project, role: context ? 'contexto' : 'contestar', signal: ctl.signal });
  }

  /** Lo que ha subido la persona, lo último primero. Los objetivos duran más que la conversación reciente. */
  function attached(projectId) {
    const sent = db.all("SELECT meta FROM messages WHERE project_id=? AND author='user' AND meta LIKE '%\"files\"%' ORDER BY id DESC LIMIT 30", projectId).flatMap((m) => m.meta.files ?? []);
    return [...new Map([...db.waiting(projectId).flatMap((m) => m.files ?? []), ...sent].map((f) => [f.id, f])).values()];
  }
  const uploads = (projectId) => attached(projectId).slice(0, 20).map((f) => files.find(projectId, f.id)).filter(Boolean);
  /** Permiso para leerlos: están fuera de la carpeta del proyecto. */
  const reading = (projectId, ...more) => [...more, ...(uploads(projectId).length ? [files.dir(projectId)] : [])].filter(Boolean);
  const withFiles = (m) => (m.meta?.files?.length ? ` (adjunta: ${m.meta.files.map((f) => f.name).join(', ')})` : '');

  /** Lo que tiene que saber quien coordina: la conversación, los trabajos y dónde mirar. */
  async function brief(project, text, ctl, stage) {
    const projectId = project.id;
    const runs = db.all('SELECT * FROM runs WHERE project_id=? ORDER BY id DESC LIMIT 5', projectId);
    const ready = runs.find((r) => r.status === 'ready');
    const history = db.all('SELECT * FROM messages WHERE project_id=? ORDER BY id DESC LIMIT 16', projectId).reverse()
      .map((m) => `[${m.author === 'user' ? 'Persona' : NAMES[m.author] ?? 'Plataforma'}] ${m.meta?.context ? '(preparó un documento de contexto)' : clip(m.text, 3000)}${withFiles(m)}`).join('\n\n');
    const live = openRun(projectId), seen = live ?? ready;
    const copy = !!seen?.worktree && fs.existsSync(seen.worktree), cwd = copy ? seen.worktree : project.path;
    if (!fs.existsSync(cwd)) throw new Error(`La carpeta del proyecto ya no existe: ${cwd}`);
    const hints = await hintsFor(project, cwd, text, ctl.signal);
    stage('pensar');
    const map = await mapFor(project, cwd);
    void study(project, cwd);
    return { cwd, copy, hints, history, map, files: uploads(projectId), record: db.record(), context: contexts(projectId)[0]?.text,
      runs: runs.map((r) => `- «${r.title}» (${STATUS[r.status] ?? r.status}${r.branch && ['ready', 'paused', 'running'].includes(r.status) ? `, rama ${r.branch} sobre ${r.base}` : ''}): ${clip(r.summary, 300)}${r.trouble ? ` NO SE HA PODIDO INTEGRAR: ${r.error}` : ''}`).join('\n') + (live ? `\nTrabajo abierto: «${live.title}». Estás viendo su copia, con lo que lleva hecho. Sus tareas: ${db.tasks(live.id).map((t) => `${t.title} (${{ done: 'hecha', running: 'en curso' }[t.status] ?? 'pendiente'})`).join('; ')}. Un plan nuevo se suma a él, detrás de esas tareas: propón solo lo que falte, sin repetirlas.` : ready ? '\nEstás viendo el resultado de un trabajo pendiente de integrar: un plan nuevo continuará sobre él.' : '') };
  }
  /** Si una sola IA lo programa todo teniendo la otra margen de sobra, dice cuál se queda sin construir. */
  function idle(plan, squad) {
    const writes = plan.tasks.filter((t) => t.kind === 'write');
    if (writes.length < 3 || new Set(writes.map((t) => t.provider)).size > 1) return null;
    const free = squad.find((t) => t.id === other(writes[0].provider));
    return free && !free.blocked && free.left >= 5 ? free.id : null;
  }
  /** Quien coordina propone, la otra discute y quien coordina cierra. Una vuelta: más debate cuesta mucho y no mejora el plan. */
  async function opinion(plan, { project, lead, text, b, squad, free, ctx, stage }) {
    const second = other(lead);
    board.clear(project.id);
    const pin = (author, kind, words) => board.post({ projectId: project.id, author, who: NAMES[author], kind, text: words });
    const share = (p) => ['claude', 'codex', 'local'].map((id) => [id, p.tasks.filter((t) => t.provider === id).map((t) => t.title)]).filter(([, l]) => l.length).map(([id, l]) => `${NAMES[id]}: ${l.join('; ')}`).join('. ');
    if (!project.settings.secondOpinion || plan.tasks.filter((t) => t.provider !== 'local').length < 2 || !free(second)) return plan; // con una sola no hay reparto que discutir
    pin(lead, 'propuesta', `Propongo este reparto. ${share(plan)}.`);
    stage('opinar');
    try {
      const { json } = await call(second, { cwd: b.cwd, mode: 'read', readAlso: reading(project.id), look: G.viewEnv(b.cwd), schema: P.OPINION_SCHEMA, effort: 'low', model: second === 'claude' ? 'sonnet' : undefined, prompt: P.opinionPrompt({ project, request: text, plan, team: squad, record: b.record, map: b.map, me: NAMES[second], idle: idle(plan, squad), deep: chain(plan.tasks) > 2 ? chain(plan.tasks) : 0 }) }, { ...ctx, role: 'segunda opinión' });
      /** El plan con los cambios de una respuesta. */
      const apply = (p, { tasks, drop }) => { const by = new Map(tasks.map((t) => [t.key, t])); return normalizePlan({ ...p, tasks: [...p.tasks.filter((t) => !drop.includes(t.key)).map((t) => by.get(t.key) ?? t), ...tasks.filter((t) => !p.tasks.some((x) => x.key === t.key))] }, project, squad); };
      const counter = json.changed ? apply(plan, json) : plan;
      say(project.id, second, json.comment); pin(second, 'respuesta', json.comment);
      if (!json.changed) return plan;
      stage('cerrar');
      const end = await call(lead, { cwd: b.cwd, mode: 'read', schema: P.OPINION_SCHEMA, effort: 'low', model: lead === 'claude' ? 'sonnet' : undefined, prompt: P.closePrompt({ request: text, plan, reply: json.comment, counter }) }, { ...ctx, role: 'cerrar debate' })
        .then((x) => ({ ...x.json, final: x.json.changed ? apply(counter, x.json) : counter }), (e) => { if (ctx.signal.aborted) throw e; return { final: counter }; });
      if (end.comment) { say(project.id, lead, end.comment); pin(lead, 'cierre', `${end.comment} Queda así. ${share(end.final)}.`); }
      return end.final;
    } catch (e) {
      if (ctx.signal.aborted) throw e;
      say(project.id, 'system', `No he podido pedir la segunda opinión: ${e.message}`);
      return plan;
    }
  }
  /** Guarda el plan. Uno nuevo sustituye al que aún no se había aprobado. */
  function propose(projectId, plan) {
    for (const r of db.all("SELECT * FROM runs WHERE project_id=? AND status='proposed'", projectId)) db.update('runs', r.id, { status: 'discarded' });
    const runId = db.insert('runs', { project_id: projectId, title: plan.title, summary: plan.summary, status: 'proposed', proof: plan.check ? { text: plan.check.slice(0, 300) } : null, created_at: Date.now() });
    board.adopt(projectId, runId);
    const ask = db.get("SELECT id FROM messages WHERE project_id=? AND author='user' ORDER BY id DESC LIMIT 1", projectId)?.id ?? null;
    for (const t of plan.tasks) {
      db.insert('tasks', { run_id: runId, ask, key: t.key, title: t.title, instructions: t.instructions, kind: t.kind, provider: t.provider, model: t.model, effort: t.effort,
        subagents: t.subagents, needs_review: t.needs_review && t.kind === 'write', reason: t.reason, depends_on: t.depends_on, files: t.files, connections: t.connections, status: 'pending' });
    }
    say(projectId, 'plan', plan.title, { run_id: runId });
    return runId;
  }

  /** Una vuelta hacia el objetivo: ver qué falta de verdad y ponerse con ello. */
  async function pursue(projectId) {
    const project = db.project(projectId), goal = project.goal, ctl = new AbortController();
    const stage = (v) => { ctl.stage = v; changed(projectId); };
    Object.assign(ctl, { since: Date.now(), stage: 'buscar', kind: 'goal' });
    chatting.set(projectId, ctl); changed(projectId);
    try {
      const squad = await team(project), free = (id) => squad.some((t) => t.id === id && !t.blocked);
      const lead = [project.settings.coordinator, other(project.settings.coordinator)].find(free);
      if (!lead) throw new Paused(squad.filter((t) => t.id !== 'local').map((t) => t.blocked).filter(Boolean).join('. ') || 'No hay ninguna IA disponible.');
      const b = await brief(project, goal.text, ctl, stage);
      const at = b.copy ? await G.git(b.cwd, 'rev-parse', 'HEAD') : null;
      const still = goal.rounds && at && at === goal.at ? (goal.still ?? 0) + 1 : 0;
      if (still >= 2) throw new Paused('Llevo dos vueltas sin cambiar nada, así que paro para no gastar cuota. Dime cómo quieres que siga.');
      const ctx = { project, role: 'objetivo', signal: ctl.signal };
      const ask = async (id, claim) => (await call(id, { cwd: b.cwd, mode: 'read', readAlso: reading(project.id), look: G.viewEnv(b.cwd), test: b.copy, open: project.settings.open, schema: P.GOAL_SCHEMA, effort: 'medium', web: project.settings.web,
        model: id === project.settings.coordinator ? project.settings.coordinatorModel : id === 'claude' ? 'sonnet' : undefined, prompt: P.goalPrompt({ project, team: squad, goal, claim, ...b }) }, ctx)).json;
      let who = lead, r = await ask(lead), checked = false;
      const second = other(lead);
      if (r.state === 'conseguido' && free(second)) {
        // Darlo por acabado es lo más importante: lo confirma la otra IA.
        stage('opinar');
        const v = await ask(second, r.reply).catch((e) => { if (ctl.signal.aborted) throw e; return null; });
        if (v && v.state !== 'conseguido') { say(projectId, lead, r.reply); who = second; r = v; }
        checked = !!v;
      }
      if (!pushing(projectId)) return;
      for (const m of (r.remember ?? []).slice(0, 3)) db.remember(projectId, String(m), who);
      say(projectId, who, r.reply);
      if (r.state === 'bloqueado') { tell(projectId, 'Necesita algo de ti', r.reply); park(projectId, 'Necesita algo de ti: está en la conversación.'); return; }
      if (r.state === 'conseguido') {
        setGoal(projectId, { state: 'done', why: null });
        const done = db.get("SELECT * FROM runs WHERE project_id=? AND status='ready' ORDER BY id DESC", projectId);
        say(projectId, 'system', `Objetivo conseguido${goal.rounds ? ` en ${goal.rounds} ${goal.rounds === 1 ? 'vuelta' : 'vueltas'}` : ''}.${checked ? '' : ' La otra IA no estaba disponible para comprobarlo.'}${done && !project.settings.auto ? ' Mira los cambios y decide si los integras.' : ''}`);
        if (!(done && project.settings.auto)) tell(projectId, 'Objetivo conseguido', done ? 'Mira los cambios y decide si los integras.' : r.reply);
        if (done) due.add(done.id);
        return;
      }
      let plan = normalizePlan(r.plan, project, squad);
      plan = await opinion(plan, { project, lead: who, text: goal.text, b, squad, free, ctx, stage });
      if (!pushing(projectId)) return;
      const runId = propose(projectId, plan);
      setGoal(projectId, { rounds: goal.rounds + 1, at, still });
      // El plan ya está hecho: si no puede empezar, volver a pensarlo costaría lo mismo y fallaría igual.
      await approve(runId).catch((e) => { throw new Paused(`El plan está preparado, pero no puede empezar. ${e.message}`); });
    } catch (e) {
      if (closing) return;
      if (ctl.signal.aborted) return park(projectId, 'Lo has parado tú.');
      if (e instanceof Paused && !e.busy) { park(projectId, e.message); tell(projectId, 'Objetivo en pausa', e.message); return say(projectId, 'system', `He dejado de trabajar en el objetivo. ${e.message}`); }
      again(projectId, e);
    } finally { chatting.delete(projectId); changed(projectId); onFree(projectId); soon(projectId); }
  }
  /** Un fallo suelto no para el objetivo: se reintenta, hasta tres veces seguidas. */
  function again(projectId, e) {
    const fails = (goalOf(projectId)?.fails ?? 0) + 1;
    if (fails > 3) { park(projectId, e.message); tell(projectId, 'Objetivo en pausa', e.message); return say(projectId, 'system', `He dejado de trabajar en el objetivo: ha fallado varias veces seguidas. ${e.message}`); }
    const wait = e.busy ? pollMs * 13 : pollMs / 9;
    setGoal(projectId, { fails, until: Date.now() + wait });
    if (e.busy) say(projectId, 'system', `${e.message.split('. ')[0]}. Vuelvo a intentarlo en unos minutos.`);
    setTimeout(() => tick(projectId), wait + 5).unref();
  }
  const soon = (projectId) => setImmediate(() => tick(projectId));
  /** Qué toca ahora sin que nadie lo pida: seguir con el objetivo o integrar lo terminado. */
  function tick(projectId) {
    if (closing || chatting.has(projectId) || locks.has(projectId) || db.waiting(projectId).length) return;
    const goal = goalOf(projectId), run = openRun(projectId);
    if (run?.status === 'running') return;
    if (goal?.state === 'on') {
      if (goal.until > Date.now()) return;
      return void (run ? work(run) : pursue(projectId));
    }
    for (const id of due) {
      const r = db.run(id);
      if (r.project_id !== projectId) continue;
      due.delete(id);
      if (r.status === 'ready' && db.project(projectId).settings.auto) return void settle(r);
    }
  }
  /** Integra sin preguntar, solo si la revisión está conforme. */
  async function settle(run) {
    const ask = (why) => tell(run.project_id, 'Necesita tu visto bueno', `«${run.title}»: ${why}`);
    if (run.proof?.bad) return ask(`«${run.proof.text}» no pasa.`), say(run.project_id, 'system', `No integro «${run.title}» por mi cuenta: «${run.proof.text}» no pasa. Míralo y decide.`, { run_id: run.id });
    const tasks = db.tasks(run.id), bad = tasks.find((t) => t.review && (!t.review.approved || t.review.incomplete));
    if (bad) return ask('la revisión no está conforme.'), say(run.project_id, 'system', `No integro «${run.title}» por mi cuenta: «${bad.title}» no tiene el visto bueno de la revisión. Míralo y decide.`, { run_id: run.id });
    try { await locked(run.project_id, () => merge(run)); tell(run.project_id, 'Terminado e integrado', `«${run.title}» ya está en tu proyecto.`); } catch {
      if (closing) return;
      // El motivo ya está en la conversación. Un choque se intenta resolver una vez.
      const now = db.run(run.id);
      if (now.trouble === 'choque' && now.status === 'ready' && !tasks.some((t) => t.key.startsWith('choque'))) await locked(run.project_id, () => solve(now)).catch((e) => { ask(e.message); say(run.project_id, 'system', `No he podido juntar las dos versiones. ${e.message}`, { run_id: run.id }); });
      else ask(now.error ?? 'no se ha podido integrar.');
    }
  }

  /** `kind`: vacío para Claude y Codex, 'local' para hablar con la IA local o 'context' para que prepare un contexto. */
  async function chat(projectId, text, kind = null, attachments = []) {
    const project = db.project(projectId);
    if (chatting.has(projectId)) throw new Error('Todavía estoy contestando al mensaje anterior.');
    const ctl = new AbortController();
    ctl.since = Date.now();
    const stage = (s) => { ctl.stage = s; changed(projectId); };
    ctl.stage = 'buscar'; ctl.kind = kind;
    chatting.set(projectId, ctl);
    say(projectId, 'user', text, kind || attachments.length ? { meta: { ...(kind ? { to: kind } : {}), ...(attachments.length ? { files: attachments } : {}) } } : {});
    try {
      const running = db.get("SELECT * FROM runs WHERE project_id=? AND status='running'", projectId);
      if (kind !== 'context' && wantsStop(text) && (running || pushing(projectId))) {
        if (running) return stop(running);
        park(projectId, 'Lo has parado tú.');
        return say(projectId, 'system', 'He dejado de trabajar en el objetivo. Puedes seguir cuando quieras.');
      }
      if (kind) {
        if (!(await providers.local.models()).length) throw new Error('La IA local no está en marcha. Abre Ollama o LM Studio y vuelve a intentarlo.');
        const r = await askLocal(project, text, kind, ctl, stage);
        if (kind === 'local') return say(projectId, 'local', r.text);
        const body = r.text.replace(/^```(?:markdown|md)?\n([\s\S]*?)\n```$/, '$1').trim();
        if (!body) throw new Error('La IA local no ha escrito nada. Vuelve a intentarlo.');
        // Solo cuenta el último: dos contextos a la vez se contradirían.
        for (const m of contexts(projectId)) db.update('messages', m.id, { meta: { ...m.meta, use: false } });
        return say(projectId, 'local', body, { meta: { context: true, use: true } });
      }
      const squad = await team(project);
      const free = (id) => squad.some((t) => t.id === id && !t.blocked);
      const lead = [project.settings.coordinator, other(project.settings.coordinator)].find(free);
      if (!lead && free('local')) {
        // Sin cuota no hay planes, pero la IA local puede seguir contestando.
        const r = await askLocal(project, text, null, ctl, stage);
        return say(projectId, 'local', `${r.text}\n\nContesto yo porque Claude y Codex no están disponibles en este proyecto ahora mismo. Los planes necesitan al menos a una de las dos.`);
      }
      if (!lead) throw new Paused(squad.filter((t) => t.id !== 'local').map((t) => t.blocked).filter(Boolean).join('. ') || 'No hay ninguna IA disponible.');
      const b = await brief(project, text, ctl, stage);
      const ctx = { project, role: 'coordinar', signal: ctl.signal };
      const { json } = await call(lead, {
        cwd: b.cwd, mode: 'read', readAlso: reading(project.id), look: G.viewEnv(b.cwd), schema: P.COORDINATOR_SCHEMA, effort: 'medium', web: project.settings.web,
        model: lead === project.settings.coordinator ? project.settings.coordinatorModel : undefined,
        prompt: P.coordinatorPrompt({ project, team: squad, auto: project.settings.auto || pushing(projectId), ...b }),
      }, ctx);
      for (const m of (json.remember ?? []).slice(0, 3)) db.remember(projectId, String(m), lead);
      if (json.action === 'parar' || json.action === 'reanudar') {
        const live = db.get("SELECT * FROM runs WHERE project_id=? AND status='running'", projectId);
        const held = !live && db.get("SELECT * FROM runs WHERE project_id=? AND status='paused' ORDER BY id DESC", projectId);
        say(projectId, lead, json.reply);
        if (json.action === 'parar') { if (live) stop(live); else park(projectId, 'Lo has parado tú.'); }
        if (json.action === 'reanudar') { if (goalOf(projectId)?.state === 'paused') setGoal(projectId, { state: 'on', fails: 0, still: 0, until: 0 }); if (held && !locks.has(projectId)) void work(held); }
        return;
      }
      if (json.action === 'integrar' || json.action === 'resolver') {
        const done = db.get("SELECT * FROM runs WHERE project_id=? AND status='ready' ORDER BY id DESC", projectId);
        say(projectId, lead, json.reply);
        // Tu carpeta solo cambia si lo has pedido tú con esas palabras o ya lo habías intentado.
        if (done && (done.trouble || /integr|merge|fusion|incorpor|junta/i.test(text))) await locked(projectId, () => (json.action === 'resolver' && done.trouble === 'choque' ? solve(done) : merge(done))).catch(() => {});
        return;
      }
      if (!json.has_plan) { tell(projectId, `${NAMES[lead]} te ha contestado`, json.reply); return say(projectId, lead, json.reply); }
      let plan = normalizePlan(json.plan, project, squad);
      say(projectId, lead, json.reply);
      plan = await opinion(plan, { project, lead, text, b, squad, free, ctx, stage });
      const runId = propose(projectId, plan);
      if (project.settings.auto || pushing(projectId)) await approve(runId);
      else tell(projectId, 'Necesita tu visto bueno', `Plan «${plan.title}», ${plan.tasks.length} ${plan.tasks.length === 1 ? 'tarea' : 'tareas'}.`);
    } catch (e) {
      if (!ctl.signal.aborted) tell(projectId, 'No he podido contestar', e.message);
      say(projectId, 'system', ctl.signal.aborted ? 'Respuesta cancelada.' : `No he podido contestar. ${e.message}`);
    } finally { chatting.delete(projectId); changed(projectId); soon(projectId); }
  }

  /** La IA elegida o, si ha llegado a su tope, la otra. */
  async function available(providerId, project) {
    const reason = await blockedReason(providerId, project);
    if (!reason) return { id: providerId };
    const alt = other(providerId);
    if (!(await blockedReason(alt, project))) return { id: alt, reason };
    throw new Paused(reason);
  }

  async function review(run, task, project, cwd, sha, signal, { talk = '', passed = '', since = null } = {}) {
    const preferred = other(task.provider);
    const { id, reason } = await available(preferred, project);
    // La tarea que cierra responde del conjunto: se revisa a la vez todo lo que nadie ha revisado.
    const all = db.tasks(run.id), loose = all.filter((t) => t.kind === 'write' && t.id !== task.id && t.status === 'done' && t.base_sha && !t.review && !t.needs_review);
    const whole = loose.length && all.every((t) => t.kind !== 'write' || t.id === task.id || after(task, t, all)) ? loose : [];
    const from = whole.length ? [...whole].sort((a, b) => a.started_at - b.started_at)[0].base_sha : sha;
    // En la segunda vuelta basta con lo corregido: el resto ya lo ha visto.
    const diff = await G.reviewDiff(cwd, since ?? from);
    const look = () => call(id, {
      cwd, mode: 'read', test: !passed && !since, open: project.settings.open, schema: P.REVIEW_SCHEMA, effort: since ? 'low' : 'medium', model: id === 'claude' ? 'sonnet' : undefined,
      readAlso: reading(project.id), prompt: `${P.reviewPrompt({ task, sha: from, again: !!since, whole: whole.map((t) => t.title), talk, passed, request: requestOf(task) })}\n${diff}`,
    }, { project, run, task, role: 'revisar', signal });
    // Al probar, quien revisa puede dejar archivos: no son parte del trabajo. Lo hecho ya está guardado.
    const { json } = await look().finally(() => G.resetWorktree(cwd, project.path).catch(() => {}));
    // Sin la otra IA revisa la misma que lo hizo: se guarda para avisar antes de integrar.
    return { ...json, by: id, ...(id === task.provider ? { self: reason } : {}) };
  }

  /** Revisa y lo cuenta en el tablón, donde el autor puede contestar. `gate.post` es su último mensaje de revisión. */
  async function judge(run, task, project, cwd, sha, signal, gate) {
    const head = await G.git(cwd, 'rev-parse', 'HEAD');
    const talk = gate.post ? board.thread(run.id, gate.post).map((p) => line(p, 1500)).join('\n') : '';
    const rev = await review(run, task, project, cwd, sha, signal, { talk, passed: gate.passed ? run.proof.text : '', since: gate.looks ? gate.seen : null });
    gate.looks++; gate.rev = rev; gate.seen = head;
    setTask(run, task, { review: rev });
    const bad = !rev.approved && rev.issues.length > 0;
    gate.post = board.post({ projectId: project.id, runId: run.id, author: rev.by, who: `${NAMES[rev.by]} (revisa)`, kind: bad && gate.looks < 2 ? 'revision' : 'mensaje', to: bad ? { id: task.id, who: task.who } : null,
      text: bad ? `${gate.looks > 1 ? `Sigue sin estar bien «${task.title}»` : `He revisado «${task.title}» y hay que arreglar`}:\n${rev.issues.map((i) => `- ${i}`).join('\n')}` : `He revisado «${task.title}» y está bien. ${rev.summary}` });
    return bad;
  }
  /** Lo que se mira cuando una IA dice que ha acabado, con su sesión aún abierta: así corrige sin tener que volver a leerlo todo. */
  async function finish(run, task, project, cwd, sha, signal, gate) {
    holding.add(task.id);
    const now = (text) => { doing.set(task.id, text); emit({ type: 'activity', projectId: project.id, runId: run.id, taskId: task.id, provider: task.provider, role: 'comprobar', kind: 'tool', text }); };
    try {
      await G.commitAll(cwd, gate.looks ? `Corrige: ${task.title}` : task.title);
      const head = await G.git(cwd, 'rev-parse', 'HEAD');
      if (head === sha) return null;
      if (run.proof?.cmd && gate.tests < 2 && gate.passed !== head) {
        gate.tests++; now(`LinkAIs comprueba «${run.proof.text}»`);
        const r = await runProof(cwd, run.proof, signal);
        await G.resetWorktree(cwd, project.path);
        gate.passed = r.ok ? head : null;
        if (r.ok && !task.slot) proven.set(run.id, head);
        if (!r.ok) return P.brokenPrompt({ cmd: run.proof.text, log: gist(r.log), last: gate.tests > 1 });
      }
      if (!task.needs_review || gate.looks >= 2 || gate.rev?.approved || gate.rev?.incomplete) return null;
      now('Espera la revisión de la otra IA');
      if (!(await judge(run, task, project, cwd, sha, signal, gate)) || gate.looks >= 2) return null;
      setTask(run, task, { fixed: true });
      return P.fixNowPrompt({ issues: gate.rev.issues, post: gate.post });
    } catch (e) {
      if (signal.aborted) throw e;
      await G.resetWorktree(cwd, project.path).catch(() => {});
      gate.rev = { ...(gate.rev ?? { approved: false, issues: [], summary: '' }), incomplete: e.message };
      return null;
    } finally { holding.delete(task.id); }
  }

  /** Cómo firma en el tablón: «Codex 2» si hay más de uno trabajando. */
  function sign(run, task) {
    const all = db.tasks(run.id), taken = all.filter((t) => t.id !== task.id && t.status === 'running' && t.who).map((t) => t.who);
    const many = all.filter((t) => t.kind === 'write').length > 1, name = NAMES[task.provider];
    for (let n = 1; ; n++) { const who = many || n > 1 ? `${name} ${n}` : name; if (!taken.includes(who)) return setTask(run, task, { who }); }
  }
  /** Lo que tiene a mano cada agente: el tablón y, si hay una IA local en marcha, una ayudante gratis para lo pequeño. */
  async function assistant(run, task, project, cwd, signal, check) {
    if (!helper || task.provider === 'local') return null;
    const local = (await modelsOf('local', project).catch(() => [])).length > 0 && providers.local;
    const mates = () => db.tasks(run.id).filter((t) => t.id !== task.id && t.status === 'running' && t.who);
    const seat = board.seat({ projectId: project.id, runId: run.id, taskId: task.id, author: task.provider, who: task.who, mates });
    const watch = createWatch({ cwd, seat, task, local: !!local, mates: () => mates().filter((t) => t.kind === 'write'), check: (life) => check(AbortSignal.any([signal, life])),
      warn: (mate, file) => board.post({ projectId: project.id, runId: run.id, author: 'system', who: 'LinkAIs', to: mate, text: `${task.who} está cambiando «${file}», que es de tu zona.` }) });
    const big = await codeFiles(cwd).catch(() => 0) >= 40;
    return { local: !!local, big, watch, ...helper.start({ cwd, seat, watch, big, ...(local ? { room: async () => (await local.room?.()) ?? 30_000,
      ask: (prompt) => call('local', { cwd, mode: 'read', prompt, writeMs: 120_000 }, { project, run, task: { id: task.id }, role: 'ayudar', signal }) } : {}) }) };
  }
  const requestOf = (task) => clip(task.ask ? db.get('SELECT text FROM messages WHERE id=?', task.ask)?.text : '', 12_000);
  /** Codex puede cambiar un archivo sin abrirlo antes: los pequeños de su tarea van ya en el encargo y se ahorra esos pasos. */
  function packOf(cwd, task) {
    let room = 16_000;
    return citedFiles(cwd, `${task.files.join(' ')} ${task.instructions}`, 400_000).filter((f) => f.body.length < 9000 && (room -= f.body.length) > 0).map((f) => `--- ${f.name}\n${f.body}`).join('\n');
  }
  async function execute(run, task, project, signal) {
    let aide;
    const drop = async () => { aide?.close(); await aide?.watch.close(); if (aide?.watch.saved) { db.setKv('trimmed', (db.kv('trimmed') ?? 0) + aide.watch.saved); aide.watch.saved = 0; } };
    const equip = async (cwd, check) => { await drop(); sign(run, task); aide = await assistant(run, task, project, cwd, signal, check); return aide; };
    try { return await perform(run, task, project, signal, equip); } finally { await drop(); }
  }
  /** La IA local escribe textos y datos: devuelve los archivos y LinkAIs los guarda, solo donde dice su tarea. */
  async function jot(run, task, project, cwd, previous, ctx) {
    const root = fs.realpathSync(cwd), done = [];
    // De uno en uno, y con una segunda oportunidad sabiendo qué falló: así un detalle no manda el trabajo entero a una IA que gasta cuota.
    for (const name of task.files.map((f) => f.trim().replaceAll('\\', '/').replace(/^\.\//, ''))) {
      const to = path.resolve(root, name);
      if (!to.startsWith(root + path.sep)) throw new Error(`«${name}» está fuera del proyecto`);
      let wrong = '';
      for (let i = 0; i < 2; i++) {
        const r = await call('local', { cwd, mode: 'read', model: task.model, writeMs: 240_000, cite: `${task.instructions}\n${name}`, prompt: P.localWritePrompt({ project, task, name, wrong, request: clip(requestOf(task), 6000), previous: clip([previous, ...done.map(([f, b]) => `${path.basename(f)}:\n${b}`)].filter(Boolean).join('\n\n'), 6000) }) }, ctx);
        const made = new Map([...r.text.matchAll(/^=== (.+?) ===\r?\n([\s\S]*?)\r?\n=== fin ===/gm)].map(([, f, body]) => [f.trim().replaceAll('\\', '/').replace(/^\.\//, ''), body.replace(/^```\w*\r?\n([\s\S]*?)\r?\n```$/, '$1')]));
        const body = made.get(name);
        wrong = body?.trim() ? '' : `no ha escrito «${name}»`;
        if (!wrong && /\.json$/i.test(name)) try { JSON.parse(body); } catch (e) { wrong = `«${name}» no es JSON válido: ${e.message}`; }
        if (!wrong) { done.push([to, body]); break; }
      }
      if (wrong) throw new Error(wrong);
    }
    for (const [to, body] of done) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      if (!`${fs.realpathSync(path.dirname(to))}${path.sep}`.startsWith(root + path.sep) || fs.lstatSync(to, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('la ruta lleva fuera del proyecto');
      fs.writeFileSync(to, `${body.trimEnd()}\n`);
    }
    return { text: `He escrito ${task.files.join(', ')} con la IA local.` };
  }
  async function perform(run, task, project, signal, equip) {
    const pick = await available(task.provider, project);
    if (pick.reason) {
      say(project.id, 'system', `${pick.reason}. «${task.title}» pasa a ${NAMES[pick.id]}.`);
      setTask(run, task, { provider: pick.id, model: pick.id === 'claude' ? 'sonnet' : '', effort: '' });
    }
    // Se leen ahora y no se guardan: si falta alguna, mejor parar que trabajar a medias.
    const names = task.connections ?? [];
    const links = names.length ? (await connections(project.path)).filter((c) => names.includes(c.name) && project.settings.connections.includes(c.name)) : [];
    if (links.length < names.length) throw new Paused(`Faltan conexiones para «${task.title}»: ${names.filter((n) => !links.some((l) => l.name === n)).join(', ')}. Actívalas en Ajustes y reanuda.`);
    setTask(run, task, { status: 'running', subagents: helps(task), error: null, started_at: Date.now(), finished_at: null });
    const write = task.kind === 'write';
    // Si se paró a medias, lo que hizo sigue en la copia y se continúa desde ahí.
    const resumed = write && !!task.base_sha;
    const cwd = placeOf(run, task);
    if (write && task.slot && !(resumed && fs.existsSync(cwd))) await inLine(`git${project.id}`, async () => G.addSlot(project.path, cwd, slotBranch(run, task.slot), resumed ? task.base_sha : await G.git(run.worktree, 'rev-parse', 'HEAD'), run.worktree));
    else if (write) await G.unlock(cwd);
    if (write && !resumed && !task.slot) await G.resetWorktree(cwd, project.path);
    const sha = task.base_sha ?? await G.git(cwd, 'rev-parse', 'HEAD');
    if (write && !resumed) setTask(run, task, { base_sha: sha });
    const all = db.tasks(run.id);
    const previous = all.filter((t) => task.depends_on.includes(t.key)).map((t) => `### ${t.title}\n${clip(t.result, task.depends_on.length > 3 ? 1500 : 2500)}`).join('\n\n');
    const extra = await G.extras(project.path, cwd);
    const opts = { cwd, mode: write ? 'write' : 'read', test: true, open: project.settings.open, model: task.model, effort: task.effort, subagents: !!task.subagents, cite: `${task.instructions}`, web: project.settings.web, readAlso: reading(project.id, extra && project.path, task.slot && run.worktree) };
    const ctx = { project, run, task, role: 'hacer', signal };
    const map = await mapFor(project, cwd, task.files, 5000);
    let gear = {}, watch = null;
    const gate = { looks: 0, tests: 0, rev: null, post: null, passed: null };
    const check = (life) => (write ? finish(run, task, project, cwd, sha, life, gate) : Promise.resolve(null));
    const ask = async (half = resumed && !task.key.startsWith('choque'), notes = task.result) => {
      const digest = board.digest(run.id), aide = await equip(cwd, check);
      watch = aide?.watch ?? null;
      const mates = db.tasks(run.id).filter((t) => t.id !== task.id && t.status === 'running' && t.kind === 'write' && t.who);
      const crew = aide && (write || all.length > 1) && { me: task.who, mates, zone: write ? task.files ?? [] : [], digest, common: task.slot ? run.worktree : null, port: task.slot ? 5310 + SLOTS.indexOf(task.slot) * 10 : null };
      gear = { ...opts, connections: aide ? [...links, aide.def] : links, hook: aide?.hook, model: task.model, effort: task.effort };
      return { ...gear, prompt: P.taskPrompt({ project, run, task, request: requestOf(task), previous, map, crew, files: uploads(project.id), left: extra, aide: !!aide?.local, big: !!aide?.big, pack: task.provider === 'codex' ? packOf(cwd, task) : '', resumed: half && { sha, notes } }) };
    };
    let r;
    const weak = task.provider === 'local';
    try { r = weak && write ? await jot(run, task, project, cwd, previous, ctx) : await call(task.provider, await ask(), ctx); } catch (e) {
      const alt = weak ? (await blockedReason('codex', project) ? 'claude' : 'codex') : other(task.provider);
      if (!(weak || e.busy || e.limit) || signal.aborted || await blockedReason(alt, project)) throw e;
      if (weak && write) await G.resetWorktree(cwd, project.path);
      say(project.id, 'system', `${weak ? `La IA local no ha podido: ${e.message}` : e.limit ? e.message : `${NAMES[task.provider]} está saturado`}. «${task.title}» pasa a ${NAMES[alt]}${write ? ', que sigue donde se quedó' : ''}.`);
      if (write) await G.unlock(cwd);
      setTask(run, task, { provider: alt, model: alt === 'claude' ? (weak ? 'haiku' : 'sonnet') : '', effort: '' });
      r = await call(alt, await ask(write && !weak, task.last ?? task.result), ctx);
    }
    await watch?.close();
    // Si al acabar se le pidió algo más, su resumen es lo primero que dijo.
    if (watch?.summary && watch.summary.trim() !== r.text.trim()) r = { ...r, text: `${watch.summary}\n\n**Al cerrar:** ${r.text}` };
    setTask(run, task, { result: r.text });
    if (write) await G.commitAll(cwd, task.title);
    // Lo normal es que ya esté revisado, con su sesión abierta. Si no ha podido ser, se hace ahora.
    let rev = gate.rev;
    if (write && task.needs_review && !rev?.approved && !rev?.incomplete && gate.looks < 2 && (await G.git(cwd, 'rev-parse', 'HEAD')) !== sha) {
      try {
        const bad = await judge(run, task, project, cwd, sha, signal, gate);
        if (bad && gate.looks < 2) {
          setTask(run, task, { fixed: true });
          const post = gate.post, f = await call(task.provider, { ...gear, model: task.model, effort: task.effort, prompt: P.fixPrompt({ task, issues: gate.rev.issues }) }, { ...ctx, role: 'corregir' });
          setTask(run, task, { result: `${r.text}\n\n**Tras la revisión:** ${f.text}` });
          board.post({ projectId: project.id, runId: run.id, taskId: task.id, author: task.provider, who: task.who ?? NAMES[task.provider], kind: 'respuesta', text: clip(f.text, 1200), replyTo: post });
          // Si sostiene que no hay nada que cambiar, quien revisa lee sus razones.
          await G.commitAll(cwd, `Corrige: ${task.title}`);
          await judge(run, task, project, cwd, sha, signal, gate);
        }
        rev = gate.rev;
      } catch (e) {
        if (signal.aborted) throw e;
        // El trabajo ya está hecho y guardado: se conserva y se avisa.
        await G.resetWorktree(cwd, project.path);
        rev = { ...(gate.rev ?? { approved: false, issues: [], summary: '' }), incomplete: e.message };
      }
    }
    if (task.slot) await gather(run, task, project, cwd, sha, () => ({ ...gear, model: task.model, effort: task.effort }), ctx);
    const touched = write ? (await G.git(cwd, 'diff', '--name-only', sha, 'HEAD')).split('\n').filter(Boolean) : [];
    setTask(run, task, { status: 'done', review: rev, finished_at: Date.now() });
    if (all.length > 1) board.post({ projectId: project.id, runId: run.id, taskId: task.id, author: task.provider, who: task.who ?? NAMES[task.provider], kind: 'hecho', text: `He terminado «${task.title}». ${clip(r.text, 700)}${touched.length && !task.slot ? `\nHe tocado: ${touched.slice(0, 8).join(', ')}${touched.length > 8 ? ` y ${touched.length - 8} más` : ''}` : ''}` });
  }
  /** Junta lo de una copia con lo de las demás. Si han tocado lo mismo, lo arregla quien acaba de escribir. */
  async function gather(run, task, project, cwd, sha, gear, ctx) {
    for (let n = 0; n < 4; n++) {
      const files = await inLine(`git${project.id}`, () => G.fold(run.worktree, cwd, slotBranch(run, task.slot), task.title, sha));
      if (!files.length) return;
      if (n === 3) break;
      board.post({ projectId: project.id, runId: run.id, taskId: task.id, author: task.provider, who: task.who, kind: 'choque', text: `Otra IA y yo hemos cambiado ${files.slice(0, 4).join(', ')}${files.length > 4 ? ` y ${files.length - 4} más` : ''}. Junto las dos versiones.` });
      await call(task.provider, { ...gear(), prompt: P.joinPrompt({ task, files, digest: board.digest(run.id, 2500) }) }, { ...ctx, role: 'juntar' });
      await G.commitAll(cwd, `Une: ${task.title}`);
    }
    throw new Error(`No he podido juntar «${task.title}» con lo que han hecho las demás. Su copia sigue guardada: reanuda para volver a intentarlo.`);
  }
  /** Quita las copias de cada agente. Lo hecho ya está en la común. */
  async function tidy(run, project) {
    for (const s of SLOTS) if (fs.existsSync(slotDir(run, s))) await inLine(`git${project.id}`, () => G.removeWorktree(project.path, { worktree: slotDir(run, s), branch: slotBranch(run, s) }, { force: true })).catch(() => {});
  }

  /** Antes de empezar: si las pruebas ya fallaban, no sirven para saber si algo se ha roto. */
  async function rehearse(run, project, signal) {
    const text = run.proof?.text;
    if (!text || run.proof.cmd || run.proof.off) return;
    const cmd = project.settings.open ? parseProof(text, run.worktree) : null;
    const r = cmd ? await runProof(run.worktree, cmd, signal) : { ok: false };
    if (cmd) await G.resetWorktree(run.worktree, project.path);
    setRun(run, { proof: r.ok ? { text, ...cmd, tries: 0 } : { text, off: true } });
    if (r.ok) board.post({ projectId: project.id, runId: run.id, author: 'system', who: 'LinkAIs', kind: 'pruebas', text: `«${text}» pasa antes de empezar. Lo repetiré al final, sin gastar cuota.` });
    else board.post({ projectId: project.id, runId: run.id, author: 'system', who: 'LinkAIs', kind: 'pruebas', text: `«${text}» no sirve para comprobar este trabajo: ${cmd ? 'ya falla antes de empezar, quizá porque la copia no lleva las dependencias' : 'no es una orden que LinkAIs pueda ejecutar sola'}. La revisión se hace igual.` });
  }
  /** Al acabar: true si está bien o no se puede saber. Si algo se ha roto, encarga el arreglo con el fallo ya resumido. */
  async function prove(run, project, signal) {
    const p = run.proof;
    if (!p?.cmd) return true;
    // Si era una sola y ya han pasado con esto mismo, no hay nada nuevo que probar.
    if (proven.get(run.id) && proven.get(run.id) === await G.git(run.worktree, 'rev-parse', 'HEAD')) return true;
    const r = await runProof(run.worktree, p, signal);
    await G.resetWorktree(run.worktree, project.path);
    const pin = (text) => board.post({ projectId: project.id, runId: run.id, author: 'system', who: 'LinkAIs', kind: 'pruebas', text });
    if (r.ok) { if (p.bad) setRun(run, { proof: { ...p, bad: false } }); pin(`«${p.text}» pasa con todo junto.`); return true; }
    if (p.tries >= 2) { if (!p.bad) { setRun(run, { proof: { ...p, bad: true } }); pin(`«${p.text}» sigue fallando después de dos arreglos.`); } return true; }
    const by = db.tasks(run.id).filter((t) => t.kind === 'write').at(-1), n = p.tries + 1;
    pin(`«${p.text}» falla con todo junto. Lo arregla ${NAMES[by?.provider ?? 'codex']}.`);
    setRun(run, { proof: { ...p, tries: n } });
    db.insert('tasks', { run_id: run.id, key: `arreglo${n}-${run.id}`, title: 'Arreglar lo que falla al juntarlo todo', kind: 'write', provider: by?.provider ?? 'codex', model: by?.model ?? '', effort: by?.model ? 'medium' : '', subagents: false, needs_review: false, depends_on: [], files: [], connections: [], status: 'pending', reason: 'Lo ha detectado LinkAIs al ejecutar las pruebas.',
      instructions: `Antes de empezar este trabajo, «${p.text}» pasaba. Con los cambios de todas juntos, falla. Encuentra la causa y arréglala en el código, sin quitar ni aflojar pruebas salvo que comprueben algo que el trabajo ha cambiado a propósito. Termina cuando «${p.text}» pase.\n\nFallo:\n${gist(r.log)}` });
    return false;
  }

  /** Guarda lo que una tarea llevaba hecho. Devuelve cuántos archivos, o null si no hay nada que guardar. */
  async function keep(run, task) {
    if (task.kind !== 'write' || !task.base_sha) return null;
    if (task.last && task.last !== task.result) setTask(run, task, { result: task.last });
    if (closing) return null; // no da tiempo: los archivos se quedan en la copia y se guardan al seguir
    const cwd = placeOf(run, task);
    await G.commitAll(cwd, `A medias: ${task.title}`);
    const list = await G.git(cwd, 'diff', '--name-only', task.base_sha, 'HEAD');
    return list ? list.split('\n').length : 0;
  }
  const stop = (run) => active.get(run.id)?.abort(new Paused('Lo has parado tú.'));

  async function work(run) {
    let project = db.project(run.project_id);
    const ctl = new AbortController();
    active.set(run.id, ctl);
    let saved = null, n = null, counted = 0, tidied = 0;
    setRun(run, { status: 'running', error: null });
    try {
      const going = new Map(); // tarea -> su trabajo
      let failed = null;
      const start = ({ task, slot }) => {
        const planned = task.provider;
        if (task.slot !== slot && task.kind === 'write') setTask(run, task, { slot });
        going.set(task.id, execute(run, task, project, ctl.signal).catch(async (e) => {
          const soft = e instanceof Paused || ctl.signal.aborted;
          const kept = await keep(run, task).catch(() => null);
          if (kept != null) saved = (saved ?? 0) + kept;
          // El cambio de modelo por saturación vale para ese rato: al reanudar se vuelve al del plan.
          setTask(run, task, { ...(task.planned && task.provider === planned ? task.planned : {}), status: soft ? 'pending' : 'failed', error: soft ? null : e.message });
          failed ??= e; // las demás terminan lo suyo
        }).finally(() => going.delete(task.id)));
      };
      await rehearse(run, project, ctl.signal);
      for (;;) {
        project = db.project(run.project_id);
        const tasks = db.tasks(run.id);
        if (!failed && !going.size && tasks.every((t) => t.status === 'done')) {
          // Mientras se cuenta puede sumarse otro plan: se vuelve a mirar antes de darlo por terminado.
          if (tidied === tasks.length) break;
          if (counted === tasks.length) { await tidy(run, project); tidied = counted; continue; }
          if (!(await prove(run, project, ctl.signal))) continue;
          counted = tasks.length; n = await G.tally(run).catch(() => null);
          continue;
        }
        if (!failed) for (const x of startable(tasks, going, project.settings.parallel)) start(x);
        if (!going.size) throw failed ?? new Error('El plan no puede seguir: hay tareas que se esperan entre sí.');
        // Despierta cuando acaba una o cuando se suman tareas.
        await Promise.race([...going.values(), new Promise((ok) => bells.set(run.id, ok))]);
      }
      // Sin esperas entre la última mirada y esto: un plan que se sume ahora ya va a otro trabajo.
      setRun(run, { status: 'ready' });
      const tasks = db.tasks(run.id);
      const open = tasks.filter((t) => t.review && !t.review.approved).length, broken = run.proof?.bad;
      const self = tasks.filter((t) => t.review?.by === t.provider).length;
      const files = (k, w) => (k ? [`${k} de ${w}`] : []);
      const what = !n ? '' : !n.all ? ' No ha cambiado ningún archivo.' : ` Ha cambiado ${n.all} ${n.all === 1 ? 'archivo' : 'archivos'}: ${[...files(n.code, 'código'), ...files(n.tests, 'pruebas'), ...files(n.rest, 'datos, imágenes o documentos')].join(', ')}.`;
      say(project.id, 'system', `«${run.title}» está terminado.${what}${open ? ` Atención: ${open === 1 ? 'una tarea no tiene' : `${open} tareas no tienen`} el visto bueno de la revisión.` : ''}${broken ? ` Atención: «${run.proof.text}» no pasa.` : ''}${self ? ` Sin revisión cruzada en ${self === 1 ? 'una tarea' : `${self} tareas`}: la revisó la misma IA que la hizo.` : ''}${pushing(project.id) ? ' Compruebo si falta algo para el objetivo.' : project.settings.auto ? '' : ' Mira los cambios y decide si los integras.'}`, { run_id: run.id });
      if (pushing(project.id)) setGoal(project.id, { fails: 0, until: 0 }); else { due.add(run.id); if (!project.settings.auto) tell(project.id, 'Terminado', `«${run.title}» está listo. Mira los cambios y decide si los integras.`); }
    } catch (e) {
      setRun(run, { status: 'paused', error: e.message });
      const kept = saved == null ? '' : saved ? ` El progreso está guardado (${saved} ${saved === 1 ? 'archivo' : 'archivos'}): al reanudar sigue donde estaba.` : ' Aún no había cambios en los archivos. Puedes reanudarlo cuando quieras.';
      say(project.id, 'system', `«${run.title}» está en pausa. ${e.message}${kept}`, { run_id: run.id });
      if (pushing(project.id) && !closing) { if (ctl.signal.aborted || (e instanceof Paused && !e.busy)) { park(project.id, e.message); if (!ctl.signal.aborted) tell(project.id, 'Objetivo en pausa', e.message); } else again(project.id, e); }
      else if (!ctl.signal.aborted) tell(project.id, 'En pausa', `«${run.title}»: ${e.message}`);
    } finally { active.delete(run.id); bells.delete(run.id); changed(run.project_id); soon(run.project_id); }
  }

  const need = (id, ...statuses) => {
    const run = db.run(id);
    if (!run) throw new Error('Ese trabajo no existe.');
    if (!statuses.includes(run.status)) throw new Error('Ese trabajo ya no está en ese estado. Recarga la página.');
    return run;
  };
  async function locked(projectId, fn) {
    if (locks.has(projectId)) throw new Error('Hay otra operación en curso en este proyecto.');
    locks.add(projectId);
    try { return await fn(); } finally { locks.delete(projectId); soon(projectId); }
  }

  function approve(id, { apart } = {}) {
    const run = need(id, 'proposed'), live = openRun(run.project_id);
    // Un solo frente: lo nuevo se suma al trabajo abierto, salvo que se pida aparte.
    if (live && !(apart === true && live.status === 'paused')) return locked(run.project_id, async () => {
      const titles = db.tasks(run.id).map((t) => t.title);
      db.joinRun(run.id, live.id);
      say(run.project_id, 'system', `Añadido a «${live.title}»: ${titles.join(', ')}.`, { run_id: live.id });
      if (live.status === 'paused') void work(live); else bells.get(live.id)?.();
    });
    return locked(run.project_id, async () => {
      const project = db.project(run.project_id);
      const ready = db.get("SELECT * FROM runs WHERE project_id=? AND status='ready' ORDER BY id DESC", project.id);
      if (ready) {
        // Continúa sobre el resultado que aún no se ha integrado.
        db.update('runs', ready.id, { status: 'continued', trouble: null, error: null });
        setRun(run, { branch: ready.branch, base: ready.base, base_sha: ready.base_sha, worktree: ready.worktree });
      } else {
        const branch = `aip/${run.id}-${run.created_at.toString(36)}`;
        const worktree = path.join(home, 'worktrees', `${project.id}-${run.id}`);
        const step = (e) => emit({ type: 'prepare', projectId: project.id, runId: run.id, ...e });
        const loose = project.gitdir ? [] : (await G.git(project.path, 'status', '--porcelain', '--untracked-files=no').catch(() => '')).split('\n').filter(Boolean);
        if (loose.length) say(project.id, 'system', `Tienes ${loose.length === 1 ? 'un archivo con cambios' : `${loose.length} archivos con cambios`} sin guardar en git. Las IAs parten de lo último guardado, así que no los ven, y antes de integrar tendrás que guardarlos.`, { run_id: run.id });
        const { base, sha } = await G.addWorktree(project.path, worktree, branch, step).catch((e) => { step({ phase: 'end' }); throw e; });
        if ((await G.extras(project.path, worktree))?.noRoom) say(project.id, 'system', 'Queda poco espacio en el disco, así que este trabajo no lleva copia de los archivos pesados. Las IAs pueden leerlos en tu carpeta, pero no cambiarlos.');
        setRun(run, { branch, base, base_sha: sha, worktree });
      }
      void work(run);
      emit({ type: 'prepare', projectId: project.id, runId: run.id, phase: 'end' });
    });
  }

  /** Modo «no parar»: vueltas hasta llegar al objetivo o al tope de cuota. */
  const goal = {
    start(projectId, text, attachments = []) {
      if (pushing(projectId)) throw new Error('Ya hay un objetivo en marcha. Páralo antes de poner otro.');
      db.update('projects', projectId, { goal: { text, state: 'on', rounds: 0, fails: 0, still: 0, since: Date.now() } });
      say(projectId, 'user', text, { meta: { goal: true, ...(attachments.length ? { files: attachments } : {}) } });
      soon(projectId);
    },
    stop(projectId) {
      park(projectId, 'Lo has parado tú.');
      if (chatting.get(projectId)?.kind === 'goal') chatting.get(projectId).abort(new Error('Cancelado'));
      const run = db.get("SELECT * FROM runs WHERE project_id=? AND status='running'", projectId);
      if (run) stop(run);
    },
    resume(projectId) {
      if (goalOf(projectId)?.state !== 'paused') throw new Error('No hay ningún objetivo en pausa.');
      setGoal(projectId, { state: 'on', why: null, fails: 0, still: 0, until: 0 });
      soon(projectId);
    },
    clear(projectId) { if (pushing(projectId)) goal.stop(projectId); db.update('projects', projectId, { goal: null }); changed(projectId); },
  };

  return {
    chat, work, normalizePlan, approve, goal, pushing, attached,
    /** Hay una operación de git a medias: cerrar ahora podría dejar el proyecto entre dos versiones. */
    merging: () => locks.size > 0,
    board: (runId) => board.list(runId),
    /** Lo que escribe la persona llega a los agentes en cuanto miran el tablón. */
    write(projectId, text) {
      const run = openRun(projectId);
      if (run?.status !== 'running') throw new Error('Ahora no hay nadie trabajando. Escríbelo en la conversación.');
      board.post({ projectId, runId: run.id, author: 'user', who: 'La persona', kind: 'mensaje', text });
    },
    doing: (runs) => Object.fromEntries(runs.flatMap((r) => r.tasks).filter((t) => doing.has(t.id)).map((t) => [t.id, doing.get(t.id)])),
    busy: (projectId) => { const c = chatting.get(projectId); return { chatting: !!c, stage: c?.stage ?? null, kind: c?.kind ?? null, since: c?.since ?? null }; },
    async improve(projectId, text) {
      const project = db.project(projectId);
      const fast = (await providers.local.models()).at(-1);
      if (!fast) throw new Error('La IA local no está en marcha. Abre Ollama o LM Studio y vuelve a intentarlo.');
      try {
        return (await call('local', { model: fast.id, mode: 'read', writeMs: 90_000, prompt: P.improvePrompt({ project, text }) }, { project, role: 'redactar' })).text;
      } catch (e) {
        throw e.name === 'TimeoutError' ? new Error('La IA local tarda demasiado: puede que el ordenador esté ocupado. Tu texto no ha cambiado.') : e;
      }
    },
    /** Cambia quién hace una tarea mientras el plan está sin aprobar. */
    async assign(taskId, provider) {
      const task = db.get('SELECT * FROM tasks WHERE id=?', taskId);
      if (!task) throw new Error('Esa tarea no existe.');
      const run = need(task.run_id, 'proposed');
      if (provider === 'local' && task.kind === 'write' && !light(task)) throw new Error('La IA local solo puede escribir textos y datos sencillos, no código.');
      const models = await modelsOf(provider, db.project(run.project_id));
      const model = models.find((m) => m.isDefault || m.id === 'sonnet') ?? models[0];
      if (!model) throw new Error(`${NAMES[provider]} no está disponible.`);
      need(task.run_id, 'proposed');
      setTask(run, task, { provider, ...(provider === 'local' ? { connections: [] } : {}), model: model.id, effort: model.efforts.includes(task.effort) ? task.effort : '', reason: 'Lo has asignado tú.' });
    },
    cancelChat: (projectId) => chatting.get(projectId)?.abort(new Error('Cancelado')),
    resume: (id) => {
      const run = need(id, 'paused'), open = db.get("SELECT * FROM runs WHERE project_id=? AND status='running'", run.project_id);
      if (open) throw new Error(`«${open.title}» está en marcha. Páusalo antes: su progreso se guarda.`);
      if (locks.has(run.project_id)) throw new Error('Hay otra operación en curso en este proyecto.');
      void work(run);
    },
    pause: (id) => stop(need(id, 'running')),
    reject: (id) => { const run = need(id, 'proposed'); return locked(run.project_id, async () => setRun(run, { status: 'discarded' })); },
    diff: async (id) => {
      const run = need(id, 'ready', 'paused');
      // Tras un cierre brusco puede haber cambios a medias sin guardar.
      if (run.status === 'paused') await locked(run.project_id, async () => { need(id, 'paused'); await G.unlock(run.worktree); await G.commitAll(run.worktree, `A medias: ${run.title}`); });
      const [stat, files, all] = await Promise.all([G.git(run.worktree, 'diff', '--stat', run.base_sha, 'HEAD'), G.counts(run.worktree, run.base_sha), G.patch(run.worktree, run.base_sha)]);
      // Enorme: las líneas se recortan, pero la lista de archivos va siempre entera.
      return { stat, files, diff: clip(all, 400_000), cut: all.length > 400_000 };
    },
    merge: (id) => {
      const run = need(id, 'ready');
      return locked(run.project_id, () => merge(run));
    },
    solve: (id) => { const run = need(id, 'ready'); return locked(run.project_id, () => solve(run)); },
    discard: (id) => {
      const run = need(id, 'ready', 'paused');
      return locked(run.project_id, async () => {
        const project = db.project(run.project_id);
        await tidy(run, project);
        await G.removeWorktree(project.path, run, { force: true });
        setRun(run, { status: 'discarded' });
        say(project.id, 'system', `«${run.title}» se ha descartado. El proyecto no ha cambiado.`, { run_id: run.id });
      });
    },
    recover,
    shutdown: () => { closing = true; for (const c of [...active.values(), ...chatting.values()]) c.abort(new Paused('La plataforma se ha cerrado.')); },
  };
}
