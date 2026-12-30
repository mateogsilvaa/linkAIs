// Idioma, demostración del reparto y botón de copiar. Sin dependencias.
const $ = (id) => document.getElementById(id);
const T = {
  es: { review: 'Revisa', self: 'Sin revisión cruzada', copy: 'Copiar', copied: 'Copiado', both: 'Trabajan las dos: cada una revisa a la otra.', one: (a, b) => `${a} ha llegado al tope del 80 %. Sus tareas pasan a ${b}.`, none: 'Las dos están en su tope. El trabajo se pausa y lo reanudas cuando quieras.', other: 'Switch to English' },
  en: { review: 'Reviewed by', self: 'No cross-review', copy: 'Copy', copied: 'Copied', both: 'Both are working, and each reviews the other.', one: (a, b) => `${a} has reached the 80% cap. Its tasks go to ${b}.`, none: 'Both have reached their cap. The job pauses and you resume it whenever you like.', other: 'Cambiar a español' },
};
const TASKS = [
  ['claude', 'Definir el modelo de datos', 'Define the data model'],
  ['codex', 'Guardar y listar favoritas', 'Save and list favourites'],
  ['claude', 'Diseñar la pantalla', 'Design the screen'],
  ['codex', 'Enlaces para compartir', 'Sharing links'],
  ['codex', 'Uso sin conexión', 'Offline use'],
];
const NAME = { claude: 'Claude', codex: 'Codex' };
const CAP = 80;
let lang = localStorage.getItem('lang') ?? (navigator.language.startsWith('es') ? 'es' : 'en');

const jobs = TASKS.map(() => {
  const el = document.createElement('div');
  el.append(document.createElement('b'), document.createElement('small'));
  $('lanes').append(el);
  return el;
});
const place = () => {
  const used = { claude: Number($('rc').value), codex: Number($('rx').value) };
  const free = (id) => used[id] < CAP;
  const other = (id) => (id === 'claude' ? 'codex' : 'claude');
  const t = T[lang], row = { claude: 0, codex: 0 };
  const before = jobs.map((el) => el.getBoundingClientRect());
  for (const [out, input] of [['oc', 'rc'], ['ox', 'rx']]) { $(out).textContent = `${$(input).value} %`; $(input).parentNode.style.setProperty('--v', $(input).value); }
  jobs.forEach((el, i) => {
    const want = TASKS[i][0], who = free(want) || !free(other(want)) ? want : other(want);
    const self = free(who) && !free(other(who));
    el.className = `job ${who}`;
    el.style.gridRow = ++row[who];
    el.firstChild.textContent = TASKS[i][lang === 'es' ? 1 : 2];
    el.lastChild.textContent = self ? t.self : `${t.review} ${NAME[other(who)]}`;
    el.lastChild.className = self ? 'self' : '';
  });
  const out = ['claude', 'codex'].filter((id) => !free(id));
  $('lanes').classList.toggle('stopped', out.length === 2);
  const say = out.length === 2 ? t.none : out.length ? t.one(NAME[out[0]], NAME[other(out[0])]) : t.both;
  if ($('state').textContent !== say) $('state').textContent = say;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  jobs.forEach((el, i) => {
    const now = el.getBoundingClientRect(), x = before[i].left - now.left, y = before[i].top - now.top;
    if (before[i].width && (Math.abs(x) > 1 || Math.abs(y) > 1)) el.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
};

// El español está en el HTML; el inglés, en los atributos data-en.
const texts = [...document.querySelectorAll('[data-en]')].map((el) => [el, el.innerHTML, el.dataset.en]);
const attrs = [['alt', 'enAlt'], ['aria-label', 'enLabel']].flatMap(([a, k]) => [...document.querySelectorAll('*')].filter((el) => el.dataset[k]).map((el) => [el, a, el.getAttribute(a), el.dataset[k]]));
const title = [document.title, 'LinkAIs: Claude and Codex on the same team'];
function speak() {
  const en = lang === 'en';
  document.documentElement.lang = lang;
  document.title = title[Number(en)];
  for (const [el, a, b] of texts) el.innerHTML = en ? b : a;
  for (const [el, name, a, b] of attrs) el.setAttribute(name, en ? b : a);
  $('lang').textContent = en ? 'ES' : 'EN';
  $('lang').lang = en ? 'es' : 'en';
  $('lang').setAttribute('aria-label', T[lang].other);
  place();
}
$('lang').onclick = () => { lang = lang === 'es' ? 'en' : 'es'; localStorage.setItem('lang', lang); speak(); };
$('rc').oninput = $('rx').oninput = place;
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('cmd').textContent); $('copy').textContent = T[lang].copied; } catch { getSelection().selectAllChildren($('cmd')); }
  setTimeout(() => { $('copy').textContent = T[lang].copy; }, 1800);
};
speak();
