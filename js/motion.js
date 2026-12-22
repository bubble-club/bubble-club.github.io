// Движение в приложении клиента (index.html). Меняются только transform и opacity, поэтому не тормозит на простых телефонах.
// Если в телефоне анимации выключены, ничего не движется. Посмотреть их на таком устройстве: ?motion=1
window.Motion = (function () {
  const EASE = 'cubic-bezier(.22, 1, .36, 1)', forced = /[?&]motion=1/.test(location.search);
  const on = !!Element.prototype.animate && (forced || !matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (forced) for (const s of document.styleSheets) {                     // снимаем общий запрет из app.css — только для просмотра
    let rules = []; try { rules = s.cssRules; } catch (e) {}
    for (const r of rules) if (r.media && /reduced-motion/.test(r.media.mediaText)) r.media.mediaText = 'not all';
  }
  const all = (q, root) => [...(root || document).querySelectorAll(q)];
  let skip = 0;
  function play(el, frames, opt) {
    if (!on || !el) return null;
    try { const a = el.animate(frames, Object.assign({ duration: 360, easing: EASE, fill: 'backwards' }, opt)); if (skip) a.currentTime = skip; return a; } catch (e) { return null; }
  }
  // Сцена (появление экрана). Если экран пересобрался посреди неё — пришли данные с сервера, — продолжаем с той же секунды
  const began = {};
  const scene = (name, fn) => { began[name] = performance.now(); fn(); };
  function again(name, fn, last) { const t = performance.now() - (began[name] || -1e9); if (t < (last || 1800)) { skip = t; try { fn(); } finally { skip = 0; } } }
  const rise = (els, o = {}) => els.slice(0, o.max || 10).forEach((el, i) =>
    play(el, [{ opacity: 0, transform: `translateY(${o.y || 16}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, delay: (o.delay || 0) + i * (o.step || 40) }));

  // Экран приезжает с той стороны, куда идём: соседняя вкладка — сбоку, вложенный экран — справа, назад — слева
  const screen = dir => shift(document.getElementById('view'), dir);

  // Действие после заставки: пока она закрывает экран, анимации никто не увидит
  function afterSplash(fn) {
    const s = document.getElementById('splash');
    if (!on || !s) return fn();
    setTimeout(fn, Math.max(0, 1800 - performance.now()));
  }

  // ---------- Баланс и дорожка до следующего уровня: число и жемчужина идут вместе ----------
  // Экран может пересобраться посреди движения (пришли данные с сервера) — продолжаем с того места, где были
  const shown = { n: null, p: 0 }; let run = 0;
  function balance(n, p, fmt, start) {             // start — открыли приложение или новый уровень: дорожка растёт с начала
    if (start) { shown.p = 0; if (shown.n == null) shown.n = 0; }
    const id = ++run, put = (a, b) => {
      const num = document.querySelector('.bal .num'), tr = document.querySelector('.track');
      if (num) num.textContent = fmt(a); if (tr) tr.style.setProperty('--p', b);
    };
    if (!on || shown.n == null || document.hidden) { shown.n = n; shown.p = p; return; }
    if (shown.n === n && shown.p === p) return;
    const a = shown.n, b = shown.p, time = 900; let t0 = 0;
    put(a, b);
    requestAnimationFrame(function step(t) {
      if (id !== run) return;
      t0 = t0 || t; const k = Math.min((t - t0) / time, 1), e = 1 - Math.pow(1 - k, 4);
      shown.n = k < 1 ? a + (n - a) * e : n; shown.p = k < 1 ? b + (p - b) * e : p;
      put(shown.n, shown.p);
      if (k < 1) requestAnimationFrame(step);
    });
  }
  // «+176» всплывает над балансом после покупки
  function gain(text) {
    const b = document.querySelector('.bal'); if (!on || !b) return;
    const g = document.createElement('span'); g.className = 'gain'; g.textContent = text; b.appendChild(g);
    const a = play(g, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none', offset: .18 }, { opacity: 1, transform: 'none', offset: .75 }, { opacity: 0, transform: 'translateY(-12px)' }],
      { duration: 2200, easing: 'ease-out' });
    if (a) a.onfinish = () => g.remove(); else g.remove();
  }

  // Первое появление главной: карточка поднимается, медаль ставится на место, по карточке один раз проходит блик
  function home() {
    const card = document.querySelector('.lvl-card'); if (!on || !card) return;
    play(card, [{ opacity: 0, transform: 'perspective(900px) translateY(32px) rotateX(10deg)' }, { opacity: 1, transform: 'perspective(900px)' }], { duration: 620 });
    play(card.querySelector('.char img'), [{ opacity: 0, transform: 'scale(1.5) rotate(-18deg)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 260 });
    play(card.querySelector('.glint'), [{ transform: 'translateX(-120%)' }, { transform: 'translateX(120%)' }], { duration: 1100, delay: 620, easing: 'ease-in-out' });
    rise(all('#view .pad > *:not(.hero)'), { delay: 160, step: 60, max: 6 });
  }

  // ---------- Карточка наклоняется за пальцем ----------
  let card = null, tx = 0, ty = 0, x = 0, y = 0, last = 0, raf = 0;
  function lean(t) {
    const k = 1 - Math.pow(.0009, Math.min((t - last) / 1000, .05)); last = t;
    x += (tx - x) * k; y += (ty - y) * k;
    const rest = !tx && !ty && Math.abs(x) + Math.abs(y) < .004;
    if (card) {
      card.style.transform = rest ? '' : `perspective(900px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 7).toFixed(2)}deg)`;
      card.style.setProperty('--sx', rest ? 0 : x.toFixed(3)); card.style.setProperty('--sy', rest ? 0 : y.toFixed(3));
    }
    if (rest) { raf = 0; card = null; x = y = 0; } else raf = requestAnimationFrame(lean);
  }
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(lean); } };
  function point(e) {
    const c = e.target.closest && e.target.closest('.lvl-card');
    if (!c) { if (card) { tx = ty = 0; wake(); } return; }
    if (c !== card) card = c;
    const r = c.getBoundingClientRect(), lim = v => Math.max(-1, Math.min(1, v));
    tx = lim((e.clientX - r.left) / r.width * 2 - 1); ty = lim((e.clientY - r.top) / r.height * 2 - 1); wake();
  }
  const calm = () => { if (card) { tx = ty = 0; wake(); } };
  if (on) {
    document.addEventListener('pointerdown', point, { passive: true }); document.addEventListener('pointermove', point, { passive: true });
    document.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') calm(); }); document.addEventListener('pointercancel', calm); document.documentElement.addEventListener('pointerleave', calm);
  }

  // ---------- Шторки: закрываются движением вниз, фото напитка перелетает из плитки ----------
  let tapped = null;
  document.addEventListener('pointerdown', e => { const t = e.target.closest && e.target.closest('.tile, .nw'); tapped = t ? t.querySelector('.ph') : null; }, { passive: true, capture: true });
  function leave(m, from) {
    const s = m.querySelector('.sheet'); m.id = ''; m.classList.add('bye');
    if (!on || !s) return m.remove();
    const center = m.classList.contains('center');
    s.animate([{ transform: `translateY(${from || 0}px)`, opacity: 1 }, center ? { transform: 'translateY(8px) scale(.98)', opacity: 0 } : { transform: 'translateY(100%)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
    m.animate([{ backgroundColor: getComputedStyle(m).backgroundColor }, { backgroundColor: 'transparent' }], { duration: 220, fill: 'forwards' });
    setTimeout(() => m.remove(), 220);
  }
  function drag(m, close) {
    const g = m.querySelector('.grab'), s = m.querySelector('.sheet'); if (!g) return;
    let y0 = 0, dy = 0, t0 = 0, active = false;
    g.addEventListener('pointerdown', e => { active = true; y0 = e.clientY; dy = 0; t0 = e.timeStamp; g.setPointerCapture(e.pointerId); s.style.animation = 'none'; });
    g.addEventListener('pointermove', e => { if (!active) return; dy = Math.max(0, e.clientY - y0); s.style.transform = `translateY(${dy}px)`; });
    const end = e => {
      if (!active) return; active = false; s.style.transform = '';
      if (dy > 110 || dy / Math.max(e.timeStamp - t0, 1) > .6) close(dy);
      else play(s, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260 });
    };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  }
  function flyPhoto(m) {
    const to = m.querySelector('.item-ph'), img = to && to.querySelector('img'), s = m.querySelector('.sheet');
    if (!on || !img || !tapped || !tapped.isConnected) return;
    const a = tapped.getBoundingClientRect(); s.style.animation = 'none'; const b = to.getBoundingClientRect(); tapped = null;
    if (a.bottom < 0 || a.top > innerHeight) { s.style.animation = ''; return; }
    const side = Math.min(b.width, b.height), c = document.createElement('div'); c.className = 'fly';
    c.style.cssText = `left:${b.left + (b.width - side) / 2}px;top:${b.top + (b.height - side) / 2}px;width:${side}px;height:${side}px`; c.appendChild(img.cloneNode()); document.body.appendChild(c);
    const k = Math.min(a.width, a.height) / side;
    const move = c.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${k})` }, { transform: 'none' }], { duration: 440, easing: EASE });
    img.style.opacity = 0; play(s, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 440 });
    const done = () => { img.style.opacity = ''; c.remove(); }; move.onfinish = done; move.oncancel = done;
  }
  const qr = el => play(el, [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], { duration: 520, delay: 120 });

  // ---------- Новый уровень: медаль переворачивается, из неё высыпаются жемчужины ----------
  function levelUp(sheet) {
    if (!on) return;
    const img = sheet.querySelector('.big-e img');
    img.style.animation = 'none';
    play(img, [{ opacity: 0, transform: 'perspective(700px) rotateY(-540deg) scale(.3)' }, { opacity: 1, transform: 'perspective(700px) rotateY(0) scale(1)' }], { duration: 1000 });
    rise(all('.up', sheet), { delay: 560, step: 90 });
    const r = sheet.getBoundingClientRect(), q = img.parentNode.getBoundingClientRect(), cx = r.width / 2, cy = q.top - r.top + q.height / 2;
    const colors = ['#2B1712', '#2B1712', '#12A89D', '#1E3FB4', '#E9A92A'], box = document.createElement('div'); box.className = 'pearls'; sheet.prepend(box);
    for (let i = 0; i < 34; i++) {
      const b = document.createElement('i'), size = 8 + Math.random() * 10, ang = Math.random() * Math.PI * 2, v = 70 + Math.random() * 130, dx = Math.cos(ang) * v, up = Math.sin(ang) * v - 60;
      b.style.cssText = `left:${cx - size / 2}px;top:${cy - size / 2}px;width:${size}px;height:${size}px;--c:${colors[i % 5]}`; box.appendChild(b);
      const f = []; for (let j = 0; j <= 10; j++) { const t = j / 10; f.push({ transform: `translate(${dx * t * 1.3}px, ${up * t * 1.3 + 520 * t * t}px)`, opacity: !j ? 0 : t < .75 ? 1 : 1 - (t - .75) * 4 }); }
      b.animate(f, { duration: 1500 + Math.random() * 500, delay: 420, fill: 'both', easing: 'linear' });
    }
    setTimeout(() => box.remove(), 2600);
  }

  // Бегунок переключателя едет со старого места на новое (экран при этом собирается заново)
  const slide = (el, was, i) => play(el, [{ transform: `translateX(${was * 100}%)` }, { transform: `translateX(${i * 100}%)` }], { duration: 300 });
  const shift = (el, dir) => play(el, [{ opacity: 0, transform: `translateX(${dir * 32}px)` }, { opacity: 1, transform: 'none' }], { duration: 320 });
  const tabs = nav => play(nav, [{ transform: 'translate(-50%, 160%)' }, { transform: 'translate(-50%, 0)' }], { duration: 320 });
  const heart = el => play(el, [{ transform: 'scale(.6)' }, { transform: 'scale(1.25)', offset: .5 }, { transform: 'none' }], { duration: 320 });
  // Уровни: карточки встают по очереди, дорожка в карточке гостя дорастает до его места
  function path() {
    rise(all('.lv'), { step: 60, y: 20 });
    play(document.querySelector('.lv .fill i'), [{ transform: 'translateX(-100%)' }, {}], { duration: 800, delay: 260 });
    play(document.querySelector('.lv .run'), [{ transform: 'translateX(0)' }, {}], { duration: 800, delay: 260 });
  }
  // Капля в нижнем меню: вытягивается в сторону движения и собирается на месте
  const drop = (el, a, b) => { const far = Math.min(Math.abs(b - a), 3);
    play(el, [{ transform: `translateX(${a * 100}%) scale(1, 1)` }, { transform: `translateX(${(a + (b - a) * .62) * 100}%) scale(${1.12 + far * .1}, .84)`, offset: .38 },
      { transform: `translateX(${b * 100}%) scale(.94, 1.05)`, offset: .74 }, { transform: `translateX(${b * 100}%) scale(1, 1)` }], { duration: 460 }); };
  return { on, screen, scene, again, shift, tabs, afterSplash, balance, gain, home, leave, drag, flyPhoto, qr, levelUp, slide, heart, path, drop };
})();
