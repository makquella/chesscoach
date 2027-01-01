// Тренер: находит в позиции причину ошибки (вилка, связка, снятая защита…) и объясняет её словами.
import { Chess } from './lib/chess.js';
import { $t, isEn, isUk, plural } from './i18n.js';
import { reason as stratReason } from './strategy.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const FIG = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
// Только буква фигуры в записи хода (Nf3, Qxd5, Rae1, e8=Q), а не заглавная буква слова вроде Black или Rook.
export const fig = san => san.replace(/[KQRBN](?=[a-h]?[1-8]?x?[a-h][1-8])|(?<==)[QRBN]/g, c => FIG[c]);
export const uciMove = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
export const gainOf = m => (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0);
// Размен на поле: сколько выигрывает сторона с ходом (с учётом связок — ходы только легальные).
export function see(ch, sq) {
  const caps = ch.moves({ verbose: true }).filter(m => m.to === sq && m.captured);
  if (!caps.length) return 0;
  caps.sort((a, b) => VAL[a.piece] - VAL[b.piece]);
  ch.move(caps[0]);
  const v = gainOf(caps[0]) - see(ch, sq);
  ch.undo();
  return Math.max(0, v);
}

// Падежи нужны русскому тексту; в английском у фигуры одно имя.
const PIECE_EN = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
// В украинском у фигур свои падежи, а пешка (пішак) мужского рода, ладья (тура) женского.
const NOM = isEn ? PIECE_EN : isUk ? { p: 'пішак', n: 'кінь', b: 'слон', r: 'тура', q: 'ферзь', k: 'король' } : { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };
const ACC = isEn ? PIECE_EN : isUk ? { p: 'пішака', n: 'коня', b: 'слона', r: 'туру', q: 'ферзя', k: 'короля' } : { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };
const GEN = isEn ? PIECE_EN : isUk ? { p: 'пішака', n: 'коня', b: 'слона', r: 'тури', q: 'ферзя', k: 'короля' } : { p: 'пешки', n: 'коня', b: 'слона', r: 'ладьи', q: 'ферзя', k: 'короля' };
const DAT = isEn ? PIECE_EN : isUk ? { p: 'пішакові', n: 'коневі', b: 'слонові', r: 'турі', q: 'ферзеві', k: 'королеві' } : { p: 'пешке', n: 'коню', b: 'слону', r: 'ладье', q: 'ферзю', k: 'королю' };
const INS = isEn ? PIECE_EN : isUk ? { p: 'пішаком', n: 'конем', b: 'слоном', r: 'турою', q: 'ферзем', k: 'королем' } : { p: 'пешкой', n: 'конём', b: 'слоном', r: 'ладьёй', q: 'ферзём', k: 'королём' };
const fem = t => isUk ? t === 'r' : 'pr'.includes(t);
const behind = t => isEn ? 'behind it' : isUk ? (fem(t) ? 'за нею' : 'за ним') : fem(t) ? 'за ней' : 'за ним';
// Окончания прошедшего времени и краткого причастия: «защищал/защищала», «вынужден/вынуждена».
const pastEnd = t => isEn ? '' : isUk ? (fem(t) ? 'ла' : 'в') : fem(t) ? 'а' : '';
const forcedEnd = t => isEn ? '' : isUk ? (fem(t) ? 'а' : 'ий') : fem(t) ? 'а' : '';
const cap = s => s[0].toUpperCase() + s.slice(1);
const at = (word, p) => p.type === 'k' ? word[p.type] : $t`${word[p.type]} на ${p.square}`;
const list = (word, ps) => { const a = ps.slice(0, 3).map(p => at(word, p)); return a.length > 1 ? a.slice(0, -1).join(', ') + $t(' и ') + a.at(-1) : a[0]; };
export const material = v => isEn ? (v >= 8 ? 'a queen' : v >= 5 ? 'a rook' : v >= 3 ? 'a minor piece' : v >= 2 ? 'the exchange or two pawns' : 'a pawn')
  : isUk ? (v >= 8 ? 'ферзя' : v >= 5 ? 'туру' : v >= 3 ? 'легку фігуру' : v >= 2 ? 'якість або пару пішаків' : 'пішака')
  : v >= 8 ? 'ферзя' : v >= 5 ? 'ладью' : v >= 3 ? 'лёгкую фигуру' : v >= 2 ? 'качество или пару пешек' : 'пешку';

const other = c => c === 'w' ? 'b' : 'w';
const file = s => s.charCodeAt(0) - 97, rank = s => +s[1] - 1, name = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8 ? 'abcdefgh'[f] + (r + 1) : null;
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], LINE = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const rays = t => t === 'b' ? DIAG : t === 'r' ? LINE : t === 'q' ? [...DIAG, ...LINE] : [];
const men = ch => ch.board().flat().filter(Boolean);

// Тактический приём, который создаёт ход: {kind, …} или null. Приём засчитывается, только если фигуру нельзя выгодно съесть.
export function motif(fen, uci) {
  const was = new Chess(fen), ch = new Chess(fen);
  let m; try { m = ch.move(uciMove(uci)); } catch { return null; }
  const me = m.color, foe = other(me), type = m.promotion || m.piece, base = { m, san: fig(m.san) };
  // При рокировке ходит и ладья: её удар — прямой, а не вскрытый.
  const rookTo = /[kq]/.test(m.flags) ? (m.flags.includes('k') ? 'f' : 'd') + m.to[1] : null;
  if (ch.isCheckmate()) return { ...base, kind: 'mate', ...matePattern(ch, m) };
  const all = men(ch), foes = all.filter(p => p.color === foe), foeK = foes.find(p => p.type === 'k');
  // Двойной и вскрытый шах работают даже на битом поле — проверяем до see().
  if (ch.inCheck() && foeK) {
    const chks = ch.attackers(foeK.square, me);
    if (chks.length >= 2) return { ...base, kind: 'doubleCheck', by: chks.map(sq => ({ ...ch.get(sq), square: sq })) };
    if (chks.length === 1 && chks[0] !== m.to && chks[0] !== rookTo) {
      const s = ch.get(chks[0]);
      if (s && rays(s.type).length) return { ...base, kind: 'disc', by: { ...s, square: chks[0] }, target: foeK, check: true };
    }
  }
  if (see(ch, m.to) > 0) return null; // фигуру съедят или разменяют: приёма нет
  const hits = sq => foes.filter(p => ch.attackers(p.square, me).includes(sq));
  const target = (p, by) => p.type === 'k' || VAL[p.type] > VAL[by] || (VAL[p.type] >= 3 && !ch.attackers(p.square, foe).length);
  const two = hits(m.to).filter(p => target(p, type)).sort((a, b) => (b.type === 'k') - (a.type === 'k') || VAL[b.type] - VAL[a.type]);
  if (two.length > 1) return { ...base, kind: 'fork', targets: two };
  for (const s of all) {
    if (s.color !== me || s.square === m.to || s.square === rookTo || !rays(s.type).length) continue;
    const t = hits(s.square).find(p => target(p, s.type) && !was.attackers(p.square, me).includes(s.square));
    if (t) return { ...base, kind: 'disc', by: s, target: t };
  }
  for (const [df, dr] of rays(type)) {
    const line = [];
    for (let f = file(m.to) + df, r = rank(m.to) + dr, s; (s = name(f, r)) && line.length < 2; f += df, r += dr) { const p = ch.get(s); if (p) line.push({ ...p, square: s }); }
    const [a, b] = line;
    if (!b || a.color !== foe || b.color !== foe || a.type === 'p') continue;
    if (a.type === 'k' ? VAL[b.type] >= 3 && (VAL[b.type] > VAL[type] || ch.attackers(b.square, foe).every(s => s === a.square)) : VAL[a.type] > VAL[type] && VAL[a.type] > VAL[b.type] && VAL[b.type] >= 3 && b.type !== 'k') return { ...base, kind: 'skewer', front: a, back: b };
    if (a.type !== 'k' && (b.type === 'k' || VAL[b.type] > VAL[a.type])) return { ...base, kind: 'pin', front: a, back: b };
  }
  if (!ch.inCheck()) for (const p of hits(m.to)) {
    if (VAL[p.type] < 3 || !target(p, type)) continue;
    const exits = ch.moves({ square: p.square, verbose: true });
    const safe = exits.some(x => { ch.move(x); const loss = see(ch, x.to) - gainOf(x); ch.undo(); return loss < 2; });
    if (!safe) return { ...base, kind: 'trap', target: p };
  }
  // Перегрузка защитника: одна фигура соперника единственная держит сразу две наши цели.
  for (const d of foes) {
    if (d.type === 'k' || d.type === 'p') continue;
    const guarded = foes.filter(t => t.square !== d.square && VAL[t.type] >= 3 && ch.attackers(t.square, foe).length === 1 && ch.attackers(t.square, foe)[0] === d.square && ch.attackers(t.square, me).length > 0);
    if (guarded.length >= 2 && guarded.some(t => ch.attackers(t.square, me).includes(m.to))) return { ...base, kind: 'overload', defender: d, targets: guarded };
  }
  return null;
}
function matePattern(ch, m) {
  const loser = ch.turn(), k = men(ch).find(p => p.type === 'k' && p.color === loser), f = file(k.square), r = rank(k.square), home = loser === 'w' ? 0 : 7, up = loser === 'w' ? 1 : -1;
  const own = (df, dr) => { const s = name(f + df, r + dr); return !s || ch.get(s)?.color === loser; };
  if (m.piece === 'n' && [-1, 0, 1].every(a => [-1, 0, 1].every(b => (!a && !b) || own(a, b)))) return { pattern: 'smother' };
  if (r === home && rank(m.to) === home && 'rq'.includes(m.promotion || m.piece) && [-1, 0, 1].filter(a => own(a, up)).length >= 2) return { pattern: 'back' };
  return {};
}

// Почему соперник смог взять фигуру: связь его взятия x с нашим ходом m.
function cause(m, x) {
  const was = new Chess(m.before), me = m.color, foe = other(me), sq = x.to, v = { type: x.captured, square: sq };
  if (sq === m.to) return { kind: 'enprise', v };
  const now = new Chess(m.after);
  if (was.attackers(sq, me).includes(m.from) && !now.attackers(sq, me).includes(m.to)) return { kind: 'guard', v };
  if (!was.attackers(sq, foe).includes(x.from) && rays(x.piece).length) return { kind: 'opened', v };
  if (was.get(sq)?.color === me && was.attackers(sq, foe).includes(x.from)) return { kind: 'ignored', v };
  if (!now.attackers(sq, me).length) return { kind: 'loose', v };
  return { kind: 'cheap', v };
}

const pick = (seed, ...a) => a[seed % a.length];

// Рассказ о приёме соперника.
function told(k, s) {
  const R = k.san;
  switch (k.kind) {
    case 'fork': return pick(s, $t`Соперник ставит вилку: ${R}, под ударом ${list(NOM, k.targets)}.`, $t`${R} — двойной удар. Атакованы ${list(NOM, k.targets)}, спасти всё нельзя.`, $t`После ${R} одна фигура бьёт сразу несколько целей: ${list(NOM, k.targets)}.`);
    case 'doubleCheck': return $t`Двойной шах: ${R}, от которого можно только уйти королём.`;
    case 'disc': return k.check ? $t`Вскрытый шах: ${R} освобождает линию, и ${at(NOM, k.by)} даёт шах королю.` : pick(s, $t`Вскрытое нападение: ${R} освобождает дорогу, и ${at(NOM, k.by)} бьёт ${at(ACC, k.target)}.`, $t`${R} открывает линию ${DAT[k.by.type]}, под ударом ${at(NOM, k.target)}.`);
    case 'overload': return $t`Перегрузка: после ${R} ${at(NOM, k.defender)} вынужден${forcedEnd(k.defender.type)} защищать сразу ${list(ACC, k.targets)}.`;
    case 'pin': return pick(s, $t`Связка: после ${R} ${at(NOM, k.front)} не может отойти, ${behind(k.front.type)} ${NOM[k.back.type]}.`, $t`${R} связывает ${at(ACC, k.front)}: ${behind(k.front.type)} стоит ${NOM[k.back.type]}.`);
    case 'skewer': return pick(s, $t`Сквозной удар: ${R}, ${NOM[k.front.type]} уходит, и открывается ${at(NOM, k.back)}.`, $t`${R} бьёт насквозь: ${NOM[k.front.type]} отойдёт, а ${at(NOM, k.back)} останется под боем.`);
    case 'trap': return pick(s, $t`${R} ловит ${at(ACC, k.target)}: безопасных полей больше нет.`, $t`После ${R} ${at(DAT, k.target)} некуда уйти.`);
  }
}
function toldCause(c, m, x, s) {
  const R = fig(x.san), v = c.v;
  switch (c.kind) {
    case 'enprise': return pick(s, $t`${cap(NOM[v.type])} на ${v.square} сразу попадает под бой: ${R}.`, $t`На поле ${v.square} ${ACC[v.type]} просто забирают: ${R}.`, $t`Поле ${v.square} под контролем соперника, ${R} и ${GEN[v.type]} нет.`);
    case 'guard': return pick(s, $t`Ход снял защиту с ${GEN[v.type]} на ${v.square}, и соперник забирает: ${R}.`, $t`${cap(NOM[m.piece])} защищал${pastEnd(m.piece)} ${ACC[v.type]} на ${v.square}. Теперь защиты нет: ${R}.`);
    case 'opened': return pick(s, $t`Ход освободил линию, и ${NOM[x.piece]} с ${x.from} бьёт ${ACC[v.type]} на ${v.square}.`, $t`После хода открылась дорога ${DAT[x.piece]} на ${x.from}: ${R}.`);
    case 'ignored': return pick(s, $t`Соперник уже нападал на ${ACC[v.type]} на ${v.square}, а ход ничего с этим не делает: ${R}.`, $t`Угроза ${DAT[v.type]} на ${v.square} осталась без ответа, и следует ${R}.`, $t`${cap(NOM[v.type])} на ${v.square} под боем ещё с прошлого хода. Соперник забирает: ${R}.`);
    case 'loose': return pick(s, $t`${cap(NOM[v.type])} на ${v.square} без защиты, соперник забирает: ${R}.`, $t`${R}, и ${GEN[v.type]} нет: на ${v.square} никто не защищал.`);
    default: return pick(s, $t`Соперник бьёт ${ACC[v.type]} на ${v.square} ${INS[x.piece]}: такой размен ему выгоден.`, $t`${R}: размен на ${v.square} складывается в пользу соперника.`);
  }
}
// То же о собственном упущенном приёме.
function missedTold(k, s) {
  const R = k.san;
  switch (k.kind) {
    case 'fork': return pick(s, $t`Была вилка: ${R} нападает на ${list(ACC, k.targets)}.`, $t`${R} било сразу по двум целям: ${list(NOM, k.targets)}.`);
    case 'doubleCheck': return $t`Был двойной шах ${R}: королю пришлось бы отступать.`;
    case 'disc': return k.check ? $t`Был вскрытый шах: ${R} открывает шах от ${GEN[k.by.type]} на ${k.by.square}.` : $t`Было вскрытое нападение: ${R}, и ${at(NOM, k.by)} бьёт ${at(ACC, k.target)}.`;
    case 'overload': return $t`Была перегрузка: ${R} заставляло ${at(ACC, k.defender)} разрываться между ${list(INS, k.targets)}.`;
    case 'pin': return $t`Была связка: ${R}, и ${at(NOM, k.front)} не может уйти, ${behind(k.front.type)} ${NOM[k.back.type]}.`;
    case 'skewer': return $t`Был сквозной удар ${R}: ${NOM[k.front.type]} уходит, и падает ${at(NOM, k.back)}.`;
    case 'trap': return $t`${R} ловило ${at(ACC, k.target)}: уйти некуда.`;
  }
}

const HOME = { w: { n: ['b1', 'g1'], b: ['c1', 'f1'] }, b: { n: ['b8', 'g8'], b: ['c8', 'f8'] } };
const undeveloped = (ch, c) => ['n', 'b'].reduce((n, t) => n + HOME[c][t].filter(s => { const p = ch.get(s); return p?.type === t && p.color === c; }).length, 0);
const rights = (fen, c) => (fen.split(' ')[2].match(c === 'w' ? /[KQ]/g : /[kq]/g) || []).length;
function pawnFlaws(ch, c) {
  const n = Array(8).fill(0); for (const p of men(ch)) if (p.type === 'p' && p.color === c) n[file(p.square)]++;
  return { dbl: n.filter(x => x > 1).length, iso: n.filter((x, i) => x && !n[i - 1] && !n[i + 1]).length };
}
function isPassed(ch, sq, c) {
  const f = file(sq), r = rank(sq), up = c === 'w' ? 1 : -1;
  return !men(ch).some(p => p.type === 'p' && p.color !== c && Math.abs(file(p.square) - f) <= 1 && (rank(p.square) - r) * up > 0);
}
// Зачем нужен ход: короткая фраза в третьем лице.
export function idea(fen, uci, phase) {
  const was = new Chess(fen), ch = new Chess(fen);
  let m; try { m = ch.move(uciMove(uci)); } catch { return ''; }
  const me = m.color, foe = other(me), k = motif(fen, uci);
  if (m.san.startsWith('O-O')) return $t('прячет короля и вводит в игру ладью');
  if (m.captured && VAL[m.captured] >= 3 && gainOf(m) - see(ch, m.to) >= 2) return $t`забирает ${ACC[m.captured]} на ${m.to}${ch.inCheck() ? $t(' с шахом') : ''}`;
  if (k?.kind === 'mate') return $t('ставит мат');
  if (k) return { fork: () => $t`нападает сразу на ${list(ACC, k.targets)}`, doubleCheck: () => $t('объявляет двойной шах'), disc: () => k.check ? $t`вскрывает шах от ${GEN[k.by.type]} на ${k.by.square}` : $t`вскрывает нападение на ${at(ACC, k.target)}`, overload: () => $t`перегружает ${at(ACC, k.defender)}`, pin: () => $t`связывает ${at(ACC, k.front)}`, skewer: () => $t`бьёт насквозь по ${k.back.type === 'q' && !isUk ? $t('ферзю') : DAT[k.back.type]} на ${k.back.square}`, trap: () => $t`ловит ${at(ACC, k.target)}` }[k.kind]();
  if (m.captured && gainOf(m) - see(ch, m.to) >= 1) return $t`забирает ${ACC[m.captured]} на ${m.to}`;
  if (m.captured) return $t`разменивает ${ACC[m.captured]} на ${m.to}`;
  const hot = p => p.color === me && VAL[p.type] >= 3 && was.attackers(p.square, foe).some(a => VAL[was.get(a).type] < VAL[p.type]) || (p.color === me && VAL[p.type] >= 3 && was.attackers(p.square, foe).length && !was.attackers(p.square, me).length);
  if (m.piece !== 'p' && hot({ type: m.piece, color: me, square: m.from })) return $t`уводит ${ACC[m.piece]} из-под боя`;
  const saved = men(was).find(p => p.square !== m.from && hot(p) && !was.attackers(p.square, me).length && ch.attackers(p.square, me).length);
  if (saved) return $t`защищает ${at(ACC, saved)}`;
  if (ch.inCheck()) return $t('объявляет шах и забирает инициативу');
  const prey = men(ch).find(p => p.color === foe && VAL[p.type] >= 3 && ch.attackers(p.square, me).includes(m.to) && (VAL[p.type] > VAL[m.piece] || !ch.attackers(p.square, foe).length));
  if (prey) return $t`нападает на ${at(ACC, prey)}`;
  if (HOME[me][m.piece]?.includes(m.from)) return $t`развивает ${ACC[m.piece]}`;
  if (m.piece === 'p' && isPassed(ch, m.to, me) && (phase === 2 || (me === 'w' ? rank(m.to) >= 4 : rank(m.to) <= 3))) return $t('двигает проходную пешку');
  if (m.piece === 'p' && /^[cdef][45]$/.test(m.to) && phase < 2) return $t('борется за центр');
  if (m.piece === 'r' && !men(ch).some(p => p.type === 'p' && p.color === me && p.square[0] === m.to[0])) return $t`ставит ладью на открытую линию ${m.to[0]}`;
  if (m.piece === 'k' && phase === 2) return $t('вводит в игру короля');
  return '';
}
// Причина позиционной ошибки, если её видно по самому ходу.
function quietReason(mvs, i, phase, bestUci, s) {
  const m = mvs[i], me = m.color, was = new Chess(m.before), ch = new Chess(m.after), und = undeveloped(was, me), k = men(ch).find(p => p.type === 'k' && p.color === me);
  const queens = men(ch).some(p => p.type === 'q' && p.color !== me);
  if (phase < 2 && queens && rights(m.before, me) && !rights(m.after, me) && !m.san.startsWith('O-O')) return pick(s, $t('Король теряет право на рокировку и застревает в центре.'), $t('После этого хода рокировки уже не будет, а король остаётся на открытом месте.'));
  if (m.piece === 'q' && i < 18 && und >= 3 && !m.captured) return pick(s, $t('Ферзь выходит слишком рано: его будут гонять, пока остальные фигуры стоят дома.'), $t`Ферзь в бою, а лёгкие фигуры ещё дома: не развиты ${und}.`);
  if (i < 22 && 'nb'.includes(m.piece) && und >= 2 && !m.captured && mvs.slice(0, i).some(x => x.color === me && x.to === m.from)) return pick(s, $t`${cap(NOM[m.piece])} ходит второй раз, а ${und} лёгкие фигуры ещё не вышли.`, $t('Время уходит на одну и ту же фигуру, соперник тем временем развивается.'));
  if (m.piece === 'p' && phase < 2 && queens && Math.abs(file(k.square) - file(m.from)) <= 1 && [0, 7].includes(rank(k.square)) && !/[de]/.test(k.square[0])) return pick(s, $t('Сдвинута пешка перед своим королём, укрытие стало слабее.'), $t('Ход открывает поля рядом со своим королём.'));
  if (m.piece === 'p') { const a = pawnFlaws(was, me), b = pawnFlaws(ch, me); if (b.dbl > a.dbl) return $t('Пешки сдваиваются и теряют подвижность.'); if (b.iso > a.iso) return $t('Остаётся изолированная пешка, её придётся защищать фигурами.'); }
  if (m.piece === 'p' && 'ah'.includes(m.from[0]) && i < 20 && und >= 3) return pick(s, $t`Крайняя пешка подождёт: не развиты ещё ${und} лёгкие фигуры.`, $t('Ход крайней пешкой в дебюте отдаёт темп.'));
  if (m.piece === 'n' && 'ah'.includes(m.to[0]) && !m.captured) return pick(s, $t('Конь уходит на край доски, где у него вдвое меньше полей.'), $t('На краю доски конь почти ничего не контролирует.'));
  if (phase === 2 && was.get(bestUci.slice(0, 2))?.type === 'k' && m.piece !== 'k') return $t('В эндшпиле король — боевая фигура, и сейчас его ход важнее.');
  return '';
}

// Стратегическая причина словами. Привязана к линиям Stockfish: см. strategy.js.
function strategic(m, line, best, phase, B, s, loss) {
  let r; try { r = stratReason({ fen: m.before, played: m.lan, line, best, phase, loss }); } catch { return null; }
  const moves = n => plural(n, $t('безопасный ход'), $t('безопасных хода'), $t('безопасных ходов'));
  if (!r) return null;
  const P = { iso: $t`Пешка на ${r.square} становится изолированной: защищать её придётся фигурами, а соперник получит поле перед ней.`,
    dbl: $t`Пешки сдваиваются на линии ${r.square?.[0]}: они хуже защищают друг друга и поля вокруг.`,
    back: $t`Пешка на ${r.square} остаётся отсталой: поле перед ней бьёт пешка соперника, и двигать её некуда.` };
  const text = {
    outpost: r.piece ? $t`На поле ${r.square} уже стоит ${NOM[r.piece]} соперника, и прогнать его пешкой больше нельзя: это его опорный пункт надолго.`
      : r.knight ? pick(s, $t`Поле ${r.square} больше никогда не атаковать пешкой: у соперника появляется опорный пункт для коня.`, $t`Ход отдаёт поле ${r.square}: своей пешкой его уже не прогнать, и туда встанет фигура соперника.`)
      : $t`Ход отдаёт поле ${r.square}: своей пешкой его уже не прогнать, и туда встанет фигура соперника.`,
    pair: $t('Ты отдаёшь слоновую пару: в открытой игре два слона соперника будут сильнее твоих коня и слона.'),
    passer: $t`У соперника появляется проходная пешка на ${r.square}: её придётся держать до конца партии.`,
    weak: P[r.pawn],
    king: pick(s, $t('Король теряет пешечное укрытие, и фигуры соперника получают к нему подходы.'), $t('Укрытие короля слабеет: соперник быстрее подтянет фигуры к нему.')),
    passive: $t`Фигуры становятся пассивными: по линии Stockfish у них ${moves(r.a)}, а после ${B} было бы ${r.b}.`,
    active: $t`Ход оживляет фигуры соперника: у них ${moves(r.a)}, а после ${B} было бы ${r.b}.`,
  }[r.kind];
  return text ? { text, kind: r.kind, fenBest: r.fenBest } : null;
}

export const THEMES = {
  hung:    { name: $t('Подставленные фигуры'), tips: [$t('Перед каждым ходом задавай один вопрос: «Что соперник сможет взять после этого хода?»'), $t('Поставил фигуру — посмотри на неё глазами соперника: кто её бьёт и кто защищает.'), $t('Считай защитников и нападающих на поле, куда идёшь. Защитников должно быть не меньше.')] },
  guard:   { name: $t('Снятая защита'), tips: [$t('Прежде чем увести фигуру, проверь, что она сейчас защищает.'), $t('Если фигура держит сразу две цели, она перегружена: уводить её опаснее всего, сначала разгрузи.')] },
  ignored: { name: $t('Незамеченная угроза'), tips: [$t('После хода соперника спроси себя: «Зачем он так пошёл?» Чаще всего это угроза.'), $t('Начинай обдумывание не со своего плана, а с того, что грозит прямо сейчас.')] },
  fork:    { name: $t('Пропущенные вилки'), tips: [$t('Смотри, какие поля доступны коню соперника за один прыжок, особенно рядом с королём и ферзём.'), $t('Две незащищённые фигуры — приглашение к вилке. Держи их под защитой.'), $t('Король и ферзь на полях одного цвета — любимая цель коня.')] },
  pin:     { name: $t('Связки и сквозные удары'), tips: [$t('Не ставь ценную фигуру на одну линию с королём или ферзём, если там может появиться слон или ладья.'), $t('Связанная фигура не защитник: проверяй, что она на самом деле может ходить.')] },
  disc:    { name: $t('Вскрытые нападения'), tips: [$t('Если между дальнобойной фигурой соперника и твоей стоит только одна его фигура, жди вскрытия.'), $t('Особенно опасны вскрытые шахи: уведи короля с линии заранее.')] },
  trap:    { name: $t('Пойманные фигуры'), tips: [$t('Прежде чем идти фигурой вглубь чужого лагеря, найди ей путь назад.'), $t('Слон и ферзь у края доски попадаются чаще всего: следи за пешками, которые отрезают выход.')] },
  allowed: { name: $t('Пропущенная тактика соперника'), tips: [$t('Смотри форсированные ответы соперника: шахи, взятия, угрозы — именно в таком порядке.'), $t('Считай хотя бы на два хода вперёд, когда на доске есть взятия.')] },
  mateIn:  { name: $t('Пропущенный мат своему королю'), tips: [$t('Когда рядом с королём появляются фигуры соперника, сначала считай его шахи.'), $t('Не оставляй короля без защитников: хотя бы одна фигура должна быть рядом.')] },
  back:    { name: $t('Слабая последняя горизонталь'), tips: [$t('Сделай форточку: ход h3 или g3 часто спасает от мата по последней горизонтали.'), $t('Прежде чем увести ладью с последней горизонтали, проверь, не даст ли соперник там мат.')] },
  mateOut: { name: $t('Незамеченный мат сопернику'), tips: [$t('Если король соперника открыт, перебери все шахи до конца, даже с жертвой.'), $t('Реши десяток матов в 2 хода перед игрой: глаз быстро привыкает к рисунку.')] },
  missed:  { name: $t('Упущенный выигрыш материала'), tips: [$t('После каждого хода соперника ищи, что он оставил без защиты.'), $t('Проверяй все свои взятия и шахи, даже странные: половина тактики начинается с них.')] },
  opening: { name: $t('Ошибки в дебюте'), tips: [$t('Развивай лёгкие фигуры, борись за центр и рокируй до 10-го хода.'), $t('Не ходи одной фигурой дважды, пока остальные стоят дома.'), $t('Ферзь в дебюте подождёт: сначала кони и слоны.')] },
  endgame: { name: $t('Ошибки в эндшпиле'), tips: [$t('Активируй короля и создавай проходную.'), $t('Ладья сильнее всего позади проходной пешки, и своей, и чужой.'), $t('Начни с пешечных и ладейных окончаний: они встречаются чаще всего.')] },
  plan:    { name: $t('Позиционные ошибки'), tips: [$t('Если тактики нет, найди свою худшую фигуру и улучши её.'), $t('Не двигай пешки перед своим королём без нужды.'), $t('Перед разменом спроси себя, чья фигура сильнее: твоя или его.')] },
};
export const tip = (k, seed = 0) => { const t = THEMES[k].tips; return t[seed % t.length]; };

const KIND_THEME = { fork: 'fork', doubleCheck: 'disc', disc: 'disc', pin: 'pin', skewer: 'pin', trap: 'trap', overload: 'guard' };
const CAUSE_THEME = { enprise: 'hung', loose: 'hung', cheap: 'hung', opened: 'guard', guard: 'guard', ignored: 'ignored' };

// Полное объяснение ошибки. o: mvs, i, phase, line — наказание, best — лучшая линия, down/up — материал, mateFor, mateHad, wa, wb.
// lostLine/wonLine — те же линии словами до последнего взятия, lostPawn/wonPawn — речь только о пешках.
export function why(o) {
  const { mvs, i, phase, line, best, down, up, mateFor, mateHad, wa, wb, drawn, lostLine = '', wonLine = '', lostPawn, wonPawn } = o;
  const m = mvs[i], s = i + m.san.length * 3 + m.to.charCodeAt(0), sans = (fen, pv, n) => { const ch = new Chess(fen), a = []; for (const u of pv.slice(0, n)) { try { a.push(ch.move(uciMove(u))); } catch { break; } } return a; };
  const bm = sans(m.before, best, 1)[0], B = bm ? fig(bm.san) : '', id = bm ? idea(m.before, best[0], phase) : '';
  const better = B ? pick(s, $t`Сильнее ${B}`, $t`Лучше ${B}`, $t`Стоило сыграть ${B}`) + (id ? `: ${id}.` : '.') : '';
  if (drawn) return { theme: phase === 2 ? 'endgame' : 'plan', text: $t`Партия сразу заканчивается вничью. ${B} сохраняло перевес.` };
  if (mateFor) {
    const pv = sans(m.after, line, mateFor * 2 + 1), last = pv.at(-1), end = last?.san.endsWith('#') ? motif(last.before, last.lan) : null;
    const p = end?.pattern === 'back' ? $t(' Король заперт своими пешками на последней горизонтали.') : end?.pattern === 'smother' ? $t(' Спёртый мат: король заперт собственными фигурами.') : '';
    const start = pv[0] ? fig(pv[0].san) : '';
    return { theme: end?.pattern === 'back' ? 'back' : 'mateIn', text: (mateFor === 1 ? pick(s, $t`Подставляет короля: ${start} и мат.`, $t`Соперник ставит мат в один ход: ${start}.`) : pick(s, $t`Допускает мат в ${mateFor}, начиная с ${start}.`, $t`Король не спасается: ${start} и мат в ${mateFor}.`)) + p + ' ' + better };
  }
  if (mateHad) return { theme: 'mateOut', text: pick(s, $t`Здесь был мат в ${mateHad}: всё начиналось с ${B}.`, $t`Соперника можно было заматовать в ${mateHad}, первый ход ${B}.`) };
  if (down <= -1 && down < up - .5) {
    const pun = sans(m.after, line, 5), price = down <= -2 ? $t` Соперник выигрывает ${material(-down)}.` : '';
    for (let j = 0; j < pun.length; j += 2) {
      const x = pun[j], then = j ? $t`Соперник отвечает ${fig(pun[0].san)}, затем решает ${fig(x.san)}. ` : '';
      if (x.captured && VAL[x.captured] >= 3 && !(j === 0 && x.to === m.to && VAL[m.captured || 'k'] >= VAL[m.piece])) {
        if (j) break; // материал отдан раньше, чем нашёлся приём
        const c = cause(m, x); return { theme: CAUSE_THEME[c.kind], text: `${toldCause(c, m, x, s)} ${better}` };
      }
      const k = motif(x.before, x.lan);
      if (k && KIND_THEME[k.kind]) return { theme: KIND_THEME[k.kind], text: `${then}${told(k, s)}${price} ${better}` };
    }
    if (down <= -2) return { theme: 'allowed', text: (lostLine ? pick(s, $t`Соперник в ходе размена выигрывает ${material(-down)}: ${lostLine}.`, $t`Размены складываются плохо, теряется материал: ${lostLine}.`)
      : pick(s, $t`Соперник отвечает ${fig(pun[0]?.san || '')} и в ходе размена выигрывает ${material(-down)}.`, $t`После ${fig(pun[0]?.san || '')} размены складываются плохо: теряется материал.`)) + ' ' + better };
    // Пешка: если её берут сразу, хватит обычной фразы про ответ соперника, иначе показываем, где она теряется.
    if (lostLine && !(pun[0]?.captured === 'p' && gainOf(pun[0]) === -down - gainOf(m))) return { theme: 'allowed', text: `${lostPawn ? $t`Ход теряет пешку: ${lostLine}.` : $t`Ход теряет материал: ${lostLine}.`} ${better}` };
  }
  const prev = mvs[i - 1], retake = bm?.captured && prev?.captured && prev.to === bm.to && !(m.captured && m.to === prev.to);
  if (retake && up >= 1 && up > down + .5) return { theme: 'missed', text: $t`Соперник только что взял на ${bm.to}, и нужно было забрать в ответ: ${B}.` };
  if (up >= 2 && up > down + 1 && bm) {
    const k = motif(m.before, best[0]), told = k && KIND_THEME[k.kind] ? missedTold(k, s)
      : bm.captured && VAL[bm.captured] >= 3 ? pick(s, $t`${cap(NOM[bm.captured])} на ${bm.to} висит: ${B} забирает.`, $t`Соперник оставил ${ACC[bm.captured]} на ${bm.to}, и ${B} выигрывало материал.`)
      : wonLine ? $t`${B} начинало выигрыш материала: ${wonLine}.` : $t`${B} начинало выигрыш материала.`;
    return { theme: 'missed', text: $t`${told} Можно было выиграть ${material(up)}.` };
  }
  if (up >= 1 && up > down + .5 && bm && wonLine) return { theme: 'missed', text: wonPawn ? $t`Была возможность выиграть пешку: ${wonLine}.` : $t`Была возможность выиграть материал: ${wonLine}.` };
  const q = bm ? quietReason(mvs, i, phase, best[0], s) : '', st = !q && bm ? strategic(m, line, best, phase, B, s, wa - wb) : null, reply = line[0] && sans(m.after, line, 1)[0], plan = reply ? idea(m.after, line[0], phase) : '';
  const R = reply && fig(reply.san), pct = $t`Шансы на победу: было ${Math.round(wa)}%, стало ${Math.round(wb)}%.`;
  const soft = plan ? pick(s, $t`Теперь у соперника сильный ход ${R}: ${plan}. ${pct}`, $t`Ход позволяет ${R}: соперник ${plan}. ${pct}`) : R ? $t`Сильный ответ соперника: ${R}. ${pct}` : pct;
  if (st) return { theme: phase === 2 ? 'endgame' : 'plan', text: `${st.text} ${pct} ${better}`, strat: st.kind, fenBest: st.fenBest };
  return { theme: phase === 0 ? 'opening' : phase === 2 ? 'endgame' : 'plan', text: `${q || soft} ${better}` };
}
