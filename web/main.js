// Web de LinkAIs. El movimiento, los iconos y el DOM son los mismos que los de la app (lib.js).
const $ = (id) => document.getElementById(id);
const icon = (name) => h('i-con', { name });
const NAMES = { claude: 'Claude', codex: 'Codex' };
const COLORS = ['#ec5a34', '#4d7cff', '#2bb673'];
const other = (who) => (who === 'claude' ? 'codex' : 'claude');
let lang = localStorage.getItem('lang') ?? (navigator.language.startsWith('es') ? 'es' : 'en');
/** Texto en el idioma elegido: se escribe siempre `L('español', 'english')`. */
const L = (es, en) => (lang === 'en' ? en : es);
const pick = (pair) => L(...pair);
const say = (text) => { $('say').textContent = text; };
const shake = (el) => { if (!reduced()) el.animate({ translate: ['0', '-9px', '8px', '-5px', '3px', '0'] }, { duration: 380 }); };
const burst = (x, y, n) => particles(x, y, COLORS, n);

/* ---------- Demostración ---------- */
/** `after`: qué tareas tienen que acabar antes. `post`: lo que publica en el tablón a mitad. */
const task = (who, title, why, after = [], post) => ({ who, title, why, after, post });
const IDEAS = [
  {
    ask: ['Guardar rutas favoritas y poder compartirlas', 'Save favourite routes and share them'], title: ['Rutas favoritas', 'Favourite routes'], tasks: [
      task('claude', ['Definir cómo se guardan', 'Decide how to store them'], ['Es una decisión delicada: todo lo demás depende de ella.', 'A delicate decision: everything else depends on it.'], [], ['Cada ruta guarda `id`, `nombre` y `km`.', 'Each route stores `id`, `name` and `km`.']),
      task('codex', ['Guardar y listar favoritas', 'Save and list favourites'], ['Es la parte con más código, y a Codex le queda más cuota.', 'The part with the most code, and Codex has more quota left.'], [0], ['Las favoritas se leen con `listar()`.', 'Use `list()` to read the favourites.']),
      task('claude', ['Diseñar la pantalla', 'Design the screen'], ['Claude acierta más a la primera con la interfaz.', 'Claude gets the interface right first time more often.'], [0], ['Perfecto, uso `listar()` en la pantalla.', 'Great, I am using `list()` on the screen.']),
      task('codex', ['Enlaces para compartir', 'Sharing links'], ['No toca la pantalla ni el guardado, así que va a la vez.', 'It touches neither the screen nor the storage, so it runs at the same time.'], [0], ['El enlace se crea con `compartir(id)`.', 'Create the link with `share(id)`.'])],
  },
  {
    ask: ['Añadir un modo oscuro', 'Add a dark mode'], title: ['Modo oscuro', 'Dark mode'], tasks: [
      task('claude', ['Elegir los colores', 'Choose the colours'], ['Pide criterio visual y revisar el contraste.', 'It needs visual judgement and a contrast check.'], [], ['Los colores están en `tema.css`, con su contraste.', 'The colours are in `theme.css`, contrast checked.']),
      task('codex', ['Cambiar los estilos', 'Update the styles'], ['Es un cambio largo y repetitivo en muchos archivos.', 'A long, repetitive change across many files.'], [0], ['Cambio los botones. No toquéis `botones.css`.', 'I am changing the buttons. Leave `buttons.css` to me.']),
      task('codex', ['Recordar la elección', 'Remember the choice'], ['Es pequeño y no toca los estilos.', 'It is small and does not touch the styles.'], [0], ['El tema se lee con `leerTema()`.', 'Use `readTheme()` to get the theme.'])],
  },
  {
    ask: ['Poner cupones en la tienda', 'Add coupons to the shop'], title: ['Cupones de descuento', 'Discount coupons'], tasks: [
      task('codex', ['Calcular el descuento', 'Calculate the discount'], ['Lógica clara y fácil de probar.', 'Clear logic that is easy to test.'], [], ['He dejado `aplicar(cupon, total)` lista.', '`apply(coupon, total)` is ready.']),
      task('claude', ['Campo de cupón en el carrito', 'Coupon field in the basket'], ['Hay que pensar los mensajes de error.', 'The error messages need some thought.'], [], ['La uso en el carrito. ¿Y si ha caducado?', 'I am using it in the basket. What if it expired?']),
      task('codex', ['Pruebas con casos raros', 'Tests for odd cases'], ['Cupones caducados, repetidos y de más del total.', 'Expired, repeated and larger-than-total coupons.'], [], ['Devuelve un error con el motivo. Ya tengo la prueba.', 'It returns an error with the reason. Test done.'])],
  },
];
const ANY = [
  task('claude', ['Leer el código y acotar el cambio', 'Read the code and scope the change'], ['Antes de tocar nada conviene saber a qué afecta.', 'It helps to know what is affected before touching anything.']),
  task('codex', ['Hacer el cambio', 'Make the change'], ['Es donde va la mayor parte del código.', 'Most of the code goes here.'], [0], ['El cambio principal ya funciona.', 'The main change already works.']),
  task('codex', ['Escribir las pruebas', 'Write the tests'], ['Para comprobar que nada se ha roto.', 'To check nothing has broken.'], [0], ['Escribo las pruebas mientras lo terminas.', 'Writing the tests while you finish.'])];
const D = { phase: 'plan', left: { claude: 54, codex: 67 }, posts: [], paused: false, timer: 0 };
const MAX = 120;

function load(idea, text) {
  clearInterval(D.timer); clearTimeout(D.wait);
  Object.assign(D, { said: text, title: idea?.title ?? ['Tu petición', 'Your request'], tasks: (idea?.tasks ?? ANY).map((t, i) => ({ ...t, id: i, open: false, state: 'wait', part: 0, posted: false })), posts: [], paused: false });
}
load(IDEAS[0], IDEAS[0].ask);

const ring = (left) => h('svg', { class: 'ring', viewBox: '0 0 36 36', 'aria-hidden': 'true' },
  h('circle', { cx: 18, cy: 18, r: 15 }), h('circle', { class: 'val', cx: 18, cy: 18, r: 15, 'stroke-dasharray': 94.25, 'stroke-dashoffset': 94.25 * (1 - left / 100) }));
const gauge = (who) => h('div', { class: `gauge ${who}`, key: who }, ring(D.left[who]), h('div', {}, NAMES[who], h('b', {}, h('num-roll', { value: D.left[who], suffix: ' %' }))));

const STATE = {
  wait: (t) => NAMES[t.who], run: (t) => L(`${nameOf(t)} está en ello`, `${nameOf(t)} is on it`),
  review: (t) => L(`${NAMES[other(t.who)]} lo revisa`, `${NAMES[other(t.who)]} is reviewing`), done: (t) => L(`Visto bueno de ${NAMES[other(t.who)]}`, `Approved by ${NAMES[other(t.who)]}`),
};
function reassign(t) {
  if (D.phase !== 'plan') return;
  flip($('demo').querySelector('.dbody'), () => { t.who = other(t.who); t.why = ['Lo has asignado tú.', 'You assigned it.']; drawDemo(); });
  say(L(`«${pick(t.title)}» pasa a ${NAMES[t.who]}.`, `“${pick(t.title)}” goes to ${NAMES[t.who]}.`));
}
function taskCard(t) {
  const plan = D.phase === 'plan', dir = t.who === 'claude' ? 1 : -1;
  const drag = plan ? swipe({ min: dir < 0 ? -170 : 0, max: dir > 0 ? 170 : 0, onEnd: (x, v) => { if (x * dir > 90 || (x * dir > 30 && v * dir > 600)) reassign(t); return 0; } }) : {};
  return h('li', { class: `task ${t.who} ${t.state} ${t.open ? 'open' : ''}`, key: `t${t.id}`, 'data-flip': true },
    plan && h('div', { class: 'under', key: 'u', 'aria-hidden': 'true' }, icon('swap'), L(`Pasar a ${NAMES[other(t.who)]}`, `Give to ${NAMES[other(t.who)]}`)),
    h('div', { class: 'face', key: 'f', ...drag },
      h('button', { type: 'button', class: 'row', 'aria-expanded': String(t.open), onclick: (e) => { if (dragged(e.currentTarget.parentNode)) return; t.open = !t.open; drawDemo(); } },
        h('span', { class: 'node' }, icon(t.state === 'done' ? 'check' : t.state === 'review' ? 'search' : t.state === 'run' ? 'play' : 'more')),
        h('span', {}, h('b', {}, pick(t.title)), h('small', {}, STATE[t.state](t))), icon(t.open ? 'up' : 'down')),
      h('div', { class: 'fold-box' }, h('div', {}, h('div', { class: 'why' }, pick(t.why), plan && h('div', {}, h('button', { type: 'button', class: 'text-btn', 'data-noswipe': true, onclick: () => reassign(t) }, icon('swap'), L(`Pasar a ${NAMES[other(t.who)]}`, `Give to ${NAMES[other(t.who)]}`))))))));
}
/** «Codex 1», «Codex 2»: quién es cada una cuando hay varias de la misma IA. */
const nameOf = (t) => `${NAMES[t.who]} ${D.tasks.filter((x) => x.who === t.who && x.id <= t.id).length}`;
const code = (text) => text.split('`').map((x, i) => (i % 2 ? h('code', {}, x) : x));
const demoBoard = () => D.phase === 'work' && h('section', { class: 'tablon', key: 'board', 'aria-label': L('Tablón', 'Board') }, h('b', {}, L('Tablón', 'Board')),
  D.posts.length ? D.posts.slice(-2).map((t) => h('p', { class: t.who, key: `p${t.id}` }, h('b', {}, nameOf(t)), ' ', code(pick(t.post)))) : h('p', { key: 'none' }, L('Aquí se avisan mientras trabajan.', 'They talk here while they work.')));
const CHIP = { plan: ['Espera tu visto bueno', 'Waiting for you'], work: ['Trabajando', 'Working'], pause: ['En pausa', 'Paused'], ready: ['Listo para revisar', 'Ready to review'] };
function demoBody() {
  if (D.phase === 'ask' || D.phase === 'done') return [h('div', { class: 'empty', key: `e${D.phase}` },
    h('div', { class: 'orbs', 'aria-hidden': 'true' }, h('i', { class: 'claude' }), h('i', { class: 'codex' })),
    h('h3', {}, D.phase === 'done' ? L('Integrado en tu proyecto', 'Merged into your project') : L('¿Qué hacemos?', 'What shall we build?')),
    h('p', {}, D.phase === 'done' ? L('Así de sencillo. Pide otra cosa y verás otro reparto.', 'That is all. Ask for something else to see another split.') : L('Cuéntalo con tus palabras o empieza por una de estas.', 'Say it in your own words or start with one of these.')),
    h('div', { class: 'chips' }, IDEAS.map((i) => h('button', { type: 'button', onclick: () => ask(i.ask, i) }, pick(i.ask)))))];
  const said = h('p', { class: 'said', key: 'said' }, Array.isArray(D.said) ? pick(D.said) : D.said);
  if (D.phase === 'think') return [said, h('div', { class: 'sk', key: 's0', style: { height: '26px', width: '52%' } }), ...[86, 86, 86].map((w, i) => h('div', { class: 'sk', key: `s${i + 1}`, style: { height: '56px', width: `${w}%`, 'margin-left': i % 2 ? 'auto' : '0' } }))];
  const chip = D.phase === 'work' && D.paused ? 'pause' : D.phase;
  // Mientras trabajan, el sitio de la petición es para ver el tablón y todas las tareas.
  return [D.phase !== 'work' && said, h('div', { class: 'top', key: 'top' }, h('h3', {}, pick(D.title)), h('span', { class: `chip ${chip}` }, pick(CHIP[chip]))),
    h('div', { class: 'segs', key: 'segs', role: 'progressbar', 'aria-label': L('Tareas hechas', 'Tasks done'), 'aria-valuemin': 0, 'aria-valuemax': D.tasks.length, 'aria-valuenow': D.tasks.filter((t) => t.state === 'done').length },
      D.tasks.map((t) => h('i', { class: t.who, key: `g${t.id}`, style: { '--v': t.state === 'done' ? 1 : t.part } }))),
    demoBoard(),
    h('ul', { class: `tasks ${D.phase}`, key: 'list' }, D.tasks.map(taskCard))];
}
function demoFoot() {
  const b = (key, name, text, fn, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, key, onclick: fn }, icon(name), h('span', {}, text));
  const acts = {
    plan: () => [b('go', 'play', L('Aprobar y empezar', 'Approve and start'), start)],
    // El mismo botón, para que el icono pase de uno a otro.
    work: () => [b('go', D.paused ? 'play' : 'pause', D.paused ? L('Seguir', 'Resume') : L('Pausar', 'Pause'), () => { D.paused = !D.paused; drawDemo(); }, 'quiet')],
    ready: () => [h('button', { type: 'button', class: 'btn hold go', key: 'merge', title: L('Mantén pulsado para confirmar', 'Hold to confirm'), ...holdHandlers(merge, () => confirmBox(L('Integrar', 'Merge'), L('Los cambios pasan a tu proyecto.', 'The changes go into your project.'), () => merge(innerWidth / 2, innerHeight / 2))) },
      h('span', { class: 'fill' }), icon('merge'), h('span', {}, L('Mantén pulsado para integrar', 'Hold to merge'))),
    b('no', 'trash', L('Descartar', 'Discard'), () => { D.phase = 'ask'; drawDemo(); }, 'quiet')],
  }[D.phase]?.() ?? [];
  return [acts.length > 0 && h('div', { class: 'btns', key: 'acts' }, acts),
    h('form', { id: 'composer', key: 'form', novalidate: true, onsubmit: (e) => { e.preventDefault(); ask($('wish').value.trim()); } },
      h('img', { src: 'icon.svg', alt: '', width: 26, height: 26 }),
      h('input', { id: 'wish', maxlength: MAX, autocomplete: 'off', placeholder: L('Pide un trabajo', 'Ask for something'), 'aria-label': L('Qué quieres hacer', 'What do you want to do'), 'aria-describedby': 'hint', oninput: typed }),
      h('span', { id: 'left', 'aria-hidden': 'true', 'data-static': true }), h('button', { id: 'send', class: 'round solid', 'aria-label': L('Enviar', 'Send') }, icon(D.phase === 'think' ? 'more' : 'send'))),
    h('p', { id: 'hint', key: 'hint', role: 'alert', 'data-static': true })];
}
function typed() {
  const n = $('wish').value.length;
  $('send').classList.toggle('ready', $('wish').value.trim().length > 0);
  $('left').textContent = n > MAX - 40 ? MAX - n : ''; $('left').classList.toggle('bad', n >= MAX);
  if (n) { $('hint').textContent = ''; $('composer').classList.remove('bad'); }
}
function drawDemo() {
  const box = $('demo');
  const idle = ['ask', 'done'].includes(D.phase);
  morphKids(box, [
    h('div', { class: 'dhead', key: 'head' }, h('b', {}, L('App de rutas', 'Routes app'), h('small', {}, L('Cuota que queda', 'Quota left'))), gauge('claude'), gauge('codex')),
    h('div', { class: 'dbody', key: 'body', tabindex: idle ? null : 0 }, demoBody()), h('div', { class: 'dfoot', key: 'foot' }, demoFoot())]);
}
function ask(text, idea) {
  if (!text) { $('composer').classList.add('bad'); $('hint').textContent = L('Escribe primero qué quieres.', 'Write what you want first.'); shake($('composer')); return $('wish').focus(); }
  const r = $('send').getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, 14);
  load(idea ?? IDEAS.find((i) => i.ask.includes(text)), text);
  D.phase = 'think'; $('wish').value = ''; $('hint').textContent = ''; $('composer').classList.remove('bad'); typed(); drawDemo(); say(L('Preparando el plan', 'Preparing the plan'));
  D.wait = setTimeout(() => { flip($('demo').querySelector('.dbody'), () => { D.phase = 'plan'; drawDemo(); }); say(L('El plan espera tu visto bueno', 'The plan is waiting for you')); }, reduced() ? 300 : 1500);
}
function start(e) {
  const r = e.currentTarget.getBoundingClientRect(); burst(r.left + r.width / 2, r.top, 26);
  D.phase = 'work'; D.tasks.forEach((t) => { t.open = false; }); next(); drawDemo();
  D.timer = setInterval(tick, 80);
}
/** Empiezan a la vez todas las que ya no esperan a nadie. */
function next() { for (const t of D.tasks) if (t.state === 'wait' && t.after.every((i) => D.tasks[i].state === 'done')) t.state = 'run'; }
function tick() {
  if (D.paused || document.hidden) return;
  let changed = false;
  for (const t of D.tasks.filter((x) => x.state === 'run' || x.state === 'review')) {
    t.part = Math.min(1, t.part + 0.017 - (t.id % 3) * 0.003);
    if (!t.posted && t.part > 0.25 + (t.id % 3) * 0.12) { t.posted = changed = true; D.posts.push(t); }
    if (t.state === 'run' && t.part > 0.76) { t.state = 'review'; changed = true; D.left[t.who] = Math.max(21, D.left[t.who] - 2 - t.id % 2); }
    if (t.part >= 1) { t.state = 'done'; changed = true; D.left[other(t.who)] = Math.max(21, D.left[other(t.who)] - 1); next(); }
  }
  if (D.tasks.every((t) => t.state === 'done')) { clearInterval(D.timer); D.phase = 'ready'; say(L('Listo para revisar', 'Ready to review')); }
  if (changed) return drawDemo();
  $('demo').querySelectorAll('.segs i').forEach((el, i) => el.style.setProperty('--v', D.tasks[i].part));
}
function merge(x, y) { burst(x, y, 90); D.phase = 'done'; drawDemo(); say(L('Integrado', 'Merged')); }
function confirmBox(title, text, fn) {
  const d = $('ask');
  d.replaceChildren(h('h3', {}, title), h('p', {}, text), h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { d.close(); fn(); } }, title), h('button', { class: 'btn quiet', onclick: () => d.close() }, L('Cancelar', 'Cancel'))));
  d.showModal();
}

/* ---------- Pasos con pantallas reales ---------- */
const STEPS = [
  ['pedir', ['Lo pides en el chat', 'You ask in the chat'], ['Con tus palabras. Una IA lee el proyecto y propone tareas: quién hace cada una, con qué modelo y por qué.', 'In your own words. One AI reads the project and proposes tasks: who does each one, with which model and why.']],
  ['plan', ['Apruebas el plan', 'You approve the plan'], ['Lo normal es que una programe y la otra revise. Si es grande, antes discuten quién hace qué. Puedes pasar tareas de una a otra.', 'Usually one builds and the other reviews. If it is big, they debate who does what first. You can move tasks from one to the other.']],
  ['equipo', ['Trabajan a la vez', 'They work at the same time'], ['En los trabajos grandes, hasta cinco agentes, cada uno en su copia y con su parte. LinkAIs junta lo que hacen.', 'On big jobs, up to five agents, each in its own copy with its own part. LinkAIs joins their work.']],
  ['tablon', ['Se hablan por un tablón', 'They talk on a board'], ['Si son varias, se hacen preguntas mientras trabajan y, cuando no están de acuerdo, buscan una solución. Tú también puedes escribir.', 'When there are several, they ask each other questions as they work and settle their disagreements. You can write too.']],
  ['cambios', ['Decides tú', 'You decide'], ['La IA que no ha escrito el resultado lo revisa, y tú ves cada línea que ha cambiado. Lo integras, lo descartas o pides más. Si choca con tus propios cambios, LinkAIs te dice por qué y cómo arreglarlo.', 'Whoever did not write it reviews it, and you see every line that changed. Merge it, discard it or ask for more. If it clashes with your own changes, LinkAIs explains why and how to fix it.']],
];
let step = 0;
/** En una pantalla estrecha, las capturas son las de la app en el móvil: las de ordenador no se leen. */
const narrow = matchMedia('(max-width:700px)');
const shot = (id) => `img/${id}-${dark() ? 'oscuro' : 'claro'}${narrow.matches ? '-m' : ''}.webp`;
const dark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
function drawSteps() {
  morphKids($('steps'), STEPS.map(([id, title, text], i) => h('div', { class: `step ${i === step ? 'open' : ''}`, key: id },
    h('button', { type: 'button', 'aria-expanded': String(i === step), 'aria-controls': 'screen', onclick: () => goStep(i) }, h('span', {}, pick(title)), icon(i === step ? 'up' : 'down')),
    h('div', { class: 'fold-box' }, h('div', {}, h('p', {}, pick(text)))))));
  if (!$('screen').firstChild) $('screen').append(...STEPS.map(([id], i) => h('div', { class: 'view', 'data-id': id, hidden: i !== step }, h('div', { class: 'sk' }), h('img', { width: 2160, height: 1350, decoding: 'async' }))));
  [...$('screen').children].forEach((v, i) => { v.lastChild.alt = L(`Pantalla de LinkAIs: ${STEPS[i][1][0]}`, `LinkAIs screen: ${STEPS[i][1][1]}`); });
}
function drawShots(all) {
  for (const [i, v] of [...$('screen').children].entries()) {
    if (!all && i !== step) continue;
    const src = shot(v.dataset.id), img = v.lastChild;
    if (img.getAttribute('src') === src) continue;
    v.classList.remove('in'); img.onload = () => v.classList.add('in'); img.src = src;
  }
}
function goStep(i) {
  if (i === step) return;
  const views = $('screen').children, was = step; step = i;
  drawSteps(); drawShots(); slide(views[was], views[i], i > was ? 1 : -1, 'Y');
}

/* ---------- Cuota ---------- */
const CAP = 80;
const SPLIT = [['claude', ['Definir el modelo de datos', 'Define the data model']], ['codex', ['Guardar y listar favoritas', 'Save and list favourites']], ['claude', ['Diseñar la pantalla', 'Design the screen']], ['codex', ['Enlaces para compartir', 'Sharing links']], ['codex', ['Uso sin conexión', 'Offline use']]];
function drawSplit() {
  const used = { claude: +$('rc').value, codex: +$('rx').value }, free = (id) => used[id] < CAP, row = { claude: 0, codex: 0 };
  for (const [out, input] of [['oc', 'rc'], ['ox', 'rx']]) { $(out).setAttribute('value', $(input).value); $(input).parentNode.style.setProperty('--v', $(input).value); }
  const out = ['claude', 'codex'].filter((id) => !free(id));
  const text = out.length === 2 ? L('Las dos están en su tope. El trabajo se pausa y lo reanudas cuando quieras.', 'Both have reached their cap. The job pauses and you resume it whenever you like.')
    : out.length ? L(`${NAMES[out[0]]} ha llegado al tope del 80 %. Sus tareas pasan a ${NAMES[other(out[0])]}.`, `${NAMES[out[0]]} has reached the 80% cap. Its tasks go to ${NAMES[other(out[0])]}.`) : L('Trabajan las dos a la vez, y cada una revisa a la otra.', 'Both work at the same time, and each reviews the other.');
  const key = out.join() + lang;
  if ($('split').dataset.now === key) return;
  $('split').dataset.now = key; $('state').textContent = text;
  flip($('split'), () => {
    $('split').classList.toggle('stopped', out.length === 2);
    morphKids($('split'), SPLIT.map(([want, title], i) => {
      const who = free(want) || !free(other(want)) ? want : other(want), self = free(who) && !free(other(who));
      return h('div', { class: `job ${who}`, key: `j${i}`, 'data-flip': true, style: { 'grid-row': String(++row[who]) } }, h('b', {}, pick(title)), h('small', { class: self ? 'self' : '' }, self ? L('Sin revisión cruzada', 'No cross-review') : L(`Revisa ${NAMES[other(who)]}`, `Reviewed by ${NAMES[other(who)]}`)));
    }));
  });
}
$('rc').oninput = $('rx').oninput = drawSplit;

/* ---------- Resultados que se ordenan ---------- */
const JOBS = [['codex', ['Enlaces para compartir', 'Sharing links'], 7, 41200, true], ['claude', ['Diseñar la pantalla', 'Design the screen'], 5, 18900, true], ['codex', ['Guardar favoritas', 'Save favourites'], 11, 63400, false], ['claude', ['Modelo de datos', 'Data model'], 3, 12100, true], ['codex', ['Uso sin conexión', 'Offline use'], 9, 35700, true]];
const SORTS = [[['Recientes', 'Recent'], () => 0], [['Más rápidas', 'Fastest'], (a, b) => a[2] - b[2]], [['Menos tokens', 'Fewest tokens'], (a, b) => a[3] - b[3]]];
let sort = 0;
function drawJobs() {
  morphKids($('sort'), [h('span', { class: 'pill', key: 'pill', style: { '--on': sort } }), ...SORTS.map(([name], i) => h('button', { type: 'button', role: 'radio', key: `o${i}`, 'aria-checked': String(i === sort), tabindex: i === sort ? 0 : -1, onclick: () => { sort = i; drawJobs(); }, onkeydown: (e) => { const d = { ArrowRight: 1, ArrowLeft: 2 }[e.key]; if (d) { sort = (sort + d) % 3; drawJobs(); $('sort').children[sort + 1].focus(); } } }, pick(name)))]);
  flip($('jobs'), () => morphKids($('jobs'), JOBS.toSorted(SORTS[sort][1]).map(([who, title, min, tokens, first]) => h('li', { class: who, key: title[1], 'data-flip': true },
    h('i'), h('div', {}, h('b', {}, pick(title)), h('small', {}, NAMES[who])), h('span', { class: `mark ${first ? '' : 'no'}` }, icon(first ? 'check' : 'refresh'), first ? L('A la primera', 'First time') : L('Corregida', 'Corrected')),
    h('div', { class: 'n' }, `${min} min`, h('small', {}, `${Math.round(tokens / 1000)} ${L('mil tokens', 'k tokens')}`))))));
}

/* ---------- IAs locales ---------- */
const MODELS = [
  ['search', ['Buscar', 'Search'], 'qwen3-embedding:0.6b', '639 MB', ['Encuentra los archivos que tienen que ver con lo que pides. Así Claude y Codex leen menos y gastan menos.', 'Finds the files related to your request, so Claude and Codex read less and spend less.'],
    () => [h('q', {}, L('¿Dónde se calcula el descuento?', 'Where is the discount calculated?')), ...[['src/precio.js', 0.92], ['src/carrito/total.js', 0.71], ['test/precio.test.js', 0.58]].map(([f, v]) => h('div', { class: 'hit' }, h('code', {}, f), h('span', {}, h('i', { style: { '--v': v } }))))]],
  ['spark', ['Redactar', 'Write'], 'qwen3.5:4b', '3,3 GB', ['Ordena lo que escribes antes de enviarlo, para que el plan salga bien a la primera. Si no te gusta, vuelves a tu texto con un toque.', 'Tidies up what you write before you send it, so the plan comes out right first time. One tap brings your own text back.'],
    () => [h('q', {}, L('pon cupones en la tienda q no se puedan repetir', 'add coupons to the shop that cant be reused')), h('p', {}, L('Añade cupones de descuento a la tienda. Cada cliente puede usar un cupón una sola vez.', 'Add discount coupons to the shop. Each customer can use a coupon only once.'))]],
  ['chat', ['Analizar', 'Analyse'], 'qwen3.5:9b', '6,6 GB', ['Habla con ella cuando quieras o pídele un contexto en Markdown: Claude y Codex lo leerán entero. Nunca modifica archivos.', 'Chat with it whenever you like, or ask for a Markdown brief that Claude and Codex will read in full. It never changes files.'],
    () => [h('q', {}, L('¿Qué hace total.js?', 'What does total.js do?')), h('p', {}, L('Suma los productos del carrito, aplica el descuento y redondea a dos decimales.', 'It adds up the basket, applies the discount and rounds to two decimals.'))]],
  ['mic', ['Dictar', 'Dictate'], 'whisper small', '199 MB', ['Habla en vez de escribir, en el ordenador o en el móvil. Tu voz se pasa a texto en tu PC y no se guarda. De momento, solo con Windows.', 'Talk instead of typing, on your PC or your phone. Your voice becomes text on your PC and is not kept. Windows PCs only for now.'],
    () => [h('q', {}, L('«…añade un botón para cancelar…»', '“…add a cancel button…”')), h('p', {}, L('Añade un botón para cancelar la reserva y haz el commit cuando termines.', 'Add a button to cancel the booking, and commit when you are done.'))]],
];
let model = 0;
function drawModels() {
  morphKids($('models'), MODELS.map(([ic, name, id, size, text, eg], i) => h('article', { class: `model glass ${i === model ? 'open' : ''}`, key: id },
    h('button', { type: 'button', 'aria-expanded': String(i === model), onclick: () => { model = i; drawModels(); } }, h('span', { class: 'badge' }, icon(ic)), h('span', {}, pick(name), h('small', {}, `${id}, ${L(size, size.replace(',', '.'))}`)), icon(i === model ? 'up' : 'down')),
    h('div', { class: 'fold-box' }, h('div', {}, h('div', { class: 'detail' }, h('p', {}, pick(text)), h('div', { class: 'eg' }, eg())))))));
}

/* ---------- Barra, tema e idioma ---------- */
const links = [...document.querySelectorAll('#links a')];
const spots = links.map((a) => document.querySelector(a.getAttribute('href')));
let here = -2;
function onScroll() {
  const max = document.documentElement.scrollHeight - innerHeight;
  $('read').firstElementChild.style.setProperty('--p', max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0);
  let now = -1;
  spots.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * 0.45) now = i; });
  if ($('instalar').getBoundingClientRect().top < innerHeight * 0.45) now = -1;
  if (now !== here) { here = now; placePill(); $('aura').style.setProperty('--on', now + 1); }
}
function placePill() {
  links.forEach((a, i) => (i === here ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  const p = $('links').querySelector('.pill'), a = links[here];
  p.style.setProperty('--o', a ? 1 : 0);
  if (a) { p.style.setProperty('--x', `${a.offsetLeft}px`); p.style.setProperty('--w', `${a.offsetWidth}px`); }
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', placePill);
$('menu').append(icon('menu'));
const menu = (open) => { $('links').classList.toggle('open', open); $('menu').setAttribute('aria-expanded', String(open)); $('menu').firstChild.setAttribute('name', open ? 'close' : 'menu'); $('menu').setAttribute('aria-label', open ? L('Cerrar el menú', 'Close menu') : L('Abrir el menú', 'Open menu')); };
$('menu').onclick = () => menu(!$('links').classList.contains('open'));
$('links').onclick = () => menu(false);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('links').classList.contains('open')) { menu(false); $('menu').focus(); } });
addEventListener('pointerdown', (e) => { if (!$('nav').contains(e.target)) menu(false); });

const disc = h('path', { class: 'disc' });
$('theme').append(h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('g', {}, Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return h('line', { x1: 12 + 7.6 * Math.cos(a), y1: 12 + 7.6 * Math.sin(a), x2: 12 + 9.8 * Math.cos(a), y2: 12 + 9.8 * Math.sin(a) }); })), disc));
function drawTheme() {
  const on = dark(), d = on ? MOON : SUN;
  $('theme').classList.toggle('dark', on); disc.setAttribute('d', d); disc.style.setProperty('d', `path("${d}")`);
  $('theme').setAttribute('aria-label', on ? L('Cambiar al tema claro', 'Switch to light theme') : L('Cambiar al tema oscuro', 'Switch to dark theme'));
  $('phone').src = `img/movil-${on ? 'oscuro' : 'claro'}.webp`; $('phone2').src = `img/espera-${on ? 'oscuro' : 'claro'}.webp`;
  $('guide').src = shot('guia');
  drawShots();
}
narrow.addEventListener('change', drawTheme);
$('theme').onclick = () => {
  const r = $('theme').getBoundingClientRect(), next = dark() ? 'light' : 'dark';
  themeWipe(r.left + r.width / 2, r.top + r.height / 2, () => { document.documentElement.dataset.theme = next; localStorage.setItem('theme', next); drawTheme(); });
};
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawTheme);

const texts = [...document.querySelectorAll('[data-en]')].map((el) => [el, el.innerHTML, el.dataset.en]);
const labels = [...document.querySelectorAll('[data-en-label]')].map((el) => [el, el.getAttribute('aria-label'), el.dataset.enLabel]);
const alts = [...document.querySelectorAll('[data-en-alt]')].map((el) => [el, el.alt, el.dataset.enAlt]);
const title = document.title;
function speak() {
  document.documentElement.lang = lang;
  document.title = L(title, 'LinkAIs: Claude and Codex on the same team');
  for (const [el, es, en] of texts) el.innerHTML = L(es, en);
  for (const [el, es, en] of labels) el.setAttribute('aria-label', L(es, en));
  for (const [el, es, en] of alts) el.alt = L(es, en);
  $('lang').textContent = L('EN', 'ES'); $('lang').lang = L('en', 'es'); $('lang').setAttribute('aria-label', L('Switch to English', 'Cambiar a español'));
  drawDemo(); drawSteps(); drawSplit(); drawJobs(); drawModels(); drawTheme(); drawCopy('open'); menu(false); placePill();
}
$('lang').onclick = () => { lang = L('en', 'es'); localStorage.setItem('lang', lang); speak(); };

/* ---------- En el móvil no sirve de nada descargar un ZIP de Windows: se manda el enlace al ordenador ---------- */
document.documentElement.classList.toggle('mobile', /Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && matchMedia('(pointer:coarse) and (max-width:1100px)').matches));
for (const b of document.querySelectorAll('.send')) b.onclick = async () => {
  const url = location.href.split('#')[0];
  if (navigator.share) return navigator.share({ title: 'LinkAIs', url }).catch(() => {});
  try { await navigator.clipboard.writeText(url); } catch { return; }
  const was = b.textContent, done = L('Enlace copiado', 'Link copied'); b.textContent = done; say(done); setTimeout(() => { if (b.textContent === done) b.textContent = was; }, 2200);
};

/* ---------- Copiar, luz de los botones, cristal y rebote ---------- */
function drawCopy(name) { morphKids($('copy'), [icon(name === 'check' ? 'check' : 'jobs'), h('span', {}, name === 'check' ? L('Copiado', 'Copied') : L('Copiar', 'Copy'))]); $('copy').classList.toggle('ok', name === 'check'); }
let copied;
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('cmd').textContent); } catch { return getSelection().selectAllChildren($('cmd')); }
  const r = $('copy').getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, 22);
  drawCopy('check'); say(L('Copiado', 'Copied')); clearTimeout(copied); copied = setTimeout(() => drawCopy('open'), 2000);
};
// Los comandos de instalar los copia la persona: que una web los meta en el portapapeles es lo que hacen las estafas «ClickFix», y los bloqueadores lo cortan.
for (const line of document.querySelectorAll('.line')) line.onclick = line.onfocus = () => getSelection().selectAllChildren(line);
addEventListener('pointermove', (e) => {
  const b = e.target.closest?.('.btn'); if (!b) return;
  const r = b.getBoundingClientRect(); b.style.setProperty('--mx', `${e.clientX - r.left}px`); b.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });

speak(); onScroll();
lens($('nav')); elastic(document.documentElement, $('contenido'));
document.fonts?.ready.then(placePill);
new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { drawShots(true); o.disconnect(); } }, { rootMargin: '600px' }).observe($('screen'));
