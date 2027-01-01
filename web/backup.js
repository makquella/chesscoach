// Резервная копия прогресса: весь db одним JSON-файлом и обратно.
// Чистые функции (имя файла, проверка, слияние) отдельно от кнопок в настройках, их проверяют в node.
import { $t, plural } from './i18n.js';

const p2 = n => String(n).padStart(2, '0');
export const fileName = (d = new Date()) => `chesscoach-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.json`;
export const serialize = db => {
  const clean = {
    ...db,
    games: (db.games || []).map(g => {
      if (!g || typeof g !== 'object' || !('_anSaved' in g)) return g;
      const copy = { ...g };
      delete copy._anSaved;
      return copy;
    }),
  };
  if (clean.ai && typeof clean.ai === 'object' && clean.ai.key) {
    clean.ai = { ...clean.ai, key: '' };
  }
  return JSON.stringify(clean);
};

const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
// Похоже ли это на данные ChessCoach. Возвращает { db } или { error } с понятной причиной.
export function parse(text) {
  let d;
  try { d = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { return { error: $t('Это не JSON. Нужен файл, который сохранила сама программа.') }; }
  if (obj(d) && obj(d.db) && !Array.isArray(d.games)) d = d.db; // на случай обёртки { db: … }
  if (!obj(d) || !Array.isArray(d.games) || !obj(d.srs)) return { error: $t('В файле нет партий и прогресса ChessCoach.') };
  if (d.games.some(g => !obj(g) || typeof g.id !== 'string' || !Array.isArray(g.moves))) return { error: $t('Партии в файле повреждены.') };
  for (const [k, t] of [['nicks', Array.isArray], ['more', Array.isArray], ['days', obj], ['tac', x => x === null || obj(x)], ['rush', x => x === null || obj(x)], ['shadow', x => x === null || obj(x)]]) if (k in d && !t(d[k])) return { error: $t('Файл повреждён: поле ') + k + '.' };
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

const PRESET_RANK = { phone: 1, fast: 2, normal: 3, deep: 4 };
function betterGame(a, b) {
  const aa = a.an, ba = b.an;
  if (aa && !ba) return a;
  if (ba && !aa) return b;
  let pick = a;
  if (aa && ba) {
    const dv = (ba.v || 0) - (aa.v || 0);
    const dp = (PRESET_RANK[ba.preset] || 0) - (PRESET_RANK[aa.preset] || 0);
    const dm = (ba.mz ? 1 : 0) - (aa.mz ? 1 : 0);
    if (dv > 0 || (dv === 0 && (dp > 0 || (dp === 0 && dm > 0)))) pick = b;
  }
  const other = pick === a ? b : a;
  // Если остаётся текущая партия, меняем её на месте: на этот объект может ссылаться идущий разбор.
  return Object.assign(pick === a ? a : { ...pick }, { hero: pick.hero || other.hero || null, url: pick.url || other.url, date: pick.date || other.date, added: Math.min(a.added || Infinity, b.added || Infinity) === Infinity ? undefined : Math.min(a.added || Infinity, b.added || Infinity) });
}
// Слияние резервной копии с текущими данными (например, ПК + iPhone).
export function merge(cur, inc) {
  const out = { ...cur };
  const gmap = new Map();
  for (const g of cur.games || []) gmap.set(g.id, g);
  for (const g of inc.games || []) gmap.set(g.id, gmap.has(g.id) ? betterGame(gmap.get(g.id), g) : g);
  out.games = [...gmap.values()];

  const srs = { ...(cur.srs || {}) };
  for (const [k, v] of Object.entries(inc.srs || {})) {
    if (BAD.has(k) || !obj(v)) continue;
    const o = srs[k];
    if (!o || (v.box || 0) > (o.box || 0) || ((v.box || 0) === (o.box || 0) && (v.due || 0) > (o.due || 0))) srs[k] = v;
  }
  out.srs = srs;

  const days = {};
  for (const src of [cur.days, inc.days]) {
    for (const [d, m] of Object.entries(src || {})) {
      if (BAD.has(d) || !obj(m)) continue;
      const t = days[d] ||= {};
      for (const [k, v] of Object.entries(m)) if (!BAD.has(k) && typeof v === 'number') t[k] = Math.max(t[k] || 0, v);
    }
  }
  out.days = days;

  const seenNicks = new Set(), nicks = [];
  for (const n of [...(cur.nicks || []), ...(inc.nicks || [])]) {
    if (typeof n !== 'string') continue;
    const low = n.toLowerCase();
    if (!seenNicks.has(low)) { seenNicks.add(low); nicks.push(n); }
  }
  out.nicks = nicks;

  // Ещё аккаунты: объединяем без повторов, не больше пяти.
  if (cur.more || inc.more) {
    const more = [];
    for (const a of [...(Array.isArray(cur.more) ? cur.more : []), ...(Array.isArray(inc.more) ? inc.more : [])]) {
      if (!obj(a) || !['cc', 'li'].includes(a.site) || typeof a.nick !== 'string' || !a.nick) continue;
      if (more.length < 5 && !more.some(b => b.site === a.site && b.nick.toLowerCase() === a.nick.toLowerCase())) more.push({ site: a.site, nick: a.nick });
    }
    out.more = more;
  }

  // Статистика «Думай кандидатами»: берём ту, где пройдено больше позиций.
  if (obj(cur.think) || obj(inc.think)) out.think = (obj(inc.think) && (inc.think.n || 0) > (cur.think?.n || 0)) ? inc.think : cur.think;
  // Журнал упражнений «Работает ли тренировка»: по дню берём большее число.
  if (cur.tlog || inc.tlog) {
    const tl = {};
    for (const src of [cur.tlog, inc.tlog]) for (const [t, m] of Object.entries(src || {})) {
      if (BAD.has(t) || !obj(m)) continue;
      const o = tl[t] ||= {};
      for (const [d, n] of Object.entries(m)) if (!BAD.has(d) && typeof n === 'number') o[d] = Math.max(o[d] || 0, n);
    }
    out.tlog = tl;
  }
  if (cur.rush || inc.rush) {
    const a = cur.rush || {}, b = inc.rush || {}, rmap = new Map();
    for (const r of [...(a.runs || []), ...(b.runs || [])]) if (obj(r) && r.at != null) rmap.set(r.at, r);
    out.rush = {
      best3: Math.max(a.best3 || 0, b.best3 || 0),
      best5: Math.max(a.best5 || 0, b.best5 || 0),
      runs: [...rmap.values()].sort((x, y) => (x.at || 0) - (y.at || 0)).slice(-50),
    };
  }

  // «Дуэль с тенью»: по дню берём дуэль, где сыграно больше (законченная важнее), победы над тенью — большее число.
  if (obj(cur.shadow) || obj(inc.shadow)) {
    const a = obj(cur.shadow) ? cur.shadow : {}, b = obj(inc.shadow) ? inc.shadow : {}, days = {}, beat = {};
    for (const src of [a.days, b.days]) for (const [d, x] of Object.entries(obj(src) ? src : {})) {
      if (BAD.has(d) || !obj(x) || !Array.isArray(x.r) || !Array.isArray(x.keys)) continue;
      const o = days[d];
      if (!o || (x.done && !o.done) || (!!x.done === !!o.done && x.r.length > o.r.length)) days[d] = x;
    }
    for (const src of [a.beat, b.beat]) for (const [m, n] of Object.entries(obj(src) ? src : {})) if (!BAD.has(m) && typeof n === 'number') beat[m] = Math.max(beat[m] || 0, n);
    const gen = [a.gen, b.gen].filter(g => typeof g === 'string').sort().at(-1) ?? null;
    const rematch = [...new Set([...(Array.isArray(a.rematch) ? a.rematch : []), ...(Array.isArray(b.rematch) ? b.rematch : [])].filter(k => typeof k === 'string'))].slice(0, 6);
    out.shadow = { gen, beat, days, rematch };
  }

  if (cur.tac || inc.tac) {
    const a = cur.tac, b = inc.tac;
    const base = (!a || ((b?.n || 0) > (a.n || 0))) ? b : a;
    out.tac = { ...base, seen: [...new Set([...(a?.seen || []), ...(b?.seen || [])])] };
  }

  for (const k of ['theme', 'board', 'preset', 'device', 'auto', 'sound', 'voice', 'ccNick', 'liNick', 'seen', 'plan', 'play', 'level', 'pset']) {
    if ((out[k] === undefined || out[k] === null || out[k] === '') && inc[k] !== undefined && inc[k] !== null && inc[k] !== '') out[k] = inc[k];
  }
  return out;
}

// Кнопки в настройках. load(inc) — полная замена, merge(inc) — слияние с текущими данными.
export const section = () => $t`<div><h3>Резервная копия</h3><div class="opt bku"><button id="bkS">Сохранить в файл</button><button id="bkL">Загрузить из файла</button></div><input type="file" id="bkF" accept=".json,application/json" hidden><p class="mut" id="bkM" style="margin-top:6px">Партии, разборы и весь прогресс одним файлом. Пригодится при переустановке Windows или переезде на другой компьютер.</p></div>`;
export function bind(d, { db, load, merge: onMerge }) {
  const q = s => d.querySelector(s), msg = t => { q('#bkM').textContent = t; };
  q('#bkS').onclick = () => {
    const a = document.createElement('a'), name = fileName();
    a.href = URL.createObjectURL(new Blob([serialize(db())], { type: 'application/json' })); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    msg($t('Сохраняю ') + name + '.');
  };
  q('#bkL').onclick = () => q('#bkF').click();
  q('#bkF').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    q('#bkMrg')?.remove(); q('#bkY')?.remove();
    const r = parse(await f.text());
    if (r.error) return msg(r.error);
    const s = summary(r.db);
    msg($t`В файле ${plural(s.games, $t('партия'), $t('партии'), $t('партий'))}, из них разобрано ${s.analysed}, задач решено ${s.tactics}, дней тренировок ${s.days}. Выбери, объединить с текущими или заменить всё.`);
    if (onMerge) {
      const bm = document.createElement('button'); bm.id = 'bkMrg'; bm.className = 'on'; bm.textContent = $t('Объединить');
      bm.onclick = () => onMerge(r.db);
      q('.bku').append(bm); bm.focus({ focusVisible: false });
    }
    const b = document.createElement('button'); b.id = 'bkY'; b.textContent = $t('Заменить всё');
    b.onclick = () => { if (b.dataset.sure) return load(r.db); b.dataset.sure = 1; b.textContent = $t('Точно заменить?'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = $t('Заменить всё'); } }, 4000); };
    q('.bku').append(b); if (!onMerge) { b.className = 'on'; b.focus({ focusVisible: false }); }
  };
}
