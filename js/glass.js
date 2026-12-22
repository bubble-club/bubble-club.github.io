// Нижнее меню из «жидкого стекла»: у края стекло преломляет то, что под ним, в середине матовое, чтобы подписи читались.
// Преломление умеют Chrome и Android (в том числе внутри Telegram). На iPhone и слабых телефонах остаётся матовое стекло из css/live.css.
window.Glass = (function () {
  const v = /Chrome\/(\d+)/.exec(navigator.userAgent), weak = navigator.deviceMemory && navigator.deviceMemory < 4;
  const lens = v && +v[1] >= 100 && !weak && !matchMedia('(prefers-reduced-transparency: reduce)').matches;
  const RIM = 14, BEND = 18;                                   // ширина выпуклого края и сдвиг картинки у самой кромки, px

  // Две картинки размером с меню: куда сдвигать каждую точку (красный — по горизонтали, зелёный — по вертикали) и где матовая середина
  function maps(w, h) {
    const cv = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const a = cv(), b = cv(), ca = a.getContext('2d'), cb = b.getContext('2d'), da = ca.createImageData(w, h), db = cb.createImageData(w, h), r = h / 2;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const px = x + .5, py = y + .5, nx = px - Math.min(Math.max(px, r), w - r), ny = py - r, len = Math.hypot(nx, ny) || 1;
      const t = Math.min(Math.max(1 - (r - len) / RIM, 0), 1), m = 1 - Math.sqrt(1 - t * t);
      da.data[i] = 128 - nx / len * m * 127; da.data[i + 1] = 128 - ny / len * m * 127; da.data[i + 2] = 128; da.data[i + 3] = 255;
      db.data[i] = db.data[i + 1] = db.data[i + 2] = 255; db.data[i + 3] = 255 * Math.min(1, (1 - t) * 1.6);
    }
    ca.putImageData(da, 0, 0); cb.putImageData(db, 0, 0); return [a.toDataURL(), b.toDataURL()];
  }
  let size = '';
  function bend(nav) {
    const w = nav.offsetWidth, h = nav.offsetHeight; if (!lens || !w) return;
    if (size !== w + 'x' + h) {
      size = w + 'x' + h; const [shift, mid] = maps(w, h), box = `x="0" y="0" width="${w}" height="${h}"`;
      let s = document.getElementById('glass-svg'); if (!s) { s = document.createElement('div'); s.id = 'glass-svg'; s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; document.body.appendChild(s); }
      s.innerHTML = `<svg width="0" height="0" aria-hidden="true"><filter id="glass" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" ${box} color-interpolation-filters="sRGB">
        <feImage href="${shift}" ${box} preserveAspectRatio="none" result="shift"/><feImage href="${mid}" ${box} preserveAspectRatio="none" result="mid"/>
        <feGaussianBlur in="SourceGraphic" stdDeviation="1" result="clear"/><feDisplacementMap in="clear" in2="shift" scale="${BEND * 2}" xChannelSelector="R" yChannelSelector="G" result="edge"/>
        <feGaussianBlur in="SourceGraphic" stdDeviation="8" result="soft"/><feComposite in="soft" in2="mid" operator="in" result="centre"/>
        <feMerge><feMergeNode in="edge"/><feMergeNode in="centre"/></feMerge></filter></svg>`;
    }
    nav.style.backdropFilter = 'url(#glass) saturate(1.6)';
  }

  // Палец ведёт каплю по меню; отпустили — открывается вкладка под ней
  function slide(nav, pick) {
    const drop = nav.querySelector('.mark'), n = nav.querySelectorAll('button').length; let x0 = 0, at = 0, now = 0, on = false, moved = false;
    nav.addEventListener('pointerdown', e => { on = true; moved = false; x0 = e.clientX; at = now = +nav.style.getPropertyValue('--t'); });
    nav.addEventListener('pointermove', e => {
      if (!on) return; const dx = e.clientX - x0;
      if (!moved) { if (Math.abs(dx) < 8) return; moved = true; nav.setPointerCapture(e.pointerId); nav.classList.add('drag'); at = Math.min(Math.max((x0 - nav.getBoundingClientRect().left) / nav.offsetWidth * n - .5, 0), n - 1); }
      now = Math.min(Math.max(at + dx / drop.offsetWidth, 0), n - 1); drop.style.transform = `translateX(${now * 100}%) scale(1.1, 1.06)`;
      nav.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === Math.round(now)));
    });
    const end = ok => () => { if (!on) return; on = false; if (!moved) return; nav.classList.remove('drag'); drop.style.transform = ''; pick(ok ? Math.round(now) : -1, now); };
    nav.addEventListener('pointerup', end(true)); nav.addEventListener('pointercancel', end(false));
    nav.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  }
  addEventListener('resize', () => { const nav = document.querySelector('nav.tabbar'); if (nav) bend(nav); });
  return { bend, slide, lens: !!lens };
})();
