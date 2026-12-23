/* Язык приложения: русский или казахский. Русский текст написан прямо в app.js и служит ключом перевода:
   T`Ещё ${n} ₸ до ${lvl}` ищет в js/kk.js строку «Ещё {0} ₸ до {1}». Перевода нет — показываем по-русски.
   Поменяли русский текст в app.js — поменяйте и ключ в kk.js (проверка: node tools/check-i18n.js). */
(function () {
  'use strict';
  const KEY = 'club:lang', LANGS = ['kk', 'ru'];
  let chosen = '';
  try { chosen = localStorage.getItem(KEY) || ''; } catch (e) {}
  if (!LANGS.includes(chosen)) chosen = '';
  // Пока гость не выбрал сам: телефон на казахском — казахский, иначе русский
  let now = chosen || (/^kk\b/i.test(navigator.language || '') ? 'kk' : 'ru');
  document.documentElement.lang = now;

  const squeeze = s => s.replace(/[ \n\r\t]+/g, ' ');
  // \u2060 после дефиса — чтобы строка не рвалась внутри слова: «DearBox-|тан»
  const find = key => { const t = now === 'kk' && window.KK && window.KK[squeeze(key)]; return t ? t.replace(/-(?=[а-яәғқңөұүһі])/g, '-\u2060') : null; };
  const fill = (tpl, vals) => tpl.replace(/\{(\d+)\}/g, (m, i) => i in vals ? vals[i] : m);

  window.T = (parts, ...vals) => {
    const key = parts.reduce((out, p, i) => out + (i ? `{${i - 1}}` : '') + p, '');
    return fill(find(key) || key, vals);
  };
  // Тексты из настроек клуба (подарки, разделы меню, описания). Числа в них — подстановки: «Напиток до {0} ₸»
  window.tr = text => {
    if (now === 'ru' || !text) return text;
    const nums = [], key = String(text).replace(/\d(?:[\d \u00a0]*\d)?/g, m => `{${nums.push(m) - 1}}`), hit = find(String(text)) || find(key);
    return hit ? fill(hit, nums) : text;
  };
  // Текст из нескольких предложений — каждое отдельно
  window.trText = text => now === 'ru' || !text ? text : String(text).replace(/[^.!?…]+[.!?…]*/g, p => { const s = p.trim(); return s ? p.replace(s, () => tr(s)) : p; });

  const load = () => new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = 'js/kk.js'; s.onload = ok; s.onerror = fail; document.body.appendChild(s);
  });
  window.Lang = {
    get now() { return now; },
    get chosen() { return chosen; },
    // pick — гость нажал сам (запоминаем); иначе язык пришёл с сервера
    async set(l, pick) {
      if (!LANGS.includes(l)) return;
      if (l === 'kk' && !window.KK) await load();
      now = l; document.documentElement.lang = l;
      if (pick) { chosen = l; try { localStorage.setItem(KEY, l); } catch (e) {} }
    },
    // Выполнить по-русски (документы клуба)
    ru(fn) { const was = now; now = 'ru'; try { return fn(); } finally { now = was; } },
  };
})();
