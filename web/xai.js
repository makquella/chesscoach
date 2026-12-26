// Визуальные объяснения (XAI) поверх доски Chessground:
// лучи связок/сквозных ударов/вскрытий, кольца висячих фигур, ореол опасности королю и «правило квадрата» в пешечном эндшпиле.
import { Chess } from './lib/chess.js';
import { motif, uciMove } from './explain.js';

const file = sq => sq.charCodeAt(0) - 97;
const rank = sq => +sq[1] - 1;
const sqName = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8 ? 'abcdefgh'[f] + (r + 1) : null;

const ringSvg = (color, dashed = false) => ({
  html: `<svg viewBox="0 0 100 100" overflow="visible"><circle cx="50" cy="50" r="42" fill="none" stroke="${color}" stroke-width="6"${dashed ? ' stroke-dasharray="10 7"' : ''} opacity="0.9"/></svg>`,
});

const haloSvg = color => ({
  html: `<svg viewBox="0 0 100 100" overflow="visible"><rect x="4" y="4" width="92" height="92" rx="10" fill="${color}" fill-opacity="0.24" stroke="${color}" stroke-width="5" stroke-dasharray="12 6"/></svg>`,
});

const sqFillSvg = color => ({
  html: `<svg viewBox="0 0 100 100"><rect x="2" y="2" width="96" height="96" fill="${color}" fill-opacity="0.16" stroke="${color}" stroke-width="3" stroke-dasharray="8 6"/></svg>`,
});

function safeMove(fen, uci) {
  if (!fen || !uci || uci.length < 4) return null;
  try {
    const ch = new Chess(fen);
    return ch.move(uciMove(uci));
  } catch {
    return null;
  }
}

function addMotifShapes(shapes, m) {
  if (!m) return;
  if (m.kind === 'pin' || m.kind === 'skewer') {
    if (m.front?.square && m.back?.square) {
      shapes.push({ orig: m.front.square, customSvg: ringSvg('#ff9a3d', true) });
      shapes.push({ orig: m.back.square, customSvg: ringSvg('#e3321f', false) });
      shapes.push({ orig: m.m.to, dest: m.back.square, brush: 'live' });
    }
  } else if (m.kind === 'disc') {
    if (m.by?.square && m.target?.square) {
      shapes.push({ orig: m.by.square, dest: m.target.square, brush: 'foe' });
      shapes.push({ orig: m.target.square, customSvg: ringSvg('#e3321f', true) });
    }
  } else if (m.kind === 'fork' && m.targets?.length) {
    for (const t of m.targets.slice(0, 3)) {
      shapes.push({ orig: t.square, customSvg: ringSvg('#ff9a3d', false) });
    }
  }
}

// Проверяем, является ли позиция чистым пешечным эндшпилем, и возвращаем квадрат самой продвинутой проходной пешки.
function ruleOfSquare(ch) {
  const pieces = ch.board().flat().filter(Boolean);
  if (pieces.some(p => p.type !== 'k' && p.type !== 'p')) return [];
  const passed = [];
  for (const p of pieces) {
    if (p.type !== 'p') continue;
    const f = file(p.square), r = rank(p.square), up = p.color === 'w' ? 1 : -1;
    const blocked = pieces.some(q => q.type === 'p' && q.color !== p.color && Math.abs(file(q.square) - f) <= 1 && (rank(q.square) - r) * up > 0);
    if (!blocked) passed.push({ p, dist: p.color === 'w' ? 7 - r : r, f, r, up });
  }
  if (!passed.length) return [];
  passed.sort((a, b) => a.dist - b.dist);
  const best = passed[0];
  if (best.dist <= 0 || best.dist > 5) return [];
  const promoRank = best.p.color === 'w' ? 7 : 0;
  const shapes = [];
  const minF = Math.max(0, best.f - best.dist), maxF = Math.min(7, best.f + best.dist);
  const r0 = Math.min(best.r, promoRank), r1 = Math.max(best.r, promoRank);
  // Подсвечиваем только угловые и целевые клетки квадрата, чтобы не перегружать доску.
  const corners = [
    sqName(best.f, promoRank),
    sqName(minF, promoRank),
    sqName(maxF, promoRank),
    sqName(minF, best.r),
    sqName(maxF, best.r),
  ].filter(Boolean);
  const seen = new Set();
  for (const sq of corners) {
    if (seen.has(sq)) continue;
    seen.add(sq);
    shapes.push({ orig: sq, customSvg: sqFillSvg(best.p.color === 'w' ? '#4f9a1c' : '#6ea8ff') });
  }
  if (r1 - r0 >= 1) {
    const promo = sqName(best.f, promoRank);
    if (promo) shapes.push({ orig: best.p.square, dest: promo, brush: 'live' });
  }
  return shapes;
}

// Чистая функция: возвращает массив Chessground autoShapes для объяснения хода/ошибки.
export function visualShapes(fenBefore, moveUci, note, bestUci, phase = 1) {
  let chBefore;
  try { chBefore = new Chess(fenBefore); } catch { return []; }
  const shapes = [];
  const mv = safeMove(fenBefore, moveUci);
  const chAfter = mv ? new Chess(mv.after) : chBefore;

  // 1. Тактический мотив лучшего хода (если он отличается или это находка)
  if (bestUci) {
    try {
      const bm = motif(fenBefore, bestUci);
      addMotifShapes(shapes, bm);
    } catch { /* игнорируем некорректный UCI */ }
  }

  // 2. Висячая фигура / снятая защита
  if (note?.theme === 'hung' || note?.theme === 'guard') {
    const me = chBefore.turn();
    const foes = chAfter.board().flat().filter(Boolean).filter(p => p.color === me && p.type !== 'k' && p.type !== 'p');
    const hung = foes.filter(p => chAfter.attackers(p.square, me === 'w' ? 'b' : 'w').length > 0 && chAfter.attackers(p.square, me).length === 0);
    const target = hung.sort((a, b) => ({ q: 9, r: 5, b: 3, n: 3 }[b.type] || 0) - ({ q: 9, r: 5, b: 3, n: 3 }[a.type] || 0))[0];
    if (target) shapes.push({ orig: target.square, customSvg: ringSvg('#e3321f', false) });
    else if (mv) shapes.push({ orig: mv.to, customSvg: ringSvg('#e3321f', true) });
  }

  // 3. Опасность королю (пропущенный мат / слабая последняя горизонталь)
  if (note?.theme === 'mateIn' || note?.theme === 'back') {
    const me = chBefore.turn();
    const k = chAfter.board().flat().find(p => p && p.type === 'k' && p.color === me);
    if (k) shapes.push({ orig: k.square, customSvg: haloSvg('#e3321f') });
  }

  // 4. Правило квадрата в чистом пешечном эндшпиле
  if (phase === 2) shapes.push(...ruleOfSquare(chAfter));

  return shapes;
}
