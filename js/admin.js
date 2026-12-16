/* Админка владельца: сводка, клиенты, «Написать клубу», покупки и возвраты. */
(function () {
  'use strict';
  const { api, fmt, esc, when, toast, modal, store } = Staff;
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
  let period = +store.get('club:adminperiod') || 30;
  let A = null;                                   // последний ответ /admin/analytics — для окон подробностей
  const PERIODS = [[7, '7 дней'], [30, '30 дней'], [90, '90 дней'], [365, 'Год']];
  const pct = v => (v || 0).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + '%';
  const tg = n => fmt(n) + ' ₸';
  const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
  const monthName = ym => MONTHS[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);           // 2026-11 → ноябрь 2026
  const monthDay = d => d.slice(8, 10) + '.' + d.slice(5, 7);
  const day = d => d.length === 7 ? monthName(d) : d.slice(8, 10) + '.' + d.slice(5, 7);  // 2026-11-28 → 28.11
  const tile = (key, label, value, note, tone) => `<button class="card" onclick="Adm.detail('${key}')"
      style="text-align:left;font:inherit;color:inherit;cursor:pointer;${tone ? 'background:' + tone : ''}"><div class="muted small">${label}</div>
      <div style="font-size:22px;font-weight:900;margin-top:4px;letter-spacing:-.5px">${value}</div>
      ${note ? `<div class="muted small" style="margin-top:3px">${note}</div>` : ''}</button>`;
  const row = (label, value, note) => `<div class="r"><div class="grow">${label}${note ? `<div class="w">${note}</div>` : ''}</div><b>${value}</b></div>`;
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

  // Каждый день — 6 показателей (решение владельца 14.12.2026): месяц с 1-го числа по сегодня
  const MONTHS_G = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  // '1–15 декабря' (или '28 ноября – 3 декабря'): за какие дни цифры
  const span = (a, b) => a.slice(5, 7) === b.slice(5, 7) ? `${+a.slice(8)}–${+b.slice(8)} ${MONTHS_G[+a.slice(5, 7) - 1]}` : `${+a.slice(8)} ${MONTHS_G[+a.slice(5, 7) - 1]} – ${+b.slice(8)} ${MONTHS_G[+b.slice(5, 7) - 1]}`;
  const delta = (v, label) => v == null ? '' : `<span style="color:${v >= 0 ? 'var(--ok, #1a8a5a)' : 'var(--bad)'}">${v > 0 ? '+' : ''}${pct(v)}</span> ${label}`;
  // Выручка точек одной таблицей: этот месяц с 1-го числа и те же дни прошлого месяца (просьба владельца 15.12.2026 — «понятно»)
  const SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const shortSpan = (a, b) => `${+a.slice(8)}–${+b.slice(8)} ${SHORT[+b.slice(5, 7) - 1]}`;
  function revenueTable(d) {
    const pts = d.points;
    if (pts.every(p => p.revenue == null)) return `<div class="card" style="margin-top:10px"><b>Выручка — все чеки Paloma</b>
      <p class="muted small" style="margin-top:6px">${d.has_sales ? 'В отчёте Paloma пока нет продаж за этот месяц.' : 'Подключите отчёты Paloma: «Настройки» → «Касса Paloma» → «Подключить заново».'}</p></div>`;
    const cur = shortSpan(d.from, d.sales_to || d.to), prev = shortSpan(...d.compare.prev_month);
    const num = v => v == null ? '—' : fmt(v) + ' ₸';
    const diff = v => v == null ? '—' : `<span style="color:${v >= 0 ? 'var(--ok, #1a8a5a)' : 'var(--bad)'}">${v > 0 ? '+' : ''}${pct(v)}</span>`;
    const td = (v, extra = '') => `<td style="text-align:right;white-space:nowrap;padding:7px 0 7px 8px;${extra}">${v}</td>`;
    const row = p => `<tr style="border-top:1px solid var(--line)"><td style="padding:7px 0;font-weight:600">${esc(p.title)}</td>
      ${td(num(p.revenue), 'font-weight:700')}${td(p.prev_ready ? num(p.prev_revenue) : '<span class="muted">загружается</span>')}${td(p.prev_ready ? diff(p.vs_prev_month) : '—')}</tr>`;
    const all = pts.every(p => p.revenue != null), ready = pts.every(p => p.prev_ready);
    const tCur = pts.reduce((x, p) => x + (p.revenue || 0), 0), tPrev = pts.reduce((x, p) => x + (p.prev_revenue || 0), 0);
    const total = all && pts.length > 1 ? `<tr style="border-top:2px solid var(--line)"><td style="padding:7px 0;font-weight:700">Всего</td>
      ${td(num(tCur), 'font-weight:800')}${td(ready ? num(tPrev) : '…')}${td(ready && tPrev ? diff(Math.round((tCur - tPrev) * 1000 / tPrev) / 10) : '—')}</tr>` : '';
    return `<div class="card" style="margin-top:10px"><b>Выручка — все чеки Paloma</b>
      <table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:14px">
        <tr class="muted small"><td></td>${td(cur)}${td(prev)}${td('Разница')}</tr>
        ${pts.map(row).join('')}${total}</table>
      <p class="muted small" style="margin-top:8px">Чеков за ${cur}: ${pts.map(p => `${esc(p.title)} ${p.orders == null ? '—' : fmt(p.orders)}`).join(' · ')}.
        ${ready ? '' : 'Прошлый месяц ещё загружается из Paloma — сравнение появится в течение часа.'}</p></div>`;
  }
  function dailyBlock(d) {
    if (!d) return '';
    const big = (label, value, note) => `<div class="card" style="margin-top:10px"><div class="muted small">${label}</div>
      <div style="font-size:22px;font-weight:900;margin-top:4px;letter-spacing:-.5px">${value}</div>${note ? `<div class="muted small" style="margin-top:4px">${note}</div>` : ''}</div>`;
    const pts = d.points;
    return `<h2 style="margin-top:4px">Каждый день</h2><p class="muted small" style="margin:0 4px">С 1-го числа по сегодня: ${span(d.from, d.to)}.</p>
      ${revenueTable(d)}
      ${big('Чеки через клуб', pts.map(p => `${p.title} ${p.club_share == null ? '—' : pct(p.club_share)}`).join(' · '),
        pts.map(p => `${p.title}: ${fmt(p.club_checks)}${p.orders != null ? ' из ' + fmt(p.orders) : ''}`).join(' · ') + ' — кассиры предлагают клуб каждому гостю')}
      ${big('Стоимость клуба', tg(d.cost.redeemed), `оплачено бонусами${d.cost.share != null ? ' · ' + pct(d.cost.share) + ' выручки' : d.cost.share_club != null ? ' · ' + pct(d.cost.share_club) + ' оборота клуба' : ''} · начислено ${fmt(d.cost.issued)} бонусов · выдано подарков ${fmt(d.cost.gifts)} (цены подарков пока нет)`)}
      ${big('Вернулись за 30 дней', d.returned.share == null ? '—' : pct(d.returned.share),
        d.returned.new ? `${fmt(d.returned.came_back)} из ${fmt(d.returned.new)} новых гостей купили второй раз в течение 30 дней` : 'нужны гости, у которых первая покупка была 30–60 дней назад')}
      ${big('Приглашённые друзья', `${fmt(d.referrals.bought)} из ${fmt(d.referrals.invited)}`, `сделали первую покупку · за месяц пригласили ${fmt(d.referrals.invited_month)}`)}
      ${big('Переток WeDrink → DearBox', fmt(d.flow.wd_to_db_month) + ' за месяц', `всего ${fmt(d.flow.wd_to_db)} гостей WeDrink впервые купили в DearBox`)}
      <h2>Раз в месяц</h2>`;
  }

  async function stats() {
    A = await api('/admin/analytics?days=' + period);
    const c = A.clients, s = A.sales, b = A.bonuses, br = A.brands, g = A.gifts, r = A.referrals, lv = A.levels;
    const topLevel = lv.distribution.reduce((m, d) => d.customers > m.customers ? d : m, lv.distribution[0]);
    shell(`${dailyBlock(A.daily)}<div class="chips" style="padding-top:2px">${PERIODS.map(([d, t]) => `<button class="${d === period ? 'on' : ''}" onclick="Adm.period(${d})">${t}</button>`).join('')}</div>
      <div class="card" style="margin-top:10px;cursor:pointer" onclick="Adm.detail('sales')">
        <div style="display:flex;justify-content:space-between;align-items:baseline"><div class="muted small">Оборот участников клуба</div><b>${tg(s.turnover)}</b></div>
        <div style="margin-top:8px">${chart(A.timeline, 'turnover', 'var(--wd)')}</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
        ${tile('clients', 'Клиентов в клубе', fmt(c.total), `+${fmt(c.new)} за период`)}
        ${tile('clients', 'Активные 7 / 30 / 90 дн.', `${fmt(c.active_7)} / ${fmt(c.active_30)} / ${fmt(c.active_90)}`, 'покупали за это время')}
        ${tile('sales', 'Средний чек', tg(s.avg_check), `${fmt(s.purchases)} покупок`)}
        ${tile('sales', 'Частота визитов', s.visits_per_active ? (Math.round(s.visits_per_active * 10) / 10).toLocaleString('ru-RU') + ' покупки' : '—', s.avg_days_between_visits >= 1 ? `на клиента · приходит раз в ${Math.round(s.avg_days_between_visits)} дн.` : 'в среднем на клиента за период')}
        ${tile('bonuses', 'Начислено бонусов', fmt(b.issued), pct(b.issued_share) + ' от оборота')}
        ${tile('bonuses', 'Списано бонусами', tg(b.redeemed), 'фактическая стоимость')}
        ${tile('bonuses', 'Стоимость программы', pct(b.program_cost_share), 'оборота оплачено бонусами')}
        ${tile('levels', 'Уровни', `${topLevel.share}% — ${esc(topLevel.name)}`, `${fmt(lv.chests_waiting)} подарков уровня ждут`)}
        ${tile('brands', 'Покупают в обоих', pct(br.both_share), `WeDrink ${pct(br.only_wd_share)} · DearBox ${pct(br.only_db_share)}`)}
        ${tile('brands', 'Переток', `→DB ${fmt(br.flow_period.wd_to_db)} · →WD ${fmt(br.flow_period.db_to_wd)}`, 'впервые купили во втором бренде')}
        ${tile('gifts', 'Подарки', `${fmt(g.used)} из ${fmt(g.issued)}`, 'выдано из открытых за период')}
        ${tile('referrals', 'Рефералы', `${fmt(r.converted)} из ${fmt(r.invited)}`, `купили · конверсия ${pct(r.conversion)}`)}
        ${A.birthdays ? tile('birthdays', 'Именинники месяца', fmt(A.birthdays.this_month), `${fmt(A.birthdays.used)} воспользовались · ${pct(A.birthdays.used_share)}`) : ''}
        ${A.sources ? tile('sources', 'Источники', A.sources[0] ? esc(A.sources[0].source) : '—', A.sources[0] ? `${fmt(A.sources[0].customers)} клиентов · метки ссылок` : '') : ''}
        ${A.hundredth && A.hundredth.enabled ? tile('hundredth', `Каждый ${fmt(A.hundredth.every)}-й`, `${fmt(A.hundredth.members)} участников`, `до подарка ещё ${fmt(A.hundredth.next_in)} · получили ${fmt(A.hundredth.winners.length)}`) : ''}
        ${tile('challenges', 'Челленджи', `${fmt(A.challenges.completed)} выполнили`, `${fmt(A.challenges.participants)} участвуют · +${fmt(A.challenges.bonus_paid)} бонусов`)}
        ${A.receipt_items.available ? tile('items', 'Популярные позиции', esc(A.receipt_items.items[0].name), `${fmt(A.receipt_items.items[0].qty)} шт. за период`)
          : tile('soon', 'Состав чека', 'скоро', 'когда касса начнёт его передавать')}
      </div>
      <div class="card" style="margin-top:10px;background:#FFF6DA;cursor:pointer" onclick="Adm.detail('bonuses')"><div class="muted small">Неиспользованные бонусы клиентов</div>
        <div style="font-size:30px;font-weight:900;margin-top:4px">${tg(b.liability)}</div>
        <div class="muted small" style="margin-top:4px">Это обязательство бизнеса: столько клиенты могут потратить бонусами.</div></div>
      <p class="muted small" style="margin:12px 4px 4px">Нажмите на показатель, чтобы открыть подробности.</p>`);
  }

  const DETAILS = {
    sources: () => `<h3>Источники</h3><p class="muted small">Метка из ссылки: ?src=instagram_wd на сайт или t.me/бот?start=src_qr_dearbox в Telegram.
        Запоминается только у новых клиентов.</p><div class="list">
        ${A.sources.map(x => row(esc(x.source), fmt(x.customers), `новых за период ${fmt(x.new)} · купили ${fmt(x.bought)}`)).join('')}</div>`,
    hundredth: () => `<h3>Каждый ${fmt(A.hundredth.every)}-й участник</h3><div class="list">
        ${row('Участников с первой покупкой', fmt(A.hundredth.members))}${row('До следующего подарка', fmt(A.hundredth.next_in))}</div>
        <div class="muted small" style="margin-top:12px">Получили подарок</div><div class="list">
        ${A.hundredth.winners.length ? A.hundredth.winners.map(w => row(esc(w.name || 'Без имени'), w.used ? 'выдан' : 'ждёт', `+7 ${esc(w.phone)} · ${Staff.when(w.at)}`)).join('')
          : '<p class="muted small">Пока никого.</p>'}</div>`,
    clients: () => `<h3>Клиенты</h3><div class="list">
        ${row('Всего в клубе', fmt(A.clients.total))}
        ${row('Новые за период', fmt(A.clients.new))}
        ${row('Активные за 7 дней', fmt(A.clients.active_7), 'хотя бы одна покупка')}
        ${row('Активные за 30 дней', fmt(A.clients.active_30))}
        ${row('Активные за 90 дней', fmt(A.clients.active_90))}
        ${row('Ещё ничего не покупали', fmt(A.clients.never_bought))}
        ${row('Вошли через Telegram', fmt(A.clients.with_telegram), 'им приходят уведомления')}
        ${row('Заполнили профиль', fmt(A.clients.profile_done))}</div>
      <div class="muted small" style="margin-top:12px">Новые регистрации</div>${chart(A.timeline, 'new', 'var(--db)')}`,
    sales: () => `<h3>Покупки</h3><div class="list">
        ${row('Оборот участников', tg(A.sales.turnover))}
        ${row('Покупок', fmt(A.sales.purchases))}
        ${row('Средний чек', tg(A.sales.avg_check))}
        ${row('Покупок на активного клиента', A.sales.visits_per_active.toLocaleString('ru-RU'))}
        ${row('Средний перерыв между покупками', A.sales.avg_days_between_visits != null ? A.sales.avg_days_between_visits + ' дн.' : '—', 'у тех, кто покупал больше одного раза')}
        ${row('WeDrink', tg(A.sales.by_brand.wd.turnover), fmt(A.sales.by_brand.wd.purchases) + ' покупок')}
        ${row('DearBox', tg(A.sales.by_brand.db.turnover), fmt(A.sales.by_brand.db.purchases) + ' покупок')}
        ${row('Возвраты', fmt(A.sales.refunds))}</div>
      <div class="muted small" style="margin-top:12px">Покупки</div>${chart(A.timeline, 'purchases', 'var(--wd)')}`,
    levels: () => {
      const max = Math.max(...A.levels.distribution.map(d => d.customers));
      return `<h3>Уровни</h3>
        ${A.levels.distribution.map(d => bar(`${d.level}. ${esc(d.name)} · ${d.cashback}%`, d.customers, max, 'var(--wd)', `${fmt(d.customers)} · ${d.share}%`)).join('')}
        <div class="muted small" style="margin-top:14px">Переходы за период (открытые уровни)</div><div class="list">
        ${A.levels.transitions.map(t => row('Уровень ' + t.step, fmt(t.count))).join('')}
        ${row('Подарков уровня не забрали', fmt(A.levels.chests_waiting), 'уровень достигнут, но гость ещё не открыл его в приложении')}</div>`;
    },
    bonuses: () => {
      const k = A.bonuses.issued_by_kind, names = { cashback: 'Кэшбэк', welcome: 'Приветственные', referral: 'За друзей', manual: 'Вручную', gift: 'Подарки', challenge: 'Челленджи' };
      return `<h3>Бонусы</h3><div class="list">
        ${row('Начислено за период', fmt(A.bonuses.issued), pct(A.bonuses.issued_share) + ' от оборота')}
        ${Object.keys(k).map(x => row('— ' + (names[x] || x), fmt(k[x]))).join('')}
        ${row('Списано бонусами', tg(A.bonuses.redeemed), 'фактическая стоимость программы')}
        ${row('Отменено кэшбэка при возвратах', fmt(A.bonuses.cashback_reversed))}
        ${row('Стоимость программы', pct(A.bonuses.program_cost_share), 'доля оборота, оплаченная бонусами')}
        ${row('Неиспользованный баланс', tg(A.bonuses.liability), 'обязательство на сегодня')}</div>
        <p>Стоимость подарков уровней сюда не входит: у подарков пока нет цены.</p>`;
    },
    brands: () => `<h3>Бренды</h3>
        ${bar('Только WeDrink', A.brands.only_wd, A.brands.buyers, 'var(--wd)', `${fmt(A.brands.only_wd)} · ${pct(A.brands.only_wd_share)}`)}
        ${bar('Только DearBox', A.brands.only_db, A.brands.buyers, 'var(--db)', `${fmt(A.brands.only_db)} · ${pct(A.brands.only_db_share)}`)}
        ${bar('В обоих брендах', A.brands.both, A.brands.buyers, 'var(--gold)', `${fmt(A.brands.both)} · ${pct(A.brands.both_share)}`)}
        <div class="muted small" style="margin-top:14px">Переток по месяцам — клиент впервые купил во втором бренде</div><div class="list">
        ${A.brands.flow_by_month.map(m => row(monthName(m.month), `→DearBox ${fmt(m.wd_to_db)} · →WeDrink ${fmt(m.db_to_wd)}`)).join('')}</div>`,
    gifts: () => `<h3>Подарки</h3><div class="list">
        ${row('Открыто уровней за период', fmt(A.gifts.issued))}
        ${row('Подарков выдано на кассе', fmt(A.gifts.used))}
        ${row('Ждут выдачи', fmt(A.gifts.active))}
        ${row('Сгорели неиспользованными', fmt(A.gifts.expired))}
        ${row('Используют за всё время', pct(A.gifts.used_share_all_time))}
        ${A.gifts.top_used.map(t => row('— ' + esc(t.title), fmt(t.count))).join('')}</div>`,
    birthdays: () => `<h3>Дни рождения</h3><div class="list">
        ${row('Именинников в этом месяце', fmt(A.birthdays.this_month), A.birthdays.ahead ? 'ещё впереди: ' + fmt(A.birthdays.ahead) : '')}
        ${row('Воспользовались подарком', fmt(A.birthdays.used), pct(A.birthdays.used_share) + ' · купили в свою неделю дня рождения')}
        ${row('Подарок сейчас', A.birthdays.enabled ? `кэшбэк ${A.birthdays.cashback}% · ±${A.birthdays.days} дн.` : 'выключен')}
        ${row('Клиентов без даты рождения', fmt(A.birthdays.without_date))}</div>
        <p class="muted small" style="margin-top:10px">Месяц — текущий календарный, по времени Казахстана, независимо от выбранного периода.</p>`,
    referrals: () => `<h3>Рефералы</h3><div class="list">
        ${row('Пришли по приглашению', fmt(A.referrals.invited), fmt(A.referrals.invited_period) + ' за период')}
        ${row('Сделали первую покупку', fmt(A.referrals.converted), 'конверсия ' + pct(A.referrals.conversion))}
        ${row('Бонусов выплачено пригласившим', fmt(A.referrals.bonus_paid))}
        ${A.referrals.top_inviters.map(t => row('— ' + esc(t.name), fmt(t.invited) + ' друзей')).join('')}</div>`,
    favorites: () => `<h3>Популярное в избранном</h3><div class="list">
        ${A.favorites.length ? A.favorites.map((f, i) => row(`${i + 1}. ${esc(f.item)}`, fmt(f.count))).join('') : '<p>Клиенты пока ничего не добавили в избранное.</p>'}</div>`,
    challenges: () => `<h3>Челленджи</h3><div class="list">
        ${A.challenges.items.length ? A.challenges.items.map(c => row(`${esc(c.emoji)} ${esc(c.title)}`, `${fmt(c.completed)} из ${fmt(c.participants)}`,
          `${monthDay(c.starts_on)} — ${monthDay(c.ends_on)} · завершили ${pct(c.completion)} начавших`)).join('') : '<p>Челленджей за этот период не было. Создать — в «Настройках».</p>'}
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
  const pokupok = n => n % 10 === 1 && n % 100 !== 11 ? 'покупка' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'покупки' : 'покупок';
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
          <div style="text-align:right"><b>${fmt(c.balance)}</b><div class="w">бонусов</div></div></div>`).join('')
        : '<div class="empty">Клиентов не найдено</div>'}</div>`);
  }

  async function customer(phone) {
    const [c, buys] = await Promise.all([api('/admin/customers/' + phone), api('/admin/purchases?limit=50&client=' + phone)]);
    modal(`<div class="next"><div class="chest pet-box"><img src="${esc(Staff.pet(c.level))}" alt=""></div>
        <div><b style="font-size:18px">${esc(c.name || 'Без имени')}</b><p>+7 ${c.phone}${c.telegram ? ' · Telegram ✓' : ''}</p>${c.employee ? `<span class="badge new">Сотрудник: ${esc(c.employee)}</span>` : ''}</div></div>
      <div class="card list" style="margin-top:12px">
        <div class="r"><div class="grow">Баланс</div><b>${fmt(c.balance)} бонусов</b></div>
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
            ${e.in_club ? `<div style="text-align:right"><b>${fmt(e.balance)}</b><div class="w">бонусов</div></div>` : ''}<div class="go">›</div></div>`).join('')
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
          <div class="r"><div class="grow">Аккаунт в клубе</div><b>${esc(e.level)} · ${fmt(e.balance)} бонусов</b></div>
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
              <div style="text-align:right"><b>${fmt(c.balance)}</b><div class="w">бонусов</div></div></div>`).join('') : '<div class="empty">В этой группе пока никого</div>'}</div>`);
      } catch (e) { toast(e.message); }
    },
    writeGroup(key) {
      const g = groupOf(key);
      modal(`<h3>${key === 'all' ? 'Сообщение всем участникам клуба' : `Сообщение группе «${esc(g.title)}»`}</h3>
        <p class="muted small">Придёт гостю в «Сообщения от клуба» (со значком +1), а ещё в Telegram и push — у кого они включены. Обычная рассылка — только гостям, согласившимся на акции и новинки; одному гостю — не больше ${GR.per_week} рассылок в неделю.</p>
        <textarea class="mini" id="bcT" maxlength="1000" rows="5" placeholder="Например: Новый вкус манго в WeDrink — приходите попробовать!"></textarea>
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
        const r = await api('/admin/broadcast', { method: 'POST', body: { group: key, text: $('#bcT').value.trim(), send: true, important: imp } });
        Staff.close(); toast(`Отправлено: ${fmt(r.will_get)} гостям`); customers().catch(fail);
      } catch (e) { $('#bcErr').textContent = e.message; b.disabled = false; }
    },
    journal() {
      const j = (GR && GR.journal) || [];
      modal(`<h3>Журнал рассылок</h3><div class="list" style="margin-top:8px;max-height:60vh;overflow-y:auto">${j.length ? j.map(x => `
        <div class="r"><div class="grow">${x.important ? '<span class="badge new">важное</span> ' : ''}${esc(x.text)}<div class="w">${when(x.at)} · ${esc(x.group_title)} · ${esc(x.actor || 'владелец')}</div></div>
          <div style="text-align:right"><b>${fmt(x.sent)}</b><div class="w">получили</div></div></div>`).join('') : '<div class="empty">Рассылок ещё не было</div>'}</div>`);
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
