const CACHE = 'claselab-v5';

// Solo se cachean estos recursos. Antes se cacheaba CUALQUIER respuesta
// same-origin, lo que dejaba en Cache Storage (de forma indefinida y legible
// por cualquier script del origen) lo que se añadiera en el futuro.
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './study-core.js',
  './ui-actions.js',
  './theme-boot.js',
  './study-plan.css',
  './app.js',
  './study-plan.js',
  './manus-routes.json',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-180.png',
  './icons/favicon-32.png'
];

// Recursos que la app puede pedir y que conviene tener disponibles sin red.
const CACHEABLE = new Set(ASSETS.map((ruta) => new URL(ruta, self.location.origin).href));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Las respuestas de API nunca se cachean: son datos del usuario y pueden
  // contener material generado por la IA.
  if (url.pathname.startsWith('/api/')) return;
  if (e.request.method !== 'GET') return;

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && url.origin === self.location.origin && CACHEABLE.has(url.href)) {
          const clone = res.clone();
          // waitUntil mantiene vivo al service worker mientras escribe, y el
          // catch evita que un error de cuota quede como promesa rechazada.
          e.waitUntil(
            caches.open(CACHE)
              .then((c) => c.put(e.request, clone))
              .catch(() => {})
          );
        }
        return res;
      })
      .catch(() =>
        caches.match(e.request).then((hit) => hit || (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined))
      )
  );
});
