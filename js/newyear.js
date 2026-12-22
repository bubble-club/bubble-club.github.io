// Новогоднее оформление: включается, если в js/config.js window.CLUB_THEME = 'newyear', и само выключается после 14 января.
// Проверить обычный вид: добавить к адресу ?theme=off. У кого в телефоне/Windows анимации выключены, снег не падает;
// посмотреть его на таком устройстве: ?snow=1
(function () {
  const now = new Date(), query = new URLSearchParams(location.search), root = document.documentElement;
  if (query.get('theme') === 'off' || window.CLUB_THEME !== 'newyear' || now >= new Date(2027, 0, 15)) return;
  root.classList.add('ny');
  if (now >= new Date(2027, 0, 1)) root.classList.add('ny-after');
  document.querySelector('meta[name="theme-color"]').content = '#123F38';
  // внутри Telegram верхнюю полосу красит app.js — перекрашиваем после него
  window.addEventListener('load', () => {
    try { const t = window.Telegram.WebApp; if (t.initData) { t.setHeaderColor('#123F38'); t.setBackgroundColor('#EEF3F2'); } } catch (e) {}
  });

  // ---------- Снежинки: появляются по одной через случайную паузу ----------
  const PAUSE = [1.5, 6];                       // секунд между снежинками; больше — снега меньше (сейчас на экране около 5)
  if (query.get('snow') === '1') root.classList.add('ny-move');
  else if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const box = document.createElement('div');
  box.className = 'ny-fall'; box.setAttribute('aria-hidden', 'true');
  let last = [];                                // где появились две предыдущие — новая не рядом с ними
  function flake(ago) {
    const size = rnd(13, 24), sec = 27 - (size - 13) + rnd(-2, 2);      // крупные ближе — падают быстрее
    if (ago >= sec) return;
    let x; do x = rnd(3, 91); while (last.some(l => Math.abs(l - x) < 20));
    last = [x, last[0]].filter(v => v != null);
    const el = document.createElement('i');
    el.style.cssText = `left:${x}%;--d:${sec}s;--w:${rnd(4, 9)}s;--s:${rnd(6, 16)}px;animation-delay:-${ago}s`;
    el.innerHTML = `<b style="width:${size}px;height:${size}px;animation-delay:-${rnd(0, 9)}s"></b>`;
    el.addEventListener('animationend', () => el.remove());
    box.appendChild(el);
  }
  // при открытии снег уже идёт: расставляем снежинки так, будто они падали и раньше
  function seed() { box.textContent = ''; for (let ago = rnd(0, 3); ago < 29; ago += rnd(...PAUSE)) flake(ago); }
  (function next() { setTimeout(() => { if (!document.hidden) flake(0); next(); }, rnd(...PAUSE) * 1000); })();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) seed(); });
  // скрипт стоит в <head>, чтобы заставка сразу была тёмно-зелёной, — страницы ещё нет, снег добавляем позже
  document.addEventListener('DOMContentLoaded', () => { document.body.appendChild(box); seed(); });
})();
