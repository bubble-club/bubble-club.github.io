/* Касса клуба: найти клиента по QR или телефону → начислить/списать по чеку, выдать подарок, сделать возврат. */
(function () {
  'use strict';
  const { api, fmt, esc, when, toast, modal, close, store, pl, bonusov } = Staff;
  const $ = s => document.querySelector(s);
  const app = $('#app');
  let brand = store.get('club:brand') || 'wd';
  let client = null;          // карточка найденного клиента
  let PAL = null;             // подключение Paloma: можно ли выбрать открытый чек
  let palChecks = [];
  let busy = false;           // запрос «Провести» / «Привязать чек» уже отправлен
  function watchDiscount(i, expected) {
    const c = palChecks[i], link = c.linked;
    const panel = modal(`<h3>Чек ${esc(c.number || c.id)} · скидка ${fmt(link.bonus)} ₸</h3>
      <div class="gift-box" role="status" aria-live="polite"></div>
      <button class="btn main" data-verify>Проверить перед оплатой</button>
      <button class="btn ghost" data-undo onclick="K.palUndo(${i}, this)">Снять скидку и вернуть бонусы</button>
      <button class="btn ghost" onclick="Staff.close();K.home()">Следующий клиент</button>`);
    const box = panel.querySelector('[role=status]'), button = panel.querySelector('[data-verify]');
    const undo = panel.querySelector('[data-undo]');
    const active = () => panel.isConnected && palChecks[i] === c && c.linked === link;
    let timer, until = Date.now() + 120000;
    function show(message, ok = false) {
      box.style.background = ok ? '#E3F5F2' : '#FFF0DE';
      box.innerHTML = message;
    }
    async function check(manual = false) {
      if (!active() || button.disabled) return;
      clearTimeout(timer);
      if (manual) until = Date.now() + 120000;
      if (Date.now() >= until) {
        show('Данные устарели. Проверьте чек перед оплатой.');
        return;
      }
      if (document.hidden && !manual) {
        show('Проверьте чек перед оплатой.');
        timer = setTimeout(check, 2000);
        return;
      }
      button.disabled = true;
      if (manual || !box.textContent) show('Проверяем скидку в Paloma…');
      const slow = setTimeout(() => show('Ответ задерживается. Не принимайте оплату до сверки.'), 1000);
      let r;
      try {
        r = await api('/admin/paloma/discount-status', { method: 'POST',
          body: { order_id: c.id, conn: c.conn, reference: link.reference } });
      } catch (_) { r = { state: 'unknown' }; }
      clearTimeout(slow);
      if (!active()) return;
      button.disabled = false;
      if (r.state === 'finished' || r.state === 'payment') {
        show('Чек закрыт, отменён или уже оплачивается. Сверьте итог в Paloma. Не принимайте оплату повторно.');
        button.hidden = undo.hidden = true;
        return;
      }
      if (r.state === 'changed') {
        show('<b>Стоп! Скидка исчезла или изменилась.</b><br>Не принимайте оплату и не дублируйте скидку вручную. Сверьте чек в Paloma. Если скидки нет, снимите её в клубе и верните бонусы.');
        return;
      } else if (r.state === 'confirmed' && r.bonus === link.bonus && Number.isInteger(r.due) && r.due >= 0) {
        if (expected == null) expected = r.due;
        if (expected !== r.due) show('<b>Сумма чека изменилась.</b> Не принимайте оплату. Заново откройте чек и сверьте позиции.');
        else show(`Paloma подтверждает скидку ${fmt(r.bonus)} ₸
          <div style="font-size:26px;font-weight:800">К оплате ${fmt(r.due)} ₸</div>
          Принимайте оплату только при совпадении суммы на терминале. Не добавляйте скидку вручную.`, true);
      } else show('<b>Скидка не подтверждена.</b> Не принимайте оплату. Проверьте снова, не повторяйте скидку вручную.');
      timer = setTimeout(check, 4000);
    }
    button.onclick = () => check(true);
    check();
  }
  // Названия брендов и выключенный бренд — из настроек владельца (/config)
  let BR = { wd: { name: 'WeDrink', on: true }, db: { name: 'DearBox', on: true } };
  const bn = b => (BR[b] && BR[b].name) || (b === 'wd' ? 'WeDrink' : 'DearBox');
  // Кассир привязан к своему заведению (16.12.2026) — только оно, без вкладок; владелец и администраторы — оба
  const brandsOn = () => ME.brand ? [ME.brand] : ['wd', 'db'].filter(b => BR[b].on !== false);

  if (Staff.invite('Касса клуба', 'cashier')) return;          // ссылка входа от владельца (#invite=…)
  if (!Staff.key()) { app.innerHTML = Staff.loginView('Касса клуба', 'cashier'); return; }
  let CFG = {};               // /config: имя бота и приветственные бонусы — для QR «Вступить в клуб»
  api('/config').then(c => {
    CFG = c;
    if (c.brands && c.brands.wd) BR = c.brands;
    if (!brandsOn().includes(brand)) { brand = brandsOn()[0]; store.set('club:brand', brand); }
    if (client) showClient(); else if (view === 'home') home();
  }).catch(() => {});
  api('/admin/paloma').then(r => { PAL = r; if (client) showClient(); }).catch(() => {});
  // Кто вошёл и можно ли вводить покупку вручную (владелец выключает, когда чеки идут из Paloma)
  let ME = { role: Staff.role() || 'cashier', name: Staff.name(), manual_purchases: true, brand: store.get('club:brandlock') };
  if (ME.brand) brand = ME.brand;
  api('/admin/whoami').then(r => {
    ME = r; store.set('club:brandlock', r.brand || '');
    if (r.brand) { brand = r.brand; store.set('club:brand', brand); }
    if (client) showClient(); else if (view === 'home') home(); else if (view === 'gifts') gifts(); else K.recent();
  }).catch(() => {});
  const manualOk = () => ME.manual_purchases || ME.role === 'owner';
  const palOn = () => PAL && PAL.connected && PAL.open_checks;

  // Нижнее меню как в приложении клиента: касса (клиент и чек), подарки, последние покупки
  const TABS = [['home', 'scan', 'Касса'], ['gifts', 'gift', 'Подарки'], ['recent', 'history.png', 'Покупки']];
  let view = 'home';
  function shell(body, title) {
    app.className = 'app with-nav';
    app.innerHTML = `
      <div class="bar"><h1 style="padding-left:8px">${title || (ME.brand ? 'Касса ' + esc(bn(ME.brand)) : 'Касса клуба')}${ME.name ? `<span class="muted small" style="display:block;font-weight:500">${esc(ME.name)}</span>` : ''}</h1>
        <button class="icon-btn" onclick="Staff.logout()" title="Выйти" aria-label="Выйти">${Staff.ic('logout')}</button></div>
      <div class="pad">
        ${brandsOn().length > 1 ? `<div class="tabs">${brandsOn().map(b => `<button class="${b} ${brand === b ? 'on' : ''}" onclick="K.brand('${b}')">${esc(bn(b))}</button>`).join('')}</div>` : ''}
        ${body}
        <div style="height:16px"></div>
      </div>
      ${Staff.tabbar(TABS, view, 'K.tab')}`;
  }

  function home() {
    client = null; palChecks = []; view = 'home';
    shell(`
      <button class="btn brand huge" onclick="K.scan()">${Staff.ic('camera')}Сканировать QR клиента</button>
      <div class="field"><label>или код клиента / номер телефона</label>
        <div style="display:flex;gap:8px"><input class="input" id="who" placeholder="Код или телефон" inputmode="text" autocomplete="off" onkeydown="if(event.key==='Enter')K.find()">
        <button class="btn main" style="width:auto;padding:0 22px" onclick="K.find()">Найти</button></div></div>
      <div class="error" id="err"></div>
      <p class="muted small" style="margin:4px 4px 0">Сканер QR: просто поднесите его к телефону клиента — нажимать на поле не нужно.</p>
      <div class="card" style="margin-top:20px;background:var(--gold-soft);border-color:transparent">
        <b>Гость не в клубе?</b>
        <p style="margin-top:6px">Скажите: «Присоединяйтесь к нашему клубу Bubble Club и получайте ${fmt(CFG.welcome_bonus || 200)} ₸, которые сразу можете потратить${brand === 'db' ? ' — прямо на этот заказ' : ' в DearBox рядом'}! Это бесплатно и за минуту — наведите камеру»</p>
        <button class="btn main" style="margin-top:12px" onclick="K.join()">Показать QR для вступления</button></div>`);
    window.scrollTo(0, 0);
  }

  function gifts() {
    client = null; view = 'gifts';
    shell(`
      <div class="card" style="margin-top:16px">
        <b>Подарок клиента</b><p class="muted small" style="margin-top:4px">Клиент открывает «Мои подарки» и показывает QR подарка.</p>
        <button class="btn brand" style="margin-top:12px" onclick="K.scan()">${Staff.ic('camera')}Сканировать QR подарка</button>
        <div style="display:flex;gap:8px;margin-top:12px"><input class="input" id="giftCode" placeholder="GF123456" onkeydown="if(event.key==='Enter')K.gift(this.value)">
        <button class="btn ghost" style="width:auto;padding:0 16px" onclick="K.gift($('#giftCode').value)">Выдать</button></div>
      </div>`, 'Подарки');
  }

  // Сканер QR печатает как клавиатура. Если на мониторе включена русская раскладка,
  // код C12345678 приходит как «С12345678», а GF123456 — как «ПА123456». Возвращаем латиницу.
  // В казахской раскладке и ряд цифр печатает буквы: 1234567890- → "әіңғ,.үұқө (ночной прогон 16.12.2026).
  const RU = 'йцукенгшщзхъфывапролджэячсмитьбю', EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
  const KZ = { '"': '1', 'ә': '2', 'і': '3', 'ң': '4', 'ғ': '5', ',': '6', '.': '7', 'ү': '8', 'ұ': '9', 'қ': '0', 'ө': '-' };
  function latin(s) {
    if (!/[\u0400-\u04ff]/.test(s)) return s;
    const kz = /[әіңғүұқөһ]/i.test(s);
    return [...s].map(ch => {
      const c = ch.toLowerCase();
      if (kz && KZ[c]) return KZ[c];
      const i = RU.indexOf(c); return i < 0 ? ch : EN[i];
    }).join('').toUpperCase();
  }

  // Пока ждём ответа сервера и Paloma, кнопка пишет «Подождите…» и не нажимается: кассир видит, что касса работает,
  // а не «думает» молча (16.12.2026). Возвращает функцию, которая вернёт кнопку как было.
  function waitBtn(btn, text) {
    if (!btn || !btn.tagName) return () => {};
    const html = btn.innerHTML;
    btn.disabled = true; btn.textContent = text || 'Подождите…';
    return () => { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = html; } };
  }

  async function find(who) {
    who = latin((who || '').trim());
    if (!who) return;
    if (/^GF/i.test(who)) return K.gift(who);                  // отсканировали подарок
    const err = $('#err');
    if (err) { err.style.color = 'var(--muted)'; err.textContent = 'Ищем клиента…'; }
    const previous = client, from = view;
    try {
      const guest = await api('/admin/customers/' + encodeURIComponent(who));
      if (client !== previous || view !== from) return;
      client = guest; client.lookup = who; palChecks = [];
      showClient();
      window.scrollTo(0, 0);
    }
    catch (e) { const er = $('#err'); if (er) { er.style.color = ''; er.textContent = e.message; } else toast(e.message); }
  }

  function showClient() {
    view = 'home';
    const c = client;
    shell(`
      <button class="btn brand" style="margin-top:12px" onclick="K.home()">
        <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>
        Назад к сканеру
      </button>
      <div class="card next" style="margin-top:10px">
        <div class="chest pet-box"><img src="${esc(Staff.pet(c.level))}" alt=""></div>
        <div class="grow"><b>${esc(c.name || 'Клиент клуба')}</b>${c.employee ? ' <span class="badge new">Сотрудник клуба</span>' : ''}<p>${esc(c.phone)} · уровень ${c.level.n} · кэшбэк <b style="color:var(--wd)">${c.cashback}%</b></p></div>
      </div>
      <div class="card" style="margin-top:10px;text-align:center"><div class="muted small">Бонусы на балансе</div>
        <div style="font-size:44px;font-weight:900;margin-top:4px">${fmt(c.balance)}</div>
        ${c.welcome_left ? `<div class="muted small" style="margin-top:4px">из них ${fmt(c.welcome_left)} приветственных — только в DearBox${brand === 'db' ? '' : ` · здесь можно потратить ${fmt(spend())}`}</div>` : ''}</div>
      ${c.gifts && c.gifts.length ? `<div class="card" style="margin-top:10px"><b>🎁 Активные подарки</b>${c.gifts.map(g => `
        <div class="r" style="display:flex;align-items:center;gap:10px;margin-top:10px"><span style="font-size:26px">${esc(g.emoji)}</span>
          <div class="grow">${esc(g.title)}<div class="muted small">${esc(g.brand)} · до ${g.valid_until.split('-').reverse().join('.')}</div></div>
          ${g.code ? `<button class="btn ghost" style="width:auto;padding:0 16px" onclick="K.gift('${Staff.arg(g.code)}')">Выдать</button>` : ''}</div>`).join('')}
        ${c.by_qr ? '' : '<p class="muted small" style="margin-top:8px">Выдать подарок — по QR подарка из приложения клиента.</p>'}</div>` : ''}

      ${palOn() ? `<h2>Чек в Paloma</h2>
      <div class="card"><p class="muted small" style="margin-top:0">Пробейте заказ в Paloma как обычно, затем выберите его здесь.
        Кэшбэк начислится сам, когда чек закроют в Paloma.</p>
        ${c.by_qr || manualOk() ? '<button class="btn brand" style="margin-top:10px" onclick="K.palList()">🧾 Выбрать открытый чек</button>'
          : '<div class="bonus-note" style="background:#FFF6DA;margin-top:10px">Клиент найден по номеру. Чтобы привязать чек, отсканируйте QR из его приложения.</div>'}</div>
      ${manualOk() ? '<p class="muted small" style="margin:10px 4px 0">Если чека нет в списке — проведите покупку вручную:</p>' : ''}` : ''}
      ${manualOk() ? `<h2>Покупка в ${esc(bn(brand))}</h2>
      <div class="card">
        <div class="field" style="margin-top:0"><label>Номер чека</label><input class="input" id="check" placeholder="как на чеке кассы" autocomplete="off"></div>
        <div class="field"><label>Сумма чека, ₸</label><input class="input" id="total" inputmode="numeric" placeholder="0" oninput="K.preview()"></div>
        ${c.by_qr ? `<div class="field"><label>Списать бонусами</label>
          <div style="display:flex;gap:8px"><input class="input" id="bonus" inputmode="numeric" value="0" oninput="K.preview()">
          <button class="btn ghost" style="width:auto;padding:0 14px" onclick="K.maxBonus()">Максимум</button></div></div>`
        : `<div class="bonus-note" style="background:#FFF6DA;margin-top:14px">Клиент найден по номеру: бонусы можно только начислить.
          Чтобы оплатить бонусами, отсканируйте QR из приложения клиента.</div>`}
        <div class="bonus-note" id="pv" style="background:#E3F5F2">Введите сумму чека</div>
        <div class="error" id="err"></div>
        <button class="btn main" style="margin-top:8px" onclick="K.submit(this)">Провести</button>
      </div>` : `<div class="bonus-note" style="background:#FFF6DA;margin-top:16px">Ручной ввод покупок выключен владельцем.
        Пробейте заказ в Paloma и выберите его в «Выбрать открытый чек» — кэшбэк начислится сам.</div>`}
      <button class="btn ghost" style="margin-top:12px" onclick="K.home()">Другой клиент</button>
      <div style="height:20px"></div>`);
  }

  // Бонусами можно оплатить не больше max_bonus_percent чека (сервер присылает в карточке клиента; решение 03.12.2026)
  const pct = () => (client && client.max_bonus_percent) || 50;
  const bonusCap = total => Math.floor(total * pct() / 100);
  // Приветственные бонусы тратятся только в DearBox: в WeDrink доступен баланс без них
  const spend = () => Math.max(0, client.balance - (brand === 'db' ? 0 : client.welcome_left || 0));
  const num = id => { const el = $(id); return el ? Math.max(0, parseInt((el.value || '').replace(/\D/g, ''), 10) || 0) : 0; };

  window.K = {
    home, find: () => find($('#who').value),
    tab(t) { Staff.close(); if (t === 'recent') K.recent(); else if (t === 'gifts') gifts(); else home(); },
    brand(b) { brand = b; store.set('club:brand', b); client ? showClient() : view === 'gifts' ? gifts() : view === 'recent' ? K.recent() : home(); },
    scan() { Staff.scan(text => find(text)); },
    // QR вступления в клуб прямо на экране кассы: гость наводит камеру. Метка kassa_wd / kassa_db — видно в «Сводка» → «Источники»
    join() {
      const tag = 'kassa_' + brand, bot = CFG.bot_username;
      const url = bot ? `https://t.me/${bot}?start=src_${tag}` : `${new URL('./', location.href).href}?src=${tag}`;
      const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
      modal(`<div style="text-align:center"><h3>Вступить в Bubble Club</h3>
        <p>Поверните экран к гостю — пусть наведёт камеру телефона.</p>
        <div style="background:#fff;padding:12px;margin:14px auto 0;max-width:320px">${qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true })}</div>
        ${CFG.welcome_bonus ? `<p>После вступления гостю — <b>${fmt(CFG.welcome_bonus)} ${pl(CFG.welcome_bonus, 'приветственный бонус', 'приветственных бонуса', 'приветственных бонусов')}</b>${CFG.welcome_mode === 'register' ? ' (тратятся в DearBox)' : ''}.</p>` : ''}
        <p class="muted small">Когда гость вступит — отсканируйте QR из его приложения, и бонусы начислятся уже за эту покупку.</p>
        <button class="btn main" style="margin-top:14px" onclick="Staff.close()">Готово</button></div>`);
    },
    preview() {
      const total = num('#total'), bonus = num('#bonus'), pv = $('#pv');
      if (!total) { pv.textContent = 'Введите сумму чека'; return; }
      if (bonus > total) { pv.textContent = '⚠️ Бонусов больше, чем сумма чека'; return; }
      if (bonus > spend()) { pv.textContent = spend() < client.balance
        ? `⚠️ Здесь можно потратить ${fmt(spend())} ${bonusov(spend())}: приветственные — только в DearBox` : `⚠️ На балансе только ${fmt(client.balance)} ${bonusov(client.balance)}`; return; }
      if (bonus > bonusCap(total)) { pv.textContent = `⚠️ Бонусами — не больше ${pct()}% чека: до ${fmt(bonusCap(total))}`; return; }
      const money = total - bonus;
      pv.innerHTML = `К оплате деньгами: <b>${fmt(money)} ₸</b><br>Начислится ≈ <b>${fmt(Math.floor(money * client.cashback / 100))}</b> ${bonusov(Math.floor(money * client.cashback / 100))} (${client.cashback}%)`;
    },
    maxBonus() { $('#bonus').value = Math.max(0, Math.min(spend(), bonusCap(num('#total')))); K.preview(); },
    async submit(btn) {
      if (busy) return;              // двойное нажатие «Провести» — второй запрос не отправляем (ночной прогон 16.12.2026)
      const check = $('#check').value.trim(), total = num('#total'), bonus = num('#bonus');
      const err = $('#err'); err.textContent = '';
      if (!check) { err.textContent = 'Введите номер чека — так один чек не начислится дважды'; return; }
      if (!total) { err.textContent = 'Введите сумму чека'; return; }
      busy = true;
      const done = waitBtn(btn, 'Проводим…');
      try {
        // По QR — код клиента; по телефону — тот номер, что ввёл кассир (сервер не даст списать по нему бонусы)
        // По свежему QR — разрешение кассы на 10 минут (G…); по телефону или постоянному коду — только начисление
        const who = client.by_qr ? client.qr_grant : client.lookup;
        const r = await api('/admin/purchases', { method: 'POST', body: { client: who, brand, check_no: check, total, bonus_used: client.by_qr ? bonus : 0 } });
        modal(`<div style="text-align:center"><div style="font-size:64px">✅</div><h3>Проведено</h3>
          <p>Чек ${esc(check)} · ${fmt(total)} ₸${bonus ? ` · списано ${fmt(bonus)} ${bonusov(bonus)}` : ''}</p>
          <div class="gift-box" style="background:#E3F5F2">Начислено <b>+${fmt(r.cashback)}</b> ${bonusov(r.cashback)} (${r.rate}%)<br>Баланс клиента: <b>${fmt(r.balance)}</b></div>
          ${r.hundredth ? `<div class="gift-box" style="background:#FFF3D6">🎉 Этот клиент — юбилейный участник клуба! Подарок: <b>${esc(r.hundredth.title)}</b>.
            Он уже в приложении клиента${r.hundredth.code ? ` (код ${esc(r.hundredth.code)})` : ''} — можно выдать прямо сейчас.</div>` : ''}
          <button class="btn main" style="margin-top:16px" onclick="Staff.close();K.home()">Следующий клиент</button></div>`);
      } catch (e) { err.textContent = e.message; } finally { busy = false; done(); }
    },
    async gift(code) {
      code = latin((code || '').trim()).toUpperCase();
      if (!code) { toast('Введите или отсканируйте код подарка'); return; }
      if (!confirm(`Выдать подарок ${code}?`)) return;
      toast('Выдаём подарок…');
      try {
        const g = await api('/admin/gifts/redeem', { method: 'POST', body: { code, brand } });
        modal(`<div style="text-align:center"><div style="font-size:64px">${esc(g.emoji)}</div><h3>Выдайте: ${esc(g.title)}</h3>
          <p>${esc(g.brand)} · подарок отмечен как полученный</p><p class="muted small">Напиток в подарок — до 1 000 ₸: если гость выбрал дороже, он доплачивает разницу. Это не оплата бонусами — лимит 50% не действует.</p>
          <button class="btn main" style="margin-top:16px" onclick="Staff.close();K.after()">Готово</button></div>`);
      } catch (e) { toast(e.message); }
    },
    find2() { find(client.by_qr ? client.qr_grant : client.lookup); },
    after() { client ? K.find2() : K.tab(view); },
    // Paloma: открытые чеки точки этого бренда → кассир выбирает чек клиента
    async palList() {
      const loading = modal(`<h3>Открытые чеки · ${esc(bn(brand))}</h3><div class="empty">Загружаем чеки из Paloma…</div>`);
      try {
        const checks = await api('/admin/paloma/open-checks?brand=' + brand);
        if (!loading.isConnected) return;
        palChecks = checks;
      } catch (e) { if (loading.isConnected) { Staff.close(); toast(e.message); } return; }
      // Каждый чек — карточка с явной кнопкой: раньше строки списка не выглядели нажимаемыми (отзыв 15.12.2026)
      modal(`<h3>Открытые чеки · ${esc(bn(brand))}</h3>
        ${palChecks.length ? `<p class="muted small" style="margin-top:4px">Найдите чек этого клиента — сверьте номер, сумму и напитки — и нажмите на него.</p>` : ''}
        <div style="margin-top:10px">${palChecks.length ? palChecks.map((c, i) => `
        <div class="card" style="margin-bottom:10px;padding:14px;cursor:pointer" onclick="K.palPick(${i})">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px"><b style="font-size:20px">Чек ${esc(c.number || c.id)}${c.table ? ' · стол ' + esc(c.table) : ''}</b>
            <b style="font-size:21px;white-space:nowrap">${fmt(c.due)} ₸</b></div>
          <div class="muted small" style="margin-top:4px">${when(c.opened)} · ${esc(c.lines.join(', ')) || 'без позиций'}</div>
          ${c.linked ? `<div class="bonus-note" style="background:#FFF6DA;margin-top:10px"><span>Уже привязан: <b>${esc(c.linked.name)}</b> ${esc(c.linked.phone)}${c.linked.bonus ? ` · удержано ${fmt(c.linked.bonus)} ${bonusov(c.linked.bonus)}` : ''}</span></div>` : ''}
          ${c.linked?.bonus ? (c.linked.reference ? `
            ${c.linked.discount_state === 'missing' ? '<p class="small">Скидка исчезла или изменилась. Не принимайте оплату.</p>' : ''}
            <button class="btn main" onclick="event.stopPropagation();K.palPick(${i})">Проверить перед оплатой</button>
            <button class="btn ghost" style="margin-top:8px" onclick="event.stopPropagation();K.palUndo(${i}, this)">Снять скидку и вернуть бонусы</button>` : '')
          : `<button class="btn main" style="margin-top:10px" onclick="event.stopPropagation();K.palPick(${i})">Выбрать этот чек</button>`}
          ${c.linked && !c.linked.bonus ? `<button class="btn ghost" style="margin-top:8px" onclick="event.stopPropagation();K.palUnlink(${i})">Отвязать — привязали не того гостя</button>` : ''}</div>`).join('')
        : '<div class="empty">Открытых чеков нет. Пробейте заказ в Paloma и нажмите «Обновить».</div>'}</div>
        <button class="btn ghost" style="margin-top:12px" onclick="K.palList()">Обновить</button>`);
      return true;
    },
    async palUnlink(i) {
      const c = palChecks[i];
      if (!confirm(`Отвязать чек ${c.number || c.id} от гостя ${c.linked.name}? Кэшбэк за него этот гость не получит.`)) return;
      try { await api('/admin/paloma/unlink', { method: 'POST', body: { order_id: c.id } }); toast('Чек отвязан'); K.palList(); }
      catch (e) { toast(e.message); }
    },
    async palUndo(i, btn) {
      if (busy) return;
      const c = palChecks[i];
      if (!c?.linked?.reference || !confirm(`Снять скидку с чека ${c.number || c.id} и вернуть ${fmt(c.linked.bonus)} ${bonusov(c.linked.bonus)} гостю ${c.linked.name}? Чек останется привязанным.`)) return;
      busy = true;
      const done = waitBtn(btn, 'Снимаем скидку…');
      try {
        const r = await api('/admin/paloma/remove-discount', { method: 'POST', body: {
          order_id: c.id, conn: c.conn, reference: c.linked.reference } });
        modal(`<h3>${r.unconfirmed ? 'Снятие не подтверждено' : 'Скидка снята'}</h3>
          <p>${r.unconfirmed ? 'Бонусы пока удержаны. Проверьте чек в Paloma и обновите список.'
            : r.already_removed ? 'Бонусы уже возвращены. Проверьте итог в Paloma.'
            : `Гостю вернули ${fmt(r.returned)} ${bonusov(r.returned)}. К оплате <b>${fmt(r.due)} ₸</b>.`}</p>
          <button class="btn main" onclick="K.palList()">К списку чеков</button>
          <button class="btn ghost" onclick="Staff.close();K.home()">Следующий клиент</button>`);
      } catch (e) { toast(e.message); }
      finally { busy = false; done(); }
    },
    palMax(c) {
      return Math.max(0, Math.min(spend(), c.due, c.bonus_max ?? bonusCap(c.total)));
    },
    palPreview(i) {
      const c = palChecks[i], el = $('#palB');
      if (!el) return 0;
      const val = el.value.trim(), bonus = /^\d*$/.test(val) ? Number(val) : NaN;
      const valid = Number.isSafeInteger(bonus) && bonus <= K.palMax(c);
      $('#palDue').textContent = valid ? `К оплате ${fmt(c.due - bonus)} ₸` : `Введите целое число от 0 до ${fmt(K.palMax(c))}`;
      $('#palSubmit').disabled = !valid;
      $('#palSubmit').textContent = valid && bonus ? `Списать ${fmt(bonus)} ${bonusov(bonus)}` : 'Привязать чек к клиенту';
      return valid ? bonus : null;
    },
    palPick(i) {
      const c = palChecks[i];
      if (c.linked?.bonus && c.linked.reference) return watchDiscount(i);
      if (c.linked?.bonus) { toast('Бонусы уже удержаны. Проверьте чек в Paloma.'); return; }
      const max = K.palMax(c);
      const blocked = !client.by_qr ? 'Для списания отсканируйте QR гостя.'
        : typeof c.auto_discount !== 'boolean' ? 'Обновите сервер клуба для списания бонусов.'
        : c.blocked || (!max ? 'Нет доступных бонусов для этого чека.' : '');
      modal(`<h3>Чек ${esc(c.number || c.id)} · ${fmt(c.total)} ₸</h3>
        <p class="muted small">${esc(c.lines.join(', '))}</p>
        <p><b>${esc(client.name || 'Клиент клуба')}</b> · кэшбэк ${client.cashback}%</p>
        ${blocked ? `<p class="bonus-note">${esc(blocked)}</p>` : `<div class="field">
          <label for="palB">Списать бонусы · доступно до ${fmt(max)}</label>
          <div style="display:flex;gap:8px"><input class="input" id="palB" inputmode="numeric" placeholder="0" oninput="K.palPreview(${i})">
          <button class="btn ghost" style="width:auto;padding:0 14px" onclick="document.getElementById('palB').value=${max};K.palPreview(${i})">Максимум</button></div>
          <p class="small" style="margin-top:8px">${c.auto_discount ? 'Клуб внесёт скидку в Paloma автоматически до оплаты.' : 'Ручная скидка. Сначала спишите бонусы, затем сделайте скидку в Paloma.'}</p>
          <div id="palDue" aria-live="polite" style="font-size:23px;font-weight:700;margin-top:10px">К оплате ${fmt(c.due)} ₸</div></div>`}
        <div class="error" id="palErr"></div><div id="palFix"></div>
        <button class="btn main" id="palSubmit" style="margin-top:12px" onclick="K.palLink(${i}, this)">Привязать чек к клиенту</button>
        <button class="btn ghost" onclick="K.palList()">Назад к списку</button>`);
    },
    async palLink(i, btn) {
      if (busy) return;
      const c = palChecks[i], bonus = K.palPreview(i);
      if (bonus === null) return;
      if (bonus && !confirm(c.auto_discount
        ? `Списать ${fmt(bonus)} ${bonusov(bonus)} и внести скидку в чек ${c.number || c.id}? Останется оплатить ${fmt(c.due - bonus)} ₸.`
        : `Списать ${fmt(bonus)} ${bonusov(bonus)}? Затем сделайте в Paloma скидку ${fmt(bonus)} ₸ на чек ${c.number || c.id}.`)) return;
      busy = true;
      const done = waitBtn(btn, 'Привязываем чек…');
      const guest = client, point = brand;
      try {
        const r = await api('/admin/paloma/link', { method: 'POST', body: { order_id: c.id, conn: c.conn || null, client: client.by_qr ? client.qr_grant : client.lookup, bonus, seen_total: c.total, auto_discount: c.auto_discount } });
        if (guest !== client || point !== brand) {
          toast(`Проверьте чек ${c.number || c.id} в Paloma перед оплатой.`);
          return;
        }
        if (r.reference) {
          c.linked = { name: r.customer || 'Клиент клуба', reference: r.reference, bonus: r.bonus };
          return watchDiscount(i, r.due);
        }
        // В чеке уже могут быть удержаны бонусы, даже если сейчас ввели 0.
        const autoReturn = bonus === 0 && r.bonus === 0 && !r.unconfirmed && !r.discount && !r.auto_discount;
        const result = modal(`<div style="text-align:center"><h3>Чек ${esc(r.number || r.order_id)} · ${r.unconfirmed ? 'проверьте скидку' : 'привязан'}</h3>
          ${r.unconfirmed ? `<div class="gift-box" style="background:#FFF6DA">Paloma не подтвердила скидку. Клуб удержал ${fmt(r.bonus)} ${bonusov(r.bonus)}. Проверьте чек в Paloma до оплаты. Не повторяйте скидку вручную.</div>
            <button class="btn ghost" onclick="K.palList()">Обновить список чеков</button>`
          : r.discount ? `<div class="gift-box" style="background:#FFF6DA;text-align:left">
              <div style="font-size:15px">Сделайте в Paloma <b>скидку ${fmt(r.discount)} ₸</b> на чек ${esc(r.number || r.order_id)}</div>
              <div style="font-size:30px;font-weight:800;margin:6px 0">−${fmt(r.discount)} ₸</div>
              Затем примите оплату: <b>${fmt(r.due)} ₸</b><br>
              <span class="muted small">Бонусы уже списаны. Если скидку не сделать — клуб вернёт их клиенту, когда чек закроют.</span></div>`
          : ''}
          ${r.unconfirmed ? '' : '<p class="muted small" style="margin-top:10px">Закройте чек в Paloma. Клуб начислит кэшбэк после закрытия.</p>'}
          ${autoReturn ? '<p role="status">Возврат к сканеру через 2 секунды</p>' : ''}
          <button class="btn main" style="margin-top:16px" onclick="Staff.close();K.home()">Следующий клиент</button></div>`);
        if (autoReturn) {
          // Закрытие по фону тоже завершает работу с гостем. Старый таймер не трогает новый экран.
          result.addEventListener('click', e => { if (e.target === result) home(); });
          setTimeout(() => {
            if (result.isConnected && client === guest && brand === point) K.tab('home');
          }, 2000);
        }
      } catch (e) {
        if (guest !== client || point !== brand) { toast(e.message); return; }
        const er = $('#palErr'); if (er) er.textContent = e.message; else toast(e.message);
        // Чек изменился в Paloma после загрузки списка (17.12.2026) — одна кнопка: заново загрузить этот чек со свежей суммой
        const fx = $('#palFix');
        if (fx && bonus) fx.innerHTML = `<button class="btn brand" style="margin-top:10px" onclick="K.palRefresh('${Staff.arg(c.id)}', ${c.conn})">Обновить чек</button>`;
      } finally { busy = false; done(); }
    },
    async palRefresh(id, conn) {
      id = decodeURIComponent(id);
      if (!await K.palList()) return;
      const i = palChecks.findIndex(x => x.id === id && x.conn === conn);
      if (i >= 0) K.palPick(i); else toast('Этого чека больше нет среди открытых — его закрыли или отменили');
    },
    async recent() {
      client = null; view = 'recent';
      shell('<div class="empty">Загружаем…</div>', 'Последние покупки');
      let rows;
      try { rows = await api('/admin/purchases?limit=30'); } catch (e) { shell(`<div class="empty">${esc(e.message)}</div>`, 'Последние покупки'); return; }
      if (view !== 'recent') return;
      shell(`<div class="card list" style="margin-top:16px">${rows.length ? rows.map(p => `
        <div class="r"><div class="grow"><span class="brand-dot ${p.brand === 'wd' ? 'wd' : 'db'}"></span>${esc(p.customer.name || p.customer.phone)}
          <div class="w">${when(p.at)} · чек ${esc(p.check_no)} · ${fmt(p.total)} ₸${p.bonus_used ? ` · −${fmt(p.bonus_used)} б.` : ''} · +${fmt(p.cashback)} б.</div></div>
          ${p.refunded ? '<span class="badge gray">возврат</span>' : `<button class="link" style="color:var(--bad)" onclick="K.refund(${p.id},'${Staff.arg(p.check_no)}')">Возврат</button>`}</div>`).join('')
        : '<div class="empty">Покупок пока нет</div>'}</div>`, 'Последние покупки');
    },
    async refund(id, check) {
      check = decodeURIComponent(check);
      if (!confirm(`Сделать возврат по чеку ${check}? Кэшбэк спишется, потраченные бонусы вернутся клиенту.`)) return;
      toast('Проводим возврат…');
      try { await api(`/admin/purchases/${id}/refund`, { method: 'POST' }); toast('Возврат проведён'); K.recent(); }
      catch (e) { toast(e.message); }
    },
  };
  // Сканер QR/штрихкодов печатает как клавиатура: символы идут очень быстро и заканчиваются Enter.
  // Ловим такой «скан» где угодно на странице, если курсор не стоит в поле ввода: кассиру не нужно
  // сначала нажимать на поле. В полях (номер чека, сумма) сканер печатает как обычно — ничего не перехватываем.
  // Человек печатает медленнее (паузы > 80 мс), поэтому его нажатия сюда не попадают.
  let scanBuf = '', scanAt = 0;
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) { scanBuf = ''; return; }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const now = Date.now();
    if (now - scanAt > 80) scanBuf = '';
    scanAt = now;
    if (e.key === 'Enter') {
      const code = scanBuf; scanBuf = '';
      if (code.length >= 4) { e.preventDefault(); e.stopPropagation(); Staff.close(); find(code); }
      return;
    }
    if (e.key.length === 1) scanBuf += e.key;
  }, true);
  window.$ = $;
  home();
})();
