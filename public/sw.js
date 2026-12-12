// Spentro service worker: lets the app open from the home screen, and open
// even without a connection. It never stores account data: Firebase, Google
// sign-in, fonts and AI requests go straight to the network untouched.
//
// - Pages: network first, so a new release shows up on the next open; the
//   last good copy is used only when offline.
// - /assets/*: file names change with every build, so a stored copy is
//   always right. Kept to the newest 80 files.
// - Icons, manifest and other files in /public: network first, stored copy offline.

const SHELL = 'spentro-shell-v1';
const ASSETS = 'spentro-assets-v1';
const KEEP_ASSETS = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((cache) => cache.addAll(['/', '/manifest.webmanifest', '/spentro-mark.svg', '/spentro-wave.svg', '/icons/icon-192.png']))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const trim = async (cache) => {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - KEEP_ASSETS)).map((k) => cache.delete(k)));
};

const keep = (name, key, response) => {
  if (!response || !response.ok || response.type !== 'basic') return;
  const copy = response.clone();
  caches.open(name).then((cache) => cache.put(key, copy).then(() => (name === ASSETS ? trim(cache) : null))).catch(() => {});
};

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/__/') || url.pathname === '/sw.js') return;

  // Every page of the app is the same index.html, stored once under '/'.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => { keep(SHELL, '/', response); return response; })
        .catch(() => caches.match('/').then((hit) => hit || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((response) => { keep(ASSETS, request, response); return response; })),
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => { keep(SHELL, request, response); return response; })
      .catch(() => caches.match(request).then((hit) => hit || Response.error())),
  );
});
