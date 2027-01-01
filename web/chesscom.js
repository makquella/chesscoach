// Партии с chess.com: календарь по месяцам, выбор дня и партии.
import { host } from './engine.js';
import { $t } from './i18n.js';

let seq = 0; const wait = {};
host.on('cc', s => { const [, id, code, body] = /^(\d+) (\d+) ?([\s\S]*)$/.exec(s); wait[id]?.({ code: +code, body }); delete wait[id]; });
async function get(path) {
  const id = ++seq, r = await new Promise(res => { wait[id] = res; host.send(`cc ${id} ${path}`); });
  if (r.code === 200) return JSON.parse(r.body);
  throw new Error(r.code === 404 ? $t('На chess.com нет игрока с таким ником.') : r.code === 429 ? $t('chess.com просит подождать: слишком много запросов. Попробуй через минуту.')
    : r.code === 0 ? $t('Нет связи с chess.com. Проверь интернет.') : $t`chess.com ответил ошибкой ${r.code}.`);
}
const pad = n => String(n).padStart(2, '0');
export const dayKey = d => `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;

export const cc = { nick: '', months: [], month: null, day: null, cache: {}, error: '', loading: false };
// Партии из других источников (Lichess): extra[источник][месяц][день] = [...]. Подмешиваются в тот же календарь.
export const extra = {};
let gen = 0, arch = [], raw = {}; // месяцы и дни самого chess.com
const allMonths = () => [...new Set([...arch, ...Object.values(extra).flatMap(Object.keys)])].sort();
const extraOnly = m => !arch.includes(m) && Object.values(extra).some(x => x[m]);
function mix(m) {
  const days = {};
  for (const [k, l] of Object.entries(raw[m] || {})) days[k] = [...l];
  for (const x of Object.values(extra)) for (const [k, l] of Object.entries(x[m] || {})) (days[k] ||= []).push(...l);
  for (const l of Object.values(days)) l.sort((a, b) => b.t - a.t);
  return days;
}
export async function connect(nick, onChange) {
  const my = ++gen; arch = []; raw = {};
  Object.assign(cc, { nick, months: allMonths(), month: null, day: null, cache: {}, error: '', loading: !!nick }); onChange();
  if (!nick) { if (cc.months.length) await openMonth(cc.months.at(-1), onChange); return; }
  try {
    const a = await get(nick + '/games/archives');
    if (my !== gen) return;
    arch = a.archives.map(u => u.split('/').slice(-2).join('/')); cc.months = allMonths();
    cc.loading = false;
    if (cc.months.length) await openMonth(cc.months.at(-1), onChange); else onChange();
  } catch (e) { if (my === gen) { cc.error = e.message; cc.loading = false; onChange(); } }
}
// Одна партия из месяца chess.com → запись календаря. nick: чьими глазами смотрим.
export function ccItem(g, nick) {
  if (g?.rules !== 'chess' || !g.pgn || !g.white || !g.black) return null;
  const side = g.white.username?.toLowerCase() === nick.toLowerCase() ? 'w' : 'b', me = side === 'w' ? g.white : g.black, op = side === 'w' ? g.black : g.white;
  return {
    pgn: g.pgn, t: new Date(g.end_time * 1000), side, op: op.username, opr: op.rating, myr: me.rating, tc: g.time_control, kind: g.time_class,
    res: me.result === 'win' ? 'Победа' : op.result === 'win' ? 'Поражение' : 'Ничья', url: g.url,
  };
}
// Загружает месяц в кэш, не переключая календарь. Возвращает false, если ник сменился или запрос не удался.
export async function loadMonth(m, { force = false } = {}) {
  const my = gen;
  if (cc.cache[m] && !force) return true;
  if (!cc.nick || extraOnly(m)) { cc.cache[m] = mix(m); return true; }
  const r = await get(`${cc.nick}/games/${m}`);
  if (my !== gen) return false;
  const days = {};
  for (const g of r.games) { const x = ccItem(g, cc.nick); if (x) (days[dayKey(x.t)] ||= []).unshift(x); }
  raw[m] = days; cc.cache[m] = mix(m);
  return true;
}
export async function openMonth(m, onChange, { force = false, keepDay = false } = {}) {
  const my = gen; cc.month = m; cc.error = ''; if (!keepDay) cc.day = null;
  if (!cc.cache[m] || force) {
    const net = cc.nick && !extraOnly(m);
    if (net) { cc.loading = !cc.cache[m]; onChange(); }
    try { if (!await loadMonth(m, { force })) return; } catch (e) { if (my === gen) { cc.error = e.message; cc.loading = false; onChange(); } return; }
    if (my !== gen) return;
    if (net && cc.month === m) cc.loading = false;
  }
  if (cc.month !== m) return;
  if (!cc.day) cc.day = Object.keys(cc.cache[m]).sort().at(-1) || null;
  onChange();
}
// Тихо подтягивает новые партии: текущий месяц мог начаться уже после подключения.
// loud: ошибку сети не глотать, а отдать тому, кто нажал «Обновить».
export async function refresh(onChange, { loud = false } = {}) {
  if (!cc.nick || cc.loading) return;
  if (cc.error || !cc.months.length) return connect(cc.nick, onChange);
  const d = new Date(), now = `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}`;
  const my = gen;
  try { const a = await get(cc.nick + '/games/archives'); if (my !== gen) return; arch = a.archives.map(u => u.split('/').slice(-2).join('/')); cc.months = allMonths(); } catch (e) { if (loud) throw e; return; }
  if (cc.month === now || cc.month === cc.months.at(-1)) await openMonth(cc.month, onChange, { force: true, keepDay: true });
  else { delete cc.cache[now]; delete raw[now]; }
  onChange();
}
// Другой источник обновил extra: пересобираем загруженные месяцы. Если смотрели последний месяц, а появился новый, переходим на него.
export function remix(onChange) {
  const last = cc.months.at(-1); cc.months = allMonths();
  for (const m of Object.keys(cc.cache)) cc.cache[m] = mix(m);
  if (cc.loading || cc.error) return onChange();
  const m = !cc.month || cc.month === last || !cc.months.includes(cc.month) ? cc.months.at(-1) : cc.month;
  if (!m) { cc.month = cc.day = null; return onChange(); }
  if (m !== cc.month) return openMonth(m, onChange);
  if (!cc.cache[m]) return openMonth(m, onChange, { keepDay: true });
  if (!cc.day || !cc.cache[m][cc.day]) cc.day = Object.keys(cc.cache[m]).sort().at(-1) || null;
  onChange();
}
export const KIND = { bullet: $t('Пуля'), blitz: $t('Блиц'), rapid: $t('Рапид'), daily: $t('По переписке') };
export function tcText(tc) {
  if (!tc || tc === '-') return '';
  if (tc.includes('/')) return Math.round(tc.split('/')[1] / 86400) + $t(' дн. на ход');
  const [b, i] = tc.split('+'); return (b >= 60 ? +(b / 60).toFixed(1) + (i ? '' : $t(' мин')) : b + $t(' с')) + (i ? '+' + i : '');
}
export { get as ccGet };
