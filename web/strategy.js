// Стратегические причины ошибок: слабые поля, пешечные слабости, проходные, укрытие короля и активность фигур.
// Чтобы не придумывать, сравниваем две позиции, которые считал сам Stockfish: после сыгранного хода и его
// лучшего ответа соперника — и после лучшего хода с продолжением движка. Причина называется, только если
// разница видна сразу после хода и держится через несколько ходов главной линии.
import { Chess } from './lib/chess.js';

const F = s => s.charCodeAt(0) - 97, R = s => +s[1] - 1;
const sq = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8 ? 'abcdefgh'[f] + (r + 1) : null;
const other = c => c === 'w' ? 'b' : 'w';
const up = c => c === 'w' ? 1 : -1;
const MINOR = new Set(['n', 'b']);
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
// Материальный перевес стороны c.
export const balance = (ps, c) => ps.reduce((s, p) => s + VAL[p.type] * (p.color === c ? 1 : -1), 0);
const inCheck = fen => { try { return new Chess(fen).inCheck(); } catch { return true; } };

export function men(fen) {
  const out = [];
  String(fen).split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      out.push({ type: ch.toLowerCase(), color: ch === ch.toUpperCase() ? 'w' : 'b', square: sq(f, 7 - i) }); f++;
    }
  });
  return out;
}
const pawns = (ps, c) => ps.filter(p => p.type === 'p' && p.color === c);

// Поле, которое пешки цвета c уже никогда не смогут атаковать.
export function hole(ps, c, s) {
  const f = F(s), r = R(s);
  return !pawns(ps, c).some(p => Math.abs(F(p.square) - f) === 1 && (r - R(p.square)) * up(c) > 0);
}
// Опорные пункты соперника в лагере c: поля 3–5-й горизонтали (от c) на линиях c–f, которые пешки c больше
// не атакуют, а пешка соперника защищает.
export function outposts(ps, c) {
  const foe = other(c), out = [];
  for (let f = 2; f <= 5; f++) for (const rel of [2, 3, 4]) {
    const r = c === 'w' ? rel : 7 - rel, s = sq(f, r);
    if (ps.some(p => p.square === s && p.type === 'p')) continue;
    if (!hole(ps, c, s)) continue;
    if (!pawns(ps, foe).some(p => Math.abs(F(p.square) - f) === 1 && R(p.square) === r + up(c))) continue;
    out.push(s);
  }
  return out;
}
// Пешечные слабости стороны c: изолированные, сдвоенные, отсталые. [{ square, kind }]
export function weakPawns(ps, c) {
  const mine = pawns(ps, c), foe = pawns(ps, other(c)), n = Array(8).fill(0), out = [];
  for (const p of mine) n[F(p.square)]++;
  const seenDbl = new Set();
  for (const p of mine) {
    const f = F(p.square), r = R(p.square);
    if (!n[f - 1] && !n[f + 1]) { out.push({ square: p.square, kind: 'iso' }); continue; }
    if (n[f] > 1 && !seenDbl.has(f)) { seenDbl.add(f); out.push({ square: p.square, kind: 'dbl' }); continue; }
    const helped = mine.some(q => Math.abs(F(q.square) - f) === 1 && (r - R(q.square)) * up(c) >= 0);
    const stop = sq(f, r + up(c)), hit = stop && foe.some(q => Math.abs(F(q.square) - f) === 1 && R(q.square) === r + 2 * up(c));
    if (!helped && hit) out.push({ square: p.square, kind: 'back' });
  }
  return out;
}
export function passed(ps, c) {
  const foe = pawns(ps, other(c));
  return pawns(ps, c).filter(p => !foe.some(q => Math.abs(F(q.square) - F(p.square)) <= 1 && (R(q.square) - R(p.square)) * up(c) > 0)).map(p => p.square);
}
// Безопасная подвижность фигур (без пешек и короля): ходы на поля, которые не бьют пешки соперника.
export function mobility(fen, c) {
  const parts = String(fen).split(' '); parts[1] = c; parts[3] = '-';
  let ch; try { ch = new Chess(parts.join(' ')); } catch { return null; }
  const ps = men(fen), bad = new Set();
  for (const p of pawns(ps, other(c))) for (const df of [-1, 1]) { const s = sq(F(p.square) + df, R(p.square) + up(other(c))); if (s) bad.add(s); }
  let n = 0;
  try { for (const m of ch.moves({ verbose: true })) if ('nbrq'.includes(m.piece) && !bad.has(m.to)) n++; } catch { return null; }
  return n;
}
// Насколько открыт король стороны c: удары соперника по полям вокруг и нехватка пешек-укрытия.
export function exposure(fen, c) {
  const ps = men(fen), k = ps.find(p => p.type === 'k' && p.color === c);
  if (!k || !ps.some(p => p.type === 'q' && p.color !== c)) return null;
  let ch; try { ch = new Chess(fen); } catch { return null; }
  const foe = other(c), f = F(k.square), r = R(k.square);
  let hits = 0;
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) { const s = sq(f + df, r + dr); if (s) try { hits += ch.attackers(s, foe).length; } catch { /* старый chess.js */ } }
  const home = (c === 'w' ? r : 7 - r) <= 1;
  const shield = pawns(ps, c).filter(p => Math.abs(F(p.square) - f) <= 1 && [1, 2].includes((R(p.square) - r) * up(c))).length;
  return hits + (home ? 2 * Math.max(0, 3 - shield) : 3);
}

// Позиция через n полуходов линии; ходы, которых нет, обрывают линию.
export function follow(fen, pv, n) {
  const ch = new Chess(fen); let k = 0;
  for (const u of (pv || []).slice(0, n)) { try { ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); k++; } catch { break; } }
  return { fen: ch.fen(), n: k };
}
function features(fen, me) {
  const ps = men(fen), foe = other(me);
  return { ps, out: outposts(ps, me), weak: weakPawns(ps, me), pass: passed(ps, foe), mob: mobility(fen, me), fmob: mobility(fen, foe), exp: exposure(fen, me) };
}
const CENTER = s => Math.abs(F(s) - 3.5) + Math.abs(R(s) - 3.5) / 2;

// Главная стратегическая причина: { kind, square?, pawn?, piece?, a?, b?, fenBest } или null.
// fen — позиция до хода, played — сыгранный ход (uci), line — лучшая линия соперника после него,
// best — лучшая линия из позиции до хода, phase — 0 дебют, 1 середина, 2 эндшпиль.
export function reason({ fen, played, line, best, phase = 1, loss = 10 }) {
  // Зевок почти всегда тактический: стратегию ищем только у неточностей и ошибок.
  if (!best?.length || best[0] === played || loss >= 20) return null;
  const me = fen.split(' ')[1];
  const pA1 = follow(fen, [played], 1), bA1 = follow(fen, [best[0]], 1);
  if (pA1.n !== 1 || bA1.n !== 1) return null;
  const k = Math.min(3, line?.length || 0), pA = follow(pA1.fen, line, k), bA = follow(bA1.fen, best.slice(1), pA.n);
  if (pA.n !== bA.n || inCheck(pA.fen) || inCheck(bA.fen)) return null;
  const z = features(fen, me), p1 = features(pA1.fen, me), b1 = features(bA1.fen, me), p = features(pA.fen, me), b = features(bA.fen, me);
  // Разный материал в конце линий значит, что дело в тактике, а не в стратегии.
  if (Math.abs(balance(p.ps, me) - balance(b.ps, me)) >= 1) return null;
  const out = [];
  // Слабое поле: появилось сразу и осталось в главной линии.
  const newOut = p.out.filter(s => !z.out.includes(s) && !b.out.includes(s) && p1.out.includes(s) && !b1.out.includes(s)).sort((x, y) => CENTER(x) - CENTER(y));
  if (newOut.length) {
    const sit = p.ps.find(q => q.square === newOut[0] && q.color !== me && MINOR.has(q.type));
    out.push({ kind: 'outpost', square: newOut[0], piece: sit?.type, knight: p.ps.some(q => q.type === 'n' && q.color !== me), sev: 3 + (sit ? 1 : 0) + (phase === 2 ? -1 : 0) });
  }
  // Проходная соперника.
  const newPass = p.pass.filter(s => !z.pass.includes(s) && !b.pass.includes(s) && p1.pass.includes(s) && !b1.pass.includes(s));
  if (newPass.length) out.push({ kind: 'passer', square: newPass.sort((x, y) => (R(y) - R(x)) * up(other(me)))[0], sev: phase === 2 ? 4 : 3 });
  // Своя пешечная слабость.
  const has = (list, w) => list.some(x => x.square === w.square && x.kind === w.kind);
  const newWeak = p.weak.filter(w => !has(z.weak, w) && !has(b.weak, w) && has(p1.weak, w) && !has(b1.weak, w));
  if (newWeak.length) out.push({ kind: 'weak', square: newWeak[0].square, pawn: newWeak[0].kind, sev: 2 + (newWeak[0].kind === 'dbl' ? -0.5 : 0) });
  // Слоновая пара: отдана сейчас, а лучший ход её сохранял.
  const bishops = (ps, c) => ps.filter(q => q.type === 'b' && q.color === c).length;
  if (bishops(z.ps, me) === 2 && bishops(p.ps, me) < 2 && bishops(b.ps, me) === 2 && bishops(p.ps, other(me)) === 2 && phase > 0) out.push({ kind: 'pair', sev: 1.8 });
  // Король без укрытия.
  if (p.exp != null && b.exp != null && p1.exp != null && b1.exp != null && p.exp - b.exp >= 3 && p1.exp > b1.exp && phase < 2) out.push({ kind: 'king', sev: 2.5 });
  // Активность: свои фигуры зажаты или чужие ожили.
  if (p.mob != null && b.mob != null && b.mob - p.mob >= 6 && p.mob <= 0.7 * b.mob) out.push({ kind: 'passive', a: p.mob, b: b.mob, sev: 1.5 + Math.min(2, (b.mob - p.mob) / 8) });
  if (p.fmob != null && b.fmob != null && p.fmob - b.fmob >= 8 && p.fmob >= 1.4 * b.fmob) out.push({ kind: 'active', a: p.fmob, b: b.fmob, sev: 1.2 + Math.min(1.5, (p.fmob - b.fmob) / 10) });
  if (!out.length) return null;
  const top = out.sort((x, y) => y.sev - x.sev)[0];
  delete top.sev;
  return { ...top, fenBest: bA.fen, me };
}
