// Offline support for the Monthly goals app.
// It only caches the app's own files and the Archivo font.
// It never reads or changes your saved goals (localStorage).
//
// The app page is always fetched fresh when there is signal, so a new
// version of index.html shows up on the next open. Only bump VERSION
// when this file's caching rules change.
const VERSION = 'v1';
const APP_CACHE = 'goals-app-' + VERSION;
const FONT_CACHE = 'goals-fonts';
const APP_FILES = ['./', './apple-touch-icon.png', './manifest.webmanifest'];
const SLOW_NETWORK_MS = 4000;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then(cache => cache.addAll(APP_FILES.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith('goals-app-') && key !== APP_CACHE)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    event.respondWith(openApp(event));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request, FONT_CACHE));
  } else if (url.origin === self.location.origin) {
    event.respondWith(cacheThenUpdate(event, request));
  }
});

// The app page: newest from the network, saved copy if offline or very slow.
async function openApp(event) {
  const cache = await caches.open(APP_CACHE);
  const fromNetwork = fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' })
    .then(response => {
      if (response.ok) cache.put('./', response.clone());
      return response;
    });
  event.waitUntil(fromNetwork.catch(() => {}));

  const saved = await cache.match('./');
  if (!saved) return fromNetwork;

  const timeout = new Promise(resolve => setTimeout(() => resolve(saved), SLOW_NETWORK_MS));
  return Promise.race([fromNetwork.catch(() => saved), timeout]);
}

// Icon and manifest: answer from the saved copy, refresh it in the background.
async function cacheThenUpdate(event, request) {
  const cache = await caches.open(APP_CACHE);
  const saved = await cache.match(request, { ignoreSearch: true });
  const fromNetwork = fetch(request).then(response => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });
  if (saved) {
    event.waitUntil(fromNetwork.catch(() => {}));
    return saved;
  }
  return fromNetwork;
}

// Font files never change at a given address, so keep them once saved.
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
  return response;
}
