/* Админка: ссылки с меткой источника и плакат с QR для приглашения гостей (в стиле карты уровня).
   Метка попадает в отчёт «Сводка» → «Источники». Сервер принимает только латиницу, цифры, _ и - (до 40 знаков). */
(function () {
  'use strict';
  const { esc, toast, modal } = Staff;
  const $ = s => document.querySelector(s);
  // Готовые метки: каналы и точки (QR на кассе каждой точки)
  const PRESETS = [
    ['qr_wd_zhunusova', 'QR на кассе · WeDrink, ТРЦ «Рио»'],
    ['qr_db_zhunusova', 'QR на кассе · DearBox, ТРЦ «Рио»'],
    ['qr_rio', 'Общий плакат · ТРЦ «Рио» (между заведениями)'],
    ['instagram_wd', 'Instagram WeDrink'],
    ['instagram_db', 'Instagram DearBox'],
    ['table_wd', 'Наклейки на столах · WeDrink'],
    ['table_db', 'Наклейки на столах · DearBox'],
    ['flyer', 'Листовки'],
  ];
  let cfg = null, tag = PRESETS[0][0], target = 'tg', style = 'poster';

  const clean = v => String(v || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  const siteUrl = () => new URL('./', location.href).href;            // приложение клиента рядом с админкой
  function link() {
    const bot = cfg && cfg.bot_username;
    return target === 'tg' && bot ? `https://t.me/${bot}?start=src_${tag}` : `${siteUrl()}?src=${tag}`;
  }

  // ---------- Плакат: холст 1200×1600, как карта уровня (бирюза клуба, светлый центр, кромка, стекло) ----------
  const W = 1200, H = 1600, FONT = '"Onest","Segoe UI",system-ui,-apple-system,sans-serif';
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  const loadImg = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

  // ---------- Плакат клуба по макету владельца (img/poster-invite.webp, 1122×1402), пересобранный в коде ----------
  // Текст и фигуры рисуются заново — чёткие при печати любого размера; из макета вырезаются только маскот WeDrink,
  // значок DearBox и стаканы, логотип — из icons/logo-1024.png. Координаты — как на макете, холст в K раз больше (≈A4)
  const PW = 1122, PH = 1402, K = 2.2, HEAD = '"Montserrat","Onest","Segoe UI",system-ui,sans-serif';
  let logoCut = null;
  // Убрать бирюзовый фон логотипа: прозрачными становятся бирюзовые пиксели (зелёный и синий заметно больше красного),
  // кроме бирюзовой плашки «Club» внизу по центру (в icons/logo-1024.png она упирается в нижний край)
  function cutLogo(img) {
    const n = img.width, m = img.height, cv = document.createElement('canvas'); cv.width = n; cv.height = m;
    const x = cv.getContext('2d'); x.drawImage(img, 0, 0);
    const id = x.getImageData(0, 0, n, m), d = id.data;
    const pill = (px, py) => {                              // плашка «Club»: скруглённый прямоугольник 0.235–0.765 × 0.82–1
      const l = .235 * n, r = .765 * n, t = .82 * m, rad = .085 * n;
      if (px < l || px > r || py < t) return false;
      const cx = px < l + rad ? l + rad : px > r - rad ? r - rad : px, cy = py < t + rad ? t + rad : py;
      return (px - cx) ** 2 + (py - cy) ** 2 <= rad * rad;
    };
    for (let p = 0; p < n * m; p++) {
      const i = p * 4, t = Math.min(d[i + 1] - d[i], d[i + 2] - d[i]);
      if (t < 30 || pill(p % n, (p / n) | 0)) continue;
      d[i + 3] = t >= 70 ? 0 : Math.round(255 * (70 - t) / 40);       // мягкий край
    }
    x.putImageData(id, 0, 0);
    let L = n, R = 0, T = m, B = 0;
    for (let p = 0; p < n * m; p++) if (d[p * 4 + 3] > 40) { const px = p % n, py = (p / n) | 0; if (px < L) L = px; if (px > R) R = px; if (py < T) T = py; if (py > B) B = py; }
    return { cv, box: [L, T, R - L + 1, B - T + 1] };
  }
  // Кусок макета с растворяющимися краями: side — 'left'/'right' (стакан у края), 'radial' (маскот на карточке)
  function piece(c, tpl, sx, sy, sw, sh, side) {
    const t = document.createElement('canvas'); t.width = sw * 3; t.height = sh * 3; const x = t.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(tpl, sx, sy, sw, sh, 0, 0, t.width, t.height);
    x.globalCompositeOperation = 'destination-in';
    const fade = (g, a, b) => { g.addColorStop(a, 'rgba(0,0,0,0)'); g.addColorStop(b, '#000'); x.fillStyle = g; x.fillRect(0, 0, t.width, t.height); };
    if (side === 'radial') { const g = x.createRadialGradient(t.width / 2, t.height / 2, 0, t.width / 2, t.height / 2, t.width * .62);
      g.addColorStop(0, '#000'); g.addColorStop(.72, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, t.width, t.height); }
    else {
      fade(side === 'left' ? x.createLinearGradient(t.width, 0, t.width * .72, 0) : x.createLinearGradient(0, 0, t.width * .28, 0), 0, 1);
      fade(x.createLinearGradient(0, 0, 0, t.height * .2), 0, 1);
    }
    c.drawImage(t, sx, sy, sw, sh);
  }
  async function drawPoster(canvas) {
    const c = canvas.getContext('2d');
    canvas.width = Math.round(PW * K); canvas.height = Math.round(PH * K);
    try { await Promise.all(['italic 800 60px Montserrat', '700 40px Montserrat', '600 30px Montserrat', '500 30px Montserrat'].map(f => document.fonts.load(f))); } catch (e) {}
    const [tpl, logo] = await Promise.all([loadImg('img/poster-invite.webp'), loadImg('icons/logo-1024.png?v=2')]);
    if (logo && !logoCut) logoCut = cutLogo(logo);
    c.save(); c.scale(K, K); c.imageSmoothingQuality = 'high';
    const line = (x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
    const card = (x, y, w, h, r, c1, c2) => {
      c.save(); c.shadowColor = 'rgba(0,90,80,.12)'; c.shadowBlur = 24; c.shadowOffsetY = 10;
      const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, c1); g.addColorStop(1, c2);
      rr(c, x, y, w, h, r); c.fillStyle = g; c.fill(); c.restore();
      rr(c, x + 1, y + 1, w - 2, h - 2, r - 1); c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,.75)'; c.stroke();
    };
    // фон: мятный, светлые пятна
    let g = c.createLinearGradient(0, 0, 0, PH); g.addColorStop(0, '#CBF4EF'); g.addColorStop(.5, '#E2F9F8'); g.addColorStop(1, '#C3F0EA');
    c.fillStyle = g; c.fillRect(0, 0, PW, PH);
    const blob = (x, y, r, col) => { const b = c.createRadialGradient(x, y, 0, x, y, r); b.addColorStop(0, col); b.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = b; c.fillRect(x - r, y - r, r * 2, r * 2); };
    blob(60, 40, 280, 'rgba(176,238,230,.9)'); blob(1100, 30, 300, 'rgba(140,224,212,.85)');
    blob(561, 760, 560, 'rgba(255,255,255,.55)'); blob(1110, 1380, 320, 'rgba(176,238,230,.8)');
    if (tpl) { piece(c, tpl, 0, 925, 200, 477, 'left'); piece(c, tpl, 925, 975, 197, 427, 'right'); }
    // логотип
    if (logoCut) { const [lx, ly, lw, lh] = logoCut.box, h = 214, w = Math.min(270, h * lw / lh);
      c.drawImage(logoCut.cv, lx, ly, lw, lh, PW / 2 - w / 2, 18, w, w * lh / lw); }
    // заголовок
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillStyle = '#0D2322'; c.font = `italic 800 64px ${HEAD}`; c.fillText('Приглашаем в', PW / 2, 292);
    c.font = `italic 800 90px ${HEAD}`; const bw = c.measureText('Bubble Club').width;
    const tg = c.createLinearGradient(PW / 2 - bw / 2, 0, PW / 2 + bw / 2, 0); tg.addColorStop(0, '#12A07F'); tg.addColorStop(1, '#03A886');
    c.fillStyle = tg; c.fillText('Bubble Club', PW / 2, 374);
    c.strokeStyle = '#10A584'; c.lineWidth = 5; c.lineCap = 'round';
    const ax = PW / 2 + bw / 2 + 10; line(ax + 2, 318, ax + 22, 294); line(ax + 12, 334, ax + 44, 318);
    // адрес
    card(127, 408, 868, 224, 40, '#D3F6F0', '#B5EBE5');
    let pt = c.createLinearGradient(207, 450, 342, 582); pt.addColorStop(0, '#1EA887'); pt.addColorStop(1, '#06775F');
    rr(c, 207, 450, 135, 132, 28); c.fillStyle = pt; c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(274.5, 552); c.bezierCurveTo(252, 526, 245, 514, 245, 500);
    c.arc(274.5, 500, 29.5, Math.PI, 0); c.bezierCurveTo(304, 514, 297, 526, 274.5, 552); c.fill();
    c.fillStyle = '#0E8E71'; c.beginPath(); c.arc(274.5, 499, 11, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(20,60,55,.75)'; c.fillRect(387, 435, 2.5, 168);
    c.textAlign = 'left'; c.fillStyle = '#071A1A';
    c.font = `700 42px ${HEAD}`; c.fillText('ТРЦ «Рио»', 437, 470);
    c.font = `500 29px ${HEAD}`; c.fillText('ул. Сакена Жунусова 7/1', 437, 507);
    rr(c, 435, 527, 156, 42, 21); c.fillStyle = '#07866B'; c.fill();
    rr(c, 619, 527, 187, 42, 21); c.fillStyle = '#B5F2E1'; c.fill();
    c.textAlign = 'center'; c.font = `700 25px ${HEAD}`; c.fillStyle = '#fff'; c.fillText('2 этаж', 513, 557);
    c.font = `500 26px ${HEAD}`; c.fillStyle = '#0D2322'; c.fillText('Кокшетау', 712, 558);
    c.textAlign = 'left'; c.font = `500 22px ${HEAD}`; c.fillText('Оба заведения находятся здесь', 437, 603);
    // бренды
    card(89, 664, 464, 144, 36, '#D2F5F1', '#B7E9E5');
    card(569, 664, 463, 144, 36, '#E2D8F4', '#CFCEEC');
    if (tpl) {
      piece(c, tpl, 118, 666, 108, 140, 'radial');
      c.save(); rr(c, 601, 688, 96, 96, 20); c.clip(); c.drawImage(tpl, 601, 688, 96, 96, 601, 688, 96, 96); c.restore();
    }
    c.fillStyle = 'rgba(20,60,55,.75)'; c.fillRect(241, 698, 2.5, 77); c.fillRect(715, 698, 2.5, 77);
    const brand = (x, name, handle) => {
      c.fillStyle = '#0D2322'; c.font = `italic 800 45px ${HEAD}`; c.fillText(name, x, 729);
      c.strokeStyle = '#1C2B2A'; c.lineWidth = 2.6; rr(c, x - 2, 750, 26, 26, 8); c.stroke();
      c.beginPath(); c.arc(x + 11, 763, 6, 0, Math.PI * 2); c.stroke(); c.fillStyle = '#1C2B2A'; c.beginPath(); c.arc(x + 18.5, 756, 1.8, 0, Math.PI * 2); c.fill();
      c.font = `500 23px ${HEAD}`; c.fillText(handle, x + 36, 771);
    };
    brand(270, 'WeDrink', 'wedrink.rio.kokshe'); brand(745, 'DearBox', 'dearbox_kokshetau');
    // кэшбэк (процент — из настроек клуба)
    const lv = (cfg && cfg.levels) || [], pct = `${lv.length ? lv[lv.length - 1].cb : 8}%`;
    c.font = `italic 800 41px ${HEAD}`; const wl = c.measureText('Кэшбэк до').width, wr = c.measureText('бонусами').width;
    c.font = `italic 800 56px ${HEAD}`; const pw = c.measureText(pct).width + 54;
    const tot = wl + 18 + pw + 18 + wr, sx = PW / 2 - tot / 2;
    c.strokeStyle = '#5DB5A7'; c.lineWidth = 2.5; c.lineCap = 'butt';
    if (sx - 28 > 140) line(127, 872, sx - 28, 872); if (sx + tot + 28 < 982) line(sx + tot + 28, 872, 997, 872);
    c.fillStyle = '#0B1E1F'; c.font = `italic 800 41px ${HEAD}`; c.fillText('Кэшбэк до', sx, 886); c.fillText('бонусами', sx + wl + 18 + pw + 18, 886);
    const pg = c.createLinearGradient(0, 833, 0, 905); pg.addColorStop(0, '#05C6A4'); pg.addColorStop(1, '#03A386');
    rr(c, sx + wl + 18, 833, pw, 72, 36); c.fillStyle = pg; c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = `italic 800 56px ${HEAD}`; c.fillText(pct, sx + wl + 18 + pw / 2, 890); c.textAlign = 'left';
    // карточка QR
    c.save(); c.shadowColor = 'rgba(0,80,70,.16)'; c.shadowBlur = 30; c.shadowOffsetY = 12; rr(c, 249, 940, 392, 392, 44); c.fillStyle = '#fff'; c.fill(); c.restore();
    c.fillStyle = '#7CCDBF'; c.fillRect(666, 992, 2.5, 270);
    c.fillStyle = '#03AF8E'; c.beginPath(); c.arc(732, 1015, 37, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(712, 1013); c.lineTo(753, 996); c.lineTo(742, 1036); c.lineTo(731, 1023); c.lineTo(746, 1004); c.lineTo(727, 1019); c.closePath(); c.fill();
    c.fillStyle = '#0D2322'; c.font = `600 31px ${HEAD}`;
    (target === 'tg' ? ['Сканируйте', 'QR-код', 'и откройте', 'клуб', 'в Telegram'] : ['Сканируйте', 'QR-код', 'и откройте', 'приложение', 'клуба'])
      .forEach((t, i) => c.fillText(t, 698, 1094 + i * 37));
    c.restore();
    // сам QR — в пикселях холста, чтобы модули были ровными
    const qr = qrcode(0, 'M'); qr.addData(link()); qr.make();
    const N = qr.getModuleCount(), area = 333 * K, cell = Math.floor(area / N), size = cell * N;
    const ox = Math.round(284 * K + (area - size) / 2), oy = Math.round(968 * K + (area - size) / 2);
    c.fillStyle = '#111';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (qr.isDark(y, x)) c.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    c.font = `500 ${Math.round(11 * K)}px ${HEAD}`; c.fillStyle = '#9A9A9A'; c.textAlign = 'center';
    c.fillText(tag, 445 * K, 1322 * K);
    // акция «каждый N-й участник» — строка под QR (решение владельца 14.12.2026)
    const h = cfg && cfg.hundredth;
    if (!h || h.enabled) { c.font = `700 ${Math.round(25 * K)}px ${HEAD}`; c.fillStyle = '#0D2322';
      c.fillText(`Каждый ${(h && h.every) || 100}-й новый участник — напиток в подарок в DearBox`, 445 * K, 1380 * K); }
    c.textAlign = 'left';
  }

  async function draw(canvas) {
    if (style === 'poster') return drawPoster(canvas);
    const c = canvas.getContext('2d');
    canvas.width = W; canvas.height = H;
    c.fillStyle = '#F7F4EE'; c.fillRect(0, 0, W, H);
    const X = 60, Y = 60, CW = W - 120, CH = H - 120;
    // карта: насыщенная бирюза, светлый центр, тёмные края
    rr(c, X, Y, CW, CH, 72); c.save(); c.clip();
    const lin = c.createLinearGradient(X, Y, X + CW, Y + CH); lin.addColorStop(0, '#2BC2B4'); lin.addColorStop(1, '#0A4F4A');
    c.fillStyle = lin; c.fillRect(X, Y, CW, CH);
    const rad = c.createRadialGradient(X + CW * .38, Y + CH * .36, 0, X + CW * .38, Y + CH * .36, CW * .85);
    rad.addColorStop(0, 'rgba(160,240,232,.55)'); rad.addColorStop(1, 'rgba(160,240,232,0)');
    c.fillStyle = rad; c.fillRect(X, Y, CW, CH);
    const sheen = c.createLinearGradient(X, Y + CH * .2, X + CW, Y + CH * .8);
    sheen.addColorStop(.36, 'rgba(255,255,255,0)'); sheen.addColorStop(.48, 'rgba(255,255,255,.14)'); sheen.addColorStop(.6, 'rgba(255,255,255,0)');
    c.fillStyle = sheen; c.fillRect(X, Y, CW, CH);
    c.restore();
    rr(c, X + 3, Y + 3, CW - 6, CH - 6, 69); c.lineWidth = 5; c.strokeStyle = 'rgba(255,255,255,.4)'; c.stroke();

    // логотип и название
    const logo = await loadImg('icons/icon-512.png?v=2');
    if (logo) { c.save(); rr(c, X + 70, Y + 70, 150, 150, 36); c.clip(); c.drawImage(logo, X + 70, Y + 70, 150, 150); c.restore(); }
    c.fillStyle = '#fff'; c.textBaseline = 'alphabetic';
    c.font = `700 84px ${FONT}`; c.fillText('Bubble Club', X + 250, Y + 160);
    c.font = `500 40px ${FONT}`; c.fillStyle = 'rgba(255,255,255,.85)'; c.fillText('WeDrink · DearBox', X + 254, Y + 212);
    // адрес обеих точек — внизу плаката
    c.font = `500 30px ${FONT}`; c.fillStyle = 'rgba(255,255,255,.8)'; c.textAlign = 'right'; c.fillText('ТРЦ «Рио», ул. Сакена Жунусова 7/1, 2 этаж', X + CW - 70, Y + CH - 50); c.textAlign = 'left';

    // выгода (из настроек сервера)
    const lv = (cfg && cfg.levels) || [], top = lv.length ? lv[lv.length - 1].cb : 8, wb = cfg && cfg.welcome_bonus != null ? cfg.welcome_bonus : 200;
    c.fillStyle = '#fff'; c.font = `700 66px ${FONT}`; c.fillText(`Кэшбэк до ${top}% бонусами`, X + 70, Y + 340);
    if (wb) { c.font = `500 42px ${FONT}`; c.fillStyle = 'rgba(255,255,255,.92)'; c.fillText(`${wb} бонусов на первый напиток в DearBox`, X + 70, Y + 404); }
    const hh = cfg && cfg.hundredth;
    if (!hh || hh.enabled) { c.font = `500 34px ${FONT}`; c.fillStyle = 'rgba(255,255,255,.85)'; c.fillText(`Каждый ${(hh && hh.every) || 100}-й новый участник — напиток в подарок`, X + 70, Y + 456); }

    // QR в белой карточке
    const qr = qrcode(0, 'M'); qr.addData(link()); qr.make();
    const N = qr.getModuleCount(), box = 640, bx = (W - box) / 2, by = Y + 470;
    c.save(); c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 40; c.shadowOffsetY = 16;
    rr(c, bx, by, box, box, 48); c.fillStyle = '#fff'; c.fill(); c.restore();
    const pad = 56, cell = Math.floor((box - pad * 2) / N), off = (box - cell * N) / 2;
    c.fillStyle = '#1F1B16';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (qr.isDark(y, x)) c.fillRect(bx + off + x * cell, by + off + y * cell, cell, cell);

    // подпись и стеклянная плашка
    c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = `700 52px ${FONT}`;
    c.fillText('Наведите камеру телефона', W / 2, by + box + 100);
    const gy = by + box + 150, gw = CW - 140, gx = (W - gw) / 2;
    rr(c, gx, gy, gw, 120, 36); c.fillStyle = 'rgba(255,255,255,.16)'; c.fill(); c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,.35)'; c.stroke();
    c.font = `500 36px ${FONT}`; c.fillStyle = '#fff';
    c.fillText(target === 'tg' ? 'Откроется Telegram — нажмите «Открыть клуб»' : 'Откроется приложение клуба — войдите по номеру', W / 2, gy + 74);
    c.textAlign = 'left';
    // метка мелко внизу — чтобы сотрудники не перепутали плакаты разных точек
    c.font = `400 26px ${FONT}`; c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText(tag, X + 70, Y + CH - 50);
  }

  async function render() {
    $('#qrLink').value = link();
    $('#qrNote').textContent = '';
    await draw($('#qrCanvas'));
    $('#qrImg').src = $('#qrCanvas').toDataURL('image/png');
  }

  window.AdmQR = {
    async open() {
      if (!cfg) cfg = await Staff.api('/config').catch(() => ({}));
      modal(`<h3>Ссылки и QR для приглашений</h3>
        <p>Метка показывает, откуда пришёл гость: отчёт «Сводка» → «Источники». Для каждой точки и канала — своя метка.</p>
        <label class="lbl">Источник</label><select class="mini" id="qrPreset" onchange="AdmQR.preset(this.value)">
          ${PRESETS.map(([k, t]) => `<option value="${k}" ${k === tag ? 'selected' : ''}>${esc(t)}</option>`).join('')}<option value="">Своя метка…</option></select>
        <label class="lbl">Метка (латиница, цифры, _ и -)</label><input class="mini" id="qrTag" value="${esc(tag)}" maxlength="40" oninput="AdmQR.tag(this.value)">
        <label class="lbl">Куда ведёт</label><select class="mini" id="qrTarget" onchange="AdmQR.target(this.value)">
          <option value="tg" ${target === 'tg' ? 'selected' : ''}>Бот в Telegram (вход в один шаг) — рекомендуется</option>
          <option value="site" ${target === 'site' ? 'selected' : ''}>Сайт приложения</option></select>
        <label class="lbl">Оформление</label><select class="mini" id="qrStyle" onchange="AdmQR.style(this.value)">
          <option value="poster" ${style === 'poster' ? 'selected' : ''}>Плакат клуба (ваш дизайн)</option>
          <option value="card" ${style === 'card' ? 'selected' : ''}>Карта в цвет клуба</option></select>
        <p class="muted small" id="qrNote" style="margin:4px 0 0"></p>
        <label class="lbl">Ссылка</label><div style="display:flex;gap:8px"><input class="mini" id="qrLink" readonly>
          <button class="chipbtn" onclick="AdmQR.copy()">Копировать</button></div>
        <canvas id="qrCanvas" style="display:none"></canvas>
        <img id="qrImg" alt="Плакат с QR" style="width:100%;margin-top:12px;border-radius:16px;display:block">
        <p class="muted small" style="margin-top:6px">На телефоне: долгое нажатие на картинку → «Сохранить». Готовая картинка — для печати A6/A5 и для сторис.</p>
        <button class="btn main" style="margin-top:8px" onclick="AdmQR.download()">Скачать плакат</button>`);
      await render();
    },
    preset(v) { if (!v) { $('#qrTag').focus(); return; } tag = v; $('#qrTag').value = v; render(); },
    tag(v) { const t = clean(v); if ($('#qrTag').value !== t) $('#qrTag').value = t; if (t) { tag = t; render(); } },
    target(v) { target = v; render(); },
    style(v) { style = v; render(); },
    copy() { navigator.clipboard ? navigator.clipboard.writeText(link()).then(() => toast('Ссылка скопирована'), () => toast(link())) : toast(link()); },
    download() {
      const a = document.createElement('a'); a.href = $('#qrCanvas').toDataURL('image/png'); a.download = `bubble-club-${tag}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    },
  };
})();
