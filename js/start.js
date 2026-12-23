/* Запуск приложения. Файл telegram.org нужен только внутри Telegram: раньше страница ждала его всегда, и когда telegram.org
   не отвечал, гость видел пустой экран (прогон 23.12.2026). Внутри Telegram ждём его не дольше 8 секунд. */
(function () {
  'use strict';
  const add = (src, done) => {
    const s = document.createElement('script');
    s.src = src; s.async = !!done;                       // свои файлы — по порядку; чужой не должен их задерживать
    if (done) s.onload = s.onerror = done;
    document.body.appendChild(s);
  };
  let started = false;
  const start = () => { if (started) return; started = true; if (window.Lang && Lang.now === 'kk') add('js/kk.js'); add('js/newyear.js'); add('js/app.js'); };

  // Telegram открывает адрес с #tgWebApp…; после обновления страницы те же данные лежат в sessionStorage
  let inTelegram = /tgWebApp/.test(location.hash) || !!window.TelegramWebviewProxy;
  try { inTelegram = inTelegram || /tgWebApp/.test(sessionStorage.getItem('__telegram__initParams') || ''); } catch (e) {}
  if (!inTelegram) { start(); return; }
  add('https://telegram.org/js/telegram-web-app.js', start);
  setTimeout(start, 8000);
})();
