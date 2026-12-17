// Caché para jugar sin conexión.
// - Los archivos con huella en el nombre (assets/index-XXXX.js) no cambian nunca: primero caché.
// - Todo lo demás (HTML, modelos, imágenes) primero red, para que una versión nueva llegue
//   siempre; el navegador revalida con su propia caché HTTP, así que no se vuelve a descargar
//   lo que no ha cambiado. Sin conexión se sirve la copia guardada.
const CACHE = 'magic-chess-v3';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icons/icon-192.png', './img/carga-s.webp'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const save = (req, r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return r; };
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => save('./', r)).catch(() => caches.match('./')));
    return;
  }
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => save(req, r))));
    return;
  }
  e.respondWith(fetch(req).then((r) => save(req, r)).catch(() => caches.match(req)));
});
