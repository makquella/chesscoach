// Ещё аккаунты: вторые ники на chess.com и Lichess (например, старый аккаунт или аккаунт для блица).
// Основные ники (db.ccNick, db.liNick) грузятся как раньше, а эти — за последние два месяца с партиями,
// в тот же календарь: каждый аккаунт становится отдельным источником в extra из chesscom.js.
import { extra, remix, dayKey, ccGet, ccItem } from './chesscom.js';
import { liGet, parse as liParse, nextSince } from './lichess.js';
import { $t } from './i18n.js';

export const MAX = 5;
export const SITES = { cc: 'chess.com', li: 'Lichess' };
const RX = { cc: /^[\w-]{1,40}$/, li: /^[\w-]{2,30}$/ };
const low = s => String(s).toLowerCase();
export const keyOf = a => '+' + a.site + ':' + low(a.nick);
export const same = (a, b) => a.site === b.site && low(a.nick) === low(b.nick);

// Чистый список из сохранённых данных: копия могла прийти с мусором или повторами.
export function clean(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || !RX[a.site] || typeof a.nick !== 'string' || !RX[a.site].test(a.nick) || out.some(b => same(a, b))) continue;
    out.push({ site: a.site, nick: a.nick });
    if (out.length >= MAX) break;
  }
  return out;
}
// Ключ набора аккаунтов: по нему видно, что список поменялся.
export const listKey = list => clean(list).map(a => a.site + ':' + low(a.nick)).sort().join(',');

// Можно ли добавить аккаунт. Возвращает текст ошибки или ''.
export function check(list, primary, site, nick) {
  if (!RX[site]) return $t('Выбери сайт: chess.com или Lichess.');
  if (!nick) return $t('Впиши ник.');
  if (!RX[site].test(nick)) return site === 'li' ? $t('Ник на Lichess: от 2 до 30 латинских букв, цифр, _ и -') : $t('В нике могут быть только латинские буквы, цифры, _ и -');
  const main = site === 'cc' ? primary.ccNick : primary.liNick;
  if (main && low(main) === low(nick)) return $t('Это твой основной ник, он уже подключён.');
  if (clean(list).some(a => same(a, { site, nick }))) return $t('Этот аккаунт уже добавлен.');
  if (clean(list).length >= MAX) return $t`Можно добавить не больше ${MAX} аккаунтов.`;
  return '';
}

// Состояние загрузки по аккаунтам: keyOf(a) → { error, loading }.
export const state = {};
let gen = 0, cur = [];
const mem = {}; // keyOf(a) → { since, seen }: курсор Lichess и уже разложенные партии
export const loadedKey = () => listKey(cur);

function put(box, x, seen) {
  if (!x || seen.has(x.url)) return;
  seen.add(x.url);
  const k = dayKey(x.t), m = k.slice(0, 7).replace('.', '/');
  ((box[m] ||= {})[k] ||= []).push(x);
}
async function pullLi(a, my) {
  const m = mem[keyOf(a)], body = await liGet(`${a.nick}?since=${m.since}&max=200&pgnInJson=true&clocks=true&evals=false&opening=true`);
  if (my !== gen) return false;
  const box = extra[keyOf(a)] ||= {}, parsed = liParse(body, a.nick);
  m.since = nextSince(m.since, parsed);
  for (const { x } of parsed) if (x) put(box, { ...x, acc: a.nick }, m.seen);
  return true;
}
// chess.com отдаёт партии по месяцам: берём n последних месяцев, в которых есть партии.
async function pullCc(a, my, n) {
  const ar = await ccGet(a.nick + '/games/archives');
  if (my !== gen) return false;
  const m = mem[keyOf(a)], box = extra[keyOf(a)] ||= {};
  for (const mo of (ar.archives || []).map(u => u.split('/').slice(-2).join('/')).slice(-n)) {
    const r = await ccGet(`${a.nick}/games/${mo}`);
    if (my !== gen) return false;
    for (const g of r.games || []) { const x = ccItem(g, a.nick); if (x) put(box, { ...x, src: 'cc', acc: a.nick }, m.seen); }
  }
  return true;
}
const pull = (a, my, first) => a.site === 'li' ? pullLi(a, my) : pullCc(a, my, first ? 2 : 1);

// Подключает список заново. По одному запросу за раз: chess.com и Lichess не любят параллельные выгрузки.
export async function moreConnect(list, onChange) {
  const my = ++gen;
  let had = false;
  for (const k of Object.keys(extra)) if (k.startsWith('+')) { delete extra[k]; had = true; }
  for (const k of Object.keys(state)) delete state[k];
  cur = clean(list);
  if (!cur.length) { if (had) remix(onChange); return; }
  for (const a of cur) { state[keyOf(a)] = { error: '', loading: true }; mem[keyOf(a)] = { since: Date.now() - 60 * 864e5, seen: new Set() }; }
  for (const a of cur) {
    const st = state[keyOf(a)];
    try { if (!await pull(a, my, true)) return; } catch (e) { if (my !== gen) return; st.error = e.message; }
    st.loading = false;
  }
  if (my === gen) remix(onChange);
}
// Тихо добирает новые партии. loud: первую ошибку сети отдать тому, кто нажал «Обновить».
export async function moreRefresh(onChange, { loud = false } = {}) {
  if (!cur.length || cur.some(a => state[keyOf(a)]?.loading)) return;
  if (cur.some(a => state[keyOf(a)]?.error)) return moreConnect(cur, onChange);
  const my = gen; let err = null;
  for (const a of cur) {
    try { if (!await pull(a, my, false)) return; } catch (e) { err ||= e; }
  }
  remix(onChange);
  if (err && loud) throw err;
}
