// Generado con «node web/build.mjs» a partir de public/. No lo edites aquí.
// Movimiento. Todo parte de donde está el elemento en ese instante, así que cualquier animación se puede interrumpir.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => calm.matches;

function springEasing(zeta, turns) {
  const w = 2 * Math.PI * turns, wd = w * Math.sqrt(1 - zeta ** 2);
  const pts = Array.from({ length: 33 }, (_, i) => { const t = i / 32; return i === 32 ? 1 : +(1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + (zeta * w / wd) * Math.sin(wd * t))).toFixed(4); });
  return `linear(${pts.join(',')})`;
}
const SPRING = springEasing(0.72, 1.35);
const SOFT = 'cubic-bezier(.2,.8,.2,1)';
document.documentElement.style.setProperty('--spring', SPRING);

/** Muelle físico para lo que se arrastra. */
class Spring {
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
function flip(root, change) {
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
function slide(out, into, dir, axis = 'X') {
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
function elastic(scroller, inner) {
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
function swipeState(el, onMove) {
  let s = swipes.get(el);
  if (!s) swipes.set(el, s = new Spring((x) => { el.style.transform = Math.abs(x) < 0.3 ? '' : `translateX(${x}px)`; s?.onMove?.(x); }));
  if (onMove) s.onMove = onMove;
  return s;
}
const swipe = ({ min = -Infinity, max = Infinity, onMove, onEnd }) => ({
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
const dragged = (el) => performance.now() - (el?._dragged ?? -1e4) < 120;

/** Mantener pulsado. Al soltar antes de tiempo, retrocede desde donde iba. */
const holds = new WeakMap();
function holdHandlers(fire, fallback) {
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
function particles(x, y, colors, n = 46) {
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
function lens(el, { edge = 22, power = 46 } = {}) {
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
function themeWipe(x, y, apply) {
  vt?.skipTransition();
  if (!document.startViewTransition || reduced()) return apply();
  const t = vt = document.startViewTransition(apply);
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 650, easing: SOFT, pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  t.finished.finally(() => { if (vt === t) vt = null; });
}

// Cada icono son cinco trazos con la misma estructura, así cualquiera se transforma en otro.
const N = 5;
const seg = (s) => s.length === 8 ? s : [s[0], s[1], s[0] + (s[2] - s[0]) / 3, s[1] + (s[3] - s[1]) / 3, s[0] + (s[2] - s[0]) * 2 / 3, s[1] + (s[3] - s[1]) * 2 / 3, s[2], s[3]];
const make = (...s) => Array.from({ length: N }, (_, i) => seg(s[i % s.length])).map((a) => `M${a[0]} ${a[1]}C${a.slice(2).join(' ')}`).join('');
const dot = (x, y) => [x, y, x + 0.01, y];
const ICONS = {
  send: make([12, 19, 12, 5], [12, 5, 6, 11], [12, 5, 18, 11]),
  stop: make([7, 7, 17, 7], [17, 7, 17, 17], [17, 17, 7, 17], [7, 17, 7, 7]),
  play: make([8, 5, 19, 12], [19, 12, 8, 19], [8, 19, 8, 5]),
  pause: make([9, 6, 9, 18], [15, 6, 15, 18]),
  plus: make([12, 5, 12, 19], [5, 12, 19, 12]),
  close: make([6, 6, 18, 18], [18, 6, 6, 18]),
  check: make([5, 13, 10, 18], [10, 18, 19, 7]),
  down: make([6, 9, 12, 15], [12, 15, 18, 9]),
  up: make([6, 15, 12, 9], [12, 9, 18, 15]),
  more: make(dot(5, 12), dot(12, 12), dot(19, 12)),
  bang: make([12, 5, 12, 13], dot(12, 18)),
  menu: make([4, 7, 20, 7], [4, 12, 20, 12], [4, 17, 20, 17]),
  swap: make([4, 8, 20, 8], [20, 8, 16, 4], [20, 16, 4, 16], [4, 16, 8, 20]),
  pin: make([12, 14, 12, 21], [6, 14, 18, 14], [9, 4, 8, 14], [15, 4, 16, 14], [8, 4, 16, 4]),
  unpin: make([12, 14, 12, 21], [6, 14, 18, 14], [9, 4, 8, 14], [15, 4, 16, 14], [4, 3, 20, 21]),
  trash: make([5, 7, 19, 7], [7, 7, 8, 20], [8, 20, 16, 20], [16, 20, 17, 7], [10, 4, 14, 4]),
  chat: make([5, 5, 19, 5], [19, 5, 19, 16], [19, 16, 11, 16], [11, 16, 6, 20], [5, 5, 6, 20]),
  jobs: make([9, 7, 20, 7], [9, 12, 20, 12], [9, 17, 20, 17], [4, 7, 4.01, 17], dot(4, 12)),
  usage: make([5, 20, 5, 13], [12, 20, 12, 5], [19, 20, 19, 10]),
  settings: make([4, 8, 20, 8], [4, 16, 20, 16], [9, 5, 9, 11], [15, 13, 15, 19]),
  spark: make([12, 3, 12, 21], [3, 12, 21, 12], [7.5, 7.5, 16.5, 16.5], [16.5, 7.5, 7.5, 16.5]),
  back: make([19, 12, 5, 12], [5, 12, 11, 6], [5, 12, 11, 18]),
  help: make([8, 9, 8, 3.6, 16, 3.6, 16, 8.6], [16, 8.6, 16, 11.4, 12, 11.2, 12, 14.6], dot(12, 19)),
  search: make([5, 11, 5, 3, 17, 3, 17, 11], [17, 11, 17, 19, 5, 19, 5, 11], [15.5, 15.5, 20, 20]),
  local: make([4, 5, 20, 5], [20, 5, 20, 16], [20, 16, 4, 16], [4, 16, 4, 5], [8, 20, 16, 20]),
  clip: make([20, 11.5, 12, 19.5], [12, 19.5, 6.5, 24, 0.5, 18, 5, 12.5], [5, 12.5, 13, 4.5], [13, 4.5, 16.5, 1.5, 21, 6, 17.5, 9.5], [17.5, 9.5, 10.5, 16.5, 6.5, 14.5, 14, 7]),
  mic: make([9, 11, 9, 2, 15, 2, 15, 11], [9, 11, 9, 15.5, 15, 15.5, 15, 11], [5.5, 11, 5.5, 19.5, 18.5, 19.5, 18.5, 11], [12, 17.5, 12, 21], [9, 21, 15, 21]),
  phone: make([8, 3, 16, 3], [16, 3, 16, 21], [16, 21, 8, 21], [8, 21, 8, 3], [11, 18, 13, 18]),
  merge: make([5, 5, 5, 14, 12, 12, 12, 20], [19, 5, 19, 14, 12, 12, 12, 20], [12, 20, 8, 16], [12, 20, 16, 16]),
  link: make([10, 7, 6, 7, 3, 9, 3, 12], [3, 12, 3, 15, 6, 17, 10, 17], [14, 7, 18, 7, 21, 9, 21, 12], [21, 12, 21, 15, 18, 17, 14, 17], [8, 12, 16, 12]),
  refresh: make([5, 12, 5, 4, 15, 2.5, 18.5, 8.5], [19, 12, 19, 20, 9, 21.5, 5.5, 15.5], [18.5, 3.5, 18.5, 8.5, 18.5, 8.5, 13.5, 8.5], [5.5, 20.5, 5.5, 15.5, 5.5, 15.5, 10.5, 15.5]),
  open: make([7, 17, 17, 7], [17, 7, 9, 7], [17, 7, 17, 15]),
};
/* Sol y luna: seis curvas cada uno, con los mismos puntos de partida, para pasar de uno a otro */
const arc = (cx, cy, r, from, to, n) => Array.from({ length: n }, (_, i) => {
  const rad = Math.PI / 180, a = (from + (to - from) * i / n) * rad, b = (from + (to - from) * (i + 1) / n) * rad, k = 4 / 3 * Math.tan((b - a) / 4) * r;
  const at = (x, y) => `${(cx + x).toFixed(2)} ${(cy + y).toFixed(2)}`, [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  return `${i ? '' : `@${at(r * ca, r * sa)}`}C${at(r * ca - k * sa, r * sa + k * ca)} ${at(r * cb + k * sb, r * sb - k * cb)} ${at(r * cb, r * sb)}`;
}).join('');
const join = (a, b) => `${a.replace('@', 'M')}${b.replace(/@[^C]*/, '')}Z`;
const SUN = join(arc(12, 12, 4.3, 11.6, 258.4, 4), arc(12, 12, 4.3, 258.4, 371.6, 2));
const MOON = join(arc(11.2, 12.8, 8.6, 11.6, 258.4, 4), arc(14.88, 9.12, 7.2, 221.3, 48.7, 2));
customElements.define('i-con', class extends HTMLElement {
  static observedAttributes = ['name'];
  attributeChangedCallback(_, __, name) {
    if (!this.p) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      this.p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      svg.append(this.p); this.append(svg);
    }
    const d = ICONS[name] ?? ICONS.more;
    this.p.setAttribute('d', d);
    this.p.style.setProperty('d', `path("${d}")`);
  }
});

const fmt = new Intl.NumberFormat('es');
const short = new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 });
const num = (n) => (n >= 10_000 ? short : fmt).format(n);
/** Número con rodillos: cada cifra gira hasta la nueva, también si cambia a mitad de giro. */
customElements.define('num-roll', class extends HTMLElement {
  static observedAttributes = ['value', 'suffix'];
  connectedCallback() { this.draw(); }
  attributeChangedCallback() { if (this.isConnected) this.draw(); }
  draw() {
    const text = num(Number(this.getAttribute('value')) || 0) + (this.getAttribute('suffix') ?? '');
    if (!this.box) {
      this.sr = document.createElement('span'); this.sr.className = 'sr';
      this.box = document.createElement('span'); this.box.className = 'roll'; this.box.setAttribute('aria-hidden', 'true');
      this.append(this.sr, this.box);
    }
    if (this.sr.textContent === text) return;
    this.sr.textContent = text;
    const chars = [...text];
    while (this.box.childElementCount > chars.length) this.box.firstChild.remove();
    while (this.box.childElementCount < chars.length) this.box.prepend(document.createElement('span'));
    chars.forEach((c, i) => {
      const cell = this.box.children[i];
      if (/\d/.test(c)) {
        if (!cell.firstElementChild) {
          cell.className = 'digit'; cell.textContent = '';
          const strip = document.createElement('span');
          for (let n = 0; n < 10; n++) { const s = document.createElement('span'); s.textContent = n; strip.append(s); }
          cell.append(strip); strip.getBoundingClientRect();
        }
        cell.firstElementChild.style.transform = `translateY(${-c * 10}%)`;
      } else { cell.className = ''; cell.textContent = c; }
    });
  }
});
customElements.define('time-run', class extends HTMLElement {
  connectedCallback() { this.t = setInterval(() => this.draw(), 1000); this.draw(); }
  disconnectedCallback() { clearInterval(this.t); }
  draw() {
    const s = Math.max(0, Math.round(((Number(this.getAttribute('until')) || Date.now()) - Number(this.getAttribute('since'))) / 1000));
    this.textContent = s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  }
});

// Creación y actualización de elementos. El texto entra siempre como texto, nunca como HTML.
const SVG = new Set(['svg', 'circle', 'path', 'g', 'line']);
function h(tag, props, ...kids) {
  const el = SVG.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  el._on = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) { el[k] = v; el._on[k] = v; }
    else if (k === 'style') for (const [n, x] of Object.entries(v)) el.style.setProperty(n, x);
    else if (k === 'key') el.setAttribute('data-key', v);
    else if (k === 'value' && tag !== 'num-roll' && tag !== 'option') { el.value = v; }
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x != null && x !== false && x !== ''));
  return el;
}

const EVENTS = (a, b) => new Set([...Object.keys(a._on ?? {}), ...Object.keys(b._on ?? {})]);
/** Convierte `from` en `to` conservando los nodos: así no se pierden foco, animaciones ni gestos en curso. */
function morph(from, to) {
  if (from.nodeType === 3) { if (from.data !== to.data) from.data = to.data; return; }
  if (from.hasAttribute('data-static')) return;
  for (const { name } of [...from.attributes]) if (name !== 'style' && !to.hasAttribute(name)) from.removeAttribute(name);
  for (const { name, value } of to.attributes) if (name !== 'style' && from.getAttribute(name) !== value) from.setAttribute(name, value);
  if (to.style?.length) for (const n of to.style) if (from.style.getPropertyValue(n) !== to.style.getPropertyValue(n)) from.style.setProperty(n, to.style.getPropertyValue(n));
  for (const k of EVENTS(from, to)) from[k] = to._on?.[k] ?? null;
  from._on = to._on;
  if (!from.localName.includes('-')) morphKids(from, [...to.childNodes]);
}
function morphKids(parent, next) {
  const id = (n) => n.nodeType === 1 ? n.dataset.key : undefined;
  const old = [...parent.childNodes];
  const keyed = new Map(old.filter((n) => id(n)).map((n) => [n.localName + id(n), n]));
  const loose = old.filter((n) => !id(n));
  let at = parent.firstChild;
  for (const n of next) {
    let m;
    if (id(n)) { m = keyed.get(n.localName + id(n)); keyed.delete(n.localName + id(n)); }
    else { const i = loose.findIndex((o) => o.nodeName === n.nodeName); if (i >= 0) [m] = loose.splice(i, 1); }
    if (m) {
      if (m === at) at = at.nextSibling; else parent.insertBefore(m, at);
      morph(m, n);
    } else parent.insertBefore(n, at);
  }
  for (const n of [...keyed.values(), ...loose]) n.remove();
}

function inline(s) {
  return s.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((p) => p.startsWith('`') && p.length > 2 ? h('code', {}, p.slice(1, -1)) : p.startsWith('**') && p.length > 4 ? h('strong', {}, p.slice(2, -2)) : p);
}
function md(text) {
  const box = h('div', { class: 'text' });
  (text ?? '').split(/```[^\n]*\n([\s\S]*?)```/).forEach((part, i) => {
    if (i % 2) return box.append(h('pre', {}, part));
    let ul = null;
    for (const line of part.split('\n')) {
      const li = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/);
      if (li) { if (!ul) box.append(ul = h('ul')); ul.append(h('li', {}, inline(li[1]))); continue; }
      ul = null;
      if (line.trim()) box.append(h('p', {}, inline(line.replace(/^#+\s*(.*)$/, '**$1**'))));
    }
  });
  return box;
}
