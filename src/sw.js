/* global VERSION, FILES -- added by the build, see vite.config.js */

// Caches the app so it can be installed and starts offline.
const CACHE = `dice-roller-${VERSION}`;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
});

// The files are the same for every request, so a server's Vary header (such as Vary: Origin
// for the page's crossorigin script) must not make the lookup miss.
const fromCache = (request) => caches.match(request, { ignoreVary: true });

// The page comes from the network when there is one, so a new deploy shows on the next load.
// Its files are named by content hash, so the cached copies are always current.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    request.mode === 'navigate'
      ? fetch(request).catch(() => fromCache('/index.html'))
      : fromCache(request).then((cached) => cached ?? fetch(request)),
  );
});
