/* Служебный сценарий Rome map: страница открывается без сети, просмотренные участки карты остаются в памяти.
   – страница, стили и сценарии: сначала сеть (чтобы обновления приходили сразу), нет сети или она висит – из памяти;
   – тяжёлое и редко меняющееся (data/, fonts/, vendor/, icons/): из памяти, в сеть – только в первый раз.
     ПОСЛЕ ЗАМЕНЫ ФАЙЛОВ В ЭТИХ ПАПКАХ ПОМЕНЯЙ VERSION – иначе на устройствах останутся старые;
   – плитки и шрифты подложки (tiles.openfreemap.org): из памяти, не больше MAX_TILES последних. */
const VERSION = '3';
const APP = 'rome-map-app-' + VERSION, TILES = 'rome-map-tiles-1', MAX_TILES = 600;
const CORE = ['./', 'app.css', 'app.js', 'map_base.js', 'arrivals.js', 'addresses.js', 'hint.js', 'sync.js', 'manifest.webmanifest', 'fonts/fonts.css', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css',
  'data/transit.js', 'data/zones_geo.json', 'data/municipi.json', 'data/hints.json', 'icons/icon-192.png'];

// Запас на случай без сети: адреса Рима, остановки и буквы. Не скачались – не беда, возьмутся при первом обращении
const EXTRA = ['data/addresses.json.gz', 'data/bus_stops.json', 'fonts/fira-sans-400-latin.woff2', 'fonts/fira-sans-600-latin.woff2', 'fonts/fira-sans-400-cyrillic.woff2', 'fonts/fira-sans-600-cyrillic.woff2', 'icons/apple-touch-icon.png', 'vendor/qrcode.js'];

self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => Promise.all([c.addAll(CORE), c.addAll(EXTRA).catch(() => {})])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('rome-map-') && k !== APP && k !== TILES).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

const store = (cache, req, res) => { if (res.ok && res.status === 200) return cache.put(req, res.clone()).catch(() => {}); };

async function networkFirst(req, name, wait = 4000) {
  const cache = await caches.open(name), hit = await cache.match(req, { ignoreSearch: true });
  const fresh = fetch(req).then(res => { store(cache, req, res); return res; });
  if (!hit) return fresh;
  fresh.catch(() => {}); // сеть не ответила за wait мс – отдаём сохранённое, свежая копия долетит к следующему разу
  return Promise.race([fresh, new Promise(ok => setTimeout(ok, wait, hit))]).catch(() => hit);
}

let puts = 0;
async function trim(cache) { const keys = await cache.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(k); }
async function cacheFirst(req, name, capped) {
  const cache = await caches.open(name), hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  const done = store(cache, req, res);
  if (capped && done && ++puts % 40 === 0) done.then(() => trim(cache));
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === location.origin) {
    if (req.headers.has('range')) return;
    e.respondWith(/\/(data|fonts|vendor|icons)\//.test(u.pathname) ? cacheFirst(req, APP) : networkFirst(req, APP));
  } else if (u.hostname === 'raw.githubusercontent.com' && /\/rome-map\/schedule\/(lines|stops|rails|line\/)/.test(u.pathname)) {
    e.respondWith(networkFirst(req, APP)); // маршруты и остановки открываются и без сети; время прибытия – только с сетью
  } else if (u.hostname === 'tiles.openfreemap.org') {
    // Сами плитки и буквы не меняются по своему адресу; описание стиля и набора плиток обновляется – его берём из сети
    e.respondWith(/\.(pbf|png|webp|jpg)$/.test(u.pathname) ? cacheFirst(req, TILES, true) : networkFirst(req, TILES));
  }
});
