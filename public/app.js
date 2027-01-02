import { h, morph, morphKids, md } from './dom.js';
import { num, SUN, MOON } from './icons.js';
import { Spring, flip, slide, elastic, swipe, swipeState, dragged, holdHandlers, particles, lens, themeWipe, SOFT, reduced } from './motion.js';
import { setupPet } from './pet.js';
import { createNotices, SCREEN } from './notices.js';
import { createPhone, AWAY } from './phone.js';
import { createTalk } from './talk.js';
import { createClips, sentFiles } from './clips.js';
import { tour } from './tour.js';
import { createHelp } from './help.js';

const $ = (id) => document.getElementById(id);
const store = { get: (k, d = null) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin sitio */ } } };
const NAMES = { claude: 'Claude', codex: 'Codex', local: 'IA local', user: 'Tú', system: 'Plataforma' };
const COLORS = { claude: '#ec5a34', codex: '#4d7cff', local: '#c98a00', ok: '#2bb673' };
const RUN = { proposed: 'Espera tu visto bueno', running: 'Trabajando', paused: 'En pausa', ready: 'Listo para revisar', merged: 'Integrado', discarded: 'Descartado', continued: 'Sigue en otro trabajo' };
const ORDER = ['running', 'ready', 'proposed', 'paused', 'merged', 'continued', 'discarded'];
const EFFORT = { low: 'bajo', medium: 'medio', high: 'alto', xhigh: 'muy alto', max: 'máximo' };
const TABS = [['chat', 'Conversación'], ['jobs', 'Trabajos'], ['usage', 'Consumo'], ['settings', 'Ajustes']];
const when = (ms) => new Date(ms).toLocaleString('es', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const day = (ms) => new Date(ms).toLocaleDateString('es', { day: 'numeric', month: 'short' });
const icon = (name) => h('i-con', { name });
const roll = (value, suffix = '') => h('num-roll', { value: Math.round(value), suffix });
const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';

const S = { projects: null, id: null, tab: 'chat', data: null, quota: null, local: null, models: null, open: new Set(), swiped: null, sort: store.get('sort', 'recent'), improving: false, before: null, stale: false, use: null, scope: 'one', table: false, links: null, record: null, offline: false, to: null, menu: false, voice: null };
const activity = {};

async function api(method, url, body, ms) {
  let r;
  try { r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, signal: ms && AbortSignal.timeout(ms), body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }); if (AWAY && r.status >= 500) throw new Error(); } catch { throw Object.assign(new Error(AWAY ? 'Sin conexión con tu ordenador.' : 'No hay conexión con la plataforma. ¿Sigue abierta su ventana?'), { away: true }); }
  const d = await r.json();
  if (r.status === 401) phone.askCode(d.error);
  if (!r.ok) throw Object.assign(new Error(d.error), { status: r.status });
  return d;
}
const attempt = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, { bad: true }); } };

/* Avisos: se apartan deslizando */
function toast(text, { bad, action, run } = {}) {
  let timer;
  const close = () => { clearTimeout(timer); if (!el.isConnected) return; const a = el.animate({ opacity: 0, translate: '0 16px' }, { duration: reduced() ? 0 : 220 }); a.onfinish = () => el.remove(); };
  const el = h('div', { class: `toast glass ${bad ? 'is-bad' : ''}`, role: bad ? 'alert' : null,
    ...swipe({ onEnd: (x, v) => { if (Math.abs(x) > 90 || Math.abs(v) > 700) { setTimeout(close, 60); return Math.sign(x || v) * 420; } return 0; } }) },
  icon(bad ? 'bang' : 'check'), h('span', {}, text), action && h('button', { class: 'text-btn', 'data-noswipe': true, onclick: () => { close(); attempt(run)(); } }, action));
  while ($('toasts').childElementCount > 2) $('toasts').firstChild.remove();
  $('toasts').append(el);
  el.animate([{ opacity: 0, transform: 'translateY(24px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: reduced() ? 0 : 420, easing: SOFT });
  timer = setTimeout(close, bad ? 9000 : 6000);
}

/* Piezas */
const busyBtn = new Set();
function btn(label, ic, onclick, { cls = '', key = label, disabled } = {}) {
  return h('button', { class: `btn ${cls}`, key, disabled: disabled || busyBtn.has(key), 'aria-busy': busyBtn.has(key) ? 'true' : null,
    onclick: async (e) => { busyBtn.add(key); render(); try { await onclick(e); } catch (x) { toast(x.message, { bad: true }); } finally { busyBtn.delete(key); render(); } } }, ic && icon(ic), h('span', {}, label));
}
function holdBtn(label, ic, fire, ask, cls = '') {
  const go = async (x, y) => { try { await fire(x, y); } catch (e) { toast(e.message, { bad: true }); } };
  return h('button', { class: `btn hold ${cls}`, key: label, 'aria-describedby': 'hold-help', title: 'Mantén pulsado para confirmar',
    ...holdHandlers(go, () => confirmDialog(label, ask, () => fire(innerWidth / 2, innerHeight / 2))) }, h('span', { class: 'fill' }), icon(ic), h('span', {}, label));
}
const sk = (w, ht, r) => h('span', { class: 'sk', style: { width: w, height: ht, ...(r ? { 'border-radius': r } : {}) } });
const toggle = (key) => () => { S.open.has(key) ? S.open.delete(key) : S.open.add(key); render(); };
const expander = (key, content) => h('div', { class: `expand ${S.open.has(key) ? 'open' : ''}`, inert: !S.open.has(key), key: `x${key}` }, h('div', {}, content));
function empty(title, text, ...actions) {
  return h('div', { class: 'empty', key: 'empty' }, h('div', { class: 'knot', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('h2', {}, title), h('p', {}, text), actions.length > 0 && h('div', { class: 'btns' }, actions));
}
function ring(value, limit, id) {
  const c = 2 * Math.PI * 15;
  return h('svg', { viewBox: '0 0 36 36', class: `ring ${id}`, 'aria-hidden': 'true' },
    h('circle', { class: 'track', cx: 18, cy: 18, r: 15 }),
    h('circle', { class: 'val', cx: 18, cy: 18, r: 15, style: { 'stroke-dasharray': `${c}px`, 'stroke-dashoffset': `${c * (1 - Math.min(100, value) / 100)}px` } }),
    limit != null && h('line', { class: 'tick', x1: 18, y1: 0.5, x2: 18, y2: 5.5, style: { transform: `rotate(${limit * 3.6}deg)` } }));
}

/** En el móvil, el icono de Consumo es la propia cuota: Claude por fuera y Codex por dentro. */
function duo() {
  const arc = (id, r) => { const w = tightest(id), c = 2 * Math.PI * r; return [h('circle', { class: 'track', cx: 13, cy: 13, r }), h('circle', { class: `val ${id}`, cx: 13, cy: 13, r, style: { 'stroke-dasharray': `${c}px`, 'stroke-dashoffset': `${c * (1 - (w ? Math.min(100, flipPct(w.pct)) : 0) / 100)}px` } })]; };
  return h('svg', { viewBox: '0 0 26 26', class: 'duo', 'aria-hidden': 'true' }, arc('claude', 11), arc('codex', 6));
}

const told = {};
function tell(k, v) { if (window.ipc && told[k] !== v) { told[k] = v; window.ipc.postMessage(`${k}:${v}`); } }

/* Barra superior */
/** La cuota se puede leer como lo que queda o como lo gastado. Los topes se guardan siempre como gasto. */
const showLeft = () => store.get('quota', 'left') === 'left';
const flipPct = (pct) => (showLeft() ? 100 - Math.min(100, pct) : pct);
const asShown = (pct) => Math.round(flipPct(pct));
const tightest = (id) => { const q = S.quota?.[id]; return q?.windows?.length ? [...q.windows].sort((a, b) => (q.limits[a.id] - a.pct) - (q.limits[b.id] - b.pct))[0] : null; };
function renderNav() {
  const p = S.projects?.find((x) => x.id === S.id);
  morphKids($('menu'), [h('span', { class: 'who', key: 'w' }, h('b', {}, p?.name ?? 'Proyectos'), h('small', {}, !p ? 'Elige o añade uno' : p.status === 'running' && p.progress?.total ? `${p.progress.done} de ${p.progress.total} tareas` : RUN[p.status] ?? 'Sin trabajo pendiente')), h('i-con', { name: document.body.classList.contains('drawer') ? 'up' : 'down', key: 'i' })]);
  $('menu').setAttribute('aria-label', `Cambiar de proyecto${p ? `. Ahora: ${p.name}` : ''}`);
  // La app de escritorio adapta su barra de título y avisa antes de cerrarse con trabajo en marcha.
  tell('theme', isDark() ? 'dark' : 'light'); tell('busy', S.projects?.some((x) => x.status === 'running') || S.data?.chatting ? '1' : '0');
  const on = TABS.findIndex(([t]) => t === S.tab);
  $('aura').style.setProperty('--on', on);
  morph($('tabs'), h('div', { id: 'tabs', role: 'tablist', 'aria-label': 'Secciones del proyecto', hidden: !S.id, style: { '--on': on, '--n': TABS.length },
    onkeydown: (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { go({ tab: TABS[(on + d + TABS.length) % TABS.length][0] }); $('tabs').querySelector('[aria-selected=true]').focus(); } } },
  h('span', { class: 'pill', key: 'pill' }),
  TABS.map(([t, label]) => h('button', { role: 'tab', key: t, 'aria-selected': String(t === S.tab), 'aria-controls': `v-${t}`, tabindex: t === S.tab ? 0 : -1, onclick: () => go({ tab: t }) }, icon(t), t === 'usage' && duo(), h('span', {}, label)))));
  morphKids($('tools'), [
    h('div', { class: 'gauges', key: 'g' }, ['claude', 'codex'].map((id) => {
      const w = tightest(id);
      return h('button', { class: `gauge ${id}`, key: id, onclick: () => go({ tab: 'usage' }), title: w ? `${NAMES[id]}: ${showLeft() ? 'queda' : 'gastado'} ${asShown(w.pct)} % (${w.label.toLowerCase()}). ${showLeft() ? 'Reserva' : 'Tu tope'}: ${flipPct(S.quota[id].limits[w.id])} %` : S.quota?.[id]?.error ?? 'Leyendo…' },
        ring(w ? flipPct(w.pct) : 0, w ? flipPct(S.quota[id].limits[w.id]) : null, id),
        h('span', {}, h('small', {}, `${NAMES[id]} · ${showLeft() ? 'queda' : 'gastado'}`), S.quota ? (w ? roll(asShown(w.pct), ' %') : h('b', {}, 'sin datos')) : sk('40px', '15px')));
    })),
    h('button', { class: 'round wide-only', key: 'find', 'aria-label': 'Buscar y ejecutar (Ctrl K)', title: 'Buscar y ejecutar (Ctrl K)', onclick: palette }, icon('search')),
    sun(),
  ]);
}
const sun = () => h('button', { class: `round sun ${isDark() ? 'dark' : ''}`, key: 'theme', 'aria-label': isDark() ? 'Usar tema claro' : 'Usar tema oscuro', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); setTheme(isDark() ? 'light' : 'dark', r.left + r.width / 2, r.top + r.height / 2); } },
      h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { class: 'disc', d: isDark() ? MOON : SUN, style: { d: `path("${isDark() ? MOON : SUN}")` } }), h('g', {}, Array.from({ length: 8 }, (_, i) => h('line', { x1: 12, y1: 2, x2: 12, y2: 4, transform: `rotate(${i * 45} 12 12)` })))));
function setTheme(t, x = innerWidth - 40, y = 40) {
  themeWipe(x, y, () => {
    if (t === 'auto') { delete document.documentElement.dataset.theme; localStorage.removeItem('theme'); } else { document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); }
    render();
  });
}

/* Lista de proyectos: deslizar a la izquierda descubre las acciones */
const ACT = 136;
const stateOf = (p) => p.status;
function settleRow(id) {
  if (S.swiped && S.swiped !== id) { const el = document.querySelector(`.proj[data-key="p${S.swiped}"] .face`); if (el) swipeState(el).go(0); }
  S.swiped = id;
}
function renderRail() {
  const rows = S.projects?.map((p) => {
    const open = S.swiped === p.id;
    const pr = p.progress?.total ? p.progress : null;
    return h('li', { class: 'proj', key: `p${p.id}`, 'data-flip': true },
      h('div', { class: 'acts', inert: !open },
        h('button', { onclick: attempt(async () => { settleClose(p.id); await api('POST', `/api/projects/${p.id}/pin`, { pinned: !p.pinned }); }) }, icon(p.pinned ? 'unpin' : 'pin'), h('span', {}, p.pinned ? 'Soltar' : 'Fijar')),
        h('button', { class: 'is-bad', onclick: attempt(() => archive(p)) }, icon('trash'), h('span', {}, 'Quitar'))),
      h('div', { class: 'face', key: 'face', ...swipe({ min: -ACT, max: 0, onEnd: (x, v) => { const o = v < -300 || (x < -ACT / 2 && v < 300); settleRow(o ? p.id : null); render(); return o ? -ACT : 0; } }) },
        h('button', { class: 'pick', 'aria-current': p.id === S.id ? 'true' : null, onclick: (e) => { if (dragged(e.currentTarget.parentNode)) return; if (S.swiped) return settleClose(S.swiped); go({ id: p.id }); } },
          h('span', { class: `lamp ${stateOf(p) ?? ''}` }, pr?.done || stateOf(p) === 'running' ? ring((pr?.done ?? 0) / (pr?.total || 1) * 100, null, stateOf(p) === 'paused' ? 'bad' : 'codex') : null),
          h('span', { class: 'who' }, h('b', {}, p.name), h('small', {}, pr && stateOf(p) === 'running' ? `${pr.done} de ${pr.total} tareas` : RUN[stateOf(p)] ?? 'Sin trabajo pendiente'))),
        p.pinned && h('span', { class: 'pinned', title: 'Fijado' }, icon('pin')),
        h('button', { class: 'round small', 'data-noswipe': true, 'aria-label': `Acciones de ${p.name}`, 'aria-expanded': String(open), onclick: () => { settleRow(open ? null : p.id); swipeState($('rail').querySelector(`.proj[data-key="p${p.id}"] .face`)).go(open ? 0 : -ACT); render(); } }, icon(open ? 'close' : 'more'))));
  });
  const ready = S.local?.roles.filter((r) => r.ready).length ?? 0;
  const body = [
    h('h2', { key: 't' }, 'Proyectos'),
    h('div', { class: 'btns narrow-only', key: 'find' }, h('button', { class: 'btn quiet', onclick: palette }, icon('search'), h('span', {}, 'Buscar y ejecutar')), sun()),
    h('div', { class: 'scroll', key: 'list' }, h('ul', { class: 'inner' }, rows ?? [0, 1, 2].map((i) => h('li', { key: `s${i}`, class: 'proj ghost' }, sk('36px', '36px', '50%'), h('span', { class: 'who' }, sk(`${70 - i * 12}%`, '14px'), sk('45%', '11px')))))),
    h('button', { class: 'btn add', key: 'add', onclick: newDialog }, icon('plus'), h('span', {}, 'Añadir proyecto')),
    h('button', { class: 'locals', key: 'help', onclick: () => { drawer(false); help.show(); } }, h('span', { class: 'lamp' }, icon('help')), h('span', { class: 'who' }, h('b', {}, 'Qué puedes hacer'), h('small', {}, 'Todo, con dibujos y pasos'))),
    h('button', { class: 'locals', key: 'locals', onclick: () => { drawer(false); talk.openLocal(); } },
      h('span', { class: `lamp local ${S.local?.running && ready ? 'on' : ''}` }, icon('local')),
      h('span', { class: 'who' }, h('b', {}, 'IA local'), h('small', {}, !S.local ? 'Comprobando…' : !S.local.running ? 'Conectar LM Studio u Ollama' : ready ? `${ready} ${ready === 1 ? 'modelo listo' : 'modelos listos'}, sin gastar cuota` : 'Faltan los modelos'))),
  ];
  flip($('railin'), () => morphKids($('railin'), body));
  phone.bubble();
}
function settleClose(id) { const el = document.querySelector(`.proj[data-key="p${id}"] .face`); if (el) swipeState(el).go(0); S.swiped = null; render(); }
async function archive(p) {
  await api('POST', `/api/projects/${p.id}/archive`);
  S.swiped = null;
  await loadProjects();
  if (S.id === p.id) go({ id: S.projects[0]?.id ?? null });
  toast(`«${p.name}» ya no está en la lista. Tus archivos no se han tocado.`, { action: 'Deshacer', run: async () => { await api('POST', `/api/projects/${p.id}/archive`, { archived: false }); await loadProjects(); go({ id: p.id }); } });
}

/* Trabajos */
const ICON = { pending: 'more', running: 'play', done: 'check', failed: 'bang' };
const STATE = { pending: 'Pendiente', running: 'En curso', done: 'Hecha', failed: 'Con error' };
/** La otra IA no estaba disponible y revisó la misma que hizo el cambio. */
const selfReviewed = (t) => !!t.review?.by && t.review.by === t.provider;
function selfNote(r) {
  const n = r.tasks.filter(selfReviewed).length;
  return n > 0 && ['ready', 'paused', 'running'].includes(r.status) && h('p', { class: 'self-note', key: 'self', role: 'note' }, icon('bang'), h('span', {}, h('b', {}, 'Sin revisión cruzada. '), `${n === 1 ? 'Una tarea la ha revisado' : `${n} tareas las ha revisado`} la misma IA que la${n === 1 ? '' : 's'} hizo. Mira bien los cambios antes de integrar.`));
}
async function reassign(r, t, provider) { await api('POST', `/api/tasks/${t.id}/assign`, { provider }); await loadState(); }
function taskCard(r, t) {
  const key = `t${t.id}`, open = S.open.has(key);
  const alt = t.provider === 'claude' ? 'codex' : 'claude';
  const dir = alt === 'claude' ? -1 : 1;
  const editable = r.status === 'proposed';
  const meta = [t.model, t.effort && `esfuerzo ${EFFORT[t.effort] ?? t.effort}`, t.subagents ? 'con subagentes' : '', t.kind === 'research' ? 'solo lectura' : ''].filter(Boolean).join(' · ');
  const drag = editable ? swipe({ min: dir < 0 ? -190 : 0, max: dir > 0 ? 190 : 0, onEnd: (x, v) => { if (x * dir > 100 || (x * dir > 30 && v * dir > 600)) attempt(() => reassign(r, t, alt))(); return 0; } }) : {};
  return h('li', { class: `${t.provider} ${t.status}`, key },
    h('span', { class: 'node', role: 'img', 'aria-label': STATE[t.status], title: STATE[t.status] }, icon(ICON[t.status])),
    h('div', { class: 'task-wrap', key: 'w', 'data-flip': true },
      editable && h('span', { class: `under ${alt} ${dir < 0 ? 'right' : 'left'}`, 'aria-hidden': 'true' }, icon('swap'), `Para ${NAMES[alt]}`),
      h('div', { class: `task ${editable ? 'drag' : ''}`, key: 'c', ...drag },
        h('button', { class: 'task-head', 'aria-expanded': String(open), onclick: (e) => { if (!dragged(e.currentTarget.parentNode)) toggle(key)(); } },
          h('span', { class: 'who' }, h('b', {}, t.title), h('small', {}, h('strong', { class: t.provider }, (r.status !== 'proposed' && t.who) || NAMES[t.provider]), meta && ` · ${meta}`)), icon(open ? 'up' : 'down')),
        t.status === 'running' && h('div', { class: 'act' }, h('span', { 'data-act': t.id }, activity[t.id] ?? S.data.activity?.[t.id] ?? 'Empezando…'), t.started_at && h('time-run', { since: t.started_at })),
        t.connections?.length > 0 && h('div', { class: 'uses' }, t.connections.map((c) => h('span', { title: 'Podrá usar esta conexión, también para hacer cambios' }, icon('link'), c))),
        t.error && h('p', { class: 'bad' }, t.error),
        t.review && h('p', { class: `verdict ${!t.review.approved ? 'bad' : selfReviewed(t) ? 'warn' : 'ok'}` }, icon(t.review.approved && !selfReviewed(t) ? 'check' : 'bang'), t.review.incomplete ? 'Revisión sin terminar' : selfReviewed(t) ? `Autorrevisión: ${NAMES[t.review.by]} ${t.review.approved ? 'aprueba su propio trabajo' : 've problemas en su propio trabajo'}` : t.review.approved ? `Visto bueno de ${NAMES[t.review.by]}` : `${NAMES[t.review.by]} ve problemas`),
        expander(key, [
          t.reason && h('p', { class: 'why' }, t.reason), t.files?.length > 0 && h('p', { class: 'zone' }, 'Su zona: ', t.files.map((f) => h('code', {}, f))), h('h4', {}, 'Encargo'), md(t.instructions),
          t.result && [h('h4', {}, 'Resultado'), md(t.result)],
          t.review && [h('h4', {}, selfReviewed(t) ? 'Autorrevisión' : 'Revisión'), md([t.review.incomplete, t.review.self && `${t.review.self}. Por eso no la ha revisado la otra IA.`, t.review.summary, ...(t.review.issues ?? []).map((i) => `- ${i}`)].filter(Boolean).join('\n'))],
          t.finished_at && t.started_at && h('p', { class: 'mute' }, 'Tardó ', h('time-run', { since: t.started_at, until: t.finished_at })),
        ]),
        editable && h('button', { class: 'text-btn', 'data-noswipe': true, onclick: attempt(() => reassign(r, t, alt)) }, icon('swap'), `Pasar a ${NAMES[alt]}`))));
}
const tokensOf = (r) => S.data.spent?.filter((s) => s.run_id === r.id).reduce((a, s) => a + s.tokens, 0) ?? 0;
const last = { x: 0, y: 0 };
addEventListener('pointerdown', (e) => { last.x = e.clientX; last.y = e.clientY; }, true);
const burst = (n) => particles(last.x || innerWidth / 2, last.y || innerHeight / 2, [COLORS.claude, COLORS.codex, COLORS.ok], n);
/* El tablón: lo que se dicen las IAs mientras trabajan. Tú también puedes escribir. */
const TALK = { pregunta: 'Pregunta', propuesta: 'Propuesta', desacuerdo: 'No está de acuerdo', respuesta: 'Respuesta', acuerdo: 'Acuerdo', cierre: 'Acuerdo', revision: 'Revisión', choque: 'Choque', pruebas: 'Pruebas', hecho: 'Terminado' };
const clock = (ms) => new Date(ms).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
function boardForm() {
  const input = h('input', { name: 'text', id: 'board-text', maxlength: 1500, autocomplete: 'off', placeholder: 'Escribe al equipo', 'aria-label': 'Escribe en el tablón' });
  return h('form', { class: 'say', key: 'say', 'data-static': true, onsubmit: attempt(async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    try { await api('POST', `/api/projects/${S.id}/board`, { text }); } catch (x) { input.value = text; throw x; }
    await loadState();
  }) }, input, h('button', { class: 'round small', 'aria-label': 'Publicar' }, icon('send')));
}
function boardView(r) {
  if (r.status === 'proposed') return null; // el debate ya está en la conversación, y aquí taparía «Aprobar»
  const posts = r.board ?? [], live = r.status === 'running', key = `b${r.id}`, all = S.open.has(key), few = live ? 5 : 2;
  if (!posts.length && !live) return null;
  // Lo que sigue abierto se ve siempre, aunque hayan escrito más cosas después.
  const shown = all ? posts : posts.filter((p, i) => i >= posts.length - few || (live && p.open)), more = posts.length > shown.length || all, held = live ? posts.filter((p) => p.open).length : 0;
  return h('section', { class: 'board', key: 'board', 'aria-label': 'Tablón' },
    h('header', { key: 'bh' }, h('h3', {}, 'Tablón', held > 0 && h('small', {}, `${held} sin resolver`)), more && h('button', { type: 'button', class: 'text-btn', 'aria-expanded': String(all), onclick: toggle(key) }, all ? 'Ver menos' : `Ver los ${posts.length}`)),
    posts.length ? h('ol', { key: 'bl' }, shown.map((p) => h('li', { class: `${p.author} ${p.kind}${p.open && live ? ' open' : ''}`, key: `p${p.id}` }, h('p', { class: 'by' }, h('b', {}, p.author === 'user' ? 'Tú' : p.who, p.to_who && h('span', {}, ` a ${p.to_who}`)), TALK[p.kind] && h('em', {}, TALK[p.kind]), h('time', {}, clock(p.created_at))), md(p.text))))
      : h('p', { class: 'mute', key: 'be' }, 'Aquí se hablan mientras trabajan. Aún no han escrito nada.'),
    live && boardForm());
}
function runBody(r) {
  const post = async (a) => { await api('POST', `/api/runs/${r.id}/${a}`); await loadState(); };
  // Si continuó otro trabajo terminado, comparten rama: se van los dos.
  const before = r.branch ? S.data.runs.filter((x) => x.id !== r.id && x.status === 'continued' && x.branch === r.branch).map((x) => `«${x.title}»`) : [];
  const askDrop = `Se borran la rama y los cambios de las IAs, y no se pueden recuperar.${before.length ? ` También lo que quedó sin integrar de ${before.join(', ')}, porque este trabajo lo continuaba.` : ''} Tu proyecto no cambia.`;
  const drop = () => holdBtn('Descartar', 'trash', async () => { await post('discard'); }, askDrop, 'quiet danger');
  const b = (l, ic, f, cls) => btn(l, ic, f, { cls, key: `${l}${r.id}` });
  const base = r.status === 'proposed' && S.data.runs.find((x) => x.status === 'running') || S.data.runs.find((x) => x.status === 'paused');
  const go = (body) => async () => { burst(34); try { await api('POST', `/api/runs/${r.id}/approve`, body); await loadState(); } finally { S.prep = null; renderChat(); } };
  // Si no se pudo integrar, el propio trabajo dice por qué y lleva el botón que lo arregla.
  const fix = r.status === 'ready' && ({ choque: () => b('Que lo junten las IAs', 'swap', () => post('solve')), permisos: () => (AWAY ? null : b('Arreglar permisos', 'check', unlockFiles)) })[r.trouble]?.();
  const actions = {
    proposed: () => [b(!base ? 'Aprobar y empezar' : base.status === 'running' ? 'Añadir al trabajo' : 'Añadir y reanudar', 'play', go({})), base?.status === 'paused' && b('Empezar aparte', 'plus', go({ apart: true }), 'quiet'), b('Rechazar', 'close', () => post('reject'), 'quiet')].filter(Boolean),
    running: () => [b('Parar y guardar', 'pause', () => post('pause'), 'quiet')],
    paused: () => [b('Reanudar', 'play', () => post('resume')), b('Ver cambios', 'open', () => diffDialog(r), 'quiet'), drop()],
    ready: () => [fix, b('Ver cambios', 'open', () => diffDialog(r), fix ? 'quiet' : ''), r.trouble !== 'choque' && holdBtn('Integrar', 'merge', async (x, y) => { await post('merge'); particles(x, y, [COLORS.claude, COLORS.codex, COLORS.ok], 90); }, 'Los cambios pasan a la rama principal de tu proyecto.', 'go'), drop()].filter(Boolean),
  }[r.status]?.() ?? [];
  const both = new Set(r.tasks.map((t) => t.provider)).size > 1 || r.status === 'proposed';
  return [
    h('ol', { class: `lanes ${both ? '' : 'solo'}`, key: 'lanes' }, r.tasks.map((t) => taskCard(r, t))),
    boardView(r),
    ['ready', 'merged'].includes(r.status) && r.proof?.bad && h('p', { class: 'self-note', key: 'pf', role: 'note' }, icon('bang'), h('span', {}, h('b', {}, 'Las pruebas fallan. '), `«${r.proof.text}» pasaba antes de este trabajo y ahora no. Mira bien los cambios antes de integrar.`)),
    r.status === 'ready' && r.trouble && h('div', { class: 'self-note', key: 'tr', role: 'alert' }, icon('bang'), h('span', {}, h('b', {}, 'No se ha podido integrar. '), r.error, r.trouble === 'permisos' && (AWAY ? ' Se arregla desde tu ordenador.' : ' Al arreglarlo, Windows te pedirá permiso de administrador.'))),
    r.error && r.status === 'paused' && !r.tasks.some((t) => t.error === r.error) && h('p', { class: 'bad note', key: 'err' }, r.error),
    selfNote(r),
    // Solo antes de empezar: después, este sitio es de los botones.
    r.status === 'proposed' && S.prep?.runId === r.id ? h('footer', { key: 'fp' }, prepView(S.prep, S.prep.since)) : actions.length > 0 && h('footer', { class: 'btns', key: 'f' }, actions),
  ];
}
function progress(r) {
  const n = r.tasks.filter((t) => t.status === 'done').length;
  return h('div', { class: 'steps', role: 'progressbar', 'aria-label': 'Tareas hechas', 'aria-valuemin': 0, 'aria-valuemax': r.tasks.length, 'aria-valuenow': n, key: 'pr' }, r.tasks.map((t) => h('i', { class: `${t.provider} ${t.status}`, key: `s${t.id}` })));
}
/** Avance al preparar una carpeta o la copia de un trabajo. */
const preparing = new Map();
const PREP = { scan: 'Mirando qué hay en la carpeta…', copy: 'Copiando archivos…', save: 'Guardando el punto de partida…', tree: 'Creando la copia de trabajo…', heavy: 'Copiando los archivos pesados…' };
function prepView(e, since) {
  const v = e.total ? Math.min(99, Math.round(e.part * 100)) : null;
  return h('div', { class: 'work', key: 'prep' },
    h('div', {}, h('span', {}, PREP[e.phase]), v != null && roll(v, ' %')),
    h('div', { class: `loading ${v == null ? 'scan' : ''}`, role: 'progressbar', 'aria-label': PREP[e.phase], 'aria-valuenow': v }, h('i', { style: { '--v': v ?? 0 } })),
    h('small', {}, h('span', {}, v == null ? '' : `${num(e.done)} de ${num(e.total)} archivos. `), 'Lleva ', h('time-run', { since })));
}
/** Recupera los archivos que Windows no deja leer. */
async function unlockFiles() {
  const { count, files } = await api('POST', `/api/projects/${S.id}/locked`, { fix: true });
  await loadState();
  toast(count ? `${count === 1 ? 'Queda 1' : `Quedan ${count}`} sin arreglar, por ejemplo «${files[0]}». Vuelve a intentarlo.` : 'Permisos arreglados. Ya puedes integrar.', { bad: count > 0 });
}
async function checkFiles() {
  toast('Mirando tus archivos…');
  const { count, files } = await api('POST', `/api/projects/${S.id}/locked`);
  toast(count ? `Windows no te deja leer ${count === 1 ? `«${files[0]}»` : `${count} archivos o carpetas, como «${files[0]}»`}.` : 'Todo bien: LinkAIs puede leer todos tus archivos.', count ? { bad: true, action: 'Arreglar', run: attempt(unlockFiles) } : {});
}
/** El trabajo abierto se queda en su sitio de la conversación; esta barra lo deja siempre a mano. */
const openJob = () => { const f = (...s) => S.data?.runs.find((r) => s.includes(r.status)); return f('proposed') ?? f('running') ?? f('paused', 'ready') ?? null; };
const cardOf = (r) => $('login').querySelector(`.run[data-key="r${r.id}"]`);
const goalPost = (b) => attempt(async () => { await api('POST', `/api/projects/${S.id}/goal`, b); await loadState(); });
/** El objetivo en marcha: cuánto lleva, y cómo pararlo o seguir. */
function goalBar(g, r) {
  const on = g.state === 'on', n = r?.status === 'running' ? r.tasks.filter((t) => t.status === 'done').length / (r.tasks.length || 1) * 100 : null;
  const see = () => (r && cardOf(r) ? cardOf(r).scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }) : dialog('', h('div', {}, h('h2', {}, 'Objetivo'), md(g.text), h('div', { class: 'btns' }, cancel('Cerrar')))));
  return [h('button', { type: 'button', key: 'b', title: g.text, onclick: see },
    h('span', { class: 'lamp', key: 'l' }, !on ? icon('pause') : n != null ? ring(n, null, 'codex') : h('i', { class: 'spin' })),
    h('span', { class: 'who', key: 'w' }, h('b', {}, on ? `Sin parar${g.rounds ? `, vuelta ${g.rounds}` : ''}` : 'Objetivo en pausa'), h('small', {}, on ? g.text : g.why || g.text))),
  on ? h('button', { type: 'button', class: 'go', key: 'stop', onclick: goalPost({ do: 'stop' }) }, 'Parar') : h('button', { type: 'button', class: 'go', key: 'go', onclick: goalPost({ do: 'resume' }) }, 'Seguir'),
  !on && h('button', { type: 'button', class: 'round small', key: 'x', 'aria-label': 'Quitar el objetivo', title: 'Quitar el objetivo', onclick: goalPost({ do: 'clear' }) }, icon('close'))].filter(Boolean);
}
const autoOn = () => !!S.data?.project.settings.auto;
const setAuto = async (on, id = S.id) => { await api('POST', `/api/projects/${id}/auto`, { on }); await loadState(); };
/** Aprobar solo: se explica al encenderlo; apagarlo es inmediato. */
function autoDialog() {
  if (!S.id) return newDialog();
  if (autoOn()) return attempt(async () => { await setAuto(false); toast('Vuelves a aprobar tú cada plan.'); })();
  const id = S.id; // un aviso puede cambiar de proyecto por detrás de la ventana
  dialog('', formOf(async () => { await setAuto(true, id); toast('Activado. Vale desde el próximo plan.'); },
    h('h2', {}, 'Aprobar todo solo'), h('p', {}, `En «${S.data?.project.name ?? 'este proyecto'}», los planes empezarán sin preguntarte. Lo que pase la revisión se integrará en tu carpeta.`),
    h('ul', { class: 'plain' }, h('li', {}, 'Si la revisión ve problemas, no se integra y decides tú.'), h('li', {}, 'También podrán usar los conectores que tengas activados, y lo que cambien fuera no se deshace.'), h('li', {}, 'Lo que ya estaba esperando sigue esperándote.')),
    h('div', { class: 'btns' }, h('button', { class: 'btn' }, icon('check'), h('span', {}, 'Activar')), cancel())));
}
function goalDialog(text = '') {
  if (!S.id) return newDialog();
  if (clips.busy()) return toast('Espera a que terminen de subir los archivos.');
  const id = S.id, files = clips.ready(), n = files.length, wasAuto = autoOn();
  if (S.data?.project.goal?.state === 'on') return toast('Ya hay un objetivo en marcha. Páralo antes de poner otro.', { bad: true });
  const lim = (id) => { const l = S.quota?.[id]?.limits; return l && `${NAMES[id]}, ${Math.min(l.short, l.week)} %`; }, caps = ['claude', 'codex'].map(lim).filter(Boolean).join(' y ');
  const area = h('textarea', { name: 'text', id: 'g-text', rows: 5, required: true, maxlength: 4000, value: text, placeholder: 'Por ejemplo: que la tienda acepte cupones, que funcione en el móvil y que pasen todas las pruebas.' });
  dialog('', formOf(async (f) => {
    if (f.has('auto') !== wasAuto) await setAuto(f.has('auto'), id);
    await api('POST', `/api/projects/${id}/goal`, { text: f.get('text'), files: files.map((x) => x.id) });
    clips.clear(id);
    emptied(id, text);
    go({ id, tab: 'chat' }); await loadState(true);
  }, h('h2', {}, 'No parar hasta el objetivo'), h('p', {}, 'Planifican, trabajan, comprueban qué falta y vuelven a empezar, sin preguntarte. Paran al conseguirlo, al llegar a tu tope o si necesitan algo de ti.'),
    field('Objetivo', 'Di cómo se sabrá que está conseguido.', area), n > 0 && h('p', { class: 'mute' }, `Lleva ${n === 1 ? 'el archivo' : `los ${n} archivos`} que has adjuntado.`),
    sw('auto', autoOn(), 'Aprobar todo solo', 'Al conseguirlo, se integra en tu carpeta sin preguntarte. Si lo quitas, lo revisas tú antes.'),
    h('p', { class: 'mute' }, `Puede gastar mucha cuota${caps ? `: hasta tus topes (${caps})` : ''}. Se cambian en Consumo.`),
    h('div', { class: 'btns' }, h('button', { class: 'btn' }, icon('play'), h('span', {}, 'Empezar')), cancel())));
  area.focus();
}
const both = (r) => r.tasks.filter((t) => t.status === 'running').length;
function renderJob() {
  const goal = S.tab === 'chat' && S.data?.project.goal, r = S.tab === 'chat' && openJob(), card = r && cardOf(r);
  const push = goal && goal.state !== 'done';
  $('v-chat').classList.toggle('has-job', !!r || !!push); $('job').classList.toggle('goal', !!push);
  if (push) { $('job').hidden = false; return morphKids($('job'), goalBar(goal, r)); }
  let seen = true;
  if (card) { const a = card.getBoundingClientRect(), b = $('log').getBoundingClientRect(), end = $('composer').getBoundingClientRect().top; seen = Math.min(a.bottom, end) - Math.max(a.top, b.top, AWAY || innerWidth <= 900 ? $('nav').getBoundingClientRect().bottom : 0) > 90; }
  $('job').hidden = !r || seen;
  if (!r) return;
  const n = r.tasks.filter((t) => t.status === 'done').length;
  morphKids($('job'), [h('button', { type: 'button', key: 'b', onclick: () => cardOf(r)?.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }) },
    h('span', { class: 'lamp', key: 'l' }, r.status === 'running' ? ring(n / (r.tasks.length || 1) * 100, null, 'codex') : icon({ proposed: 'bang', paused: 'pause', ready: 'check' }[r.status])),
    h('span', { class: 'who', key: 'w' }, h('b', {}, r.title), h('small', {}, r.trouble && r.status === 'ready' ? 'No se ha podido integrar' : r.status === 'running' ? `${both(r) > 1 ? `${both(r)} a la vez` : 'Trabajando'}, ${n} de ${r.tasks.length} tareas` : RUN[r.status])),
    h('span', { class: 'go', key: 'g' }, r.status === 'proposed' ? 'Ver plan' : 'Ver trabajo'))]);
}
function runCard(r) {
  const n = r.tasks.filter((t) => t.status === 'done').length;
  return h('article', { class: 'run', key: `r${r.id}`, 'data-flip': true },
    h('header', { key: 'h' }, h('div', {}, h('h2', {}, r.title), h('span', { class: `chip ${r.status}` }, RUN[r.status])), md(r.summary),
      !['proposed', 'discarded'].includes(r.status) && h('div', { class: 'meter', key: 'm' }, progress(r), h('span', {}, roll(n), ` de ${r.tasks.length}`))),
    runBody(r));
}

/* Conversación */
const STEPS = { all: [['buscar', 'Buscar archivos'], ['pensar', 'Preparar respuesta'], ['opinar', 'Debatir el reparto']], local: [['buscar', 'Buscar archivos'], ['pensar', 'Contesta la IA local']], context: [['buscar', 'Buscar archivos'], ['pensar', 'Escribir el contexto']], goal: [['buscar', 'Mirar el proyecto'], ['pensar', 'Ver qué falta'], ['opinar', 'Debatir con la otra IA']] };
/** Lo que la IA local ha preparado para las grandes. Se lee, se corrige y se decide si lo usan. */
function contextCard(m) {
  const save = (b) => api('POST', `/api/projects/${S.id}/context`, { message: m.id, ...b }).then(() => loadState()), key = `c${m.id}`, open = S.open.has(key);
  const edit = () => dialog('wide', formOf(async (f) => save({ text: f.get('text') }), h('h2', {}, 'Corregir el contexto'), h('div', { class: 'field' }, h('textarea', { name: 'text', rows: 16, maxlength: 20000, required: true, 'aria-label': 'Contexto', value: m.text })), h('div', { class: 'btns' }, h('button', { class: 'btn' }, icon('check'), h('span', {}, 'Guardar')), cancel())));
  return h('article', { class: `run context ${m.meta.use ? 'on' : ''}`, key: `m${m.id}`, 'data-flip': true },
    h('header', {}, h('div', {}, h('h3', {}, icon('jobs'), 'Contexto de la IA local'), h('span', { class: `chip ${m.meta.use ? 'proposed' : ''}` }, m.meta.use ? 'Lo leen Claude y Codex' : 'Sin usar'))),
    h('div', { class: `doc ${open || m.text.length < 900 ? 'open' : ''}` }, md(m.text)),
    h('footer', { class: 'btns' }, m.text.length >= 900 && h('button', { type: 'button', class: 'btn quiet', key: 'more', 'aria-expanded': String(open), onclick: toggle(key) }, icon(open ? 'up' : 'down'), h('span', {}, open ? 'Ver menos' : 'Ver entero')),
      btn(m.meta.use ? 'No usarlo' : 'Pasárselo a Claude y Codex', m.meta.use ? 'close' : 'send', () => save({ use: !m.meta.use }), { cls: m.meta.use ? 'quiet' : '', key: `use${m.id}` }),
      h('button', { type: 'button', class: 'btn quiet', key: 'edit', onclick: edit }, h('span', {}, 'Corregir')),
      h('button', { type: 'button', class: 'btn quiet', key: 'copy', onclick: attempt(async () => { await navigator.clipboard.writeText(m.text); toast('Copiado en Markdown.'); }) }, h('span', {}, 'Copiar'))));
}
/** Sin ninguna IA con sesión no se puede hacer nada: se dice aquí mismo y con el botón que lo arregla. */
function noAI() {
  const off = (id) => { const q = S.quota?.[id], all = q?.accounts?.length ? q.accounts : [q]; return !!q && all.every((x) => x.error && !x.windows?.length); };
  if (S.offline || !off('claude') || !off('codex')) return null;
  return h('article', { class: 'run', key: 'noai', role: 'status' }, h('header', {}, h('div', {}, h('h3', {}, 'No llego ni a Claude ni a Codex'), h('p', { class: 'mute' }, 'Lo normal es que falte iniciar sesión en este ordenador. Con una de las dos basta para empezar.'))),
    h('footer', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: () => help.show() }, icon('link'), h('span', {}, 'Conectar'))));
}
function renderChat(bottom) {
  const box = $('log'), inner = $('login');
  const stick = bottom || Math.abs(box.scrollTop - (S.rest ?? -1e4)) < 120 || box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  let items;
  if (S.projects && !S.id) items = [empty('Añade tu primer proyecto', 'Elige una carpeta nueva o un repositorio que ya tengas. Tú cuentas lo que quieres; Claude y Codex se reparten el trabajo y te enseñan el plan antes de empezar.', h('button', { class: 'btn', onclick: newDialog }, icon('plus'), h('span', {}, 'Añadir proyecto'))), noAI()].filter(Boolean);
  else if (!S.data) items = [h('div', { class: 'ghosts', key: 'gh', 'aria-label': 'Cargando' }, h('div', { class: 'r' }, sk('46%', '52px', '22px')), sk('22%', '14px'), sk('88%', '14px'), sk('71%', '14px'), sk('100%', '220px', '26px'))];
  else {
    const byId = Object.fromEntries(S.data.runs.map((r) => [r.id, r]));
    // Todo en el orden en que pasó: cada trabajo va tras lo último que se dijo de él, y lo que escribas, siempre abajo.
    const place = {};
    for (const m of S.data.messages) if (byId[m.run_id]) place[m.run_id] = m.id;
    const lost = S.data.runs.filter((r) => !place[r.id] && ['proposed', 'running', 'paused', 'ready'].includes(r.status)).reverse().map(runCard);
    items = S.data.messages.flatMap((m) => [message(m), place[m.run_id] === m.id && runCard(byId[m.run_id])]).filter(Boolean);
    items.unshift(...lost);
    function message(m) {
      if (m.author === 'plan') return null;
      if (m.meta?.context) return contextCard(m);
      const quiet = m.author === 'user' || m.author === 'system';
      return h('article', { class: `msg ${m.author}`, key: `m${m.id}`, 'data-flip': true }, h('h3', { class: quiet ? 'sr' : m.author }, NAMES[m.author]), sentFiles(S.id, m.meta?.files, S.offline), md(m.text), m.meta?.to && h('small', { class: 'to' }, m.meta.to === 'local' ? 'A la IA local' : 'Contexto para Claude y Codex'), m.meta?.goal && h('small', { class: 'to' }, 'Objetivo: no parar hasta conseguirlo'));
    }
    const wait = (m, text) => h('article', { class: 'msg user waits', key: `q${m.id}`, 'data-flip': true }, h('h3', { class: 'sr' }, 'Tú'), sentFiles(S.id, m.files, S.offline), md(m.text), h('small', {}, text));
    items.push(...(S.data.queued ?? []).map((m) => wait(m, 'En cola')), ...phone.pending(S.id).filter((m) => !S.data.queued?.some((q) => q.id === m.id)).map((m) => wait(m, S.offline ? 'Guardado en el móvil' : 'Enviando')));
    if (!items.length && !S.data.chatting) {
      const idea = (label, ic, text) => h('button', { class: 'btn quiet', onclick: () => { const el = $('msg'); el.value = text; el.focus(); draft(); } }, icon(ic), h('span', {}, label));
      items = [empty('¿Qué quieres construir?', 'Cuéntalo con tus palabras. Si falta algo importante, te preguntarán antes de proponer un plan.',
        idea('Entender el proyecto', 'search', 'Explícame cómo está organizado este proyecto y en qué estado está.'), idea('Buscar fallos', 'bang', 'Busca los fallos más importantes del proyecto y propón un plan para arreglarlos.'), idea('Añadir algo nuevo', 'plus', 'Quiero añadir '), h('button', { class: 'btn quiet', onclick: () => help.show() }, icon('help'), h('span', {}, 'Ver qué puedes hacer'))), phone.offer()].filter(Boolean);
    }
    const missing = noAI(); if (missing && !S.data.chatting) items.push(missing);
    if (S.data.chatting && !S.offline) {
      const STAGES = STEPS[S.data.kind ?? 'all'], at = Math.max(0, STAGES.findIndex(([s]) => s === (S.data.stage === 'cerrar' ? 'opinar' : S.data.stage)));
      items.push(h('div', { class: 'thinking', key: 'think', 'data-flip': true },
        h('ol', {}, STAGES.map(([s, label], i) => h('li', { key: s, class: i < at ? 'done' : i === at ? 'now' : '' }, h('i'), label))),
        h('div', { class: 'act' }, h('span', { 'data-act': 'chat' }, activity.chat ?? 'Leyendo el proyecto…'), S.data.since && h('time-run', { since: S.data.since }))));
    }
  }
  flip(box, () => { morphKids(inner, items); if (!S.data?.messages.length) box.scrollTop = 0; else if (stick) { box.scrollTop = restAt(box, inner); S.rest = box.scrollTop; } });
  renderJob();
}
/** El final, sin que un trabajo largo esconda el último mensaje. */
function restAt(box, inner) {
  const end = box.scrollHeight - box.clientHeight, m = inner.lastElementChild?.matches('.run') && inner.lastElementChild.previousElementSibling;
  return m ? Math.min(end, m.offsetTop - parseFloat(getComputedStyle(inner).paddingTop)) : end;
}
function buildDock() {
  $('dock').append(h('p', { id: 'away', role: 'status', hidden: true }, 'Tu ordenador no contesta. Lo que escribas se enviará cuando vuelva.'), h('div', { id: 'job', class: 'glass', hidden: true }), h('div', { id: 'plus', class: 'glass', role: 'menu', 'aria-label': 'Opciones del mensaje', hidden: true, onkeydown: (e) => {
    const all = [...$('plus').querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[(to + all.length) % all.length]?.focus(); }
  } }), h('form', { id: 'composer', class: 'glass', onsubmit: (e) => { e.preventDefault(); void send(e); } },
    h('button', { type: 'button', id: 'improve', class: 'round', 'aria-haspopup': 'menu', onclick: () => { if (talk.state() === 'on') return talk.cancel(); if (S.before) return improve(); S.menu = !S.menu; if (S.menu) loadLocal(); renderDock(); if (S.menu) $('plus').querySelector('button:not(:disabled)')?.focus({ preventScroll: true }); } }, h('img', { src: 'icon.svg', alt: '', width: 28, height: 28 }), icon('close')),
    clips.row, clips.picker, h('button', { type: 'button', id: 'clip', class: 'round', title: 'Adjuntar archivos', 'aria-label': 'Adjuntar archivos', onclick: () => clips.open() }, icon('clip')),
    h('label', { for: 'msg', class: 'sr' }, 'Mensaje'),
    h('textarea', { id: 'msg', rows: 1, maxlength: 20000, oninput: () => { S.before = null; draft(); }, onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } } }),
    h('span', { id: 'count', 'aria-live': 'polite' }),
    h('button', { type: 'button', id: 'mic', class: 'round', onclick: () => { S.menu = false; talk.mic(); } }, icon('mic')),
    h('button', { id: 'send', class: 'round solid' }, icon('send'))),
  h('p', { id: 'hold-help', class: 'sr' }, 'Mantén pulsado para confirmar.'));
  clips.listen($('msg'));
}
/** Ya se ha enviado: se vacía el borrador de ese proyecto, y la caja solo si aún tiene eso mismo. */
function emptied(id, text) {
  const d = store.get('drafts', {}), same = (x) => (x ?? '').trim() === text.trim();
  if (same(d[id])) { d[id] = ''; store.set('drafts', d); }
  if (S.id === id && same($('msg').value)) { $('msg').value = ''; S.before = null; draft(); }
}
function draft() { if (S.id) { const d = store.get('drafts', {}); d[S.id] = $('msg').value; store.set('drafts', d); } warm(); renderDock(); }
/** Carga la IA local mientras escribes, para que «Mejorar» no tenga que esperar. */
let warmed = 0;
function warm() {
  if ($('msg').value.trim().length < 8 || S.data?.chatting || Date.now() - warmed < 240_000 || !S.local?.roles.find((r) => r.id === 'fast')?.ready) return;
  warmed = Date.now();
  api('POST', '/api/local/warm').catch(() => {});
}
function renderDock() {
  const n = $('msg').value.trim().length, busy = !!S.data?.chatting && S.data.kind !== 'goal' && !S.offline;
  $('dock').hidden = !S.id;
  clips.draw();
  $('away').hidden = !S.offline;
  const fast = S.local?.roles.find((r) => r.id === 'fast')?.ready, narrow = innerWidth < 480;
  const voice = talk.state(), hearing = voice === 'on';
  $('composer').classList.toggle('to-local', !!S.to); $('composer').classList.toggle('hearing', hearing);
  $('msg').placeholder = hearing ? 'Te escucho…' : voice === 'writing' ? 'Pasándolo a texto…' : S.to === 'local' ? 'Pregunta a la IA local' : S.to === 'context' ? (narrow ? '¿Sobre qué?' : '¿Sobre qué preparo el contexto?') : autoOn() ? (narrow ? 'Pide: se hace solo' : 'Pide un trabajo: se aprueba e integra solo') : narrow ? 'Pide o pregunta' : 'Pide un trabajo o pregunta algo';
  const k = $('mic');
  k.className = `round ${hearing ? 'on' : ''} ${voice === 'writing' ? 'spin' : ''}`; k.disabled = voice === 'writing' || voice === 'asking';
  k.firstChild.setAttribute('name', hearing ? 'check' : voice === 'writing' ? 'refresh' : 'mic');
  k.title = hearing ? 'Terminar y pasar a texto' : 'Hablar en vez de escribir'; k.setAttribute('aria-label', k.title);
  $('plus').hidden = !S.menu; $('improve').setAttribute('aria-expanded', String(S.menu));
  if (S.menu) morphKids($('plus'), plusMenu(fast, n));
  const s = $('send');
  const stop = busy && !n && !clips.count();
  s.firstChild.setAttribute('name', stop ? 'stop' : 'send');
  s.setAttribute('aria-label', stop ? 'Cancelar respuesta' : 'Enviar'); s.title = busy && !stop ? 'Enviar cuando terminen' : '';
  s.classList.toggle('ready', busy || n > 0 || clips.count() > 0);
  const b = $('improve');
  b.disabled = S.improving; b.classList.toggle('spin', S.improving); b.classList.toggle('undo', !!S.before || hearing);
  const label = hearing ? 'Descartar la grabación' : S.before ? 'Volver a mi texto' : 'Quién contesta y más opciones';
  b.title = label; b.setAttribute('aria-label', label);
  const left = 20000 - $('msg').value.length;
  if (hearing) { if (!$('count').querySelector('time-run')) $('count').replaceChildren(h('time-run', { since: talk.since() })); } else $('count').textContent = left < 2000 ? `Quedan ${left}` : '';
}
/** Lo que se puede hacer con el mensaje: a quién va y ayudas de la IA local. */
function plusMenu(fast, n) {
  const pick = (f) => () => { S.menu = false; f(); renderDock(); }, to = (v) => pick(() => { S.to = v; $('msg').focus(); });
  const item = (key, ic, label, hint, onclick, { on, off } = {}) => h('button', { type: 'button', role: on === undefined ? 'menuitem' : 'menuitemradio', key, disabled: !!off, 'aria-checked': on === undefined ? null : String(on), onclick }, h('span', { class: `lamp ${key === 'all' ? '' : 'local on'}` }, icon(ic)), h('span', {}, h('b', {}, label), h('small', {}, hint)), on && icon('check'));
  const ready = S.local?.roles.find((r) => r.id === 'deep')?.ready;
  return [item('files', 'clip', 'Adjuntar archivos', 'Fotos, documentos, ZIP… hasta 100 MB cada uno', pick(clips.open)),
    item('all', 'chat', 'Claude y Codex', 'Planifican, programan y revisan', to(null), { on: !S.to }),
    ready ? item('local', 'local', 'IA local', 'Contesta en tu ordenador, gratis', to('local'), { on: S.to === 'local' }) : null,
    ready ? item('context', 'jobs', 'Preparar contexto', 'Un resumen para Claude y Codex', to('context'), { on: S.to === 'context' }) : null,
    fast ? item('improve', 'spark', 'Mejorar mi texto', n < 8 ? 'Escribe antes tu petición' : 'La IA local ordena lo que has escrito', pick(improve), { off: n < 8 }) : null,
    h('p', { key: 'solo', role: 'presentation' }, 'Sin preguntarte'),
    item('auto', 'check', 'Aprobar todo solo', autoOn() ? 'Activado. Pulsa para quitarlo' : 'Los planes empiezan y se integran solos', pick(autoDialog), { on: autoOn() }),
    item('goal', 'refresh', 'No parar hasta el objetivo', 'Dan vueltas hasta conseguirlo o llegar a tu tope', pick(() => goalDialog($('msg').value.trim()))),
    ready ? null : item('connect', 'link', 'Conectar una IA local', 'LM Studio u Ollama, gratis y sin gastar cuota', pick(talk.openLocal))].filter(Boolean);
}
/** El texto dictado se añade a lo que ya hubiera, sin enviarlo. */
function insertText(projectId, text) {
  const join = (old) => (old.trim() ? `${old.trimEnd()} ${text}` : text);
  if (projectId !== S.id) { const d = store.get('drafts', {}); d[projectId] = join(d[projectId] ?? ''); store.set('drafts', d); return toast('He dejado lo que has dicho en el borrador de ese proyecto.'); }
  const el = $('msg');
  el.value = join(el.value).slice(0, 20000); S.before = null; draft();
  el.scrollTop = el.scrollHeight; if (!AWAY) el.focus();
}
async function improve() {
  const el = $('msg');
  if (S.before) { el.value = S.before; S.before = null; return draft(); }
  const old = el.value, id = S.id;
  S.improving = true; renderDock();
  const slow = setTimeout(() => toast('La IA local se está cargando. Solo tarda la primera vez.'), 4000);
  try {
    const { text } = await api('POST', `/api/projects/${id}/improve`, { text: old });
    if (S.id !== id || el.value !== old) return;
    el.value = text; draft(); S.before = old;
    el.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 500, easing: SOFT });
  } catch (e) { toast(e.message, { bad: true }); } finally { clearTimeout(slow); S.improving = false; renderDock(); }
}
const shake = (el) => { el.animate({ translate: ['0', '-9px', '8px', '-5px', '3px', '0'] }, { duration: reduced() ? 0 : 380 }); };
let posting = ''; // lo que se está enviando: pulsar dos veces no lo manda dos veces
async function send(e) {
  const el = $('msg'), busy = S.data?.chatting && S.data.kind !== 'goal' && !S.offline;
  // Con algo escrito, se manda y espera su turno. El botón solo corta la respuesta con la caja vacía.
  if (busy && !el.value.trim() && !clips.count()) return e && attempt(() => api('POST', `/api/projects/${S.id}/cancel`))();
  if (clips.busy()) { shake($('composer')); return toast('Espera a que terminen de subir los archivos.'); }
  if (clips.failed()) { shake($('composer')); return toast('Hay un archivo sin subir. Reinténtalo o quítalo.', { bad: true }); }
  const files = clips.ready();
  if (!el.value.trim() && !files.length) { shake($('composer')); return el.focus(); }
  delete activity.chat;
  S.menu = false;
  // Preparar un contexto es una petición suelta; hablar con la IA local sigue hasta que cambies.
  const id = S.id, text = el.value, to = S.to ?? undefined, sent = () => { clips.clear(id); emptied(id, text); if (S.id === id && S.to === 'context') S.to = null; renderDock(); };
  if (AWAY) { sent(); await phone.queue(id, text.trim() || 'Mira lo que te adjunto.', to, files); return; }
  if (posting === `${id} ${text}`) return;
  posting = `${id} ${text}`;
  try {
    await api('POST', `/api/projects/${id}/messages`, { id: crypto.randomUUID(), text: text.trim() || 'Mira lo que te adjunto.', to, files: files.map((f) => f.id) });
    const r = $('send').getBoundingClientRect(); particles(r.left + r.width / 2, r.top + r.height / 2, S.to ? [COLORS.local] : [COLORS.claude, COLORS.codex], 16);
    sent(); posting = '';
    await loadState(true);
  } catch (x) { shake($('composer')); toast(x.message, { bad: true }); } finally { posting = ''; }
}

/* Trabajos: lista ordenable */
const inner = (v) => $(`v-${v}`).querySelector('.inner');
const skeleton = () => (S.offline ? [h('p', { class: 'mute', key: 'gh', role: 'status' }, 'Tu ordenador no contesta. Esto se verá en cuanto vuelva.')] : [h('div', { class: 'ghosts', key: 'gh' }, sk('38%', '34px'), sk('100%', '92px', '22px'), sk('100%', '92px', '22px'), sk('100%', '92px', '22px'))]);
function segmented(name, options, value, set) {
  return h('div', { class: 'seg', role: 'radiogroup', 'aria-label': name, key: name, style: { '--on': options.findIndex(([v]) => v === value), '--n': options.length } }, h('span', { class: 'pill' }),
    options.map(([v, l]) => h('button', { type: 'button', role: 'radio', key: v, 'aria-checked': String(v === value), onclick: () => set(v) }, l)));
}
async function loadRecord() { S.record = await api('GET', '/api/record').catch(() => S.record); if (S.tab === 'jobs') render(); }
/** Cómo le va a cada IA de verdad. Es lo mismo que ve quien coordina al repartir. */
function score() {
  const of = (id) => (S.record ?? []).filter((r) => r.provider === id).reduce((a, r) => ({ n: a.n + r.n, reviewed: a.reviewed + r.reviewed, first: a.first + r.first, ms: a.ms + r.ms * r.n, tokens: a.tokens + r.tokens * r.n }), { n: 0, reviewed: 0, first: 0, ms: 0, tokens: 0 });
  const both = ['claude', 'codex'].map((id) => [id, of(id)]);
  if (both.every(([, x]) => !x.n)) return null;
  return h('div', { class: 'score', key: 'score', 'data-flip': true }, both.map(([id, x]) => h('section', { class: 'panel', key: id },
    h('span', { class: 'big' }, x.reviewed ? roll(x.first / x.reviewed * 100, ' %') : '—'),
    h('h3', {}, h('i', { class: `dot ${id}` }), NAMES[id]),
    h('p', { class: 'mute' }, !x.n ? 'Aún no ha terminado ninguna tarea.' : `${x.reviewed ? `aprobado a la primera, ${x.first} de ${x.reviewed}` : 'sin cambios revisados todavía'}. De media, ${Math.max(1, Math.round(x.ms / x.n / 60000))} min y ${num(Math.round(x.tokens / x.n))} tokens por tarea.`))));
}
function renderJobs() {
  if (!S.data) return morphKids(inner('jobs'), skeleton());
  const sorts = { recent: (a, b) => b.id - a.id, state: (a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.id - a.id, spent: (a, b) => tokensOf(b) - tokensOf(a) || b.id - a.id };
  const runs = [...S.data.runs].sort(sorts[S.sort]);
  const max = Math.max(1, ...runs.map(tokensOf));
  const body = runs.length ? [
    h('div', { class: 'title', key: 't' }, h('h1', {}, 'Trabajos'), segmented('Ordenar', [['recent', 'Recientes'], ['state', 'Estado'], ['spent', 'Consumo']], S.sort, (v) => { S.sort = v; store.set('sort', v); render(); })),
    score(),
    ...runs.map((r) => {
      const key = `j${r.id}`, open = S.open.has(key), n = r.tasks.filter((t) => t.status === 'done').length;
      return h('article', { class: 'job', key, 'data-flip': true },
        h('button', { class: 'job-head', 'aria-expanded': String(open), onclick: toggle(key) },
          h('span', { class: 'who' }, h('b', {}, r.title), h('small', {}, `${day(r.created_at)} · ${n} de ${r.tasks.length} tareas`)),
          h('span', { class: 'spent' }, h('span', {}, roll(tokensOf(r)), ' tokens'), h('i', { style: { '--v': tokensOf(r) / max } })),
          h('span', { class: `chip ${r.status}` }, RUN[r.status]), icon(open ? 'up' : 'down')),
        expander(key, [md(r.summary), runBody(r)]));
    })] : [empty('Aún no hay trabajos', 'Cuando apruebes un plan aparecerá aquí, con lo que ha hecho cada IA y lo que ha gastado.', h('button', { class: 'btn', onclick: () => { go({ tab: 'chat' }); $('msg').focus(); } }, icon('chat'), h('span', {}, 'Pedir el primero')))];
  flip($('v-jobs').querySelector('.scroll'), () => morphKids(inner('jobs'), body.filter(Boolean)));
}

/* Consumo */
let limitTimer, limitsWere;
const saveLimits = () => api('PUT', '/api/limits', { claude: S.quota.claude.limits, codex: S.quota.codex.limits });
function setLimit(id, w, v) {
  limitsWere ??= { claude: { ...S.quota.claude.limits }, codex: { ...S.quota.codex.limits } };
  S.quota[id].limits[w] = v; render();
  clearTimeout(limitTimer);
  limitTimer = setTimeout(attempt(async () => {
    const was = limitsWere; limitsWere = null;
    await saveLimits();
    toast(v <= 0 ? `Con este tope LinkAIs no usará ${NAMES[id]}.` : 'Topes guardados.', { bad: v <= 0, action: 'Deshacer', run: async () => { for (const x of ['claude', 'codex']) S.quota[x].limits = was[x]; await saveLimits(); render(); } });
  }), 700);
}
const off = (id) => (S.quota[id].windows ?? []).some((w) => S.quota[id].limits[w.id] <= 0);
const inTime = (ms) => { const m = Math.max(1, Math.round((ms - Date.now()) / 60000)); return m < 60 ? `en ${m} min` : m < 1440 ? `en ${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `en ${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`; };
const room = (id) => { const w = tightest(id), q = S.quota[id]; return q.blocked || q.error || !w ? null : Math.round(q.limits[w.id] - w.pct); };
function verdict() {
  const [a, b] = ['claude', 'codex'].map(room);
  const none = ['claude', 'codex'].filter(off);
  if (none.length) return `Tienes ${none.map((x) => NAMES[x]).join(' y ')} en 0 %: LinkAIs no ${none.length > 1 ? 'los' : 'lo'} usa.`;
  if (a == null && b == null) return 'No puedo leer la cuota de ninguna de las dos IAs.';
  const out = ['claude', 'codex'].filter((id, i) => ([a, b][i] ?? 0) <= 0), near = ['claude', 'codex'].filter((id, i) => [a, b][i] > 0 && [a, b][i] <= 15);
  if (out.length === 2) return 'Las dos IAs están en tu tope. Los trabajos se quedan en pausa: los reanudas tú cuando se renueven.';
  if (out.length) return `${NAMES[out[0]]} no está disponible ahora: sus tareas pasan a ${NAMES[out[0] === 'claude' ? 'codex' : 'claude']}.`;
  if (near.length) return `Vas justo con ${near.map((x) => NAMES[x]).join(' y ')}: ${near.length > 1 ? 'les' : 'le'} queda poco hasta tu tope.`;
  return 'Vas con margen en las dos IAs.';
}
function tank(id) {
  const q = S.quota[id], left = room(id);
  const [cls, ic, label] = left == null || left <= 0 ? ['paused', 'bang', left == null ? 'Sin datos' : off(id) ? 'Sin usar' : 'En tu tope'] : left <= 15 ? ['proposed', 'bang', 'Cerca del tope'] : ['ready', 'check', 'Disponible'];
  return h('article', { class: `tank ${id}`, key: id },
    h('header', {}, h('h2', {}, h('i', { class: 'dot' }), NAMES[id], q.accounts?.length > 1 && h('small', {}, q.name ?? '')), h('span', { class: `chip ${cls}` }, icon(ic), label)),
    off(id) && h('p', { class: 'bad' }, `Has reservado toda la cuota, así que LinkAIs nunca usa ${NAMES[id]}. Mueve la barra para dejarle una parte.`),
    (q.error || q.blocked) && h('p', { class: 'bad' }, q.blocked ?? q.error),
    (q.windows ?? []).map((w) => {
      const lim = q.limits[w.id], rest = Math.round(lim - w.pct), L = showLeft(), span = w.id === 'week' ? 'de la semana' : `de las ${w.label}`;
      return h('div', { class: 'win', key: w.id },
        h('span', { class: 'big' }, roll(asShown(w.pct), ' %')),
        h('div', {}, h('div', { class: 'win-top' }, h('b', {}, `${L ? 'queda' : 'gastado'} ${span}`), w.resetsAt && h('span', { title: when(w.resetsAt) }, `Se renueva ${inTime(w.resetsAt)}`)),
          h('div', { class: 'bar', style: { '--v': Math.min(100, flipPct(w.pct)) / 100, '--lim': flipPct(lim) / 100 } }, h('i'), h('em'),
            h('input', { type: 'range', min: 0, max: 100, step: 1, value: flipPct(lim), 'aria-label': `${L ? 'Reserva' : 'Tope'} de ${NAMES[id]}, ${w.label}`, 'aria-valuetext': `${flipPct(lim)} %`, oninput: (e) => setLimit(id, w.id, flipPct(Number(e.target.value))) })),
          h('div', { class: 'win-top' }, h('span', {}, L ? 'Reservas: ' : 'Tu tope: ', roll(flipPct(lim), ' %')), h('span', {}, rest > 0 ? ['LinkAIs puede usar ', roll(rest, ' %')] : 'Tope alcanzado'))));
    }));
}
const readAgo = () => { const at = Math.min(...['claude', 'codex'].map((id) => S.quota?.[id]?.at ?? 0)); return at ? `Leída a las ${new Date(at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}.` : ''; };
async function refreshQuota() {
  S.reading = true; render();
  try {
    S.quota = await api('POST', '/api/quota/refresh', { project: S.id });
    const bad = ['claude', 'codex'].filter((id) => S.quota[id].error);
    toast(bad.length ? `No he podido leer la cuota de ${bad.map((id) => NAMES[id]).join(' y ')}.` : 'Cuota actualizada.', { bad: bad.length > 0 });
  } catch (e) { toast(e.message, { bad: true }); } finally { S.reading = false; render(); }
}
const WHO = ['claude', 'codex', 'local'];
function niceMax(n) { const p = 10 ** Math.floor(Math.log10(n)); return [1, 2, 4, 5, 10].map((x) => x * p).find((x) => x >= n); }
/** Tokens por día, apilados por IA. */
function daysChart(use) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(use.since); d.setDate(d.getDate() + i);
    const id = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const by = Object.fromEntries(WHO.map((p) => [p, use.daily.find((x) => x.day === id && x.provider === p)?.tokens ?? 0]));
    return { id, by, total: WHO.reduce((a, p) => a + by[p], 0), short: i === 6 ? 'Hoy' : d.toLocaleDateString('es', { weekday: 'short' }), long: d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }) };
  });
  const top = niceMax(Math.max(100, ...days.map((d) => d.total)));
  const peak = days.reduce((a, d) => (d.total > a.total ? d : a));
  if (S.table) return h('table', { key: 'table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Día'), WHO.map((p) => h('th', {}, NAMES[p])), h('th', {}, 'Total'))),
    h('tbody', {}, days.map((d) => h('tr', { key: d.id }, h('td', {}, d.short), WHO.map((p) => h('td', {}, num(d.by[p]))), h('td', {}, h('b', {}, num(d.total)))))));
  return h('div', { class: 'plot', key: 'plot' },
    [1, 0.5, 0].map((y) => h('span', { class: 'grid', key: `g${y}`, style: { bottom: `calc(26px + (100% - 48px)*${y})` } }, h('small', {}, num(top * y)))),
    h('div', { class: 'cols' }, days.map((d) => h('button', { type: 'button', key: d.id, class: 'col', 'aria-label': `${d.long}: ${num(d.total)} tokens` },
      h('span', { class: 'stack' }, d === peak && d.total > 0 && h('b', { key: 'cap' }, num(d.total)), [...WHO].reverse().map((p) => h('i', { key: p, class: p, style: { height: `${d.by[p] / top * 100}%`, 'min-height': d.by[p] ? '3px' : '0px' } }))),
      h('small', {}, d.short),
      h('span', { class: 'tip', 'aria-hidden': 'true', style: { '--h': d.total / top, '--cap': d === peak && d.total ? '26px' : '6px' } }, h('b', {}, d.long[0].toUpperCase() + d.long.slice(1)), WHO.filter((p) => d.by[p]).map((p) => h('span', {}, h('i', { class: `dot ${p}` }), NAMES[p], h('b', {}, num(d.by[p])))), WHO.filter((p) => d.by[p]).length > 1 && h('span', { class: 'sum' }, 'Total', h('b', {}, num(d.total))), !d.total && h('span', { class: 'mute' }, 'Sin consumo'))))));
}
function renderUsage() {
  const box = inner('usage'), use = S.use;
  if (!S.quota || !use) return morphKids(box, skeleton());
  const all = S.scope === 'all' || !S.id;
  const rows = all && use.projects.length ? use.projects : use.roles;
  const max = Math.max(1, ...rows.map((u) => u.tokens)), total = rows.reduce((a, u) => a + u.tokens, 0), L = S.local;
  flip($('v-usage').querySelector('.scroll'), () => morphKids(box, [
    h('div', { class: 'title', key: 't' }, h('div', {}, h('h1', {}, 'Consumo'), h('p', { class: 'mute' }, verdict())),
      h('div', { class: 'btns' }, segmented('Ver la cuota como', [['left', 'Me queda'], ['used', 'He gastado']], showLeft() ? 'left' : 'used', (v) => { store.set('quota', v); render(); }),
        h('button', { class: `round refresh ${S.reading ? 'spin' : ''}`, disabled: S.reading, 'aria-label': 'Actualizar la cuota', title: `Actualizar la cuota. ${readAgo()}`, onclick: refreshQuota }, icon('refresh')))),
    h('div', { class: 'tanks', key: 'k' }, tank('claude'), tank('codex')),
    h('div', { class: 'title sub', key: 's' }, h('h2', {}, roll(total), ' tokens en 7 días'),
      h('div', { class: 'btns' }, total > 0 && h('button', { class: 'text-btn', onclick: () => { S.table = !S.table; render(); } }, icon(S.table ? 'usage' : 'menu'), S.table ? 'Ver gráfica' : 'Ver tabla'),
        S.id && segmented('Qué proyectos', [['one', 'Este proyecto'], ['all', 'Todos']], all ? 'all' : 'one', (v) => { S.scope = v; render(); loadUse(); }))),
    h('div', { class: 'dash', key: 'd' },
      h('section', { class: 'panel', key: 'c' }, h('div', { class: 'legend' }, WHO.map((p) => h('span', { key: p }, h('i', { class: `dot ${p}` }), NAMES[p]))), daysChart(use)),
      h('section', { class: 'panel', key: 'r' }, h('h3', {}, all ? 'Por proyecto' : 'En qué se ha ido'),
        use.trimmed >= 1000 && h('p', { class: 'mute', title: 'LinkAIs quita lo repetido de la salida de los comandos antes de que la IA la lea. Cálculo aproximado, en todos tus proyectos.' }, `Ahorrados al recortar salidas: unos ${num(use.trimmed)} tokens.`),
        rows.length ? h('ul', { class: 'spend' }, rows.slice(0, 5).map((u) => h('li', { key: `${u.provider ?? ''}${u.name}`, 'data-flip': true, title: `${u.calls} ${u.calls === 1 ? 'llamada' : 'llamadas'}` }, h('span', {}, u.provider && h('i', { class: `dot ${u.provider}` }), u.name ?? 'Proyecto borrado'), h('b', {}, roll(u.tokens)), h('i', { class: `fillbar ${u.provider ?? ''}`, style: { '--v': u.tokens / max } })))) : h('p', { class: 'mute' }, 'Aún no se ha gastado nada. Aquí verás cuánto se va en planificar, programar y revisar.')),
      h('section', { class: 'panel', key: 'o' }, h('h3', {}, 'IAs locales, gratis'), !L?.running && h('p', { class: 'mute' }, L ? 'Ninguna conectada. Abre LM Studio u Ollama.' : 'Comprobando…'),
        h('ul', { class: 'models' }, (L?.roles ?? []).map((r) => h('li', { key: r.id, class: r.ready ? 'on' : '', title: r.does }, h('span', { class: `lamp local ${r.ready ? 'on' : ''}` }, icon({ deep: 'local', fast: 'spark', embed: 'search' }[r.id])), h('span', {}, h('b', {}, r.title), h('small', {}, r.model)), h('em', {}, r.ready ? 'Lista' : L.running ? 'Falta' : 'Apagada')))), h('div', { class: 'btns', key: 'lb', style: { 'margin-top': '14px' } }, h('button', { type: 'button', class: 'btn quiet', onclick: talk.openLocal }, icon('local'), h('span', {}, L?.running ? 'Elegir modelos' : 'Conectar'))))),
  ]));
}
async function loadUse() {
  const id = S.id, all = S.scope === 'all' || !id;
  const d = await api('GET', all ? '/api/usage' : `/api/projects/${id}/usage`).catch(() => null);
  if (d && id === S.id && all === (S.scope === 'all' || !S.id)) { S.use = d; if (S.tab === 'usage') render(); }
}

/* Ajustes */
let settingsFor = null;
const field = (label, hint, input) => h('label', { class: 'field' }, h('span', {}, label), hint && h('small', {}, hint), input);
const sw = (name, checked, label, hint, onchange) => h('label', { class: 'switch' }, h('span', {}, label, hint && h('small', {}, hint)), h('input', { type: 'checkbox', role: 'switch', name, id: `sw-${name}`, checked, onchange }));
function renderSettings() {
  if (!S.data || !S.models || !S.quota) return morphKids(inner('settings'), skeleton());
  if (S.links) $('links-list')?.fill?.();
  const theme = document.documentElement.dataset.theme ?? 'auto';
  const p = S.data.project;
  // Si algo cambia desde otra pantalla se vuelve a pintar, salvo que estés a medias: entonces no se toca lo que has escrito.
  const form = inner('settings').querySelector('#sform'), now = `${p.id}${JSON.stringify(p.settings)}`;
  if (form && (form.pid !== p.id || (settingsFor !== now && !form.dirty && !form.saving))) form.remove();
  if (!form?.dirty) settingsFor = now;
  morphKids(inner('settings'), [
    h('div', { class: 'title', key: 't' }, h('h1', {}, 'Ajustes')),
    inner('settings').querySelector('#sform') ? h('form', { key: 'sform' }) : settingsForm(p),
    accountsPanel(),
    h('section', { class: 'panel', key: 'mem' }, h('h2', {}, 'Memoria del proyecto'), h('p', { class: 'mute' }, 'Decisiones que Claude y Codex tienen siempre presentes. Se apuntan solas cuando decides algo en la conversación.'),
      p.memory.length > 0 && h('ul', { class: 'mem' }, p.memory.map((m) => h('li', { key: `m${m.id}`, 'data-flip': true }, h('span', {}, m.text), h('button', { class: 'round small', 'aria-label': `Olvidar: ${m.text}`, title: 'Olvidar', onclick: attempt(async () => { await api('POST', `/api/projects/${p.id}/forget`, { id: m.id }); await loadState(); toast('Olvidado.', { action: 'Deshacer', run: async () => { await api('POST', `/api/projects/${p.id}/memory`, { text: m.text }); await loadState(); } }); }) }, icon('close'))))),
      h('form', { class: 'addmem', key: 'add', onsubmit: attempt(async (e) => { e.preventDefault(); const el = $('mem-in'); await api('POST', `/api/projects/${p.id}/memory`, { text: el.value }); el.value = ''; await loadState(); }) }, h('input', { id: 'mem-in', maxlength: 300, required: true, 'aria-label': 'Nueva decisión', placeholder: 'Por ejemplo: usamos SQLite', autocomplete: 'off' }), h('button', { class: 'btn quiet' }, icon('plus'), h('span', {}, 'Apuntar')))),
    h('section', { class: 'panel', key: 'app' }, h('h2', {}, 'La plataforma'),
      h('div', { class: 'field' }, h('span', {}, 'Tema'), segmented('Tema', [['light', 'Claro'], ['dark', 'Oscuro'], ['auto', 'Sistema']], theme, (v) => setTheme(v, last.x || undefined, last.y || undefined))),
      !AWAY && h('div', { class: 'btns', key: 'tour', style: { 'margin-top': '16px' } }, h('button', { type: 'button', class: 'btn quiet', onclick: showTour }, icon('play'), h('span', {}, 'Ver el tutorial')), h('button', { type: 'button', class: 'btn quiet', onclick: () => help.show() }, icon('help'), h('span', {}, 'Qué puedes hacer')))),
    notices.panel(),
    h('section', { class: 'panel', key: 'talk' }, h('h2', {}, 'IA local y voz'), h('p', { class: 'mute' }, 'Las dos funcionan en tu ordenador, gratis y sin enviar nada fuera.'),
      h('div', { class: 'btns', style: { 'margin-top': '16px' } }, h('button', { type: 'button', class: 'btn quiet', onclick: talk.openLocal }, icon('local'), h('span', {}, 'LM Studio y Ollama')), h('button', { type: 'button', class: 'btn quiet', onclick: talk.openVoice }, icon('mic'), h('span', {}, 'Hablar por voz')))),
    h('section', { class: 'panel', key: 'phone' }, h('h2', {}, 'Móvil'), h('p', { class: 'mute' }, AWAY ? 'Instala LinkAIs para tenerla a mano y escribir aunque el ordenador esté apagado.' : 'Sigue tus proyectos desde el móvil. Tu ordenador hace de servidor y tú decides qué móviles entran.'),
      h('div', { class: 'btns', style: { 'margin-top': '16px' } }, AWAY ? h('button', { type: 'button', class: 'btn quiet', onclick: phone.install }, icon('plus'), h('span', {}, 'Cómo instalarla')) : h('button', { type: 'button', class: 'btn quiet', onclick: phone.open }, icon('phone'), h('span', {}, 'Conectar el móvil')))),
    h('section', { class: 'panel', key: 'out' }, h('h2', {}, 'Quitar de la lista'), h('p', { class: 'mute' }, 'Los archivos y el historial se conservan. Si vuelves a añadir la carpeta, todo sigue ahí.'), btn('Quitar proyecto', 'trash', () => archive(S.projects.find((x) => x.id === S.id)), { cls: 'quiet danger' })),
  ]);
}
/** Pega lo que te dé la web del servicio: LinkAIs lo entiende y lo guarda en Claude Code. */
function newConnector() {
  const id = S.id;
  dialog('', formOf(async (f) => {
    const { name } = await api('POST', '/api/connections', { name: f.get('name'), paste: f.get('paste') });
    if (id) {
      const s = (await api('GET', `/api/projects/${id}`)).project.settings;
      if (f.has('use')) await api('PUT', `/api/projects/${id}/settings`, { ...s, connections: [...new Set([...s.connections, name])] });
      const links = await api('GET', `/api/projects/${id}/connections`);
      if (S.id === id) { S.links = links; settingsFor = null; $('links-list')?.refresh(f.has('use') ? name : null); }
      await loadState();
    }
    toast(`«${name}» está añadido${id && f.has('use') ? ' y activo en este proyecto' : '. Actívalo en los Ajustes de cada proyecto'}.`);
  }, h('h2', {}, 'Añadir conector'), h('p', {}, 'Pega lo que te dé la web del servicio, tal cual. Vale una dirección, un comando o un bloque que empiece por { }.'),
  field('Conector', null, h('textarea', { name: 'paste', id: 'c-paste', rows: 4, required: true, maxlength: 8000, spellcheck: 'false', autocomplete: 'off', placeholder: 'https://…  o  npx -y …' })),
  field('Nombre', 'Si lo dejas vacío, se pone solo.', h('input', { name: 'name', id: 'c-name', maxlength: 60, autocomplete: 'off' })),
  S.id ? sw('use', true, `Usarlo en ${S.data?.project.name ?? 'este proyecto'}`, 'Las IAs podrán leer y cambiar datos de ese servicio en las tareas que apruebes.') : '',
  h('p', { class: 'mute' }, 'Se guarda en Claude Code, en tu ordenador. Añade solo conectores de sitios en los que confíes. Los que piden entrar con tu cuenta en una web puede que no funcionen; busca si ofrecen una clave.'),
  h('div', { class: 'btns' }, h('button', { class: 'btn' }, icon('link'), h('span', {}, 'Añadir')), cancel())));
}
/* Cuentas: cada una con su sesión. Se conectan delante del ordenador, en una ventana del programa oficial. */
function newAccount(provider) {
  dialog('', formOf(async (f) => { await api('POST', '/api/accounts', { provider, name: f.get('name') }); toast('Inicia sesión en la ventana que se ha abierto.'); await loadQuota(); },
    h('h2', {}, `Otra cuenta de ${NAMES[provider]}`), h('p', {}, `Se abrirá una ventana de ${NAMES[provider]} para que inicies sesión. LinkAIs no ve tu contraseña. Si el navegador entra solo en la cuenta que ya usas, cambia de cuenta ahí antes de aceptar.`),
    field('Nombre', 'Para reconocerla, por ejemplo Trabajo o Personal.', h('input', { name: 'name', required: true, maxlength: 30, autocomplete: 'off' })),
    h('div', { class: 'btns' }, h('button', { class: 'btn' }, icon('open'), h('span', {}, 'Iniciar sesión')), cancel())));
}
function accountsPanel() {
  return h('section', { class: 'panel', key: 'acc' }, h('h2', {}, 'Cuentas'), h('p', { class: 'mute' }, AWAY ? 'Se añaden y se quitan en tu ordenador.' : 'Puedes tener varias cuentas de cada IA, por ejemplo la personal y la del trabajo. En cada proyecto eliges cuál usa, y LinkAIs no salta de una a otra por su cuenta.'),
    ['claude', 'codex'].map((id) => h('div', { class: 'accounts', key: id }, h('h3', {}, h('i', { class: `dot ${id}` }), NAMES[id]),
      h('ul', { class: 'mem' }, (S.quota[id].accounts ?? []).map((a) => {
        const w = (a.windows ?? []).map((x) => `${asShown(x.pct)} % ${showLeft() ? 'libre' : 'gastado'} (${x.label.toLowerCase()})`).join(' · ');
        return h('li', { key: a.id }, h('span', {}, h('b', {}, a.name), h('small', { class: a.error && !a.opening ? 'bad' : '' }, a.opening ? 'Termina de iniciar sesión en la ventana abierta' : a.error ? 'Sin sesión o sin respuesta' : w || 'Conectada')),
          !AWAY && !a.opening && (a.error || a.id !== 'main') && btn(a.error ? 'Iniciar sesión' : 'Cambiar sesión', 'open', async () => { await api('POST', '/api/accounts/login', { provider: id, id: a.id }); toast('Inicia sesión en la ventana que se ha abierto.'); await loadQuota(); }, { cls: 'quiet', key: `in${id}${a.id}` }),
          !AWAY && !a.opening && a.id !== 'main' && h('button', { type: 'button', class: 'round small', 'aria-label': `Quitar la cuenta ${a.name}`, title: 'Quitar', onclick: () => confirmDialog('Quitar cuenta', `Se borra de este ordenador la sesión de «${a.name}». Tu cuenta de ${NAMES[id]} no cambia.`, () => api('POST', '/api/accounts/remove', { provider: id, id: a.id })) }, icon('trash')));
      })),
      !AWAY && h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn quiet', onclick: () => newAccount(id) }, icon('plus'), h('span', {}, `Añadir cuenta de ${NAMES[id]}`))))));
}
/** Los conectores. Codex tarda en decir los suyos: mientras, salen los que ya usa el proyecto y se puede guardar. */
function linkRows(used) {
  const rows = (on) => {
    const known = S.links ?? [];
    return [...known, ...on.filter((c) => !known.some((l) => l.name === c)).map((name) => ({ name, gone: true }))].map((l) => {
      const el = sw(`link-${l.name}`, on.includes(l.name), l.name, l.gone ? (S.links ? 'Ya no la encuentro en Claude ni en Codex.' : 'Activado en este proyecto') : `En ${l.from.map((x) => NAMES[x] ?? 'el proyecto').join(' y ')}${l.kind === 'http' ? ` · ${l.where}` : ' · en este ordenador'}`);
      Object.assign(el.querySelector('input'), { name: 'link', value: l.name });
      return h('li', {}, el);
    });
  };
  const box = h('li', { id: 'links-list' }, h('ul', { class: 'links' }, rows(used)), !S.links && h('p', { class: 'mute', role: 'status' }, 'Buscando tus conectores…'));
  box.refresh = (more) => { const on = [...box.querySelectorAll('input:checked')].map((x) => x.value); box.fill = null; box.replaceChildren(h('ul', { class: 'links' }, rows([...new Set([...on, more].filter(Boolean))]))); };
  if (!S.links) box.fill = () => box.refresh();
  return box;
}
function settingsForm(p) {
  const s = p.settings;
  const many = ['claude', 'codex'].filter((id) => S.quota[id].accounts?.length > 1 || s.accounts?.[id] !== 'main');
  const sel = h('select', { name: 'model', id: 's-model' });
  const fill = (who) => { sel.replaceChildren(...S.models[who].map((m) => h('option', { value: m.id, selected: m.id === s.coordinatorModel || (m.isDefault && who !== s.coordinator) }, m.id))); };
  fill(s.coordinator);
  const n = (name, value, min, max) => h('input', { type: 'number', name, id: `s-${name}`, value, min, max, required: true, inputmode: 'numeric' });
  const save = h('button', { class: 'btn' }, icon('check'), h('span', {}, 'Guardar cambios'));
  save.disabled = true;
  const msg = h('p', { class: 'bad', role: 'alert' });
  const dirty = () => { form.dirty = true; save.disabled = false; save.lastChild.textContent = 'Guardar cambios'; save.classList.remove('saved'); };
  const read = () => {
    const f = new FormData(form);
    return { coordinator: f.get('coordinator'), coordinatorModel: f.get('model'), secondOpinion: f.has('second'), notes: f.get('notes'), maxTasks: f.get('maxTasks'), parallel: f.get('parallel'), allow: { claude: f.has('see-claude'), codex: f.has('see-codex') }, web: f.has('web'), fast: f.has('fast'), auto: f.has('auto'), connections: f.getAll('link'), open: f.has('open'), weeklyTokens: { claude: f.get('tc'), codex: f.get('tx') }, accounts: Object.fromEntries(many.map((id) => [id, f.get(`acc-${id}`)])) };
  };
  const form = h('form', { id: 'sform', key: 'sform', 'data-static': true, class: 'panel', oninput: dirty, onsubmit: async (e) => {
    e.preventDefault();
    save.disabled = true; msg.textContent = ''; form.dirty = false; form.saving = true;
    try {
      // Solo se manda lo que has tocado aquí: lo demás puede haber cambiado en el móvil o en otra pantalla.
      const mine = read(), now = (await api('GET', `/api/projects/${p.id}`)).project.settings;
      const body = Object.fromEntries(Object.entries(mine).map(([k, v]) => [k, JSON.stringify(v) === JSON.stringify(first[k]) ? now[k] : v]));
      await api('PUT', `/api/projects/${p.id}/settings`, body);
      const outside = Object.keys(mine).some((k) => body[k] === now[k] && JSON.stringify(now[k]) !== JSON.stringify(s[k]));
      first = mine;
      if (S.id === p.id) await loadState();
      if (many.length) loadQuota();
      if (form.dirty) return;
      // Algo que no tocaste había cambiado fuera: se vuelve a pintar con lo que vale ahora.
      if (outside) { form.saving = false; settingsFor = null; render(); return toast('Guardado.'); }
      save.lastChild.textContent = 'Guardado'; save.classList.add('saved');
    } catch (x) { msg.textContent = x.message; dirty(); shake(form); } finally { form.saving = false; }
  } }, h('h2', {}, p.name), h('p', { class: 'mute' }, p.path),
  h('div', { class: 'two' }, field('Quién coordina', 'Lee el proyecto y propone el reparto.', h('select', { name: 'coordinator', id: 's-lead', onchange: (e) => fill(e.target.value) }, ['claude', 'codex'].map((id) => h('option', { value: id, selected: id === s.coordinator }, NAMES[id])))), field('Con qué modelo', 'Los más capaces gastan más.', sel)),
  many.length > 0 && h('div', { class: 'two' }, many.map((id) => field(`Cuenta de ${NAMES[id]}`, 'La que usa este proyecto.', h('select', { name: `acc-${id}`, id: `s-acc-${id}` }, [...(S.quota[id].accounts ?? []), ...((S.quota[id].accounts ?? []).some((a) => a.id === (s.accounts?.[id] ?? 'main')) ? [] : [{ id: s.accounts[id], name: 'Ya no existe: elige otra' }])].map((a) => h('option', { value: a.id, selected: a.id === (s.accounts?.[id] ?? 'main') }, a.name)))))),
  h('div', { class: 'two' }, field('Tokens de Claude por semana', '0 = sin tope propio.', n('tc', s.weeklyTokens.claude, 0, 1e9)), field('Tokens de Codex por semana', '0 = sin tope propio.', n('tx', s.weeklyTokens.codex, 0, 1e9))),
  h('p', { class: 'mute' }, 'Se comprueba antes de cada llamada: la que esté en marcha puede pasarse.'),
  h('div', { class: 'two' }, field('Escriben a la vez', 'De 1 a 5. Cada una en su copia. Más van antes, pero gastan más.', n('parallel', s.parallel ?? 3, 1, 5)), field('Máximo de tareas por plan', 'Las que no caben a la vez esperan su turno.', n('maxTasks', s.maxTasks, 1, 20))),
  sw('second', s.secondOpinion, 'Debatir el reparto', 'Antes de empezar, una propone, la otra contesta y la primera cierra. Quita rodeos y gasta poco.'),
  field('Notas para las IAs', 'Tecnologías, estilo, cosas que no deben tocar…', h('textarea', { name: 'notes', id: 's-notes', rows: 4, maxlength: 8000, value: s.notes })),
  sw('auto', s.auto, 'Aprobar todo solo', 'Los planes empiezan sin preguntarte y lo que pasa la revisión se integra en tu carpeta. Lo que no la pasa, te espera.'),
  sw('fast', s.fast !== false, 'Modo rápido de Codex', 'Si lo tienes puesto en tu Codex, LinkAIs también lo usa: falla menos por saturación, pero gasta más cuota.'),
  sw('open', s.open !== false, 'Claude puede ejecutar programas', 'Como en Claude Code: decide él qué es seguro y no te pregunta. Si lo quitas, solo usa una lista corta de comandos y puede quedarse a medias. Codex trabaja siempre en su zona aislada.'),
  h('h2', { id: 'links-title' }, 'Conexiones'), h('p', { class: 'mute' }, 'Los servidores MCP que ya tienes en Claude y Codex. Al activar uno, las dos IAs pueden usarlo, también para cambiar datos fuera del proyecto. El plan te dirá qué tarea lo usa antes de que lo apruebes.'),
  h('ul', { class: 'links' }, h('li', {}, sw('web', s.web, 'Buscar en internet', 'Para documentación y datos recientes. Las dos IAs, también al planificar.')), linkRows(s.connections)),
  !AWAY && h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn quiet', onclick: newConnector }, icon('plus'), h('span', {}, 'Añadir conector'))),
  h('h2', {}, 'Privacidad'), h('p', { class: 'mute' }, 'Quién puede recibir los archivos y mensajes de este proyecto. Si es de tu empresa, deja solo la IA que tenga autorizada.'),
  h('div', { class: 'two' }, sw('see-claude', s.allow.claude, 'Claude', 'Anthropic, con tu suscripción.'), sw('see-codex', s.allow.codex, 'Codex', 'OpenAI, con tu suscripción.')), msg, h('div', { class: 'btns' }, save));
  form.pid = p.id;
  let first = read();
  return form;
}

/* Ventanas */
function dialog(cls, ...kids) {
  const d = $('dlg');
  d.getAnimations().forEach((a) => a.cancel());
  d.className = `glass ${cls}`; d.replaceChildren(...kids);
  const title = d.querySelector('h2'); if (title) { title.id ||= 'dlg-t'; d.setAttribute('aria-labelledby', title.id); } else d.removeAttribute('aria-labelledby');
  for (const x of d.querySelectorAll('textarea,input')) x.was = x.value;
  if (!d.open) d.showModal();
  d.animate([{ opacity: 0, transform: 'translateY(26px) scale(.95)' }, { opacity: 1, transform: 'none' }], { duration: reduced() ? 0 : 420, easing: SOFT });
  return d;
}
function closeDialog() {
  const d = $('dlg');
  if (!d.open) return;
  const a = d.animate({ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { duration: reduced() ? 0 : 160 });
  a.onfinish = () => d.close();
}
$('dlg').addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(); });
// Un toque fuera la cierra, salvo que hayas escrito algo en ella.
const typed = () => [...$('dlg').querySelectorAll('textarea,input:not([type=checkbox],[type=range])')].some((x) => x.value !== (x.was ?? '') && x.value.trim());
$('dlg').addEventListener('pointerdown', (e) => { if (e.target === $('dlg') && !typed()) { const r = $('dlg').getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog(); } });
const formOf = (fn, ...kids) => {
  const msg = h('p', { class: 'bad', role: 'alert' });
  const f = h('form', { onsubmit: async (e) => { e.preventDefault(); const b = f.querySelector('.btn:not([type=button])'); b.disabled = true; b.setAttribute('aria-busy', 'true'); const ic = b.querySelector('i-con'), was = ic?.getAttribute('name'); ic?.setAttribute('name', 'refresh'); msg.textContent = ''; try { await fn(new FormData(f)); if (f.isConnected) closeDialog(); } catch (x) { msg.textContent = x.message; shake(f); } finally { b.disabled = false; b.removeAttribute('aria-busy'); ic?.setAttribute('name', was); } } }, ...kids.slice(0, -1), msg, kids.at(-1));
  return f;
};
const cancel = (label = 'Cancelar') => h('button', { type: 'button', class: 'btn quiet', onclick: closeDialog }, h('span', {}, label));
function confirmDialog(title, text, fn) { dialog('', formOf(fn, h('h2', {}, title), h('p', {}, text), h('div', { class: 'btns' }, h('button', { class: 'btn' }, h('span', {}, title)), cancel()))); }

const PATH = { invalid: ['bad', 'bang', 'Escribe una ruta completa, como C:\\Proyectos\\mi-app'], added: ['bad', 'bang', 'Ya está en tu lista'], nogit: ['ok', 'check', 'Carpeta local, sin git. LinkAIs guarda su copia aparte y aquí no crea nada'], repo: ['ok', 'check', 'Repositorio encontrado'], new: ['ok', 'plus', 'Carpeta nueva o vacía: se prepara con git'] };
function newDialog() {
  drawer(false);
  let seq = 0, timer, named = false;
  const name = h('input', { name: 'name', id: 'p-name', required: true, maxlength: 80, autocomplete: 'off', oninput: () => { named = !!name.value; } });
  const hint = h('p', { class: 'hint', 'aria-live': 'polite' }, icon('search'), h('span', {}, 'Escribe y te sugiero carpetas'));
  const list = h('div', { class: 'dirs' });
  const input = h('input', { name: 'path', id: 'p-path', required: true, autocomplete: 'off', spellcheck: 'false', placeholder: 'C:\\Users\\…\\mi-proyecto', oninput: () => { clearTimeout(timer); timer = setTimeout(check, 160); } });
  const check = async () => {
    const my = ++seq, v = input.value.trim().replace(/^"|"$/g, '');
    if (!v) return;
    const { state, dirs } = await api('POST', '/api/path', { path: v }).catch(() => ({ state: 'invalid', dirs: [] }));
    if (my !== seq) return;
    const [cls, ic, text] = PATH[state];
    hint.className = `hint ${cls}`; hint.firstChild.setAttribute('name', ic); hint.lastChild.textContent = text;
    if (!named) name.value = (v.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '').replace(/^\w:$/, '');
    flip(list, () => morphKids(list, dirs.map((d) => h('button', { type: 'button', key: d, 'data-flip': true, onclick: () => { input.value = `${d}\\`; input.focus(); check(); } }, d.split(/[\\/]/).pop()))));
  };
  const work = h('div', { hidden: true });
  const hide = cancel(), label = h('span', {}, 'Añadir');
  dialog('', formOf(async (f) => {
    const path = f.get('path').trim().replace(/^"|"$/g, '').replace(/(?<!:)[\\/]+$/, ''), called = f.get('name');
    const since = Date.now(), step = (e) => morphKids(work, [prepView(e, since)]);
    preparing.set(path, step); step({ phase: 'scan' });
    const busy = (on) => { for (const el of [input, name]) el.readOnly = on; hint.hidden = list.hidden = on; work.hidden = !on; label.textContent = on ? 'Preparando' : 'Añadir'; hide.firstChild.textContent = on ? 'Ocultar' : 'Cancelar'; };
    const slow = setTimeout(() => busy(true), 250);
    try {
      const { id } = await api('POST', '/api/projects', { name: called, path });
      await loadProjects();
      // Si has cerrado la ventana mientras tanto, no te cambia de sitio.
      if (work.isConnected && $('dlg').open) go({ id, tab: 'chat' });
      else toast(`«${called}» ya está listo.`, { action: 'Abrir', run: () => go({ id, tab: 'chat' }) });
    } catch (e) { if (!work.isConnected || !$('dlg').open) toast(`No he podido añadir «${called}». ${e.message}`, { bad: true }); throw e; } finally { clearTimeout(slow); preparing.delete(path); busy(false); }
  }, h('h2', {}, 'Añadir proyecto'), field('Carpeta', null, input), hint, list, field('Nombre', null, name), work, h('div', { class: 'btns' }, h('button', { class: 'btn' }, icon('plus'), label), hide)));
  input.focus();
  const first = S.projects?.[0]?.path;
  if (first) { input.value = first.replace(/[^\\/]+$/, ''); check(); }
}

async function diffDialog(r) {
  dialog('wide', h('h2', {}, r.title), h('div', { class: 'ghosts' }, sk('100%', '44px', '14px'), sk('100%', '150px', '14px'), sk('100%', '44px', '14px')));
  let diff;
  try { ({ diff } = await api('GET', `/api/runs/${r.id}/diff`)); } catch (e) { closeDialog(); throw e; }
  if (!$('dlg').open) return;
  const files = diff.split(/^(?=diff --git )/m).filter((f) => f.trim()).map((f) => {
    const lines = f.replace(/\n$/, '').split('\n'), first = lines.findIndex((l) => l.startsWith('@@'));
    const body = first < 0 ? [] : lines.slice(first), count = (c) => body.filter((l) => l[0] === c).length;
    return { name: lines[0].match(/ b\/(.*?)"?$/)?.[1] ?? 'Archivo', add: count('+'), del: count('-'), body, note: lines.some((l) => l.startsWith('new file')) ? 'nuevo' : lines.some((l) => l.startsWith('deleted file')) ? 'borrado' : '' };
  });
  const open = new Set(files.slice(0, 4).map((f) => f.name));
  const max = Math.max(1, ...files.map((f) => f.add + f.del));
  const cont = h('div', { class: 'diff' });
  const draw = () => morphKids(cont, files.map((f) => h('section', { key: f.name },
    h('button', { class: 'job-head', 'aria-expanded': String(open.has(f.name)), onclick: () => { open.has(f.name) ? open.delete(f.name) : open.add(f.name); draw(); } },
      h('b', {}, f.name), f.note && h('small', {}, f.note), h('span', { class: 'delta', style: { '--a': f.add / max, '--d': f.del / max } }, h('span', { class: 'ok' }, `+${f.add}`), h('span', { class: 'bad' }, `−${f.del}`), h('i'), h('em')), icon(open.has(f.name) ? 'up' : 'down')),
    h('div', { class: `expand ${open.has(f.name) ? 'open' : ''}`, inert: !open.has(f.name) }, h('div', {}, h('pre', { tabindex: 0, 'data-static': true }, f.body.length ? f.body.map((l) => h('span', { class: { '+': 'add-l', '-': 'del-l', '@': 'at' }[l[0]] ?? '' }, l || ' ')) : h('span', { class: 'at' }, 'Sin texto que mostrar')))))));
  draw();
  $('dlg').replaceChildren(h('h2', {}, r.title), h('p', { class: 'mute' }, files.length ? `${files.length} ${files.length === 1 ? 'archivo' : 'archivos'} en ${r.worktree}` : ''),
    selfNote(r) || '',
    files.length ? cont : empty('Todavía no hay cambios', 'Cuando una tarea termine de escribir, verás aquí cada archivo.'),
    h('div', { class: 'btns' }, r.status === 'ready' && files.length > 0 && holdBtn('Integrar', 'merge', async () => { await api('POST', `/api/runs/${r.id}/merge`); closeDialog(); setTimeout(() => particles(innerWidth / 2, innerHeight / 2, Object.values(COLORS), 110), 200); await loadState(); }, 'Los cambios pasan a la rama principal de tu proyecto.', 'go'), cancel('Cerrar')));
}

/* Ctrl K */
function palette() {
  drawer(false);
  const cmds = [
    ...(S.projects ?? []).map((p) => ({ t: p.name, s: RUN[p.status] ?? 'Proyecto', i: 'chat', f: () => go({ id: p.id }) })),
    ...(S.id ? TABS.map(([t, l]) => ({ t: l, s: 'Ir a', i: t, f: () => go({ tab: t }) })) : []),
    ...(S.data?.runs ?? []).map((r) => ({ t: r.title, s: `Trabajo, ${RUN[r.status].toLowerCase()}`, i: 'jobs', f: () => { S.open.add(`j${r.id}`); go({ tab: 'jobs' }); setTimeout(() => document.querySelector(`[data-key="j${r.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300); } })),
    { t: 'Añadir proyecto', s: 'Acción', i: 'plus', f: newDialog },
    ...(pet.has() ? [{ t: pet.hidden() ? 'Enseñar la mascota' : 'Esconder la mascota', s: 'Acción', i: 'spark', f: pet.toggle }] : []),
    ...(pet.born() ? [{ t: 'Cambiar el nombre de la mascota', s: 'Acción', i: 'spark', f: pet.rename }] : []),
    { t: 'Conectar LM Studio u Ollama', s: 'Acción', i: 'local', f: talk.openLocal }, { t: 'Hablar por voz', s: 'Acción', i: 'mic', f: talk.openVoice },
    ...(AWAY ? [] : [{ t: 'Conectar el móvil', s: 'Acción', i: 'phone', f: phone.open }, { t: 'Añadir conector', s: 'Acción', i: 'link', f: newConnector }, { t: 'Ver el tutorial', s: 'Acción', i: 'play', f: showTour }]),
    ...(S.id ? [{ t: 'Aprobar todo solo', s: autoOn() ? 'Quitar' : 'Activar', i: 'check', f: () => setTimeout(autoDialog, 170) }, { t: 'No parar hasta el objetivo', s: 'Acción', i: 'refresh', f: () => setTimeout(goalDialog, 170) }] : []),
    { t: 'Qué puedes hacer', s: 'Ayuda', i: 'help', f: () => help.show() },
    { t: isDark() ? 'Tema claro' : 'Tema oscuro', s: 'Acción', i: 'settings', f: () => setTheme(isDark() ? 'light' : 'dark', innerWidth / 2, innerHeight / 3) },
  ];
  let at = 0, found = cmds;
  const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const list = h('ul', { role: 'listbox', id: 'pal-list' });
  const run = (c) => { $('dlg').close(); c.f(); };
  const draw = () => {
    flip(list, () => morphKids(list, found.length ? found.map((c, i) => h('li', { key: c.t + c.s, id: `pal${i}`, role: 'option', 'aria-selected': String(i === at), 'data-flip': true, onclick: () => run(c), onpointermove: () => { if (at !== i) { at = i; draw(); } } }, icon(c.i), h('b', {}, c.t), h('small', {}, c.s))) : [h('li', { class: 'none', key: 'none' }, 'Nada con ese nombre. Prueba con un proyecto, un trabajo o una sección.')]));
    input.setAttribute('aria-activedescendant', `pal${at}`); list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  };
  const input = h('input', { id: 'pal', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'pal-list', 'aria-label': 'Buscar', placeholder: 'Proyecto, trabajo o acción', autocomplete: 'off',
    oninput: () => { const q = plain(input.value.trim()); found = cmds.filter((c) => plain(`${c.t} ${c.s}`).includes(q)); at = 0; draw(); },
    onkeydown: (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d && found.length) { e.preventDefault(); at = (at + d + found.length) % found.length; draw(); } if (e.key === 'Enter' && found[at]) { e.preventDefault(); run(found[at]); } } });
  dialog('palette', h('div', { class: 'find' }, icon('search'), input), list);
  draw(); input.focus();
}

/* Estado y navegación */
function render(bottom) {
  renderNav(); renderRail(); renderDock(); help.draw();
  ({ chat: () => renderChat(bottom === true), jobs: renderJobs, usage: renderUsage, settings: renderSettings })[S.tab]();
  const p = S.projects?.find((x) => x.id === S.id);
  const waiting = S.projects?.filter((x) => x.status === 'ready' || x.status === 'proposed').length;
  document.title = `${waiting ? `(${waiting}) ` : ''}${p ? `${p.name} · ` : ''}LinkAIs`;
}
let shown = $('v-chat');
function drawer(on) { if (document.body.classList.contains('drawer') === on) return; document.body.classList.toggle('drawer', on); $('menu').setAttribute('aria-expanded', String(on)); $('menu').querySelector('i-con')?.setAttribute('name', on ? 'up' : 'down'); if (!on && $('rail').contains(document.activeElement)) $('menu').focus({ preventScroll: true }); }
function go({ id = S.id, tab = S.tab }) {
  if (!id && tab !== 'usage') tab = 'chat';
  const newId = id !== S.id, from = S.tab;
  const order = (S.projects ?? []).map((p) => p.id);
  const down = order.indexOf(id) >= order.indexOf(S.id) ? 1 : -1;
  drawer(false);
  if (!newId && tab === from) return render();
  if (newId) { S.id = id; S.data = null; S.links = null; if (S.scope === 'one') S.use = null; S.before = null; S.to = null; S.menu = false; delete activity.chat; $('msg').value = store.get('drafts', {})[id] ?? ''; }
  S.tab = tab;
  notices.here();
  history.replaceState(null, '', id ? `#${id}/${tab}` : '#');
  render(true);
  const next = $(`v-${tab}`), idx = (t) => TABS.findIndex(([x]) => x === t);
  if (next !== shown) { slide(shown, next, Math.sign(idx(tab) - idx(from)) || 1); shown = next; }
  else slide(null, next, down, 'Y');
  if (newId) {
    if (AWAY) { const d = store.get(`last:${id}`); if (d) { S.data = d; render(true); } }
    if (!S.offline) attempt(() => loadState(true).catch((e) => { if (!AWAY || !e.away) throw e; lose(); }))();
    else if (!S.data) { S.data = { project: { ...S.projects.find((p) => p.id === id), settings: { allow: {}, weeklyTokens: {}, connections: [] }, memory: [] }, messages: [], runs: [], spent: [], usage: [] }; render(true); }
  }
  if (tab === 'usage') { loadUse(); loadLocal(); }
  if (tab === 'usage' || tab === 'settings' || (newId && S.quota)) loadQuota();
  if (tab === 'jobs') loadRecord();
  if (id && !S.links) api('GET', `/api/projects/${id}/connections`).then((l) => { if (id === S.id) { S.links = l; render(); } }, () => { if (id === S.id) { S.links = []; render(); } });
  if (tab === 'settings') loadModels();
}
const loadModels = () => { if (!S.models && !S.offline) attempt(async () => { S.models = await api('GET', '/api/models'); render(); })(); };
async function loadProjects() {
  const old = new Map((S.projects ?? []).map((p) => [p.id, p.status]));
  S.projects = await api('GET', '/api/projects', undefined, AWAY ? 10_000 : undefined);
  if (AWAY) store.set('last:projects', S.projects);
  if (S.projects.some((p) => p.status === 'running' && old.has(p.id) && old.get(p.id) !== 'running')) notices.suggest();
  render();
}
let seq = 0;
async function loadState(bottom) {
  if (!S.id) return render();
  const my = ++seq, id = S.id;
  const d = await api('GET', `/api/projects/${id}`, undefined, AWAY ? 15_000 : undefined);
  if (AWAY) keep(id, d);
  if (my !== seq || id !== S.id) return;
  S.data = d; render(bottom);
}
let quotaSeq = 0;
const loadQuota = async () => {
  const my = ++quotaSeq, d = await api('GET', `/api/quota?project=${S.id ?? ''}`).catch(() => null);
  if (d && my === quotaSeq && !limitsWere) S.quota = d;
  render();
};
async function loadLocal() {
  try { S.local = await api('GET', '/api/local'); } catch (e) {
    if (e.status === 404 && !S.stale) { S.stale = true; toast('La plataforma se ha actualizado. Cierra su ventana y ábrela otra vez para usar lo nuevo.', { bad: true }); }
  }
  render();
}

/** En el móvil: lo último que se vio de cada proyecto, para poder leerlo sin conexión. */
function keep(id, d) {
  const ids = [id, ...store.get('last:ids', []).filter((x) => x !== id)];
  for (const x of ids.splice(8)) localStorage.removeItem(`last:${x}`);
  store.set('last:ids', ids);
  store.set(`last:${id}`, { ...d, messages: d.messages.slice(-40), runs: d.runs.slice(0, 6), queued: [] });
}
const clips = createClips({ S, api, toast, store, render: () => renderDock() });
const talk = createTalk({ S, api, toast, dialog, closeDialog, insert: insertText, render: () => render(), loadLocal: () => loadLocal() });
const phone = createPhone({ S, api, toast, store, clips, dialog, closeDialog, render, reload: () => loadState(true) });
const notices = createNotices({ S, AWAY, api, toast, store, dialog, closeDialog, go: (x) => go(x), render: () => render(), install: () => phone.install() });
function showTour() {
  tour({ dialog, closeDialog, last: 'Cómo se hace', onEnd: () => setTimeout(() => help.show(), reduced() ? 0 : 200) });
}
/** Va a un apartado de Ajustes, que puede tardar en pintarse. */
function reach(id) { go({ tab: 'settings' }); let n = 0; const t = setInterval(() => { const el = $(id); if (el || ++n > 40) { clearInterval(t); el?.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); } }, 100); }
const help = createHelp({ S, AWAY, NAMES, dialog, closeDialog, act: {
  project: () => setTimeout(newDialog, 170), account: (id) => setTimeout(newAccount, 170, id), connector: () => setTimeout(newConnector, 170),
  local: () => setTimeout(talk.openLocal, 170), voice: () => setTimeout(talk.openVoice, 170), phone: () => setTimeout(phone.open, 170), phones: phone.count, tour: showTour,
  auto: () => setTimeout(autoDialog, 170), goal: () => setTimeout(goalDialog, 170), usage: () => go({ tab: 'usage' }), locked: attempt(checkFiles),
  login: attempt(async (id) => { await api('POST', '/api/accounts/login', { provider: id, id: 'main' }); toast('Inicia sesión en la ventana que se ha abierto.'); await loadQuota(); }),
  links: () => reach('links-title'), notices: () => reach('notices-title'), noticesOn: () => notices.on(),
  write: (text) => { if (!S.id) return setTimeout(newDialog, 170); go({ tab: 'chat' }); const el = $('msg'); if (!el.value.trim()) { el.value = text; draft(); } setTimeout(() => el.focus(), 180); },
} });

/* iOS da a las apps instaladas menos alto del que tiene la pantalla: debajo no deja pintar nada, así que ahí no va nada que se toque. Tampoco encoge la página al abrir el teclado. */
if (AWAY || matchMedia('(pointer:coarse)').matches) {
  const vv = window.visualViewport, root = document.documentElement;
  const fit = () => {
    const keys = vv ? innerHeight - vv.height : 0, open = keys > 120;
    const lost = navigator.standalone && innerHeight > innerWidth ? Math.max(0, Math.min(90, screen.height - innerHeight)) : 0;
    root.style.setProperty('--lost', `${lost}px`);
    root.style.setProperty('--keys', `${open ? keys - vv.offsetTop : 0}px`);
    root.style.setProperty('--pan', `${open ? vv.offsetTop : 0}px`);
    if (document.body.classList.contains('typing') === open) return;
    document.body.classList.toggle('typing', open);
    if (open && document.activeElement === $('msg')) requestAnimationFrame(() => { $('log').scrollTop = $('log').scrollHeight; });
  };
  fit(); addEventListener('resize', fit); vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
}

/* A veces la app instalada o la ventana abren ampliadas, con las letras enormes. Se corrige sola. */
{
  const meta = document.querySelector('meta[name=viewport]'), plain = meta.content;
  // Instalada en el móvil no hay barra con la que deshacer una ampliación: se impide.
  if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) meta.content = `${plain}, maximum-scale=1, user-scalable=no`;
  const check = () => {
    if (document.hidden) return;
    const vv = window.visualViewport;
    if (vv && vv.scale > 1.2 && !document.activeElement?.matches('input,textarea,select')) { const was = meta.content; meta.content = `${plain}, maximum-scale=1`; requestAnimationFrame(() => { meta.content = was; }); }
    // La ventana de Windows compara este ancho con el suyo.
    window.ipc?.postMessage(`width:${innerWidth}`);
  };
  for (const t of [300, 1500, 4000]) setTimeout(check, t);
  addEventListener('pageshow', check); addEventListener('focus', check); document.addEventListener('visibilitychange', () => setTimeout(check, 300));
}

/* Arranque */
const pet = setupPet({ api, toast });
buildDock();
$('brand').onclick = (e) => { e.preventDefault(); go({ tab: 'chat' }); };
$('menu').onclick = () => drawer(!document.body.classList.contains('drawer'));
document.body.addEventListener('click', (e) => { if (e.target === document.body) drawer(false); });
addEventListener('keydown', (e) => { if (e.key !== 'Escape' || $('dlg').open) return; if (talk.state() === 'on') return talk.cancel(); if (S.menu) { S.menu = false; renderDock(); return $('improve').focus(); } drawer(false); });
addEventListener('pointerdown', (e) => { if (S.menu && !e.target.closest('#plus,#improve')) { S.menu = false; renderDock(); } });
{ // El panel de proyectos se baja con el dedo
  const g = $('grab'), rail = $('rail'), s = new Spring((y) => { rail.style.translate = y ? `0 ${y}px` : ''; });
  let from = null;
  g.onpointerdown = (e) => { from = e.clientY; g.setPointerCapture(e.pointerId); };
  g.onpointermove = (e) => { if (from != null) s.set(Math.max(-14, e.clientY - from)); };
  g.onpointerup = g.onpointercancel = (e) => { if (from == null) return; if (e.clientY - from > 90) drawer(false); from = null; s.go(0); };
}
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); } });
addEventListener('pointermove', (e) => { const b = e.target.closest?.('.btn,.round'); if (b) { const r = b.getBoundingClientRect(); b.style.setProperty('--mx', `${e.clientX - r.left}px`); b.style.setProperty('--my', `${e.clientY - r.top}px`); } }, { passive: true });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());
let seeing;
for (const [el, ev] of [[$('log'), 'scroll'], [window, 'resize']]) el.addEventListener(ev, () => { seeing ??= requestAnimationFrame(() => { seeing = null; renderJob(); }); }, { passive: true });
for (const el of [$('nav'), $('composer')]) lens(el);
for (const el of document.querySelectorAll('#stage .scroll')) elastic(el, el.firstElementChild);

let refresh, es, heard = 0, retry;
function onEvent(ev) {
  heard = Date.now();
  const e = JSON.parse(ev.data);
  if (e.type === 'ping') return;
  if (e.type === 'version') return update(e.v);
  if (e.type === 'restart') { renewing = Date.now(); return; }
  if (e.type === 'notice') return notices.arrived(e);
  if (e.type === 'go') return go({ id: e.projectId, tab: 'chat' });
  if (e.type === 'accounts') { settingsFor = null; return loadQuota(); }
  if (e.type === 'voice') { const { type, ...v } = e; return talk.voice(v); }
  if (e.type === 'phones') { if (!AWAY) phone.load(); return; }
  if (e.type === 'phone') { toast('Móvil vinculado.'); return phone.load(); }
  if (e.type === 'prepare' && !e.runId) return preparing.get(e.path)?.(e);
  if (e.type === 'prepare') {
    if (e.projectId !== S.id) return;
    if (e.phase === 'end') return void loadState().catch(() => {}).finally(() => { S.prep = null; renderChat(); });
    S.prep = { since: S.prep?.runId === e.runId ? S.prep.since : Date.now(), ...e };
    return renderChat();
  }
  if (e.type === 'activity') {
    if (e.projectId !== S.id) return;
    const k = e.taskId ?? 'chat';
    activity[k] = `${NAMES[e.provider]}: ${e.text}`;
    for (const el of document.querySelectorAll(`[data-act="${k}"]`)) el.textContent = activity[k];
    return;
  }
  clearTimeout(refresh);
  refresh = setTimeout(() => { loadProjects().catch(() => {}); if (!e.projectId || e.projectId === S.id) loadState().catch(() => {}); if (S.tab === 'usage') loadUse(); }, 120);
}
/* Al cambiar LinkAIs, la pantalla se recarga sola en cuanto no te corta nada a medias. */
const MINE = document.documentElement.dataset.v;
let want, waiting, renewing = 0;
function update(v) {
  want = v;
  if (!v || !MINE || v === MINE || waiting || sessionStorage.getItem('tried') === v) return;
  const free = () => document.hidden || !($('dlg').open || S.improving || talk.active() || document.body.classList.contains('drawer') || document.activeElement?.matches('input,textarea,select'));
  waiting = setInterval(async () => {
    if (want === MINE) { clearInterval(waiting); waiting = null; return; }
    if (S.offline || !free()) return;
    clearInterval(waiting);
    // Si la copia guardada no se renueva, se intenta una sola vez: nunca recarga en bucle.
    sessionStorage.setItem('tried', want);
    const sw = navigator.serviceWorker?.controller;
    if (sw) await new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = ok; sw.postMessage('update', [c.port2]); setTimeout(ok, 8000); });
    location.reload();
  }, 1000);
}
function lose() {
  if (S.offline) return;
  S.offline = true;
  if (!AWAY && Date.now() - renewing > 15_000) toast('Se ha perdido la conexión con la plataforma. ¿Sigue abierta su ventana?', { bad: true });
  render();
}
/** Mantiene la conexión. El móvil la recupera solo: al volver a la app, al volver la red o cada pocos segundos. */
function connect() {
  clearTimeout(retry); es?.close();
  es = new EventSource(`/api/events?screen=${SCREEN}`);
  es.onmessage = onEvent;
  es.onerror = () => { lose(); if (AWAY) { es.close(); retry = setTimeout(() => { if (!document.hidden) connect(); }, 4000); } };
  es.onopen = async () => {
    heard = Date.now();
    notices.here(true);
    const back = S.offline; S.offline = false;
    if (AWAY) phone.flush();
    if (back) { if (!AWAY && Date.now() - renewing > 15_000) toast('Conexión recuperada.'); await start().catch(() => {}); render(); }
  };
}
if (AWAY) {
  const wake = () => { if (!document.hidden && (S.offline || Date.now() - heard > 30_000)) connect(); };
  document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('offline', lose);
  setInterval(() => { if (!document.hidden && Date.now() - heard > 50_000) { lose(); connect(); } }, 10_000);
}

const [, wantId, wantTab] = location.hash.match(/^#(\d+)(?:\/(\w+))?/) ?? [];
/** Primera carga, o puesta al día al recuperar la conexión. */
async function start() {
  try { await loadProjects(); } catch (e) {
    if (!AWAY || !e.away) throw e;
    lose(); S.projects ??= store.get('last:projects', []);
  }
  if (S.id) { if (!S.offline) await loadState(); } else {
    const id = S.projects.find((p) => p.id === Number(wantId ?? store.get('last:ids', [])[0]))?.id ?? S.projects[0]?.id ?? null;
    if (!S.railElastic) { S.railElastic = true; const sc = $('railin').querySelector('.scroll'); if (sc) elastic(sc, sc.firstElementChild); }
    if (id) go({ id, tab: TABS.some(([t]) => t === wantTab) ? wantTab : 'chat' }); else render();
  }
  // La cuota arranca los CLIs y tarda: primero se pinta el proyecto.
  if (!S.offline) setTimeout(() => { if (S.tab === 'settings') loadModels(); if (S.tab === 'usage') loadUse(); loadLocal(); loadQuota(); loadRecord(); talk.loadVoice(); notices.load(); }, 300);
}
attempt(async () => {
  if (AWAY && !(await phone.ready())) return;
  render(); connect();
  await start();
  if (AWAY) return phone.suggestInstall();
  phone.load();
  if (!(await api('GET', '/api/app')).tour) { showTour(); api('POST', '/api/tour').catch(() => {}); }
})();
setInterval(() => { if (!document.hidden && !S.offline) loadQuota(); }, 60_000);
setInterval(() => { if (!document.hidden && !S.offline) loadLocal(); }, 30_000);
