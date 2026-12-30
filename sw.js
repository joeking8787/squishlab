// Offline cache. Bump VERSION whenever any file below changes.
const VERSION = '13';
const PREFIX = 'squishlab-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './data/slimes.json',
  './sounds/bubblegum-poke-1.m4a',
  './sounds/bubblegum-poke-2.m4a',
  './sounds/bubblegum-squish-1.m4a',
  './sounds/bubblegum-squish-2.m4a',
  './sounds/bubblegum-drag.m4a',
  './sounds/bubblegum-pop-1.m4a',
  './sounds/galaxy-poke-1.m4a',
  './sounds/galaxy-poke-2.m4a',
  './sounds/galaxy-squish-1.m4a',
  './sounds/galaxy-squish-2.m4a',
  './sounds/galaxy-drag.m4a',
  './sounds/galaxy-pop-1.m4a',
  './sounds/galaxy-pop-2.m4a',
  './sounds/mermaid-poke-1.m4a',
  './sounds/mermaid-poke-2.m4a',
  './sounds/mermaid-squish-1.m4a',
  './sounds/mermaid-squish-2.m4a',
  './sounds/mermaid-drag.m4a',
  './sounds/mermaid-pop-1.m4a',
  './sounds/mermaid-pop-2.m4a',
  './sounds/lemon-poke-1.m4a',
  './sounds/lemon-poke-2.m4a',
  './sounds/lemon-poke-3.m4a',
  './sounds/lemon-squish-1.m4a',
  './sounds/lemon-squish-2.m4a',
  './sounds/lemon-drag.m4a',
  './sounds/lemon-pop-1.m4a',
  './sounds/lemon-pop-2.m4a',
  './sounds/crackle-poke-1.m4a',
  './sounds/crackle-poke-2.m4a',
  './sounds/crackle-squish-1.m4a',
  './sounds/crackle-squish-2.m4a',
  './sounds/crackle-drag.m4a',
  './sounds/crackle-pop-1.m4a',
  './sounds/crackle-pop-2.m4a',
  './sounds/crackle-crunch-1.m4a',
  './sounds/crackle-crunch-2.m4a',
  './sounds/rainbow-poke-1.m4a',
  './sounds/rainbow-poke-2.m4a',
  './sounds/rainbow-squish-1.m4a',
  './sounds/rainbow-squish-2.m4a',
  './sounds/rainbow-drag.m4a',
  './sounds/rainbow-pop-1.m4a',
  './sounds/cake-slice-1.m4a',
  './sounds/cake-slice-2.m4a',
  './sounds/cake-poke-1.m4a',
  './sounds/cake-poke-2.m4a',
  './sounds/cake-squish-1.m4a',
  './sounds/cake-drag.m4a',
  './sounds/cake-pop-1.m4a',
  './sounds/dough-scrunch-1.m4a',
  './sounds/dough-scrunch-2.m4a',
  './sounds/dough-stretch-1.m4a',
  './sounds/dough-stretch-2.m4a',
  './sounds/dough-poke-1.m4a',
  './sounds/dough-drag.m4a',
  './sounds/dough-pop-1.m4a',
  './src/main.js',
  './src/sim.js',
  './src/cake.js',
  './src/split.js',
  './src/poly.js',
  './src/cakerender.js',
  './src/dough.js',
  './src/doughrender.js',
  './src/tools.js',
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
