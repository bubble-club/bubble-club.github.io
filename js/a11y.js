/* Доступность: строки и карточки, которые нажимаются (div с onclick), работают с клавиатуры и озвучиваются как кнопки,
   переключатели говорят своё название и состояние. Подключён в приложении, на кассе и в админке. */
(function () {
  'use strict';
  const state = s => s.setAttribute('aria-checked', String(s.classList.contains('on')));
  function mark() {
    document.querySelectorAll('div[onclick]:not([tabindex])').forEach(el => {
      el.tabIndex = 0;
      if (!el.querySelector('button, a')) el.setAttribute('role', 'button');      // кнопка внутри кнопки сбивает чтение с экрана
    });
    document.querySelectorAll('.switch:not([role])').forEach(s => {
      s.setAttribute('role', 'switch'); state(s);
      const row = s.closest('.r'), name = (row && row.querySelector('.grow')) || s.previousElementSibling;
      if (name && !s.hasAttribute('aria-label')) s.setAttribute('aria-label', (name.firstChild || name).textContent.trim());
    });
  }
  // Поле без привязанной подписи: берём её из строки над полем, иначе — подсказку внутри поля
  function names() {
    document.querySelectorAll('input:not([aria-label]):not([type=hidden]), textarea:not([aria-label]), select:not([aria-label])').forEach(el => {
      if (el.labels && el.labels.length) return;
      const box = el.closest('.field'), above = el.previousElementSibling;
      const label = (box && box.querySelector('label')) || (above && /^(LABEL|P)$/.test(above.tagName) && above);
      const text = ((label && label.textContent) || el.placeholder || '').trim();
      if (text) el.setAttribute('aria-label', text.slice(0, 120));
    });
  }
  const all = () => { mark(); names(); };
  new MutationObserver(all).observe(document.body, { childList: true, subtree: true });
  all();
  document.addEventListener('click', e => { const s = e.target.closest && e.target.closest('.switch'); if (s) state(s); });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('div[onclick]')) { e.preventDefault(); e.target.click(); }
  });
})();
