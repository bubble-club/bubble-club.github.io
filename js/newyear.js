// Новогоднее оформление: включается, если в js/config.js window.CLUB_THEME = 'newyear', и само выключается после 14 января.
// Проверить обычный вид: добавить к адресу ?theme=off. У кого в телефоне/Windows анимации выключены, снег не падает;
// посмотреть его на таком устройстве: ?snow=1
(function () {
  const now = new Date(), off = new URLSearchParams(location.search).get('theme') === 'off';
  if (off || window.CLUB_THEME !== 'newyear' || now >= new Date(2027, 0, 15)) return;
  document.documentElement.classList.add('ny');
  if (now >= new Date(2027, 0, 1)) document.documentElement.classList.add('ny-after');
  document.querySelector('meta[name="theme-color"]').content = '#123F38';
  if (new URLSearchParams(location.search).get("snow") === "1") document.documentElement.classList.add("ny-move");
  // Редкие снежинки по всему экрану: [слева %, размер px, падает с, уже прошло с]. Меньше строк — меньше снега
  const FLAKES = [[7, 14, 17, 3], [24, 10, 21, 14], [41, 16, 19, 9], [58, 11, 23, 20], [74, 15, 18, 6], [90, 12, 20, 12]];
  const box = document.createElement('div');
  box.className = 'ny-fall'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = FLAKES.map(([x, size, sec, ago]) =>
    `<i style="left:${x}%;--d:${sec}s;animation-delay:-${ago}s"><b style="width:${size}px;height:${size}px"></b></i>`).join('');
  document.body.appendChild(box);
  // внутри Telegram верхнюю полосу красит app.js — перекрашиваем после него
  window.addEventListener('load', () => {
    try { const t = window.Telegram.WebApp; if (t.initData) { t.setHeaderColor('#123F38'); t.setBackgroundColor('#EEF3F2'); } } catch (e) {}
  });
})();
