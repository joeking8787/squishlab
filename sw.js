// Offline cache. Bump VERSION whenever any file below changes.
const VERSION = '3';
const PREFIX = 'squishlab-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './data/slimes.json',
  './src/main.js',
  './src/sim.js',
  './src/beads.js',
  './src/render.js',
  './src/shader.js',
  './src/gl.js',
  './src/beadpass.js',
  './src/input.js',
  './src/audio.js',
  './src/save.js',
  './src/ui.js',
  './src/update.js',
];

// A new version takes over as soon as it has downloaded; src/update.js then reloads the app.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// Other games on the same site have their own caches: only ever delete ours.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});
