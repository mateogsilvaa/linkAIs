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
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const key = e.request.mode === 'navigate' ? '/' : url.pathname;
  // Primero el ordenador, por si hay versión nueva. Apagado no contesta: a los 2,5 s vale la copia.
  const fresh = fetch(e.request).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); const copy = r.clone(); await (await caches.open(CACHE)).put(key, copy); return r; });
  const saved = () => caches.match(key);
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(Promise.race([fresh, new Promise((_, no) => setTimeout(no, 2500))]).catch(async () => (await saved()) ?? fresh));
});
