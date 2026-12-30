// Партии с Lichess: забираем последние два месяца и кладём в тот же календарь, что и chess.com.
import { host } from './engine.js';
import { extra, remix, dayKey } from './chesscom.js';
import { $t } from './i18n.js';

let seq = 0; const wait = {};
host.on('li', s => { const [, id, code, body] = /^(\d+) (\d+) ?([\s\S]*)$/.exec(s); wait[id]?.({ code: +code, body }); delete wait[id]; });
async function get(path) {
  const id = ++seq, r = await new Promise(res => { wait[id] = res; host.send(`li ${id} ${path}`); });
  if (r.code === 200) return r.body;
  throw new Error(r.code === 404 ? $t('На Lichess нет игрока с таким ником.') : r.code === 429 ? $t('Lichess просит подождать: слишком много запросов. Попробуй через минуту.')
    : r.code === 0 ? $t('Нет связи с Lichess. Проверь интернет.') : $t`Lichess ответил ошибкой ${r.code}.`);
}

// Классику показываем как рапид, переписку как партии по переписке chess.com.
const SPEED = { ultraBullet: 'bullet', bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'rapid', correspondence: 'daily' };
const name = p => p?.user?.name || (p?.aiLevel ? 'Stockfish ' + p.aiLevel : $t('Аноним'));
// Одна партия из выгрузки → запись календаря в том же виде, что у chess.com.
export function toItem(g, nick) {
  if (!g?.pgn || !g.players || !['standard', 'fromPosition'].includes(g.variant) || ['created', 'started', 'aborted', 'noStart'].includes(g.status)) return null;
  const { white: w, black: b } = g.players, n = nick.toLowerCase();
  const side = w.user?.id === n || name(w).toLowerCase() === n ? 'w' : 'b', me = side === 'w' ? w : b, op = side === 'w' ? b : w;
  const tc = g.clock ? g.clock.initial + (g.clock.increment ? '+' + g.clock.increment : '') : g.daysPerTurn ? '1/' + g.daysPerTurn * 86400 : '-';
  return {
    pgn: g.pgn, t: new Date(g.lastMoveAt || g.createdAt), side, op: name(op), opr: op.rating ?? '', myr: me.rating ?? '', tc, kind: SPEED[g.speed] || '',
    res: !g.winner ? 'Ничья' : g.winner[0] === side ? 'Победа' : 'Поражение', url: 'https://lichess.org/' + g.id, src: 'li',
  };
}
// NDJSON: по партии на строку.
export const parse = (body, nick) => body.split('\n').map(l => { try { return l.trim() ? JSON.parse(l) : null; } catch { return null; } }).filter(Boolean)
  .map(g => ({ g, x: toItem(g, nick) }));

// Следующий курсор since: не перескакиваем ещё идущие партии, чтобы забрать их после завершения.
export function nextSince(curSince, parsed) {
  let doneMax = curSince, activeMin = Infinity;
  for (const { g, x } of parsed) {
    const ts = g?.createdAt || 0;
    if (['created', 'started'].includes(g?.status)) { if (ts > 0) activeMin = Math.min(activeMin, ts); }
    else if (x || g?.status) doneMax = Math.max(doneMax, ts + 1);
  }
  return activeMin < Infinity ? Math.min(doneMax, activeMin) : doneMax;
}

export const li = { nick: '', error: '', loading: false, since: 0 };
let gen = 0, seen = new Set();
async function pull(my) {
  const body = await get(`${li.nick}?since=${li.since}&max=200&pgnInJson=true&clocks=true&evals=false&opening=true`);
  if (my !== gen) return false;
  const box = extra.li ||= {}, parsed = parse(body, li.nick);
  li.since = nextSince(li.since, parsed);
  for (const { x } of parsed) {
    if (!x || seen.has(x.url)) continue;
    seen.add(x.url);
    const k = dayKey(x.t), m = k.slice(0, 7).replace('.', '/');
    ((box[m] ||= {})[k] ||= []).push(x);
  }
  return true;
}
export async function liConnect(nick, onChange) {
  const my = ++gen, had = !!extra.li; delete extra.li; seen = new Set();
  Object.assign(li, { nick, error: '', loading: !!nick, since: Date.now() - 60 * 864e5 });
  if (!nick) { if (had) remix(onChange); return; }
  try { if (!await pull(my)) return; } catch (e) { if (my !== gen) return; li.error = e.message; }
  li.loading = false; remix(onChange);
}
// Тихо добирает партии, начатые после прошлой загрузки.
export async function liRefresh(onChange, { loud = false } = {}) {
  if (!li.nick || li.loading) return;
  if (li.error) return liConnect(li.nick, onChange);
  const my = gen;
  try { if (await pull(my)) remix(onChange); } catch (e) { if (loud) throw e; /* иначе попробуем в следующий раз */ }
}
export { get as liGet };
