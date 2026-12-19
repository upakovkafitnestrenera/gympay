// Service worker: офлайн-кэш (network-first с фолбэком из кэша).
// При изменении списка файлов обновить PRECACHE и VERSION.

const VERSION = 'v31';
const CACHE_PREFIX = 'money-';
const LEGACY_PREFIX = 'kirill-finance-';
const CACHE = `${CACHE_PREFIX}${VERSION}`;

const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './access.json',
  './js/config.js',
  './js/app.js',
  './js/onboarding.js',
  './js/subscription.js',
  './js/admin.js',
  './js/logic.js',
  './js/storage.js',
  './js/sync.js',
  './js/charts.js',
  './js/codes.js',
  './js/sound.js',
  './js/splash-coin.js',
  './sounds/coin-drop.mp3',
  './sounds/mark-add.mp3',
  './sounds/scale-click.mp3',
  './sounds/date-edit.mp3',
  './sounds/whoosh.mp3',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/logo-source.png',
  './icons/splash/bg.jpg',
  './icons/splash/coin.png',
];

function abs(path) {
  return new URL(path, self.registration.scope).href;
}

const INDEX_URL = abs('./index.html');
const ACCESS_URL = abs('./access.json');

// Загрузка файлов в кэш мимо HTTP-кэша браузера (GitHub Pages держит файлы в HTTP-кэше до 10 минут).
function fetchFresh(url) {
  try {
    return fetch(new Request(url, { cache: 'reload' }));
  } catch {
    return fetch(url);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.all(
          PRECACHE.map((path) => {
            const url = abs(path);
            return fetchFresh(url).then((res) => {
              if (!res || !res.ok) throw new Error(`precache failed: ${path}`);
              return cache.put(url, res);
            });
          }),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith(CACHE_PREFIX) || key.startsWith(LEGACY_PREFIX)) && key !== CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Навигация: сеть → кэш (index.html); сеть — всегда мимо HTTP-кэша, чтобы обновления подхватывались сразу.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(INDEX_URL, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(INDEX_URL).then((cached) => cached || caches.match(abs('./'))),
        ),
    );
    return;
  }

  // access.json: всегда сеть (без HTTP-кэша), при офлайне — последняя копия из кэша
  if (url.pathname === new URL(ACCESS_URL).pathname) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(ACCESS_URL, copy));
          }
          return res;
        })
        .catch(() => caches.match(ACCESS_URL).then((cached) => cached || Response.error())),
    );
    return;
  }

  // Остальные файлы: сеть (мимо HTTP-кэша) → кэш; успешный ответ обновляет кэш
  let network;
  try {
    network = fetch(req, { cache: 'no-store' });
  } catch {
    network = fetch(req);
  }
  event.respondWith(
    network
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || Response.error())),
  );
});
