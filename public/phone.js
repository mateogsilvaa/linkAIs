// El móvil: conectarlo desde el ordenador, instalarlo como app y escribir aunque el ordenador esté apagado.
import { h, morphKids } from './dom.js';
import { qr, qrPath } from './qr.js';

/** ¿Se está viendo desde fuera de este ordenador? */
export const AWAY = !['localhost', '127.0.0.1'].includes(location.hostname);
const icon = (name) => h('i-con', { name });
const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const thisPhone = () => (/iPhone/.test(navigator.userAgent) ? 'iPhone' : ios ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Navegador');
const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 2 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`; };
let prompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; });

export function createPhone({ S, api, toast, store, clips, dialog, closeDialog, render, reload }) {
  /* En el ordenador */
  let info = null, box = null, timer = null, working = null;
  const load = async () => { try { info = await api('GET', '/api/remote'); } catch { info = null; } draw(); render(); };
  const act = (key, url, body) => async () => {
    working = key; draw();
    try { const r = await api('POST', url, body); info = r; if (r.link) info.need = r.link; } catch (e) { toast(e.message, { bad: true }); await load(); } finally { working = null; draw(); render(); }
  };
  const button = (key, label, ic, onclick, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, key, disabled: !!working, 'aria-busy': working === key ? 'true' : null, onclick }, icon(working === key ? 'refresh' : ic), h('span', {}, label));
  const link = (href, label) => h('a', { class: 'btn', href, target: '_blank', rel: 'noopener', key: href }, icon('open'), h('span', {}, label));
  const steps = (...items) => h('ol', { class: 'howto', key: 'how' }, items.map((x) => h('li', {}, h('span', {}, x))));

  function view() {
    if (!info) return [h('h2', { key: 't' }, 'Conectar el móvil'), h('div', { class: 'sk', key: 's', style: { height: '180px', 'border-radius': '22px' } })];
    if (info.need) return [h('h2', { key: 't' }, 'Un permiso de Tailscale'), h('p', { key: 'p' }, 'Tailscale te pide activar los enlaces HTTPS de tu cuenta. Solo hace falta una vez. El nombre de este ordenador quedará en el registro público de certificados, pero nadie de fuera podrá entrar.'),
      h('div', { class: 'btns', key: 'b' }, link(info.need, 'Abrir Tailscale'), button('on', 'Ya está, continuar', 'check', act('on', '/api/remote/on'), 'quiet'))];
    if (!info.on) return [h('h2', { key: 't' }, 'Sigue tus proyectos desde el móvil'),
      h('p', { key: 'p' }, 'Tu ordenador hace de servidor y el móvil se conecta a él, en casa o fuera. No hay ninguna nube de LinkAIs. La conexión va cifrada por Tailscale, que es gratis para uso personal.'),
      info.state === 'missing' ? steps('Instala Tailscale en este ordenador e inicia sesión.', 'Instálalo también en el móvil, con la misma cuenta.', 'Vuelve aquí y activa el acceso.')
        : info.state === 'login' ? steps('Abre Tailscale en este ordenador e inicia sesión.', 'Instálalo también en el móvil, con la misma cuenta.', 'Vuelve aquí y activa el acceso.')
          : steps('Instala Tailscale en el móvil, con la misma cuenta que en este ordenador.', 'Activa el acceso y escanea el código.'),
      h('p', { class: 'mute', key: 'm' }, 'Un móvil vinculado puede hacer casi lo mismo que tú aquí: pedir trabajos, aprobarlos e integrarlos.'),
      h('div', { class: 'btns', key: 'b' }, info.state === 'missing' ? link('https://tailscale.com/download', 'Descargar Tailscale') : null,
        info.state === 'ready' ? button('on', 'Activar', 'phone', act('on', '/api/remote/on')) : button('again', 'Comprobar otra vez', 'refresh', again, info.state === 'missing' ? 'quiet' : ''),
        h('button', { type: 'button', class: 'btn quiet', key: 'x', onclick: closeDialog }, h('span', {}, 'Ahora no')))];
    const live = info.code && info.until > Date.now(), rows = live && qr(`${info.url}/#v=${info.code}`), size = rows && rows.length + 8;
    return [h('h2', { key: 't' }, 'Conectar el móvil'),
      !info.working && h('p', { class: 'bad', key: 'w', role: 'alert' }, info.state === 'ready' ? 'Tailscale ya no tiene este enlace. ' : 'Tailscale no está conectado en este ordenador. Ábrelo e inicia sesión. ', button('on', 'Reparar', 'refresh', act('on', '/api/remote/on'), 'quiet')),
      h('div', { class: 'join', key: 'j' },
        live ? h('svg', { class: 'qr', key: `q${info.code}`, viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': 'Código QR con el enlace para el móvil' }, h('path', { d: qrPath(rows) }))
          : h('div', { class: 'qr off', key: 'off' }, button('code', 'Nuevo código', 'refresh', act('code', '/api/remote/code'))),
        h('div', { key: 'd' }, steps('Conecta Tailscale en el móvil.', 'Escanea el código con la cámara.', 'Instala LinkAIs cuando te lo proponga.'),
          live && h('p', { class: 'mute' }, 'O abre el enlace y escribe ', h('b', { class: 'code' }, `${info.code.slice(0, 4)} ${info.code.slice(4)}`), '. Vale una vez, durante 10 minutos.'))),
      h('div', { class: 'addr', key: 'a' }, h('code', {}, info.url), h('button', { type: 'button', class: 'round small', 'aria-label': 'Copiar el enlace', title: 'Copiar el enlace', onclick: async (e) => { const ic = e.currentTarget.firstChild; await navigator.clipboard.writeText(info.url); ic.setAttribute('name', 'check'); setTimeout(() => ic.setAttribute('name', 'jobs'), 1600); } }, icon('jobs'))),
      h('p', { class: 'mute', key: 'same' }, 'La dirección es siempre la misma. Si apagas el ordenador, el móvil guarda lo que escribas y lo envía cuando vuelvas a abrir LinkAIs.'),
      info.autostart !== null && h('label', { class: 'switch', key: 'auto' }, h('span', {}, 'Abrir LinkAIs al encender el ordenador', h('small', {}, 'Se abre minimizado cuando entras en Windows, y así el móvil vuelve a conectarse.')), h('input', { type: 'checkbox', checked: info.autostart, onchange: (e) => act('auto', '/api/remote/autostart', { on: e.target.checked })() })),
      info.devices.length > 0 && h('ul', { class: 'mem', key: 'dev', 'aria-label': 'Móviles vinculados' }, info.devices.map((d) => h('li', { key: d.id }, h('span', {}, d.name, h('small', {}, d.online ? ' · conectado ahora' : ` · visto ${ago(d.seen)}`)), h('button', { type: 'button', class: 'round small', 'aria-label': `Desvincular ${d.name}`, title: 'Desvincular', onclick: act('forget', '/api/remote/forget', { id: d.id }) }, icon('trash'))))),
      h('div', { class: 'btns', key: 'b' }, h('button', { type: 'button', class: 'btn', key: 'ok', onclick: closeDialog }, icon('check'), h('span', {}, 'Listo')), button('off', 'Desactivar', 'close', act('off', '/api/remote/off'), 'quiet danger'))];
  }
  const again = async () => { working = 'again'; draw(); await load(); working = null; draw(); };
  function draw() {
    if (!box?.isConnected) return;
    morphKids(box, view().filter(Boolean));
    clearTimeout(timer);
    if (info?.code) timer = setTimeout(draw, Math.max(500, info.until - Date.now() + 100));
  }
  async function open() {
    box = h('div', { class: 'phone', 'data-static': true });
    dialog('', box); draw();
    if (!info) await load();
    if (info?.on && !(info.code && info.until > Date.now())) await act('code', '/api/remote/code')();
    else load();
  }
  /** Con un móvil ya vinculado basta una burbuja: verde si tiene LinkAIs abierto ahora. */
  function bubble() {
    let el = document.getElementById('phones');
    const on = !AWAY && info?.on && info.devices.length > 0;
    document.body.classList.toggle('has-phones', !!on);
    if (!on) return el?.remove();
    if (!el) { el = h('button', { id: 'phones', class: 'glass', onclick: open }); document.getElementById('stage').append(el); }
    const live = info.devices.filter((d) => d.online), last = [...info.devices].sort((a, b) => b.seen - a.seen)[0];
    const state = !info.working ? 'bad' : live.length ? 'on' : '';
    const text = !info.working ? 'Sin conexión con el móvil' : live.length > 1 ? `${live.length} móviles conectados` : live.length ? `${live[0].name} conectado` : `${last.name}, visto ${ago(last.seen)}`;
    el.className = `glass ${state}`; el.setAttribute('aria-label', `${text}. Ver el acceso desde el móvil`);
    morphKids(el, [icon('phone'), h('span', { class: 'said' }, h('span', {}, text)), h('i', { class: 'led' })]);
  }
  /** Se ofrece al empezar cada conversación mientras no haya ningún móvil. */
  const offer = () => (AWAY || !S.data || info?.devices.length ? null : h('section', { class: 'offer', key: 'offer' }, icon('phone'), h('div', {}, h('h3', {}, info?.on ? 'Ábrelo también en el móvil' : '¿Quieres seguirlo desde el móvil?'),
    h('p', { class: 'mute' }, info?.on ? `Está en ${info.url.slice(8)}, como siempre.` : 'Tu ordenador hace de servidor y te da un enlace para conectarte desde donde estés.')),
  h('button', { class: 'btn quiet', onclick: open }, h('span', {}, info?.on ? 'Ver el enlace' : 'Conectar el móvil'))));

  /* En el móvil */
  const page = (...kids) => { document.querySelector('.gate')?.remove(); document.body.classList.add('gated'); document.body.append(h('main', { class: 'gate glass' }, h('img', { src: 'icon.svg', alt: '', width: 64, height: 64 }), ...kids)); };
  async function pair(code) { await api('POST', '/api/pair', { code, name: thisPhone() }); store.set('paired', true); location.replace('/'); }
  function askCode(error = '') {
    store.set('paired', false);
    // Ya no está vinculado: las conversaciones guardadas se borran. Lo escrito y sin enviar se queda.
    for (const k of Object.keys(localStorage)) if (k.startsWith('last:')) localStorage.removeItem(k);
    const msg = h('p', { class: 'bad', role: 'alert' }, error);
    const input = h('input', { id: 'pair', name: 'code', autocomplete: 'one-time-code', autocapitalize: 'characters', spellcheck: 'false', maxlength: 9, required: true, placeholder: 'ABCD 2345', 'aria-label': 'Código' });
    page(h('h1', {}, 'Vincula este móvil'), h('p', {}, 'En tu ordenador, abre LinkAIs y ve a Ajustes, Móvil. Escribe aquí el código que aparece.'),
      h('form', { onsubmit: async (e) => { e.preventDefault(); const b = e.target.querySelector('.btn'); b.disabled = true; msg.textContent = ''; try { await pair(input.value); } catch (x) { msg.textContent = x.message; b.disabled = false; input.select(); } } }, input, msg, h('button', { class: 'btn' }, h('span', {}, 'Vincular'))));
  }
  /** Deja pasar solo a un móvil vinculado. Sin conexión vale lo último que se supo. */
  async function ready() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    const code = location.hash.match(/^#v=([\w-]+)$/)?.[1];
    if (code) history.replaceState(null, '', '/');
    let app;
    try { app = await api('GET', '/api/app', undefined, 8000); } catch (e) {
      if (!e.away) throw e;
      if (store.get('paired')) return true;
      page(h('h1', {}, 'No encuentro tu ordenador'), h('p', {}, 'Comprueba que está encendido, que LinkAIs está abierto y que Tailscale está conectado en el ordenador y en el móvil.'), h('button', { class: 'btn', onclick: () => location.reload() }, icon('refresh'), h('span', {}, 'Volver a probar')));
      return false;
    }
    if (app.paired) { store.set('paired', true); return true; }
    if (!code) { askCode(); return false; }
    try { await pair(code); } catch (e) { askCode(e.message); }
    return false;
  }
  function install() {
    const how = prompt ? null : ios ? steps(...(/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent) ? ['Abre el enlace en Safari.'] : []), 'Toca Compartir.', 'Elige «Añadir a pantalla de inicio».') : steps('Abre el menú del navegador.', 'Elige «Instalar aplicación» o «Añadir a pantalla de inicio».');
    store.set('install', true);
    dialog('', h('div', { class: 'phone' }, h('h2', {}, 'Instala LinkAIs en el móvil'), h('p', {}, 'Tendrás su icono, se abrirá a pantalla completa y podrás escribir aunque el ordenador esté apagado.'), how,
      h('div', { class: 'btns' }, prompt && h('button', { class: 'btn', onclick: async () => { const p = prompt; prompt = null; closeDialog(); await p.prompt(); } }, icon('plus'), h('span', {}, 'Instalar')), h('button', { class: `btn ${prompt ? 'quiet' : ''}`, onclick: closeDialog }, h('span', {}, prompt ? 'Ahora no' : 'Entendido')))));
  }
  const suggestInstall = () => { if (!installed() && !store.get('install')) setTimeout(() => { if (!document.getElementById('dlg').open) install(); }, 1500); };

  /* Lo escrito sin conexión espera en el móvil. Cada mensaje lleva su número: si se envía dos veces, cuenta una. */
  const box2 = () => store.get('outbox', []);
  const pending = (id) => box2().filter((m) => m.projectId === id);
  let sending = false;
  async function flush() {
    if (sending) return;
    sending = true;
    let sent = 0;
    try {
      for (let m; (m = box2()[0]);) {
        const drop = () => store.set('outbox', box2().filter((x) => x.id !== m.id));
        try { await api('POST', `/api/projects/${m.projectId}/messages`, { id: m.id, text: m.text, to: m.to, files: m.files?.map((f) => f.id) }, 10_000); drop(); sent++; } catch (e) {
          if (e.away || e.status === 401) break;
          drop();
          const d = store.get('drafts', {}); d[m.projectId] = [d[m.projectId], m.text].filter(Boolean).join('\n\n'); store.set('drafts', d);
          if (m.projectId === S.id) document.getElementById('msg').value = d[m.projectId];
          clips.back(m.projectId, m.files);
          toast(`No se ha podido enviar un mensaje y lo he dejado en su borrador. ${e.message}`, { bad: true });
        }
      }
    } finally { sending = false; }
    if (sent) await reload().catch(() => {});
    render();
    return sent;
  }
  function queue(projectId, text, to, files) {
    store.set('outbox', [...box2(), { id: crypto.randomUUID(), projectId, text, to, files: files?.length ? files : undefined, at: Date.now() }]);
    render(true);
    return flush();
  }
  return { open, count: () => (info?.on ? info.devices.length : 0), load, offer, bubble, ready, askCode, install, suggestInstall, installed, pending, flush, queue };
}
