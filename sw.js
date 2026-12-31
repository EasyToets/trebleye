// Laat de app ook zonder internet werken. Eerst het net, dus een nieuwe versie komt vanzelf door; lukt dat niet, dan de bewaarde kopie.
const CACHE = 'trebleye-22';
const FILES = ['./', 'style.css', 'app.webmanifest', 'app/icoon-180.png', 'app/icoon-192.png', 'app/caller.json', 'app/caller.mp3', 'app/effecten.json', 'app/effecten.bin', ...['board', 'calibrate', 'learn', 'tracker', 'punt-net', 'punt', 'detector', 'game', 'cricket', 'bot', 'train', 'sim', 'draw', 'pijl', 'bord3d', 'podium', 'sound', 'config', 'stats', 'store', 'mine', 'online', 'profiel', 'friends', 'app'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('trebleye-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !font)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(e.request, { ignoreSearch: !font });
    if (font && saved) return saved;
    const net = (font ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' })).then(r => { if (r.ok || r.type === 'opaque') cache.put(e.request, r.clone()); return r; });
    if (!saved) return net;
    net.catch(() => {});
    // Traag net: na 3 seconden toch de kopie.
    return Promise.race([net.catch(() => saved), new Promise(ok => setTimeout(ok, 3000, saved))]);
  })());
});
