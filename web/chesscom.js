// Партии с chess.com: календарь по месяцам, выбор дня и партии.
import { host } from './engine.js';

let seq = 0; const wait = {};
host.on('cc', s => { const [, id, code, body] = /^(\d+) (\d+) ?([\s\S]*)$/.exec(s); wait[id]?.({ code: +code, body }); delete wait[id]; });
async function get(path) {
  const id = ++seq, r = await new Promise(res => { wait[id] = res; host.send(`cc ${id} ${path}`); });
  if (r.code === 200) return JSON.parse(r.body);
  throw new Error(r.code === 404 ? 'На chess.com нет игрока с таким ником.' : r.code === 429 ? 'chess.com просит подождать: слишком много запросов. Попробуй через минуту.'
    : r.code === 0 ? 'Нет связи с chess.com. Проверь интернет.' : `chess.com ответил ошибкой ${r.code}.`);
}
const pad = n => String(n).padStart(2, '0');
export const dayKey = d => `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;

export const cc = { nick: '', months: [], month: null, day: null, cache: {}, error: '', loading: false };
let gen = 0;
export async function connect(nick, onChange) {
  const my = ++gen;
  Object.assign(cc, { nick, months: [], month: null, day: null, cache: {}, error: '', loading: !!nick }); onChange();
  if (!nick) return;
  try {
    const a = await get(nick + '/games/archives');
    if (my !== gen) return;
    cc.months = a.archives.map(u => u.split('/').slice(-2).join('/'));
    cc.loading = false;
    if (cc.months.length) await openMonth(cc.months.at(-1), onChange); else onChange();
  } catch (e) { if (my === gen) { cc.error = e.message; cc.loading = false; onChange(); } }
}
export async function openMonth(m, onChange, { force = false, keepDay = false } = {}) {
  const my = gen; cc.month = m; cc.error = ''; if (!keepDay) cc.day = null;
  if (!cc.cache[m] || force) {
    cc.loading = !cc.cache[m]; onChange();
    try {
      const r = await get(`${cc.nick}/games/${m}`);
      if (my !== gen) return;
      const days = {};
      for (const g of r.games) {
        if (g.rules !== 'chess' || !g.pgn) continue;
        const side = g.white.username.toLowerCase() === cc.nick.toLowerCase() ? 'w' : 'b', me = side === 'w' ? g.white : g.black, op = side === 'w' ? g.black : g.white;
        const t = new Date(g.end_time * 1000);
        (days[dayKey(t)] ||= []).unshift({
          pgn: g.pgn, t, side, op: op.username, opr: op.rating, myr: me.rating, tc: g.time_control, kind: g.time_class,
          res: me.result === 'win' ? 'Победа' : op.result === 'win' ? 'Поражение' : 'Ничья', url: g.url,
        });
      }
      cc.cache[m] = days;
    } catch (e) { if (my === gen) { cc.error = e.message; cc.loading = false; onChange(); } return; }
    if (cc.month === m) cc.loading = false;
  }
  if (cc.month !== m) return;
  if (!cc.day) cc.day = Object.keys(cc.cache[m]).sort().at(-1) || null;
  onChange();
}
// Тихо подтягивает новые партии: текущий месяц мог начаться уже после подключения.
export async function refresh(onChange) {
  if (!cc.nick || cc.loading) return;
  if (cc.error || !cc.months.length) return connect(cc.nick, onChange);
  const d = new Date(), now = `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}`;
  const my = gen;
  try { const a = await get(cc.nick + '/games/archives'); if (my !== gen) return; cc.months = a.archives.map(u => u.split('/').slice(-2).join('/')); } catch { return; }
  if (cc.month === now || cc.month === cc.months.at(-1)) await openMonth(cc.month, onChange, { force: true, keepDay: true });
  else delete cc.cache[now];
  onChange();
}
export const KIND = { bullet: 'Пуля', blitz: 'Блиц', rapid: 'Рапид', daily: 'По переписке' };
export function tcText(tc) {
  if (tc.includes('/')) return Math.round(tc.split('/')[1] / 86400) + ' дн. на ход';
  const [b, i] = tc.split('+'); return (b >= 60 ? +(b / 60).toFixed(1) + (i ? '' : ' мин') : b + ' с') + (i ? '+' + i : '');
}
