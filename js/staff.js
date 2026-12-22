/* Общее для кассы и админки: адрес сервера, ключ доступа, запросы, уведомления. */
(function () {
  'use strict';
  const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
  // Касса и админка — отдельные входы на одном устройстве (16.12.2026). Раньше они делили один ключ в браузере:
  // вход кассира (паролем или по ссылке) выкидывал из админки, а «Выйти» на кассе — и из админки тоже.
  const PAGE = /\/admin(\.html)?$/.test(location.pathname) ? 'admin' : 'cashier';
  const sk = (n, page) => `club:${n}:${page || PAGE}`;
  const setSession = (page, token, role, name) => {
    store.set(sk('staffkey', page), token); store.set(sk('staffrole', page), role); store.set(sk('staffname', page), name);
  };
  (function migrate() {          // старый общий вход — в обе страницы (в админку — только вход владельца/администратора)
    const old = store.get('club:staffkey');
    if (!old) return;
    const role = store.get('club:staffrole'), name = store.get('club:staffname');
    if (!store.get(sk('staffkey', 'cashier'))) setSession('cashier', old, role, name);
    if (role === 'owner' && !store.get(sk('staffkey', 'admin'))) setSession('admin', old, role, name);
    ['club:staffkey', 'club:staffrole', 'club:staffname'].forEach(k => store.set(k, ''));
  })();

  const SOFT = 'fill="#BFEDE6"', TEAL = 'stroke="#12A89D"';
  const NAV = {
    chart: `<path d="M4 20h16"/><rect x="5" y="12" width="3.5" height="5" rx="1"/><rect x="10.25" y="8" width="3.5" height="9" rx="1"/><rect x="15.5" y="4" width="3.5" height="13" rx="1" ${SOFT}/>`,
    chat: `<path d="M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" ${TEAL} stroke-width="2.6"/>`,
    settings: `<path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0"/><circle cx="15" cy="6" r="2.2" ${SOFT}/><circle cx="9" cy="12" r="2.2" ${SOFT}/><circle cx="17" cy="18" r="2.2" ${SOFT}/>`,
    scan: `<path d="M3 8V6a3 3 0 0 1 3-3h2M16 3h2a3 3 0 0 1 3 3v2M21 16v2a3 3 0 0 1-3 3h-2M8 21H6a3 3 0 0 1-3-3v-2"/><path d="M7 12h10" ${TEAL}/>`,
    gift: `<rect x="3.5" y="8" width="17" height="4.5" rx="1" ${SOFT}/><path d="M12 8v13M19 12.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6.5"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>`,
  };
  const ICONS = {
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  };

  const sending = {};            // запросы на запись, которые ещё идут (Staff.api)
  const Staff = window.Staff = {
    store,
    apiBase() { return (store.get('club:api') || window.CLUB_API || '').replace(/\/$/, ''); },
    key() { return store.get(sk('staffkey')); },
    role() { return store.get(sk('staffrole')); },
    signOut() { setSession(PAGE, '', '', ''); location.reload(); },
    // Два быстрых нажатия «Сохранить» отправляли запись дважды (ручные бонусы: 600 вместо 300, 23.12.2026): пока такой же
    // запрос на запись не закончился, второй не отправляем — оба нажатия получают один ответ
    api(path, opts = {}) {
      const key = opts.method && opts.method !== 'GET' ? [opts.method, path, JSON.stringify(opts.body)].join(' ') : '';
      if (sending[key]) return sending[key];
      const answer = Staff.request(path, opts);
      if (key) { const free = () => { delete sending[key]; }; sending[key] = answer; answer.then(free, free); }
      return answer;
    },
    async request(path, opts) {
      const base = Staff.apiBase();
      if (!base) throw new Error('Не указан адрес сервера клуба');
      let res;
      try {
        res = await fetch(base + path, { method: opts.method || 'GET',
          headers: { 'Content-Type': 'application/json', 'X-Admin-Key': Staff.key() },
          body: opts.body ? JSON.stringify(opts.body) : undefined });
      } catch (e) { throw new Error('Нет связи с сервером клуба'); }
      let cut = false;
      const data = await res.json().catch(() => { cut = true; return {}; });
      if (!res.ok) {
        // 422 — сервер не принял введённые данные (например, слишком большая сумма чека)
        const msg = res.status === 422 && data.fields ? 'Проверьте введённые данные: сумма чека — до 1 000 000 ₸, поля без лишних символов'
          : typeof data.detail === 'string' ? data.detail : 'Ошибка сервера (' + res.status + ')';
        // Личный вход закончился (30 дней), выключен или сменили пароль — на экран входа
        if (res.status === 403 && Staff.key().startsWith('st_') && /Вход закончился/.test(msg)) {
          Staff.signOut();
        }
        const err = new Error(msg);
        err.status = res.status; throw err;
      }
      if (cut) {                     // ответ оборвался: запись могла пройти
        throw new Error(opts.method && opts.method !== 'GET' ? 'Связь прервалась. Запись могла пройти — проверьте, прежде чем повторять'
          : 'Связь прервалась. Повторите');
      }
      return data;
    },
    // Для аргументов в onclick: кодирует и кавычки, и скобки — данные клиента не превратятся в код
    arg: s => encodeURIComponent(String(s == null ? '' : s)).replace(/['()*!]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()),
    // Картинка: загруженная в админке (/media/… на сервере клуба) или встроенная в сайт
    media: u => u && u.startsWith('/media/') ? Staff.apiBase() + u : (u || ''),
    // Картинка уровня: загруженная владельцем или встроенный значок img/levels/1..5.webp (как в js/app.js)
    pet: l => l && l.image ? Staff.media(l.image) : 'img/levels/' + (l ? l.n : 1) + '.webp',
    fmt: n => Math.round(n || 0).toLocaleString('ru-RU').replace(/ /g, ' '),
    // Нижнее меню как в приложении клиента: картинки img/nav/*.png или рисунок того же стиля (тёмный контур, бирюзовая деталь)
    tabbar(tabs, active, fn) {
      return `<nav class="tabbar">${tabs.map(([k, icon, t]) => `<button class="${k === active ? 'on' : ''}" onclick="${fn}('${k}')">${
        icon.endsWith('.png') ? `<img class="i" src="img/nav/${icon}" alt="">`
          : `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="#1C2333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV[icon]}</svg>`
      }${t}</button>`).join('')}</nav>`;
    },
    // Мелкие иконки кнопок — контуры lucide (lucide.dev, ISC), как в js/app.js
    ic: name => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`,
    // Слово при числе: 1 покупка, 2 покупки, 11 покупок, 21 покупка
    pl: (n, one, few, many) => { n = Math.abs(Math.round(n || 0)) % 100; return n % 10 === 1 && n !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n < 12 || n > 14) ? few : many; },
    bonusov: n => Staff.pl(n, 'бонус', 'бонуса', 'бонусов'),
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    when(iso) {
      if (!iso) return ''; const d = new Date(iso), p = n => String(n).padStart(2, '0');
      return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
    },
    toast(m) {
      const t = document.getElementById('toast'); t.textContent = m; t.classList.add('on');
      clearTimeout(Staff._t); Staff._t = setTimeout(() => t.classList.remove('on'), 2600);
    },
    modal(html) {
      Staff.close();
      const m = document.createElement('div'); m.className = 'modal'; m.id = 'modal';
      m.innerHTML = `<div class="sheet"><div class="grab"></div>${html}</div>`;
      m.addEventListener('click', e => { if (e.target === m) Staff.close(); });
      document.body.appendChild(m); return m;
    },
    close() { const m = document.getElementById('modal'); if (m) m.remove(); if (Staff._stopScan) Staff._stopScan(); },

    // Экран входа сотрудника: личный логин и пароль (решение 14.12.2026) или, как запасной вход, ключ доступа из .env.
    // role — 'cashier' (касса: кассир, администратор или владелец) или 'owner' (админка: администратор или владелец)
    loginView(title, role, byKey) {
      const url = `<div class="field"${window.CLUB_API && !byKey ? ' hidden' : ''}><label>Адрес сервера клуба</label><input class="input" id="apiUrl" placeholder="https://api.…" value="${Staff.esc(Staff.apiBase())}"></div>`;
      return `<div class="auth">
        <img class="logo" src="icons/icon-512.png" alt="Bubble Club">
        <h1>${title}</h1>
        ${byKey ? `<p class="lead">Запасной вход по ключу доступа из настроек сервера.</p>${url}
        <div class="field"><label>Ключ доступа</label><input class="input" id="staffKey" type="password" autocomplete="off" placeholder="••••••••" onkeydown="if(event.key==='Enter')Staff.login('${role}')"></div>`
        : `<p class="lead">Откройте ссылку из сообщения администратора — или войдите логином и паролем. Дальше касса помнит вас сама.</p>${url}
        <div class="field"><label>Логин</label><input class="input" id="staffLogin" autocomplete="username" autocapitalize="none" spellcheck="false"></div>
        <div class="field"><label>Пароль</label><input class="input" id="staffPass" type="password" autocomplete="current-password" onkeydown="if(event.key==='Enter')Staff.loginPw('${role}')"></div>`}
        <div class="error" id="err"></div>
        <div class="spacer"></div>
        <button class="btn main" onclick="Staff.${byKey ? 'login' : 'loginPw'}('${role}')">Войти</button>
        ${byKey ? '' : `<button class="btn ghost" style="margin-top:8px" onclick="Staff.pasteLink('${role}','${Staff.esc(title)}')">Вставить ссылку из сообщения</button>`}
        <button class="link" style="display:block;margin:10px auto 0;font-size:14px;color:var(--muted)" onclick="document.getElementById('app').innerHTML=Staff.loginView('${Staff.esc(title)}','${role}',${!byKey})">${byKey ? 'Войти по логину и паролю' : 'Вход по ключу доступа'}</button>
      </div>`;
    },
    // Вход по ссылке от владельца (многоразовая, 90 дней): …/cashier.html#invite=inv_… (16.12.2026). Токен стоит после #: он не уходит
    // на GitHub Pages, а превью ссылки в WhatsApp/Telegram его не тратит (код страницы там не выполняется).
    // Вернёт true, если страница входит по ссылке (дальше она перезагрузится сама).
    invite(title, role) {
      const m = /[#&]invite=(inv_[\w-]+)/.exec(location.hash);
      if (!m) return false;
      history.replaceState(null, '', location.pathname + location.search);       // токен убираем из адреса: не останется в истории и закладках
      const app = document.getElementById('app');
      app.innerHTML = `<div class="auth"><img class="logo" src="icons/icon-512.png" alt="Bubble Club"><h1>${title}</h1><p class="lead">Входим по ссылке…</p></div>`;
      Staff.api('/staff/invite', { method: 'POST', body: { token: m[1] } }).then(r => {
        if (role === 'owner' && r.role !== 'owner') {           // ссылка кассира открыта в админке — вход в кассу, админка не трогается
          setSession('cashier', r.token, r.role, r.name); location.replace('cashier.html');
        } else { setSession(PAGE, r.token, r.role, r.name); location.reload(); }
      }).catch(e => {
        app.innerHTML = Staff.loginView(title, role);
        document.getElementById('err').textContent = e.message;
      });
      return true;
    },
    // Вход ссылкой, вставленной в поле (16.12.2026). Значок кассы на экране «Домой» iPhone — отдельное приложение со своей
    // памятью: вход из Safari туда не переходит, а токен из адреса мы убираем. Вставили ссылку из сообщения — вошли.
    linkToken: s => { const m = /inv_[\w-]{10,}/.exec(s || ''); return m ? m[0] : ''; },
    // «Вставить ссылку из сообщения»: ссылку берём из буфера обмена, а нет доступа к нему — просим вставить в окошко
    async pasteLink(role, title) {
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch (e) { /* нет доступа к буферу */ }
      if (!Staff.linkToken(text)) text = prompt('Вставьте ссылку из сообщения администратора (нажмите и держите → «Вставить»)') || '';
      const tok = Staff.linkToken(text);
      if (!tok) { if (text) document.getElementById('err').textContent = 'Это не ссылка для входа — скопируйте её из сообщения администратора'; return; }
      history.replaceState(null, '', location.pathname + location.search + '#invite=' + tok);
      Staff.invite(title, role);
    },
    async loginPw(role) {
      const url = document.getElementById('apiUrl').value.trim().replace(/\/$/, ''), err = document.getElementById('err');
      const login = document.getElementById('staffLogin').value.trim(), password = document.getElementById('staffPass').value;
      if (!url || !login || !password) { err.textContent = 'Введите логин и пароль'; return; }
      if (url !== (window.CLUB_API || '').replace(/\/$/, '')) store.set('club:api', url);
      try {
        const r = await Staff.api('/staff/login', { method: 'POST', body: { login, password } });
        if (role === 'owner' && r.role !== 'owner') {
          await fetch(Staff.apiBase() + '/staff/logout', { method: 'POST', headers: { 'X-Admin-Key': r.token } }).catch(() => {});
          throw new Error('Это вход кассира — в админку пускают администраторов и владельца');
        }
        setSession(PAGE, r.token, r.role, r.name); location.reload();
      } catch (e) { err.textContent = e.message; }
    },
    async login(role) {
      const url = document.getElementById('apiUrl').value.trim().replace(/\/$/, ''), key = document.getElementById('staffKey').value.trim();
      const err = document.getElementById('err');
      if (!url || !key) { err.textContent = 'Заполните адрес сервера и ключ'; return; }
      if (url !== (window.CLUB_API || '').replace(/\/$/, '')) store.set('club:api', url);
      store.set(sk('staffkey'), key);
      try {
        const who = await Staff.api('/admin/whoami');
        if (role === 'owner' && who.role !== 'owner') throw new Error('Это ключ кассира — для админки нужен ключ владельца');
        store.set(sk('staffrole'), who.role); location.reload();
      } catch (e) { store.set(sk('staffkey'), ''); err.textContent = e.message; }
    },
    async logout() {
      if (!confirm('Выйти на этом устройстве?')) return;
      const key = Staff.key(), other = store.get(sk('staffkey', PAGE === 'admin' ? 'cashier' : 'admin'));
      // тот же вход открыт и на другой странице (после переноса старого общего входа) — на сервере его не закрываем
      if (key.startsWith('st_') && key !== other) await fetch(Staff.apiBase() + '/staff/logout', { method: 'POST', headers: { 'X-Admin-Key': key } }).catch(() => {});
      Staff.signOut();
    },
    name() { return store.get(sk('staffname')); },

    // Сканер QR камерой (библиотека jsQR). onCode(text) вызывается один раз
    scan(onCode) {
      const m = Staff.modal(`<h3>Наведите камеру на QR-код</h3>
        <div style="position:relative;margin-top:12px;border-radius:20px;overflow:hidden;background:#000;aspect-ratio:1">
          <video id="cam" playsinline muted style="width:100%;height:100%;object-fit:cover"></video>
          <div style="position:absolute;inset:18%;border:3px solid #fff;border-radius:18px;box-shadow:0 0 0 999px rgba(0,0,0,.35)"></div></div>
        <p id="camMsg">Запрашиваем доступ к камере…</p>
        <button class="btn ghost" style="margin-top:10px" onclick="Staff.close()">Отмена</button>`);
      const video = m.querySelector('#cam'), msg = m.querySelector('#camMsg');
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
      let stream = null, alive = true;
      Staff._stopScan = () => { alive = false; if (stream) stream.getTracks().forEach(t => t.stop()); Staff._stopScan = null; };
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'Камера недоступна в этом браузере — введите код вручную'; return; }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(s => {
        stream = s; video.srcObject = s; video.play(); msg.textContent = 'Держите QR в рамке';
        const tick = () => {
          if (!alive) return;
          if (video.readyState >= 2) {
            canvas.width = video.videoWidth; canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0);
            const found = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
            if (found && found.data) { if (navigator.vibrate) navigator.vibrate(80); Staff.close(); onCode(found.data.trim()); return; }
          }
          requestAnimationFrame(tick);
        };
        tick();
      }).catch(() => { msg.textContent = 'Нет доступа к камере. Разрешите камеру в настройках браузера или введите код вручную.'; });
    },
  };
})();
