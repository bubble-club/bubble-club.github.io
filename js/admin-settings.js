/* Админка: «Настройки клуба» — уровни, бонусы, день рождения, челленджи, акции, меню, ручные бонусы.
   Всё сохраняется на сервере (/admin/settings, /admin/challenges) и сразу действует для всех клиентов. */
(function () {
  'use strict';
  const { api, fmt, esc, toast, modal } = Staff;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  let S = null, CH = [], PAL = null;           // настройки, челленджи, подключение Paloma
  let STAFF = [];                              // сотрудники с личными логинами
  let SHARE = '';                              // текст сообщения со ссылкой входа сотрудника
  const untilDay = iso => iso ? new Date(iso).toLocaleDateString('ru-RU') : '';   // срок ссылки входа (ISO с временем)
  let shell = null;

  // Автосообщения (app/automsg.py на сервере): когда уходит каждое и какие слова подставляются
  const AUTO = [
    ['newbie', 'Новичок без покупки', 'Через 3 дня после регистрации, если не было покупки. Только тем, кто согласился на акции.', '{welcome} — приветственные бонусы'],
    ['miss', 'Мы скучаем', 'Нет покупок 31, 60 и 90 дней. Только тем, кто согласился на акции.', '{balance} — бонусы на счёте'],
    ['dearbox', 'Загляните в DearBox', 'Гостю, который покупает только в WeDrink, — один раз. Только тем, кто согласился на акции.', ''],
    ['near_level', 'Близко к уровню', 'Осталось не больше 20% пути до следующего уровня. Не чаще раза в 2 недели.', '{left} — сколько ₸ осталось, {level} — уровень'],
    ['birthday_day', 'Поздравление в день рождения', 'В сам день рождения, утром после 10:00.', '{cashback} — подарочный %, {until} — до какого числа'],
  ];
  const KINDS = { visits: 'Количество покупок', spend: 'Сумма покупок, ₸', both_brands: 'Купить в обоих брендах' };
  const COLORS = ['linear-gradient(135deg,#12A89D,#0B7F77)', 'linear-gradient(135deg,#12A89D,#1E3FB4)',
    'linear-gradient(135deg,#F2A23A,#E8870E)', 'linear-gradient(135deg,#E5484D,#B4237A)', 'linear-gradient(135deg,#7B5CF5,#4A2FC1)'];
  const inp = (id, value, type = 'text', extra = '') =>
    `<input class="mini" id="${id}" type="${type}" value="${esc(value)}" ${extra}>`;
  const lbl = t => `<label class="lbl">${t}</label>`;
  const num = id => Number(($('#' + id) || {}).value);
  const val = id => (($('#' + id) || {}).value || '').trim();
  const day = iso => iso.split('-').reverse().join('.');
  const saveBtn = fn => `<button class="btn main" style="margin-top:16px" onclick="${fn}">Сохранить</button>
    <button class="btn ghost" onclick="Staff.close()">Отмена</button>`;
  const err = t => `<p id="setErr" style="color:var(--bad);font-weight:700;margin-top:10px">${t || ''}</p>`;
  const showErr = e => { const el = $('#setErr'); if (el) el.textContent = e.message; else toast(e.message); };

  function pickImage(maxSide) {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*';
      input.onchange = () => {
        const file = input.files[0]; if (!file) return reject(new Error('Файл не выбран'));
        const img = new Image();
        img.onload = () => {
          const k = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          let data = c.toDataURL('image/webp', 0.85);
          if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/png');   // старый Safari не умеет WebP
          URL.revokeObjectURL(img.src); resolve(data);
        };
        img.onerror = () => reject(new Error('Не удалось открыть картинку'));
        img.src = URL.createObjectURL(file);
      };
      input.click();
    });
  }
  // Кнопка «Загрузить»: url пишется в скрытое поле hidId, превью — в imgId
  const imgField = (hidId, value, fallback, size = 64) => `<input type="hidden" id="${hidId}" value="${esc(value || '')}">
    <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
      <img id="${hidId}P" src="${esc(Staff.media(value) || fallback || '')}" alt="" style="width:${size}px;height:${size}px;object-fit:contain;border-radius:12px;background:var(--soft);${value || fallback ? '' : 'visibility:hidden'}">
      <button class="chipbtn" onclick="AdmSet.upload('${hidId}')">📷 Загрузить</button>
      <button class="chipbtn" onclick="AdmSet.clearImg('${hidId}','${esc(fallback || '')}')">Убрать</button></div>`;

  // Где выдают подарок: старый свободный текст → WeDrink / DearBox / оба (как settings.gift_brand на сервере)
  function giftWhere(v) {
    const t = String(v || '').toLowerCase().replace(/\s/g, ''), wd = /wedrink|видринк/.test(t), db = /dear|дир/.test(t);
    return wd && !db ? 'WeDrink' : db && !wd ? 'DearBox' : 'WeDrink и DearBox';
  }

  async function load() {
    [S, CH, PAL, STAFF] = await Promise.all([api('/admin/settings'), api('/admin/challenges'), api('/admin/paloma').catch(() => null),
      api('/admin/staff').catch(() => [])]);
  }

  // Карточка «Касса Paloma»: кабинеты (у WeDrink и DearBox — свои), бренды точек, сверка
  function palomaBody() {
    if (!PAL) return '<p class="muted small" style="margin-top:8px">Сервер пока не знает про Paloma — обновите сервер (update.sh).</p>';
    if (!PAL.configured) return `<p class="muted small" style="margin-top:8px">Paloma не настроена на сервере: нужны ключи приложения Paloma в файле .env
      (PALOMA_CLIENT_ID, PALOMA_CLIENT_SECRET, PALOMA_REDIRECT_URI). Пока чеки проводятся вручную на странице кассы.</p>`;
    const conns = PAL.connections || [];
    const sb = PAL.sandbox ? ' <b>Сейчас включена песочница Paloma (тест).</b>' : '';
    if (!conns.length) return `<p class="muted small" style="margin-top:8px">Чеки из кассы будут приходить сами. Нажмите «Подключить», войдите в кабинет Paloma
      как владелец и нажмите «Разрешить». Если у WeDrink и DearBox разные кабинеты — потом подключите второй.${sb}</p>
      ${PAL.last_error ? `<p class="small" style="color:var(--bad);margin-top:6px">${esc(PAL.last_error)}</p>` : ''}
      <button class="btn main" style="margin-top:10px" onclick="AdmSet.palConnect()">Подключить Paloma</button>`;
    const B = { wd: 'WeDrink', db: 'DearBox', '': 'не отмечено' };
    const yes = (ok, t) => `<div class="r"><div class="grow">${t}</div><b style="color:${ok ? 'var(--ok)' : 'var(--muted)'}">${ok ? 'да' : 'нет'}</b></div>`;
    const one = c => `<div class="list" style="margin-top:10px">
      <div class="r"><div class="grow"><b>${esc(c.account || c.account_id)}</b><div class="w">кабинет Paloma${PAL.sandbox ? ' · песочница' : ''}</div></div>
        <b style="color:${c.connected ? 'var(--ok)' : 'var(--bad)'}">${c.connected ? 'подключён' : 'отключён'}</b></div>
      ${c.locations.map(l => `<div class="r"><div class="grow">${esc(l.name)}<div class="w">точка</div></div>
        <b style="color:${l.brand ? 'var(--' + l.brand + ')' : 'var(--bad)'}">${B[l.brand || '']}</b></div>`).join('')}
      ${c.connected ? yes(c.open_checks, 'Кассир выбирает открытый чек') + yes(c.bonus_payments, 'Оплата бонусами прямо в чек')
        + (c.bonus_payments ? '' : '<div class="r"><div class="grow">Тратить бонусы<div class="w">пока Paloma не включила оплату в чек — кассир делает скидку на сумму бонусов</div></div><b style="color:var(--ok)">скидкой</b></div>')
        + `<div class="r"><div class="grow">Последняя сверка чеков</div><b>${c.synced_at ? Staff.when(c.synced_at) : '—'}</b></div>` : ''}</div>
      ${c.last_error ? `<p class="small" style="color:var(--bad);margin-top:6px">${esc(c.last_error)}</p>` : ''}
      ${c.sales_error ? `<p class="small" style="color:var(--bad);margin-top:6px">Отчёт о продажах: ${esc(c.sales_error)}</p>` : c.sales_at ? `<p class="muted small" style="margin-top:6px">Отчёт о продажах обновлён: ${Staff.when ? Staff.when(c.sales_at) : esc(c.sales_at)}</p>` : ''}
      ${c.connected && !c.locations.length ? `<p class="small" style="color:var(--bad);margin-top:6px">Paloma не прислала ни одной точки.
        Создайте заведение (точку) в этом кабинете Paloma, затем нажмите «Бренды точек» — список обновится.</p>` : ''}
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">${c.connected
        ? `<button class="chipbtn" style="color:var(--bad)" onclick="AdmSet.palOff(${c.id})">Отключить</button>`
        : `<button class="chipbtn" onclick="AdmSet.palConnect(${c.id})">Подключить заново</button>
           <button class="chipbtn" style="color:var(--bad)" onclick="AdmSet.palForget(${c.id})">Убрать из списка</button>`}</div>`;
    const live = conns.filter(c => c.connected);
    return `${conns.map(one).join('<hr style="border:0;border-top:1px solid var(--line,#eee);margin:14px 0 4px">')}
      <div class="list" style="margin-top:12px">${yes(PAL.webhooks, 'Мгновенные уведомления (вебхук)')}</div>
      ${live.some(c => c.locations.some(l => !l.brand)) ? '<p class="small" style="color:var(--bad);margin-top:6px">Отметьте бренд каждой точки — иначе её чеки не учитываются.</p>' : ''}
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        ${live.length ? `<button class="chipbtn" onclick="AdmSet.palBrands()">Бренды точек</button>
        <button class="chipbtn" onclick="AdmSet.palSync()">Сверить сейчас</button>
        ${PAL.sandbox ? '<button class="chipbtn" onclick="AdmSet.sbNew()">🧪 Тестовый чек</button>' : ''}` : ''}
        <button class="chipbtn" onclick="AdmSet.palConnect()">+ Подключить ещё кабинет</button></div>
      <p class="muted small" style="margin-top:6px">Ещё кабинет — если у бренда или новой точки свой аккаунт Paloma: его владелец нажимает «Разрешить» у себя.</p>`;
  }

  function status(ch) {
    const t = new Date().toISOString().slice(0, 10);
    if (!ch.active) return ['выключен', 'var(--muted)'];
    if (ch.starts_on > t) return ['скоро', 'var(--hot)'];
    if (ch.ends_on < t) return ['закончился', 'var(--muted)'];
    return ['идёт', 'var(--ok)'];
  }

  const welcomeLabel = () => (S.welcome_mode || 'register') === 'profile' ? 'Приветственные (за заполненный профиль)' : 'Приветственные (при регистрации, только в DearBox)';

  function view() {
    const b = S.birthday;
    const card = (title, body, btn) => `<div class="card" style="margin-top:12px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <b style="font-size:17px">${title}</b>${btn}</div>${body}</div>`;
    const edit = fn => `<button class="chipbtn" onclick="${fn}">Изменить</button>`;
    shell(`
      <p class="muted small" style="margin:2px 4px 0">Изменения сразу действуют для всех клиентов: в приложении и при начислениях на кассе.</p>
      ${card('Уровни и кэшбэк', `<div class="list">${S.levels.map(l => `<div class="r"><img src="${esc(Staff.pet(l))}" alt="" style="width:44px;height:44px;flex:none;object-fit:contain">
          <div class="grow">${l.n}. ${esc(l.name)}
          <div class="w">от ${fmt(l.from)} ₸ · подарок: ${esc(l.gift.e)} ${esc(l.gift.title)}${l.gift.surprise ? ' (сюрприз)' : ''}</div></div><b>${l.cb}%</b></div>`).join('')}</div>
          <p class="muted small" style="margin-top:6px">Уровень — по покупкам за 12 месяцев. Держится год; ${(S.level_term || {}).renew_visits || 10} покупок за год — продление, иначе на уровень ниже.</p>`, edit('AdmSet.levels()'))}
      ${card('Бонусы', `<div class="list"><div class="r"><div class="grow">${welcomeLabel()}</div><b>${fmt(S.welcome_bonus)}</b></div>
          <div class="r"><div class="grow">За друга<div class="w">после его первой покупки</div></div><b>${fmt(S.referral_bonus)}</b></div>
          <div class="r"><div class="grow">Оплата бонусами<div class="w">не больше этой доли чека</div></div><b>${S.max_bonus_percent ?? 50}%</b></div></div>`, edit('AdmSet.bonuses()'))}
      ${card('Неделя дня рождения', `<p class="muted small" style="margin-top:8px">${b.enabled
          ? `Подарочный кэшбэк ${b.cashback}% за ${b.days} дн. до и после дня рождения клиента (если он выше кэшбэка уровня). Начисляется автоматически. Напоминания: за 5 дней до начала, в первый день и в сам день рождения.`
          : 'Выключено.'}</p>`, edit('AdmSet.birthday()'))}
      ${card('Каждый N-й участник', `<p class="muted small" style="margin-top:8px">${S.hundredth && S.hundredth.enabled
          ? `Каждый ${S.hundredth.every}-й клиент (по регистрации) получает подарок: ${esc(S.hundredth.title)}. Вам придёт сообщение в Telegram. Счётчик и победители — в «Аналитике».`
          : 'Выключено.'}</p>`, edit('AdmSet.hundredth()'))}
      ${card('Бренды', `<div class="list">${['wd', 'db'].map(k => { const b = (S.brands || {})[k] || {}; return `<div class="r">
          <div class="grow">${esc(b.name || k)}<div class="w">${k === 'wd' ? 'бирюзовый' : 'синий'} · ${b.on ? 'работает' : 'отключён — касса не принимает покупки, гости его не видят'}</div></div></div>`; }).join('')}</div>`, edit('AdmSet.brands()'))}
      ${card('Точки', `<div class="list">${(S.points || []).map((p, i) => `<div class="r tappable" onclick="AdmSet.point(${i})">
          <div class="grow">${esc(p.name)}<div class="w">${esc(((S.brands || {})[p.brand] || {}).name || p.brand)} · ${esc(p.address || 'адрес не указан')}${p.paloma ? ' · касса Paloma привязана' : ''}</div></div><div class="go">›</div></div>`).join('')
          || '<p class="muted small">Точек нет — в приложении пустой экран «Контакты».</p>'}</div>
          <p class="muted small" style="margin-top:8px">Точки показываются гостям в «Профиль» → «Контакты точек».</p>`, `<button class="chipbtn" onclick="AdmSet.point()">+ Новая</button>`)}
      ${card('Автосообщения гостям', `<p class="muted small" style="margin-top:8px">Уходят сами — в Telegram, push и в уведомления приложения. В лимит рассылок не входят.</p>
        <div class="list">${AUTO.map(([k, t, when]) => { const m = (S.auto_messages || {})[k] || {}; return `<div class="r tappable" onclick="AdmSet.autoMsg('${k}')">
          <div class="grow">${t}<div class="w">${esc(when)}</div></div><b style="font-size:13px;color:${m.on ? 'var(--ok, #1a8a5a)' : 'var(--muted)'}">${m.on ? 'включено' : 'выключено'}</b></div>`; }).join('')}</div>`, '')}
      ${card('Челленджи', `<div class="list">${CH.length ? CH.map(ch => { const [st, color] = status(ch); return `<div class="r tappable" onclick="AdmSet.challenge(${ch.id})">
          <div class="grow">${esc(ch.emoji)} ${esc(ch.title)}<div class="w">${day(ch.starts_on)} — ${day(ch.ends_on)} · выполнили ${fmt(ch.completed)} ·
          награда: ${esc(ch.reward_label)}</div></div><b style="color:${color};font-size:13px">${st}</b></div>`; }).join('')
          : '<p class="muted small">Челленджей пока нет — клиенты не видят этот раздел.</p>'}</div>`, `<button class="chipbtn" onclick="AdmSet.challenge()">+ Новый</button>`)}
      ${card('Акции (объявления)', `<div class="list">${S.promos.length ? S.promos.map((p, i) => `<div class="r tappable" onclick="AdmSet.promo(${i})">
          <div class="grow">${esc(p.emoji)} ${esc(p.title)}<div class="w">${esc(p.text)}</div></div><div class="go">›</div></div>`).join('')
          : '<p class="muted small">Нет объявлений. Неделя дня рождения показывается клиентам автоматически.</p>'}</div>
          <p class="muted small" style="margin-top:6px">Только текст на главном экране — бонусы по нему не начисляются.</p>`, `<button class="chipbtn" onclick="AdmSet.promo(-1)">+ Новая</button>`)}
      ${card('Меню', `<p class="muted small" style="margin-top:8px">${S.menu ? 'Меню редактируется здесь.' : 'Сейчас показывается меню из приложения. После первого сохранения оно будет храниться здесь.'}</p>
          <div style="display:flex;gap:8px;margin-top:10px"><button class="btn ghost" style="margin:0" onclick="AdmSet.menu('wd')">WeDrink</button>
          <button class="btn ghost" style="margin:0" onclick="AdmSet.menu('db')">DearBox</button></div>
          ${S.menu ? `<button class="chipbtn" style="margin-top:10px" onclick="AdmSet.fillPhotos()">Подставить фото и описания из приложения</button>
          <p class="muted small" style="margin-top:6px">Позициям без фото или описания — из приложения, по тому же названию (DearBox — с dearbox.kz). Ваши фото и описания не меняются.</p>
          <button class="chipbtn" style="margin-top:10px" onclick="AdmSet.takeMenu()">Взять всё меню из приложения</button>
          <p class="muted small" style="margin-top:6px">Заменяет меню здесь на меню из приложения целиком (сейчас — по PDF-меню 14.12.2026): названия, цены, фото, разделы.</p>` : ''}`, '')}
      ${card('Ссылки и QR для приглашений', '<p class="muted small" style="margin-top:8px">Своя ссылка и плакат с QR для каждой точки и канала (Instagram, касса, столы). Откуда пришли гости — «Сводка» → «Источники».</p>', `<button class="chipbtn" onclick="AdmQR.open()">Создать</button>`)}
      ${card('Касса Paloma', palomaBody(), '')}
      ${card('Сотрудники', `<p class="muted small" style="margin-top:8px">У каждого свой логин и пароль: в журнале видно, кто что сделал.
          Кассир — только касса. Администратор — всё, как владелец.</p>
          <div class="list">${STAFF.length ? STAFF.map(u => `<div class="r tappable" onclick="AdmSet.staff(${u.id})"><div class="grow">${esc(u.name)} <span class="muted small">· ${esc(u.login)}</span>
            <div class="w">${u.role === 'admin' ? 'администратор' : 'кассир'}${u.active ? '' : ' · <b style="color:var(--bad)">выключен</b>'}${u.last_login_at ? ' · входил ' + Staff.when(u.last_login_at) : ' · ещё не входил'}${u.invite_until && u.active ? ' · ссылка до ' + untilDay(u.invite_until) : ''}</div></div><div class="go">›</div></div>`).join('')
            : '<p class="muted small">Пока никого: кассиры входят общим ключом кассы.</p>'}</div>`, `<button class="chipbtn" onclick="AdmSet.staff(0)">+ Добавить</button>`)}
      ${card('Ручной ввод покупок', `<p class="muted small" style="margin-top:8px">${S.manual_purchases === false
          ? 'Выключен: кассиры проводят покупки только через чек Paloma. Администраторы и владелец могут вводить вручную.'
          : 'Включён: кассир может вписать номер чека и сумму сам. Выключите, когда покупки пойдут через Paloma, — так никто не проведёт выдуманную покупку.'}
          Выключенный ручной ввод — строгий режим: чек Paloma кассир привязывает только по QR из приложения клиента, не по номеру телефона (иначе чужой чек можно отдать знакомому).</p>`,
          `<button class="chipbtn" onclick="AdmSet.manual(${S.manual_purchases === false})">${S.manual_purchases === false ? 'Включить' : 'Выключить'}</button>`)}
      ${card('Журнал действий', '<p class="muted small" style="margin-top:8px">Кто и когда начислял, делал возвраты, выдавал подарки и менял настройки.</p>', `<button class="chipbtn" onclick="AdmSet.log()">Открыть</button>`)}
      <div style="height:10px"></div>`);
  }
  const ACTIONS = { purchase: '🧾 Покупка', refund: '↩️ Возврат', gift_redeem: '🎁 Выдан подарок', chat_reply: '💬 Ответ клиенту',
    settings: '⚙️ Настройки', challenge_create: '🏆 Новый челлендж', challenge_update: '🏆 Изменён челлендж',
    challenge_delete: '🏆 Удалён челлендж', manual_bonus: '✍️ Бонусы вручную', birthday: '🎂 Исправлена дата рождения', paloma_connect: '🔌 Paloma подключена',
    paloma_disconnect: '🔌 Paloma отключена', paloma_locations: '🔌 Бренды точек Paloma', paloma_link: '🧾 Чек Paloma привязан',
    staff_login: '🔑 Вход сотрудника', staff_create: '👤 Новый сотрудник', staff_update: '👤 Изменён сотрудник',
    staff_invite: '🔗 Ссылка входа сотруднику', staff_invite_revoke: '🔗 Ссылка входа отменена', staff_delete: '🗑 Сотрудник удалён' };
  function logLine(r) {
    const d = r.details || {}, who = r.actor ? esc(r.actor) : r.role === 'owner' ? 'владелец' : r.role === 'paloma' ? 'Paloma' : 'касса';
    const what = r.action === 'purchase' ? `чек ${esc(d.check)} · ${fmt(d.total)} ₸${d.bonus_used ? ' · −' + fmt(d.bonus_used) + ' б.' : ''} · +${fmt(d.cashback)} б.`
      : r.action === 'refund' ? `чек ${esc(d.check)} · ${fmt(d.total)} ₸`
      : r.action === 'gift_redeem' ? esc(d.title)
      : r.action === 'paloma_link' ? `чек ${esc(d.number || d.order)}${d.bonus ? ' · −' + fmt(d.bonus) + ' б.' : ''}`
      : r.action === 'manual_bonus' ? `${d.amount > 0 ? '+' : ''}${fmt(d.amount)} · ${esc(d.reason)}`
      : r.action === 'settings' ? esc((d.keys || []).join(', '))
      : r.action === 'staff_invite' || r.action === 'staff_invite_revoke' || r.action === 'staff_delete' ? esc(d.login) + (d.password ? ' · новый пароль' : '')
      : r.action === 'staff_login' ? (d.how ? 'по ссылке' : '')
      : r.action === 'staff_create' || r.action === 'staff_update' ? esc(d.login) + (d.active === false ? ' · выключен' : d.active ? ' · включён' : '') + (d.password ? ' · новый пароль' : '')
      : esc(d.title || '');
    return `<div class="r"><div class="grow">${ACTIONS[r.action] || esc(r.action)}<div class="w">${Staff.when(r.at)} · ${who}${what ? ' · ' + what : ''}</div></div></div>`;
  }

  window.AdmSettings = {
    async render(sh) { shell = sh; await load(); view(); },
    // Ручное начисление/списание из карточки клиента
    bonus(phone, name) {
      modal(`<h3>Бонусы клиенту</h3><p>${esc(decodeURIComponent(name))}</p>
        ${lbl('Сколько бонусов (минус — списать)')}${inp('bAmt', '', 'number', 'placeholder="например, 300 или -200"')}
        ${lbl('Причина — клиент увидит её в истории и в Telegram')}${inp('bWhy', '', 'text', 'maxlength="200" placeholder="например, извинение за ожидание"')}
        ${err()}${saveBtn(`AdmSet.saveBonus('${phone}')`)}`);
    },
  };

  // Бонусы подарка уровня; в старых настройках поля нет — «1 000 бонусов» в названии (как на сервере, svc.gift_bonus)
  function giftBonus(g) {
    if (g.bonus != null) return +g.bonus || 0;
    const m = /^\s*\+?\s*([\d\s]+)\s*бонус/i.exec(g.title || '');
    return m ? +m[1].replace(/\D/g, '') || 0 : 0;
  }

  window.AdmSet = {
    // std — стандартные уровни клуба с сервера (кнопка «Заполнить по стандарту»): подставляются в форму, сохраняет владелец
    levels(std) {
      const L = std ? std.levels : S.levels, T = (std ? std.level_term : S.level_term) || {};
      modal(`<h3>Уровни и кэшбэк</h3><p>Ровно 5 уровней. Порог — сумма покупок клиента за последние 12 месяцев. Новый уровень держится год:
        если за год клиент сделал нужное число покупок — продлевается ещё на год, иначе опускается на один уровень.
        Без своей картинки показывается встроенный значок уровня; значок-эмодзи нужен для сообщений в Telegram и push.</p>
        <button class="btn ghost sm" style="margin-top:8px" onclick="AdmSet.fillStandard()">Заполнить по стандарту клуба</button>
        <p class="muted small" style="margin:6px 0 0">${std ? 'Подставлено: Bronze / Silver / Gold / Platinum / Legend, 4–8%, подарки в DearBox. Проверьте и нажмите «Сохранить».'
          : 'Bronze 4% · Silver 5% · Gold 6% · Platinum 7% · Legend 8%, пороги 0 / 5 000 / 30 000 / 70 000 / 150 000 ₸, подарки в DearBox, продление — 10 покупок. Сохраняется только после «Сохранить».'}</p>
        ${lbl('Покупок за год для продления уровня')}${inp('lRV', T.renew_visits || 10, 'number', 'min="1" max="365"')}
        ${L.map((l, i) => `<div class="card" style="margin-top:10px;padding:12px">
          <b>Уровень ${l.n}</b>${lbl('Картинка уровня (необязательно)')}${imgField('lI' + i, l.image, 'img/levels/' + l.n + '.webp')}
          <div class="grid2" style="grid-template-columns:1fr 110px">${'<div>' + lbl('Название уровня') + inp('lN' + i, l.name) + '</div><div>' + lbl('Значок в сообщениях') + inp('lE' + i, l.e) + '</div>'}
          ${'<div>' + lbl('Порог, ₸') + inp('lF' + i, l.from, 'number', i === 0 ? 'disabled' : '') + '</div><div>' + lbl('Кэшбэк, %') + inp('lC' + i, l.cb, 'number') + '</div>'}</div>
          ${lbl('Подарок уровня')}${inp('lG' + i, l.gift.title)}
          ${lbl('Описание подарка (необязательно)')}<textarea class="mini" id="lGD${i}" maxlength="200" rows="2">${esc(l.gift.description || '')}</textarea>
          <div class="grid2"><div>${lbl('Где выдают')}<select class="mini" id="lB${i}">${['WeDrink', 'DearBox', 'WeDrink и DearBox'].map(b =>
            `<option ${b === giftWhere(l.gift.brand) ? 'selected' : ''}>${b}</option>`).join('')}</select></div><div>${lbl('Эмодзи подарка')}${inp('lGE' + i, l.gift.e)}</div></div>
          <div class="grid2"><div>${lbl('Действует, дней')}${inp('lGV' + i, l.gift.valid_days || 30, 'number')}</div>
            <div>${lbl('Или бонусы на баланс')}${inp('lGB' + i, giftBonus(l.gift) || '', 'number', 'placeholder="0"')}</div></div>
          <p class="muted small" style="margin:4px 0 0">Бонусы больше 0 — сразу зачисляются, когда гость открывает новый уровень, на кассе выдавать нечего.</p>
          <label class="small" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="lGS${i}" ${l.gift.surprise ? 'checked' : ''}>
            Подарок-сюрприз: клиент не видит, что внутри, пока не откроет новый уровень</label>
          ${lbl('Картинка подарка (необязательно)')}${imgField('lGI' + i, l.gift.image, '', 56)}</div>`).join('')}
        ${err()}${saveBtn('AdmSet.saveLevels()')}`);
    },
    async fillStandard() {
      try { AdmSet.levels(await api('/admin/settings/defaults')); toast('Подставлено — проверьте и нажмите «Сохранить»'); }
      catch (e) { toast(e.message); }
    },
    async saveLevels() {
      const levels = S.levels.map((l, i) => ({ n: i + 1, name: val('lN' + i), e: val('lE' + i), from: i === 0 ? 0 : num('lF' + i), cb: num('lC' + i),
        image: val('lI' + i),
        gift: { title: val('lG' + i), brand: val('lB' + i), e: val('lGE' + i), description: val('lGD' + i),
          image: val('lGI' + i), valid_days: num('lGV' + i) || 30, bonus: num('lGB' + i) || 0, surprise: $('#lGS' + i).checked } }));
      await save({ levels, level_term: Object.assign({}, S.level_term, { renew_visits: num('lRV') }) });
    },
    bonuses() {
      // Бонуса за заполненный профиль больше нет (чек-лист владельца): приветственные — только при регистрации, в DearBox
      modal(`<h3>Бонусы</h3>${lbl('Приветственные бонусы — при регистрации, тратятся только в DearBox')}${inp('wB', S.welcome_bonus, 'number')}
        <p class="muted small" style="margin:4px 0 0">Клиент видит их как «подарок на первый напиток в DearBox». Отдельного бонуса за профиль нет.</p>
        ${lbl('Пригласившему — после первой покупки друга (другу отдельного бонуса нет)')}${inp('rB', S.referral_bonus, 'number')}
        ${lbl('Бонусами можно оплатить не больше, % чека')}${inp('mB', S.max_bonus_percent ?? 50, 'number')}${err()}${saveBtn('AdmSet.saveBonuses()')}`);
    },
    async saveBonuses() { await save({ welcome_bonus: num('wB'), welcome_mode: 'register', referral_bonus: num('rB'), max_bonus_percent: num('mB') }); },
    brands() {
      const b = S.brands || {};
      modal(`<h3>Бренды</h3><p>Название видят гости и кассиры. Отключённый бренд прячется в приложении и на кассе, покупки в нём не принимаются. Добавить новый бренд можно будет в версии для других сетей.</p>
        ${['wd', 'db'].map(k => `${lbl(k === 'wd' ? 'Бренд 1 (бирюзовый)' : 'Бренд 2 (синий)')}
          <div style="display:flex;gap:10px;align-items:center">${inp('bN' + k, (b[k] || {}).name || '', 'text', 'maxlength="30"')}
          <button class="switch ${(b[k] || {}).on !== false ? 'on' : ''}" id="bO${k}" onclick="this.classList.toggle('on')" aria-label="Работает"></button></div>`).join('')}
        ${err()}${saveBtn('AdmSet.saveBrands()')}`);
    },
    async saveBrands() {
      await save({ brands: Object.fromEntries(['wd', 'db'].map(k => [k, { name: val('bN' + k), on: $('#bO' + k).classList.contains('on') }])) });
    },
    point(i) {
      const p = i == null ? { name: '', brand: 'wd', about: '', address: '', phone: '', instagram: '', gis: '', paloma: '' } : S.points[i];
      const locs = ((PAL && PAL.connections) || []).flatMap(c => (c.locations || []).map(l => [l.key, `${c.account || c.account_id} · ${l.name}`]));
      const opt = (v, t, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`;
      modal(`<h3>${i == null ? 'Новая точка' : esc(p.name)}</h3>
        ${lbl('Название')}${inp('ptN', p.name, 'text', 'maxlength="60"')}
        ${lbl('Бренд')}<select class="mini" id="ptB">${['wd', 'db'].map(k => opt(k, ((S.brands || {})[k] || {}).name || k, p.brand)).join('')}</select>
        ${lbl('Что здесь (необязательно)')}${inp('ptA', p.about, 'text', 'maxlength="80" placeholder="Bubble tea, мороженое"')}
        ${lbl('Адрес')}${inp('ptD', p.address, 'text', 'maxlength="160"')}
        ${lbl('Телефон')}${inp('ptP', p.phone, 'tel', 'maxlength="30"')}
        ${lbl('Instagram — имя аккаунта')}${inp('ptI', p.instagram, 'text', 'maxlength="60" placeholder="wedrink.rio.kokshe"')}
        ${lbl('Ссылка 2ГИС (необязательно)')}${inp('ptG', p.gis, 'url', 'maxlength="300" placeholder="https://2gis.kz/…"')}
        ${lbl('Точка кассы Paloma')}<select class="mini" id="ptK">${opt('', 'не привязана', p.paloma)}${locs.map(([v, t]) => opt(v, t, p.paloma)).join('')}</select>
        ${err()}${saveBtn(`AdmSet.savePoint(${i == null ? 'null' : i})`)}
        ${i == null ? '' : `<button class="btn ghost" style="color:var(--bad)" onclick="AdmSet.delPoint(${i})">Удалить точку</button>`}`);
    },
    async savePoint(i) {
      const p = { name: val('ptN'), brand: $('#ptB').value, about: val('ptA'), address: val('ptD'), phone: val('ptP'),
        instagram: val('ptI'), gis: val('ptG'), paloma: $('#ptK').value };
      const list = (S.points || []).slice();
      if (i == null) list.push(p); else list[i] = p;
      await save({ points: list });
    },
    async delPoint(i) {
      if (!confirm(`Удалить точку «${S.points[i].name}»?`)) return;
      await save({ points: S.points.filter((_, n) => n !== i) });
    },
    autoMsg(k) {
      const [, t, when, words] = AUTO.find(a => a[0] === k), m = (S.auto_messages || {})[k] || { on: true, text: '' };
      modal(`<h3>${t}</h3><p>${esc(when)}</p>
        <div class="r" style="display:flex;justify-content:space-between;align-items:center;margin-top:14px"><b>Включено</b>
          <button class="switch ${m.on ? 'on' : ''}" id="amOn" onclick="this.classList.toggle('on')"></button></div>
        ${lbl('Текст сообщения')}<textarea class="mini" id="amT" maxlength="500" rows="5">${esc(m.text)}</textarea>
        <p class="muted small" style="margin:4px 0 0">Можно вставить: {name} — «, Имя» гостя (или ничего, если имени нет)${words ? '; ' + esc(words) : ''}.</p>
        ${err()}${saveBtn(`AdmSet.saveAutoMsg('${k}')`)}`);
    },
    async saveAutoMsg(k) {
      const all = JSON.parse(JSON.stringify(S.auto_messages || {}));
      all[k] = { on: $('#amOn').classList.contains('on'), text: val('amT') };
      await save({ auto_messages: all });
    },
    hundredth() {
      const h = S.hundredth || { enabled: true, every: 100, title: '' };
      modal(`<h3>Каждый N-й участник</h3><p>Считаются клиенты по регистрации (вернувшиеся после удаления аккаунта — нет). Подарок выдаётся только в DearBox. Номер клиенту не показываем — он видит «Вы юбилейный участник клуба!», а вам приходит сообщение.</p>
        <div class="r" style="display:flex;justify-content:space-between;align-items:center;margin-top:14px"><b>Включено</b>
          <button class="switch ${h.enabled ? 'on' : ''}" id="hOn" onclick="this.classList.toggle('on')"></button></div>
        ${lbl('Каждый N-й')}${inp('hN', h.every, 'number', 'min="2"')}${lbl('Подарок')}${inp('hT', h.title, 'text', 'maxlength="60"')}
        ${err()}${saveBtn('AdmSet.saveHundredth()')}`);
    },
    async saveHundredth() { await save({ hundredth: { enabled: $('#hOn').classList.contains('on'), every: num('hN'), title: val('hT') } }); },
    birthday() {
      const b = S.birthday;
      modal(`<h3>Неделя дня рождения</h3><p>Клиенту с днём рождения в профиле кэшбэк повышается автоматически — вместо процента уровня.
        По чек-листу клуба: 10% и 3 дня до и после. Напоминания уходят за 5 дней до начала и в первый день.</p>
        <div class="r" style="display:flex;justify-content:space-between;align-items:center;margin-top:14px"><b>Включено</b>
          <button class="switch ${b.enabled ? 'on' : ''}" id="bdOn" onclick="this.classList.toggle('on')"></button></div>
        <div class="grid2"><div>${lbl('Кэшбэк, %')}${inp('bdC', b.cashback, 'number')}</div><div>${lbl('Дней до и после')}${inp('bdD', b.days, 'number')}</div></div>
        ${err()}${saveBtn('AdmSet.saveBirthday()')}`);
    },
    async saveBirthday() { await save({ birthday: { enabled: $('#bdOn').classList.contains('on'), cashback: num('bdC'), days: num('bdD') } }); },

    promo(i) {
      const p = S.promos[i] || { emoji: '📣', title: '', text: '' };
      modal(`<h3>${i >= 0 ? 'Акция' : 'Новая акция'}</h3>
        <div class="grid2" style="grid-template-columns:80px 1fr"><div>${lbl('Эмодзи')}${inp('pE', p.emoji)}</div><div>${lbl('Название')}${inp('pT', p.title, 'text', 'maxlength="60"')}</div></div>
        ${lbl('Описание')}<textarea class="mini" id="pX" maxlength="240" rows="3">${esc(p.text)}</textarea>
        ${err()}${saveBtn(`AdmSet.savePromo(${i})`)}
        ${i >= 0 ? `<button class="btn ghost" style="color:var(--bad)" onclick="AdmSet.deletePromo(${i})">Удалить</button>` : ''}`);
    },
    async savePromo(i) {
      const promos = S.promos.slice(), item = { emoji: val('pE'), title: val('pT'), text: val('pX') };
      if (i >= 0) promos[i] = item; else promos.push(item);
      await save({ promos });
    },
    async deletePromo(i) { if (!confirm('Удалить акцию?')) return; const promos = S.promos.slice(); promos.splice(i, 1); await save({ promos }); },

    challenge(id) {
      const t = new Date(), iso = d => d.toISOString().slice(0, 10);
      const ch = CH.find(c => c.id === id) || { title: '', emoji: '🔥', description: '', kind: 'visits', brand: '', goal: 3, reward_bonus: 300,
        reward_text: '', starts_on: iso(t), ends_on: iso(new Date(t.getTime() + 7 * 864e5)), color: COLORS[0], active: true };
      modal(`<h3>${id ? 'Челлендж' : 'Новый челлендж'}</h3>
        <p>Сервер сам считает покупки клиента за время челленджа и один раз начисляет награду. Возвраты в прогресс не идут.</p>
        <div class="grid2" style="grid-template-columns:80px 1fr"><div>${lbl('Эмодзи')}${inp('cE', ch.emoji)}</div><div>${lbl('Название')}${inp('cT', ch.title, 'text', 'maxlength="80"')}</div></div>
        ${lbl('Описание для клиента')}<textarea class="mini" id="cD" maxlength="300" rows="2">${esc(ch.description)}</textarea>
        ${lbl('Что нужно сделать')}<select class="mini" id="cK" onchange="AdmSet.kindChanged()">${Object.entries(KINDS).map(([k, t]) => `<option value="${k}" ${k === ch.kind ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <div class="grid2"><div>${lbl('Цель')}${inp('cG', ch.goal, 'number')}</div>
          <div>${lbl('Бренд')}<select class="mini" id="cB">${[['', 'Любой'], ['wd', 'WeDrink'], ['db', 'DearBox']].map(([k, t]) => `<option value="${k}" ${k === ch.brand ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
        <div class="grid2"><div>${lbl('Начало')}${inp('cS', ch.starts_on, 'date')}</div><div>${lbl('Конец (включительно)')}${inp('cF', ch.ends_on, 'date')}</div></div>
        ${lbl('Награда')}<select class="mini" id="cRType" onchange="AdmSet.rewardChanged()">
          ${[['bonus', 'Бонусы'], ['gift', 'Подарок (QR-код для кассы)'], ['boost', 'Повышенный кэшбэк на время']].map(([k, t]) => `<option value="${k}" ${k === (ch.reward_type || 'bonus') ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <div id="rwBonus">${lbl('Сколько бонусов')}${inp('cR', ch.reward_bonus || 300, 'number')}</div>
        <div id="rwGift">${lbl('Какой подарок')}${inp('cRT', ch.reward_text, 'text', 'maxlength="80" placeholder="Топпинг в подарок"')}
          <p class="muted small" style="margin-top:6px">Клиент получит подарок с QR-кодом в «Мои подарки», кассир отсканирует его — подарок отметится выданным.</p></div>
        <div id="rwBoost" class="grid2"><div>${lbl('Кэшбэк, %')}${inp('cBP', ch.boost_percent || 15, 'number')}</div><div>${lbl('На сколько дней')}${inp('cBD', ch.boost_days || 3, 'number')}</div></div>
        ${lbl('Цвет карточки')}<div style="display:flex;gap:8px">${COLORS.map(c => `<button class="colorbtn ${c === ch.color ? 'on' : ''}" style="background:${c}" onclick="AdmSet.pickColor(this)" data-c="${c}"></button>`).join('')}</div>
        <div class="r" style="display:flex;justify-content:space-between;align-items:center;margin-top:14px"><b>Включён</b>
          <button class="switch ${ch.active ? 'on' : ''}" id="cOn" onclick="this.classList.toggle('on')"></button></div>
        ${err()}${saveBtn(`AdmSet.saveChallenge(${id || 0})`)}
        ${id ? `<button class="btn ghost" style="color:var(--bad)" onclick="AdmSet.deleteChallenge(${id})">Удалить</button>` : ''}`);
      AdmSet.kindChanged(true); AdmSet.rewardChanged();
    },
    rewardChanged() {
      const t = val('cRType');
      $('#rwBonus').style.display = t === 'bonus' ? '' : 'none';
      $('#rwGift').style.display = t === 'gift' ? '' : 'none';
      $('#rwBoost').style.display = t === 'boost' ? '' : 'none';
    },
    kindChanged(initial) {
      const both = val('cK') === 'both_brands';
      $('#cB').disabled = $('#cG').disabled = both;
      if (both) { $('#cG').value = 2; $('#cB').value = ''; } else if (!initial && val('cK') === 'spend' && num('cG') < 100) $('#cG').value = 10000;
    },
    pickColor(el) { $$('.colorbtn').forEach(b => b.classList.remove('on')); el.classList.add('on'); },
    async saveChallenge(id) {
      const color = ($('.colorbtn.on') || {}).dataset ? $('.colorbtn.on').dataset.c : COLORS[0];
      const body = { title: val('cT'), emoji: val('cE') || '🔥', description: val('cD'), kind: val('cK'), brand: val('cB'), goal: num('cG'),
        reward_type: val('cRType'), reward_bonus: val('cRType') === 'bonus' ? num('cR') : 0, reward_text: val('cRType') === 'gift' ? val('cRT') : '',
        boost_percent: val('cRType') === 'boost' ? num('cBP') : 0, boost_days: val('cRType') === 'boost' ? num('cBD') : 0,
        starts_on: val('cS'), ends_on: val('cF'), color, active: $('#cOn').classList.contains('on') };
      try { await api(id ? '/admin/challenges/' + id : '/admin/challenges', { method: id ? 'PUT' : 'POST', body }); Staff.close(); toast('Челлендж сохранён'); await AdmSettings.render(shell); }
      catch (e) { showErr(e); }
    },
    async deleteChallenge(id) {
      if (!confirm('Удалить челлендж?')) return;
      try { await api('/admin/challenges/' + id, { method: 'DELETE' }); Staff.close(); toast('Удалено'); await AdmSettings.render(shell); }
      catch (e) { showErr(e); }
    },

    // ---------- Меню ----------
    menu(brand) {
      const menu = S.menu || window.MENU;
      const cats = JSON.parse(JSON.stringify(menu[brand]));
      AdmSet._menu = { brand, base: JSON.parse(JSON.stringify(menu)) };
      modal(`<h3>Меню ${brand === 'wd' ? 'WeDrink' : 'DearBox'}</h3>
        <p>Отметка — короткое слово на карточке: «хит», «новинка» или «нет в наличии» (позиция станет серой).</p>
        <div id="menuEd">${cats.map(catBlock).join('')}</div>
        <button class="btn ghost" style="margin-top:12px" onclick="AdmSet.addCat()">+ Категория</button>
        ${err()}${saveBtn('AdmSet.saveMenu()')}`);
    },
    addCat() { $('#menuEd').insertAdjacentHTML('beforeend', catBlock(['Новая категория', []])); },
    addItem(btn) { btn.insertAdjacentHTML('beforebegin', itemRow(['', '', 0, '🥤', '#F3E3D3', false, '', ''])); },
    async saveMenu() {
      const cats = $$('#menuEd .mcat').map(c => [c.querySelector('.mcatname').value.trim(), [...c.querySelectorAll('.mitem')].map(r => {
        const f = r.querySelectorAll('input');
        // поля по порядку: 0 эмодзи, 1 название, 2 цена, 3 отметка, 4 «от»
        const q = c => r.querySelector(c);
        return [q('.m-n').value.trim(), q('.m-note').value.trim(), Number(q('.m-p').value) || 0, q('.m-e').value.trim() || '🥤',
          r.dataset.bg || '#F3E3D3', q('.m-from').checked, q('.m-photo').value, q('.m-desc').value.trim()];
      }).filter(i => i[0])]).filter(c => c[0]);
      const menu = AdmSet._menu.base; menu[AdmSet._menu.brand] = cats;
      await save({ menu });
    },
    async palConnect(id) {
      try {
        const r = await api('/admin/paloma/connect', { method: 'POST', body: id ? { id } : {} });
        // Экран согласия Paloma — в новой вкладке; после «Разрешить» вернуться сюда и обновить
        window.open(r.url, '_blank', 'noopener');
        toast('Откройте вкладку Paloma и нажмите «Разрешить», затем обновите эту страницу');
      } catch (e) { toast(e.message); }
    },
    async palBrands() {
      try { PAL = await api('/admin/paloma/refresh', { method: 'POST' }); view(); }    // точки — свежие из Paloma
      catch (e) { toast(e.message); return; }
      const live = (PAL.connections || []).filter(c => c.connected);
      if (!live.some(c => c.locations.length)) { toast('В Paloma пока нет точек — создайте заведение в кабинете Paloma'); return; }
      const opt = v => [['', 'не отмечено'], ['wd', 'WeDrink'], ['db', 'DearBox']]
        .map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');
      modal(`<h3>Бренды точек Paloma</h3><p class="muted small">Чеки точки «не отмечено» в клуб не попадают.</p>
        ${live.map(c => (live.length > 1 ? `<p class="small" style="margin:12px 0 0"><b>${esc(c.account || c.account_id)}</b></p>` : '')
          + c.locations.map(l => `${lbl(esc(l.name))}<select class="mini" data-loc="${esc(l.key)}">${opt(l.brand || '')}</select>`).join('')).join('')}
        ${err()}${saveBtn('AdmSet.palSave()')}`);
    },
    async palSave() {
      const brands = {}; $$('[data-loc]').forEach(el => { brands[el.dataset.loc] = el.value; });
      try { PAL = await api('/admin/paloma/locations', { method: 'PUT', body: { brands } }); Staff.close(); toast('Сохранено'); view(); }
      catch (e) { showErr(e); }
    },
    async palSync() {
      toast('Сверяем чеки…');
      try {
        const r = await api('/admin/paloma/sync', { method: 'POST' });
        toast((r.purchase ? `Новых покупок клиентов: ${r.purchase}` : 'Новых чеков клиентов нет')
          + (r.failed ? ` · чеков не обработано: ${r.failed} (повторим при следующей сверке)` : '')
          + (r.errors ? ' · не удалось: ' + r.errors.join('; ') : ''));
        PAL = await api('/admin/paloma'); view();
      } catch (e) { toast(e.message); }
    },
    // Песочница Paloma: открыть тестовый чек вместо кассира, потом закрыть его «как кассир»
    async sbNew() {
      // открытые сейчас чеки точек обоих брендов — чтобы закрыть тот, окно которого случайно закрыли
      const open = [];
      for (const b of ['wd', 'db']) {
        if (!(PAL.locations || []).some(l => l.brand === b)) continue;
        try { (await api('/admin/paloma/open-checks?brand=' + b)).forEach(c => open.push(c)); } catch (e) { /* точка без чеков */ }
      }
      modal(`<h3>🧪 Тестовый чек (песочница)</h3>
        ${open.length ? `<p class="muted small" style="margin-bottom:4px">Открытые чеки — можно закрыть «как кассир»:</p><div class="list">${open.map(c => `
          <div class="r"><div class="grow"><b>Чек ${esc(c.number || c.id)}</b> · ${fmt(c.total)} ₸<div class="w">${esc(c.location || '')}${c.due !== c.total ? ' · к оплате ' + fmt(c.due) + ' ₸' : ''}</div></div>
          <button class="chipbtn" onclick="AdmSet.sbClose('${Staff.arg(c.id)}', ${Number(c.conn) || 0})">Закрыть</button></div>`).join('')}</div>
          <p class="muted small" style="margin:14px 0 0">Или откройте новый:</p>` : ''}
        <p class="muted small">Сервер откроет чек в песочнице Paloma — как будто кассир пробил заказ.</p>
        ${lbl('Бренд')}<select class="mini" id="sbB"><option value="wd">WeDrink</option><option value="db">DearBox</option></select>
        ${lbl('Сумма чека, ₸')}<input class="mini" id="sbA" inputmode="numeric" value="2000">
        ${err()}<button class="btn main" style="margin-top:16px" onclick="AdmSet.sbOpen()">Открыть чек</button>`);
    },
    async sbOpen() {
      const amount = parseInt(($('#sbA').value || '').replace(/\D/g, ''), 10) || 0;
      try {
        const c = await api('/admin/paloma/sandbox/open', { method: 'POST', body: { brand: $('#sbB').value, amount } });
        AdmSet.sbShow(c);
      } catch (e) { showErr(e); }
    },
    sbShow(c) {
      modal(`<h3>Чек ${esc(c.number || c.id)} открыт · ${fmt(c.total)} ₸</h3>
        <p class="muted small">${esc(c.location || '')}</p>
        <ol class="small" style="padding-left:18px;line-height:1.6">
          <li>Откройте страницу кассы, найдите клиента по QR-коду.</li>
          <li>Нажмите «🧾 Выбрать открытый чек», выберите этот чек, при желании спишите бонусы.</li>
          <li>Вернитесь сюда и нажмите «Закрыть чек» — как будто кассир принял оплату.</li></ol>
        ${err()}<button class="btn main" style="margin-top:12px" onclick="AdmSet.sbClose('${Staff.arg(c.id)}', ${Number(c.conn) || 0})">Закрыть чек</button>
        <button class="btn ghost" onclick="Staff.close()">Позже</button>`);
    },
    async sbClose(id, conn) {
      try {
        const r = await api('/admin/paloma/sandbox/close', { method: 'POST', body: { order_id: decodeURIComponent(id), conn: conn || null } });
        const T = { purchase: '✅ Покупка записана, кэшбэк начислен клиенту', no_customer: 'Чек закрыт, но он не привязан к клиенту клуба',
          no_brand: 'Чек закрыт, но у точки не отмечен бренд' };
        Staff.close(); toast(T[r.result] || 'Чек закрыт: ' + r.result);
        PAL = await api('/admin/paloma'); view();
      } catch (e) { showErr(e); }
    },
    async palOff(id) {
      if (!confirm('Отключить этот кабинет Paloma? Его чеки перестанут приходить сами, пока не подключите снова.')) return;
      try { PAL = await api('/admin/paloma/disconnect', { method: 'POST', body: { id } }); toast('Кабинет отключён'); view(); }
      catch (e) { toast(e.message); }
    },
    async palForget(id) {
      if (!confirm('Убрать кабинет из списка? Уже начисленные бонусы и покупки останутся.')) return;
      try { PAL = await api('/admin/paloma/disconnect', { method: 'POST', body: { id, forget: true } }); toast('Убран'); view(); }
      catch (e) { toast(e.message); }
    },
    // Сотрудник: id 0 — новый. Пароль показываем владельцу один раз при сохранении — дальше его знает только сотрудник
    staff(id) {
      const u = STAFF.find(x => x.id === id) || { id: 0, login: '', name: '', role: 'cashier', active: true };
      const sel = `<select class="mini" id="stRole"><option value="cashier"${u.role === 'cashier' ? ' selected' : ''}>Кассир — только касса</option>
        <option value="admin"${u.role === 'admin' ? ' selected' : ''}>Администратор — всё, как владелец</option></select>`;
      modal(`<h3>${u.id ? 'Сотрудник' : 'Новый сотрудник'}</h3>
        ${lbl('Имя — его видно в журнале и на кассе')}${inp('stName', u.name, 'text', 'maxlength="60" placeholder="например, Айгерим"')}
        ${u.id ? `<p class="muted small" style="margin-top:10px">Логин: <b>${esc(u.login)}</b></p>`
          : lbl('Логин — латиницей, без пробелов') + inp('stLogin', '', 'text', 'maxlength="32" autocapitalize="none" placeholder="например, aigerim"')}
        ${lbl('Роль')}${sel}
        ${lbl(u.id ? 'Новый пароль — оставьте пустым, чтобы не менять' : 'Пароль — не меньше 8 символов')}
        <div style="display:flex;gap:8px">${inp('stPass', '', 'text', 'maxlength="128" autocomplete="new-password"')}<button class="chipbtn" onclick="AdmSet.genPass()">Придумать</button></div>
        ${u.id ? `<label style="display:flex;gap:8px;align-items:center;margin-top:14px"><input type="checkbox" id="stActive"${u.active ? ' checked' : ''}> Может входить</label>
          <p class="muted small">Выключите, если сотрудник уволился: его входы сразу закроются. Смена роли или пароля тоже закрывает его входы.</p>` : ''}
        ${err()}${saveBtn(`AdmSet.saveStaff(${u.id})`)}
        ${u.id && u.active ? `<button class="btn ghost" onclick="AdmSet.invite(${u.id}, '', true)">Отправить ссылку и пароль</button>
          ${u.invite_until ? `<button class="btn ghost" style="color:var(--bad)" onclick="AdmSet.revokeInvite(${u.id})">Отменить ссылку (действует до ${untilDay(u.invite_until)})</button>` : ''}
          <p class="muted small" style="margin-top:6px">Готовое сообщение: ссылка (вход без пароля, 90 дней, сколько угодно раз), логин и новый пароль.
            Телефоны, где сотрудник уже вошёл, не выйдут. Новая ссылка отменяет прежнюю.</p>` : ''}
        ${u.id ? `<button class="btn ghost" style="margin-top:14px;color:var(--bad)" onclick="AdmSet.deleteStaff(${u.id})">Удалить сотрудника</button>` : ''}`);
    },
    genPass() {
      const abc = 'abcdefghijkmnpqrstuvwxyz23456789', rnd = new Uint32Array(10); crypto.getRandomValues(rnd);
      $('#stPass').value = Array.from(rnd, n => abc[n % abc.length]).join('');
    },
    async saveStaff(id) {
      const name = val('stName'), password = ($('#stPass') || {}).value || '', role = $('#stRole').value, login = id ? '' : val('stLogin').toLowerCase();
      try {
        if (!name) throw new Error('Впишите имя');
        if (id) {
          const body = { name, role, active: $('#stActive').checked };
          if (password) body.password = password;
          await api('/admin/staff/' + id, { method: 'PUT', body });
        } else {
          id = (await api('/admin/staff', { method: 'POST', body: { login, name, role, password } })).id;
        }
        STAFF = await api('/admin/staff'); Staff.close(); view();
        const u = STAFF.find(x => x.id === id);
        // Новый пароль — сразу готовое сообщение со ссылкой входа, логином и паролем (16.12.2026)
        if (password && u && u.active) await AdmSet.invite(id, password);
        else if (password) modal(`<h3>Передайте сотруднику</h3><p>Логин и пароль для входа на странице ${role === 'admin' ? 'админки' : 'кассы'}.
          Пароль больше нигде не показывается.</p>
          <div class="card" style="margin-top:10px;font-size:18px">Логин: <b>${esc(u ? u.login : login)}</b><br>Пароль: <b class="code">${esc(password)}</b></div>
          <button class="btn main" style="margin-top:16px" onclick="Staff.close()">Готово</button>`);
        else toast('Сохранено');
      } catch (e) { showErr(e); }
    },
    // Одноразовая ссылка входа (24 часа) + логин (+ пароль, если его только что задали) — одним сообщением в WhatsApp
    // или любое приложение. Ссылка ведёт на кассу (кассир) или админку (администратор); токен после # не попадает на сервер сайта.
    // newPassword — сервер придумывает новый пароль для сообщения (из карточки сотрудника пароля мы не знаем)
    async invite(id, password, newPassword) {
      let r;
      try { r = await api(`/admin/staff/${id}/invite`, { method: 'POST', body: { new_password: !!newPassword } }); } catch (e) { showErr(e); return; }
      password = r.password || password;
      const page = new URL(r.role === 'admin' ? 'admin.html' : 'cashier.html', location.href).href, link = page + '#invite=' + r.token;
      SHARE = `Здравствуйте, ${r.name}! Ваш вход в ${r.role === 'admin' ? 'админку' : 'кассу'} Bubble Club.\n\n`
        + `1) Откройте ссылку на телефоне или компьютере, где будете работать, — войдёте сразу, без пароля. `
        + `Сохраните это сообщение: ссылка работает ${r.days} дней, по ней можно входить снова. Никому её не пересылайте:\n${link}\n\n`
        + `2) Значок кассы на экране «Домой» просит войти? Скопируйте ссылку выше (нажмите и держите → «Скопировать») и нажмите там «Вставить».\n\n`
        + `3) Или войдите логином и паролем на ${page}\nЛогин: ${r.login}\n` + (password ? `Пароль: ${password}` : 'Пароль — спросите у администратора');
      modal(`<h3>Отправьте сотруднику</h3>
        <p>Ссылка входа для <b>${esc(r.name)}</b> — многоразовая, действует до ${untilDay(r.until)}.${password ? ' Пароль больше нигде не показывается.' : ' Прежняя ссылка больше не работает.'}</p>
        <div class="card" style="margin-top:10px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px">${esc(SHARE)}</div>
        <a class="btn wa" style="margin-top:14px;text-decoration:none" href="https://wa.me/?text=${encodeURIComponent(SHARE)}" target="_blank" rel="noopener">Отправить в WhatsApp</a>
        ${navigator.share ? '<button class="btn ghost" onclick="AdmSet.shareMore()">Отправить в Telegram или другое приложение</button>' : ''}
        <button class="btn ghost" onclick="AdmSet.copyShare()">Скопировать текст</button>
        <button class="btn main" style="margin-top:14px" onclick="Staff.close()">Готово</button>`);
    },
    shareMore() { navigator.share({ text: SHARE }).catch(() => {}); },
    async deleteStaff(id) {
      const u = STAFF.find(x => x.id === id);
      if (!confirm(`Удалить сотрудника ${u ? u.name + ' (' + u.login + ')' : ''} совсем? Он сразу выйдет на всех телефонах, ссылка перестанет работать, из списка он пропадёт. В журнале его действия останутся.`)) return;
      try { await api('/admin/staff/' + id, { method: 'DELETE' }); STAFF = await api('/admin/staff'); Staff.close(); view(); toast('Сотрудник удалён'); }
      catch (e) { showErr(e); }
    },
    async revokeInvite(id) {
      if (!confirm('Отменить ссылку входа? По ней больше нельзя будет войти. Телефоны, где сотрудник уже вошёл, продолжат работать.')) return;
      try { await api(`/admin/staff/${id}/invite`, { method: 'DELETE' }); STAFF = await api('/admin/staff'); Staff.close(); view(); toast('Ссылка отменена'); }
      catch (e) { showErr(e); }
    },
    async copyShare() {
      try { await navigator.clipboard.writeText(SHARE); toast('Скопировано — вставьте в сообщение сотруднику'); }
      catch (e) { toast('Не удалось скопировать — выделите текст вручную'); }
    },
    async manual(on) {
      if (!on && !confirm('Выключить ручной ввод покупок? Кассиры смогут проводить покупки только через чек Paloma.')) return;
      await save({ manual_purchases: on });
    },
    async log() {
      try {
        const rows = await api('/admin/log?limit=300');
        modal(`<h3>Журнал действий</h3><div class="list">${rows.length ? rows.map(logLine).join('') : '<p>Пока пусто.</p>'}</div>
          <button class="btn ghost" style="margin-top:12px" onclick="Staff.close()">Закрыть</button>`);
      } catch (e) { toast(e.message); }
    },
    async upload(hidId) {
      try {
        const data = await pickImage(hidId.startsWith('mPh') ? 600 : 700);
        toast('Загружаем…');
        const r = await api('/admin/upload', { method: 'POST', body: { data } });
        $('#' + hidId).value = r.url;
        const p = $('#' + hidId + 'P'); p.src = Staff.media(r.url); p.style.visibility = '';
        toast('Картинка загружена — не забудьте «Сохранить»');
      } catch (e) { toast(e.message); }
    },
    clearImg(hidId, fallback) {
      $('#' + hidId).value = '';
      const p = $('#' + hidId + 'P'); if (fallback) p.src = fallback; else p.style.visibility = 'hidden';
    },
    async saveBonus(phone) {
      try {
        const r = await api(`/admin/customers/${phone}/bonus`, { method: 'POST', body: { amount: num('bAmt'), reason: val('bWhy') } });
        Staff.close(); toast('Готово. Баланс клиента: ' + fmt(r.balance));
      } catch (e) { showErr(e); }
    },
  };

  function catBlock([name, items]) {
    return `<div class="card mcat" style="margin-top:10px;padding:12px">
      <div style="display:flex;gap:8px"><input class="mini mcatname" value="${esc(name)}" style="font-weight:800">
        <button class="chipbtn" onclick="if(confirm('Удалить категорию со всеми позициями?'))this.closest('.mcat').remove()">✕</button></div>
      ${items.map(itemRow).join('')}<button class="chipbtn" style="margin-top:8px" onclick="AdmSet.addItem(this)">+ Позиция</button></div>`;
  }
  let photoSeq = 0;
  function itemRow(i) {
    const id = 'mPh' + (photoSeq++);
    return `<div class="mitem" data-bg="${esc(i[4])}" style="display:grid;grid-template-columns:44px 1fr 84px 30px;gap:6px;margin-top:10px;padding-top:10px;border-top:1px solid var(--line);align-items:center">
      <input class="mini m-e" value="${esc(i[3])}" style="text-align:center;padding:10px 4px" title="Эмодзи (если нет фото)">
      <input class="mini m-n" value="${esc(i[0])}" placeholder="Название">
      <input class="mini m-p" type="number" value="${i[2]}" placeholder="Цена">
      <button class="chipbtn" style="padding:6px" onclick="this.closest('.mitem').remove()">✕</button>
      <span></span><input class="mini m-note" value="${esc(i[1])}" placeholder="Отметка (хит, новинка…)" style="font-size:13px">
      <label class="small muted" style="display:flex;gap:4px;align-items:center;grid-column:span 2"><input class="m-from" type="checkbox" ${i[5] ? 'checked' : ''}> цена «от»</label>
      <span></span><input class="mini m-desc" value="${esc(i[7] || '')}" maxlength="200" placeholder="Описание (необязательно)" style="font-size:13px;grid-column:span 3">
      <div style="grid-column:2 / span 3"><input type="hidden" class="m-photo" id="${id}" value="${esc(i[6] || '')}">
        <div style="display:flex;align-items:center;gap:8px"><img id="${id}P" src="${esc(Staff.media(i[6]))}" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:10px;${i[6] ? '' : 'visibility:hidden'}">
        <button class="chipbtn" onclick="AdmSet.upload('${id}')">📷 Фото</button><button class="chipbtn" onclick="AdmSet.clearImg('${id}','')">Убрать</button></div></div></div>`;
  }
  // Порядок полей в itemRow: эмодзи, название, цена, (кнопка), отметка, «от» — saveMenu читает их по номерам
  // Фото и описания позиций из встроенного меню приложения (js/data.js, img/menu/…) — только в пустые поля, по совпадению названия
  window.AdmSet.fillPhotos = async () => {
    const built = {};
    for (const b of Object.keys(window.MENU || {})) for (const [, items] of window.MENU[b]) for (const it of items) built[b + '|' + it[0]] = it;
    const menu = JSON.parse(JSON.stringify(S.menu)); let ph = 0, ds = 0;
    for (const b of Object.keys(menu)) for (const [, items] of menu[b]) for (const it of items) {
      const src = built[b + '|' + it[0]]; if (!src) continue;
      while (it.length < 8) it.push('');
      if (src[6] && !it[6]) { it[6] = src[6]; ph++; }
      if (src[7] && !it[7]) { it[7] = src[7]; ds++; }
    }
    if (!ph && !ds) { toast('Нечего подставлять — у позиций с совпадающим названием фото и описания уже есть'); return; }
    if (!confirm(`Подставить фото (${ph}) и описания (${ds}) и сохранить меню?`)) return;
    await save({ menu });
  };
  // Меню из приложения (js/data.js) целиком вместо сохранённого здесь — после обновления меню в приложении
  window.AdmSet.takeMenu = async () => {
    const m = window.MENU || {}, count = b => (m[b] || []).reduce((n, [, items]) => n + items.length, 0);
    if (!confirm(`Заменить меню на меню из приложения: WeDrink — ${count('wd')}, DearBox — ${count('db')} позиций? Ваши правки меню здесь (цены, фото, описания) пропадут.`)) return;
    await save({ menu: JSON.parse(JSON.stringify(m)) });
  };
  async function save(changes) {
    try { S = await api('/admin/settings', { method: 'PUT', body: changes }); Staff.close(); toast('Сохранено'); view(); }
    catch (e) { showErr(e); }
  }
})();
