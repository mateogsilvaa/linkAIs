// Cada icono son cinco trazos con la misma estructura, así cualquiera se transforma en otro.
const N = 5;
const seg = (s) => s.length === 8 ? s : [s[0], s[1], s[0] + (s[2] - s[0]) / 3, s[1] + (s[3] - s[1]) / 3, s[0] + (s[2] - s[0]) * 2 / 3, s[1] + (s[3] - s[1]) * 2 / 3, s[2], s[3]];
const make = (...s) => Array.from({ length: N }, (_, i) => seg(s[i % s.length])).map((a) => `M${a[0]} ${a[1]}C${a.slice(2).join(' ')}`).join('');
const dot = (x, y) => [x, y, x + 0.01, y];
export const ICONS = {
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
export const SUN = join(arc(12, 12, 4.3, 11.6, 258.4, 4), arc(12, 12, 4.3, 258.4, 371.6, 2));
export const MOON = join(arc(11.2, 12.8, 8.6, 11.6, 258.4, 4), arc(14.88, 9.12, 7.2, 221.3, 48.7, 2));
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
export const num = (n) => (n >= 10_000 ? short : fmt).format(n);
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
