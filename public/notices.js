// Avisos: qué pantalla estás mirando, permiso en el móvil y qué pasa cuando llega uno con la app abierta.
import { h } from './dom.js';

const icon = (name) => h('i-con', { name });
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const SCREEN = crypto.randomUUID?.() ?? String(Math.random()).slice(2);

export function createNotices({ S, AWAY, api, toast, store, dialog, closeDialog, go, render, install }) {
  let state = null, working = false;

  /* Si lo tienes delante, no hace falta avisar. «Delante» es con la ventana activa y usándola. */
  let told = '', last = 0;
  function here(force) {
    const active = !document.hidden && (AWAY || document.hasFocus()), key = `${active}:${S.id}`;
    if (S.offline || (key === told && (!active || (force !== true && Date.now() - last < 30_000)))) return;
    told = key; last = Date.now();
    api('POST', '/api/here', { screen: SCREEN, project: S.id, active }).catch(() => { told = ''; });
  }
  for (const ev of ['focus', 'blur', 'pageshow']) addEventListener(ev, () => here());
  document.addEventListener('visibilitychange', () => { here(); if (!document.hidden) seen(); });
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'scroll']) addEventListener(ev, () => here(), { passive: true, capture: true });
  // El móvil bloqueado se nota solo; con la pantalla encendida, sigues ahí.
  if (AWAY) setInterval(here, 60_000);

  function seen() { navigator.clearAppBadge?.().catch(() => {}); navigator.serviceWorker?.ready.then((r) => r.getNotifications?.()).then((l) => l?.forEach((n) => n.close())).catch(() => {}); }
  addEventListener('focus', seen);

  /** Ha llegado un aviso con LinkAIs abierto. */
  function arrived(e) {
    if (document.hidden || !document.hasFocus()) window.ipc?.postMessage('ping');
    if (e.projectId !== S.id) toast(`${e.project}: ${e.title.toLowerCase()}.`, { action: 'Ver', run: () => go({ id: e.projectId, tab: 'chat' }) });
  }
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.go) go({ id: e.data.go, tab: 'chat' }); });

  async function load() {
    try { state = await api('GET', '/api/notices'); } catch { return; }
    // El navegador puede haber cambiado de dirección o perdido el permiso.
    if (AWAY && state.on && can()) {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (!sub || Notification.permission !== 'granted') state = await api('POST', '/api/notices', { on: false }).catch(() => state);
      else await api('POST', '/api/notices', { on: true, sub: sub.toJSON() }).catch(() => {});
    }
    render();
  }
  async function turn(on) {
    working = true; render();
    try {
      if (!AWAY) { state = await api('POST', '/api/notices', { on }); return; }
      const reg = await navigator.serviceWorker.ready, old = await reg.pushManager.getSubscription();
      if (!on) { await old?.unsubscribe(); state = await api('POST', '/api/notices', { on: false }); return; }
      if (await Notification.requestPermission() !== 'granted') throw new Error(ios ? 'El iPhone no ha dado permiso. Cámbialo en Ajustes, Notificaciones, LinkAIs.' : 'El móvil no ha dado permiso. Cámbialo en los ajustes de notificaciones de esta app.');
      await old?.unsubscribe();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(state?.key ?? (await api('GET', '/api/notices')).key) });
      state = await api('POST', '/api/notices', { on: true, sub: sub.toJSON() });
      await api('POST', '/api/notices/test');
    } finally { working = false; render(); }
  }
  const safe = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, { bad: true }); render(); } };

  function panel() {
    const on = AWAY ? !!state?.on : state?.desktop !== false;
    const need = AWAY && !can();
    return h('section', { class: 'panel', key: 'notices' }, h('h2', { id: 'notices-title' }, 'Avisos'),
      h('p', { class: 'mute' }, 'Cuando haga falta tu visto bueno, cuando un trabajo termine o cuando algo se atasque. Si ya lo estás mirando, no te llega nada.'),
      need ? h('div', { class: 'btns', style: { 'margin-top': '16px' } }, h('p', { class: 'mute' }, ios ? 'En el iPhone, los avisos solo llegan a la app instalada en la pantalla de inicio.' : 'Este navegador no admite avisos. Instala LinkAIs desde Chrome.'), h('button', { type: 'button', class: 'btn quiet', onclick: install }, icon('plus'), h('span', {}, 'Cómo instalarla')))
        : [h('label', { class: 'switch', key: 'sw' }, h('span', {}, AWAY ? 'Avisarme en este móvil' : 'Avisarme en este ordenador', h('small', {}, AWAY ? 'Llegan aunque la app esté cerrada. Van cifrados: ni Google ni Apple pueden leerlos.' : 'Salen como avisos del sistema, aunque la ventana esté cerrada.')),
          h('input', { type: 'checkbox', role: 'switch', name: 'notices', id: 'sw-notices', checked: on, disabled: working || !state, onchange: safe((e) => turn(e.target.checked)) })),
        on && h('div', { class: 'btns', key: 'try', style: { 'margin-top': '16px' } }, h('button', { type: 'button', class: 'btn quiet', disabled: working, onclick: safe(async () => { await api('POST', '/api/notices/test'); toast('Aviso enviado.'); }) }, icon('send'), h('span', {}, 'Probar')))]);
  }
  /** En el móvil se ofrece una sola vez, justo cuando hay algo en marcha que esperar. */
  function suggest() {
    if (!AWAY || !state || state.on || !can() || Notification.permission !== 'default' || store.get('asked') || document.getElementById('dlg').open) return;
    store.set('asked', true);
    dialog('', h('div', { class: 'phone' }, h('h2', {}, '¿Te aviso cuando termine?'), h('p', {}, 'También cuando haga falta tu visto bueno. Así puedes cerrar la app mientras trabajan.'),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: safe(async () => { closeDialog(); await turn(true); }) }, icon('check'), h('span', {}, 'Sí, avísame')), h('button', { type: 'button', class: 'btn quiet', onclick: closeDialog }, h('span', {}, 'Ahora no')))));
  }
  return { here, load, panel, suggest, arrived, on: () => !!state && (AWAY ? state.on : state.desktop) };
}
