// Service Worker: сохраняет приложение на телефоне, чтобы оно открывалось быстро и без интернета.
// При изменении файлов увеличьте номер версии — у клиентов подтянется новая версия.
const CACHE = 'club-v103';
const FILES = ['./', './index.html', './manifest.json', './css/app.css', './css/live.css', './css/newyear.css', './js/config.js', './js/newyear.js', './js/vendor/qrcode.js', './js/data.js', './js/legal.js', './js/motion.js', './js/glass.js', './js/a11y.js', './js/i18n.js', './js/kk.js', './js/start.js', './js/app.js', './icons/icon-192.png', './icons/icon-512.png',
  './icons/maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png', './icons/favicon-64.png', './img/splash/cup.webp', './img/ny/garland.svg', './img/ny/snow.svg', './img/ny/drift.svg', './img/ny/cap.svg', './img/ny/flake.svg',
  './img/levels/1.webp', './img/levels/2.webp', './img/levels/3.webp', './img/levels/4.webp', './img/levels/5.webp',
  './img/top/wave.svg', './img/top/bubbles.svg', './img/pearl.svg', './img/nav/home.png', './img/nav/menu.png', './img/nav/levels.png', './img/nav/history.png', './img/nav/profile.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

// Сначала сеть (свежая версия), без сети — сохранённая копия
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  // Только файлы самого приложения: ответы сервера клуба (баланс, личные данные) не кэшируем
  if (new URL(event.request.url).origin !== self.location.origin) return;
  // cache: 'no-cache' — всегда сверяться с сайтом (GitHub Pages разрешает браузеру держать файлы до 10 минут,
  // и после обновления клиенты видели старый app.js). Неизменённый файл заново не скачивается (ответ 304).
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request).then(hit => hit || caches.match('./index.html')))
  );
});

// Push-уведомление с сервера клуба: показываем на экране телефона
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Bubble Club', {
    body: data.body || '', icon: './icons/icon-192.png', badge: './icons/favicon-64.png', data: { url: data.url || './' },
  }));
});

// Нажали на уведомление — открываем приложение клуба (или переключаемся на уже открытое)
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow(event.notification.data.url || './');
  }));
});
