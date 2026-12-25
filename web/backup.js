// Резервная копия прогресса: весь db одним JSON-файлом и обратно.
// Чистые функции (имя файла, проверка, слияние) отдельно от кнопок в настройках, их проверяют в node.

const p2 = n => String(n).padStart(2, '0');
export const fileName = (d = new Date()) => `chesscoach-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.json`;
export const serialize = db => JSON.stringify(db);

const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
// Похоже ли это на данные ChessCoach. Возвращает { db } или { error } с понятной причиной.
export function parse(text) {
  let d;
  try { d = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { return { error: 'Это не JSON. Нужен файл, который сохранила сама программа.' }; }
  if (obj(d) && obj(d.db) && !Array.isArray(d.games)) d = d.db; // на случай обёртки { db: … }
  if (!obj(d) || !Array.isArray(d.games) || !obj(d.srs)) return { error: 'В файле нет партий и прогресса ChessCoach.' };
  if (d.games.some(g => !obj(g) || typeof g.id !== 'string' || !Array.isArray(g.moves))) return { error: 'Партии в файле повреждены.' };
  for (const [k, t] of [['nicks', Array.isArray], ['days', obj], ['tac', x => x === null || obj(x)], ['rush', x => x === null || obj(x)]]) if (k in d && !t(d[k])) return { error: 'Файл повреждён: поле ' + k + '.' };
  return { db: d };
}
// Что в копии, коротко: для подтверждения перед заменой.
export const summary = d => ({ games: d.games.length, analysed: d.games.filter(g => g.an).length, tactics: d.tac?.n || 0, days: Object.keys(d.days || {}).length });
// Копия заменяет текущие поля целиком. Чего в копии нет (новые настройки), остаётся как было.
export function apply(cur, inc) {
  const out = { ...cur };
  for (const [k, v] of Object.entries(inc)) if (!BAD.has(k)) out[k] = v;
  return out;
}

// Кнопки в настройках. load(inc) делает замену в app.js: там живёт db.
const plural = (n, a, b, c) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
export const section = () => `<div><h3>Резервная копия</h3><div class="opt bku"><button id="bkS">Сохранить в файл</button><button id="bkL">Загрузить из файла</button></div><input type="file" id="bkF" accept=".json,application/json" hidden><p class="mut" id="bkM" style="margin-top:6px">Партии, разборы и весь прогресс одним файлом. Пригодится при переустановке Windows или переезде на другой компьютер.</p></div>`;
export function bind(d, { db, load }) {
  const q = s => d.querySelector(s), msg = t => { q('#bkM').textContent = t; };
  q('#bkS').onclick = () => {
    const a = document.createElement('a'), name = fileName();
    a.href = URL.createObjectURL(new Blob([serialize(db())], { type: 'application/json' })); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    msg('Сохраняю ' + name + '.');
  };
  q('#bkL').onclick = () => q('#bkF').click();
  q('#bkF').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    q('#bkY')?.remove();
    const r = parse(await f.text());
    if (r.error) return msg(r.error);
    const s = summary(r.db);
    msg(`В файле ${plural(s.games, 'партия', 'партии', 'партий')}, из них разобрано ${s.analysed}, задач решено ${s.tactics}, дней тренировок ${s.days}. Текущие данные заменятся.`);
    const b = document.createElement('button'); b.id = 'bkY'; b.className = 'on'; b.textContent = 'Заменить данные';
    b.onclick = () => { if (b.dataset.sure) return load(r.db); b.dataset.sure = 1; b.textContent = 'Точно заменить?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Заменить данные'; } }, 4000); };
    q('.bku').append(b); b.focus({ focusVisible: false });
  };
}
