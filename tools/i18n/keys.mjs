// Все строки интерфейса из web/*.js: аргументы $t('…') и шаблоны $t`…` в том виде,
// в каком их ищет web/i18n.js (вставки ${…} становятся {0}, {1}, …). Без зависимостей:
// маленький разборщик понимает строки, шаблоны с вложенными ${…}, комментарии и регулярки.
//   node tools/i18n/keys.mjs            — список ключей без перевода в web/i18n/en.js
//   node tools/i18n/keys.mjs --lang uk  — то же для web/i18n/uk.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web');

function scan(src) {
  const out = [];
  let i = 0, prev = '';
  const isId = c => /[\w$]/.test(c);
  const regexOk = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || /^(return|typeof|case|in|of|delete|void|throw|new|else|do)$/.test(prev);
  function str(q) { // i стоит на открывающей кавычке
    let s = ''; i++;
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') { s += unesc(); continue; }
      s += src[i++];
    }
    i++; return s;
  }
  function unesc() {
    const c = src[i + 1]; i += 2;
    const map = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
    if (c === 'u') { if (src[i] === '{') { const e = src.indexOf('}', i); const h = src.slice(i + 1, e); i = e + 1; return String.fromCodePoint(parseInt(h, 16)); } const h = src.slice(i, i + 4); i += 4; return String.fromCharCode(parseInt(h, 16)); }
    if (c === 'x') { const h = src.slice(i, i + 2); i += 2; return String.fromCharCode(parseInt(h, 16)); }
    if (c === '\n') return '';
    return map[c] ?? c;
  }
  function tpl() { // i на `; возвращает части шаблона
    const parts = ['']; i++;
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { parts[parts.length - 1] += unesc(); continue; }
      if (src[i] === '$' && src[i + 1] === '{') { i += 2; code('}'); i++; parts.push(''); continue; }
      parts[parts.length - 1] += src[i++];
    }
    i++; return parts;
  }
  function regex() { i++; let cls = false; while (i < src.length) { const c = src[i]; if (c === '\\') { i += 2; continue; } if (c === '[') cls = true; else if (c === ']') cls = false; else if (c === '/' && !cls) break; i++; } i++; while (isId(src[i] || '')) i++; }
  function code(end) { // до закрывающей скобки end на этом уровне
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (end && depth === 0 && c === end) return;
      if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) i = src.length; continue; }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
      if (c === '"' || c === "'") { const tag = prev; const s = str(c); if (tag === '$t(') out.push(s); prev = 'str'; continue; }
      if (c === '`') { const tag = prev; const p = tpl(); if (tag === '$t') out.push(p.reduce((a, q, k) => k ? a + '{' + (k - 1) + '}' + q : q, '')); prev = 'str'; continue; }
      if (c === '/' && regexOk()) { regex(); prev = 'str'; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (isId(c)) { let j = i; while (j < src.length && isId(src[j])) j++; const w = src.slice(i, j); i = j; if (w === '$t' && src[i] === '(') { i++; depth++; prev = '$t('; } else prev = w; continue; }
      if ('({['.includes(c)) depth++;
      if (')}]'.includes(c)) depth--;
      prev = c; i++;
    }
  }
  code(null);
  return out;
}

export function keys() {
  const all = new Set();
  for (const f of fs.readdirSync(WEB).filter(f => f.endsWith('.js')).sort()) for (const k of scan(fs.readFileSync(path.join(WEB, f), 'utf8'))) all.add(k);
  return all;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lang = process.argv.includes('--lang') ? process.argv[process.argv.indexOf('--lang') + 1] : 'en';
  const en = (await import(`../../web/i18n/${lang}.js`)).default, ks = keys();
  const miss = [...ks].filter(k => !(k in en)), extra = Object.keys(en).filter(k => !ks.has(k));
  console.log(`${ks.size} строк, без перевода ${miss.length}, лишних в ${lang}.js ${extra.length}`);
  for (const k of miss) console.log('нет: ' + JSON.stringify(k));
  for (const k of extra) console.log('лишняя: ' + JSON.stringify(k));
  if (process.argv.includes('--json')) fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify([...ks], null, 1));
}
