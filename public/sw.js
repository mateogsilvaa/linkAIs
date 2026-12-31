// Guarda la app en el móvil para poder abrirla con el ordenador apagado. Los datos nunca pasan por aquí.
const CACHE = 'linkais';
const FILES = ['/', '/app.js', '/dom.js', '/icons.js', '/motion.js', '/phone.js', '/talk.js', '/clips.js', '/qr.js', '/tour.js', '/help.js', '/pet.js', '/notices.js', '/theme.js', '/style.css', '/archivo.woff2', '/icon.svg', '/icon-192.png', '/app.webmanifest'];
addEventListener('install', (e) => { skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
addEventListener('activate', (e) => e.waitUntil(clients.claim()));
// Antes de recargar se trae la versión nueva entera, para no mezclar archivos de dos versiones.
addEventListener('message', (e) => { if (e.data === 'update') e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => e.ports[0].postMessage(true), () => e.ports[0].postMessage(false))); });
// Los avisos llegan aunque la app esté cerrada.
addEventListener('push', (e) => {
  let n = {};
  try { n = e.data.json(); } catch { /* sin datos: aviso genérico */ }
  e.waitUntil(Promise.all([registration.showNotification(n.title ?? 'LinkAIs', { body: n.body ?? '', icon: '/icon-192.png', badge: '/icon-192.png', tag: `p${n.projectId ?? 0}`, renotify: true, data: { project: n.projectId } }), navigator.setAppBadge?.()]));
});
addEventListener('notificationclick', (e) => {
  e.notification.close();
  const id = e.notification.data?.project;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async ([c]) => {
    if (!c) return clients.openWindow(id ? `/#${id}/chat` : '/');
    await c.focus();
    if (id) c.postMessage({ go: id });
  }));
});
const offline = new Set(), old = new Map(); // páginas abiertas con la copia guardada, y si las nuevas son de la misma versión que ella
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const key = e.request.mode === 'navigate' ? '/' : url.pathname;
  // Primero el ordenador, por si hay versión nueva. Apagado no contesta: a los 2,5 s vale la copia.
  // Lo que decide la página vale para todos sus archivos: mezclar los de dos versiones la dejaría en blanco.
  const page = e.request.mode === 'navigate', get = () => fetch(e.request).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r; });
  // La copia se cambia entera o no se cambia: así sin conexión tampoco sale media de cada.
  const same = async (r) => { const [a, b] = await Promise.all([r.text(), saved().then((x) => x?.text())]); if (a !== b) await caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).catch(() => {}); return a === b; };
  const saved = () => caches.match(key);
  if (page) {
    const fresh = get(), late = new Promise((_, no) => setTimeout(no, 2500));
    fresh.catch(() => {});
    return e.respondWith(Promise.race([fresh, late]).then((r) => { const is = same(r.clone()); old.set(e.resultingClientId, is); e.waitUntil(is); return r; }, async () => {
      const copy = await saved();
      if (!copy) return fresh;
      if (e.resultingClientId) offline.add(e.resultingClientId);
      return copy;
    }));
  }
  e.respondWith((async () => {
    const copy = await saved();
    if (copy && offline.has(e.clientId)) return copy;
    // Si el ordenador se va a media carga, la copia solo vale si es de la versión de esta página.
    try { return await get(); } catch (x) { if (copy && await (old.get(e.clientId) ?? true)) return copy; throw x; }
  })());
});
