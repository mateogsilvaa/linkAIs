// Creación y actualización de elementos. El texto entra siempre como texto, nunca como HTML.
const SVG = new Set(['svg', 'circle', 'path', 'g', 'line']);
export function h(tag, props, ...kids) {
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
export function morph(from, to) {
  if (from.nodeType === 3) { if (from.data !== to.data) from.data = to.data; return; }
  if (from.hasAttribute('data-static')) return;
  for (const { name } of [...from.attributes]) if (name !== 'style' && !to.hasAttribute(name)) from.removeAttribute(name);
  for (const { name, value } of to.attributes) if (name !== 'style' && from.getAttribute(name) !== value) from.setAttribute(name, value);
  if (to.style?.length) for (const n of to.style) if (from.style.getPropertyValue(n) !== to.style.getPropertyValue(n)) from.style.setProperty(n, to.style.getPropertyValue(n));
  for (const k of EVENTS(from, to)) from[k] = to._on?.[k] ?? null;
  from._on = to._on;
  // Lo que se ve en un interruptor o una barra no es su atributo: tras moverlos, hay que ponerlo aparte.
  if (from.localName === 'input') { if (from.type === 'checkbox') from.checked = to.checked; else if (from.type === 'range' && from.value !== to.value) from.value = to.value; }
  if (!from.localName.includes('-')) morphKids(from, [...to.childNodes]);
}
export function morphKids(parent, next) {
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
export function md(text) {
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
