// Новогоднее оформление: включается, если в js/config.js window.CLUB_THEME = 'newyear', и само выключается после 14 января.
// Проверить обычный вид: добавить к адресу ?theme=off
(function () {
  const now = new Date(), off = new URLSearchParams(location.search).get('theme') === 'off';
  if (off || window.CLUB_THEME !== 'newyear' || now >= new Date(2027, 0, 15)) return;
  document.documentElement.classList.add('ny');
  if (now >= new Date(2027, 0, 1)) document.documentElement.classList.add('ny-after');
  document.querySelector('meta[name="theme-color"]').content = '#123F38';
  // внутри Telegram верхнюю полосу красит app.js — перекрашиваем после него
  window.addEventListener('load', () => {
    try { const t = window.Telegram.WebApp; if (t.initData) { t.setHeaderColor('#123F38'); t.setBackgroundColor('#EEF3F2'); } } catch (e) {}
  });
})();
