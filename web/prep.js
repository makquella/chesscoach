// «Подготовка к сопернику»: по нику на chess.com или Lichess собираем его дебюты, находим, где он набирает меньше очков,
// и даём сыграть против его настоящих ходов. Ходы соперника берутся из его партий, пока позиция ему знакома.
import { Chess } from './lib/chess.js';
import * as C from './core.js';
import { ccGet } from './chesscom.js';
import { liGet, toItem } from './lichess.js';
import { $t } from './i18n.js';

export const DEPTH = 14;       // полуходов дебюта, которые учитываем
export const MIN_HOLE = 3;     // партий в линии, чтобы говорить о слабом месте

// Партии соперника в общем виде: { pgn, side: цвет соперника, score: его очки 1/0.5/0, rating, t }.
export function fromChessCom(games, nick) {
  const n = nick.toLowerCase(), out = [];
  for (const g of games || []) {
    if (g.rules !== 'chess' || !g.pgn || !g.white || !g.black) continue;
    const side = g.white.username?.toLowerCase() === n ? 'w' : g.black.username?.toLowerCase() === n ? 'b' : null;
    if (!side) continue;
    const me = side === 'w' ? g.white : g.black, op = side === 'w' ? g.black : g.white;
    out.push({ pgn: g.pgn, side, score: me.result === 'win' ? 1 : op.result === 'win' ? 0 : .5, rating: +me.rating || 0, t: (g.end_time || 0) * 1000, kind: g.time_class || '' });
  }
  return out;
}
export function fromLichess(body, nick) {
  const out = [];
  for (const l of String(body || '').split('\n')) {
    let g; try { g = l.trim() ? JSON.parse(l) : null; } catch { continue; }
    const x = g && toItem(g, nick);
    if (!x) continue;
    out.push({ pgn: x.pgn, side: x.side, score: x.res === 'Победа' ? 1 : x.res === 'Поражение' ? 0 : .5, rating: +x.myr || 0, t: +x.t, kind: x.kind });
  }
  return out;
}

// Ходы партии в UCI из PGN (только начало).
function lineOf(pgn) {
  try { const ch = new Chess(); ch.loadPgn(pgn); return ch.history({ verbose: true }).slice(0, DEPTH).map(m => ({ lan: m.lan, san: m.san, before: m.before, color: m.color })); }
  catch { return []; }
}

// Книга соперника отдельно за белых и за чёрных (book.w, book.b): для каждой позиции — какие ходы он делал (свои ходы) и какие ходы встречал (ходы противников),
// сколько раз и сколько очков он набрал. Позиция — FEN без счётчиков.
export function build(games) {
  const book = { w: {}, b: {} }, stat = { n: 0, w: 0, b: 0, rating: 0 };
  let rs = 0, rn = 0;
  for (const g of games) {
    const mv = lineOf(g.pgn);
    if (!mv.length) continue;
    stat.n++; stat[g.side]++;
    if (g.rating) { rs += g.rating; rn++; }
    for (const m of mv) {
      const pos = book[g.side][C.epd(m.before)] ||= { moves: {} };
      const e = pos.moves[m.lan] ||= { san: m.san, n: 0, s: 0, his: m.color === g.side };
      e.n++; e.s += g.score;
    }
  }
  stat.rating = rn ? Math.round(rs / rn) : 0;
  return { book, stat };
}

const START = C.epd(new Chess().fen());
const sorted = pos => Object.entries(pos?.moves || {}).sort((a, b) => b[1].n - a[1].n);

// Главная линия соперника за цвет side: идём по самым частым ходам, пока набирается хотя бы 2 партии.
export function mainLine(book, side, plies = 10) {
  const ch = new Chess(), out = [];
  for (let i = 0; i < plies; i++) {
    const pos = book[side][C.epd(ch.fen())];
    if (!pos) break;
    const [uci, e] = sorted(pos)[0] || [];
    if (!uci || e.n < 2) break;
    try { ch.move(C.uciMove(uci)); } catch { break; }
    out.push({ uci, san: e.san, n: e.n, pct: Math.round(100 * e.s / e.n) });
  }
  return out;
}

// Как соперник отвечает на первый ход, когда играет чёрными: { e4: [{san, n, pct}], d4: … }.
export function replies(book, first) {
  const ch = new Chess();
  try { ch.move(first); } catch { return []; }
  const pos = book.b[C.epd(ch.fen())];
  if (!pos) return [];
  const total = sorted(pos).reduce((s, [, e]) => s + e.n, 0);
  return sorted(pos).slice(0, 3).map(([uci, e]) => ({ uci, san: e.san, n: e.n, share: Math.round(100 * e.n / total), pct: Math.round(100 * e.s / e.n) }));
}

// Слабые места: ходы (его или ваших), после которых он набирает меньше всего очков. Возвращаем линию до этого хода.
export function holes(games, book) {
  const seen = new Map();
  for (const g of games) {
    const mv = lineOf(g.pgn), sans = [];
    for (let i = 0; i < mv.length; i++) {
      sans.push(mv[i].san);
      if (i < 1) continue;
      const e = book[g.side][C.epd(mv[i].before)]?.moves[mv[i].lan];
      if (!e || e.n < MIN_HOLE) continue;
      const key = g.side + ' ' + C.epd(mv[i].before) + ' ' + mv[i].lan;
      if (!seen.has(key)) seen.set(key, { side: g.side, line: sans.slice(), start: mv[0].before, n: e.n, pct: Math.round(100 * e.s / e.n), his: e.his, i });
    }
  }
  // Внутри одной ветки оставляем самый ранний ход: дальше она и так та же.
  const list = [...seen.values()].filter(h => h.pct <= 35).sort((a, b) => a.pct - b.pct || b.n - a.n);
  const out = [];
  for (const h of list) {
    if (out.some(o => o.side === h.side && h.line.slice(0, o.line.length).join(' ') === o.line.join(' '))) continue;
    out.push(h);
    if (out.length >= 5) break;
  }
  return out;
}

// Ход «как он»: в знакомой ему позиции выбираем один из его ходов по частоте, иначе null.
export function pickMove(book, side, fen, rnd = Math.random) {
  const pos = book?.[side]?.[C.epd(fen)];
  if (!pos) return null;
  const his = sorted(pos).filter(([, e]) => e.his);
  if (!his.length) return null;
  const total = his.reduce((s, [, e]) => s + e.n, 0);
  let r = rnd() * total;
  for (const [uci, e] of his) { r -= e.n; if (r < 0) return uci; }
  return his[0][0];
}

// Сжатая книга для сохранения в db.play: только позиции за цвет side, где ходит соперник.
export function compact(book, side) {
  const out = { [side]: {} };
  for (const [k, pos] of Object.entries(book[side] || {})) {
    const his = Object.entries(pos.moves).filter(([, e]) => e.his);
    if (his.length) out[side][k] = { moves: Object.fromEntries(his.map(([u, e]) => [u, { san: e.san, n: e.n, s: e.s, his: true }])) };
  }
  return out;
}

// Загрузка партий соперника. chess.com: последние месяцы архива, Lichess: последние партии.
export async function fetchGames(src, nick, max = 150) {
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(nick)) throw new Error($t('Ник может содержать только латиницу, цифры, _ и -.'));
  if (src === 'li') return fromLichess(await liGet(`${nick}?max=${max}&pgnInJson=true&clocks=false&evals=false&opening=false`), nick);
  const a = await ccGet(nick + '/games/archives'), months = (a.archives || []).map(u => u.split('/').slice(-2).join('/')).slice(-3).reverse();
  let out = [];
  for (const m of months) {
    out = out.concat(fromChessCom((await ccGet(`${nick}/games/${m}`)).games, nick));
    if (out.length >= max) break;
  }
  return out.sort((x, y) => y.t - x.t).slice(0, max);
}

export { START };
