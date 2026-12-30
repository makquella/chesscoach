// Язык интерфейса: русский или английский. Тексты в коде написаны по-русски,
// английский перевод лежит в i18n/en.js и ищется по русской строке.
// Язык выбирается до загрузки остальных модулей: многие тексты считаются при импорте.
import EN from './i18n/en.js';

const KEY = 'cc-lang';
function detect() {
  if (typeof globalThis.CC_LANG === 'string') return globalThis.CC_LANG; // тесты
  if (typeof document === 'undefined') return 'ru';
  try { const v = localStorage.getItem(KEY); if (v === 'ru' || v === 'en') return v; } catch { /* нет хранилища */ }
  const l = (navigator.languages?.[0] || navigator.language || '').toLowerCase();
  return /^(ru|uk|be|kk)\b/.test(l) ? 'ru' : 'en';
}
export const LANG = detect();
export const isEn = LANG === 'en';
// Локаль для дат и чисел.
export const LOC = isEn ? 'en-US' : 'ru';
export function setLang(l) { try { localStorage.setItem(KEY, l); } catch { /* нет хранилища */ } }

const DICT = isEn ? EN : null, miss = new Set();
const look = k => {
  const v = DICT[k];
  if (v == null && !miss.has(k)) { miss.add(k); if (globalThis.CC_I18N_MISS) globalThis.CC_I18N_MISS.push(k); }
  return v;
};
// Обычная строка: $t('Сегодня'). Шаблон: $t`Из последних ${n}: ${x}` ищет в словаре «Из последних {0}: {1}».
export function $t(strs, ...vals) {
  if (typeof strs === 'string') return DICT ? look(strs) ?? strs : strs;
  if (!DICT) { let s = strs[0]; for (let i = 0; i < vals.length; i++) s += vals[i] + strs[i + 1]; return s; }
  const key = strs.reduce((s, q, i) => i ? s + '{' + (i - 1) + '}' + q : q, '');
  const tr = look(key);
  if (tr == null) { let s = strs[0]; for (let i = 0; i < vals.length; i++) s += vals[i] + strs[i + 1]; return s; }
  return tr.replace(/\{(\d+)\}/g, (_, i) => vals[+i]);
}
// Число со словом: plural(3, 'партия', 'партии', 'партий'). В английском берутся первая и третья формы.
export const plural = (n, a, b, c) => n + ' ' + (isEn ? (n === 1 ? a : c)
  : n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
// Только слово, без числа.
export const pluralWord = (n, a, b, c) => plural(n, a, b, c).slice(String(n).length + 1);
export const missing = () => [...miss];
