import { h } from './dom.js';

// El huevo y la mascota. Viven encima de la barra de escribir, del botón del móvil o de «Añadir proyecto».
// Son criaturas inventadas hechas solo con la gota del logo: mismas curvas, mismos dos colores y el mismo hueco entre piezas.
const DROP = 'M6 24C6 13 14 6 23 6C31 6 34 12 31 17C28 22 20 21 18 28C17 33 19 37 15 38C9 39 6 32 6 24Z';
const CORAL = '#ec5a34', BLUE = '#4d7cff', INK = '#15141d', GAP = 2.4;
const c = (x, y, turn, size, flip = 1) => ({ color: CORAL, x, y, turn, size, flip });
const b = (x, y, turn, size, flip = 1) => ({ ...c(x, y, turn, size, flip), color: BLUE });
// Piezas de atrás adelante. `eyes` va en la última o en la que diga `face`; `loose` es la gota con la que juega.
export const KINDS = {
  linko: { name: 'Linko', parts: [c(23, 33, -52, 1.32), b(40, 32, 128, 1.32)], eyes: [[41, 26.5], [50, 26.5]], face: 1, loose: 0 },
  miso: { name: 'Miso', parts: [b(54, 43, 150, .72), c(29, 35, 240, 1.6)], eyes: [[23, 37], [36, 37]], face: 1, loose: 0 },
  nimbo: { name: 'Nimbo', parts: [c(16, 30, 0, 1.18), c(48, 30, 0, 1.18, -1), b(32, 42, 240, 1.06)], eyes: [[26.5, 43], [37.5, 43]], face: 2, loose: 2 },
  chispa: { name: 'Chispa', parts: [b(28, 28, 330, 1.6), c(45, 35, 150, .74, -1)], eyes: [[23, 17], [32.5, 17]], face: 0, loose: 1 },
  bu: { name: 'Bu', parts: [c(20, 41, 262, 1.12), b(38, 25, 60, 1.5)], eyes: [[8.5, 42], [16.5, 43.5]], face: 0, loose: 1 },
  brasa: { name: 'Brasa', parts: [c(30, 34, 270, 1.6), b(46, 27, 306, .74)], eyes: [[15, 25], [25, 25]], face: 0, loose: 1 },
  tinta: { name: 'Tinta', parts: [c(17, 7, 20, .5), b(31, 34, 210, 1.58)], eyes: [[16, 36], [28, 36]], face: 1, loose: 0 },
};
const drop = (p, extra) => `<path d="${DROP}" transform="translate(${p.x} ${p.y}) rotate(${p.turn}) scale(${p.size * p.flip} ${p.size}) translate(-19 -22)" ${extra}/>`;
/** El dibujo de una criatura. Lo que se mueve lleva la misma clase en la pieza y en el hueco que deja, y así el hueco la acompaña. */
export function draw(kind) {
  const { parts, eyes, face, loose } = KINDS[kind] ?? KINDS.linko, id = `pet-${kind}`;
  const look = `<g class="look"><g class="eyes" fill="${INK}">${eyes.map(([x, y]) => `<rect x="${x - 2.4}" y="${y - 4}" width="4.8" height="8" rx="2.4"/>`).join('')}</g><g class="shut" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round">${eyes.map(([x, y]) => `<path d="M${x - 3} ${y}q3 2.6 6 0"/>`).join('')}</g></g>`;
  const cls = (i) => (i === loose ? 'loose' : 'main');
  return `<g class="body">${parts.map((p, i) => {
    const over = parts.slice(i + 1);
    const hole = over.length ? `<mask id="${id}-${i}" maskUnits="userSpaceOnUse" x="-40" y="-60" width="150" height="150"><path fill="#fff" d="M-40-60h150v150h-150z"/>${over.map((o, j) => `<g class="${cls(i + 1 + j)}">${drop(o, `stroke="#000" stroke-width="${(2 * GAP / o.size).toFixed(2)}" stroke-linejoin="round"`)}</g>`).join('')}</mask>` : '';
    return `${hole}<g${hole ? ` mask="url(#${id}-${i})"` : ''}><g class="${cls(i)}">${drop(p, `fill="${p.color}"`)}${i === face ? look : ''}</g></g>`;
  }).join('')}</g>`;
}
// El huevo son las dos mitades del logo, cerradas. Con cada toque se separan un poco más.
const SHELL = 'M32 3C20 3 11 20 11 34C11 46 19 54 32 54S53 46 53 34C53 20 44 3 32 3Z', CURVE = 'M58-2C48 12 47 24 36 27C25 30 21 38 8 60';
const half = (side, rest, color) => `<g class="half ${side}"><g clip-path="url(#pet-shell)"><path mask="url(#pet-seam)" d="${CURVE}${rest}Z" fill="${color}"/></g></g>`;
export const EGG = `<clipPath id="pet-shell"><path d="${SHELL}"/></clipPath><mask id="pet-seam" maskUnits="userSpaceOnUse" x="-10" y="-10" width="90" height="90"><path fill="#fff" d="M-10-10h90v90h-90z"/><path d="${CURVE}" fill="none" stroke="#000" stroke-width="${GAP * 1.5}"/></mask><g class="shell">${half('left', 'H-10V-10H58', CORAL)}${half('right', 'V80H80V-10', BLUE)}</g>`;

const SPOTS = [
  { sel: '#composer', at: .84, doing: ['sleep', 'sway', 'peek', 'juggle'] },
  { sel: '#composer', at: .16, doing: ['sway', 'peek', 'juggle'] },
  { sel: '#phones', at: .5, doing: ['juggle', 'peek'] },
  { sel: '#railin .btn.add', at: .8, doing: ['peek', 'sway', 'sleep'] },
];
const any = (list) => list[Math.floor(Math.random() * list.length)];

export function setupPet({ api, toast }) {
  let state = { stage: 'none' }, el = null, spot = null, doing = 'sway', taps = 0, moveAt = 0, stirAt = 0, drawn = '';
  const ends = {};
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // Encima de la caja puede haber una barra con botones: entonces se sube a ella.
  const base = (s) => (s.sel === '#composer' && ['plus', 'job'].map((id) => document.getElementById(id)).find((n) => n && !n.hidden)) || document.querySelector(s.sel);
  const visible = (s) => {
    const n = base(s);
    if (!n || n.closest('[hidden]')) return null;
    const r = n.getBoundingClientRect();
    return r.width > 30 && r.top > 60 && r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 40 && getComputedStyle(n).visibility !== 'hidden' ? r : null;
  };
  function paint() {
    const key = state.stage === 'egg' ? 'egg' : state.kind;
    if (key !== drawn) { drawn = key; el.innerHTML = `<svg viewBox="0 0 64 56" aria-hidden="true">${key === 'egg' ? EGG : draw(key)}</svg>`; }
    el.dataset.doing = key === 'egg' ? 'egg' : doing;
  }
  function place() {
    if (!el) return;
    if (!spot || !visible(spot) || Date.now() > moveAt) {
      const open = SPOTS.filter(visible), others = open.filter((s) => s !== spot), next = any(others.length ? others : open);
      if (spot && next !== spot) act('hop', 650);
      spot = next ?? null; moveAt = Date.now() + 40_000 + Math.random() * 50_000;
      if (spot) { doing = any(spot.doing); stirAt = 0; }
    }
    const r = spot && visible(spot);
    el.hidden = !r || document.body.classList.contains('typing') || document.body.classList.contains('drawer') && !spot.sel.startsWith('#railin');
    if (!r) return;
    paint();
    if (Date.now() > stirAt) stir();
    el.style.left = `${Math.round(r.left + r.width * spot.at - el.offsetWidth / 2)}px`;
    el.style.top = `${Math.round(r.top - el.offsetHeight + 2)}px`;
  }
  function act(name, ms) { el.classList.remove(name, 'awake'); void el.offsetWidth; el.classList.add(name); clearTimeout(ends[name]); ends[name] = setTimeout(() => el?.classList.remove(name), ms); }
  /** Se mueve un rato y descansa: moverse sin parar tiene ocupado un núcleo del procesador. */
  function stir() {
    if (!el || ['awake', 'hop', 'joy', 'shake'].some((x) => el.classList.contains(x))) return;
    act('awake', 6200); stirAt = Date.now() + 32_000 + Math.random() * 20_000;
  }
  /** Te sigue con la mirada. */
  addEventListener('pointermove', (e) => {
    if (!el || el.hidden || calm.matches || state.stage !== 'pet') return;
    const r = el.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, far = Math.hypot(x, y) || 1, k = Math.min(1, far / 160) * 2.4;
    el.style.setProperty('--lx', `${(x / far * k).toFixed(2)}px`); el.style.setProperty('--ly', `${(y / far * k).toFixed(2)}px`);
  }, { passive: true });
  const called = () => state.name || KINDS[state.kind]?.name || 'tu mascota';
  /** Se le puede poner el nombre que quieras. */
  function rename(born) {
    const dlg = document.getElementById('dlg');
    const input = h('input', { type: 'text', maxlength: 16, value: called(), 'aria-label': 'Nombre' });
    input.was = input.value;
    const portrait = h('div', { class: 'portrait', 'aria-hidden': 'true' });
    // Otra copia del dibujo necesita sus propios huecos.
    portrait.innerHTML = `<svg viewBox="0 0 64 56">${draw(state.kind).replaceAll('pet-', 'portrait-')}</svg>`;
    dlg.className = 'glass';
    dlg.replaceChildren(h('form', { onsubmit: async (e) => { e.preventDefault(); try { apply(await api('POST', '/api/pet', { name: input.value })); dlg.close(); } catch (x) { toast(x.message, { bad: true }); } } },
      portrait, h('h2', {}, born ? `Ha nacido ${KINDS[state.kind].name}` : '¿Cómo se llama?'), h('label', { class: 'field' }, 'Nombre', input),
      h('div', { class: 'btns' }, h('button', { class: 'btn' }, 'Guardar'), h('button', { class: 'btn quiet', type: 'button', onclick: () => dlg.close() }, born ? 'Dejar así' : 'Cancelar'))));
    dlg.showModal();
    input.select();
  }
  async function tap() {
    moveAt = Date.now() + 40_000;
    if (state.stage !== 'egg') { if (doing === 'sleep' || doing === 'peek') doing = 'sway'; place(); return act('joy', 900); }
    taps++;
    el.dataset.taps = taps;
    act('shake', 500);
    if (taps < 3) return;
    const born = await api('POST', '/api/pet', { hatch: true }).catch((e) => { taps = 0; delete el.dataset.taps; throw e; });
    if (!calm.matches) await new Promise((ok) => setTimeout(ok, 420));
    delete el.dataset.taps;
    doing = 'sway';
    apply(born);
    act('joy', 900);
    setTimeout(() => rename(true), calm.matches ? 0 : 900);
  }
  function apply(next) {
    const was = state.stage;
    state = next;
    if (state.stage === 'none' || state.hidden) { el?.remove(); el = null; drawn = ''; return; }
    if (!el) {
      el = h('button', { id: 'pet', type: 'button', onpointerenter: stir, onclick: () => tap().catch((e) => toast(e.message, { bad: true })), oncontextmenu: (e) => { e.preventDefault(); if (state.stage === 'pet') rename(); } });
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
