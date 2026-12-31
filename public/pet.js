import { h } from './dom.js';

// El huevo y la mascota: se sientan encima de la barra de escribir, del botón del móvil o de «Añadir proyecto».
// Criaturas inventadas, hechas como el logo: gotas de color plano separadas por un hueco limpio.
export const NAMES = { linko: 'Linko', miso: 'Miso', nimbo: 'Nimbo', chispa: 'Chispa', bu: 'Bu', brasa: 'Brasa', tinta: 'Tinta' };
const CORAL = '#ec5a34', BLUE = '#4d7cff', AMBER = '#f0a020', GREEN = '#2bb673', VIOLET = '#8a6cf6';
export const COLORS = { linko: BLUE, miso: CORAL, nimbo: BLUE, chispa: AMBER, bu: GREEN, brasa: CORAL, tinta: VIOLET };
/** La gota del logo. */
const DROP = 'M6 24C6 13 14 6 23 6C31 6 34 12 31 17C28 22 20 21 18 28C17 33 19 37 15 38C9 39 6 32 6 24Z';
const white = (d, fill = '#000') => `<path d="${d}" fill="${fill}" stroke="#000" stroke-width="4.5" stroke-linejoin="round"/>`;
/** El cuerpo, con un hueco alrededor de lo que se le ponga encima: como las dos mitades del logo. */
const cut = (id, body, over, color) => `<mask id="pm-${id}" maskUnits="userSpaceOnUse" x="-8" y="-8" width="80" height="76"><rect x="-8" y="-8" width="80" height="76" fill="#fff"/>${white(over)}</mask><g mask="url(#pm-${id})"><path d="${body}" fill="${color}"/></g>`;
const fill = (d, color, cls = '') => `<path${cls ? ` class="${cls}"` : ''} d="${d}" fill="${color}"/>`;
const eyes = (x1, x2, y) => `<g class="eyes" fill="#fff">${[x1, x2].map((x) => `<rect x="${x - 2.4}" y="${y - 4}" width="4.8" height="8" rx="2.4"/>`).join('')}</g><g class="shut" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M${x1 - 3} ${y}q3 2.8 6 0"/><path d="M${x2 - 3} ${y}q3 2.8 6 0"/></g>`;

const MISO = 'M10 38C10 29 11 19 14 8C15 4 19 5 22 8L27 14C30 13 34 13 37 14L42 8C45 5 49 4 50 8C53 19 54 29 54 38C54 49 45 55 32 55S10 49 10 38Z';
const MISO_TAIL = 'M49 55C60 57 66 45 60 36C57 33 53 35 55 39C57 45 54 47 49 46C43 47 43 54 49 55Z';
const NIMBO = 'M17 48C5 48 3 32 15 29C12 15 29 8 36 18C45 11 58 20 53 31C64 34 62 48 49 48Z';
const CHISPA = 'M33 2C36 12 52 19 52 36C52 48 44 55 32 55S12 48 12 37C12 30 15 25 20 20C20 26 22 29 25 30C24 19 28 9 33 2Z';
const BU = 'M11 50V29C11 15 20 6 32 6S53 15 53 29V50C53 56 47 56 45 51C43 56 36 58 32 52C28 58 21 56 19 51C17 56 11 56 11 50Z';
const BRASA = 'M13 36C13 27 17 21 21 17C20 12 21 7 23 4C27 7 29 10 30 13H34C35 10 37 7 41 4C43 7 44 12 43 17C47 21 51 27 51 36C51 48 43 55 32 55S13 48 13 36Z';
const WING_L = 'M14 37C3 38 -3 27 -1 16C5 16 14 20 17 27C19 31 18 36 14 37Z';
const WING_R = 'M50 37C61 38 67 27 65 16C59 16 50 20 47 27C45 31 46 36 50 37Z';
const TINTA = 'M10 28C10 13 19 4 32 4S54 13 54 28C54 38 46 43 32 43S10 38 10 28Z';
const ARMS = 'M12 41C18 39 22 43 20 49C18 54 12 57 8 54C13 52 13 47 12 41ZM26 45C32 43 37 46 36 51C35 56 30 58 26 56C30 53 29 49 26 45ZM52 41C46 39 42 43 44 49C46 54 52 57 56 54C51 52 51 47 52 41Z';

export const ART = {
  // El logo hecho criatura: tumbado, cada mitad tiene su ojo.
  linko: `<g transform="translate(32 31) scale(1.45) rotate(-55) translate(-24 -24)"><mask id="pm-linko" maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48"><rect width="48" height="48" fill="#fff"/><path d="${DROP}" transform="rotate(180 24 24)" fill="#000" stroke="#000" stroke-width="3.6"/></mask><g mask="url(#pm-linko)"><path d="${DROP}" fill="${CORAL}"/></g><path d="${DROP}" transform="rotate(180 24 24)" fill="${BLUE}"/></g>${eyes(16, 48, 31)}`,
  miso: cut('miso', MISO, MISO_TAIL, CORAL) + fill(MISO_TAIL, BLUE, 'tail') + eyes(25, 39, 33),
  nimbo: cut('nimbo', NIMBO, 'M54 40C62 44 63 56 55 57C47 57 47 49 54 40Z', BLUE) + fill('M54 40C62 44 63 56 55 57C47 57 47 49 54 40Z', CORAL, 'drip') + eyes(26, 40, 34),
  chispa: cut('chispa', CHISPA, 'M12 4C20 10 22 19 15 21C7 22 5 13 12 4Z', AMBER) + fill('M12 4C20 10 22 19 15 21C7 22 5 13 12 4Z', CORAL, 'drip') + eyes(26, 39, 39),
  bu: cut('bu', BU, 'M52 3C61 3 64 13 57 16C50 18 46 10 52 3Z', GREEN) + fill('M52 3C61 3 64 13 57 16C50 18 46 10 52 3Z', BLUE, 'drip') + eyes(25, 39, 28),
  brasa: fill(WING_L, BLUE, 'wing') + fill(WING_R, BLUE, 'wing') + cut('brasa', BRASA, `${WING_L}${WING_R}`, CORAL) + eyes(27, 37, 31),
  tinta: fill(ARMS, VIOLET, 'arms') + cut('tinta', TINTA, ARMS, VIOLET) + eyes(25, 39, 25),
};
// El huevo es el logo por nacer: las dos gotas, cerradas.
const SHELL = 'M32 3C19 3 11 24 11 36C11 48 20 56 32 56S53 48 53 36C53 24 45 3 32 3Z';
const BOTTOM = 'M4 40C15 27 26 34 33 36C42 39 50 33 60 24V62H4Z';
export const EGG = `<g class="shell">${cut('egg', SHELL, BOTTOM, CORAL)}<clipPath id="pm-shell"><path d="${SHELL}"/></clipPath><g clip-path="url(#pm-shell)">${fill(BOTTOM, BLUE)}</g><path class="crack c1" d="M17 24l7 5 5-7 6 6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path class="crack c2" d="M30 46l6-6 5 5 7-4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>`;
/** Lo que lleva entre manos, según dónde se siente. */
export const DOING = {
  sleep: `<g class="zzz" fill="currentColor" font-size="11" font-weight="800"><text x="52" y="12">z</text><text x="59" y="6">z</text></g>`,
  ball: `<circle class="ball" cx="62" cy="50" r="5.5" fill="${CORAL}"/>`,
  read: `<g class="book" fill="#f4f2f8"><path d="M20 47q6-2 11 2v8q-5-4-11-2z"/><path d="M44 47q-6-2-11 2v8q5-4 11-2z"/></g>`,
  eat: `<path class="snack" d="M61 43a7 7 0 1 0 6 9q-5 1-4-4q-3 0-2-5z" fill="${AMBER}"/>`,
  wave: `<g class="hand" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M57 26q4-4 7 0"/><path d="M59 33q4-1 6 2"/></g>`,
  love: `<path class="heart" d="M58 8c-2-5-10-3-10 2c0 4 6 7 10 10c4-3 10-6 10-10c0-5-8-7-10-2z" fill="#e5405a"/>`,
};
const SPOTS = [
  { sel: '#composer', at: .82, doing: ['sleep', 'read', 'eat'] },
  { sel: '#composer', at: .2, doing: ['read', 'sleep', 'ball'] },
  { sel: '#phones', at: .5, doing: ['ball', 'wave'] },
  { sel: '#railin .btn.add', at: .8, doing: ['wave', 'eat', 'sleep'] },
];

export function setupPet({ api, toast }) {
  let state = { stage: 'none' }, el = null, spot = null, doing = 'wave', taps = 0, moveAt = 0, drawn = '';
  const art = () => `<svg viewBox="0 0 64 58" aria-hidden="true">${state.stage === 'egg' ? EGG : `<g class="body">${ART[state.kind] ?? ART.linko}</g>${DOING[doing]}`}</svg>`;
  const visible = (s) => {
    const n = document.querySelector(s.sel);
    if (!n || n.closest('[hidden]')) return null;
    const r = n.getBoundingClientRect();
    return r.width > 30 && r.top > 60 && r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 40 && getComputedStyle(n).visibility !== 'hidden' ? r : null;
  };
  function paint() {
    const key = `${state.stage}:${state.kind}:${doing}`;
    if (key !== drawn) { drawn = key; el.innerHTML = art(); el.dataset.doing = state.stage === 'egg' ? 'egg' : doing; el.style.setProperty('--glow', state.stage === 'egg' ? '#8f9cff' : COLORS[state.kind] ?? BLUE); }
  }
  function place() {
    if (!el) return;
    if (!spot || !visible(spot) || Date.now() > moveAt) {
      const open = SPOTS.filter(visible), others = open.filter((s) => s !== spot);
      const next = (others.length ? others : open)[Math.floor(Math.random() * (others.length || open.length))];
      if (next !== spot) el.classList.add('hop'), setTimeout(() => el?.classList.remove('hop'), 500);
      spot = next ?? null; moveAt = Date.now() + 40_000 + Math.random() * 50_000;
      if (spot && state.stage === 'pet') doing = spot.doing[Math.floor(Math.random() * spot.doing.length)];
    }
    const r = spot && visible(spot);
    el.hidden = !r || document.body.classList.contains('typing') || document.body.classList.contains('drawer') && !spot.sel.startsWith('#railin');
    if (!r) return;
    paint();
    el.style.setProperty('left', `${Math.round(r.left + r.width * spot.at - el.offsetWidth / 2)}px`);
    el.style.setProperty('top', `${Math.round(r.top - el.offsetHeight + 5)}px`);
  }
  const called = () => state.name || NAMES[state.kind] || 'tu mascota';
  /** Se le puede poner el nombre que quieras. */
  function rename(born) {
    const dlg = document.getElementById('dlg');
    const input = h('input', { type: 'text', maxlength: 16, value: called(), 'aria-label': 'Nombre' });
    dlg.replaceChildren(h('form', { onsubmit: async (e) => { e.preventDefault(); apply(await api('POST', '/api/pet', { name: input.value })); dlg.close(); } },
      h('h2', {}, born ? `Ha nacido ${NAMES[state.kind]}` : '¿Cómo se llama?'), h('label', { class: 'field' }, 'Nombre', input),
      h('div', { class: 'btns' }, h('button', { class: 'btn' }, 'Guardar'), h('button', { class: 'btn ghost', type: 'button', onclick: () => dlg.close() }, born ? 'Dejar así' : 'Cancelar'))));
    dlg.showModal();
    input.select();
  }
  async function tap() {
    if (state.stage === 'egg') {
      taps++;
      el.dataset.taps = taps;
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      if (taps < 3) return;
      el.dataset.taps = '';
      const born = await api('POST', '/api/pet', { hatch: true });
      doing = 'love';
      moveAt = Date.now() + 40_000;
      apply(born);
      rename(true);
    } else doing = 'love';
    moveAt = Date.now() + 40_000;
    place();
    setTimeout(() => { if (doing === 'love' && spot) { doing = spot.doing[0]; place(); } }, 2500);
  }
  function apply(next) {
    const was = state.stage;
    state = next;
    if (state.stage === 'none' || state.hidden) { el?.remove(); el = null; drawn = ''; return; }
    if (!el) {
      el = document.createElement('button'); el.id = 'pet'; el.type = 'button'; el.onclick = () => tap().catch(() => {});
      el.oncontextmenu = (e) => { e.preventDefault(); if (state.stage === 'pet') rename(); };
      document.body.append(el);
    }
    el.setAttribute('aria-label', state.stage === 'egg' ? 'Un huevo. Tócalo tres veces' : `${called()}, tu mascota. Tócala`);
    el.setAttribute('title', state.stage === 'egg' ? 'Un huevo' : called());
    if (state.stage === 'egg' && was === 'none') toast('Llevas 5 horas con LinkAIs y ha aparecido un huevo. Tócalo.');
    place();
  }
  const beat = (body = {}) => (document.hidden && !('hidden' in body) ? Promise.resolve() : api('POST', '/api/pet', body).then(apply, () => {}));
  beat();
  setInterval(beat, 30_000);
  setInterval(() => { if (!document.hidden) place(); }, 600);
  addEventListener('resize', place);
  return { toggle: () => beat({ hidden: !state.hidden }), has: () => state.stage !== 'none', born: () => state.stage === 'pet', hidden: () => !!state.hidden, rename: () => rename() };
}
