// Lets the scorer open with no signal. It always tries the network first, so a
// new version shows up as soon as the phone is online; the saved copy is the
// fallback when the network fails or takes longer than WAIT.
const CACHE = 'flip7-scorer-v1';
const WAIT = 3000;
const FILES = ['./', 'style.css', 'game.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))));
});

// Other sites on the same github.io address share this storage, so only clear our own.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('flip7-scorer-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// GitHub Pages lets browsers reuse files for 10 minutes. 'no-cache' asks the site
// each time instead, so an update shows the next time the app is opened.
async function fromNetwork(request, font) {
  const response = await fetch(request, font ? {} : { cache: 'no-cache' });
  if (response.ok || response.type === 'opaque') (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const font = FONT_HOSTS.includes(url.hostname);
  if (e.request.method !== 'GET' || !(font || url.origin === location.origin)) return;
  const network = fromNetwork(e.request, font);
  e.waitUntil(network.catch(() => {}));
  e.respondWith((async () => {
    const saved = await caches.match(e.request, { cacheName: CACHE, ignoreSearch: !font });
    if (!saved) return network;
    if (font) return saved;
    const late = new Promise(done => setTimeout(done, WAIT, saved));
    return Promise.race([network.catch(() => saved), late]);
  })());
});
