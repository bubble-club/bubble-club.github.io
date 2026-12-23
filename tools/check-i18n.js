// Проверка перевода: node tools/check-i18n.js
// Каждый текст T`…` из app.js должен быть в js/kk.js, и подстановки {0}, {1} в переводе — только те, что есть в русском.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const src = read('js/app.js');
global.window = {};
new Function('window', read('js/kk.js'))(global.window);
const KK = global.window.KK, keys = new Set();

function skipCode(i) {                              // от символа после ${ до парной }
  for (let depth = 1; ; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') { if (!--depth) return i; }
    else if (c === '`') i = template(i + 1).end;
    else if (c === "'" || c === '"') { for (i++; src[i] !== c; i++) if (src[i] === '\\') i++; }
  }
}
function template(i) {                              // текст шаблона с {0}, {1}… и место закрывающей кавычки
  let key = '', n = 0;
  for (; src[i] !== '`'; i++) {
    if (src[i] === '$' && src[i + 1] === '{') { key += `{${n++}}`; i = skipCode(i + 2); } else key += src[i];
  }
  return { key, end: i };
}
for (const m of src.matchAll(/(^|[^\w$])T`/g)) keys.add(template(m.index + m[0].length).key.replace(/[ \n\r\t]+/g, ' '));

// Меню из js/data.js: у каждого раздела и напитка должно быть казахское название
new Function('window', read('js/data.js'))(global.window);
const menu = Object.values(global.window.MENU).flatMap(b => b.flatMap(([c, items]) => [c, ...items.map(i => i[0])]));
const holes = s => new Set(s.match(/\{\d+\}/g) || []), bad = [];
for (const k of keys) if (!(k in KK)) bad.push('нет перевода: ' + k);
for (const n of menu) if (!(n in KK)) bad.push('напиток без перевода: ' + n);
for (const [k, v] of Object.entries(KK)) {
  if (!v && k) bad.push('пустой перевод: ' + k);
  for (const h of holes(v)) if (!holes(k).has(h)) bad.push(`лишняя подстановка ${h}: ` + k);
}
console.log(`Текстов в app.js: ${keys.size}, в словаре: ${Object.keys(KK).length}, разделов и напитков: ${menu.length}`);
if (process.argv.includes('--unused')) for (const k of Object.keys(KK)) if (!keys.has(k)) console.log('только в словаре: ' + k);
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('Перевод полный');
