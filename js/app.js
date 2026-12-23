/* Bubble Club — клиентское PWA (прототип без сервера).
   Данные хранятся на телефоне (localStorage); в рабочей версии они придут с сервера. */
(function () {
  'use strict';

  // ---------- Настройки клуба: в демо — эти, при работе с сервером — из админки (/config) ----------
  let LEVELS = [
    { n: 1, from: 0,      cb: 3, name: 'Bronze',   e: '🥉', gift: { title: 'Без подарка', brand: 'DearBox', e: '🎁' } },
    { n: 2, from: 5000,   cb: 4, name: 'Silver',   e: '🥈', gift: { title: 'Топпинг в подарок', brand: 'DearBox', e: '🧋' } },
    { n: 3, from: 30000,  cb: 5, name: 'Gold',     e: '🥇', gift: { title: 'Напиток до 1 000 ₸', brand: 'DearBox', e: '🥤' } },
    { n: 4, from: 70000,  cb: 6, name: 'Platinum', e: '💠', gift: { title: 'Подарок-сюрприз', brand: 'DearBox', e: '🎁', surprise: true } },
    { n: 5, from: 150000, cb: 7, name: 'Legend',   e: '👑', gift: { title: 'Подарок-сюрприз', brand: 'DearBox', e: '🎁', surprise: true } },
  ];
  let WELCOME_BONUS = 200;     // приветственные: при регистрации, только в DearBox (решение 03.12.2026)
  // Бренды и точки из настроек владельца (/config): название, включён ли, контакты точек
  let BRANDS = { wd: { name: 'WeDrink', on: true }, db: { name: 'DearBox', on: true } };
  let POINTS = [
    { name: 'WeDrink', brand: 'wd', about: 'Bubble tea, мороженое', address: 'Кокшетау, ТРЦ «Рио», ул. Сакена Жунусова 7/1, 2 этаж', phone: '+7 701 525 40 36', instagram: 'wedrink.rio.kokshe', gis: '' },
    { name: 'DearBox', brand: 'db', about: 'Тайский чай, кофе', address: 'Кокшетау, ТРЦ «Рио», ул. Сакена Жунусова 7/1, 2 этаж', phone: '+7 701 525 40 36', instagram: 'dearbox_kokshetau', gis: '' }];
  const bn = b => (BRANDS[b] && BRANDS[b].name) || (b === 'wd' ? 'WeDrink' : 'DearBox');
  const brandsOn = () => ['wd', 'db'].filter(b => !BRANDS[b] || BRANDS[b].on !== false);
  let HUNDREDTH = { enabled: true, every: 100, title: 'Напиток в подарок до 1 000 ₸' };   // акция «каждый N-й участник»
  let WELCOME_MODE = 'register';   // 'profile' — прежнее правило: за заполненный профиль
  let LEVEL_TERM = { months: 12, renew_visits: 10 };   // уровень держится год; столько покупок за год — продление
  let REFERRAL_BONUS = 200;    // пригласившему, после первой покупки друга
  let PROMOS = [], BIRTHDAY = { enabled: true, cashback: 10, days: 3 };
  let MAX_BONUS = 50;          // бонусами можно оплатить не больше этой доли чека, % (настройка владельца)
  const CHALLENGES = [
    { id: 'visits3', e: '🔥', title: '3 визита за неделю', reward: '+300 бонусов', cond: 'Сделайте 3 покупки в любом из брендов за 7 дней.', goal: 3, until: '01.12', bg: '#12A89D' },
    { id: 'both', e: '🤝', title: 'Два бренда', reward: 'Топпинг в подарок', cond: 'Купите хотя бы по одному напитку в WeDrink и в DearBox.', goal: 2, until: '15.12', bg: '#1E3FB4' },
    { id: 'super', e: '🍹', title: 'Хит недели', reward: 'Кэшбэк ×2 на покупку', cond: 'Попробуйте «Суперфруктовый чай» в WeDrink.', goal: 1, until: '01.12', bg: '#E8870E' },
  ];

  // ---------- Сервер ----------
  // Адрес из js/config.js; для проверки можно переопределить: localStorage 'club:api'
  const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
  const API_BASE = (store.get('club:api') || window.CLUB_API || '').replace(/\/$/, '');
  const LIVE = !!API_BASE;
  let session = store.get('club:session');
  let srvCfg = null;            // настройки сервера: включены ли вход по SMS и через Telegram
  // Открыто как мини-приложение внутри Telegram (кнопка в боте): Telegram сам передаёт подписанные данные о клиенте
  const TG = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData ? window.Telegram.WebApp : null;
  if (TG) {
    if (/^#tgWebApp/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search + '#/home');
    const sp = TG.initDataUnsafe && TG.initDataUnsafe.start_param;
    if (sp && /^FR\d{6}$/i.test(sp)) store.set('club:ref', sp.toUpperCase());
    if (sp && /^src_[\w-]{1,40}$/i.test(sp)) store.set('club:src', sp.slice(4));
    try {
      TG.ready(); TG.expand();
      const ny = document.documentElement.classList.contains('ny');      // новогоднее оформление (js/newyear.js) уже включилось
      TG.setHeaderColor(ny ? '#123F38' : '#0A736C'); TG.setBackgroundColor(ny ? '#EEF3F2' : '#F7F4EE');
      if (TG.setBottomBarColor) TG.setBottomBarColor('#FFFFFF');
    } catch (e) {}
  }
  const refFromLink = new URLSearchParams(location.search).get('ref');
  if (refFromLink) store.set('club:ref', refFromLink.slice(0, 16));
  // Метка источника (откуда пришёл клиент): запоминаем до входа, сервер сохраняет её только новым клиентам
  const srcFromLink = new URLSearchParams(location.search).get('src');
  if (srcFromLink && /^[\w-]{1,40}$/.test(srcFromLink)) store.set('club:src', srcFromLink);
  const authBody = extra => Object.assign({ ref: store.get('club:ref'), src: store.get('club:src') }, extra || {});

  async function api(path, opts = {}) {
    let res;
    try {
      res = await fetch(API_BASE + path, { method: opts.method || 'GET',
        headers: Object.assign({ 'Content-Type': 'application/json', 'Accept-Language': Lang.now }, session ? { Authorization: 'Bearer ' + session } : {}),
        body: opts.body ? JSON.stringify(opts.body) : undefined });
    } catch (e) { throw new Error(T`Нет связи с сервером. Проверьте интернет.`); }
    let cut = false;                 // ответ оборвался на середине: пустые данные вместо него стирали имя гостя (23.12.2026)
    const data = await res.json().catch(() => { cut = true; return {}; });
    if (res.status === 401 && session) { endSession(); throw new Error(T`Нужно войти заново`); }
    if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : res.status === 422 ? T`Проверьте введённые данные` : T`Ошибка сервера`);
    if (cut) throw new Error(T`Связь прервалась. Проверьте интернет и повторите.`);
    return data;
  }
  function endSession() { session = ''; store.set('club:session', ''); S = fresh(); save(); go('welcome'); }
  const isoToLocal = iso => { if (!iso) return ''; const d = new Date(iso);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const isoDay = d => d ? d.slice(8, 10) + '.' + d.slice(5, 7) : '';

  // Данные с сервера раскладываем в то же состояние, из которого рисуются экраны
  async function sync() {
    if (!LIVE || !session) return;
    const [me, hist, events, gifts, chat, favs] = await Promise.all([
      api('/me'), api('/me/history'), api('/me/events'), api('/me/gifts'), api('/me/chat'), api('/me/favorites')]);
    const challengesLive = await api('/me/challenges').catch(() => []);
    const inbox = await api('/me/inbox').catch(() => null);
    const notify = await api('/me/notify').catch(() => null);
    const sub = await pushSubscription().catch(() => null);
    syncLang(me);
    S.user = { phone: me.phone, name: me.name, birthday: me.birthday, gender: me.gender, telegram: me.telegram };
    S.profileDone = me.profile_done; S.balance = me.balance; S.spent = me.spent; S.opened = me.opened_level;
    S.live = { cashback: me.cashback, chest: me.chest_ready, left: me.left_to_next, code: me.client_code, ref: me.ref_code,
      bday: me.birthday_cashback || 0, bdayUntil: me.birthday_until || null, boost: me.boost || null, lvlcb: me.cashback_level || 0,
      qrSecret: me.qr_secret || '', qrStep: me.qr_step || 30,
      // Часы телефона отстают или спешат больше чем на 5 с — QR считаем по времени сервера (касса принимает −60…+30 с,
      // иначе «QR-код устарел»; поправка сохраняется и работает без интернета)
      clockSkew: me.server_time && Math.abs(me.server_time * 1000 - Date.now()) > 5000 ? Math.round(me.server_time * 1000 - Date.now()) : 0,
      consentRequired: !!me.consent_required, consentVersion: me.consent_version || '', legalVersion: me.legal_version || '', marketing: !!me.marketing,
      welcomeLeft: me.welcome_left || 0, levelUntil: me.level_until || null, renewLeft: me.renew_left || 0, renewVisits: me.renew_visits || 0,
      challenges: challengesLive };
    // история — по журналу бонусов: покупки и все прочие начисления (профиль, друг, челлендж, подарок, от клуба)
    S.hist = hist.map(h => h.type === 'bonus'
      ? { bonus: true, e: h.emoji, title: h.title, at: isoToLocal(h.at), plus: Math.max(h.amount, 0), minus: Math.max(-h.amount, 0) }
      : { brand: h.brand, place: h.place, at: isoToLocal(h.at), sum: h.total, refunded: h.refunded, items: h.items || [],
        plus: h.plus ?? (h.refunded ? 0 : h.cashback), minus: h.minus ?? (h.refunded ? 0 : h.bonus_used) });
    S.events = events.slice().reverse().map(e => ({ e: e.emoji, text: e.text, at: isoToLocal(e.at) }));
    S.gifts = gifts.filter(g => !g.expired || g.used).map(g => ({ id: g.id, e: g.emoji, title: g.title, brand: g.brand, src: g.source,
      desc: g.description || '', image: g.image || '',
      until: isoDay(g.valid_until), code: g.code, used: g.used }));
    S.chat = chat.map(m => ({ from: m.author === 'client' ? 'me' : 'them', text: m.text, at: isoToLocal(m.at) }));
    if (inbox) S.inbox = inbox.map(m => ({ e: m.emoji, text: m.text, at: isoToLocal(m.at), isNew: !!m.new }));
    S.unread = { inbox: me.unread_inbox || 0, chat: me.unread_chat || 0 };
    S.favs = favs;
    if (notify) { S.notif.tg = notify.telegram_linked && notify.telegram; S.notif.tgLinked = notify.telegram_linked; }
    S.notif.push = !!sub && Notification.permission === 'granted';
    save();
  }
  // Язык гостя хранит и сервер: на нём приходят уведомления и сообщения бота. На новом телефоне, где язык ещё не
  // выбирали, берём сохранённый; если выбран здесь — запоминаем на сервере
  function syncLang(me) {
    if (!('lang' in me)) return;                                       // сервер ещё без языков
    if (me.lang && !Lang.chosen && me.lang !== Lang.now) A.lang(me.lang, true);
    else if ((me.lang || 'ru') !== Lang.now) api('/me/lang', { method: 'PUT', body: { lang: Lang.now } }).catch(() => {});
  }
  // Не перерисовываем экран, пока клиент что-то набирает — иначе текст сотрётся
  const typing = () => { const el = document.activeElement; return !!el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && !!el.value; };
  function refresh() { if (LIVE && session) sync().then(() => { if (!typing()) render(); }).catch(e => toast(e.message)); }
  async function afterLogin(token) {
    session = token; store.set('club:session', token); store.set('club:ref', ''); store.set('club:src', '');
    const onboarded = S.onboarded; S = fresh(); S.onboarded = onboarded;
    await sync();
    if (S.profileDone) S.onboarded = true;     // старый клиент на новом телефоне — без повторного знакомства
    save(); go(S.profileDone ? 'home' : 'setup');
    // Уведомления на этом телефоне были включены до выхода — включаем для того, кто вошёл (выключить можно в профиле)
    if (S.profileDone && store.get('club:push') && pushSupported() && Notification.permission === 'granted') {
      enablePush().then(() => { store.set('club:push', ''); S.notif.push = true; save(); }).catch(() => {});
    }
  }

  function applyConfig(c) {
    if (Array.isArray(c.levels) && c.levels.length) LEVELS = c.levels;
    if (c.welcome_bonus != null) WELCOME_BONUS = c.welcome_bonus;
    if (c.welcome_mode) WELCOME_MODE = c.welcome_mode;
    if (c.hundredth) HUNDREDTH = c.hundredth;
    if (c.brands && c.brands.wd) BRANDS = c.brands;
    if (Array.isArray(c.points) && c.points.length) POINTS = c.points;
    if (!brandsOn().includes(menuBrand)) menuBrand = brandsOn()[0];
    if (c.level_term) LEVEL_TERM = c.level_term;
    if (c.referral_bonus != null) REFERRAL_BONUS = c.referral_bonus;
    if (c.birthday) BIRTHDAY = c.birthday;
    if (c.max_bonus_percent != null) MAX_BONUS = c.max_bonus_percent;
    PROMOS = c.promos || [];
    if (c.menu) window.MENU = c.menu;           // меню из админки; иначе — вшитое в js/data.js
  }
  // Челленджи: в демо — показательные, с сервером — настоящие, с прогрессом клиента
  const BRAND_IN = { wd: ' в WeDrink', db: ' в DearBox', '': ' в любом из брендов' };
  function challenges() {
    if (!LIVE) return CHALLENGES.map(ch => { const p = Math.min(S.ch[ch.id] || 0, ch.goal); return Object.assign({}, ch, { p, done: p >= ch.goal }); });
    return ((S.live && S.live.challenges) || []).map(ch => {
      const until = ch.ends_on.slice(8, 10) + '.' + ch.ends_on.slice(5, 7);
      const auto = ch.kind === 'spend' ? T`Купите на ${fmt(ch.goal)} ₸${tr(BRAND_IN[ch.brand])} до ${until}.`
        : ch.kind === 'both_brands' ? T`Купите хотя бы по одному напитку в WeDrink и в DearBox.`
        : T`Сделайте ${ch.goal} ${pl(ch.goal, T`покупку`, T`покупки`, T`покупок`)}${tr(BRAND_IN[ch.brand])} до ${until}.`;
      return { id: 's' + ch.id, e: ch.emoji, title: ch.title, cond: ch.description || auto, goal: ch.goal, until,
        reward: ch.reward_label || (ch.reward_bonus ? `+${bon(ch.reward_bonus)}` : ch.reward_text), spend: ch.kind === 'spend',
        bg: ch.color || '#12A89D', p: ch.progress, done: ch.done };
    });
  }
  const chCount = ch => ch.spend ? T`${fmt(ch.p)} из ${fmt(ch.goal)} ₸` : T`${ch.p} из ${ch.goal}`;

  // ---------- Push-уведомления на телефон ----------
  // В мини-приложении Telegram push не работает; на iPhone — только с экрана «Домой» (iOS 16.4+)
  const pushSupported = () => !TG && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const pushKey = () => srvCfg && srvCfg.push_key;
  function b64ToBytes(b64) {
    const s = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(s, c => c.charCodeAt(0));
  }
  async function pushSubscription() {
    if (!pushSupported()) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? reg.pushManager.getSubscription() : null;
  }
  async function enablePush() {
    if (!pushSupported()) throw new Error(isIOS ? T`Сначала добавьте приложение на экран «Домой» — тогда iPhone разрешит уведомления` : T`Этот браузер не поддерживает уведомления`);
    if (!pushKey()) throw new Error(T`Уведомления пока не настроены на сервере`);
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(T`Разрешение не выдано — включите уведомления для сайта в настройках телефона`);
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(pushKey()) });
    await api('/me/push', { method: 'POST', body: sub.toJSON() });
  }
  async function disablePush() {
    const sub = await pushSubscription();
    if (sub) { await api('/me/push', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => {}); await sub.unsubscribe(); }
  }

  // Выход из аккаунта token: сервер закрывает вход и забывает push этого телефона, браузер отписывается — иначе личные
  // уведомления приходили бы и после выхода. Запрос — мимо api(): к этому времени session уже может быть другой
  async function leave(token) {
    const sub = await pushSubscription().catch(() => null);
    if (sub) { store.set('club:push', '1'); await sub.unsubscribe().catch(() => {}); }   // вернётся на этот телефон — включим снова
    await fetch(API_BASE + '/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ endpoint: sub ? sub.endpoint : '' }) }).catch(() => {});
  }

  // Картинки: загруженные владельцем (/media/… на сервере клуба), иначе значок уровня img/levels/1..5.webp
  // (бронзовая медаль, серебряная розетка, золотой шестиугольник, бриллиант Platinum, корона Legend)
  const media = u => u && u.startsWith('/media/') ? API_BASE + u : (u || '');
  const LEVEL_COLORS = ['#B8733A', '#8E99A8', '#D9A11C', '#5E7FA3', '#7E3FB0'];   // Bronze, Silver, Gold, Platinum, Legend
  const lvlColor = l => LEVEL_COLORS[((l ? l.n : 1) - 1) % LEVEL_COLORS.length];
  const petSrc = l => l && l.image ? media(l.image) : 'img/levels/' + (l ? l.n : 1) + '.webp';
  // Карта на главной — в цвет уровня: сплошной, CSS затемняет его, чтобы белый текст читался (.hero, --lvl)
  // Карта уровня как на макетах владельца: светлый центр и тёмный край своего цвета, тёмный текст кнопки QR
  const LEVEL_CARD = [['#BC6C3C', '#6A3317', '#5A2A12'], ['#A6B1C0', '#5B6676', '#2E3540'], ['#D8A63E', '#8A5A10', '#5A3A08'],
    ['#7892B2', '#3B4F6D', '#22324A'], ['#8C46AA', '#3D1555', '#3D1555']];
  const heroBg = l => { const [hl, hd, ht] = LEVEL_CARD[((l ? l.n : 1) - 1) % LEVEL_CARD.length]; return `--lvl:${lvlColor(l)};--hl:${hl};--hd:${hd};--ht:${ht}`; };

  function tgWebAppRequest() {
    return api('/auth/telegram/webapp', { method: 'POST', body: authBody({ initData: TG.initData }) });
  }

  // ---------- Состояние ----------
  const KEY = 'club:v2';
  let S = load();
  function fresh() {
    return { user: null, profileDone: false, onboarded: false, spent: 0, balance: 0, opened: 1,
      events: [], hist: [], favs: [], gifts: [], chat: [], inbox: [], unread: { inbox: 0, chat: 0 }, ch: { visits3: 0, both: 0, super: 0 },
      notif: { push: false, tg: false }, installHidden: false };
  }
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return Object.assign(fresh(), JSON.parse(raw)); } catch (e) {}
    return fresh();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  // Демо-история, чтобы прототип не выглядел пустым
  function seedDemo() {
    S.spent = 16400; S.balance = 1240; S.opened = 2;
    S.hist = [
      { brand: 'wd', place: 'WeDrink', at: '26.11 18:42', sum: 1800, plus: 126, minus: 0, items: [{ name: 'Молочный чай с тапиокой', qty: 2, price: 900 }] },
      { brand: 'db', place: 'DearBox · ТРЦ «Рио»', at: '22.11 13:10', sum: 2400, plus: 168, minus: 0,
        items: [{ name: 'Тайский Попкорн', qty: 1, price: 1300 }, { name: 'Сырный Тай', qty: 1, price: 1100 }] },
      { brand: 'wd', place: 'WeDrink', at: '18.11 19:05', sum: 1500, plus: 0, minus: 500 },
      { brand: 'db', place: 'DearBox · ТРЦ «Рио»', at: '09.11 16:30', sum: 3200, plus: 224, minus: 0 },
    ];
    S.events = [
      { e: '⬆️', text: 'Новый уровень 2 — Пингвин', at: '02.10' },
      { e: '🎁', text: 'Подарок уровня: мороженое в рожке', at: '02.10' },
      { e: '🔥', text: 'Новый челлендж: 3 визита за неделю', at: '24.11' },
    ];
    S.gifts = [{ id: 'g1', e: '🍦', title: 'Мороженое в рожке', brand: 'WeDrink', until: '31.12', code: 'GF-2210', used: false }];
    S.ch = { visits3: 2, both: 1, super: 0 };
    S.favs = ['Суперфруктовый чай', 'Тайский Попкорн'];
    S.chat = [{ from: 'them', text: 'Добро пожаловать в клуб! Здесь можно написать нам отзыв, предложение или вопрос — отвечает администрация клуба.', at: '02.09' }];
    S.inbox = [{ e: '🎁', text: 'Ваши 200 бонусов ждут вас в DearBox! Загляните на первый напиток.', at: '03.09', isNew: true }];
    S.unread = { inbox: 1, chat: 0 };
  }

  // Анимации — js/motion.js. Если файл не загрузился, приложение работает без них
  const M = window.Motion || new Proxy({ on: false }, { get: (o, k) => k in o ? o[k] : () => null });

  // ---------- Помощники ----------
  const $ = s => document.querySelector(s);
  const fmt = n => Math.round(n).toLocaleString('ru-RU').replace(/ /g, ' ');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const now = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const levelBySpent = s => [...LEVELS].reverse().find(l => s >= l.from);
  const cur = () => LEVELS[S.opened - 1];
  const nextLevel = () => LEVELS[S.opened];
  const chestReady = () => LIVE ? !!(S.live && S.live.chest) : levelBySpent(S.spent).n > S.opened;
  const cashbackNow = () => LIVE && S.live ? S.live.cashback : cur().cb;
  // Слово при числе: 1 бонус, 2 бонуса, 11 бонусов, 21 бонус
  const pl = (n, one, few, many) => { n = Math.abs(Math.round(n)) % 100; return n % 10 === 1 && n !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n < 12 || n > 14) ? few : many; };
  // «за 2 дня до и 2 дня после дня рождения» — сколько дней, задаёт владелец в админке
  const dn = n => pl(n, T`день`, T`дня`, T`дней`);
  const bdayPeriod = () => BIRTHDAY.days ? T`за ${BIRTHDAY.days} ${dn(BIRTHDAY.days)} до и ${BIRTHDAY.days} ${dn(BIRTHDAY.days)} после дня рождения` : T`в день рождения`;
  // Процент уровня на главной; подарочный кэшбэк на день рождения — отдельной плашкой, а не вместо него (решение 03.12.2026)
  const levelCashback = () => (LIVE && S.live && S.live.lvlcb) || cur().cb;
  const bdayActive = () => !!(LIVE && S.live && S.live.bday && S.live.bdayUntil);
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const ddmm = d => String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0');
  // «с 08.12 по 12.12» — ближайший (или идущий) период по дню рождения клиента
  function bdayDates() {
    const b = S.user && S.user.birthday;
    if (!b) return '';
    const day = 864e5, now = new Date(); now.setHours(0, 0, 0, 0);
    for (const y of [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]) {
      let bd = new Date(y, +b.slice(5, 7) - 1, +b.slice(8, 10));
      if (bd.getMonth() !== +b.slice(5, 7) - 1) bd = new Date(y, 2, 1);        // 29 февраля в невисокосный год
      const end = new Date(bd.getTime() + BIRTHDAY.days * day);
      if (end >= now) return BIRTHDAY.days ? T`с ${ddmm(new Date(bd.getTime() - BIRTHDAY.days * day))} по ${ddmm(end)}` : ddmm(bd);
    }
    return '';
  }
  // День рождения — день и месяц, без года (на сервер уходит 2000-ММ-ДД); поле необязательное
  function bdayField(u, locked, noHint) {
    const b = u.birthday || '', d = b ? +b.slice(8, 10) : 0, m = b ? +b.slice(5, 7) : 0;
    const opts = (n, sel, label) => `<option value="">${label}</option>` + Array.from({ length: n }, (_, i) => i + 1)
      .map(i => `<option value="${i}" ${i === sel ? 'selected' : ''}>${n === 12 ? tr(MONTHS[i - 1]) : i}</option>`).join('');
    return `<div class="field"><label>${T`День рождения (необязательно)`}</label>
      <div style="display:flex;gap:8px"><select class="input" id="bdD" style="flex:1" ${locked ? 'disabled' : ''}>${opts(31, d, T`День`)}</select>
      <select class="input" id="bdM" style="flex:2" ${locked ? 'disabled' : ''}>${opts(12, m, T`Месяц`)}</select></div>
      <p class="muted small" style="margin:6px 2px 0">${locked ? T`Дата указывается один раз. Ошиблись — напишите в «Написать клубу», администрация исправит.`
          : BIRTHDAY.enabled && !noHint ? T`Укажите дату рождения и получите ${BIRTHDAY.cashback}% бонусами в неделю дня рождения.` : ''}</p></div>`;
  }
  // '2000-ММ-ДД', '' (не указан) или null (выбрали только день или только месяц, либо 31 апреля)
  function bdayValue() {
    const d = +($('#bdD') || {}).value || 0, m = +($('#bdM') || {}).value || 0;
    if (!d && !m) return '';
    if (!d || !m || d > new Date(2000, m, 0).getDate()) return null;
    return `2000-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  // Иконки интерфейса — контуры lucide (lucide.dev, ISC), встроены, чтобы не тянуть библиотеку
  const ICONS = {
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
    rows: '<rect width="18" height="7" x="3" y="3" rx="1.5"/><rect width="18" height="7" x="3" y="14" rx="1.5"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3"/><path d="M12 8v3"/><path d="M17 8v3"/><path d="M7 4h.01"/><path d="M12 4h.01"/><path d="M17 4h.01"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    doc: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    mobile: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
    coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
    reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    promo: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
    share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/>',
    plussq: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 12h8"/><path d="M12 8v8"/>',
    dotsv: '<circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    cup: '<path d="m6 8 1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8"/><path d="M5 8h14"/><path d="M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0"/><path d="m12 8 1-6h2"/>',
  };
  const ic = (name, cls) => `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  // Фирменная точка: бирюзовая — WeDrink, синяя — DearBox, золотая — сам клуб
  const dot = b => `<span class="brand-dot ${b === 'wd' ? 'wd' : b === 'db' ? 'db' : 'club'}"></span>`;
  const unreadGifts = () => S.gifts.filter(g => !g.used).length;
  // Непрочитанные сообщения от клуба и ответы в «Написать клубу» — значок «+N» в профиле и точка на вкладке
  const unread = k => (S.unread && S.unread[k]) || 0;
  const unreadMsgs = () => unread('inbox') + unread('chat');
  const newBadge = n => n ? `<span class="badge new">+${n}</span>` : '';
  const fullDate = d => d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '';
  const bonusov = n => pl(n, T`бонус`, T`бонуса`, T`бонусов`);
  const bon = n => `${fmt(n)} ${bonusov(n)}`;                      // «200 бонусов»
  const pokupok = n => pl(n, T`покупка`, T`покупки`, T`покупок`);
  // «Silver до 05.12.2027 · ещё 3 покупки до продления» (с сервера; у первого уровня срока нет)
  function levelTerm() {
    const L = S.live;
    if (!LIVE || !L || !L.levelUntil) return '';
    const tail = L.renewLeft ? T`ещё ${L.renewLeft} ${pokupok(L.renewLeft)} до продления` : T`уровень продлится ещё на год`;
    return T`${esc(cur().name)} до ${fullDate(L.levelUntil)} · ${tail}`;
  }
  const welcomeLeft = () => LIVE ? ((S.live && S.live.welcomeLeft) || 0) : 0;
  const giftLine = g => g.surprise ? T`Подарок-сюрприз в DearBox — узнаете, когда откроете уровень` : `${esc(tr(g.title)).replace(/(\d) (?=[\d₸])/g, '$1\u00a0')}${g.brand ? ' · ' + esc(tr(g.brand)) : ''}`;
  const cost = (p, from) => from ? T`от ${fmt(p)} ₸` : `${fmt(p)} ₸`;
  // Переключатель языка: на первом экране, на экране согласия и в профиле. Названия языков — на них самих
  const langSw = () => `<div class="lang" role="group" aria-label="Тіл / Язык">${[['kk', 'Қазақша'], ['ru', 'Русский']]
    .map(([k, t]) => `<button lang="${k}" class="${Lang.now === k ? 'on' : ''}" aria-pressed="${Lang.now === k}" onclick="A.lang('${k}')">${t}</button>`).join('')}</div>`;
  // Кнопка на главной: на ней язык, который включится (KZ в русской версии, RU в казахской)
  const langBtn = () => { const [k, t, full] = Lang.now === 'kk' ? ['ru', 'RU', 'Русский'] : ['kk', 'KZ', 'Қазақша'];
    return `<button class="icon-btn lang-btn" lang="${k}" onclick="A.lang('${k}')" aria-label="${full}" title="${full}">${t}</button>`; };
  let toastTimer;
  function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2200); }
  // Тот же адрес не вызывает hashchange (мини-приложение Telegram открывается сразу на #/home) — рисуем сами
  function go(path) { if (location.hash === '#/' + path) render(); else location.hash = '#/' + path; }
  function back(fallback) { if (history.length > 1) history.back(); else go(fallback || 'home'); }
  function bar(title, fallback) { return `<div class="bar"><button class="back" onclick="A.back('${fallback || 'home'}')" aria-label="${T`Назад`}">${ic('left')}</button><h1>${title}</h1></div>`; }
  function phoneMask(p) { return p ? `+7 ${p.slice(0, 3)} ••• ${p.slice(6, 8)} ${p.slice(8, 10)}` : ''; }
  function clientCode() { if (LIVE && S.live) return S.live.code; const p = (S.user && S.user.phone) || '0000000000'; return 'C' + p.slice(2, 10); }
  // Меняющийся QR (сервер: app/qr.py): из секрета клиента каждые 30 секунд считаем 6 цифр, как одноразовые коды банков
  // (HMAC-SHA256 от номера 30-секундного окна). Работает без интернета. В QR — «C12345678-483920». По снимку экрана
  // бонусы не потратить: через минуту код уже не примут. Без секрета (демо, старая сессия) — постоянный код, по нему касса только начисляет.
  let qrKey = null, qrKeyFor = '';
  async function qrCode() {
    const secret = LIVE && S.live && S.live.qrSecret, step = (S.live && S.live.qrStep) || 30;
    const now = Date.now() + ((S.live && S.live.clockSkew) || 0);
    const counter = Math.floor(now / 1000 / step);
    if (!secret || !(window.crypto && crypto.subtle)) return { text: clientCode(), left: 0, step };
    if (qrKeyFor !== secret) {
      const raw = new Uint8Array(secret.match(/../g).map(h => parseInt(h, 16)));
      qrKey = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); qrKeyFor = secret;
    }
    const msg = new DataView(new ArrayBuffer(8)); msg.setUint32(0, Math.floor(counter / 2 ** 32)); msg.setUint32(4, counter >>> 0);
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', qrKey, msg.buffer)), o = mac[31] & 15;
    const n = ((mac[o] & 127) << 24 | mac[o + 1] << 16 | mac[o + 2] << 8 | mac[o + 3]) % 1000000;
    return { text: clientCode() + '-' + String(n).padStart(6, '0'), left: step - (now / 1000) % step, step, counter };
  }
  // Ссылка-приглашение — всегда на сайт клуба (решение владельца 17.12.2026; раньше вела в бота Telegram).
  // Код друга запоминается (club:ref) и уходит на сервер при любом входе, в том числе через Telegram (authBody)
  function inviteLink() { return location.origin + location.pathname + '?ref=' + refCode(); }
  function refCode() { return LIVE && S.live ? S.live.ref : 'FR' + ((S.user && S.user.phone) || '000000').slice(4, 10); }

  // ---------- Вход ----------
  let pendingPhone = '', otpCode = '', otpSent = false;
  const V = {};

  V.welcome = () => `
    <div class="auth">
      <img class="logo" src="icons/icon-512.png" alt="Bubble Club">
      <div class="lang-top">${langSw()}</div>
      <h1>Bubble Club</h1>
      <p class="lead">${T`Клуб WeDrink и DearBox: один на два места. Копите бонусы в обоих и тратьте где удобно.`}</p>
      <div class="perks">
        <div class="perk">${ic('coins')}${T`Кэшбэк от ${LEVELS[0].cb}% до ${LEVELS[LEVELS.length - 1].cb}% бонусами`}</div>
        ${WELCOME_MODE === 'register' && WELCOME_BONUS ? `<div class="perk">${ic('gift')}${T`${bon(WELCOME_BONUS)} на первый напиток в DearBox`}</div>` : ''}
        ${HUNDREDTH.enabled ? `<div class="perk">${ic('cup')}${T`Каждый ${HUNDREDTH.every}-й новый участник — напиток в подарок в DearBox`}</div>` : ''}
        <div class="perk">${ic('gift')}${T`Подарок на каждом новом уровне`}</div>
        <div class="perk"><span class="pair">${dot('wd')}${dot('db')}</span>${T`Один баланс для WeDrink и DearBox`}</div>
      </div>
      <div class="spacer"></div>
      ${!LIVE || !srvCfg || srvCfg.telegram ? `<button class="btn tg" onclick="A.tgLogin()">${T`Войти через Telegram`}</button>` : ''}
      ${LIVE && !TG && srvCfg && srvCfg.whatsapp ? `<button class="btn wa" onclick="A.waLogin()">${T`Войти через WhatsApp`}</button>` : ''}
      ${!TG && (!LIVE || !srvCfg || srvCfg.sms) ? `<button class="btn ghost" onclick="A.go(\'phone\')">${T`Войти по номеру телефона`}</button>` : ''}
      <div class="legal">${T`После входа попросим согласие с <a href="#/terms">пользовательским соглашением</a> и <a href="#/privacy">политикой конфиденциальности</a>.`}</div>
    </div>`;

  V.phone = () => `
    <div class="auth">
      <button class="back" style="margin-left:-10px" onclick="A.back('welcome')" aria-label="${T`Назад`}">${ic('left')}</button>
      <h1 style="margin-top:10px">${T`Ваш номер телефона`}</h1>
      <p class="lead">${T`Отправим SMS с кодом. Номер — ваш ключ к бонусам.`}</p>
      <div class="field"><input class="input" id="ph" inputmode="tel" autocomplete="tel" placeholder="+7 (7__) ___-__-__" value="${pendingPhone ? A.prettyPhone(pendingPhone) : '+7 '}" oninput="A.onPhone(this)"></div>
      <div class="error" id="err"></div>
      <div class="spacer"></div>
      <button class="btn main" id="sendBtn" onclick="A.sendCode()" ${pendingPhone.length === 10 ? '' : 'disabled'}>${T`Получить код`}</button>
    </div>`;

  V.otp = () => `
    <div class="auth">
      <button class="back" style="margin-left:-10px" onclick="A.back('phone')" aria-label="${T`Назад`}">${ic('left')}</button>
      <h1 style="margin-top:10px">${T`Код из SMS`}</h1>
      <p class="lead">${T`Отправили на ${A.prettyPhone(pendingPhone)}`}</p>
      <div class="otp">${[0, 1, 2, 3].map(i => `<input inputmode="numeric" ${i ? '' : 'autocomplete="one-time-code"'} maxlength="4" data-i="${i}" oninput="A.onOtp(this)" onkeydown="A.otpKey(event,this)">`).join('')}</div>
      <div class="error" id="err"></div>
      ${otpCode ? `<div class="hint">${T`Проверочный режим: код <b>${otpCode}</b> — SMS пока не отправляются`}</div>` : ''}
      <div class="hint" id="resend">${T`Отправить ещё раз через 30 с`}</div>
    </div>`;

  V.setup = () => {
    const u = S.user || {};
    return `
    <div class="auth">
      <h1>${T`Расскажите о себе`}</h1>
      <p class="lead">${T`Чтобы поздравлять с днём рождения и присылать подходящие акции.`}</p>
      <div class="field"><label>${T`Имя (необязательно)`}</label><input class="input" id="nm" value="${esc(u.name || '')}" placeholder="${T`Как к вам обращаться`}"></div>
      ${bdayField(u, false)}
      <div class="field"><label>${T`Пол`}</label><div class="seg" id="sx">
        <button class="${u.gender === 'f' ? 'on' : ''}" onclick="A.pickSex('f')">${T`Женский`}</button>
        <button class="${u.gender === 'm' ? 'on' : ''}" onclick="A.pickSex('m')">${T`Мужской`}</button></div></div>
      ${WELCOME_MODE === 'profile' && WELCOME_BONUS ? `<div class="bonus-note">${ic('gift')}${T`+${bon(WELCOME_BONUS)} за заполненный профиль`}</div>` : ''}
      <div class="error" id="err"></div>
      <div class="spacer"></div>
      <button class="btn main" onclick="A.saveSetup()">${T`Продолжить`}</button>
    </div>`;
  };

  // Листы знакомства (переписаны 17.12.2026 по просьбе владельца): первый — одна крупная фраза; цифры — из настроек (/config)
  const slides = () => [
    { art: () => '<img class="art-logo" src="icons/icon-512.png" alt="">', t: T`WeDrink и DearBox — общие бонусы и общий уровень`, d: '' },
    WELCOME_MODE === 'register' && WELCOME_BONUS && { art: () => `<div class="big-chest">${ic('gift')}</div>`,
      t: T`${bon(WELCOME_BONUS)} в подарок за регистрацию`,
      d: T`С каждой покупки возвращаем ${LEVELS[0].cb === LEVELS[LEVELS.length - 1].cb ? LEVELS[0].cb + '%' : T`от ${LEVELS[0].cb}% до ${LEVELS[LEVELS.length - 1].cb}%`} бонусами: 1 бонус = 1 ₸. Подарочные бонусы можно потратить в DearBox.` },
    // Два листа про уровни слиты в один (решение владельца 17.12.2026)
    { art: () => `<div class="ladder">${LEVELS.map((l, i) => `<div><i style="height:${32 + i * 22}px;background:${lvlColor(l)}"></i><span>${l.cb}%</span></div>`).join('')}</div>`,
      t: T`Больше покупок — выше кэшбэк и подарки`,
      d: T`5 уровней: Bronze, Silver, Gold, Platinum и Legend. Уровень зависит от покупок за 12 месяцев. На каждом новом — больше кэшбэк и подарок в DearBox.` },
    BIRTHDAY.enabled && { art: () => `<div class="big-chest">${ic('cake')}</div>`,
      t: T`${BIRTHDAY.days === 3 ? T`В неделю дня рождения` : T`В день рождения`} — кэшбэк ${BIRTHDAY.cashback}%`,
      d: T`${BIRTHDAY.days ? bdayPeriod()[0].toUpperCase() + bdayPeriod().slice(1) : T`В день рождения`} вы получаете ${BIRTHDAY.cashback}% бонусами со всех покупок. Нужно только указать дату рождения.` },
  ].filter(Boolean);
  let slide = 0;
  V.onboarding = () => {
    const SLIDES = slides(); slide = Math.min(slide, SLIDES.length - 1);
    const s = SLIDES[slide];
    return `
    <div class="auth">
      <div style="text-align:right"><button class="link" onclick="A.finishOnboarding()">${T`Пропустить`}</button></div>
      <div class="slide"><div class="art">${s.art()}</div><h1>${s.t}</h1>${s.d ? `<p class="lead">${s.d}</p>` : ''}</div>
      <div class="spacer"></div>
      <div class="dots">${SLIDES.map((_, i) => `<i class="${i === slide ? 'on' : ''}"></i>`).join('')}</div>
      <button class="btn main" onclick="A.nextSlide()">${slide < SLIDES.length - 1 ? T`Дальше` : T`Начать`}</button>
    </div>`;
  };

  // ---------- Добро пожаловать (решение владельца 14.12.2026) ----------
  // Сразу после знакомства — до трёх шагов, каждый можно пропустить: значок на экран «Домой», уведомления,
  // день рождения. Шаги, которые уже сделаны или здесь невозможны, не показываем.
  function startSteps() {
    const steps = [];
    if (!standalone) steps.push('install');
    // На iPhone push работает только с экрана «Домой», в Telegram — нет (там сообщения шлёт бот)
    if (!TG && 'Notification' in window && Notification.permission === 'default' && !(isIOS && !standalone)
        && (!LIVE || (pushSupported() && pushKey()))) steps.push('push');
    if (BIRTHDAY.enabled && !(S.user || {}).birthday) steps.push('bday');
    return steps;
  }
  // Как добавить значок: Android Chrome — одна кнопка, iPhone — по шагам в Safari, Telegram — открыть в браузере
  function installHow() {
    const how = rows => `<div class="how">${rows.map(([i, t], n) => `<div class="st"><span class="n">${n + 1}</span><span class="i">${i}</span><span>${t}</span></div>`).join('')}</div>`;
    if (standalone) return `<div class="bonus-note">${ic('check')}${T`Клуб уже на экране «Домой»`}</div>`;
    if (TG) return `<p class="lead">${T`Значок клуба будет рядом с другими приложениями — QR для кассы откроется в одно касание.`}</p>
      <p class="lead" style="margin-top:8px">${T`Из Telegram значок не добавить: нажмите «Открыть в браузере», там покажем, как это сделать. Входить заново не нужно.`}</p>
      <button class="btn main" style="margin-top:16px" onclick="A.openInBrowser()">${T`Открыть в браузере`}</button>`;
    if (deferredPrompt) return `<p class="lead">${T`Одно нажатие — и значок клуба появится на главном экране, рядом с другими приложениями.`}</p>
      <button class="btn main" style="margin-top:16px" onclick="A.install()">${T`Добавить на главный экран`}</button>`;
    if (isIOS && /CriOS|FxiOS|EdgiOS|YaBrowser|OPiOS/.test(navigator.userAgent))
      return `<p class="lead">${T`На iPhone значок добавляется только из Safari. Откройте эту страницу в Safari и вернитесь сюда.`}</p>`;
    // iOS 26: «Поделиться» спрятана в меню ≡ рядом с адресом; на старых iPhone — сразу кнопка внизу экрана
    const intro = `<p class="lead">${T`Значок клуба появится рядом с другими приложениями — QR для кассы откроется в одно касание. Это 3 шага:`}</p>`;
    if (isIOS) return intro + how([[ic('menu'), T`Внизу экрана нажмите ≡ (три полоски) рядом с адресом сайта. На старых iPhone сразу нажмите «Поделиться» — квадрат со стрелкой`],
      [ic('share'), T`Выберите «Поделиться». Если нужного пункта не видно — пролистайте вниз или нажмите «Ещё»`],
      [ic('plussq'), T`Нажмите «На экран „Домой“», затем «Добавить» — готово`]]);
    if (isAndroid) return intro + how([[ic('dotsv'), T`В Chrome нажмите ⋮ (три точки) вверху справа`],
      [ic('plussq'), T`Выберите «Добавить на главный экран» или «Установить приложение»`], [ic('check'), T`Нажмите «Добавить» — значок появится на экране`]]);
    return `<p class="lead">${T`Откройте клуб на телефоне: на iPhone — в Safari, на Android — в Chrome. Там появится подсказка.`}</p>`;
  }
  V.start = () => {
    const steps = S.startSteps || [], i = Math.min(S.startStep || 0, steps.length - 1), k = steps[i];
    const body = {
      install: `<div class="slide"><div class="art"><img class="art-logo" src="icons/icon-512.png" alt=""></div>
        <h1>${T`Добавьте клуб на главный экран`}</h1></div>${installHow()}`,
      push: `<div class="slide"><div class="art"><div class="big-chest">${ic('bell')}</div></div><h1>${T`Включите уведомления`}</h1>
        <p class="lead">${T`Чтобы не пропустить подарок на день рождения и начисление бонусов.`}</p></div>
        <button class="btn main" style="margin-top:16px" onclick="A.startPush()">${T`Включить уведомления`}</button>`,
      bday: `<div class="slide"><div class="art"><div class="big-chest">${ic('cake')}</div></div><h1>${T`Ваш день рождения`}</h1>
        <p class="lead">${T`Укажите дату рождения и получите ${BIRTHDAY.cashback}% бонусами в неделю дня рождения.`}</p></div>
        ${bdayField({}, false, true)}<div class="error" id="err"></div>
        <button class="btn main" style="margin-top:8px" onclick="A.startBday()">${T`Сохранить`}</button>`,
    }[k] || '';
    return `
    <div class="auth">
      <div style="display:flex;justify-content:space-between;align-items:center"><span class="muted small">${steps.length > 1 ? T`Шаг ${i + 1} из ${steps.length}` : ''}</span>
        <button class="link" onclick="A.startDone()">${T`Пропустить всё`}</button></div>
      ${body}
      <div class="spacer"></div>
      <button class="btn ghost" onclick="A.startSkip('${k}')">${i < steps.length - 1 ? T`Позже` : T`Позже, перейти в клуб`}</button>
    </div>`;
  };
  V.install = () => `${bar(T`Значок на главный экран`, 'profile')}<div class="pad"><div class="card">${installHow()}</div></div>`;

  // Сколько ₸ до следующего уровня и какая часть пути пройдена (0…1)
  const leftToNext = () => { const n = nextLevel(); return n ? (LIVE && S.live ? S.live.left : Math.max(n.from - S.spent, 0)) : 0; };
  const levelPart = () => { const n = nextLevel(); return n ? chestReady() ? 1 : Math.min(Math.max(1 - leftToNext() / Math.max(n.from - cur().from, 1), 0), 1) : 1; };
  // Напитки на главной: сначала избранное, потом хиты, потом остальное; бренды через один, только с фото
  function homeDrinks() {
    const by = brandsOn().map(b => (MENU[b] || []).flatMap(([, items]) => items).filter(i => i[6] && i[1] !== 'нет в наличии')
      .map(i => ({ i, b, w: S.favs.includes(i[0]) ? 0 : i[1] === 'хит' ? 1 : 2 })).sort((x, y) => x.w - y.w));
    const out = [];
    for (let k = 0; out.length < 8 && by.some(l => l[k]); k++) for (const l of by) if (l[k]) out.push(l[k]);
    return out.slice(0, 8);
  }
  // До пяти шагов — жемчужинами, больше (или сумма в ₸) — полоской
  const chBar = ch => !ch.spend && ch.goal <= 5 ? `<div class="pcount" aria-hidden="true">${Array.from({ length: ch.goal }, (_, i) => `<i class="${i < ch.p ? 'on' : ''}"></i>`).join('')}</div>`
    : `<div class="progress"><i style="width:${Math.min(ch.p / ch.goal, 1) * 100}%;background:${esc(ch.bg)}"></i></div>`;

  // ---------- Главная ----------
  V.home = () => {
    const c = cur(), n = nextLevel(), ready = chestReady();
    const left = leftToNext(), digits = String(Math.abs(Math.round(S.balance))).length;
    const name = S.user && S.user.name ? esc(S.user.name) : T`Клуб WeDrink и DearBox`;
    const reached = levelCashback() !== c.cb && LEVELS.find(l => l.n > c.n && l.cb === levelCashback());   // новый уровень ещё не открыт, а кэшбэк уже его
    return `
    <div class="top">
      <div><div class="brands">Bubble Club</div><div class="hi">${name}</div></div>
      <div class="acts">${langBtn()}<button class="icon-btn" onclick="A.go('events')" aria-label="${T`Уведомления`}">${ic('bell')}${ready ? '<i class="dot"></i>' : ''}</button></div>
    </div>
    <div class="install" id="install"><img src="icons/icon-192.png" alt=""><div id="installText">${T`<b>Добавьте клуб на главный экран</b>Значок как у приложения — QR в одно касание`}</div>
      <button id="installBtn" onclick="A.install()">${T`Добавить`}</button><button class="x" onclick="A.hideInstall()" aria-label="${T`Скрыть`}">${ic('x')}</button></div>
    <div class="pad">
      <div class="hero lvl-card" style="${heroBg(c)}">
        <div class="char"><img src="${petSrc(c)}" alt="${esc(c.name)}"></div>
        <div class="lname">${esc(c.name)}</div>
        <div class="lcb">${T`${levelCashback()}% бонусами${reached ? T`, как на ${esc(reached.name)}` : T` с каждой покупки`}`}</div>
        ${LIVE && S.live && S.live.boost ? `<div class="lvl boost">${T`Кэшбэк ${S.live.boost.percent}% до ${isoToLocal(S.live.boost.until).slice(0, 5)}`}</div>` : ''}
        <div class="bal ${digits >= 6 ? 'd6' : digits === 5 ? 'd5' : ''}"><span class="num">${fmt(S.balance)}</span><small>${bonusov(S.balance)}</small></div>
        <div class="cap">${T`1 бонус = 1 ₸, оплатить можно до ${MAX_BONUS}% покупки`}</div>
        ${n ? `<div class="track" style="--p:${levelPart().toFixed(3)}" aria-hidden="true"><div class="fill"><i></i></div><div class="run"><b>${ic('cup')}</b></div></div>
        <div class="trow"><span>${ready ? T`Уровень ${esc(n.name)} уже ваш` : T`Ещё ${fmt(left)} ₸ до ${esc(n.name)}`}</span><span>${T`${n.cb}% и подарок`}</span></div>`
          : `<div class="trow"><span>${T`Максимальный уровень клуба`}</span></div>`}
        ${levelTerm() ? `<div class="cap term">${ic('clock')}${levelTerm()}</div>` : ''}
        <button class="qrbtn" onclick="A.showQR()">${ic('qr')}${T`Показать QR на кассе`}</button><i class="glint"></i>
      </div>
      ${ready ? `<div class="card next tappable" style="margin-top:12px" onclick="A.openChest()">
        <div class="chest ready">${ic('gift')}</div>
        <div><b>${T`${esc(n.name)} — уже ваш`}</b><p>${T`Нажмите, чтобы открыть уровень: кэшбэк ${n.cb}% и подарок.`}</p></div>
        <div class="go">${ic('right')}</div>
      </div>` : ''}
      ${welcomeLeft() ? `<div class="card next note-gold" style="margin-top:12px"><div class="chest">${ic('gift')}</div>
        <div><b>${T`${welcomeLeft() >= WELCOME_BONUS ? T`Дарим ${bon(WELCOME_BONUS)} за регистрацию` : T`Осталось ${bon(welcomeLeft())} за регистрацию`}. Потратьте их в DearBox`}</b><p>${T`Покажите QR на кассе DearBox и оплатите ими до ${MAX_BONUS}% чека.`}</p></div></div>` : ''}
      ${bdayActive() ? `<div class="card next note-gold" style="margin-top:12px"><div class="chest">${ic('cake')}</div>
        <div><b>${T`Подарочный кэшбэк ${BIRTHDAY.cashback}% до ${isoDay(S.live.bdayUntil)}`}</b><p>${T`В честь дня рождения — на все покупки в WeDrink и DearBox.`}</p></div></div>` : ''}

      ${LIVE && pushSupported() && pushKey() && !S.pushAsked && (!S.pushLater || hasPurchase()) && !S.notif.push && Notification.permission === 'default' ? `<div class="card next" style="margin-top:12px">
        <div class="chest">${ic('bell')}</div><div style="flex:1"><b>${T`Включите уведомления`}</b><p>${T`Сообщим о начислении бонусов, новом уровне и подарках.`}</p>
        <button class="btn main sm" style="margin-top:12px" onclick="A.askPush()">${T`Включить`}</button></div>
        <button class="x-btn" onclick="A.skipPush()" aria-label="${T`Не сейчас`}">${ic('x')}</button></div>` : ''}

      ${unreadGifts() ? `<div class="card next tappable" style="margin-top:12px" onclick="A.go('gifts')">
        <div class="chest">${ic('gift')}</div><div><b>${T`Подарков: ${unreadGifts()}`}</b><p>${T`Покажите на кассе, чтобы получить.`}</p></div><div class="go">${ic('right')}</div></div>` : ''}

      ${homeDrinks().length ? `<h2>${T`Напитки<a href="#/menu">Всё меню</a>`}</h2>
      <div class="nws">${homeDrinks().map(({ i, b }) => `<div class="nw tappable" onclick="A.item(${JSON.stringify(i[0]).replace(/"/g, '&quot;')})">${phHtml(i[4], i[3], i[6])}</div>
        <div class="n">${esc(tr(i[0]))}</div><div class="p">${dot(b)}${cost(i[2], i[5])}</div></div>`).join('')}</div>` : ''}

      ${challenges().length || (LIVE && REFERRAL_BONUS) ? `<h2>${T`Челленджи`}</h2>
      <div class="scroll">${LIVE && REFERRAL_BONUS ? `<div class="ch tappable" onclick="A.go('invite')">
          <div class="t">${T`Пригласите друга`}</div><div class="d">${T`Награда: ${bon(REFERRAL_BONUS)}`}</div>
          <button class="btn main sm" style="margin-top:12px;min-height:36px;font-size:13px" onclick="event.stopPropagation();A.shareInvite()">${T`Поделиться ссылкой`}</button></div>` : ''}${challenges().map(ch => `<div class="ch tappable ${ch.done ? 'done' : ''}" onclick="A.go('challenge/${ch.id}')">
          <div class="t">${esc(ch.title)}</div><div class="d">${T`Награда: ${esc(ch.reward)}`}</div>
          ${chBar(ch)}
          <div class="m"><span>${ch.done ? T`Выполнено` : chCount(ch)}</span><span>${T`до ${ch.until}`}</span></div></div>`).join('')}</div>` : ''}

      ${BIRTHDAY.enabled || PROMOS.length ? `<h2>${T`Акции`}</h2>` : ''}
      ${BIRTHDAY.enabled ? `<div class="card next"><div class="chest">${ic('cake')}</div>
        <div style="flex:1"><b>${T`Подарочный кэшбэк на день рождения`}</b>
        <p>${S.user && S.user.birthday ? T`${bdayActive() ? T`Временный кэшбэк` : T`Кэшбэк`} ${BIRTHDAY.cashback}% на ваш день рождения ${bdayDates()}.`
          : T`Укажите дату рождения и получите ${BIRTHDAY.cashback}% бонусами ${bdayPeriod()}.`}</p>
        ${S.user && S.user.birthday ? '' : `<button class="btn main sm" style="margin-top:12px" onclick="A.go('edit')">${T`Указать день рождения`}</button>`}</div></div>` : ''}
      ${PROMOS.map(pr => `<div class="card next" style="margin-top:12px"><div class="chest">${ic('promo')}</div>
        <div><b>${esc(Lang.now === 'kk' && pr.title_kk || tr(pr.title))}</b><p>${esc(Lang.now === 'kk' && pr.text_kk || trText(pr.text))}</p></div></div>`).join('')}
      <div style="height:8px"></div>
    </div>`;
  };

  // ---------- Меню ----------
  let menuBrand = 'wd', menuCat = 'all', menuQuery = '', onlyFavs = false, menuView = store.get('club:menuView') === '1' ? '1' : '2';
  V.menu = () => {
    const cats = MENU[menuBrand];
    const q = menuQuery.trim().toLowerCase();
    const blocks = cats.filter(([c]) => menuCat === 'all' || c === menuCat).map(([c, items]) => {
      const list = items.filter(i => (!q || drinkText(i).includes(q)) && (!onlyFavs || S.favs.includes(i[0])));
      return list.length ? `<div class="cat">${esc(tr(c))}</div><div class="tiles g${menuView}">${list.map(itemTile).join('')}</div>` : '';
    }).join('');
    return `
    <div class="top"><h1 class="ptitle">${T`Меню`}</h1><div style="display:flex;gap:8px">
      <button class="icon-btn" onclick="A.menuView()" aria-label="${menuView === '1' ? T`По два в ряд` : T`Крупно, по одному`}">${ic(menuView === '1' ? 'grid' : 'rows')}</button>
      <button class="icon-btn ${onlyFavs ? 'liked' : ''}" onclick="A.toggleFavs()" aria-label="${T`Избранное`}" aria-pressed="${onlyFavs}">${ic('heart')}</button></div></div>
    <div class="pad">
      <div class="search">${ic('search')}<input id="q" placeholder="${T`Найти напиток`}" value="${esc(menuQuery)}" oninput="A.searchMenu(this.value)"></div>
      ${brandsOn().length > 1 ? `<div class="tabs" style="margin-top:12px"><i class="thumb" style="width:calc((100% - 8px) / ${brandsOn().length});transform:translateX(${brandsOn().indexOf(menuBrand) * 100}%)"></i>${brandsOn().map(b => `<button class="${b} ${menuBrand === b ? 'on' : ''}" onclick="A.menuTab('${b}')">${esc(bn(b))}</button>`).join('')}</div>` : ''}
      <div class="chips"><button class="${menuCat === 'all' ? 'on' : ''}" onclick="A.menuCat('all')">${T`Все`}</button>${cats.map(([c]) => `<button class="${menuCat === c ? 'on' : ''}" onclick="A.menuCat(${esc(JSON.stringify(c))})">${esc(tr(c))}</button>`).join('')}</div>
      <div id="menuList">${blocks || `<div class="empty">${ic(onlyFavs ? 'heart' : 'search', 'big')}${onlyFavs ? `${T`В избранном пока пусто.<br>Нажмите на сердечко у напитка.`}` : T`Ничего не нашли. Попробуйте другое название.`}</div>`}</div>
    </div>`;
  };
  const phHtml = (bg, e, photo) => `<div class="ph" style="background:${esc(bg)}">${photo ? `<img src="${esc(media(photo))}" alt="" loading="lazy">` : esc(e)}`;
  function itemTile(i) {
    const [n, note, price, e, bg, from, photo] = i, off = note === 'нет в наличии';
    const key = JSON.stringify(n).replace(/"/g, '&quot;');
    return `<div class="tile tappable ${off ? 'off' : ''}" onclick="A.item(${key})">${phHtml(bg, e, photo)}
      <button class="fav ${S.favs.includes(n) ? 'liked' : ''}" data-n="${esc(n)}" onclick="event.stopPropagation();A.fav(${key})" aria-label="${T`В избранное`}">${ic('heart')}</button></div>
      <div class="n">${esc(tr(n))}</div>${note ? `<div class="s ${off ? 'tag-off' : 'tag-hot'}">${esc(tr(note))}</div>` : ''}<div class="p">${cost(price, from)}</div></div>`;
  }
  // Поиск понимает оба названия: русское и казахское
  const drinkText = i => `${i[0]} ${tr(i[0])}`.toLowerCase().replace(/\u2060/g, '');
  // Название из чека по-казахски; приписка кассы (размер) остаётся: «Сырный Тай L» → «Ірімшікті Тай L»
  const checkName = (name, i) => Lang.now === 'kk' && i && norm(name.slice(0, i[0].length)) === norm(i[0]) ? tr(i[0]) + name.slice(i[0].length) : name;
  // Позиция чека → позиция меню (названия в кассе могут отличаться регистром, «ё», размером в конце)
  const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
  function matchItem(name, brand) {
    const n = norm(name); let best = null;
    if (!n) return null;
    for (const b of brand === 'db' ? ['db', 'wd'] : ['wd', 'db']) for (const [c, items] of MENU[b] || []) for (const i of items) {
      const m = norm(i[0]);
      if (!m) continue;
      if (m === n) return { i, b, c };
      if (n.includes(m) && (!best || m.length > norm(best.i[0]).length)) best = { i, b, c };
    }
    return best;
  }
  function findItem(name) {
    for (const b of ['wd', 'db']) for (const [c, items] of MENU[b]) for (const i of items) if (i[0] === name) return { i, b, c };
  }

  // ---------- Уровни (раньше «Персонажи»; решение владельца 03.12.2026) ----------
  V.collection = () => `
    <div class="top"><h1 class="ptitle">${T`Уровни`}</h1></div>
    <div class="pad">
      <p class="muted small" style="margin:0 4px 16px">${T`Открыто ${S.opened} из ${LEVELS.length}. Подарок — при открытии следующего уровня.`}${levelTerm() ? '<br>' + levelTerm() : ''}</p>
      <div class="lvs">${LEVELS.map((l, i) => {
        const here = l.n === S.opened, done = l.n < S.opened, next = LEVELS[i + 1];
        const gift = l.n > 1 ? `<div class="gf">${ic('gift')}<span>${l.gift.surprise ? T`Подарок-сюрприз в DearBox` : giftLine(l.gift)}</span></div>` : '';
        return `<div class="lv ${here ? 'cur' : done ? 'done' : 'lock'} ${here || done ? 'tappable' : ''}" ${here ? `style="${heroBg(l)}"` : ''} ${here || done ? `onclick="A.charCard(${l.n})"` : ''}>
          <img class="pm" src="${petSrc(l)}" alt="">
          <div class="pt">${here ? `<div class="st">${T`Ваш уровень`}</div>` : ''}<b class="nm">${esc(l.name)}${done ? ic('check') : here ? '' : ic('lock')}</b>
            <div class="fr">${l.from ? `${T`от ${fmt(l.from)} ₸<span> покупок</span>`}` : T`с первой покупки`}</div></div>
          <div class="cb"><strong>${l.cb}%</strong><span>${T`бонусами`}</span></div>${gift}
          ${here && next ? `<div class="pr"><div class="track" style="--p:${levelPart().toFixed(3)}" aria-hidden="true"><div class="fill"><i></i></div><div class="run"><b>${ic('cup')}</b></div></div>
            <div class="trow"><span>${chestReady() ? T`${esc(next.name)} уже можно открыть` : T`Ещё ${fmt(leftToNext())} ₸ до ${esc(next.name)}`}</span></div></div>` : ''}</div>`; }).join('')}</div>
      <p class="muted small" style="margin:10px 4px">${T`Уровень зависит от покупок в WeDrink и DearBox за последние 12 месяцев. Новый уровень держится год:
        ${LEVEL_TERM.renew_visits} ${pokupok(LEVEL_TERM.renew_visits)} за этот год — и он продлится ещё на год, иначе опустится на один уровень. Если покупку вернули, уровень пересчитывается.`}</p>
    </div>`;

  // ---------- История ----------
  let histFilter = 'all';
  V.history = () => {
    const list = S.hist.filter(h => histFilter === 'all' || h.brand === histFilter);
    const MON = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    let mon = ''; const month = h => { const k = h.at.slice(3, 5); if (k === mon || !MON[k - 1]) return ''; mon = k; return `<div class="mon">${tr(MON[k - 1])}</div>`; };
    const sign = h => `<div style="text-align:right">${h.plus ? `<div class="plus">+${fmt(h.plus)}</div>` : ''}${h.minus ? `<div class="minus">−${fmt(h.minus)}</div>` : ''}</div>`;
    return `
    <div class="top"><h1 class="ptitle">${T`История`}</h1>
      <button class="icon-btn" onclick="A.go('events')" aria-label="${T`Уведомления`}">${ic('bell')}</button></div>
    <div class="pad">
      <div class="chips" style="padding-top:0">${[['all', T`Все`], ...brandsOn().map(b => [b, esc(bn(b))])].map(([k, t]) => `<button class="${histFilter === k ? 'on' : ''}" onclick="A.histFilter('${k}')">${t}</button>`).join('')}</div>
      <div class="card list" style="margin-top:12px">${list.length ? list.map(h => month(h) + (h.bonus ? `
        <div class="r"><div class="grow">${dot('club')}${esc(h.title)}
          <div class="w">${h.at}</div></div>${sign(h)}</div>` : `
        <div class="r tappable" onclick="A.check(${S.hist.indexOf(h)})"><div class="grow">${dot(h.brand)}${esc(h.place)}
          <div class="w">${T`${h.at} · чек ${fmt(h.sum)} ₸${h.refunded ? T` · возврат` : ''}`}</div></div>${sign(h)}</div>`)).join('')
        : `<div class="empty">${ic('cup', 'big')}${T`Здесь появятся покупки и бонусы. Покажите QR на кассе, когда платите за напиток.`}
          <button class="btn main sm" style="margin-top:16px" onclick="A.showQR()">${ic('qr')}${T`Показать QR`}</button></div>`}</div>
    </div>`;
  };

  V.events = () => `${bar(T`Уведомления`)}
    <div class="pad"><div class="card list">${S.events.length ? S.events.slice().reverse().map(e => `
      <div class="r"><div class="ic">${esc(e.e)}</div><div class="grow">${esc(e.text)}<div class="w">${e.at}</div></div></div>`).join('')
      : `<div class="empty">${ic('bell', 'big')}${T`Пока тихо.`}</div>`}</div></div>`;

  // ---------- Челлендж ----------
  V.challenge = id => {
    const ch = challenges().find(c => c.id === id); if (!ch) return V.home();
    const done = ch.done;
    return `${bar(T`Челлендж`)}
    <div class="pad">
      <div class="card ch-big">
        <div class="ptitle" style="font-size:24px">${esc(ch.title)}</div>
        ${chBar(ch)}
        <div class="m"><span>${done ? T`Выполнено` : chCount(ch)}</span><span>${T`до ${ch.until}`}</span></div></div>
      <div class="card list" style="margin-top:12px">
        <div class="r"><div class="ic">${ic('target')}</div><div class="grow">${T`Условие`}<div class="w" style="font-size:14px;color:var(--ink)">${esc(ch.cond)}</div></div></div>
        <div class="r"><div class="ic">${ic('gift')}</div><div class="grow">${T`Награда`}<div class="w" style="font-size:14px;color:var(--ink)">${esc(ch.reward)}${done && /подар|топпинг|напит|сыйлы|сусын/i.test(ch.reward) ? T` — подарок в «Мои подарки»` : ''}</div></div></div>
        <div class="r"><div class="ic">${ic('info')}</div><div class="grow">${T`Челленджи не влияют на уровень — он зависит только от суммы покупок.`}</div></div>
      </div>
    </div>`;
  };

  // ---------- Подарки ----------
  V.gifts = () => `${bar(T`Мои подарки`, 'profile')}
    <div class="pad">${S.gifts.length ? S.gifts.map(g => `
      <div class="card gift ${g.used ? 'used' : 'tappable'}" style="margin-bottom:10px" ${g.used ? '' : `onclick="A.showGift('${g.id}')"`}>
        <div class="ge">${g.image ? `<img src="${esc(media(g.image))}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">` : esc(g.e)}</div>
        <div class="grow"><b>${esc(g.title)}</b><div class="muted small" style="margin-top:3px">${T`${esc(g.brand)} · до ${g.until}`}</div>${g.desc ? `<div class="muted small" style="margin-top:2px">${esc(g.desc)}</div>` : ''}</div>
        <span class="badge ${g.used ? 'gray' : ''}">${g.used ? T`получен` : T`активен`}</span></div>`).join('')
      : `<div class="empty">${ic('gift', 'big')}${T`Подарков пока нет.<br>Они появляются при открытии нового уровня.`}</div>`}</div>`;

  // ---------- Профиль ----------
  V.profile = () => {
    const u = S.user || {};
    const row = (i, t, act, right) => `<div class="r tappable" onclick="${act}"><div class="ic">${i}</div><div class="grow">${t}</div>${right || `<span class="go">${ic('right')}</span>`}</div>`;
    return `
    <div class="top"><h1 class="ptitle">${T`Профиль`}</h1></div>
    <div class="pad">
      <div class="card next tappable" onclick="A.go('edit')">
        <div class="chest pet-box"><img src="${petSrc(cur())}" alt=""></div>
        <div><b>${esc(u.name || T`Гость клуба`)}</b><p>${phoneMask(u.phone)}${u.telegram ? `<br>${T`Telegram привязан`}` : ''}</p></div><div class="go">${ic('right')}</div></div>
      <div class="card list" style="margin-top:12px">
        ${row(ic('gift'), T`Мои подарки`, "A.go('gifts')", unreadGifts() ? `<span class="badge">${unreadGifts()}</span>` : '')}
        ${row(ic('heart'), T`Избранные напитки`, 'A.openFavs()', `<span class="muted small num">${S.favs.length}</span>`)}
        ${row(ic('users'), T`Пригласить друга`, "A.go('invite')")}
        ${row(ic('mail'), T`Сообщения от клуба`, "A.go('inbox')", newBadge(unread('inbox')))}
        ${row(ic('chat'), T`Написать клубу`, "A.go('feedback')", newBadge(unread('chat')))}
      </div>
      <div class="card list" style="margin-top:12px">
        <div class="r"><div class="ic">${ic('globe')}</div><div class="grow">${T`Язык`}</div>${langSw()}</div>
        ${standalone ? '' : row(ic('mobile'), T`Добавить значок на главный экран`, "A.go('install')")}
        ${row(ic('bell'), T`Уведомления`, "A.go('settings')")}
        ${row(ic('doc'), T`Правила клуба`, "A.go('rules')")}
        ${row(ic('doc'), T`Пользовательское соглашение`, "A.go('terms')")}
        ${row(ic('lock'), T`Политика конфиденциальности`, "A.go('privacy')")}
        ${row(ic('phone'), T`Контакты точек`, 'A.contacts()')}
      </div>
      ${LIVE ? '' : `<h2>${T`Демо <span class="demo-tag">только в прототипе</span>`}</h2>
      <div class="card list">
        ${row(dot('wd'), T`Сымитировать покупку в WeDrink`, "A.simulate('wd')")}
        ${row(dot('db'), T`Сымитировать покупку в DearBox`, "A.simulate('db')")}
        ${row(ic('reset'), T`Сбросить и начать заново`, 'A.reset()')}
      </div>`}
      <button class="btn ghost" style="margin-top:16px" onclick="A.logout()">${T`Выйти`}</button>
      ${LIVE ? `<button class="link danger-link" onclick="A.deleteAccount()">${T`Удалить аккаунт`}</button>` : ''}
      <p class="muted small" style="text-align:center;margin:14px 0 6px">Bubble Club${LIVE ? '' : T` · демо-режим`}</p>
    </div>`;
  };

  V.edit = () => {
    const u = S.user || {};
    return `${bar(T`Мои данные`, 'profile')}
    <div class="pad">
      <div class="field"><label>${T`Имя`}</label><input class="input" id="nm" value="${esc(u.name || '')}" placeholder="${T`Как к вам обращаться`}"></div>
      <div class="field"><label>${T`Телефон`}</label><input class="input" value="${A.prettyPhone(u.phone || '')}" disabled></div>
      ${bdayField(u, !!(u.birthday && LIVE))}
      <div class="field"><label>${T`Пол`}</label><div class="seg" id="sx">
        <button class="${u.gender === 'f' ? 'on' : ''}" onclick="A.pickSex('f')">${T`Женский`}</button>
        <button class="${u.gender === 'm' ? 'on' : ''}" onclick="A.pickSex('m')">${T`Мужской`}</button></div></div>
      <div class="field"><label>Telegram</label>
        <button class="btn ${u.telegram ? 'ghost' : 'tg'}" onclick="A.linkTg()">${u.telegram ? T`Telegram привязан ✓` : T`Привязать Telegram`}</button></div>
      <button class="btn main" style="margin-top:22px" onclick="A.saveEdit()">${T`Сохранить`}</button>
    </div>`;
  };

  V.invite = () => `${bar(T`Пригласить друга`, 'profile')}
    <div class="pad">
      <div class="hero">
        <div class="bal" style="margin-top:0;font-size:32px">+${fmt(REFERRAL_BONUS)} <small>${T`${bonusov(REFERRAL_BONUS)} за друга`}</small></div>
        <div class="cap" style="font-size:14px;margin-top:8px;line-height:1.45">${T`Начислим, когда друг зарегистрируется по вашей ссылке и сделает первую покупку.`}</div></div>
      <div class="card" style="margin-top:14px;text-align:center">
        <div class="muted small">${T`Ваш код приглашения`}</div><div class="code" style="margin-top:6px">${refCode()}</div>
        <div class="qr" id="refqr" style="width:180px;height:180px"></div>
        <div class="muted small">${T`Друг может отсканировать QR с вашего экрана`}</div></div>
      ${LIVE && S.invite && S.invite.can_enter_code ? `<div class="card" style="margin-top:14px">
        <b>${T`Вас пригласил друг?`}</b><p class="muted small" style="margin-top:4px">${T`Введите его код до первой покупки — друг получит бонусы.`}</p>
        <div style="display:flex;gap:8px;margin-top:10px"><input class="input" id="refc2" placeholder="FR123456" maxlength="8" autocapitalize="characters" style="font-size:16px">
        <button class="btn main" style="width:auto;padding:0 16px" onclick="A.enterRef()">${T`Применить`}</button></div></div>` : ''}
      <button class="btn main" style="margin-top:12px" onclick="A.shareInvite()">${T`Поделиться ссылкой`}</button>
      <div class="card list" style="margin-top:14px"><div class="r"><div class="grow">${T`Приглашено друзей`}</div><b id="invN">${(S.invite && S.invite.invited) || 0}</b></div><div class="r"><div class="grow">${T`Получено бонусов`}</div><b id="invE">${fmt((S.invite && S.invite.earned) || 0)}</b></div></div>
    </div>`;

  V.inbox = () => `${bar(T`Сообщения от клуба`, 'profile')}
    <div class="pad">${(S.inbox || []).length ? (S.inbox || []).map(m => `
      <div class="card inbox-msg${m.isNew ? ' is-new' : ''}"><div class="ic">${esc(m.e)}</div>
        <div class="grow"><div class="inbox-text">${esc(m.text)}</div><div class="muted small">${T`Администрация Bubble Club · ${m.at}`}</div></div></div>`).join('')
      : `<div class="empty">${ic('mail', 'big')}${T`Сообщений пока нет.<br>Здесь будут поздравления, подарки и новости клуба лично для вас.`}</div>`}
      <button class="btn ghost" style="margin-top:6px" onclick="A.go('feedback')">${T`Написать клубу`}</button></div>`;

  V.feedback = () => `${bar(T`Написать клубу`, 'profile')}
    <div class="pad">
      <p class="muted small" style="margin:0 2px 12px">${T`Предложения, отзывы и вопросы — читает и отвечает администрация клуба.`}</p>
      <div class="chat" id="chat">${S.chat.map(m => `<div class="msg ${m.from}">${esc(m.text)}<div class="t">${m.from === 'them' ? T`Клуб · ` : ''}${m.at}</div></div>`).join('')}</div>
      <div class="composer"><textarea id="fb" placeholder="${T`Напишите сообщение`}"></textarea><button onclick="A.sendFb()" aria-label="${T`Отправить`}">${ic('send')}</button></div>
    </div>`;

  V.settings = () => `${bar(T`Уведомления`, 'profile')}
    <div class="pad">
      <div class="card list">
        <div class="r"><div class="ic">${ic('mobile')}</div><div class="grow">${T`Push-уведомления`}<div class="w">${LIVE && TG ? T`Работают в приложении с экрана «Домой», а здесь — через Telegram` : T`Бонусы, новые уровни и подарки на экране телефона`}</div></div><button class="switch ${S.notif.push ? 'on' : ''}" onclick="A.togglePush()"></button></div>
        <div class="r"><div class="ic">${ic('send')}</div><div class="grow">Telegram<div class="w">${LIVE && !S.notif.tgLinked ? T`Войдите через Telegram, чтобы бот присылал сообщения` : T`Сообщения от бота клуба о бонусах и подарках`}</div></div><button class="switch ${S.notif.tg ? 'on' : ''}" onclick="A.toggleTg()"></button></div>
        ${LIVE ? `<div class="r"><div class="ic">${ic('promo')}</div><div class="grow">${T`Акции и новинки`}<div class="w">${T`Согласие на рекламные сообщения клуба. О ваших бонусах и подарках сообщаем в любом случае`}</div></div><button class="switch ${S.live && S.live.marketing ? 'on' : ''}" onclick="A.toggleMarketing()"></button></div>` : ''}
      </div>
      <p class="muted small" style="margin:12px 4px;line-height:1.5">${T`На iPhone push-уведомления работают, только если приложение добавлено на экран «Домой» (iOS 16.4 и новее). История всегда сохраняется в разделе «Уведомления».`}</p>
    </div>`;

  V.rules = () => `${bar(T`Правила клуба`, S.user ? 'profile' : 'welcome')}
    <div class="pad doc"><div class="card">
      <h3 style="margin-top:0">${T`Клуб и бренды`}</h3><p>${T`Клуб общий для WeDrink и DearBox: один аккаунт, один бонусный баланс и один уровень.`}</p>
      <h3>${T`Бонусы`}</h3><ul><li>${T`1 бонус = 1 тенге.`}</li><li>${T`Кэшбэк начисляется на часть покупки, оплаченную деньгами.`}</li><li>${T`Бонусами можно оплатить до ${MAX_BONUS}% покупки.`}</li><li>${T`Бонусы не сгорают и действуют в обоих брендах.`}</li>${WELCOME_MODE === 'register' && WELCOME_BONUS ? `<li>${T`При регистрации — ${fmt(WELCOME_BONUS)} приветственных бонусов: подарок на первый напиток в DearBox, тратятся только в DearBox.`}</li>` : ''}${BIRTHDAY.enabled ? `<li>${T`В неделю дня рождения — ${BIRTHDAY.cashback}% бонусами вместо процента уровня (${bdayPeriod()}), если дата рождения указана в профиле.`}</li>` : ''}</ul>
      <h3>${T`Уровни`}</h3><ul>${LEVELS.map(l => `<li>${T`${esc(l.name)} — от ${fmt(l.from)} ₸ покупок за 12 месяцев: кэшбэк ${l.cb}%`}</li>`).join('')}</ul>
      <p>${T`Уровень зависит от суммы ваших покупок в WeDrink и DearBox за последние 12 месяцев. Новый уровень действует год; если за этот год сделать ${LEVEL_TERM.renew_visits} ${pokupok(LEVEL_TERM.renew_visits)}, он продлевается ещё на год, иначе опускается на один уровень. Если покупку вернули, уровень пересчитывается по оставшимся покупкам, а невыданный подарок отменённого уровня отменяется.`}</p>
      <h3>${T`Уровни и подарки`}</h3><p>${T`При переходе на новый уровень вы получаете больший кэшбэк и подарок в DearBox (на Platinum и Legend — подарок-сюрприз). Подарок каждого уровня выдаётся один раз. Срок действия подарка указан в разделе «Мои подарки».`}</p><p>${T`Призовой напиток — подарок до 1 000 ₸: если выбрать напиток дороже, разницу гость доплачивает. Подарки не входят в лимит оплаты бонусами (${MAX_BONUS}% чека).`}</p>
      <h3>${T`Приглашения`}</h3><p>${T`Пригласившему начисляется ${bon(REFERRAL_BONUS)}, когда друг, зарегистрировавшийся по его ссылке или коду, сделает первую покупку. Друг отдельного бонуса не получает — у него приветственные ${fmt(WELCOME_BONUS)} бонусов, которые тратятся только в DearBox.`}</p>
      ${HUNDREDTH.enabled ? `<h3>${T`Каждый ${HUNDREDTH.every}-й участник`}</h3><p>${T`Каждый ${HUNDREDTH.every}-й зарегистрировавшийся участник клуба получает подарок: ${esc(tr(HUNDREDTH.title))}. Подарок появляется в «Мои подарки» сразу после регистрации и выдаётся только в DearBox. Если вы удаляли аккаунт и зарегистрировались снова, повторно в акции не участвуете.`}</p>` : ''}
      <h3>${T`Документы`}</h3><p>${T`Полные условия — в <a href="#/terms">пользовательском соглашении</a>. Какие данные мы храним, зачем и кому передаём — в <a href="#/privacy">политике конфиденциальности</a>.`}</p>
    </div></div>`;

  // ---------- Документы и согласие (14.12.2026) ----------
  // Текст документов — js/legal.js (markdown: заголовки, абзацы, списки, таблицы, **жирный**)
  function md(text) {
    const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const out = []; let list = null, table = null;
    const flush = () => { if (list) { out.push('<ul>' + list.join('') + '</ul>'); list = null; } if (table) { out.push(table); table = null; } };
    for (const line of String(text || '').split('\n')) {
      if (/^\|.*\|$/.test(line)) {
        if (list) flush();
        if (/^\|[\s|:-]+\|$/.test(line)) continue;
        const cells = line.slice(1, -1).split('|').map(c => inline(c.trim()));
        table = (table || '<div class="tbl"><table>') + '<tr>' + cells.map(c => (table ? '<td>' : '<th>') + c + (table ? '</td>' : '</th>')).join('') + '</tr>';
        continue;
      }
      if (table) { out.push(table + '</table></div>'); table = null; }
      if (/^- /.test(line)) { (list = list || []).push('<li>' + inline(line.slice(2)) + '</li>'); continue; }
      flush();
      if (/^# /.test(line)) continue;                      // заголовок документа — в шапке страницы
      if (/^## /.test(line)) out.push('<h3>' + inline(line.slice(3)) + '</h3>');
      else if (line.trim()) out.push('<p>' + inline(line) + '</p>');
    }
    if (table) out.push(table + '</table></div>');
    flush();
    return out.join('');
  }
  const docBack = () => S.user ? (LIVE && S.live && S.live.consentRequired ? 'consent' : 'profile') : 'welcome';
  // Цифры в документах — из настроек клуба (/config): соглашение всегда совпадает с тем, что выставлено в админке
  function legalFill(text) {
    const gift = l => !l.gift || !l.gift.title ? '—' : l.gift.surprise ? 'Подарок-сюрприз' : String(l.gift.title).replace(/\|/g, '/');
    const vals = {
      levels: LEVELS.map(l => `| ${String(l.name).replace(/\|/g, '/')} | от ${fmt(l.from)} | ${l.cb}% | ${gift(l)} |`).join('\n'),
      max_bonus: MAX_BONUS, welcome: fmt(WELCOME_BONUS), referral: fmt(REFERRAL_BONUS), renew: LEVEL_TERM.renew_visits, nth: HUNDREDTH.every,
      birthday: BIRTHDAY.enabled ? `повышенный кэшбэк ${BIRTHDAY.cashback}% ${bdayPeriod()}` : 'отдельного подарка сейчас нет; если он появится, условия будут в Приложении',
    };
    return String(text || '').replace(/\{(\w+)\}/g, (m, k) => k in vals ? vals[k] : m);
  }
  // Документы — только по-русски: перевод договора должен проверить юрист. Числа в них — тоже по-русски (Lang.ru)
  const legalHtml = k => Lang.ru(() => md(legalFill((window.LEGAL || {})[k])));
  const docNote = () => Lang.now === 'kk' ? '<p class="muted small" style="margin:0 4px 12px">Құжат әзірге тек орыс тілінде. Сұрағыңыз болса, бізге жазыңыз: Профиль → «Клубқа жазу».</p>' : '';
  V.terms = () => `${bar(T`Пользовательское соглашение`, docBack())}<div class="pad doc">${docNote()}<div class="card">${legalHtml('terms')}</div></div>`;
  V.privacy = () => `${bar(T`Политика конфиденциальности`, docBack())}<div class="pad doc">${docNote()}<div class="card">${legalHtml('privacy')}</div></div>`;
  V.consent = () => `
    <div class="top"><h1 class="ptitle">${T`Перед началом`}</h1></div>
    <div class="pad"><div class="lang-row">${langSw()}</div>
      <p class="muted" style="margin:0 4px 16px">${S.live && S.live.consentVersion ? T`Документы клуба обновились. Прочитайте новую редакцию и подтвердите согласие.` : T`Чтобы копить и тратить бонусы, нужно ваше согласие с правилами клуба.`}</p>
      <div class="card">
        <label class="check"><input type="checkbox" id="cMain" onchange="A.consentCheck()"><span>${T`Я принимаю <a href="#/terms">пользовательское соглашение</a> (правила клуба) и даю согласие на обработку персональных данных по <a href="#/privacy">политике конфиденциальности</a>`}</span></label>
        <label class="check" style="margin-top:14px"><input type="checkbox" id="cMkt"><span>${T`Хочу получать акции и новинки WeDrink и DearBox <span class="muted small">(необязательно)</span>`}</span></label>
      </div>
      <div class="error" id="err"></div>
      <button class="btn main" id="cGo" style="margin-top:16px" disabled onclick="A.giveConsent()">${T`Продолжить`}</button>
      <button class="btn ghost" style="margin-top:8px" onclick="A.logout()">${T`Не согласен — выйти`}</button>
    </div>`;

  // ---------- Шторки ----------
  function modal(html, center) {
    closeModal();
    const m = document.createElement('div'); m.className = 'modal' + (center ? ' center' : ''); m.id = 'modal';
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.innerHTML = `<div class="sheet">${center ? '' : '<div class="grab"></div>'}${html}</div>`;
    m.addEventListener('click', e => { if (e.target === m && !m.dataset.lock) closeModal(); });
    document.body.appendChild(m); M.drag(m, dy => { if ($('#modal') === m) M.leave(m, dy); }); return m;
  }
  function closeModal() { const m = $('#modal'); if (m) M.on ? M.leave(m) : m.remove(); }
  document.addEventListener('keydown', e => { const m = $('#modal'); if (e.key === 'Escape' && m && !m.dataset.lock) closeModal(); });
  // Настоящий QR-код (библиотека qrcode-generator): касса считывает из него код клиента или подарка
  function drawQR(el, text) {
    if (!el) return;
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    const N = qr.getModuleCount(); let html = '';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) html += `<i class="${qr.isDark(y, x) ? '' : 'o'}"></i>`;
    el.style.gridTemplateColumns = `repeat(${N},1fr)`; el.innerHTML = html;
  }

  function showReveal(l, gift) {
    const sheet = $('#modal .sheet'); if (!sheet) return;
    sheet.innerHTML = `<div class="big-e"><img src="${petSrc(l)}" alt=""></div><h3 class="up" style="font-size:28px">${esc(l.name)}</h3>
      <p class="up">${T`Теперь ваш кэшбэк — <b style="color:var(--wd-ink)">${l.cb}%</b>`}</p>
      <div class="gift-box up">${!gift ? T`Подарок этого уровня вы уже получали раньше — он в «Моих подарках»`
        : gift.bonus ? `${ic('gift')}${T`+${bon(gift.bonus)} — уже на вашем балансе`}`
        : `${ic('gift')}${T`Подарок: ${esc(gift.title)} · ${esc(gift.brand)}`}`}</div>
      <button class="btn main up" style="margin-top:16px" onclick="A.close();A.render();scrollTo(0,0)">${T`Забрать`}</button>`;
    M.levelUp(sheet);
  }

  // ---------- Действия ----------
  const A = window.A = {
    go, back, toast,
    // Смена языка: экран перерисовывается сразу, тексты с сервера (лента, история, подарки) — после запроса.
    // auto — язык пришёл с сервера, а не выбран нажатием
    async lang(l, auto) {
      if (l === Lang.now) return;
      try { await Lang.set(l, !auto); } catch (e) { toast(T`Нет связи с сервером. Проверьте интернет.`); return; }
      const nav = $('nav.tabbar'); if (nav) nav.remove();              // подписи вкладок рисуются один раз
      render(); refresh();
    },
    prettyPhone(p) { p = (p || '').padEnd(10, '_'); return `+7 (${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6, 8)}-${p.slice(8, 10)}`.replace(/_/g, '_'); },
    onPhone(el) {
      // «+7» в начале поля — код страны; без него 7 или 8 считаем кодом страны, только если цифр больше 10
      let d = el.value.replace(/\D/g, '');
      if (el.value.trim().startsWith('+7') || (d.length > 10 && /^[78]/.test(d))) d = d.slice(1);
      d = d.slice(0, 10);
      pendingPhone = d; el.value = d ? A.prettyPhone(d).replace(/[-_ ()]+$/, '') : '+7 ';
      $('#sendBtn').disabled = d.length !== 10; $('#err').textContent = '';
    },
    sendCode() {
      if (!/^7\d{9}$/.test(pendingPhone)) { $('#err').textContent = T`Проверьте номер: казахстанский мобильный начинается с +7 7…`; return; }
      if (LIVE) {
        api('/auth/sms/start', { method: 'POST', body: { phone: pendingPhone } })
          .then(r => { otpCode = r.dev_code || ''; otpSent = true; if ((location.hash || '') === '#/otp') render(); else go('otp'); })
          .catch(e => { const err = $('#err'); if (err) err.textContent = e.message; else toast(e.message); });
        return;
      }
      otpCode = String(1000 + Math.floor(Math.random() * 9000)); go('otp');
    },
    onOtp(el) {
      const inputs = [...document.querySelectorAll('.otp input')];
      // Вставка из буфера или автоподстановка кода из SMS: раскладываем цифры по клеткам
      const digits = el.value.replace(/\D/g, '').slice(0, 4 - +el.dataset.i).split('');
      el.value = digits[0] || '';
      digits.slice(1).forEach((d, k) => { inputs[+el.dataset.i + 1 + k].value = d; });
      const next = +el.dataset.i + Math.max(digits.length, 1);
      if (el.value && next <= 3) inputs[next].focus();
      const code = inputs.map(i => i.value).join('');
      if (code.length === 4 && LIVE) {
        inputs.forEach(i => (i.disabled = true));
        api('/auth/sms/verify', { method: 'POST', body: authBody({ phone: pendingPhone, code }) })
          .then(r => afterLogin(r.session))
          .catch(e => { $('#err').textContent = e.message; inputs.forEach(i => { i.disabled = false; i.value = ''; }); inputs[0].focus(); });
        return;
      }
      if (code.length === 4) {
        if (code === otpCode) { login({ phone: pendingPhone, telegram: false }); }
        else { $('#err').textContent = T`Неверный код. Попробуйте ещё раз.`; inputs.forEach(i => (i.value = '')); inputs[0].focus(); }
      }
    },
    otpKey(e, el) { if (e.key === 'Backspace' && !el.value && +el.dataset.i > 0) document.querySelectorAll('.otp input')[+el.dataset.i - 1].focus(); },
    tgLogin() {
      if (LIVE && TG) return A.tgWebApp();
      if (LIVE) return A.tgLive();
      modal(`<div style="text-align:center"><div class="sheet-ic">${ic('send')}</div><h3>${T`Вход через Telegram`}</h3>
        <p>${T`В рабочей версии откроется Telegram: нужно нажать «Подтвердить», и бот передаст номер телефона.`}</p>
        <button class="btn tg" style="margin-top:18px" onclick="A.tgConfirm()">${T`Подтвердить (демо)`}</button></div>`);
    },
    tgConfirm() { closeModal(); login({ phone: '7071234567', telegram: true }); },
    // Вход через WhatsApp: клиент отправляет боту готовый текст, бот отвечает кодом (для этого окна) и ссылкой
    async waLogin() {
      let st;
      try { st = await api('/auth/wa/start', { method: 'POST', body: authBody() }); }
      catch (e) { toast(e.message); return; }
      A._wa = st.token;
      modal(`<div style="text-align:center"><div class="sheet-ic">${ic('chat')}</div><h3>${T`Вход через WhatsApp`}</h3>
        <p>${T`1. Откройте WhatsApp и отправьте готовое сообщение «${esc(st.text)}» — менять его не нужно.`}</p>
        <a class="btn wa" style="margin-top:12px;text-decoration:none" href="${esc(st.link)}" target="_blank" rel="noopener">${T`Открыть WhatsApp`}</a>
        <p style="margin-top:16px">${T`2. Бот сразу ответит кодом — введите его здесь:`}</p>
        <input class="input" id="waCode" inputmode="numeric" autocomplete="one-time-code" maxlength="4" placeholder="••••" aria-label="${T`Код из 4 цифр`}"
          style="text-align:center;font-size:24px;letter-spacing:8px;margin-top:6px" oninput="A.waCode(this)">
        <div class="error" id="waErr"></div>
        <p class="small muted">${T`Или нажмите ссылку из ответа бота — вход выполнится сам. Код действует ${st.expires_minutes} минут.`}</p></div>`);
    },
    async waCode(el) {
      const code = el.value.replace(/\D/g, '').slice(0, 4); el.value = code;
      if (code.length !== 4) return;
      el.disabled = true;
      try { const r = await api('/auth/wa/verify', { method: 'POST', body: { token: A._wa, code } }); closeModal(); await afterLogin(r.session); }
      catch (e) { const er = $('#waErr'); if (er) er.textContent = e.message; el.disabled = false; el.value = ''; el.focus(); }
    },
    // Ссылка входа #/login/<токен> (из ответа бота WhatsApp или из Telegram). Ссылку мог прислать кто угодно, поэтому
    // сначала показываем, чей это аккаунт: раньше чужая ссылка молча переключала гостя, и его бонусы шли другому
    async linkLogin(token) {
      if (A._linkBusy) return; A._linkBusy = true;
      history.replaceState(null, '', location.pathname + location.search + '#/welcome');   // убираем ссылку из адреса
      try {
        A._link = decodeURIComponent(token);
        const { phone } = await api('/auth/link', { method: 'POST', body: { token: A._link, check: true } });
        if (session && !S.user) await sync().catch(() => {});               // вход есть, а данные ещё не загружены
        const mine = S.user && phoneMask(S.user.phone);
        if (mine === phone) { A.linkDone(); return; }                       // уже в этом аккаунте — входить незачем
        modal(`<div style="text-align:center"><div class="sheet-ic">${ic('users')}</div><h3>${mine ? T`Сменить аккаунт?` : T`Войти в клуб?`}</h3>
          <p>${mine ? `${T`Сейчас вы в аккаунте <b style="white-space:nowrap">${esc(mine)}</b>. Ссылка откроет другой: <b style="white-space:nowrap">${esc(phone)}</b>.`}`
            : `${T`Ссылка откроет аккаунт <b style="white-space:nowrap">${esc(phone)}</b>.`}`}</p>
          <p>${T`Если это не ваш номер, не входите: бонусы за ваши покупки получит другой человек.`}</p>
          ${mine ? `<button class="btn main" style="margin-top:18px" onclick="A.close()">${T`Остаться в своём`}</button>
            <button class="btn ghost" style="margin-top:8px" onclick="A.linkGo(this)">${T`Сменить аккаунт`}</button>`
          : `<button class="btn main" style="margin-top:18px" onclick="A.linkGo(this)">${T`Это мой номер — войти`}</button>
            <button class="btn ghost" style="margin-top:8px" onclick="A.close()">${T`Не входить`}</button>`}</div>`);
      }
      catch (e) { toast(e.message); }
      finally { A._linkBusy = false; }
    },
    async linkGo(btn) {
      btn.disabled = true;
      try {
        const old = session, r = await api('/auth/link', { method: 'POST', body: { token: A._link } });
        if (old) await leave(old);
        closeModal(); await afterLogin(r.session); A.linkDone();
      } catch (e) { closeModal(); toast(e.message); }
    },
    // Из Telegram открывали, чтобы добавить значок на экран «Домой»
    linkDone() {
      if (/[?&]install=1/.test(location.search)) { history.replaceState(null, '', location.pathname + '#/install'); render(); }
    },
    // Вход через бота клуба: открываем Telegram, ждём, пока клиент поделится номером
    async tgLive() {
      let start;
      try { start = await api('/auth/telegram/start', { method: 'POST', body: authBody() }); }
      catch (e) { toast(e.message); return; }
      if (!start.link) { toast(T`Бот клуба ещё не настроен на сервере`); return; }
      // Ссылка tg:// открывает приложение Telegram сразу. Ссылка https://t.me в установленном приложении клуба
      // (и на iPhone) открывала пустую вкладку браузера с крестиком, которая оставалась висеть после возврата.
      const u = new URL(start.link);
      const appLink = `tg://resolve?domain=${u.pathname.slice(1)}&start=${encodeURIComponent(u.searchParams.get('start') || '')}`;
      const m = modal(`<div style="text-align:center"><div class="sheet-ic">${ic('send')}</div><h3>${T`Подтвердите в Telegram`}</h3>
        <p>${T`В боте клуба нажмите «Старт», затем «📱 Поделиться номером». Бот пришлёт код — вернитесь сюда и введите его.`}</p>
        <a class="btn tg" style="margin-top:18px;text-decoration:none" href="${appLink}">${T`Открыть Telegram`}</a>
        <p class="small" id="tgWait">${T`Ждём подтверждения…`}</p>
        <p class="small">${T`Нет приложения Telegram? <a href="${start.link}" target="_blank" rel="noopener">Открыть в браузере</a>`}</p></div>`);
      location.href = appLink;                                 // страница при этом остаётся на месте
      const until = Date.now() + start.expires_minutes * 60000;
      let timer = 0, busy = false;
      const poll = async () => {
        clearTimeout(timer);
        if (!document.body.contains(m)) { document.removeEventListener('visibilitychange', onBack); return; }  // окно закрыли
        if (Date.now() > until) { $('#tgWait').textContent = T`Время вышло. Закройте окно и попробуйте снова.`; return; }
        if (busy) return;
        busy = true;
        try {
          const st = await api('/auth/telegram/status?token=' + encodeURIComponent(start.token));
          if (st.status === 'ok') { document.removeEventListener('visibilitychange', onBack); closeModal(); await afterLogin(st.session); return; }
          // номер подтверждён в боте — вход завершается кодом из сообщения бота, только в этом окне
          if (st.status === 'code') { document.removeEventListener('visibilitychange', onBack); A.tgAskCode(start.token); return; }
        } catch (e) { $('#tgWait').textContent = e.message; return; }
        finally { busy = false; }
        timer = setTimeout(poll, 2000);
      };
      // Вернулись из Telegram — проверяем сразу, не дожидаясь таймера (в фоне телефон таймеры останавливает)
      const onBack = () => { if (document.visibilityState === 'visible') poll(); };
      document.addEventListener('visibilitychange', onBack);
      timer = setTimeout(poll, 2000);
    },
    // Код из сообщения бота: без него чужая ссылка входа, присланная жертве, не даёт войти в её аккаунт
    tgAskCode(token) {
      A._tgToken = token;
      const sheet = $('#modal .sheet'); if (!sheet) return;
      sheet.innerHTML = `<div class="grab"></div><div style="text-align:center"><div class="sheet-ic">${ic('send')}</div><h3>${T`Введите код из Telegram`}</h3>
        <p>${T`Бот клуба прислал вам 4 цифры. Введите их здесь — так мы убедимся, что вход начали вы.`}</p>
        <input class="input" id="tgCode" inputmode="numeric" autocomplete="one-time-code" maxlength="4" placeholder="••••" aria-label="${T`Код из 4 цифр`}"
          style="text-align:center;font-size:24px;letter-spacing:8px;margin-top:12px" oninput="A.tgCode(this)">
        <div class="error" id="tgErr"></div>
        <p class="small muted">${T`Код никому не сообщайте. Если бот прислал код, а вы не входили, — ничего не вводите.`}</p></div>`;
      const el = $('#tgCode'); if (el) el.focus();
    },
    async tgCode(el) {
      const code = el.value.replace(/\D/g, '').slice(0, 4); el.value = code;
      if (code.length !== 4) return;
      el.disabled = true;
      try { const r = await api('/auth/telegram/verify', { method: 'POST', body: { token: A._tgToken, code } }); closeModal(); await afterLogin(r.session); }
      catch (e) { const er = $('#tgErr'); if (er) er.textContent = e.message; el.disabled = false; el.value = ''; el.focus(); }
    },
    // Вход внутри Telegram: без ссылок и ожидания — сервер проверяет подпись Telegram
    async tgWebApp() {
      const r = await tgWebAppRequest().catch(e => { toast(e.message); return null; });
      if (!r) return;
      if (r.status === 'ok') { closeModal(); await afterLogin(r.session); return; }
      modal(`<div style="text-align:center"><div class="sheet-ic">${ic('mobile')}</div><h3>${T`Поделитесь номером`}</h3>
        <p>${T`По номеру мы найдём ваши бонусы в WeDrink и DearBox. Это нужно один раз — дальше вход будет автоматическим.`}</p>
        <button class="btn tg" style="margin-top:18px" onclick="A.tgShare()">${T`Поделиться номером`}</button>
        <p class="small" id="tgWait"></p></div>`);
    },
    tgShare() {
      const say = t => { const el = $('#tgWait'); if (el) el.textContent = t; };
      if (!TG.requestContact || !TG.isVersionAtLeast || !TG.isVersionAtLeast('6.9')) { say(T`Обновите Telegram до последней версии и попробуйте снова.`); return; }
      // Повторное нажатие, пока окно Telegram ещё открыто, вызывает ошибку — просто ждём ответа на первое
      try { TG.requestContact(shared => {
        if (!shared) { say(T`Без номера войти не получится — нажмите кнопку ещё раз.`); return; }
        say(T`Проверяем…`);
        let tries = 0;
        const again = async () => {   // контакт приходит боту, а не приложению — ждём, пока бот его привяжет
          tries++;
          let r;
          try { r = await tgWebAppRequest(); } catch (e) { say(e.message); return; }
          if (r.status === 'ok') { closeModal(); await afterLogin(r.session); return; }
          if (tries < 10) setTimeout(again, 1500); else say(T`Не получилось. Закройте приложение клуба и откройте снова.`);
        };
        setTimeout(again, 1000);
      }); } catch (e) { say(T`Подтвердите номер в окне Telegram.`); }
    },
    pickSex(s) { document.querySelectorAll('#sx button').forEach((b, i) => b.classList.toggle('on', (i === 0 ? 'f' : 'm') === s)); A._sex = s; },
    saveSetup() {
      const bd = bdayValue(), sx = A._sex || (S.user && S.user.gender);
      if (bd === null) { $('#err').textContent = T`Выберите и день, и месяц рождения — или оставьте оба поля пустыми`; return; }
      if (LIVE) {
        // Поля «Код друга» здесь нет (17.12.2026): код из ссылки-приглашения сервер получает уже при входе
        api('/me/profile', { method: 'PUT', body: { name: $('#nm').value.trim(), birthday: bd || null, gender: sx || '' } })
          .then(() => sync()).then(() => go('onboarding'))
          .catch(e => { $('#err').textContent = e.message; });
        return;
      }
      Object.assign(S.user, { name: $('#nm').value.trim(), birthday: bd || '', gender: sx });
      S.profileDone = true;
      if (WELCOME_MODE === 'profile') { S.balance += WELCOME_BONUS; S.events.push({ e: '🎉', text: T`Приветственные +${bon(WELCOME_BONUS)} за профиль`, at: now() }); }
      save(); go('onboarding');
    },
    nextSlide() { if (slide < slides().length - 1) { slide++; render(); } else A.finishOnboarding(); },
    finishOnboarding() {
      S.onboarded = true; S.startSteps = startSteps(); S.startStep = 0; S.startPending = S.startSteps.length > 0;
      save(); go(S.startPending ? 'start' : 'home');
      if (WELCOME_MODE === 'profile' && WELCOME_BONUS) setTimeout(() => toast(T`+${bon(WELCOME_BONUS)} за профиль`), 400);
    },

    showQR() {
      const m = modal(`<button class="close" onclick="A.close()" aria-label="${T`Закрыть`}">${ic('x')}</button><div style="text-align:center"><h3>${T`Ваш QR-код`}</h3>
        <p>${T`Покажите кассиру в WeDrink или DearBox — бонусы начислятся после оплаты.`}</p>
        <div class="qr" id="qrc"></div><div class="code" id="qrt">${clientCode()}</div>
        <div class="qr-timer" id="qrbar" hidden><i></i></div>
        <p class="small" id="qrnote" hidden>${T`Код меняется каждые 30 секунд`}</p>
        <p class="small">${T`Баланс: <b style="color:var(--ink)">${bon(S.balance)}</b> · кэшбэк ${cashbackNow()}%`}</p></div>`);
      let shown = null, lock = null;
      const tick = async () => {
        if (!document.body.contains(m)) { clearInterval(timer); if (lock) lock.release().catch(() => {}); return; }
        const q = await qrCode();
        if (q.text !== shown) { if (!shown) M.qr(m.querySelector('#qrc')); shown = q.text; drawQR(m.querySelector('#qrc'), q.text); m.querySelector('#qrt').textContent = q.text; }
        const bar = m.querySelector('#qrbar');
        if (q.left) { bar.hidden = false; m.querySelector('#qrnote').hidden = false; bar.firstChild.style.width = (q.left / q.step * 100) + '%'; }
      };
      const timer = setInterval(tick, 1000); tick();
      // экран не гаснет, пока открыт QR; закрыли окно — отпускаем (в tick)
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { lock = l; if (!document.body.contains(m)) l.release(); }).catch(() => {});
    },
    close: closeModal,
    openChest() {
      const n = nextLevel(); if (!n || !chestReady()) return;
      const m = modal(`<div id="chestStage"><h3>${T`Новый уровень!`}</h3><p>${T`Нажмите на подарок, чтобы открыть`}</p>
        <div class="big-chest" id="bigChest" onclick="A.crack()">${ic('gift')}</div>
        <button class="btn main" style="margin-top:16px" onclick="A.crack()">${T`Забрать подарок`}</button></div>`, true);
      m.dataset.lock = '1';
    },
    crack() {
      const c = $('#bigChest'); if (!c || c.classList.contains('shake')) return; c.classList.add('shake');
      if (LIVE) {
        const wait = new Promise(r => setTimeout(r, 900));
        Promise.all([api('/me/chest/open', { method: 'POST' }), wait]).then(([r]) => {
          showReveal(r.level, r.repeat || !r.gift ? null : { e: r.gift.emoji, title: r.gift.title, brand: r.gift.brand, bonus: r.bonus || 0 });
          sync().catch(() => {});
        }).catch(e => { closeModal(); toast(e.message); });
        return;
      }
      setTimeout(() => {
        S.opened++; const l = cur();
        const gift = { id: 'g' + Date.now(), e: l.gift.e, title: l.gift.title, brand: l.gift.brand, until: '31.01', code: 'GF-' + Math.floor(1000 + Math.random() * 9000), used: false };
        S.gifts.unshift(gift);
        S.events.push({ e: '⬆️', text: T`Новый уровень ${l.n} — ${l.name}`, at: now() }, { e: '🎁', text: T`Подарок уровня: ${l.gift.title}`, at: now() });
        save(); showReveal(l, gift);
      }, 900);
    },
    charCard(n) {
      const l = LEVELS[n - 1];
      modal(`<div style="text-align:center"><div class="big-e"><img src="${petSrc(l)}" alt=""></div><h3>${esc(l.name)}</h3><p>${T`Уровень ${l.n} · кэшбэк ${l.cb}% · от ${fmt(l.from)} ₸ покупок`}</p>
        ${l.n > 1 ? `<div class="gift-box">${ic('gift')}${giftLine(l.gift)}</div>` : ''}</div>`);
    },
    showGift(id) {
      const g = S.gifts.find(x => String(x.id) === String(id)); if (!g) return;
      const m = modal(`<button class="close" onclick="A.close()" aria-label="${T`Закрыть`}">${ic('x')}</button><div style="text-align:center">${g.image ? `<img src="${esc(media(g.image))}" alt="" style="width:120px;height:120px;object-fit:cover;border-radius:22px">` : `<div style="font-size:60px">${esc(g.e)}</div>`}<h3>${esc(g.title)}</h3>
        ${g.desc ? `<p>${esc(g.desc)}</p>` : ''}<p>${T`${esc(g.brand)} · действует до ${g.until}. Покажите код кассиру.`}</p><div class="qr" id="gqr" style="width:170px;height:170px"></div><div class="code">${g.code}</div>
        ${LIVE ? `<p class="small">${T`Кассир отсканирует код — подарок отметится сам.`}</p>` : `<button class="btn ghost" style="margin-top:16px" onclick="A.useGift('${g.id}')">${T`Кассир отметил — подарок получен`}</button>`}</div>`);
      drawQR(m.querySelector('#gqr'), g.code);
    },
    useGift(id) { const g = S.gifts.find(x => String(x.id) === String(id)); if (g) g.used = true; save(); closeModal(); render(); toast(T`Подарок получен`); },

    menuTab(b) {
      if (b === menuBrand) return;
      const i = brandsOn().indexOf(b), dir = i > brandsOn().indexOf(menuBrand) ? 1 : -1;
      menuBrand = b; menuCat = 'all'; render();
      M.slide(document.querySelector('.tabs .thumb'), i - dir, i); M.shift($('#menuList'), dir);
    },
    menuCat(c) { menuCat = c; render(); },
    searchMenu(v) { menuQuery = v; const pos = $('#q').selectionStart; render(); const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos); },
    toggleFavs() { onlyFavs = !onlyFavs; render(); },
    openFavs() { onlyFavs = true; menuQuery = ''; menuCat = 'all'; go('menu'); },
    fav(n) {
      const i = S.favs.indexOf(n); i >= 0 ? S.favs.splice(i, 1) : S.favs.push(n); save(); render();
      M.heart([...document.querySelectorAll('.fav')].find(x => x.dataset.n === n));
      toast(i >= 0 ? T`Убрано из избранного` : T`Добавлено в избранное`);
      if (LIVE) (i >= 0 ? api('/me/favorites?item=' + encodeURIComponent(n), { method: 'DELETE' }) : api('/me/favorites', { method: 'POST', body: { item: n } })).catch(e => toast(e.message));
    },
    item(n) {
      const f = findItem(n); if (!f) return; const [name, note, price, e, bg, from, photo, desc] = f.i, liked = S.favs.includes(name);
      const key = JSON.stringify(name).replace(/"/g, '&quot;');
      const m = modal(`<button class="close" onclick="A.close()" aria-label="${T`Закрыть`}">${ic('x')}</button><div class="item-ph" ${photo ? '' : `style="background:${esc(bg)}"`}>${photo ? `<img src="${esc(media(photo))}" alt="">` : esc(e)}</div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-top:16px">
          <div><div class="muted small">${dot(f.b)}${esc(bn(f.b))} · ${esc(tr(f.c))}</div><h3 style="margin-top:4px">${esc(tr(name))}</h3>${tr(name) === name ? '' : `<div class="muted small" lang="ru">${esc(name)}</div>`}</div>
          <div class="num" style="font-size:22px;font-weight:600;white-space:nowrap">${cost(price, from)}</div></div>
        ${desc ? `<p style="color:var(--ink)">${esc(trText(desc))}</p>` : ''}
        ${note ? `<p class="${note === 'нет в наличии' ? 'tag-off' : 'tag-hot'}">${note === 'хит' ? T`Хит продаж` : note === 'нет в наличии' ? T`Сейчас нет в наличии` : esc(tr(note))}</p>` : ''}
        <p>${T`Кэшбэк на вашем уровне: <b style="color:var(--wd-ink)">≈ ${bon(price * cashbackNow() / 100)}</b>${from ? T` (за минимальный размер)` : ''}.`}</p>
        <button class="btn ${liked ? 'ghost' : 'main'}" style="margin-top:16px" onclick="A.fav(${key});A.close()">${liked ? T`Убрать из избранного` : T`В избранное`}</button>`);
      M.flyPhoto(m);
    },
    histFilter(f) { histFilter = f; render(); },
    consentCheck() { $('#cGo').disabled = !$('#cMain').checked; },
    async giveConsent() {
      if (!$('#cMain').checked) return;
      try {
        await api('/me/consent', { method: 'POST', body: { version: S.live.legalVersion || (window.LEGAL || {}).version, marketing: $('#cMkt').checked } });
        await sync(); render();
      } catch (e) { $('#err').textContent = e.message; }
    },
    async toggleMarketing() {
      try { const r = await api('/me/marketing', { method: 'PUT', body: { on: !(S.live && S.live.marketing) } }); S.live.marketing = r.marketing; save(); render();
        toast(r.marketing ? T`Будем сообщать об акциях и новинках` : T`Рекламные сообщения выключены`); }
      catch (e) { toast(e.message); }
    },
    async deleteAccount() {
      // свежий баланс: бонусы могли измениться (покупка, возврат), пока приложение было открыто
      try { await sync(); } catch (e) {}
      modal(`<h3>${T`Удалить аккаунт?`}</h3>
        <p>${T`Сотрём ваш номер, имя, дату рождения, переписку и избранное. <b>Бонусы (${fmt(Math.max(S.balance, 0))}) и неполученные подарки сгорят.</b> Покупки останутся в учёте заведений без связи с вами.`}</p>
        <p>${T`Восстановить аккаунт нельзя. Если зарегистрируетесь снова с этим номером, приветственных бонусов не будет.`}</p>
        <div class="error" id="delErr"></div>
        <button class="btn danger" style="margin-top:14px" onclick="A.deleteAccountYes()">${T`Удалить навсегда`}</button>
        <button class="btn ghost" style="margin-top:8px" onclick="A.close()">${T`Отмена`}</button>`);
    },
    async deleteAccountYes() {
      try {
        await api('/me/delete', { method: 'POST', body: { confirm: true } });
        session = ''; store.set('club:session', ''); S = fresh(); save(); slide = 0; closeModal(); go('welcome');
        toast(T`Аккаунт удалён`);
      } catch (e) { const el = $('#delErr'); if (el) el.textContent = e.message; else toast(e.message); }
    },
    menuView() { menuView = menuView === '1' ? '2' : '1'; store.set('club:menuView', menuView === '1' ? '1' : ''); render(); },
    check(idx) {
      const h = S.hist[idx]; if (!h || h.bonus) return;
      const items = h.items || [];
      const tiles = items.map(it => {
        const f = matchItem(it.name, h.brand), [, , , e, bg, , photo] = f ? f.i : [0, 0, 0, '🧋', 'var(--soft)'];
        const key = f ? JSON.stringify(f.i[0]).replace(/"/g, '&quot;') : '';
        return `<div class="tile ${f ? 'tappable' : ''}" ${f ? `onclick="A.item(${key})"` : ''}>${phHtml(bg, e, photo)}${it.qty > 1 ? `<span class="qty">×${it.qty}</span>` : ''}</div>
          <div class="n">${esc(checkName(it.name, f && f.i))}</div><div class="p">${fmt(it.price * it.qty)} ₸</div></div>`;
      }).join('');
      modal(`<button class="close" onclick="A.close()" aria-label="${T`Закрыть`}">${ic('x')}</button>
        <div class="muted small">${dot(h.brand)}${esc(h.place)} · ${h.at}</div><h3 style="margin-top:4px">${T`Чек на ${fmt(h.sum)} ₸`}</h3>
        ${items.length ? `<div class="tiles g${items.length === 1 ? 1 : 2}" style="margin-top:14px">${tiles}</div>`
          : `<p>${T`Касса не передала, что было в этом чеке, поэтому фото напитков здесь нет.`}</p>`}
        <div class="card list" style="margin-top:14px">
          ${h.plus ? `<div class="r"><div class="grow">${T`Начислено бонусов`}</div><div class="plus">+${fmt(h.plus)}</div></div>` : ''}
          ${h.minus ? `<div class="r"><div class="grow">${T`Оплачено бонусами`}</div><div class="minus">−${fmt(h.minus)}</div></div>` : ''}
          ${h.refunded ? `<div class="r"><div class="grow">${T`Покупку вернули — бонусы пересчитаны`}</div></div>` : ''}
          ${!h.plus && !h.minus && !h.refunded ? `<div class="r"><div class="grow muted">${T`Бонусов по этому чеку нет`}</div></div>` : ''}
        </div>`);
    },

    simulate(brand) {
      const amount = brand === 'wd' ? 4000 : 3500, c = cur(), bonus = Math.round(amount * c.cb / 100);
      const wasReady = chestReady();
      S.spent += amount; S.balance += bonus;
      const pick = MENU[brand].flatMap(([, items]) => items), it = pick[Math.floor(Math.random() * pick.length)];
      S.hist.unshift({ brand, place: brand === 'wd' ? 'WeDrink' : 'DearBox · ТРЦ «Рио»', at: now(), sum: amount, plus: bonus, minus: 0,
        items: it ? [{ name: it[0], qty: 1, price: amount }] : [] });
      S.events.push({ e: '💰', text: `Начислено +${bon(bonus)} (${bn(brand)})`, at: now() });
      S.ch.visits3 = Math.min((S.ch.visits3 || 0) + 1, 3);
      if (brand === 'db' || (S.hist.some(h => h.brand === 'wd') && S.hist.some(h => h.brand === 'db'))) S.ch.both = 2;
      if (!wasReady && chestReady()) S.events.push({ e: '🎁', text: 'Вы открыли новый уровень!', at: now() });
      save(); toast(`+${bon(bonus)} за покупку на ${fmt(amount)} ₸`);
      if (chestReady()) setTimeout(() => go('home'), 600); else render();
    },
    reset() { if (!confirm(T`Сбросить все данные прототипа на этом телефоне?`)) return; S = fresh(); save(); slide = 0; go('welcome'); },
    logout() {
      if (!confirm(T`Выйти из клуба на этом телефоне?`)) return;
      if (LIVE && session) leave(session);
      session = ''; store.set('club:session', ''); S = fresh(); save(); slide = 0; go('welcome');
    },
    saveEdit() {
      if (LIVE) {
        const bd = bdayValue(), gender = A._sex || S.user.gender;
        if (bd === null) { toast(T`Выберите и день, и месяц рождения`); return; }
        api('/me/profile', { method: 'PUT', body: { name: $('#nm').value.trim(), birthday: S.user.birthday || bd || null, gender: gender || '' } })   // уже указанную дату не трогаем (у старых клиентов — с годом)
          .then(sync).then(() => { toast(T`Сохранено`); back('profile'); }).catch(e => toast(e.message));
        return;
      }
      Object.assign(S.user, { name: $('#nm').value.trim(), birthday: bdayValue() || S.user.birthday, gender: A._sex || S.user.gender });
      save(); toast(T`Сохранено`); back('profile');
    },
    linkTg() {
      if (LIVE) { toast(S.user.telegram ? T`Telegram уже привязан` : T`Выйдите и войдите через Telegram — он привяжется к номеру`); return; }
      S.user.telegram = !S.user.telegram; S.notif.tg = S.user.telegram; save(); render(); toast(S.user.telegram ? T`Telegram привязан (демо)` : T`Telegram отвязан`);
    },
    async togglePush() {
      if (LIVE) {
        try {
          if (S.notif.push) { await disablePush(); S.notif.push = false; toast(T`Push-уведомления выключены`); }
          else { await enablePush(); S.notif.push = true; S.pushAsked = true; toast(T`Уведомления включены`); }
        } catch (e) { toast(e.message); }
        save(); render(); return;
      }
      if (S.notif.push) { S.notif.push = false; save(); render(); return; }
      if (!('Notification' in window)) { toast(T`Сначала добавьте приложение на экран «Домой»`); return; }
      Notification.requestPermission().then(p => {
        S.notif.push = p === 'granted'; save(); render();
        toast(p === 'granted' ? T`Уведомления включены` : T`Разрешение не выдано — включите в настройках телефона`);
      });
    },
    toggleTg() {
      if (LIVE) {
        if (!S.notif.tgLinked) { toast(T`Сначала войдите в клуб через Telegram`); return; }
        api('/me/notify', { method: 'PUT', body: { telegram: !S.notif.tg } })
          .then(r => { S.notif.tg = r.telegram; save(); render(); toast(r.telegram ? T`Сообщения в Telegram включены` : T`Сообщения в Telegram выключены`); })
          .catch(e => toast(e.message));
        return;
      }
      S.notif.tg = !S.notif.tg; if (S.notif.tg) S.user.telegram = true; save(); render();
    },
    // Карточка на главной: один раз предложить уведомления (нажатие кнопки нужно iPhone для разрешения)
    async askPush() {
      try { await enablePush(); S.notif.push = true; toast(T`Готово, сообщим о бонусах и подарках`); } catch (e) { toast(e.message); }
      S.pushAsked = true; save(); render();
    },
    skipPush() { S.pushAsked = true; save(); render(); },
    sendFb() {
      const t = $('#fb'), text = t.value.trim(); if (!text) { toast(T`Напишите сообщение`); return; }
      if (LIVE) {
        if (t.readOnly) return;              // уже отправляем
        t.readOnly = true;                   // текст убираем, только когда он дошёл: при обрыве связи он пропадал
        api('/me/chat', { method: 'POST', body: { text } }).then(() => { t.value = ''; return sync(); }).then(render)
          .catch(e => toast(e.message)).then(() => { t.readOnly = false; });
        return;
      }
      S.chat.push({ from: 'me', text, at: now() }); save(); render();
      setTimeout(() => {
        S.chat.push({ from: 'them', text: T`Спасибо, что написали! Разберёмся и ответим здесь же. (демо-ответ)`, at: now() });
        save(); if (location.hash === '#/feedback') render();
      }, 1800);
    },
    enterRef() {
      const code = ($('#refc2').value || '').trim().toUpperCase();
      if (!code) { toast(T`Введите код друга`); return; }
      api('/me/referral', { method: 'POST', body: { code } })
        .then(() => api('/me/invite')).then(r => { S.invite = r; render(); toast(T`Код принят. Друг получит бонусы после вашей первой покупки`); })
        .catch(e => toast(e.message));
    },
    shareInvite() {
      // Только код приглашения (FR…), а не код клиента (C…): по коду клиента кассир начисляет и списывает бонусы.
      const url = inviteLink();
      const text = T`Присоединяйся к Bubble Club — кэшбэк и подарки в WeDrink и DearBox: ${url}`;
      if (navigator.share) navigator.share({ title: 'Bubble Club', text, url }).catch(() => {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast(T`Ссылка скопирована`), () => toast(url));
      else toast(url);
    },
    contacts() {
      // Точки из настроек владельца («Настройки» → «Точки»): адрес, телефон, Instagram, 2ГИС
      const pts = POINTS.filter(p => brandsOn().includes(p.brand));
      const tel = p => p.phone ? `<a class="link" href="tel:${esc(p.phone.replace(/[^+0-9]/g, ''))}">${esc(p.phone)}</a>` : '';
      const map = p => p.gis || 'https://2gis.kz/search/' + encodeURIComponent(p.address || p.name);
      modal(`<h3>${T`Контакты`}</h3><div class="list" style="margin-top:8px">${pts.map(p => `
        <div class="r" style="align-items:flex-start"><div class="ic">${dot(p.brand)}</div><div class="grow"><b>${esc(p.name)}</b>
          <div class="w">${esc([tr(p.about), tr(p.address)].filter(Boolean).join(' · '))}</div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:6px">${tel(p)}
            ${p.instagram ? `<a class="link" href="https://www.instagram.com/${encodeURIComponent(p.instagram)}" target="_blank" rel="noopener">Instagram</a>` : ''}
            <a class="link" href="${esc(map(p))}" target="_blank" rel="noopener">${T`2ГИС`}</a></div></div></div>`).join('')}</div>`);
    },
    startNext() {
      S.startStep = (S.startStep || 0) + 1;
      if (S.startStep >= (S.startSteps || []).length) { A.startDone(); return; }
      save(); render(); window.scrollTo(0, 0);
    },
    startDone() { S.startPending = false; save(); go('home'); },
    // Отказался от уведомлений — предложим ещё один раз, после первой покупки (карточка на главной)
    startSkip(k) { if (k === 'push') S.pushLater = true; A.startNext(); },
    async startPush() {
      try {
        if (LIVE) { await enablePush(); S.notif.push = true; }
        else S.notif.push = (await Notification.requestPermission()) === 'granted';
        if (S.notif.push) toast(T`Готово, сообщим о бонусах и подарках`);
      } catch (e) { toast(e.message); }
      S.pushAsked = true; A.startNext();
    },
    startBday() {
      const bd = bdayValue();
      if (bd === null) { $('#err').textContent = T`Выберите и день, и месяц рождения`; return; }
      if (!bd) { A.startNext(); return; }
      const u = S.user || {};
      if (!LIVE) { u.birthday = bd; save(); A.startNext(); return; }
      api('/me/profile', { method: 'PUT', body: { name: u.name || '', birthday: bd, gender: u.gender || '' } })
        .then(() => sync()).then(() => A.startNext()).catch(e => { $('#err').textContent = e.message; });
    },
    // Из Telegram значок не добавить: открываем клуб в браузере по одноразовой ссылке входа (10 минут)
    async openInBrowser() {
      try {
        const r = await api('/me/login-link', { method: 'POST' });
        TG.openLink(location.origin + location.pathname + '?install=1#/login/' + encodeURIComponent(r.token));
      } catch (e) { toast(e.message); }
    },
    install() {
      if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt.userChoice.then(c => { deferredPrompt = null; if (c.outcome === 'accepted') A.hideInstall(); }); }
      else toast(T`Safari: ≡ → «Поделиться» → «Ещё» → «На экран „Домой“»`);
    },
    hideInstall() { S.installHidden = true; save(); const i = $('#install'); if (i) i.classList.remove('on'); },
    render: () => render(),
  };

  function login(u) {
    S = fresh(); S.user = Object.assign({ createdAt: now() }, u); seedDemo(); save();
    go('setup');
  }

  // ---------- Маршруты ----------
  const TABS = [['home', 'home', 'Главная'], ['menu', 'menu', 'Меню'], ['collection', 'levels', 'Уровни'], ['history', 'history', 'История'], ['profile', 'profile', 'Профиль']];
  const PUBLIC = ['welcome', 'phone', 'otp', 'rules', 'terms', 'privacy', 'login'];
  const DOCS = ['rules', 'terms', 'privacy'];
  let shownKey = '', trail = [], lastBal = null, plusN = 0, homeLevel = 0, homeOn = false, pathSeen = false;
  // Бонусов стало больше, чем было на экране, — над балансом всплывает «+176»
  function plus() {
    if (S.balance > lastBal) { plusN = S.balance - lastBal; M.scene('plus', () => M.gain('+' + fmt(plusN))); }
    else M.again('plus', () => M.gain('+' + fmt(plusN)), 2200);
    lastBal = S.balance;
  }
  // 1 — вперёд (новый экран справа), -1 — назад
  function turn(key, route) {
    const tab = r => TABS.findIndex(t => t[0] === r), from = tab(shownKey.split('/')[0]), to = tab(route);
    if (from >= 0 && to >= 0) { trail = [key]; return to > from ? 1 : -1; }
    if (trail.length > 1 && trail[trail.length - 2] === key) { trail.pop(); return -1; }
    if (to >= 0) { trail = [key]; return -1; }
    trail.push(key); return 1;
  }
  function drawTabs(app, isTab, route) {
    let nav = app.querySelector('nav.tabbar');
    if (!isTab) { if (nav) nav.remove(); return; }
    if (!nav) {
      nav = document.createElement('nav'); nav.className = 'tabbar';
      nav.innerHTML = '<i class="pane"></i><i class="mark"></i>' + TABS.map(([k, i, t]) => `<button data-k="${k}" onclick="A.go('${k}')"><img class="i" src="img/nav/${i}.png" alt="">${tr(t)}</button>`).join('');
      app.appendChild(nav); if (shownKey) M.tabs(nav);
    }
    const at = TABS.findIndex(t => t[0] === route); nav.style.setProperty('--t', at);
    if (nav.glide) nav.glide(at); else if (window.Glass) Glass.bar(nav, i => go(TABS[i][0]));
    nav.querySelectorAll('button').forEach(b => {
      const on = b.dataset.k === route; b.className = on ? 'on' : ''; on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
      const d = b.querySelector('.navdot'), need = b.dataset.k === 'profile' && unreadMsgs();
      if (need && !d) b.insertAdjacentHTML('beforeend', '<i class="navdot"></i>'); else if (!need && d) d.remove();
    });
  }
  // Что оживает на экране: главная — при открытии приложения и на новом уровне, путь уровней — один раз
  function enter(route) {
    if (!S.user) homeLevel = 0;                       // вышли — у следующего гостя всё с начала
    if (route === 'home') {
      if (homeLevel !== S.opened) {
        const first = !homeLevel; homeLevel = S.opened; if (first) lastBal = S.balance;
        homeOn = false;
        M.afterSplash(() => {
          homeOn = true; if (shownKey !== 'home//') return;
          M.scene('home', M.home); M.balance(S.balance, levelPart(), fmt, true); plus();
        });
      } else if (homeOn) {
        M.again('home', M.home); M.balance(S.balance, levelPart(), fmt); plus();
      }
    } else if (route === 'collection') { if (!pathSeen) { pathSeen = true; M.scene('path', M.path); } else M.again('path', M.path); }
  }
  function render() {
    let [route, arg] = (location.hash.replace(/^#\/?/, '') || 'home').split('/');
    if (!S.user && !PUBLIC.includes(route)) route = 'welcome';
    else if (S.user && LIVE && S.live && S.live.consentRequired && !DOCS.includes(route)) route = 'consent';
    else if (S.user && !S.profileDone && !DOCS.includes(route)) route = 'setup';
    else if (S.user && S.profileDone && !S.onboarded && !DOCS.includes(route)) route = 'onboarding';
    else if (S.user && S.startPending && !DOCS.includes(route)) route = 'start';
    else if (S.user && ['welcome', 'phone', 'otp', 'setup', 'onboarding', 'consent', 'start'].includes(route)) route = 'home';
    if (route === 'otp' && !otpCode && !otpSent) route = 'phone';
    if (route === 'login') { if (arg && LIVE) A.linkLogin(arg); route = S.user ? 'home' : 'welcome'; }
    if (!V[route]) route = 'home';
    const view = V[route](arg);
    const isTab = TABS.some(t => t[0] === route);
    const app = $('#app');
    app.className = 'app' + (isTab ? ' with-nav' : '');
    const key = [route, arg || '', route === 'onboarding' ? slide : route === 'start' ? S.startStep : ''].join('/'), moved = key !== shownKey;
    let box = $('#view'); if (!box) { box = document.createElement('div'); box.id = 'view'; app.appendChild(box); }
    const rows = moved ? [] : [...box.querySelectorAll('.chips, .scroll, .nws')].map(x => x.scrollLeft);   // прокрутка рядов при перерисовке не сбивается
    box.innerHTML = view;
    if (!moved) box.querySelectorAll('.chips, .scroll, .nws').forEach((x, i) => { x.scrollLeft = rows[i] || 0; });
    drawTabs(app, isTab, route);
    if (moved) { const dir = turn(key, route); if (shownKey) M.screen(dir); shownKey = key; }
    enter(route);
    // открыл «Сообщения от клуба» или «Написать клубу» — прочитано (подсветка новых остаётся до следующего входа)
    const seenKey = { inbox: 'inbox', feedback: 'chat' }[route];
    if (seenKey && unread(seenKey)) {
      S.unread = Object.assign({}, S.unread, { [seenKey]: 0 }); save();
      if (LIVE) api('/me/seen', { method: 'POST', body: { what: seenKey } }).catch(() => {});
    }
    if (route === 'invite') {
      drawQR($('#refqr'), inviteLink());
      if (LIVE) api('/me/invite').then(r => {
        const had = S.invite && S.invite.can_enter_code; S.invite = r;
        if (had !== r.can_enter_code && location.hash === '#/invite' && !typing()) { render(); return; }
        const n = $('#invN'), e = $('#invE'); if (n) { n.textContent = r.invited; e.textContent = fmt(r.earned); }
      }).catch(() => {});
    }
    if (route === 'feedback') { const c = $('#chat'); window.scrollTo(0, document.body.scrollHeight); }
    if (route === 'otp') { const f = document.querySelector('.otp input'); if (f) f.focus(); startResend(); }
    if (route === 'home') { showInstallHint(); showJubilee(); }
    document.title = 'Bubble Club';
  }
  let resendTimer;
  function startResend() {
    clearInterval(resendTimer); let s = 30;
    resendTimer = setInterval(() => {
      const el = $('#resend'); if (!el) return clearInterval(resendTimer);
      s--; if (s > 0) el.textContent = T`Отправить ещё раз через ${s} с`;
      else { clearInterval(resendTimer); el.innerHTML = `<button class="link" onclick="A.sendCode()">${T`Отправить код ещё раз`}</button>`; }
    }, 1000);
  }
  let lastRoute = '';
  window.addEventListener('hashchange', () => {
    closeModal(); render(); const r = location.hash; if (r !== lastRoute) window.scrollTo(0, 0); lastRoute = r;
    if (/^#\/(home|history|gifts|events|feedback|inbox|profile)$/.test(r)) refresh();   // свежие данные с сервера
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });

  // ---------- PWA ----------
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // iPad с iPadOS 13+ представляется компьютером Mac — узнаём его по сенсорному экрану
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(navigator.userAgent);
  let deferredPrompt = null;
  // Иконку на экран «Домой» предлагаем сразу после входа (решение 15.12.2026; раньше — после первой покупки).
  // Android Chrome — кнопка «Установить» (одно нажатие), iPhone — только вручную через Safari, иначе Apple не даёт.
  const hasPurchase = () => (S.hist || []).some(h => !h.bonus && !h.refunded);
  // «Каждый N-й участник»: подарок дают при регистрации — поздравляем один раз (номер участника не показываем)
  function showJubilee() {
    const g = (S.gifts || []).find(x => x.src === 'hundredth' && !x.used);
    if (!g || (S.jubSeen || []).includes(g.id) || $('#modal')) return;
    S.jubSeen = (S.jubSeen || []).concat(g.id); save();
    modal(`<div style="text-align:center"><div class="big-chest">${ic('cup')}</div><h3>${T`Вы юбилейный участник клуба!`}</h3>
      <p>${T`Напиток в подарок ждёт вас в DearBox. Он уже в «Мои подарки» — покажите его на кассе DearBox.`}</p>
      <button class="btn main" style="margin-top:16px" onclick="A.close();A.go('gifts')">${T`Мои подарки`}</button>
      <button class="btn ghost" style="margin-top:8px" onclick="A.close()">${T`Позже`}</button></div>`);
  }
  function showInstallHint() {
    // Из мини-приложения Telegram добавить на экран «Домой» нельзя — баннер не показываем
    const el = $('#install'); if (!el || standalone || S.installHidden || TG) return;
    const manual = text => { $('#installText').innerHTML = text; $('#installBtn').style.display = 'none'; el.classList.add('on'); };
    if (deferredPrompt) el.classList.add('on');
    else if (isIOS) manual(`${T`<b>Добавьте клуб на экран «Домой»</b>В Safari: ≡ возле адреса → «Поделиться» → «Ещё» → «На экран „Домой“»`}`);
    else if (isAndroid) manual(`${T`<b>Добавьте клуб на главный экран</b>В Chrome: ⋮ → «Установить приложение»`}`);
  }
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredPrompt = e; showInstallHint();
    if (/^#\/(start|install)$/.test(location.hash) && !typing()) render();   // кнопка «Установить» вместо подсказки
  });
  window.addEventListener('appinstalled', () => A.hideInstall());
  if ('serviceWorker' in navigator) {
    const reg = () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
    if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);      // start.js мог загрузить нас уже после load
  }

  if (LIVE) try { srvCfg = JSON.parse(store.get('club:cfg')); applyConfig(srvCfg); } catch (e) { srvCfg = null; }   // прошлые настройки клуба — для работы без интернета
  render();
  refresh();
  if (LIVE && TG && !session) A.tgWebApp();   // внутри Telegram входим сразу, без кнопок
  if (LIVE) api('/config').then(c => { srvCfg = c; applyConfig(c); store.set('club:cfg', JSON.stringify(c)); if (!typing()) render(); }).catch(() => {});
})();
