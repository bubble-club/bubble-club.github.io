/* Админка владельца: сводка, клиенты, «Написать клубу», покупки и возвраты. */
(function () {
  'use strict';
  const { api, fmt, esc, when, toast, modal, store, pl, bonusov } = Staff;
  const $ = s => document.querySelector(s);
  const app = $('#app');
  let tab = store.get('club:admintab') || 'stats';

  if (Staff.invite('Админка клуба', 'owner')) return;          // ссылка входа от владельца (#invite=…)
  if (!Staff.key() || Staff.role() !== 'owner') { app.innerHTML = Staff.loginView('Админка клуба', 'owner'); return; }

  const TABS = [['stats', 'chart', 'Сводка'], ['customers', 'profile.png', 'Клиенты'], ['chats', 'chat', 'Сообщения'], ['purchases', 'history.png', 'Покупки'], ['settings', 'settings', 'Настройки']];

  function shell(body) {
    app.className = 'app with-nav';
    app.innerHTML = `
      <div class="bar"><h1 style="padding-left:8px">${TABS.find(t => t[0] === tab)[2]}</h1>
        <button class="icon-btn" onclick="Adm.open('${tab}')" title="Обновить" aria-label="Обновить">${Staff.ic('refresh')}</button>
        <button class="icon-btn" onclick="Staff.logout()" title="Выйти" aria-label="Выйти">${Staff.ic('logout')}</button></div>
      <div class="pad" id="body">${body}</div>
      ${Staff.tabbar(TABS, tab, 'Adm.open')}`;
  }
  const loading = () => shell('<div class="empty">Загружаем…</div>');
  const fail = e => shell(`<div class="empty">${esc(e.message)}</div>`);

  // ---------- Сводка: аналитика владельца (ТЗ 15.2) ----------
  // Переписана 17.12.2026 по просьбе владельца («непонятная сводка, что-то в процентах»): вместо процентов — штуки, тенге,
  // «каждый N-й гость» и «₸ с каждых 100 ₸»; у каждой цифры — одна фраза, что она значит. Сервер (analytics.py) тот же.
  let period = +store.get('club:adminperiod') || 30;
  let A = null;                                   // последний ответ /admin/analytics — для окон подробностей
  const PERIODS = [[7, '7 дней', 'за 7 дней'], [30, '30 дней', 'за 30 дней'], [90, '90 дней', 'за 90 дней'], [365, 'Год', 'за год']];
  const tg = n => fmt(n) + ' ₸';
  const num = v => (v || 0).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
  const plural = (n, one, few, many) => { n = Math.abs(n) % 100; const k = n % 10; return n > 10 && n < 20 ? many : k === 1 ? one : k >= 2 && k <= 4 ? few : many; };
  const gostey = n => plural(n, 'гость', 'гостя', 'гостей');
  const chekov = n => plural(n, 'чек', 'чека', 'чеков');
  const eachNth = (part, whole) => part && whole ? Math.max(1, Math.round(whole / part)) : null;    // 12 из 300 → «каждый 25-й»
  const signed = (v, unit = ' ₸') => `<span style="color:${v >= 0 ? 'var(--ok, #1a8a5a)' : 'var(--bad)'}">${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v))}${unit}</span>`;
  // «0,4 ₸ с каждых 100 ₸ …»; меньше 0,1 — не показываем (выходило «0 ₸ с каждых 100 ₸»)
  const per100 = (v, tail) => v >= 0.1 ? `${num(v)} ₸ с каждых 100 ₸ ${tail}` : '';
  const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  const monthName = ym => MONTHS[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);           // 2026-11 → ноябрь 2026
  const monthDay = d => d.slice(8, 10) + '.' + d.slice(5, 7);
  const day = d => d.length === 7 ? monthName(d) : d.slice(8, 10) + '.' + d.slice(5, 7);  // 2026-11-28 → 28.11
  const row = (label, value, note) => `<div class="r"><div class="grow">${label}${note ? `<div class="w">${note}</div>` : ''}</div><b>${value}</b></div>`;
  const link = (key, label, value, note) => `<div class="r tappable" onclick="Adm.detail('${key}')"><div class="grow">${label}${note ? `<div class="w">${note}</div>` : ''}</div>${value !== '' ? `<b>${value}</b>` : ''}<div class="go">›</div></div>`;
  const bar = (label, value, max, color, right) => `<div style="margin:10px 0">
      <div style="display:flex;justify-content:space-between;font-size:14px"><span>${label}</span><b>${right}</b></div>
      <div style="height:10px;border-radius:6px;background:var(--line);margin-top:5px;overflow:hidden">
        <i style="display:block;height:100%;width:${max ? Math.max(2, value * 100 / max) : 0}%;background:${color};border-radius:6px"></i></div></div>`;
  // Столбики по дням (или месяцам за год) — без библиотек
  function chart(points, key, color) {
    if (!points.length) return '';
    const max = Math.max(1, ...points.map(p => p[key]));
    const w = 100 / points.length;
    return `<svg viewBox="0 0 100 40" preserveAspectRatio="none" style="width:100%;height:90px;display:block">
      ${points.map((p, i) => `<rect x="${i * w + w * 0.15}" y="${40 - p[key] * 38 / max}" width="${w * 0.7}" height="${p[key] * 38 / max}" fill="${color}"><title>${day(p.date)}: ${fmt(p[key])}</title></rect>`).join('')}
    </svg><div class="muted small" style="display:flex;justify-content:space-between"><span>${day(points[0].date)}</span><span>${day(points[points.length - 1].date)}</span></div>`;
  }

  // «Этот месяц» — с 1-го числа по сегодня (решение владельца 14.12.2026)
  const MONTHS_G = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  // '1–15 декабря' (или '28 ноября – 3 декабря'): за какие дни цифры
  const span = (a, b) => a.slice(5, 7) === b.slice(5, 7) ? `${+a.slice(8)}–${+b.slice(8)} ${MONTHS_G[+a.slice(5, 7) - 1]}` : `${+a.slice(8)} ${MONTHS_G[+a.slice(5, 7) - 1]} – ${+b.slice(8)} ${MONTHS_G[+b.slice(5, 7) - 1]}`;
  const SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const shortSpan = (a, b) => `${+a.slice(8)}–${+b.slice(8)} ${SHORT[+b.slice(5, 7) - 1]}`;
  // Выручка точек: этот месяц и те же дни прошлого месяца, разница — в тенге (не в процентах)
  function revenueTable(d) {
    const pts = d.points;
    if (pts.every(p => p.revenue == null)) return `<div class="card" style="margin-top:10px"><b>Выручка точек</b>
      <p class="muted small" style="margin-top:6px">${d.has_sales ? 'В отчёте Paloma пока нет продаж за этот месяц.' : 'Подключите отчёты Paloma: «Настройки» → «Касса Paloma» → «Подключить заново».'}</p></div>`;
    const cur = shortSpan(d.from, d.sales_to || d.to), prev = shortSpan(...d.compare.prev_month);
    const money = v => v == null ? '—' : fmt(v);             // в ячейках без «₸» — иначе на телефоне не влезает
    const td = (v, extra = '') => `<td style="text-align:right;white-space:nowrap;padding:7px 0 7px 6px;${extra}">${v}</td>`;
    const line = p => `<tr style="border-top:1px solid var(--line)"><td style="padding:7px 0;font-weight:600">${esc(p.title)}</td>
      ${td(money(p.revenue), 'font-weight:700')}${td(p.prev_ready ? money(p.prev_revenue) : '<span class="muted">загружается</span>')}${td(p.prev_ready && p.revenue != null ? signed(p.revenue - p.prev_revenue, '') : '—')}</tr>`;
    const all = pts.every(p => p.revenue != null), ready = pts.every(p => p.prev_ready);
    const tCur = pts.reduce((x, p) => x + (p.revenue || 0), 0), tPrev = pts.reduce((x, p) => x + (p.prev_revenue || 0), 0);
    const total = all && pts.length > 1 ? `<tr style="border-top:2px solid var(--line)"><td style="padding:7px 0;font-weight:700">Всего</td>
      ${td(money(tCur), 'font-weight:800')}${td(ready ? money(tPrev) : '…')}${td(ready ? signed(tCur - tPrev, '') : '—')}</tr>` : '';
    return `<div class="card" style="margin-top:10px"><b>Выручка точек</b>
      <div class="muted small" style="margin-top:2px">в тенге · все продажи по кассе Paloma — и гостей клуба, и остальных</div>
      <table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:13.5px">
        <tr class="muted small"><td></td>${td(cur)}${td(prev)}${td('Разница')}</tr>
        ${pts.map(line).join('')}${total}</table>
      <p class="muted small" style="margin-top:8px">«Разница» — на сколько тенге больше (+) или меньше (−), чем за те же дни прошлого месяца.
        ${ready ? '' : 'Прошлый месяц ещё загружается из Paloma — сравнение появится в течение часа.'}</p></div>`;
  }
  function dailyBlock(d) {
    if (!d) return '';
    const pts = d.points, c = d.cost, r = d.returned;
    const share = p => {
      if (p.orders == null) return 'отчёт Paloma за этот месяц ещё не пришёл';
      const n = eachNth(p.club_checks, p.orders);
      return `из ${fmt(p.orders)} ${chekov(p.orders)} точки${n ? ` — примерно каждый ${fmt(n)}-й гость` : ''}`;
    };
    const cost = per100(c.share != null ? c.share : c.share_club, c.share != null ? 'выручки' : 'покупок гостей клуба');
    return `<h2 style="margin-top:4px">Этот месяц</h2><p class="muted small" style="margin:0 4px">${span(d.from, d.to)} — с 1-го числа по сегодня.</p>
      ${revenueTable(d)}
      <div class="card list" style="margin-top:10px">
        ${pts.map(p => row(`Показали QR клуба в ${esc(p.title)}`, fmt(p.club_checks), share(p))).join('')}
        ${row('Гости оплатили бонусами', tg(c.redeemed), 'это и есть цена клуба — скидка гостям' + (cost ? ' · ' + cost : ''))}
        ${row('Начислено бонусов', fmt(c.issued), 'гости потратят их в следующие визиты')}
        ${row('Выдано подарков', fmt(c.gifts), 'подарки уровней и челленджей на кассе')}
        ${row('Пришли второй раз', r.new ? `${fmt(r.came_back)} из ${fmt(r.new)}` : '—', r.new ? 'новые гости, которые купили ещё раз в течение 30 дней после первой покупки' : 'посчитаем через месяц после первых покупок')}
        ${row('Пришли по приглашению друга', fmt(d.referrals.invited_month), `в этом месяце · всего ${fmt(d.referrals.invited)}, из них купили ${fmt(d.referrals.bought)}`)}
        ${row('Из WeDrink в DearBox', fmt(d.flow.wd_to_db_month), `гости WeDrink впервые купили в DearBox · всего ${fmt(d.flow.wd_to_db)}`)}
      </div>
      <h2>За период</h2>`;
  }

  async function stats() {
    A = await api('/admin/analytics?days=' + period);
    const c = A.clients, s = A.sales, b = A.bonuses, br = A.brands, g = A.gifts, r = A.referrals, lv = A.levels;
    const P = (PERIODS.find(x => x[0] === period) || PERIODS[1])[2];
    const src = (A.sources || []).find(x => x.source !== 'без метки');      // «без метки» — не источник
    const levels = lv.distribution.filter(d => d.customers).map(d => `${esc(d.name)} ${fmt(d.customers)}`).join(' · ') || 'пока никого';
    shell(`${dailyBlock(A.daily)}<div class="chips" style="padding-top:2px">${PERIODS.map(([d, t]) => `<button class="${d === period ? 'on' : ''}" onclick="Adm.period(${d})">${t}</button>`).join('')}</div>
      <div class="card" style="margin-top:10px;cursor:pointer" onclick="Adm.detail('sales')">
        <div style="display:flex;justify-content:space-between;align-items:baseline"><div class="muted small">Покупки гостей клуба ${P}</div><b>${tg(s.turnover)}</b></div>
        <div style="margin-top:8px">${chart(A.timeline, 'turnover', 'var(--wd)')}</div></div>
      <div class="card list" style="margin-top:10px">
        ${link('clients', 'Гостей в клубе', fmt(c.total), `+${fmt(c.new)} новых ${P}`)}
        ${link('clients', 'Покупали', fmt(br.buyers), `${gostey(br.buyers)} с хотя бы одной покупкой ${P}`)}
        ${link('sales', 'Покупок', fmt(s.purchases), s.purchases ? `средний чек ${tg(s.avg_check)}` : '')}
        ${link('sales', 'Как часто приходят', s.avg_days_between_visits >= 1 ? `раз в ${fmt(s.avg_days_between_visits)} дн.` : '—', 'в среднем, у тех, кто покупал больше одного раза')}
        ${link('bonuses', 'Начислено бонусов', fmt(b.issued), b.issued ? `из них кэшбэк с покупок ${fmt(b.issued_by_kind.cashback || 0)}, остальное — приветственные, ручные и подарки` : '')}
        ${link('bonuses', 'Гости оплатили бонусами', tg(b.redeemed), per100(b.program_cost_share, 'покупок — цена клуба') || 'это и есть цена клуба')}
        ${link('levels', 'Уровни', '', levels + (lv.chests_waiting ? ` · ${fmt(lv.chests_waiting)} ещё не забрали подарок уровня` : ''))}
        ${link('brands', 'Где покупают', '', `только WeDrink ${fmt(br.only_wd)} · только DearBox ${fmt(br.only_db)} · в обоих ${fmt(br.both)}`)}
        ${link('gifts', 'Подарков выдано', fmt(g.used), `${fmt(g.active)} ждут выдачи на кассе`)}
        ${link('referrals', 'Друзья купили', `${fmt(r.converted)} из ${fmt(r.invited)}`, 'пришли по приглашению и сделали первую покупку (за всё время)')}
        ${A.birthdays ? link('birthdays', 'Именинники месяца', fmt(A.birthdays.this_month), `${fmt(A.birthdays.used)} купили в свои дни с подарочным кэшбэком`) : ''}
        ${A.hundredth && A.hundredth.enabled ? link('hundredth', `Каждый ${fmt(A.hundredth.every)}-й участник`, fmt(A.hundredth.winners.length), `получили подарок · до следующего ещё ${fmt(A.hundredth.next_in)}`) : ''}
        ${link('challenges', 'Челленджи', fmt(A.challenges.completed), `выполнили · участвуют ${fmt(A.challenges.participants)}`)}
        ${src ? link('sources', 'Откуда пришли', esc(src.source), `по этой ссылке пришло больше всего гостей — ${fmt(src.customers)}`) : ''}
        ${A.receipt_items.available ? link('items', 'Популярное', esc(A.receipt_items.items[0].name), `${fmt(A.receipt_items.items[0].qty)} шт. ${P}`) : ''}
      </div>
      <div class="card" style="margin-top:10px;background:#FFF6DA;cursor:pointer" onclick="Adm.detail('bonuses')"><div class="muted small">Бонусы на счетах гостей</div>
        <div style="font-size:30px;font-weight:900;margin-top:4px">${tg(b.liability)}</div>
        <div class="muted small" style="margin-top:4px">Столько гости ещё могут потратить бонусами. Бонусы не сгорают.</div></div>
      <p class="muted small" style="margin:12px 4px 4px">Нажмите на строку, чтобы открыть подробности.</p>`);
  }

  // Окна подробностей — тоже без процентов (17.12.2026)
  const P = () => (PERIODS.find(x => x[0] === period) || PERIODS[1])[2];
  const DETAILS = {
    sources: () => `<h3>Откуда пришли гости</h3><p class="muted small">Метка из ссылки: ?src=instagram_wd на сайт или t.me/бот?start=src_qr_dearbox в Telegram.
        Запоминается только у новых гостей.</p><div class="list">
        ${A.sources.map(x => row(esc(x.source), fmt(x.customers), `новых ${P()} ${fmt(x.new)} · из всех купили ${fmt(x.bought)}`)).join('')}</div>`,
    hundredth: () => `<h3>Каждый ${fmt(A.hundredth.every)}-й участник</h3><div class="list">
        ${row('Участников по счёту', fmt(A.hundredth.members))}${row('До следующего подарка', fmt(A.hundredth.next_in) + ' чел.')}</div>
        <div class="muted small" style="margin-top:12px">Получили подарок</div><div class="list">
        ${A.hundredth.winners.length ? A.hundredth.winners.map(w => row(esc(w.name || 'Без имени'), w.used ? 'выдан' : 'ждёт', `+7 ${esc(w.phone)} · ${Staff.when(w.at)}`)).join('')
          : '<p class="muted small">Пока никого.</p>'}</div>`,
    clients: () => `<h3>Гости</h3><div class="list">
        ${row('Всего в клубе', fmt(A.clients.total))}
        ${row('Новые ' + P(), fmt(A.clients.new))}
        ${row('Покупали за 7 дней', fmt(A.clients.active_7), 'хотя бы одна покупка')}
        ${row('Покупали за 30 дней', fmt(A.clients.active_30))}
        ${row('Покупали за 90 дней', fmt(A.clients.active_90))}
        ${row('Ещё ничего не покупали', fmt(A.clients.never_bought), 'зарегистрировались, но покупки с QR клуба не было')}
        ${row('Вошли через Telegram', fmt(A.clients.with_telegram), 'им приходят уведомления от бота')}
        ${row('Заполнили профиль', fmt(A.clients.profile_done))}</div>
      <div class="muted small" style="margin-top:12px">Новые гости по дням</div>${chart(A.timeline, 'new', 'var(--db)')}`,
    sales: () => `<h3>Покупки гостей клуба</h3><div class="list">
        ${row('На сумму', tg(A.sales.turnover), 'только покупки с QR клуба, не вся выручка точек')}
        ${row('Покупок', fmt(A.sales.purchases))}
        ${row('Средний чек', tg(A.sales.avg_check))}
        ${row('Покупок на одного гостя', num(A.sales.visits_per_active), 'в среднем, среди тех, кто покупал')}
        ${row('Приходят раз в', A.sales.avg_days_between_visits != null ? fmt(A.sales.avg_days_between_visits) + ' дн.' : '—', 'в среднем, у тех, кто покупал больше одного раза')}
        ${row('WeDrink', tg(A.sales.by_brand.wd.turnover), fmt(A.sales.by_brand.wd.purchases) + ' ' + pokupok(A.sales.by_brand.wd.purchases))}
        ${row('DearBox', tg(A.sales.by_brand.db.turnover), fmt(A.sales.by_brand.db.purchases) + ' ' + pokupok(A.sales.by_brand.db.purchases))}
        ${row('Возвраты', fmt(A.sales.refunds))}</div>
      <div class="muted small" style="margin-top:12px">Число покупок по дням</div>${chart(A.timeline, 'purchases', 'var(--wd)')}`,
    levels: () => {
      const L = A.levels.distribution, max = Math.max(...L.map(d => d.customers));
      const name = n => esc((L.find(d => d.level === n) || {}).name || 'уровень ' + n);
      return `<h3>Уровни</h3><p class="muted small">Сколько гостей сейчас на каждом уровне и какой у него кэшбэк.</p>
        ${L.map(d => bar(`${esc(d.name)} · кэшбэк ${d.cashback}%`, d.customers, max, 'var(--wd)', `${fmt(d.customers)} ${gostey(d.customers)}`)).join('')}
        <div class="muted small" style="margin-top:14px">Перешли на новый уровень ${P()}</div><div class="list">
        ${A.levels.transitions.map(t => row('На ' + name(+t.step.split('→')[1]), fmt(t.count))).join('')}
        ${row('Ещё не забрали подарок уровня', fmt(A.levels.chests_waiting), 'уровень достигнут, но гость ещё не открыл его в приложении')}</div>`;
    },
    bonuses: () => {
      const k = A.bonuses.issued_by_kind, names = { cashback: 'Кэшбэк с покупок', welcome: 'Приветственные', referral: 'За друзей', manual: 'Вручную (админ)', gift: 'Подарки-бонусы', challenge: 'Челленджи' };
      return `<h3>Бонусы ${P()}</h3><p class="muted small">1 бонус = 1 ₸.</p><div class="list">
        ${row('Начислено', fmt(A.bonuses.issued))}
        ${Object.keys(k).map(x => row('— ' + (names[x] || x), fmt(k[x]))).join('')}
        ${row('Гости оплатили бонусами', tg(A.bonuses.redeemed), (per100(A.bonuses.program_cost_share, 'покупок') ? per100(A.bonuses.program_cost_share, 'покупок') + ' — ' : '') + 'это и есть цена клуба')}
        ${row('Забрано назад при возвратах', fmt(A.bonuses.cashback_reversed), 'кэшбэк с возвращённых покупок')}
        ${row('Сейчас на счетах гостей', tg(A.bonuses.liability), 'столько гости ещё могут потратить')}</div>
        <p class="muted small" style="margin-top:10px">Напитки-подарки сюда не входят: у них нет цены.</p>`;
    },
    brands: () => `<h3>Где покупают ${P()}</h3>
        ${bar('Только WeDrink', A.brands.only_wd, A.brands.buyers, 'var(--wd)', `${fmt(A.brands.only_wd)} ${gostey(A.brands.only_wd)}`)}
        ${bar('Только DearBox', A.brands.only_db, A.brands.buyers, 'var(--db)', `${fmt(A.brands.only_db)} ${gostey(A.brands.only_db)}`)}
        ${bar('И там, и там', A.brands.both, A.brands.buyers, 'var(--gold)', `${fmt(A.brands.both)} ${gostey(A.brands.both)}`)}
        <div class="muted small" style="margin-top:14px">Гость впервые купил во втором заведении — по месяцам</div><div class="list">
        ${A.brands.flow_by_month.map(m => row(monthName(m.month), `в DearBox ${fmt(m.wd_to_db)} · в WeDrink ${fmt(m.db_to_wd)}`)).join('')}</div>`,
    gifts: () => `<h3>Подарки ${P()}</h3><div class="list">
        ${row('Гости открыли новый уровень', fmt(A.gifts.issued), 'и получили подарок')}
        ${row('Выдано на кассе', fmt(A.gifts.used))}
        ${row('Ждут выдачи', fmt(A.gifts.active), 'гость ещё не пришёл за подарком')}
        ${row('Сгорели', fmt(A.gifts.expired), 'срок подарка вышел, гость не забрал')}
        ${A.gifts.top_used.map(t => row('— ' + esc(t.title), fmt(t.count))).join('')}</div>`,
    birthdays: () => `<h3>Дни рождения</h3><div class="list">
        ${row('Именинников в этом месяце', fmt(A.birthdays.this_month), A.birthdays.ahead ? 'ещё впереди: ' + fmt(A.birthdays.ahead) : '')}
        ${row('Купили в свои дни', fmt(A.birthdays.used), 'с подарочным кэшбэком')}
        ${row('Подарок сейчас', A.birthdays.enabled ? `кэшбэк ${A.birthdays.cashback}% · ±${A.birthdays.days} дн.` : 'выключен')}
        ${row('Не указали дату рождения', fmt(A.birthdays.without_date))}</div>
        <p class="muted small" style="margin-top:10px">Месяц — текущий календарный, по времени Казахстана.</p>`,
    referrals: () => `<h3>Друзья по приглашению</h3><div class="list">
        ${row('Пришли по приглашению', fmt(A.referrals.invited), `${fmt(A.referrals.invited_period)} из них ${P()}`)}
        ${row('Сделали первую покупку', `${fmt(A.referrals.converted)} из ${fmt(A.referrals.invited)}`)}
        ${row('Бонусов выплачено пригласившим', fmt(A.referrals.bonus_paid))}
        ${A.referrals.top_inviters.length ? '<div class="muted small" style="margin-top:12px">Кто больше всех пригласил</div>' : ''}
        ${A.referrals.top_inviters.map(t => row(esc(t.name), fmt(t.invited) + ' ' + plural(t.invited, 'друг', 'друга', 'друзей'))).join('')}</div>`,
    favorites: () => `<h3>Популярное в избранном</h3><div class="list">
        ${A.favorites.length ? A.favorites.map((f, i) => row(`${i + 1}. ${esc(f.item)}`, fmt(f.count))).join('') : '<p>Клиенты пока ничего не добавили в избранное.</p>'}</div>`,
    challenges: () => `<h3>Челленджи</h3><div class="list">
        ${A.challenges.items.length ? A.challenges.items.map(c => row(`${esc(c.emoji)} ${esc(c.title)}`, `${fmt(c.completed)} из ${fmt(c.participants)}`,
          `${monthDay(c.starts_on)} — ${monthDay(c.ends_on)} · выполнили из тех, кто начал`)).join('') : '<p>Челленджей за этот период не было. Создать — в «Настройках».</p>'}
        ${row('Бонусов выплачено за челленджи', fmt(A.challenges.bonus_paid))}</div>`,
    soon: () => `<h3>Скоро</h3><p><b>Популярность позиций и вкусов:</b> ${esc(A.receipt_items.note)}.</p>`,
    items: () => `<h3>Популярные позиции</h3><div class="list">${A.receipt_items.items.map((i, n) => row(`${n + 1}. ${esc(i.name)}`, fmt(i.qty) + ' шт.', tg(i.revenue))).join('')}</div>`,
  };

  // Группы гостей и рассылка по группе (решение владельца 14.12.2026; сервер — app/groups.py)
  let GR = null;
  function groupsCard() {
    if (!GR) return '';
    return `<div class="card" style="margin-top:4px"><div style="display:flex;justify-content:space-between;align-items:center">
        <b>Группы гостей</b><button class="link" onclick="Adm.journal()">Журнал рассылок</button></div>
      <div class="list" style="margin-top:6px">${GR.groups.map(g => `<div class="r tappable" onclick="Adm.group('${g.key}')">
        <div class="grow">${esc(g.title)}<div class="w">${esc(g.hint)}</div></div><b>${fmt(g.count)}</b><div class="go">›</div></div>`).join('')}</div>
      ${GR.all ? `<button class="btn main" style="margin-top:10px" onclick="Adm.writeGroup('all')">📣 Написать всем участникам · ${fmt(GR.all.count)}</button>` : ''}</div>`;
  }
  const groupOf = key => key === 'all' ? GR.all : GR.groups.find(x => x.key === key);

  // Сколько людей в клубе и сотрудники заведений в клубе — контроль накруток (17.12.2026; сервер — app/employees.py)
  let EMP = null;
  function membersCard() {
    if (!EMP) return '';
    const m = EMP.members, warn = EMP.employees.filter(e => e.flags.length).length;
    return `<div class="card" style="margin-top:4px"><div class="muted small">Всего в Bubble Club</div>
        <div style="font-size:34px;font-weight:700;line-height:1.15;margin-top:2px">${fmt(m.total)} <span class="muted" style="font-size:16px;font-weight:500">${chel(m.total)}</span></div>
        <div class="muted small" style="margin-top:4px">сегодня +${fmt(m.today)} · за 7 дней +${fmt(m.week)} · за 30 дней +${fmt(m.month)} · покупали ${fmt(m.buyers)}</div></div>
      <div class="card list" style="margin-top:12px"><div class="r tappable" onclick="Adm.employees()">
        <div class="grow"><b>Сотрудники в клубе</b><div class="w">${EMP.employees.length ? `${fmt(EMP.employees.length)} в списке · ${fmt(EMP.in_club)} зарегистрированы в клубе` : 'Занесите сотрудников — увидите их покупки и бонусы'}</div></div>
        ${warn ? `<span class="badge new">⚠ ${warn}</span>` : ''}<div class="go">›</div></div></div>`;
  }
  const pokupok = n => pl(n, 'покупка', 'покупки', 'покупок');
  const chel = n => n % 10 === 1 && n % 100 !== 11 ? 'человек' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'человека' : 'человек';

  async function customers(q = '') {
    const [rows, gr, emp] = await Promise.all([api('/admin/customers?q=' + encodeURIComponent(q)), q ? null : api('/admin/groups').catch(() => null),
      q ? null : api('/admin/employees').catch(() => null)]);
    if (gr) GR = gr;
    if (emp) EMP = emp;
    shell(`${q ? '' : membersCard() + groupsCard()}<div class="search" style="margin-top:12px">${Staff.ic('search')}<input id="q" placeholder="Имя или телефон" value="${esc(q)}" onkeydown="if(event.key==='Enter')Adm.search()"></div>
      <div class="card list" style="margin-top:12px">${rows.length ? rows.map(c => `
        <div class="r tappable" onclick="Adm.customer('${Staff.arg(c.phone)}')"><div class="grow">${esc(c.name || 'Без имени')} ${c.telegram ? '✈️' : ''}${c.employee ? ' <span class="badge gray">сотрудник</span>' : ''}
          <div class="w">+7 ${c.phone} · уровень ${c.level} · покупок на ${fmt(c.spent)} ₸</div></div>
          <div style="text-align:right"><b>${fmt(c.balance)}</b><div class="w">${bonusov(c.balance)}</div></div></div>`).join('')
        : '<div class="empty">Клиентов не найдено</div>'}</div>`);
  }

  async function customer(phone) {
    const [c, buys] = await Promise.all([api('/admin/customers/' + phone), api('/admin/purchases?limit=50&client=' + phone)]);
    modal(`<div class="next"><div class="chest pet-box"><img src="${esc(Staff.pet(c.level))}" alt=""></div>
        <div><b style="font-size:18px">${esc(c.name || 'Без имени')}</b><p>+7 ${c.phone}${c.telegram ? ' · Telegram ✓' : ''}</p>${c.employee ? `<span class="badge new">Сотрудник: ${esc(c.employee)}</span>` : ''}</div></div>
      <div class="card list" style="margin-top:12px">
        <div class="r"><div class="grow">Баланс</div><b>${fmt(c.balance)} ${bonusov(c.balance)}</b></div>
        <div class="r"><div class="grow">Уровень / кэшбэк</div><b>${c.level.n} · ${c.cashback}%</b></div>
        <div class="r"><div class="grow">Покупок на сумму</div><b>${fmt(c.spent)} ₸</b></div>
        <div class="r tappable" onclick="Adm.birthday('${Staff.arg(c.phone)}','${Staff.arg(c.birthday || '')}')"><div class="grow">День рождения<div class="w">клиент указывает её один раз — нажмите, чтобы исправить</div></div><b>${c.birthday ? esc(c.birthday.startsWith('2000-') ? c.birthday.slice(8, 10) + '.' + c.birthday.slice(5, 7) : c.birthday.split('-').reverse().join('.')) : '—'}</b></div>
        <div class="r"><div class="grow">Активных подарков</div><b>${c.active_gifts}</b></div></div>
      <h2>Покупки</h2><div class="list">${buys.length ? buys.map(purchaseRow).join('') : '<div class="empty">Покупок пока нет</div>'}</div>
      <button class="btn ghost" style="margin-top:12px" onclick="Staff.close();Adm.chat(${c.id},'${Staff.arg(c.name || '+7' + c.phone)}')">💬 Написать клиенту</button>
      <button class="btn ghost" onclick="AdmSettings.bonus('${Staff.arg(c.phone)}','${Staff.arg(c.name || '+7' + c.phone)}')">🎁 Начислить или списать бонусы</button>`);
  }

  function purchaseRow(p) {
    return `<div class="r"><div class="grow"><span class="brand-dot" style="background:${p.brand === 'wd' ? 'var(--wd)' : 'var(--db)'}"></span>${esc(p.customer.name || '+7 ' + p.customer.phone)}
      <div class="w">${when(p.at)} · ${p.brand === 'wd' ? 'WeDrink' : 'DearBox'} · чек ${esc(p.check_no)} · ${fmt(p.total)} ₸${p.bonus_used ? ` · −${fmt(p.bonus_used)} б.` : ''} · +${fmt(p.cashback)} б.</div></div>
      ${p.refunded ? '<span class="badge gray">возврат</span>' : `<button class="link" style="color:var(--bad)" onclick="Adm.refund(${p.id},'${Staff.arg(p.check_no)}')">Возврат</button>`}</div>`;
  }

  async function purchases() {
    const rows = await api('/admin/purchases?limit=100');
    shell(`<div class="card list" style="margin-top:6px">${rows.length ? rows.map(purchaseRow).join('') : '<div class="empty">Покупок пока нет</div>'}</div>`);
  }

  async function chats() {
    const rows = await api('/admin/chats');
    shell(`<div class="card list" style="margin-top:6px">${rows.length ? rows.map(c => `
      <div class="r tappable" onclick="Adm.chat(${c.customer_id},'${Staff.arg(c.name || '+7' + c.phone)}')">
        <div class="ic">${c.last_author === 'client' ? '🔵' : '✓'}</div>
        <div class="grow">${esc(c.name || '+7 ' + c.phone)}<div class="w">${c.last_author === 'owner' ? 'Вы: ' : ''}${esc(c.last.slice(0, 80))}</div></div>
        <div class="w">${when(c.at)}</div></div>`).join('')
      : '<div class="empty"><div>💬</div>Сообщений пока нет.<br>Клиенты пишут из раздела «Написать клубу».</div>'}</div>
      <p class="muted small" style="margin:10px 4px">🔵 — ждёт вашего ответа</p>`);
  }

  async function chat(id, name) {
    const msgs = await api('/admin/chats/' + id);
    modal(`<h3>${esc(name)}</h3><div class="chat" style="max-height:50vh;overflow-y:auto" id="thread">${msgs.map(m =>
        `<div class="msg ${m.author === 'owner' ? 'me' : 'them'}">${esc(m.text)}<div class="t">${when(m.at)}</div></div>`).join('') || '<div class="empty">Переписки ещё нет</div>'}</div>
      <div class="composer" style="position:static"><textarea id="reply" placeholder="Ответ клиенту"></textarea>
      <button onclick="Adm.reply(${id},'${Staff.arg(name)}')">➤</button></div>`);
    const t = $('#thread'); t.scrollTop = t.scrollHeight;
  }

  window.Adm = {
    async open(t) {
      tab = t; store.set('club:admintab', t); loading();
      try { await ({ stats, customers, chats, purchases, settings: () => AdmSettings.render(shell) })[t](); } catch (e) { if (e.status === 403 && /Вход закончился|Неверный ключ/.test(e.message)) Staff.signOut(); else fail(e); }   // другие 403 не выкидывают из админки
    },
    search() { customers($('#q').value).catch(fail); },
    async employees() {
      try { EMP = await api('/admin/employees'); } catch (e) { toast(e.message); return; }
      const L = EMP.limits;
      modal(`<h3>Сотрудники в клубе</h3>
        <p class="muted small">Если номер сотрудника есть в клубе, здесь видно его покупки и бонусы. ⚠ — ${L.per_day} и больше покупок за день, ${L.per_month} и больше за 30 дней или ручные бонусы от клуба: стоит проверить, не пробивает ли сотрудник покупки гостей на свой QR.</p>
        <div style="display:flex;gap:8px;margin-top:12px"><button class="btn main" onclick="Adm.empBulk()">+ Добавить списком</button><button class="btn ghost" style="margin-top:0" onclick="Adm.empEdit(0)">+ Одного</button></div>
        <div class="list" style="margin-top:12px;max-height:55vh;overflow-y:auto">${EMP.employees.length ? EMP.employees.map(e => `
          <div class="r tappable" onclick="Adm.empEdit(${e.id})"><div class="grow">${esc(e.name)}${e.note ? ` <span class="muted small">· ${esc(e.note)}</span>` : ''}
            <div class="w">+7 ${e.phone} · ${e.in_club ? `в клубе · ${fmt(e.purchases_30)} ${pokupok(e.purchases_30)} за 30 дн. на ${fmt(e.spent_30)} ₸ · кэшбэк ${fmt(e.cashback_30)}` : 'не зарегистрирован в клубе'}</div>
            ${e.flags.map(f => `<div class="w" style="color:var(--bad);font-weight:600">⚠ ${esc(f)}</div>`).join('')}</div>
            ${e.in_club ? `<div style="text-align:right"><b>${fmt(e.balance)}</b><div class="w">${bonusov(e.balance)}</div></div>` : ''}<div class="go">›</div></div>`).join('')
          : '<div class="empty">Список пуст. Нажмите «Добавить списком» и вставьте имена и телефоны сотрудников.</div>'}</div>`);
    },
    empBulk() {
      modal(`<h3>Добавить сотрудников списком</h3>
        <p class="muted small">Каждый сотрудник — с новой строки: имя, фамилия и телефон в любом виде. Например:<br>Айгерим Сапарова +7 701 234 56 78<br>Данияр Ахметов 8 702 345 67 89</p>
        <textarea class="input" id="empList" rows="8" style="height:auto;min-height:180px;padding:12px;margin-top:10px" placeholder="Имя Фамилия +7 7XX XXX XX XX"></textarea>
        <button class="btn main" style="margin-top:12px" onclick="Adm.empBulkSave()">Добавить</button>
        <button class="btn ghost" onclick="Adm.employees()">Назад</button>`);
    },
    async empBulkSave() {
      const text = $('#empList').value.trim(); if (!text) { toast('Вставьте список'); return; }
      try {
        const r = await api('/admin/employees/bulk', { method: 'POST', body: { text } });
        await Adm.employees();
        if (r.skipped.length) modal(`<h3>Добавлено: ${r.added.length}</h3><p class="muted small">Не добавлены строки:</p>
          <div class="list">${r.skipped.map(s => `<div class="r"><div class="grow">${esc(s.line)}<div class="w" style="color:var(--bad)">${esc(s.why)}</div></div></div>`).join('')}</div>
          <button class="btn main" style="margin-top:12px" onclick="Adm.employees()">Понятно</button>`);
        else toast(`Добавлено: ${r.added.length}`);
        customers().catch(() => {});
      } catch (e) { toast(e.message); }
    },
    empEdit(id) {
      const e = (EMP && EMP.employees.find(x => x.id === id)) || { id: 0, name: '', phone: '', note: '', flags: [] };
      const stats = e.in_club ? `<div class="card list" style="margin-top:12px">
          <div class="r"><div class="grow">Аккаунт в клубе</div><b>${esc(e.level)} · ${fmt(e.balance)} ${bonusov(e.balance)}</b></div>
          <div class="r"><div class="grow">Покупок за 30 дней</div><b>${fmt(e.purchases_30)} на ${fmt(e.spent_30)} ₸</b></div>
          <div class="r"><div class="grow">Кэшбэк за 30 дней</div><b>+${fmt(e.cashback_30)}</b></div>
          <div class="r"><div class="grow">Потратил бонусов за 30 дней</div><b>${fmt(e.bonus_used_30)}</b></div>
          <div class="r"><div class="grow">Больше всего покупок за день</div><b>${fmt(e.max_day)}</b></div>
          <div class="r"><div class="grow">Ручные бонусы от клуба (всего)</div><b>${fmt(e.manual_bonus)}</b></div></div>
        ${e.flags.map(f => `<p style="color:var(--bad);font-weight:600;margin:8px 2px 0">⚠ ${esc(f)}</p>`).join('')}
        ${e.last.length ? `<h2>Последние покупки</h2><div class="list">${e.last.map(p => `<div class="r"><div class="grow">${p.brand === 'wd' ? 'WeDrink' : 'DearBox'} · чек ${esc(p.check)}
          <div class="w">${when(p.at)} · ${fmt(p.total)} ₸${p.bonus_used ? ` · −${fmt(p.bonus_used)} б.` : ''} · +${fmt(p.cashback)} б. · ${p.source === 'paloma' ? 'Paloma' : 'вручную'}</div></div></div>`).join('')}</div>` : ''}
        <button class="btn ghost" style="margin-top:12px" onclick="Adm.customer('${Staff.arg(e.phone)}')">Открыть карточку клиента</button>`
        : (id ? '<p class="muted small" style="margin-top:10px">С этим номером в клубе пока никто не зарегистрирован.</p>' : '');
      modal(`<h3>${id ? esc(e.name) : 'Новый сотрудник'}</h3>${stats}
        <div class="field" style="margin-top:14px"><label>Имя и фамилия</label><input class="input" id="empN" value="${esc(e.name)}"></div>
        <div class="field"><label>Телефон</label><input class="input" id="empP" inputmode="tel" value="${e.phone ? '+7' + esc(e.phone) : ''}" placeholder="+7 7XX XXX XX XX"></div>
        <div class="field"><label>Заметка (необязательно)</label><input class="input" id="empNote" value="${esc(e.note)}" placeholder="Например: кассир DearBox"></div>
        <button class="btn main" style="margin-top:8px" onclick="Adm.empSave(${id})">Сохранить</button>
        ${id ? `<button class="link danger-link" onclick="Adm.empDelete(${id},'${Staff.arg(e.name)}')">Убрать из списка сотрудников</button>` : ''}
        <button class="btn ghost" onclick="Adm.employees()">Назад</button>`);
    },
    async empSave(id) {
      const body = { name: $('#empN').value.trim(), phone: $('#empP').value.trim(), note: $('#empNote').value.trim() };
      if (!body.name || !body.phone) { toast('Укажите имя и телефон'); return; }
      try {
        await api('/admin/employees' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body });
        toast('Сохранено'); await Adm.employees(); customers().catch(() => {});
      } catch (e) { toast(e.message); }
    },
    async empDelete(id, name) {
      if (!confirm(`Убрать ${name} из списка сотрудников? Аккаунт в клубе останется.`)) return;
      try { await api('/admin/employees/' + id, { method: 'DELETE' }); toast('Убран из списка'); await Adm.employees(); customers().catch(() => {}); }
      catch (e) { toast(e.message); }
    },
    async group(key) {
      const g = GR.groups.find(x => x.key === key);
      try {
        const rows = await api('/admin/groups/' + key);
        modal(`<h3>${esc(g.title)} · ${fmt(rows.length)}</h3><p class="muted small">${esc(g.hint)}</p>
          ${rows.length ? `<button class="btn main" style="margin-top:12px" onclick="Adm.writeGroup('${key}')">Написать группе</button>` : ''}
          <div class="list" style="margin-top:12px;max-height:50vh;overflow-y:auto">${rows.length ? rows.map(c => `
            <div class="r tappable" onclick="Staff.close();Adm.customer('${Staff.arg(c.phone)}')"><div class="grow">${esc(c.name || 'Без имени')} ${c.telegram ? '✈️' : ''}
              <div class="w">+7 ${c.phone} · покупок на ${fmt(c.spent)} ₸${c.marketing ? '' : ' · без согласия на рассылки'}</div></div>
              <div style="text-align:right"><b>${fmt(c.balance)}</b><div class="w">${bonusov(c.balance)}</div></div></div>`).join('') : '<div class="empty">В этой группе пока никого</div>'}</div>`);
      } catch (e) { toast(e.message); }
    },
    writeGroup(key) {
      const g = groupOf(key);
      modal(`<h3>${key === 'all' ? 'Сообщение всем участникам клуба' : `Сообщение группе «${esc(g.title)}»`}</h3>
        <p class="muted small">Придёт гостю в «Сообщения от клуба» (со значком +1), а ещё в Telegram и push — у кого они включены. Обычная рассылка — только гостям, согласившимся на акции и новинки; одному гостю — не больше ${GR.per_week} рассылок в неделю.</p>
        <textarea class="mini" id="bcT" maxlength="1000" rows="5" placeholder="Например: Новый вкус манго в WeDrink — приходите попробовать!"></textarea>
        <textarea class="mini" id="bcTk" maxlength="1000" rows="4" lang="kk" style="margin-top:8px" placeholder="То же на казахском (необязательно) — для гостей, у которых клуб на казахском"></textarea>
        <label class="check-row" style="display:flex;gap:10px;align-items:flex-start;margin-top:12px;font-size:14px;line-height:1.4">
          <input type="checkbox" id="bcImp" style="width:20px;height:20px;flex:none;margin-top:1px" onchange="Adm.resetPlan('${key}')">
          <span><b>Важное сообщение о работе клуба</b> — получат все, даже без согласия на акции, и лимит не тратится. Только для изменения правил, закрытия, сбоев и переноса часов работы. Акции и новинки так отправлять нельзя — это запрещает закон о рекламе.</span></label>
        <div id="bcPlan"></div><p id="bcErr" style="color:var(--bad);font-weight:700;margin-top:10px"></p>
        <button class="btn main" id="bcGo" style="margin-top:12px" onclick="Adm.planGroup('${key}')">Посчитать, кто получит</button>
        <button class="btn ghost" onclick="Staff.close()">Отмена</button>`);
    },
    async planGroup(key) {
      const text = ($('#bcT').value || '').trim();
      if (!text) { $('#bcErr').textContent = 'Напишите текст сообщения'; return; }
      try {
        const p = await api('/admin/broadcast', { method: 'POST', body: { group: key, text, important: $('#bcImp').checked } });
        $('#bcErr').textContent = '';
        $('#bcPlan').innerHTML = `<div class="list" style="margin-top:12px">
          <div class="r"><div class="grow">Получат</div><b>${fmt(p.will_get)} из ${fmt(p.total)}</b></div>
          <div class="r"><div class="grow">из них в Telegram</div><b>${fmt(p.telegram)}</b></div>
          <div class="r"><div class="grow">из них push на телефон</div><b>${fmt(p.push)}</b></div>
          ${p.no_consent ? `<div class="r"><div class="grow">Не согласились на рассылки</div><b>${fmt(p.no_consent)}</b></div>` : ''}
          ${p.limited ? `<div class="r"><div class="grow">Уже получили ${GR.per_week} рассылки за неделю</div><b>${fmt(p.limited)}</b></div>` : ''}</div>`;
        const b = $('#bcGo');
        if (p.will_get) { b.textContent = `Отправить ${fmt(p.will_get)} гостям`; b.onclick = () => Adm.sendGroup(key); }
        else { b.textContent = 'Некому отправить'; b.disabled = true; }
        $('#bcT').oninput = () => Adm.resetPlan(key);
      } catch (e) { $('#bcErr').textContent = e.message; }
    },
    resetPlan(key) {
      const b = $('#bcGo'); if (!b) return;
      b.disabled = false; b.textContent = 'Посчитать, кто получит'; b.onclick = () => Adm.planGroup(key); $('#bcPlan').innerHTML = '';
    },
    async sendGroup(key) {
      const b = $('#bcGo'); b.disabled = true;
      try {
        const imp = $('#bcImp').checked;
        if (imp && !confirm('Отправить как ВАЖНОЕ сообщение всем, включая тех, кто не согласился на акции? Рекламу так отправлять нельзя.')) { b.disabled = false; return; }
        const r = await api('/admin/broadcast', { method: 'POST', body: { group: key, text: $('#bcT').value.trim(), send: true, important: imp, text_kk: $('#bcTk').value.trim() } });
        Staff.close(); toast(`Отправлено: ${fmt(r.will_get)} гостям`); customers().catch(fail);
      } catch (e) { $('#bcErr').textContent = e.message; b.disabled = false; }
    },
    journal() {
      const j = (GR && GR.journal) || [];
      // Рассылку можно удалить у гостей (17.12.2026): из «Сообщений от клуба» и ленты; запись в журнале остаётся
      modal(`<h3>Журнал рассылок</h3><div class="list" style="margin-top:8px;max-height:60vh;overflow-y:auto">${j.length ? j.map(x => `
        <div class="r" style="align-items:flex-start"><div class="grow"${x.deleted ? ' style="opacity:.55"' : ''}>${x.important ? '<span class="badge new">важное</span> ' : ''}${x.deleted ? '<span class="badge gray">удалена</span> ' : ''}${esc(x.text)}
          <div class="w">${when(x.at)} · ${esc(x.group_title)} · ${esc(x.actor || 'владелец')}${x.deleted ? ` · удалил(а) ${esc(x.deleted_by || 'владелец')} ${when(x.deleted_at)}` : ''}</div>
          ${!x.deleted && x.sent ? `<button class="link" style="color:var(--bad);margin-top:4px" onclick="Adm.bcDelete(${x.id})">Удалить у гостей</button>` : ''}</div>
          <div style="text-align:right"><b>${fmt(x.sent)}</b><div class="w">получили</div></div></div>`).join('') : '<div class="empty">Рассылок ещё не было</div>'}</div>`);
    },
    async bcDelete(id) {
      const x = ((GR && GR.journal) || []).find(b => b.id === id);
      if (!x || !confirm(`Удалить рассылку у ${fmt(x.sent)} ${pl(x.sent, 'гостя', 'гостей', 'гостей')}?\n\n«${x.text.slice(0, 120)}»\n\nОна пропадёт из «Сообщений от клуба» и ленты в приложении. `
        + 'Сообщения в Telegram и push-уведомления уже на телефонах гостей — их вернуть нельзя.')) return;
      try {
        await api('/admin/broadcasts/' + id, { method: 'DELETE' });
        GR = await api('/admin/groups');
        Adm.journal();
        toast('Рассылка удалена у гостей');
      } catch (e) { toast(e.message); }
    },
    period(d) { period = d; store.set('club:adminperiod', String(d)); Adm.open('stats'); },
    detail(k) { if (A && DETAILS[k]) modal(DETAILS[k]() + '<button class="btn ghost" style="margin-top:14px" onclick="Staff.close()">Закрыть</button>'); },
    customer: phone => customer(phone).catch(e => toast(e.message)),
    chat: (id, name) => chat(id, decodeURIComponent(name)).catch(e => toast(e.message)),
    async reply(id, name) {
      name = decodeURIComponent(name);
      const text = $('#reply').value.trim(); if (!text) return;
      try { await api('/admin/chats/' + id, { method: 'POST', body: { text } }); await chat(id, name); if (tab === 'chats') chats(); toast('Ответ отправлен'); }
      catch (e) { toast(e.message); }
    },
    async refund(id, check) {
      check = decodeURIComponent(check);
      if (!confirm(`Сделать возврат по чеку ${check}? Кэшбэк спишется, потраченные бонусы вернутся клиенту.`)) return;
      try { await api(`/admin/purchases/${id}/refund`, { method: 'POST' }); Staff.close(); toast('Возврат проведён'); Adm.open(tab); }
      catch (e) { toast(e.message); }
    },
    // Клиент указывает дату рождения один раз; исправить ошибку может только владелец
    birthday(phone, current) {
      phone = decodeURIComponent(phone); current = decodeURIComponent(current);
      modal(`<h3>Дата рождения клиента</h3><p class="muted small">Клиент сам указывает её только один раз — иначе можно было бы
        каждую неделю получать повышенный кэшбэк дня рождения.</p>
        <input class="input" id="admBd" type="date" value="${esc(current)}" style="margin-top:8px">
        <button class="btn main" style="margin-top:14px" onclick="Adm.saveBirthday('${Staff.arg(phone)}')">Сохранить</button>
        <button class="btn ghost" onclick="Adm.customer('${Staff.arg(phone)}')">Назад</button>`);
    },
    async saveBirthday(phone) {
      phone = decodeURIComponent(phone);
      try {
        await api('/admin/customers/' + encodeURIComponent(phone) + '/birthday', { method: 'PUT', body: { birthday: $('#admBd').value || null } });
        toast('Дата рождения исправлена'); customer(phone).catch(e => toast(e.message));
      } catch (e) { toast(e.message); }
    },
  };
  Adm.open(tab);
})();
