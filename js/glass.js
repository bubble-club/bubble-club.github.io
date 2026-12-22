// Нижнее меню из «жидкого стекла». Край преломляет то, что под ним, середина матовая, чтобы подписи читались.
// Когда гость переходит между вкладками или ведёт по меню пальцем, стекло под каплей вспухает, как подушка, и опадает.
// Преломление умеют Chrome и Android (в том числе внутри Telegram). На iPhone и слабых телефонах — матовое стекло из css/live.css.
window.Glass = (function () {
  const v = /Chrome\/(\d+)/.exec(navigator.userAgent), weak = navigator.deviceMemory && navigator.deviceMemory < 4;
  const lens = !!v && +v[1] >= 100 && !weak && !matchMedia('(prefers-reduced-transparency: reduce)').matches;
  const RIM = 14, BEND = 18;                 // ширина выпуклого края и сдвиг картинки у самой кромки, px
  const TOP = 20, RISE = 14, HALF = 50;      // запас над меню, высота выпуклости и её полуширина, px
  const LIFT = 6;                            // на сколько поднимается значок над выпуклостью, px

  // ---------- Стекло ----------
  // Картинки размером с меню и запас над ним: куда сдвигать каждую точку (красный — вбок, зелёный — вверх-вниз) и где стекло матовое
  function maps(w, h) {
    const cv = (cw, ch) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
    const H = h + TOP, a = cv(w, H), b = cv(w, H), ca = a.getContext('2d'), cb = b.getContext('2d'), da = ca.createImageData(w, H), db = cb.createImageData(w, H), r = h / 2;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < w; x++, i += 4) {
      const px = x + .5, py = y + .5 - TOP, nx = px - Math.min(Math.max(px, r), w - r), ny = py - r, len = Math.hypot(nx, ny) || 1;
      const over = y < TOP, t = Math.min(Math.max(1 - (r - len) / RIM, 0), 1), m = over ? 0 : 1 - Math.sqrt(1 - t * t);
      da.data[i] = 128 - nx / len * m * 127; da.data[i + 1] = 128 - ny / len * m * 127; da.data[i + 2] = 128; da.data[i + 3] = 255;
      db.data[i] = db.data[i + 1] = db.data[i + 2] = 255; db.data[i + 3] = over ? 255 : 255 * Math.min(1, (1 - t) * 1.6);
    }
    ca.putImageData(da, 0, 0); cb.putImageData(db, 0, 0);
    // мягкое пятно под выпуклостью: там стекло толще и матовое до самого верха
    const c = cv(HALF * 2, 32), cc = c.getContext('2d'), dc = cc.createImageData(HALF * 2, 32);
    for (let y = 0, i = 0; y < 32; y++) for (let x = 0; x < HALF * 2; x++, i += 4) {
      dc.data[i] = dc.data[i + 1] = dc.data[i + 2] = 255;
      dc.data[i + 3] = 255 * Math.min(1, (1 + Math.cos(Math.PI * (x + .5 - HALF) / HALF)) * .8) * Math.min(1, (31.5 - y) / 16);
    }
    cc.putImageData(dc, 0, 0); return [a.toDataURL(), b.toDataURL(), c.toDataURL()];
  }
  let size = '', pad = null;
  function lensOn(pane, w, h) {
    if (size !== w + 'x' + h) {
      size = w + 'x' + h; const [shift, mid, soft] = maps(w, h), box = `x="0" y="0" width="${w}" height="${h + TOP}"`;
      let s = document.getElementById('glass-svg'); if (!s) { s = document.createElement('div'); s.id = 'glass-svg'; s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; document.body.appendChild(s); }
      s.innerHTML = `<svg width="0" height="0" aria-hidden="true"><filter id="glass" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" ${box} color-interpolation-filters="sRGB">
        <feImage href="${shift}" ${box} preserveAspectRatio="none" result="shift"/><feImage href="${mid}" ${box} preserveAspectRatio="none" result="mid"/>
        <feImage class="pad" href="${soft}" x="0" y="${TOP}" width="${HALF * 2}" height=".01" preserveAspectRatio="none" result="pad"/><feMerge result="frost"><feMergeNode in="mid"/><feMergeNode in="pad"/></feMerge>
        <feGaussianBlur in="SourceGraphic" stdDeviation="1" result="clear"/><feDisplacementMap in="clear" in2="shift" scale="${BEND * 2}" xChannelSelector="R" yChannelSelector="G" result="edge"/>
        <feGaussianBlur in="SourceGraphic" stdDeviation="8" result="soft"/><feComposite in="soft" in2="frost" operator="in" result="centre"/>
        <feMerge><feMergeNode in="edge"/><feMergeNode in="centre"/></feMerge></filter></svg>`;
      pad = s.querySelector('.pad');
    }
    pane.style.backdropFilter = 'url(#glass) saturate(1.6)';
  }

  // Контур меню: прямоугольник с круглыми концами, верх которого поднят над точкой cx на up пикселей. dy — сдвиг контура вниз
  function outline(w, h, cx, up, dy) {
    const r = h / 2, p = []; if (up < .05) return `M${r} ${dy}H${w - r}A${r} ${r} 0 0 1 ${w - r} ${dy + h}H${r}A${r} ${r} 0 0 1 ${r} ${dy}Z`;
    const put = (x, y) => { const u = Math.abs(x - cx) / HALF, g = u < 1 ? (1 + Math.cos(Math.PI * u)) / 2 * Math.min(1, (1 - y / r) * 1.4) : 0; p.push(x.toFixed(2) + ' ' + (y - up * g + dy).toFixed(2)); };
    for (let i = 0; i <= 16; i++) { const a = Math.PI / 32 * i; put(r - r * Math.cos(a), r - r * Math.sin(a)); }
    for (let x = Math.max(r, cx - HALF) + 2.5; x < Math.min(w - r, cx + HALF); x += 2.5) put(x, 0);
    for (let i = 16; i >= 0; i--) { const a = Math.PI / 32 * i; put(w - r + r * Math.cos(a), r - r * Math.sin(a)); }
    return 'M' + p.join('L') + `A${r} ${r} 0 0 1 ${w - r} ${dy + h}H${r}A${r} ${r} 0 0 1 0 ${dy + r}Z`;
  }

  // Лёгкий щелчок пальцу, когда капля под ним переходит на соседнюю вкладку. Android — короткая вибрация, внутри Telegram — его отклик
  // (там работает и на iPhone). Safari на iPhone сайтам вибрацию не даёт: с iOS 26.5 Apple закрыла и обходной путь
  function tick() {
    const tg = window.Telegram && Telegram.WebApp;
    if (tg && tg.initData && tg.HapticFeedback) tg.HapticFeedback.selectionChanged();
    else if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(10);
  }

  // ---------- Меню ----------
  // Капля и выпуклость едут на пружине: быстрые нажатия подряд не сбивают движение, оно просто меняет цель
  function bar(nav, pick) {
    const still = window.Motion && Motion.on === false, tabs = [...nav.querySelectorAll('button')], n = tabs.length, drop = nav.querySelector('.mark'), pane = nav.querySelector('.pane');
    pane.innerHTML = '<svg aria-hidden="true"><defs><linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="60" y2="84"><stop offset=".15" stop-color="#fff"/><stop offset=".45" stop-color="#fff" stop-opacity=".55"/><stop offset=".95" stop-color="#fff" stop-opacity=".9"/></linearGradient></defs><path class="glow"/><path class="rim"/></svg>';
    pane.insertAdjacentHTML('afterend', '<svg class="edge" aria-hidden="true"><path/></svg>'); nav.classList.add('fluid');
    const lines = nav.querySelectorAll('.pane path, .edge path');
    let w = 0, h = 0, x = 0, vx = 0, k = 0, vk = 0, to = 0, till = 0, held = false, run = 0, last = 0;

    function fit() { w = nav.offsetWidth; h = nav.offsetHeight; if (!w) return; if (lens) lensOn(pane, w, h); draw(); }
    function draw() {
      if (!w) return; const cell = (w - 8) / n, cx = 4 + cell * (x + .5), up = Math.max(0, k) * RISE, path = outline(w, h, cx, up, TOP), tall = lens || up > .05;
      lines.forEach(l => l.setAttribute('d', path)); nav.classList.toggle('up', tall); pane.style.clipPath = tall ? `path("${path}")` : '';
      if (pad && lens) { pad.setAttribute('x', (cx - HALF).toFixed(1)); pad.setAttribute('height', Math.max(.01, Math.max(0, k) * 30).toFixed(2)); }
      const s = Math.min(Math.abs(vx) * .022, .3);
      drop.style.transform = `translate(${(x * 100).toFixed(2)}%, ${(-Math.max(0, k) * LIFT * .7).toFixed(2)}px) scale(${(1 + s).toFixed(3)}, ${(1 - s * .5).toFixed(3)})`;
      tabs.forEach((b, i) => { const u = Math.abs(i - x), g = u < 1 ? (1 + Math.cos(Math.PI * u)) / 2 : 0; b.style.transform = g * k > .01 ? `translateY(${(-g * k * LIFT).toFixed(2)}px)` : ''; });
    }
    function step(t) {
      const dt = Math.min((t - (last || t - 16)) / 1000, .034) / 2; last = t; const up = held || t < till ? 1 : 0, S = held ? 700 : 240, D = held ? 44 : 25;
      for (let i = 0; i < 2; i++) { vx += (S * (to - x) - D * vx) * dt; x += vx * dt; vk += ((up ? 320 : 150) * (up - k) - (up ? 23 : 19) * vk) * dt; k += vk * dt; }
      const rest = !held && t >= till && Math.abs(to - x) < .002 && Math.abs(vx) < .02 && Math.abs(k) < .004 && Math.abs(vk) < .03;
      if (rest) { x = to; k = vx = vk = 0; } draw(); run = rest || !nav.isConnected ? 0 : requestAnimationFrame(step);
    }
    const go = () => { if (!run) { last = 0; run = requestAnimationFrame(step); } };
    // Открыта вкладка i: капля едет туда, стекло под ней приподнимается и опадает
    function move(i, at) { to = i; if (at || still) { x = i; vx = k = vk = 0; draw(); return; } if (Math.abs(i - x) > .02) till = performance.now() + 420; go(); }

    // Палец ведёт каплю по меню; отпустили — открывается вкладка под ней
    let x0 = 0, from = 0, at = 0, down = false, moved = false;
    nav.addEventListener('pointerdown', e => { down = true; moved = false; x0 = e.clientX; at = +nav.style.getPropertyValue('--t'); });
    nav.addEventListener('pointermove', e => {
      if (!down) return; const cell = (w - 8) / n, dx = e.clientX - x0;
      if (!moved) { if (Math.abs(dx) < 8) return; moved = held = true; nav.setPointerCapture(e.pointerId); nav.classList.add('drag'); from = (x0 - nav.getBoundingClientRect().left - 4) / cell - .5; }
      to = Math.min(Math.max(from + dx / cell, 0), n - 1); tabs.forEach((b, i) => b.classList.toggle('on', i === Math.round(to)));
      if (Math.abs(to - at) > .6) { at = Math.round(to); tick(); }   // с запасом за границу, иначе на стыке вкладок дребезжит
      if (still) { x = to; draw(); } else go();
    });
    const end = ok => () => {
      if (!down) return; down = false; if (!moved) return; held = false; nav.classList.remove('drag');
      const now = +nav.style.getPropertyValue('--t'), i = ok ? Math.round(to) : now; tabs.forEach((b, j) => b.classList.toggle('on', j === i));
      till = performance.now() + 160; to = i; if (still) { x = i; draw(); } else go(); if (i !== now) pick(i);
    };
    nav.addEventListener('pointerup', end(true)); nav.addEventListener('pointercancel', end(false));
    nav.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
    nav.glide = move; nav.fit = fit; x = to = +nav.style.getPropertyValue('--t') || 0; fit();
  }
  addEventListener('resize', () => { const nav = document.querySelector('nav.tabbar'); if (nav && nav.fit) nav.fit(); });
  return { bar, lens };
})();
