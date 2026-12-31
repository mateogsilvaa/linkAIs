#!/usr/bin/env node
// LinkAIs en la terminal. Habla con el mismo motor que la ventana: lo que hagas aquí se ve también allí y en el móvil.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.AIP_PORT) || 4317;
const HOME = process.env.AIP_HOME || path.join(os.homedir(), '.aiplatform');
const BASE = `http://127.0.0.1:${PORT}`;
const TTY = !!process.stdout.isTTY;
const COLOR = !process.env.NO_COLOR && (TTY || !!process.env.FORCE_COLOR);

/* ---------- Aspecto ---------- */
const rgb = (r, g, b) => (s) => (COLOR ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[39m` : String(s));
const claude = rgb(236, 90, 52), codex = rgb(77, 124, 255), local = rgb(201, 138, 0), ok = rgb(43, 182, 115), bad = rgb(229, 64, 90), mute = rgb(140, 137, 150);
const bold = (s) => (COLOR ? `\x1b[1m${s}\x1b[22m` : String(s));
const TINT = { claude, codex, local, user: bold, plan: mute, system: mute };
const NAMES = { claude: 'Claude', codex: 'Codex', local: 'IA local', user: 'Tú', system: 'LinkAIs' };
const tint = (who) => TINT[who] ?? ((s) => s);
const columns = () => Math.min(100, Math.max(40, process.stdout.columns || 80));
const plain = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '');
/** Parte un texto en renglones que quepan, sin cortar palabras. */
export function wrap(text, width) {
  return String(text ?? '').replace(/\r/g, '').split('\n').flatMap((line) => {
    const out = [];
    let cur = '';
    for (let word of line.split(' ')) {
      while (word.length > width) { if (cur) { out.push(cur); cur = ''; } out.push(word.slice(0, width)); word = word.slice(width); }
      if (cur && cur.length + 1 + word.length > width) { out.push(cur); cur = word; } else cur += (cur ? ' ' : '') + word;
    }
    out.push(cur);
    return out;
  });
}
// Lo que escriben las IAs no puede mover el cursor ni cambiar la terminal.
const safe = (s) => String(s ?? '').replace(/\x1b(\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(\x07|\x1b\\)|.)?/g, '').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
const md = (s) => safe(s).replace(/\*\*(.+?)\*\*/g, (_, x) => bold(x)).replace(/`([^`\n]+)`/g, (_, x) => local(x));

export function banner() {
  return ['', `  ${claude('▟██▙')}${codex('▄')}     ${bold('Link')}AIs`, `  ${claude('▜█▛')}${codex('▟██▙')}    ${mute('Claude y Codex, en el mismo equipo')}`, `   ${claude('▀')} ${codex('▜██▛')}    ${mute('Escribe lo que quieres. /ayuda para las órdenes.')}`, ''].join('\n');
}
function block(who, text, label = NAMES[who] ?? who) {
  const paint = tint(who);
  return [`${paint('●')} ${paint(bold(label))}`, ...wrap(safe(text), columns() - 4).map((l) => `  ${md(l)}`), ''].join('\n');
}
const STATUS = { pending: '○', running: '◐', done: '●', failed: '✕' };
const RUN = { proposed: 'espera tu visto bueno', running: 'trabajando', paused: 'en pausa', ready: 'listo para revisar', merged: 'integrado', discarded: 'descartado', rejected: 'rechazado', continued: 'continuado' };
export function card(run) {
  const w = columns() - 4;
  const row = (s = '') => `${mute('│')} ${s}${' '.repeat(Math.max(0, w - 2 - plain(s).length))} ${mute('│')}`;
  const fit = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const rows = [mute(`╭${'─'.repeat(w)}╮`), row(bold(fit(safe(run.title), w - 2))), row(mute(RUN[run.status] ?? run.status)), row()];
  run.tasks.forEach((t, i) => {
    const mark = t.status === 'done' ? ok(STATUS.done) : t.status === 'failed' ? bad(STATUS.failed) : tint(t.provider)(STATUS[t.status] ?? '○');
    const who = safe(t.who || NAMES[t.provider]);
    rows.push(row(`${mark} ${String(i + 1).padStart(2)}. ${fit(safe(t.title), w - 12 - who.length)}  ${tint(t.provider)(who)}`));
  });
  if (run.error && run.status === 'paused') rows.push(row(), ...wrap(safe(run.error), w - 2).map((l) => row(bad(l))));
  const hint = { proposed: '/aprobar   /rechazar   /pasar 2 claude', running: '/pausar   /decir mensaje al equipo', paused: '/seguir   /cambios   /descartar', ready: '/cambios   /integrar   /descartar' }[run.status];
  if (hint) rows.push(row(), row(mute(fit(hint, w - 2))));
  rows.push(mute(`╰${'─'.repeat(w)}╯`));
  return `${rows.join('\n')}\n`;
}

/** ¿Es el mismo sitio? En Mac y Linux se llega a menudo a una carpeta a través de un enlace. */
function same(a, b) {
  const real = (p) => { try { return fs.realpathSync.native(p).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
  return real(a) === real(b);
}

/* ---------- Motor ---------- */
async function api(method, url, body) {
  const r = await fetch(BASE + url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error ?? `Error ${r.status}`);
  return data;
}
const alive = () => api('GET', '/api/app').then((a) => a.app === 'LinkAIs', () => false);
/** Si la ventana no está abierta, el motor se arranca aquí. */
async function engine() {
  if (await alive()) return null;
  fs.mkdirSync(HOME, { recursive: true });
  const log = fs.openSync(path.join(HOME, 'app.log'), 'a');
  const child = spawn(process.execPath, [path.join(ROOT, 'src', 'server.js')], { cwd: ROOT, detached: true, stdio: ['ignore', log, log], windowsHide: true });
  child.unref();
  for (let i = 0; i < 100; i++) {
    if (await alive()) return child;
    await new Promise((ok) => setTimeout(ok, 250));
  }
  throw new Error(`El motor no arranca. Mira ${path.join(HOME, 'app.log')}`);
}

/* ---------- Pantalla y órdenes ---------- */
export const COMMANDS = [
  ['/aprobar', 'Empieza el plan propuesto'], ['/rechazar', 'Descarta el plan'], ['/pasar', 'Da una tarea a otra IA: /pasar 2 claude'],
  ['/tareas', 'Enseña el trabajo y en qué va'], ['/tablon', 'Lo que se han dicho las IAs'], ['/decir', 'Escribe en el tablón'],
  ['/pausar', 'Para y guarda'], ['/seguir', 'Reanuda'], ['/cambios', 'Qué ha cambiado; «/cambios todo» con las líneas'],
  ['/integrar', 'Pasa los cambios a tu proyecto'], ['/juntar', 'Que las IAs resuelvan un choque'], ['/descartar', 'Borra el trabajo'],
  ['/objetivo', 'No parar hasta conseguirlo: /objetivo texto | parar'], ['/auto', 'Aprobar todo solo: /auto si | no'], ['/cancelar', 'Corta la respuesta en curso'],
  ['/cuota', 'Cuánto queda de cada plan'], ['/proyectos', 'Tus proyectos'], ['/proyecto', 'Cambia de proyecto: /proyecto 2'],
  ['/nuevo', 'Añade una carpeta: /nuevo C:\\ruta'], ['/ayuda', 'Esta lista'], ['/salir', 'Cierra la terminal'],
];

async function main(argv) {
  let started = await engine();
  let project = null, seen = 0, posts = 0, shown = '', doing = '', closed = false, rl, spin = 0;
  const activity = new Map();

  const prompt = () => {
    if (!rl || closed || !TTY) return;
    const name = project ? project.name : 'sin proyecto';
    const state = doing ? `${mute('⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[spin % 10])} ${mute(doing.slice(0, Math.max(10, columns() - name.length - 12)))}\n` : '';
    rl.setPrompt(`${state}${mute(name)} ${claude('❯')}${codex('❯')} `);
    rl.prompt(true);
  };
  let drawn = 0;
  /** Borra la línea de escribir, pone el texto encima y la vuelve a dibujar. */
  const erase = () => { if (!TTY || !rl) return; if (drawn) readline.moveCursor(process.stdout, 0, -drawn); readline.cursorTo(process.stdout, 0); readline.clearScreenDown(process.stdout); };
  const out = (text) => { erase(); process.stdout.write(`${COLOR ? text : plain(text)}\n`); redraw(); };
  const redraw = () => { drawn = TTY && doing ? 1 : 0; prompt(); };
  const status = (text) => { if (!TTY || !rl) return; erase(); doing = text; redraw(); };

  const state = () => api('GET', `/api/projects/${project.id}`);
  const openRun = (s) => s.runs.find((r) => ['proposed', 'running', 'paused', 'ready'].includes(r.status));
  const signature = (run) => (run ? `${run.id}:${run.status}:${run.tasks.map((t) => `${t.status}${t.provider}`).join()}` : '');

  let refreshing = null, again = false;
  function refresh() {
    if (refreshing) { again = true; return refreshing; }
    refreshing = (async () => {
      do {
        again = false;
        if (!project) break;
        const s = await state();
        for (const m of s.messages.filter((x) => x.id > seen)) {
          seen = m.id;
          if (m.author !== 'plan') out(m.author === 'user' ? `${mute('›')} ${bold(wrap(safe(m.text), columns() - 4).join('\n  '))}\n` : block(m.author, m.text));
        }
        const run = openRun(s) ?? s.runs[0];
        for (const p of (run?.board ?? []).filter((x) => x.id > posts)) {
          posts = p.id;
          out(`  ${mute('tablón')} ${tint(p.author)(bold(safe(p.author === 'user' ? 'Tú' : p.who)))} ${wrap(safe(p.text), columns() - 24).join('\n         ')}`);
        }
        const sig = signature(run);
        if (sig !== shown) { const first = !shown; shown = sig; if (run && (!first || openRun(s))) out(card(run)); }
        const busy = s.chatting ? (s.stage ? `${s.stage}…` : 'pensando…') : run?.status === 'running' ? [...activity.values()].at(-1) ?? 'trabajando…' : '';
        status(busy);
      } while (again);
    })().catch((e) => out(bad(e.message))).finally(() => { refreshing = null; });
    return refreshing;
  }

  async function open(p) {
    project = p;
    activity.clear(); doing = ''; shown = '';
    const s = await state();
    seen = s.messages.at(-1)?.id ?? 0;
    const run = openRun(s);
    posts = Math.max(0, ...(run?.board ?? s.runs[0]?.board ?? []).map((x) => x.id));
    out(`${mute('Proyecto')} ${bold(safe(p.name))} ${mute(safe(p.path))}`);
    for (const m of s.messages.filter((x) => x.author !== 'plan').slice(-3)) out(m.author === 'user' ? `${mute('›')} ${safe(m.text)}\n` : block(m.author, m.text));
    shown = signature(run);
    if (run) out(card(run));
  }
  // De una ruta larga lo que distingue es el final.
  const short = (where, n) => (where.length > Math.max(20, n) ? `…${where.slice(1 - Math.max(20, n))}` : where);
  const projects = () => api('GET', '/api/projects');
  const list = async () => {
    const all = await projects();
    out(all.length ? all.map((p, i) => `  ${i + 1}. ${p.id === project?.id ? bold(safe(p.name)) : safe(p.name)}  ${mute(short(safe(p.path), columns() - p.name.length - 34))}${p.status ? `  ${codex(RUN[p.status])}` : ''}`).join('\n') : mute('  Aún no hay proyectos. Añade uno con /nuevo C:\\ruta\\de\\la\\carpeta'));
  };
  async function add(dir) {
    const full = path.resolve(dir.replace(/^(["'])(.*)\1$/, '$2') || process.cwd());
    const { id } = await api('POST', '/api/projects', { name: path.basename(full).slice(0, 80) || 'Proyecto', path: full });
    await open((await projects()).find((p) => p.id === id));
  }
  const ask = (q) => new Promise((ok) => { answering = ok; out(`${q} ${mute('(s/n)')}`); });
  let answering = null;

  async function job(...states) {
    if (!project) throw new Error('Elige antes un proyecto con /proyecto.');
    const s = await state();
    const run = s.runs.find((r) => states.includes(r.status));
    if (!run) throw new Error(`No hay ningún trabajo que ${states.includes('proposed') ? 'aprobar' : 'valga para eso'} ahora mismo.`);
    return { s, run };
  }
  const act = async (name, ...states) => { const { run } = await job(...states); await api('POST', `/api/runs/${run.id}/${name}`, {}); };

  const orders = {
    ayuda: () => out(`${COMMANDS.map(([c, d]) => `  ${codex(c.padEnd(12))}${mute(d)}`).join('\n')}\n`),
    proyectos: list,
    proyecto: async (arg) => {
      const all = await projects();
      const p = all[Number(arg) - 1] ?? all.find((x) => x.name.toLowerCase() === arg.toLowerCase());
      if (!p) return list();
      await open(p);
    },
    nuevo: add,
    aprobar: () => act('approve', 'proposed'),
    rechazar: () => act('reject', 'proposed'),
    pausar: () => act('pause', 'running'),
    seguir: () => act('resume', 'paused'),
    juntar: () => act('solve', 'ready'),
    pasar: async (arg) => {
      const [n, who] = arg.toLowerCase().split(/\s+/);
      const provider = { claude: 'claude', codex: 'codex', local: 'local' }[who];
      const { run } = await job('proposed', 'running', 'paused');
      const task = run.tasks[Number(n) - 1];
      if (!task || !provider) throw new Error('Escribe así: /pasar 2 claude');
      await api('POST', `/api/tasks/${task.id}/assign`, { provider });
    },
    tareas: async () => { const { run } = await job('proposed', 'running', 'paused', 'ready', 'merged'); out(card(run)); },
    tablon: async () => {
      const { run } = await job('proposed', 'running', 'paused', 'ready', 'merged');
      out(run.board.length ? run.board.map((p) => block(p.author, p.text, p.author === 'user' ? 'Tú' : p.who)).join('\n') : mute('  El tablón está vacío.'));
    },
    decir: async (arg) => { if (!arg) throw new Error('Escribe así: /decir que no toquen el menú'); await job('running'); await api('POST', `/api/projects/${project.id}/board`, { text: arg }); },
    cambios: async (arg) => {
      const { run } = await job('ready', 'paused');
      const d = await api('GET', `/api/runs/${run.id}/diff`);
      out(safe(d.stat) || mute('  Sin cambios.'));
      if (arg === 'todo') out(safe(d.diff).split('\n').map((l) => (l.startsWith('+') ? ok(l) : l.startsWith('-') ? bad(l) : l.startsWith('@@') ? codex(l) : l)).join('\n'));
    },
    integrar: async () => { const { run } = await job('ready'); if (await ask(`¿Pasar «${safe(run.title)}» a tu proyecto?`)) { await api('POST', `/api/runs/${run.id}/merge`, {}); out(ok('✓ Integrado.')); } },
    descartar: async () => { const { run } = await job('ready', 'paused'); if (await ask(`¿Borrar «${safe(run.title)}»? No se puede recuperar.`)) await api('POST', `/api/runs/${run.id}/discard`, {}); },
    objetivo: async (arg) => {
      if (!project) throw new Error('Elige antes un proyecto con /proyecto.');
      if (!arg) throw new Error('Escribe así: /objetivo que la tienda acepte cupones  ·  /objetivo parar');
      const how = { parar: 'stop', seguir: 'resume', quitar: 'clear' }[arg];
      await api('POST', `/api/projects/${project.id}/goal`, how ? { do: how } : { text: arg });
      out(ok(how ? '✓ Hecho.' : '✓ Objetivo en marcha. No parará hasta conseguirlo o llegar a tu tope.'));
    },
    auto: async (arg) => {
      if (!project) throw new Error('Elige antes un proyecto con /proyecto.');
      const on = /^s/i.test(arg);
      await api('POST', `/api/projects/${project.id}/auto`, { on });
      out(on ? local('Aprobar todo solo: activado. Los planes empiezan y se integran sin preguntarte.') : mute('Aprobar todo solo: apagado.'));
    },
    cancelar: async () => { if (project) await api('POST', `/api/projects/${project.id}/cancel`, {}); },
    cuota: async () => {
      const q = await api('GET', `/api/quota${project ? `?project=${project.id}` : ''}`);
      out(['claude', 'codex'].map((id) => {
        const x = q[id];
        const rows = (x.windows ?? []).map((w) => {
          const used = Math.round(w.pct), n = Math.round(used / 5);
          return `    ${mute(w.label.padEnd(8))} ${tint(id)('█'.repeat(Math.min(20, n)))}${mute('░'.repeat(Math.max(0, 20 - n)))} ${String(100 - used).padStart(3)} % libre  ${mute(`tope ${x.limits?.[w.id] ?? 100} %`)}`;
        });
        return [`  ${tint(id)(bold(NAMES[id]))}`, ...(rows.length ? rows : [`    ${mute(safe(x.error ?? 'Sin datos'))}`])].join('\n');
      }).join('\n'));
    },
    salir: () => { closed = true; rl.close(); },
  };

  async function run(line) {
    const text = line.trim();
    if (answering) { const done = answering; answering = null; done(/^s/i.test(text)); return; }
    if (!text) return redraw();
    try {
      if (text.startsWith('/')) {
        const [name, ...rest] = text.slice(1).split(' ');
        const order = orders[name.toLowerCase().replace('á', 'a').replace('ó', 'o')];
        if (!order) throw new Error(`No conozco /${name}. Mira /ayuda.`);
        await order(rest.join(' ').trim());
      } else {
        if (!project) throw new Error('Elige antes un proyecto: /proyectos o /nuevo.');
        await api('POST', `/api/projects/${project.id}/messages`, { text });
      }
    } catch (e) { out(bad(e.message)); }
    if (!closed) { await refresh(); redraw(); }
  }

  process.stdout.write(`${banner()}\n`);
  rl = readline.createInterface({ input: process.stdin, output: TTY ? process.stdout : undefined, terminal: TTY && !!process.stdin.isTTY,
    completer: (l) => { const hits = COMMANDS.map((c) => c[0]).filter((c) => c.startsWith(l)); return [l.startsWith('/') ? hits : [], l]; } });
  // Las respuestas a una pregunta no esperan a la orden que la hizo.
  let queue = Promise.resolve();
  const ready = (async () => {
    const all = await projects();
    const here = all.find((p) => same(p.path, process.cwd()));
    if (here) await open(here);
    else if (all.length) { await list(); out(mute(`  /proyecto 1 para elegir, o /nuevo para añadir esta carpeta.`)); }
    else await list();
  })();
  queue = ready.catch((e) => out(bad(e.message)));
  // Un texto pegado llega renglón a renglón, todo de golpe: es un solo mensaje, no diez.
  let pasted = [], pasting;
  const send = (line) => { queue = queue.then(() => run(line)); };
  const flush = () => { clearTimeout(pasting); if (pasted.length) send(pasted.splice(0).join('\n')); };
  rl.on('line', (line) => {
    drawn = 0;
    if (answering) return run(line);
    if (!rl.terminal || (!pasted.length && line.startsWith('/'))) return send(line);
    pasted.push(line);
    clearTimeout(pasting); pasting = setTimeout(flush, 40);
  });
  rl.on('SIGINT', () => { closed = true; rl.close(); });

  // Avisos en directo del motor.
  const stop = new AbortController();
  (async () => {
    while (!closed) {
      try {
        const res = await fetch(`${BASE}/api/events`, { signal: stop.signal });
        let buffer = '';
        for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
          buffer += chunk;
          const parts = buffer.split('\n\n');
          buffer = parts.pop();
          for (const part of parts) {
            if (!part.startsWith('data: ')) continue;
            const e = JSON.parse(part.slice(6));
            if (e.projectId && e.projectId !== project?.id) continue;
            if (e.type === 'activity') { activity.set(e.taskId, safe(`${NAMES[e.provider]}: ${e.text}`).replace(/\s+/g, ' ')); spin++; status(activity.get(e.taskId)); }
            else if (e.type === 'changed') refresh();
          }
        }
      } catch { /* se reintenta */ }
      if (!closed) await new Promise((ok) => setTimeout(ok, 1500));
      // Si la ventana que lo abrió se ha cerrado, el motor vuelve a arrancar aquí.
      if (!closed) started = await engine().catch(() => null) ?? started;
    }
  })();

  if (argv.length) queue = queue.then(() => run(argv.join(' ')));
  rl.on('close', async () => {
    flush();
    await queue;
    closed = true;
    stop.abort();
    erase();
    // El motor que arranqué se apaga, salvo que quede trabajo en marcha.
    if (started) {
      await new Promise((ok) => setTimeout(ok, 400));
      // Si la ventana o el móvil lo están usando, se queda encendido.
      const others = await api('GET', '/api/app').then((a) => a.screens > 0, () => false);
      const working = await projects().then((all) => all.some((p) => p.status === 'running'), () => false);
      if (others) { /* lo apaga quien lo esté usando */ }
      else if (working) process.stdout.write(mute('\n  Las IAs siguen trabajando. Vuelve con «linkais» para verlo.\n'));
      else if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(started.pid)], { stdio: 'ignore', windowsHide: true });
      else try { process.kill(-started.pid); } catch { /* ya no estaba */ }
    }
    process.stdout.write('\n');
    process.exit(0);
  });
}

if (process.argv[1] && same(process.argv[1], fileURLToPath(import.meta.url))) {
  if (process.argv.includes('--ayuda') || process.argv.includes('--help')) console.log(`${banner()}\n  linkais                 abre la terminal en tu carpeta\n  linkais "añade cupones"  la abre y pide eso\n\n${COMMANDS.map(([c, d]) => `  ${c.padEnd(12)}${d}`).join('\n')}`);
  else main(process.argv.slice(2)).catch((e) => { console.error(bad(e.message)); process.exit(1); });
}
