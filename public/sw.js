// Guarda la app en el móvil para poder abrirla con el ordenador apagado. Los datos nunca pasan por aquí.
const CACHE = 'linkais';
const FILES = ['/', '/app.js', '/dom.js', '/icons.js', '/motion.js', '/phone.js', '/talk.js', '/clips.js', '/qr.js', '/tour.js', '/help.js', '/pet.js', '/theme.js', '/style.css', '/archivo.woff2', '/icon.svg', '/icon-192.png', '/app.webmanifest'];
addEventListener('install', (e) => { skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
addEventListener('activate', (e) => e.waitUntil(clients.claim()));
// Antes de recargar se trae la versión nueva entera, para no mezclar archivos de dos versiones.
addEventListener('message', (e) => { if (e.data === 'update') e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => e.ports[0].postMessage(true), () => e.ports[0].postMessage(false))); });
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
