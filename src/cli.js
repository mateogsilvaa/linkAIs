#!/usr/bin/env node
// LinkAIs en la terminal. Habla con el mismo motor que la ventana: lo que hagas aquí se ve también allí y en el móvil.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { bad, bold, claude, codex, drawDrops, Editor, fit, good, line, local, logo, md, mute, NAMES, pad, plain, safe, Screen, setColor, tint, width, wrap } from './term.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = process.env.AIP_HOME || path.join(os.homedir(), '.aiplatform');

export const COMMANDS = [
  ['/aprobar', 'Empieza el plan propuesto'], ['/rechazar', 'Descarta el plan'], ['/pasar', 'Da una tarea a otra IA', '2 claude'],
  ['/cambios', 'Qué ha cambiado; con «todo», línea a línea'], ['/integrar', 'Pasa los cambios a tu proyecto'], ['/juntar', 'Que las IAs resuelvan un choque'], ['/descartar', 'Borra el trabajo'],
  ['/pausar', 'Para y guarda'], ['/seguir', 'Reanuda'], ['/tareas', 'El trabajo, tarea a tarea'], ['/tablon', 'Lo que se dicen las IAs'], ['/decir', 'Escribe a las que están trabajando', 'texto', true],
  ['/objetivo', 'No parar hasta conseguirlo', 'texto | parar | seguir', true], ['/auto', 'Aprobar todo solo', 'si | no'], ['/cancelar', 'Corta la respuesta en curso'],
  ['/cuota', 'Cuánto queda de cada plan'], ['/proyecto', 'Cambia de proyecto'], ['/nuevo', 'Añade una carpeta', 'ruta'], ['/mascota', 'Tu huevo o tu mascota'],
  ['/ayuda', 'Órdenes y teclas'], ['/salir', 'Cierra la terminal'],
];
const KEYS = [['Enter', 'Envía o elige'], ['Alt+Enter', 'Otro renglón'], ['↑ ↓', 'Mueve la elección, o recupera lo que escribiste'], ['Esc', 'Cierra el menú o corta la respuesta'], ['Ctrl+C', 'Borra lo escrito; dos veces, sale']];
const RUN = { proposed: 'espera tu visto bueno', running: 'trabajando', paused: 'en pausa', ready: 'listo para revisar', merged: 'integrado', discarded: 'descartado', continued: 'continuado' };
const STAGE = { buscar: 'Leyendo el proyecto', opinar: 'Pidiendo la opinión de la otra IA', cerrar: 'Cerrando el plan' };
// Con la barra sola, solo salen las que valen ahora.
const WHEN = { '/aprobar': ['proposed'], '/rechazar': ['proposed'], '/pasar': ['proposed'], '/cambios': ['ready', 'paused'], '/integrar': ['ready'], '/juntar': ['ready'], '/descartar': ['ready', 'paused'], '/pausar': ['running'], '/decir': ['running'], '/seguir': ['paused'], '/tareas': ['proposed', 'running', 'paused', 'ready'], '/tablon': ['running', 'paused', 'ready'] };
const OPEN = ['proposed', 'running', 'paused', 'ready'];
const SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
const time = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`; };

/* ---------- Bloques ---------- */
const barred = (who, text, n) => wrap(text, n - 2).map((l) => `${tint(who === 'user' ? 'system' : who)('▎')} ${l}`).join('\n');
export const message = (who, text, n, label = NAMES[who] ?? who) => (who === 'user' ? `${bold('❯')} ${wrap(safe(text), n - 2).map(bold).join('\n  ')}\n` : who === 'system' ? `${wrap(md(text), n - 2).map((l) => `${mute('·')} ${mute(plain(l))}`).join('\n')}\n` : `${tint(who)(`▎ ${bold(label)}`)}\n${barred(who, md(text), n)}\n`);
const mark = (t, tick = 0) => (t.status === 'done' ? good('✓') : t.status === 'failed' ? bad('✕') : t.status === 'running' ? tint(t.provider)(SPIN[tick % 10]) : mute('○'));
/** Una tarea en un renglón: estado, título, quién y, si trabaja, en qué anda. */
function taskLine(t, i, n, { tick, doing, now, why } = {}) {
  const who = safe(t.who || NAMES[t.provider]), side = t.status === 'running' && t.started_at ? time(now - t.started_at) : '';
  const room = n - 6 - 10 - width(side) - 1, title = fit(safe(t.title), Math.max(8, room));
  const left = `  ${mark(t, tick)} ${pad(tint(t.provider)(fit(who, 9)), 9)} ${t.status === 'pending' ? mute(title) : title}`;
  const rows = [side ? `${pad(left, n - width(side))}${mute(side)}` : left];
  if (doing) rows.push(`    ${pad('', 9)} ${mute(fit(doing, Math.max(8, n - 15)))}`);
  if (why) rows.push(...wrap([t.model, t.effort && `esfuerzo ${t.effort}`, t.reason].filter(Boolean).map((x) => safe(x).replace(/\s+/g, ' ')).join(' · '), Math.max(8, n - 4)).slice(0, 3).map((l) => `    ${mute(l)}`));
  return rows;
}
export function card(run, n = 80, opts = {}) {
  const done = run.tasks.filter((t) => t.status === 'done').length, all = run.tasks.length;
  const w = Math.min(16, Math.max(6, n - 60)), k = all ? Math.round(done / all * w) : 0;
  const bar = ['running', 'paused'].includes(run.status) ? `  ${good('━'.repeat(k))}${line('━'.repeat(w - k))} ${mute(`${done} de ${all}`)}` : '';
  const state = { proposed: local, ready: good, paused: bad }[run.status] ?? mute, tag = RUN[run.status] ?? run.status;
  const head = `${bold(fit(safe(run.title), Math.max(10, n - tag.length - (bar ? w + 14 : 0) - 4)))}  ${state(tag)}${bar}`;
  const rows = [head];
  if (run.summary && run.status === 'proposed') rows.push(...wrap(safe(run.summary), n).slice(0, 3).map(mute));
  rows.push(...run.tasks.flatMap((t, i) => taskLine(t, i, n, { ...opts, doing: t.status === 'running' ? opts.activity?.get(t.id) : null })));
  if (run.error && ['paused', 'ready'].includes(run.status)) rows.push(...wrap(safe(run.error), n - 2).slice(0, 4).map((l) => `  ${bad(l)}`));
  return rows;
}
/** El resumen de un cambio, archivo a archivo, y si se pide, sus líneas. */
export function changes(diff, n, full, all) {
  const files = [];
  for (const l of safe(diff).split('\n')) {
    if (l.startsWith('diff --git ')) files.push({ name: l.replace(/^diff --git a\/.* b\//, ''), add: 0, del: 0, rows: [], body: false });
    const f = files.at(-1);
    if (!f) continue;
    if (l.startsWith('@@')) { f.body = true; f.rows.push(codex(fit(l, n))); } else if (f.body && l.startsWith('+')) { f.add++; f.rows.push(good(fit(l, n))); } else if (f.body && l.startsWith('-')) { f.del++; f.rows.push(bad(fit(l, n))); } else if (f.body) f.rows.push(mute(fit(l, n)));
  }
  // Si el cambio es enorme llega recortado: la lista y los totales salen de lo que cuenta git.
  const missing = (all ?? []).filter((x) => !files.some((f) => safe(x.name) === f.name));
  for (const x of all ?? []) { const f = files.find((y) => y.name === safe(x.name)); if (f) Object.assign(f, { add: x.add, del: x.del }); else files.push({ name: safe(x.name), add: x.add, del: x.del, rows: [mute('  No cabe aquí')] }); }
  const add = files.reduce((s, f) => s + f.add, 0), del = files.reduce((s, f) => s + f.del, 0);
  const row = (f) => `  ${pad(good(`+${f.add}`), 6)}${pad(bad(`−${f.del}`), 6)} ${fit(f.name, n - 16)}`;
  return [...(full ? files.flatMap((f) => [row(f), ...f.rows, '']) : files.map(row)), files.length ? `  ${mute(`${files.length} ${files.length === 1 ? 'archivo' : 'archivos'}, +${add} −${del}`)}` : mute('  Sin cambios.'), ...(full && missing.length ? [bad(`  Es tan grande que no caben todas las líneas: ${missing.length === 1 ? 'falta 1 archivo' : `faltan ${missing.length} archivos`}. Ábrelos en la copia de trabajo.`)] : [])].join('\n');
}

/** ¿Es el mismo sitio? En Mac y Linux se llega a menudo a una carpeta a través de un enlace. */
function same(a, b) {
  const real = (p) => { try { return fs.realpathSync.native(p).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
  return real(a) === real(b);
}

/** Arranca el motor si no hay ninguno. Devuelve el que ha arrancado, o null. */
async function wake(alive) {
  if (await alive()) return null;
  fs.mkdirSync(HOME, { recursive: true });
  const log = fs.openSync(path.join(HOME, 'app.log'), 'a');
  const child = spawn(process.execPath, [path.join(ROOT, 'src', 'server.js')], { cwd: ROOT, detached: true, stdio: ['ignore', log, log], windowsHide: true });
  fs.closeSync(log);
  child.on('error', () => {});
  child.unref();
  for (let i = 0; i < 100; i++) {
    if (await alive()) return child;
    await new Promise((ok) => setTimeout(ok, 250));
  }
  throw new Error(`El motor no arranca. Mira ${path.join(HOME, 'app.log')}`);
}

/** La ventana sin LinkAIs.exe: el panel en Edge o Chrome como aplicación, o en tu navegador. */
async function openPanel(port = Number(process.env.AIP_PORT) || 4317) {
  const url = `http://localhost:${port}`;
  await wake(() => fetch(`${url}/api/app`).then((r) => r.json()).then((a) => a.app === 'LinkAIs').catch(() => false));
  const { env } = process, edge = ['Microsoft', 'Edge', 'Application', 'msedge.exe'], chrome = ['Google', 'Chrome', 'Application', 'chrome.exe'];
  const app = [edge, chrome].flatMap((p) => [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, ...p))).find((p) => fs.existsSync(p));
  const [cmd, args] = process.platform === 'win32' ? app ? [app, [`--app=${url}`]] : ['explorer.exe', [url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  await new Promise((ok, no) => { const c = spawn(cmd, args, { detached: true, stdio: 'ignore' }); c.once('error', no); c.once('spawn', () => { c.unref(); ok(); }); });
}

export async function terminal({ argv = [], port = Number(process.env.AIP_PORT) || 4317, input = process.stdin, output = process.stdout, cwd = process.cwd() } = {}) {
  const BASE = `http://127.0.0.1:${port}`, LIVE = !!output.isTTY && !!input.isTTY;
  setColor(!process.env.NO_COLOR && (!!output.isTTY || !!process.env.FORCE_COLOR));

  /* ---------- Motor ---------- */
  async function api(method, url, body) {
    let r;
    try { r = await fetch(BASE + url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) }); } catch { throw Object.assign(new Error('No hay conexión con LinkAIs. La recupero en un momento.'), { away: true }); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.error ?? `Error ${r.status}`);
    return data;
  }
  const alive = () => api('GET', '/api/app').then((a) => a.app === 'LinkAIs', () => false);
  /** Si la ventana no está abierta, el motor se arranca aquí. */
  const engine = () => wake(alive);

  /* ---------- Estado ---------- */
  const mine = randomUUID(), screen = new Screen(output), ed = new Editor(), activity = new Map();
  let started = null, project = null, data = null, quota = null, all = [];
  let seen = 0, posts = 0, shown = '', closed = false, tick = 0, note = '', leaving = 0, waiting = '';
  const sent = []; // lo que ya se ha pintado al enviarlo, para no repetirlo cuando vuelva del motor
  let menu = null; // lo que se elige con flechas: { title, items: [{ label, hint, run }], at }
  let hint = 0; // elegida en la lista de órdenes
  let slashOff = false, answering = null, finish;
  let ready = null, opening = true;
  const over = new Promise((ok) => { finish = ok; });
  const cols = () => Math.min(110, LIVE ? screen.cols : Math.max(40, (output.columns || 80) - 1));
  const current = () => data?.runs.find((r) => OPEN.includes(r.status));
  const chatting = () => !!data?.chatting;

  /* ---------- Lo que se ve abajo ---------- */
  const commands = () => { const m = !slashOff && ed.text.match(/^\/(\S*)$/); return m ? COMMANDS.filter(([c]) => c.startsWith(`/${m[1].toLowerCase()}`) && (m[1] || !WHEN[c] || WHEN[c].includes(current()?.status))) : []; };
  /** Lo que toca decidir ahora. Sale solo; no hay que recordar ninguna orden. */
  function choices() {
    const r = current();
    if (!r || chatting()) return null;
    const act = (label, order, hint2) => ({ label, hint: hint2, run: () => orders[order]('') });
    const items = { proposed: [act('Empezar', 'aprobar', 'Trabajan en una copia; tu carpeta no cambia'), act('Cambiar quién hace algo', 'pasar'), act('Descartar el plan', 'rechazar')],
      ready: [act('Ver los cambios', 'cambios'), r.trouble === 'choque' ? act('Que las IAs junten las dos versiones', 'juntar') : act('Pasarlos a mi proyecto', 'integrar'), act('Descartarlos', 'descartar')],
      paused: [act('Seguir', 'seguir', 'Continúa donde estaba'), act('Ver lo que lleva', 'cambios'), act('Descartarlo', 'descartar')] }[r.status];
    return items && { key: `${r.id}${r.status}${r.trouble ?? ''}`, items };
  }
  let auto = { key: '', at: 0 };
  function options() {
    if (menu) return menu;
    const c = choices();
    if (!c) return null;
    if (auto.key !== c.key) auto = { key: c.key, at: 0 };
    auto.items = c.items;
    return auto;
  }
  function draw(above) {
    if (closed) return;
    if (!LIVE) { if (above !== undefined) output.write(`${above}\n`); return; }
    const n = cols(), rows = [], now = Date.now(), run = current();
    if (run && !menu) rows.push(...card(run, n, { tick, activity, now }), '');
    if (chatting()) {
      const who = activity.get('chat'), what = data.stage ? STAGE[data.stage] ?? 'Pensando' : 'Pensando';
      rows.push(`${claude(SPIN[tick % 10])} ${fit(who ?? what, n - 26)}  ${mute(`${data.since ? time(now - data.since) : ''}  Esc para cortar`)}`, '');
    }
    const list = commands(), opt = !ed.text || menu ? options() : null;
    if (opt) {
      if (opt.title) rows.push(bold(fit(opt.title, n)));
      const size = Math.max(3, Math.min(9, screen.rows - 12)), from = Math.max(0, Math.min(opt.at - size + 1, opt.items.length - size));
      opt.items.slice(from, from + size).forEach((it, i) => {
        const on = from + i === opt.at, label = fit(it.label, n - 4), room = n - 6 - width(label);
        rows.push(`${on ? codex('❯') : ' '} ${on ? bold(label) : label}${it.hint && room > 8 ? `  ${mute(fit(it.hint, room))}` : ''}`);
      });
      if (opt.items.length > size) rows.push(mute(`  ${opt.at + 1} de ${opt.items.length}`));
      rows.push('');
    }
    // La caja de escribir
    const w = n - 6, lay = ed.layout(w), top = Math.max(0, Math.min(lay.row - 7, lay.rows.length - 8));
    const view = lay.rows.slice(top, top + 8);
    rows.push(line(`╭${'─'.repeat(n - 2)}╮`));
    const first = rows.length;
    const ghost = menu ? '' : opt ? 'Elige arriba, o escribe para pedir otra cosa' : project ? run?.status === 'running' ? 'Pide algo más, o /decir para hablar con las que trabajan' : 'Pide lo que quieras' : opening ? 'Abriendo…' : 'Escribe /proyecto o /nuevo';
    view.forEach((l, i) => rows.push(`${line('│')} ${i || top ? ' ' : claude('❯')} ${ed.text ? pad(l, w) : pad(mute(fit(ghost, w)), w)} ${line('│')}`));
    rows.push(line(`╰${'─'.repeat(n - 2)}╯`));
    const cur = { row: first + lay.row - top, col: 4 + lay.col };
    if (list.length) {
      hint = Math.min(hint, list.length - 1);
      const size = Math.max(3, Math.min(8, screen.rows - rows.length - 3)), from = Math.max(0, Math.min(hint - size + 1, list.length - size));
      list.slice(from, from + size).forEach(([c, d, arg], i) => { const on = from + i === hint; rows.push(`  ${on ? codex(bold(c.padEnd(11))) : mute(c.padEnd(11))} ${on ? fit(d, n - 16) : mute(fit(d, n - 16))}${arg && n > 70 ? line(`  ${arg}`) : ''}`); });
    } else {
      const left = note || `${project ? safe(project.name) : 'Sin proyecto'}${data?.project.settings?.auto ? '  ·  aprueba todo solo' : ''}${data?.project.goal?.state === 'on' ? '  ·  no para hasta el objetivo' : ''}`;
      // La cuota manda la ventana más apurada de cada plan.
      const right = ['claude', 'codex'].flatMap((id) => { const x = quota?.[id]?.windows; return x?.length ? [[id, Math.round(100 - Math.max(...x.map((v) => v.pct)))]] : []; });
      const r = right.map(([id, v]) => `${tint(id)('●')} ${mute(`${v} %`)}`).join('  '), rw = width(r);
      rows.push(`  ${pad(mute(fit(left, n - rw - 5)), n - rw - 4)}${r}`);
    }
    screen.draw(rows, cur, above);
  }
  const out = (text) => draw(text);
  const flash = (text) => { text = safe(text).replace(/\s+/g, ' '); note = text; draw(); setTimeout(() => { if (note === text) { note = ''; draw(); } }, 2500).unref(); };
  const pick = (title, items, at = 0) => new Promise((ok) => { menu = { title, at, items: items.map((x) => ({ ...x, run: async () => { menu = null; ok(x.value ?? true); await x.run?.(); } })), close: () => { menu = null; ok(null); } }; draw(); });
  /** Sí o no. Sin una terminal de verdad delante se contesta escribiendo. */
  const ask = (q, yes, at = 1) => {
    if (LIVE) return pick(q, [{ label: 'No', value: 'no' }, { label: yes, value: 'si' }], at).then((v) => v === 'si');
    out(`${q} (s/n)`);
    // La respuesta puede haber llegado antes que la pregunta. Lo que no sea un sí o un no es otra petición, y no se borra nada por ella.
    const said = (l) => { const yep = /^(s|si|sí)$/i.test(l.trim()); if (!yep && !/^(n|no|)$/i.test(l.trim())) unread.unshift(l); return yep; };
    return unread.length ? said(unread.shift()) : ended ? false : new Promise((ok) => { answering = (l) => ok(l === null ? false : said(l)); });
  };
  const unread = [];
  let ended = false;

  /* ---------- Ponerse al día ---------- */
  let refreshing = null, again = false;
  function refresh() {
    if (refreshing) { again = true; return refreshing; }
    refreshing = (async () => {
      do {
        again = false;
        if (!project) break;
        const id = project.id, s = await api('GET', `/api/projects/${id}`);
        if (id !== project?.id) continue;
        data = s;
        for (const [k, v] of Object.entries(s.activity ?? {})) if (!activity.has(Number(k))) activity.set(Number(k), safe(v).replace(/^[^:]+: /, '').replace(/\s+/g, ' '));
        if (!s.chatting) activity.delete('chat');
        for (const m of s.messages.filter((x) => x.id > seen)) {
          seen = m.id;
          if (m.author === 'plan') continue;
          if (m.author === 'user' && sent.includes(m.text)) { sent.splice(sent.indexOf(m.text), 1); continue; }
          out(message(m.author, m.text, cols()));
        }
        const run = current() ?? s.runs[0];
        for (const p of (run?.board ?? []).filter((x) => x.id > posts)) { posts = p.id; out(post(p)); }
        const sig = run ? `${run.id}:${run.status}:${run.tasks.map((t) => `${t.status}${t.provider}`).join()}` : '';
        if (sig !== shown) { const first = !shown; shown = sig; if (!LIVE && run && (!first || current())) out(`${card(run, cols()).join('\n')}\n`); }
        draw();
      } while (again);
    })().catch((e) => flash(e.message)).finally(() => { refreshing = null; });
    return refreshing;
  }
  const TALK = { pregunta: 'pregunta', propuesta: 'propone', desacuerdo: 'no está de acuerdo', respuesta: 'contesta', acuerdo: 'acuerdo', cierre: 'acuerdo', revision: 'revisión' };
  const post = (p) => { const who = safe(`${p.author === 'user' ? 'Tú' : p.who}${p.to_who ? ` a ${p.to_who}` : ''}${TALK[p.kind] ? ` (${TALK[p.kind]})` : ''}`), n = cols(); return wrap(`${tint(p.author)(who)} ${mute(plain(md(p.text)).replace(/\s+/g, ' '))}`, n - 4).map((l, i) => `${i ? '   ' : ` ${mute('↳')} `}${l}`).join('\n'); };
  const projects = async () => { all = await api('GET', '/api/projects'); return all; };
  async function open(p) {
    menu = null;
    // Primero se lee y después se cambia todo a la vez: si no, un aviso a mitad pintaría el historial entero.
    const s = await api('GET', `/api/projects/${p.id}`);
    project = p; data = s; activity.clear(); sent.length = 0;
    if (output.isTTY) output.write(`\x1b]0;${safe(p.name)} · LinkAIs\x07`);
    if (waiting && !ed.text) ed.set(waiting);
    waiting = '';
    seen = s.messages.at(-1)?.id ?? 0;
    const run = current();
    posts = Math.max(0, ...(run?.board ?? s.runs[0]?.board ?? []).map((x) => x.id));
    shown = run ? `${run.id}:${run.status}:${run.tasks.map((t) => `${t.status}${t.provider}`).join()}` : '';
    out(`${mute('Proyecto')} ${bold(safe(p.name))}  ${mute(short(safe(p.path), cols() - width(p.name) - 14))}\n`);
    for (const m of s.messages.filter((x) => x.author !== 'plan').slice(-3)) out(message(m.author, m.text, cols()));
    if (run && !LIVE) out(`${card(run, cols()).join('\n')}\n`);
    here(true);
    void loadQuota();
  }
  // De una ruta larga lo que distingue es el final.
  const short = (where, n) => (where.length > Math.max(12, n) ? `…${where.slice(1 - Math.max(12, n))}` : where);
  const loadQuota = () => api('GET', `/api/quota${project ? `?project=${project.id}` : ''}`).then((q) => { quota = q; draw(); }, () => {});
  /** Avisa al motor de que lo tienes delante, para que no te mande un aviso de lo que ya ves. */
  let told = 0;
  const here = (force, active = true) => { if (!LIVE || (!force && Date.now() - told < 30_000)) return; told = Date.now(); api('POST', '/api/here', { screen: mine, project: project?.id, active }).catch(() => {}); };

  /** El proyecto de esta carpeta, o el de la que la contiene. */
  const home = () => { for (let d = path.resolve(cwd); ; d = path.dirname(d)) { const p = all.find((x) => same(x.path, d)); if (p || d === path.dirname(d)) return p; } };
  async function choose() {
    await projects();
    const known = !!home();
    if (!LIVE) return out(all.length ? `${all.map((p, i) => `  ${i + 1}. ${p.id === project?.id ? bold(safe(p.name)) : safe(p.name)}  ${mute(safe(p.path))}${p.status ? `  ${codex(RUN[p.status])}` : ''}`).join('\n')}\n${mute('  /proyecto 1 para elegir')}` : mute('  Aún no hay proyectos. Añade uno con /nuevo y la ruta de la carpeta.'));
    const base = path.basename(cwd) || cwd;
    const items = [...all.map((p) => ({ label: safe(p.name), hint: p.status ? RUN[p.status] : short(safe(p.path), 46), run: () => open(p) })), ...(known ? [] : [{ label: `Añadir esta carpeta: ${safe(base)}`, hint: short(safe(cwd), 46), run: () => orders.nuevo('') }])];
    void pick(all.length ? '¿Con qué proyecto seguimos?' : 'Aún no hay proyectos', items, Math.max(0, all.findIndex((p) => p.id === project?.id)));
  }
  const must = () => { if (!project) throw new Error('Elige antes un proyecto con /proyecto.'); };
  async function job(...states) {
    must();
    data = await api('GET', `/api/projects/${project.id}`);
    const run = data.runs.find((r) => states.includes(r.status));
    if (!run) throw new Error(states.includes('proposed') && states.length === 1 ? 'No hay ningún plan esperando.' : 'Ahora mismo no hay ningún trabajo para eso.');
    return run;
  }
  const act = async (name, ...states) => { const run = await job(...states); await api('POST', `/api/runs/${run.id}/${name}`, {}); };

  const orders = {
    ayuda: () => out(`${COMMANDS.map(([c, d]) => `  ${codex(c.padEnd(12))}${mute(d)}`).join('\n')}\n\n${KEYS.map(([k, d]) => `  ${bold(k.padEnd(12))}${mute(d)}`).join('\n')}\n`),
    proyecto: async (arg) => {
      if (!arg) return choose();
      await projects();
      const p = all[Number(arg) - 1] ?? all.find((x) => x.name.toLowerCase() === arg.toLowerCase());
      if (!p) throw new Error(`No encuentro el proyecto «${arg}».`);
      await open(p);
    },
    proyectos: () => choose(),
    nuevo: async (arg) => {
      const full = path.resolve(cwd, arg.replace(/^(["'])(.*)\1$/, '$2') || '.');
      if (!arg && !(await ask(`¿Añadir «${safe(full)}» como proyecto?`, 'Sí, añadirla'))) return;
      flash('Preparando la carpeta…');
      const { id } = await api('POST', '/api/projects', { name: path.basename(full).slice(0, 80) || 'Proyecto', path: full });
      await open((await projects()).find((p) => p.id === id));
    },
    aprobar: () => act('approve', 'proposed'),
    rechazar: () => act('reject', 'proposed'),
    pausar: () => act('pause', 'running'),
    seguir: () => act('resume', 'paused'),
    juntar: () => act('solve', 'ready'),
    pasar: async (arg) => {
      const run = await job('proposed'), [n, who] = arg.toLowerCase().split(/\s+/);
      if (!arg && LIVE) {
        let t;
        await pick('¿Qué tarea?', run.tasks.map((x) => ({ label: safe(x.title), hint: NAMES[x.provider], run: () => { t = x; } })));
        if (!t) return;
        await pick(`«${safe(t.title)}», ¿quién la hace?`, ['claude', 'codex', ...(t.kind === 'write' ? [] : ['local'])].map((id) => ({ label: NAMES[id], hint: id === t.provider ? 'la tiene ahora' : '', run: () => api('POST', `/api/tasks/${t.id}/assign`, { provider: id }) })));
        return;
      }
      const task = run.tasks[Number(n) - 1];
      if (!task || !['claude', 'codex', 'local'].includes(who)) throw new Error('Escribe así: /pasar 2 claude');
      await api('POST', `/api/tasks/${task.id}/assign`, { provider: who });
    },
    tareas: async () => { const run = await job(...OPEN, 'merged'); out(`${card(run, cols(), { now: Date.now(), activity, why: true }).join('\n')}\n`); },
    tablon: async () => { const run = await job(...OPEN, 'merged'); out(run.board.length ? `${run.board.map(post).join('\n')}\n` : mute('  El tablón está vacío.\n')); },
    decir: async (arg) => { if (!arg) throw new Error('Escribe así: /decir que no toquen el menú'); await job('running'); await api('POST', `/api/projects/${project.id}/board`, { text: arg }); },
    cambios: async (arg) => { const run = await job('ready', 'paused'), d = await api('GET', `/api/runs/${run.id}/diff`); out(`${changes(d.diff, cols(), /^todo$/i.test(arg), d.files)}${arg ? '' : `\n  ${mute('/cambios todo para verlos línea a línea')}`}\n`); },
    integrar: async () => { const run = await job('ready'); if (await ask(`¿Pasar «${safe(run.title)}» a tu proyecto?`, 'Sí, pasarlo')) { await api('POST', `/api/runs/${run.id}/merge`, {}); out(good('✓ Integrado.\n')); } },
    descartar: async () => { const run = await job('ready', 'paused'); if (await ask(`¿Borrar «${safe(run.title)}»? No se puede recuperar.`, 'Sí, borrarlo', 0)) await api('POST', `/api/runs/${run.id}/discard`, {}); },
    objetivo: async (arg) => {
      must();
      if (!arg) throw new Error('Escribe así: /objetivo que la tienda acepte cupones');
      const how = { parar: 'stop', seguir: 'resume', quitar: 'clear' }[arg];
      await api('POST', `/api/projects/${project.id}/goal`, how ? { do: how } : { text: arg });
      if (how) flash('Hecho'); else out(good('✓ En marcha. No para hasta conseguirlo o llegar a tu tope.\n'));
    },
    auto: async (arg) => {
      must();
      const on = arg ? /^s/i.test(arg) : !data?.project.settings.auto;
      await api('POST', `/api/projects/${project.id}/auto`, { on });
      out(`${on ? local('Aprueba todo solo: los planes empiezan y se integran sin preguntarte. /auto no para quitarlo.') : mute('Vuelvo a preguntarte antes de empezar y de integrar.')}\n`);
    },
    cancelar: async () => { must(); await api('POST', `/api/projects/${project.id}/cancel`, {}); },
    cuota: async () => {
      quota = await api('GET', `/api/quota${project ? `?project=${project.id}` : ''}`);
      out(`${['claude', 'codex'].map((id) => {
        const x = quota[id], rows = (x.windows ?? []).map((w) => {
          const free = Math.max(0, 100 - Math.round(w.pct)), k = Math.round(free / 5), cap = x.limits?.[w.id];
          return `  ${pad(mute(w.label), 9)} ${tint(id)('━'.repeat(k))}${line('━'.repeat(20 - k))} ${String(free).padStart(3)} % libre${cap && cap < 100 ? mute(`   paro al gastar el ${cap} %`) : ''}`;
        });
        return [tint(id)(`  ${bold(NAMES[id])}`), ...(rows.length ? rows : [`  ${mute(safe(x.error ?? 'Sin datos'))}`])].join('\n');
      }).join('\n\n')}\n`);
    },
    mascota: async () => {
      let p = await api('POST', '/api/pet', {});
      if (p.stage === 'none') return out(mute('  Aún no hay huevo. Aparece cuando llevas 5 horas con LinkAIs.\n'));
      if (p.stage === 'egg') { if (!(await ask('Hay un huevo. ¿Lo abres?', 'Abrirlo'))) return; p = await api('POST', '/api/pet', { hatch: true }); }
      const { KINDS } = await import('../public/pet.js'), k = KINDS[p.kind];
      const rows = drawDrops(k.parts, k.eyes, { cols: 26, rows: 11, box: [0, 0, 64, 56], gap: 1.6 });
      out(`${rows.map((l) => `  ${l}`).join('\n')}\n  ${bold(safe(p.name || k.name))}\n`);
    },
    salir: () => leave(),
  };

  /* ---------- Mandar ---------- */
  const work = (fn) => Promise.resolve().then(fn).catch((e) => out(`${bad(safe(e.message))}\n`)).then(async () => { if (!closed) { await refresh(); draw(); } });
  async function run(text) {
    text = text.trim();
    if (!text) return;
    if (!text.startsWith('/')) await ready; // lo escrito mientras se abre el proyecto no se pierde
    if (text.startsWith('/') && !text.includes('\n')) {
      const [name, ...rest] = text.slice(1).split(' ');
      const order = orders[name.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '')];
      if (!order || !Object.hasOwn(orders, name.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, ''))) throw new Error(`No conozco /${name}. Escribe / para ver las órdenes.`);
      return order(rest.join(' ').trim());
    }
    // Sin proyecto todavía, lo escrito espera en la caja hasta que elijas uno.
    if (!project && LIVE) { waiting = text; if (!menu) void choose(); return; }
    must();
    if (LIVE) { sent.push(text); out(message('user', text, cols())); }
    // Con su número, el motor lo guarda en cola si todavía está contestando a lo anterior, y si llega dos veces cuenta una.
    const to = `/api/projects/${project.id}/messages`, body = { id: randomUUID(), text };
    for (const end = Date.now() + 12_000; ;) {
      try { return await api('POST', to, body); } catch (e) {
        if (e.away && Date.now() < end && !closed) { flash('Recuperando la conexión…'); await new Promise((ok) => setTimeout(ok, 500)); continue; }
        if (sent.includes(text)) sent.splice(sent.indexOf(text), 1);
        if (LIVE && !ed.text) ed.set(text);
        throw e.away ? new Error('No se ha enviado: LinkAIs no contesta. Lo tienes otra vez en la caja.') : e;
      }
    }
  }
  function leave() {
    if (closed) return;
    if (LIVE) screen.clear();
    closed = true;
    finish();
  }

  /* ---------- Teclado ---------- */
  let pasting = false;
  function key(ch, k = {}) {
    if (closed) return;
    if (k.sequence === '\x1b[I') return here(true);
    if (k.sequence === '\x1b[O') return here(true, false);
    here();
    if (k.name === 'paste-start') { pasting = true; return; }
    if (k.name === 'paste-end') { pasting = false; return draw(); }
    if (pasting) { const cr = pasting === 'cr'; pasting = k.name === 'return' ? 'cr' : true; if (k.name === 'return' || k.name === 'enter') { if (!cr || k.name === 'return') ed.insert('\n'); } else if (ch) ed.insert(ch.replace(/\t/g, '  ').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, '')); return; }
    const list = commands(), opt = menu ?? (ed.text ? null : options());
    if (k.ctrl && k.name === 'c') {
      if (menu) menu.close();
      else if (ed.text) ed.set('');
      else if (Date.now() - leaving < 2000) return leave();
      else { leaving = Date.now(); return flash('Ctrl+C otra vez para salir'); }
      return draw();
    }
    if (k.ctrl && k.name === 'd' && !ed.text) return leave();
    if (k.ctrl && k.name === 'l') { output.write('\x1b[2J\x1b[H'); screen.lines = []; screen.at = 0; return draw(); }
    if (k.name === 'escape') {
      if (menu) menu.close();
      else if (list.length) slashOff = true;
      else if (chatting()) void work(orders.cancelar);
      return draw();
    }
    if (menu || (opt && !ed.text)) {
      const step = k.name === 'up' ? -1 : k.name === 'down' || k.name === 'tab' ? 1 : 0;
      if (step) { opt.at = (opt.at + step + opt.items.length) % opt.items.length; return draw(); }
      if (k.name === 'return') { const it = opt.items[opt.at]; if (it) void work(it.run); return draw(); }
      if (menu) return; // hasta que elijas, no se escribe
    }
    if (list.length) {
      if (k.name === 'up' || k.name === 'down') { hint = (hint + (k.name === 'up' ? -1 : 1) + list.length) % list.length; return draw(); }
      const [c, , , needs] = list[Math.min(hint, list.length - 1)];
      if (k.name === 'tab' || (k.name === 'return' && needs)) { ed.set(`${c} `); return draw(); }
      if (k.name === 'return') { ed.set(c); ed.take(); hint = 0; draw(); return void work(() => run(c)); }
    }
    const w = cols() - 6;
    if ((k.name === 'return' && (k.meta || k.shift)) || k.name === 'enter') ed.insert('\n');
    else if (k.name === 'return') {
      // Una barra al final también parte el renglón, como en otras terminales.
      if (ed.text.endsWith('\\') && ed.pos === ed.text.length) { ed.set(`${ed.text.slice(0, -1)}\n`); return draw(); }
      const text = ed.take();
      draw();
      return void work(() => run(text));
    } else if (k.name === 'up') { if (!ed.move(-1, w)) ed.history(-1); } else if (k.name === 'down') { if (!ed.move(1, w)) ed.history(1); } else if (ed.key(k, ch)) { hint = 0; slashOff = false; }
    draw();
  }

  /* ---------- Arranque ---------- */
  started = await engine();
  const n = cols();
  const words = ['', bold('LinkAIs'), mute('Claude y Codex, en el mismo equipo'), '', mute('Pide lo que quieras. Escribe / para ver'), mute('las órdenes.')];
  output.write((`\n${LIVE || output.isTTY ? logo().map((l, i) => ` ${l}  ${n > 58 ? words[i] ?? '' : i === 3 ? bold('LinkAIs') : ''}`).join('\n') : `  ${bold('LinkAIs')}\n  ${mute('Claude y Codex, en el mismo equipo')}`}\n\n`).replace(/\n/g, LIVE ? '\r\n' : '\n'));
  let queue = Promise.resolve(), timer, rl;
  const resize = () => { screen.resized(); draw(); };
  const restore = () => { if (LIVE) { try { input.setRawMode(false); } catch { /* ya cerrada */ } output.write('\x1b[?2004l\x1b[?1004l\x1b[?25h'); } };
  if (LIVE) {
    // Escape suelto se nota enseguida; no espera medio segundo.
    readline.emitKeypressEvents(input, { escapeCodeTimeout: 60 });
    input.setRawMode(true); input.resume();
    output.write('\x1b[?2004h\x1b[?1004h');
    input.on('keypress', key);
    output.on('resize', resize);
    process.on('exit', restore);
    for (const s of ['SIGTERM', 'SIGHUP']) process.on(s, leave);
    timer = setInterval(() => { if (chatting() || current()?.status === 'running') { tick++; draw(); } }, 120);
    input.once('end', leave);
  } else {
    // Sin una terminal delante (una tubería o un guion): renglón a renglón.
    rl = readline.createInterface({ input });
    rl.on('line', (l) => {
      if (answering) { const done = answering; answering = null; done(l); if (!unread.length) return; } else unread.push(l);
      queue = queue.then(() => (closed || !unread.length ? null : work(() => run(unread.shift()))));
    });
    rl.on('close', () => { ended = true; if (answering) { const done = answering; answering = null; done(null); } queue.then(leave); });
  }
  ready = Promise.resolve().then(async () => {
    await projects();
    const p = home();
    if (p) await open(p); else await choose();
  }).catch((e) => out(`${bad(safe(e.message))}\n`)).finally(() => { opening = false; draw(); });
  queue = Promise.all([ready, queue]);
  if (argv.length) queue = queue.then(() => work(() => run(argv.join(' '))));

  // Avisos en directo del motor.
  const stop = new AbortController(), clock = setInterval(loadQuota, 120_000);
  const listen = (async () => {
    while (!closed) {
      try {
        const res = await fetch(`${BASE}/api/events?screen=${mine}`, { signal: stop.signal });
        here(true);
        let buffer = '';
        for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
          buffer += chunk;
          const parts = buffer.split('\n\n');
          buffer = parts.pop();
          for (const part of parts) {
            if (!part.startsWith('data: ')) continue;
            const e = JSON.parse(part.slice(6));
            if (e.type === 'notice' && e.projectId !== project?.id) { flash(`${safe(e.project)}: ${safe(e.title).toLowerCase()}`); continue; }
            if (e.projectId && e.projectId !== project?.id) continue;
            if (e.type === 'activity') { activity.set(e.taskId ?? 'chat', safe(e.taskId ? e.text : `${NAMES[e.provider]}: ${e.text}`).replace(/\s+/g, ' ')); draw(); } else if (e.type === 'changed') void refresh();
          }
        }
      } catch { /* se reintenta */ }
      if (!closed) await new Promise((ok) => { setTimeout(ok, 1500); stop.signal.addEventListener('abort', ok); });
      // Si la ventana que lo abrió se ha cerrado, el motor vuelve a arrancar aquí.
      if (!closed) { started = await engine().catch(() => null) ?? started; void refresh(); }
    }
  })();

  await over;
  clearInterval(timer); clearInterval(clock);
  stop.abort();
  await listen.catch(() => {});
  if (LIVE) { input.off('keypress', key); output.off('resize', resize); process.off('exit', restore); for (const s of ['SIGTERM', 'SIGHUP']) process.off(s, leave); restore(); input.pause(); }
  rl?.close();
  // El motor que arranqué se apaga, salvo que quede trabajo en marcha o lo use otra pantalla.
  if (started) {
    await new Promise((ok) => setTimeout(ok, 400));
    const { screens, busy: working } = await api('GET', '/api/app').catch(() => ({})), others = screens > 0;
    if (!others && working) output.write(`${mute('Las IAs siguen trabajando. Vuelve con «linkais» para verlo.')}\n`);
    else if (!others && process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(started.pid)], { stdio: 'ignore', windowsHide: true });
    else if (!others) try { process.kill(-started.pid); } catch { /* ya no estaba */ }
  }
}

if (process.argv[1] && same(process.argv[1], fileURLToPath(import.meta.url))) {
  const argv = process.argv.slice(2);
  if (argv.some((a) => ['--ayuda', '--help', '-h'].includes(a))) {
    setColor(!!process.stdout.isTTY && !process.env.NO_COLOR);
    console.log(`\n  ${bold('linkais')}                  abre LinkAIs en esta carpeta\n  ${bold('linkais "añade cupones"')}  la abre y pide eso\n  ${bold('linkais --version')}        dice qué versión tienes\n  ${bold('linkais --abrir')}          abre el panel en una ventana\n  ${bold('linkais --parar')}          cierra el motor, si se quedó en marcha\n\n${COMMANDS.map(([c, d]) => `  ${codex(c.padEnd(12))}${d}`).join('\n')}\n\n${KEYS.map(([k, d]) => `  ${k.padEnd(12)}${d}`).join('\n')}\n`);
  } else if (argv.some((a) => ['--version', '-v'].includes(a))) {
    console.log(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version);
  } else if (argv.length === 1 && argv[0] === '--abrir') {
    openPanel().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
  } else if (argv.some((a) => /^--?[\p{L}\d-]+$/u.test(a) && !(argv.includes('--parar') && ['--parar', '--ya'].includes(a)))) {
    // Una opción mal escrita no es una petición: gastaría cuota.
    console.error('No conozco esa opción. Mira «linkais --ayuda».');
    process.exitCode = 1;
  } else if (argv.includes('--parar')) {
    const to = `http://127.0.0.1:${Number(process.env.AIP_PORT) || 4317}/api/quit`;
    const r = await fetch(to, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ force: argv.includes('--ya') }) }).catch(() => null);
    console.log(!r ? 'LinkAIs no está en marcha.' : r.ok ? 'LinkAIs se ha cerrado.' : r.status === 409 ? 'Las IAs están trabajando. Para cerrar igualmente y dejarlo en pausa: linkais --parar --ya' : (await r.json()).error);
    process.exitCode = r?.status === 409 ? 1 : 0;
  } else terminal({ argv }).then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
}
