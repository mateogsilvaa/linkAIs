// Movimiento. Todo parte de donde está el elemento en ese instante, así que cualquier animación se puede interrumpir.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => calm.matches;

function springEasing(zeta, turns) {
  const w = 2 * Math.PI * turns, wd = w * Math.sqrt(1 - zeta ** 2);
  const pts = Array.from({ length: 33 }, (_, i) => { const t = i / 32; return i === 32 ? 1 : +(1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + (zeta * w / wd) * Math.sin(wd * t))).toFixed(4); });
  return `linear(${pts.join(',')})`;
}
export const SPRING = springEasing(0.72, 1.35);
export const SOFT = 'cubic-bezier(.2,.8,.2,1)';
document.documentElement.style.setProperty('--spring', SPRING);

/** Muelle físico para lo que se arrastra. */
export class Spring {
  constructor(draw, { k = 320, c = 30 } = {}) { Object.assign(this, { x: 0, v: 0, to: 0, k, c, draw }); }
  set(x) { cancelAnimationFrame(this.raf); this.raf = 0; this.v = 0; this.x = this.to = x; this.draw(x); }
  go(to, v = this.v) {
    this.to = to; this.v = v;
    if (reduced()) return this.set(to);
    if (this.raf) return;
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000); last = now;
      for (let i = 0; i < 4; i++) { this.v += (-this.k * (this.x - this.to) - this.c * this.v) * dt / 4; this.x += this.v * dt / 4; }
      if (Math.abs(this.x - this.to) < 0.3 && Math.abs(this.v) < 6) { this.raf = 0; this.v = 0; this.x = this.to; this.draw(this.x); return; }
      this.draw(this.x);
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
}
const rubber = (x, max) => Math.sign(x) * max * (1 - 1 / (Math.abs(x) * 0.55 / max + 1));

/** Reordenar: mide antes y después de cambiar el DOM y desliza cada pieza a su sitio. */
export function flip(root, change) {
  const before = new Map([...root.querySelectorAll('[data-flip]')].map((el) => [el, el.getBoundingClientRect()]));
  const top = root.scrollTop;
  change();
  if (reduced() || !before.size) return;
  const shift = root.scrollTop - top;
  for (const el of root.querySelectorAll('[data-flip]')) {
    el._flip?.cancel();
    const a = before.get(el);
    if (!a) { el.animate([{ opacity: 0, transform: 'translateY(14px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: SOFT }); continue; }
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top - shift;
    if (Math.abs(dx) + Math.abs(dy) < 1 || !a.width || !b.width) continue;
    el._flip = el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 620, easing: SPRING });
  }
}

/** Cambio de vista: la nueva entra desde el lado hacia el que vas. */
export function slide(out, into, dir, axis = 'X') {
  const go = (el, rest, target, done) => {
    const cs = getComputedStyle(el);
    const from = el._slide ? { transform: cs.transform, opacity: cs.opacity } : rest;
    el._slide?.cancel();
    if (reduced()) { done?.(); return; }
    const a = el._slide = el.animate([from, target], { duration: 460, easing: SOFT, fill: 'both' });
    a.onfinish = () => { el._slide = null; done?.(); a.cancel(); };
  };
  const at = (n) => ({ transform: `translate${axis}(${n}px)`, opacity: 0 });
  const rest = { transform: 'none', opacity: 1 };
  if (out && out !== into) { out.inert = true; go(out, rest, at(-56 * dir), () => { out.hidden = true; }); }
  into.hidden = false; into.inert = false;
  go(into, at(56 * dir), rest);
}

/** Rebote al llegar al final del desplazamiento, con rueda, panel táctil o dedo. */
export function elastic(scroller, inner) {
  const s = new Spring((x) => { inner.style.transform = Math.abs(x) < 0.3 ? '' : `translateY(${x}px)`; }, { k: 260, c: 26 });
  let pull = 0, timer, y0 = null;
  const edge = (d) => (d < 0 ? scroller.scrollTop <= 0 : scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1);
  const end = () => { pull = 0; s.go(0); };
  scroller.addEventListener('wheel', (e) => {
    if (reduced() || e.ctrlKey || !e.deltaY || !edge(e.deltaY) || e.target.closest('pre,textarea')) return;
    pull = Math.max(-500, Math.min(500, pull - e.deltaY * 0.5));
    s.go(rubber(pull, 90)); clearTimeout(timer); timer = setTimeout(end, 90);
  }, { passive: true });
  scroller.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  scroller.addEventListener('touchmove', (e) => {
    const y = e.touches[0].clientY, d = y - y0;
    if (!reduced() && edge(-d) && !e.target.closest('[data-swiping]')) { pull += d; s.set(rubber(pull, 110)); } y0 = y;
  }, { passive: true });
  scroller.addEventListener('touchend', end); scroller.addEventListener('touchcancel', end);
}

/** Arrastre horizontal. `rest` son las posiciones donde puede quedarse; `onEnd` decide según dónde se suelta. */
const swipes = new WeakMap();
export function swipeState(el, onMove) {
  let s = swipes.get(el);
  if (!s) swipes.set(el, s = new Spring((x) => { el.style.transform = Math.abs(x) < 0.3 ? '' : `translateX(${x}px)`; s?.onMove?.(x); }));
  if (onMove) s.onMove = onMove;
  return s;
}
export const swipe = ({ min = -Infinity, max = Infinity, onMove, onEnd }) => ({
  onpointerdown(e) {
    if (e.button || e.target.closest('[data-noswipe]')) return;
    const el = e.currentTarget, s = swipeState(el, onMove), x0 = e.clientX, y0 = e.clientY, from = s.x;
    let on = false, vx = 0, lx = x0, lt = e.timeStamp;
    const move = (ev) => {
      const dx = ev.clientX - x0;
      if (!on) {
        if (Math.abs(ev.clientY - y0) > 10 && Math.abs(dx) < 10) return stop();
        if (Math.abs(dx) < 8) return;
        on = true; el.setPointerCapture(e.pointerId); el.setAttribute('data-swiping', '');
      }
      vx = (ev.clientX - lx) / Math.max(1, ev.timeStamp - lt) * 1000; lx = ev.clientX; lt = ev.timeStamp;
      let x = from + dx;
      if (x < min) x = min + rubber(x - min, 60);
      if (x > max) x = max + rubber(x - max, 60);
      s.set(x);
    };
    const stop = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', cancel);
      setTimeout(() => el.removeAttribute('data-swiping'), 0);
    };
    const up = () => { stop(); if (on) { el._dragged = performance.now(); s.go(onEnd(s.x, vx) ?? 0, vx); } };
    const cancel = () => { stop(); s.go(from); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', cancel);
  },
});
export const dragged = (el) => performance.now() - (el?._dragged ?? -1e4) < 120;

/** Mantener pulsado. Al soltar antes de tiempo, retrocede desde donde iba. */
const holds = new WeakMap();
export function holdHandlers(fire, fallback) {
  const start = (el) => {
    if (el.disabled) return;
    let a = holds.get(el);
    if (!a) {
      a = el.querySelector('.fill').animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 1100, fill: 'both' });
      a.pause(); holds.set(el, a);
      a.onfinish = () => {
        if (a.playbackRate < 0) return;
        el.classList.remove('holding'); holds.delete(el); a.cancel();
        const r = el.getBoundingClientRect(); el._fire(r.left + r.width / 2, r.top + r.height / 2);
      };
    }
    el._fire = fire; el.classList.add('holding'); a.playbackRate = 1; a.play();
  };
  const end = (el) => { const a = holds.get(el); el.classList.remove('holding'); if (a && a.playState === 'running' && a.playbackRate > 0) a.reverse(), a.updatePlaybackRate(-3); };
  const key = (e) => e.key === ' ' || e.key === 'Enter';
  return {
    onpointerdown: (e) => { if (!e.button) { e.currentTarget.setPointerCapture(e.pointerId); start(e.currentTarget); } },
    onpointerup: (e) => end(e.currentTarget), onpointercancel: (e) => end(e.currentTarget), onblur: (e) => end(e.currentTarget),
    onkeydown: (e) => { if (key(e)) { e.preventDefault(); if (!e.repeat) start(e.currentTarget); } },
    onkeyup: (e) => { if (key(e)) { e.preventDefault(); end(e.currentTarget); } },
    oncontextmenu: (e) => e.preventDefault(),
    // Los lectores de pantalla activan sin mantener: para ellos hay una confirmación normal.
    onclick: (e) => { if (e.detail === 0) fallback(); },
  };
}

let cv, ctx, bits = [], raf = 0;
export function particles(x, y, colors, n = 46) {
  if (reduced()) return;
  if (!cv) { cv = document.createElement('canvas'); cv.id = 'fx'; cv.setAttribute('aria-hidden', 'true'); document.body.append(cv); ctx = cv.getContext('2d'); }
  const dpr = Math.min(2, devicePixelRatio);
  if (!bits.length) { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr); }
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 7, v = 90 + Math.random() * 380;
    bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 140, r: 2 + Math.random() * 4.5, c: colors[i % colors.length], t: 0, life: 0.6 + Math.random() * 0.7 });
  }
  if (raf) return;
  let last = performance.now();
  const step = (now) => {
    const dt = Math.min(0.04, (now - last) / 1000); last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    bits = bits.filter((b) => (b.t += dt) < b.life);
    for (const b of bits) {
      b.vy += 620 * dt; b.vx *= 0.985; b.x += b.vx * dt; b.y += b.vy * dt;
      const k = 1 - b.t / b.life;
      ctx.globalAlpha = Math.min(1, k * 2); ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (0.4 + 0.6 * k), 0, 7); ctx.fill();
    }
    raf = bits.length ? requestAnimationFrame(step) : 0;
  };
  raf = requestAnimationFrame(step);
}

/** Cristal líquido: curva lo que hay detrás del borde. Solo Chromium; el resto ve cristal esmerilado. */
export function lens(el, { edge = 22, power = 46 } = {}) {
  if (!navigator.userAgentData?.brands.some((b) => b.brand === 'Chromium') || matchMedia('(prefers-reduced-transparency: reduce)').matches) return;
  const NS = 'http://www.w3.org/2000/svg';
  const id = `lens-${el.id}`;
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'sr'); svg.setAttribute('aria-hidden', 'true');
  const f = document.createElementNS(NS, 'filter');
  for (const [k, v] of Object.entries({ id, x: 0, y: 0, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) f.setAttribute(k, v);
  const img = document.createElementNS(NS, 'feImage'); img.setAttribute('result', 'map');
  const disp = document.createElementNS(NS, 'feDisplacementMap');
  for (const [k, v] of Object.entries({ in: 'SourceGraphic', in2: 'map', scale: power, xChannelSelector: 'R', yChannelSelector: 'G' })) disp.setAttribute(k, v);
  f.append(img, disp); svg.append(f); document.body.append(svg);
  let timer;
  const draw = () => {
    const w = Math.round(el.offsetWidth), ht = Math.round(el.offsetHeight);
    if (w < 40 || ht < 20) return;
    const S = 2, c = document.createElement('canvas'); c.width = Math.ceil(w / S); c.height = Math.ceil(ht / S);
    const g = c.getContext('2d'), d = g.createImageData(c.width, c.height);
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, ht / 2);
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
      const px = i * S - w / 2, py = j * S - ht / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (ht / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
      const inside = -(len + Math.min(Math.max(qx, qy), 0) - r);
      const nx = len ? ox / len : qx > qy ? 1 : 0, ny = len ? oy / len : qx > qy ? 0 : 1;
      const k = inside > edge ? 0 : (1 - Math.max(0, inside) / edge) ** 2;
      const o = (j * c.width + i) * 4;
      d.data[o] = 128 - Math.sign(px) * nx * k * 127; d.data[o + 1] = 128 - Math.sign(py) * ny * k * 127; d.data[o + 2] = 128; d.data[o + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    for (const n of [f, img]) { n.setAttribute('width', w); n.setAttribute('height', ht); }
    img.setAttribute('preserveAspectRatio', 'none'); img.setAttribute('href', c.toDataURL());
    el.style.setProperty('--lens', `url(#${id})`); el.classList.add('lensed');
  };
  new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(draw, 120); }).observe(el);
}

/** El tema nuevo se abre en círculo desde el botón. */
let vt;
export function themeWipe(x, y, apply) {
  vt?.skipTransition();
  if (!document.startViewTransition || reduced()) return apply();
  const t = vt = document.startViewTransition(apply);
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 650, easing: SOFT, pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  t.finished.finally(() => { if (vt === t) vt = null; });
}
