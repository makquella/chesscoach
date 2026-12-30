// «Зал расчёта» (Calculation Gym): 3 режима против слепых точек обычных пазлов.
// 1. «Зачем он так пошёл?» — сначала покажи угрозу соперника.
// 2. «Есть тактика или спокойный ход?» — 50% реальных тактик, 50% спокойных позиций.
// 3. «Считай в уме» — вся ветка на замороженной доске, проверка в конце.
import { Chess } from './lib/chess.js';
import * as C from './core.js';
import * as T from './tactics.js';
import { $t } from './i18n.js';

// Меняет очередь хода в FEN и сбрасывает en passant. Если позиция становится нелегальной — возвращает null.
export function flipTurn(fen) {
  const parts = String(fen || '').trim().split(/\s+/);
  if (parts.length < 2 || !/^[wb]$/.test(parts[1])) return null;
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  if (parts.length >= 4) parts[3] = '-';
  while (parts.length < 6) parts.push(parts.length === 2 ? '-' : parts.length === 3 ? '-' : parts.length === 4 ? '0' : '1');
  const next = parts.join(' ');
  try {
    const ch = new Chess(next);
    // Проверяем, что после смены очереди сторона без хода не остаётся под шахом.
    const them = ch.turn() === 'w' ? 'b' : 'w';
    const sq = ch.board().flat().find(p => p && p.type === 'k' && p.color === them)?.square;
    if (sq && ch.attackers(sq, ch.turn()).length > 0) return null;
    return next;
  } catch { return null; }
}

// 10 проверенных спокойных позиций (форсированного удара нет — нужна профилактика или развитие).
export const QUIET_FALLBACK = [
  'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 5',
  'rnbqk2r/ppp1ppbp/3p1np1/8/2PPP3/2N5/PP3PPP/R1BQKBNR w KQkq - 0 5',
  'rnbqkb1r/pp1p1ppp/4pn2/2p5/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 0 4',
  'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N1PN2/PP2BPPP/R1BQ1RK1 w - - 4 8',
  'rnbqk2r/pp2bppp/4pn2/2pp4/2PP4/5NP1/PP2PPBP/RNBQK2R w KQkq - 0 6',
  'r1bqk2r/pp1pbppp/2n1pn2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 2 7',
  'r2qk2r/ppp1bppp/2n1bn2/3pp3/4P3/2NP1N2/PPP1BPPP/R1BQ1RK1 w kq - 2 7',
  'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 b - - 0 7',
];

// Извлекает спокойные позиции из разобранных партий: без взятия/шаха в лучшем ходе и малым разрывом между 1-м и 2-м ходом.
export function quietPositions(games) {
  const out = [];
  for (const g of games || []) {
    if (!g.an?.ev?.length) continue;
    const mvs = C.replay(g);
    for (let i = 4; i < Math.min(mvs.length, 40); i++) {
      const e = g.an.ev[i], l0 = e?.lines?.[0], l1 = e?.lines?.[1];
      if (!l0?.pv?.[0] || !l1?.pv?.[0]) continue;
      const side = mvs[i].color;
      const w0 = C.winFor(l0, side), w1 = C.winFor(l1, side);
      if (w0 < 35 || w0 > 75 || w0 - w1 >= 8) continue;
      try {
        const ch = new Chess(mvs[i].before);
        const bm = ch.move(C.uciMove(l0.pv[0]));
        if (bm.captured || /[+#]/.test(bm.san)) continue;
        out.push(mvs[i].before);
      } catch { /* пропускаем битую линию */ }
      if (out.length >= 30) return out;
    }
  }
  return [...out, ...QUIET_FALLBACK];
}

// Проверяет введённую вслепую ветку по решению задачи (с учётом альтернативного мата на последнем ходе).
export function checkBlindLine(expectedMoves, userMoves, startFen) {
  for (let i = 0; i < expectedMoves.length; i++) {
    const u = userMoves[i];
    if (!u) return { ok: false, wrongAt: i };
    if (u === expectedMoves[i]) continue;
    if (startFen && i === expectedMoves.length - 1) {
      try {
        const ch = new Chess(startFen);
        for (let j = 0; j < i; j++) ch.move(C.uciMove(expectedMoves[j]));
        const m = ch.move(C.uciMove(u));
        if (m && ch.isCheckmate()) return { ok: true, wrongAt: -1 };
      } catch { /* нелегальный ход */ }
    }
    return { ok: false, wrongAt: i };
  }
  return { ok: true, wrongAt: -1 };
}

let D = null;
let S = null;
export function init(deps) { D = deps; }
export function stop() { S = null; }
const $ = s => D.main.querySelector(s);
const rnd = a => a[Math.floor(Math.random() * a.length)];
const live = s => S === s && D.view() === 'train';

function shell(title) {
  D.main.scrollTop = 0;
  D.main.innerHTML = $t`<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${D.ico('prev')}Тактика</button><span class="sp"></span><span>${D.esc(title)}</span></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task" id="task"></div>
  <div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => { stop(); D.go('train'); };
}

function pickPuzzle(minLen = 3, maxLen = 7) {
  const list = T.all().filter(p => p.mv.length >= minLen && p.mv.length <= maxLen);
  const aim = D.rating();
  const near = list.filter(p => Math.abs(p.r - aim) <= 250);
  return rnd(near.length ? near : list.length ? list : T.all());
}

// ---------- 1. «Зачем он так пошёл?» (Threat Detection) ----------
export function openThreat() {
  stop();
  const s = S = { mode: 'threat', stage: 'findThreat', p: pickPuzzle(3, 5), ch: null, me: 'w', threat: null };
  shell($t('Зачем он так пошёл?'));
  s.cg = D.makeBoard($('#board'), (a, b) => threatMove(s, a, b));
  nextThreat(s);
}

async function nextThreat(s) {
  if (!live(s)) return;
  s.p = pickPuzzle(3, 5);
  s.ch = new Chess(s.p.fen);
  const foeMove = s.ch.move(C.uciMove(s.p.mv[0]));
  s.me = s.ch.turn();
  s.stage = 'loading';
  const flipped = flipTurn(s.ch.fen());
  if (!flipped) return nextThreat(s);
  D.setBoard(s.cg, s.ch.fen(), { last: foeMove.lan, orient: D.col(s.me), movable: false, shapes: [D.arrow(foeMove.lan, 'foe')] });
  D.slab({ big: D.rich(C.fig(foeMove.san)), label: $t('Ищу угрозу соперника…') });
  $('#task').innerHTML = $t`<div class="row"><b>${D.cs(s.me)} За кого: ${s.me === 'w' ? $t('белые') : $t('чёрные')}</b></div>`;
  $('#acts').innerHTML = '';
  const r = await D.engine.search({ pos: 'fen ' + flipped, turn: foeMove.color, movetime: 250, multipv: 1, live: true }).promise;
  if (!live(s)) return;
  const bestThreat = r?.[0]?.pv?.[0];
  if (!bestThreat) return nextThreat(s);
  s.flipped = flipped; s.threat = bestThreat; s.stage = 'findThreat';
  D.slab({ inv: true, big: '?', label: $t('Чем грозит соперник?'), text: $t('<p>Сделай ход <b>за соперника</b>, чтобы показать, что он собирается сделать, если ты пропустишь ход.</p>') });
  const tCh = new Chess(flipped);
  D.setBoard(s.cg, flipped, { last: foeMove.lan, orient: D.col(s.me), movable: true, shapes: [D.arrow(foeMove.lan, 'foe')] });
  s.cg.set({ turnColor: D.col(tCh.turn()), movable: { color: D.col(tCh.turn()) } });
  $('#acts').innerHTML = $t('<button id="tshow">Показать угрозу</button>');
  $('#tshow').onclick = () => showThreatDone(s, false);
}

async function threatMove(s, from, to) {
  if (!live(s)) return;
  if (s.stage === 'findThreat') {
    const u = await D.promoIfNeeded(s.flipped, from, to);
    if (!live(s) || !u) return D.setBoard(s.cg, s.flipped, { orient: D.col(s.me) });
    showThreatDone(s, u.lan === s.threat);
  }
}

function showThreatDone(s, ok) {
  const thCh = new Chess(s.flipped);
  const thM = thCh.move(C.uciMove(s.threat));
  D.setBoard(s.cg, s.ch.fen(), { orient: D.col(s.me), movable: false, shapes: [D.arrow(s.threat, 'foe')] });
  D.slab({ cls: ok ? 'win' : 'inaccuracy', big: D.rich(C.fig(thM.san)), label: ok ? $t('Точно! Ты увидел угрозу') : $t('Вот главная угроза'), text: $t`<p>Если пропустить ход, соперник сыграет ${D.rich(C.fig(thM.san))}.</p>` });
  $('#acts').innerHTML = $t('<button class="pri" id="tnx">Следующая позиция</button>');
  $('#tnx').onclick = () => nextThreat(s);
}

// ---------- 2. «Есть тактика или спокойный ход?» (Real-Game Filter) ----------
export function openFilter() {
  stop();
  const s = S = { mode: 'filter', isTactic: false, p: null, fen: '', me: 'w', stage: 'choose', ch: null };
  shell($t('Тактика или спокойный ход?'));
  s.cg = D.makeBoard($('#board'), (a, b) => filterMove(s, a, b));
  nextFilter(s);
}

function nextFilter(s) {
  if (!live(s)) return;
  s.isTactic = Math.random() < 0.5;
  if (s.isTactic) {
    s.p = pickPuzzle(3, 5);
    const ch = new Chess(s.p.fen);
    const foe = ch.move(C.uciMove(s.p.mv[0]));
    s.fen = ch.fen(); s.ch = ch; s.last = foe.lan;
  } else {
    s.p = null;
    s.fen = rnd(quietPositions(D.db().games));
    s.ch = new Chess(s.fen); s.last = null;
  }
  s.me = s.ch.turn(); s.stage = 'choose';
  D.setBoard(s.cg, s.fen, { last: s.last, orient: D.col(s.me), movable: false });
  D.slab({ inv: true, big: '?', label: $t('Оцени позицию'), text: $t('<p>Здесь есть форсированная тактика или нужно сделать спокойный надёжный ход?</p>') });
  $('#task').innerHTML = $t`<div class="row"><b>${D.cs(s.me)} Ход ${s.me === 'w' ? $t('белых') : $t('чёрных')}</b></div>`;
  $('#acts').innerHTML = $t('<button class="pri" id="ftac">Есть тактика</button><button id="fcalm">Спокойная позиция</button>');
  $('#ftac').onclick = () => chooseFilter(s, true);
  $('#fcalm').onclick = () => chooseFilter(s, false);
}

function chooseFilter(s, pickedTactic) {
  const right = pickedTactic === s.isTactic;
  s.stage = 'move';
  D.setBoard(s.cg, s.fen, { last: s.last, orient: D.col(s.me), movable: true });
  D.slab({
    cls: right ? 'win' : 'mistake',
    big: right ? $t('Верно') : $t('Мимо'),
    label: s.isTactic ? $t('Здесь есть тактика!') : $t('Здесь спокойная позиция'),
    text: `<p>${s.isTactic ? $t('Найди выигрывающий удар на доске.') : $t('Сделай надёжный развивающий или профилактический ход.')}</p>`,
  });
  $('#acts').innerHTML = $t('<button id="fskip">Пропустить</button>');
  $('#fskip').onclick = () => nextFilter(s);
}

async function filterMove(s, from, to) {
  if (!live(s) || s.stage !== 'move') return;
  const u = await D.promoIfNeeded(s.fen, from, to);
  if (!live(s) || !u) return D.setBoard(s.cg, s.fen, { last: s.last, orient: D.col(s.me) });
  if (s.isTactic) {
    const ok = u.lan === s.p.mv[1] || u.san.endsWith('#');
    D.setBoard(s.cg, u.after, { last: u.lan, orient: D.col(s.me), movable: false, shapes: [D.arrow(s.p.mv[1], 'best')] });
    D.slab({ cls: ok ? 'win' : 'mistake', big: D.rich(C.fig(u.san)), label: ok ? $t('Нашёл тактику!') : $t('Сильнее был другой удар') });
  } else {
    D.slab({ big: D.rich(C.fig(u.san)), label: $t('Проверяю ход…') });
    const r0 = await D.engine.search({ pos: 'fen ' + s.fen, turn: s.me, movetime: 250, multipv: 1, live: true }).promise;
    const ch1 = new Chess(u.after);
    const r1 = await D.engine.search({ pos: 'fen ' + u.after, turn: ch1.turn(), movetime: 250, multipv: 1, live: true }).promise;
    if (!live(s)) return;
    const loss = r0?.[0] && r1?.[0] ? Math.max(0, C.winFor(r0[0], s.me) - C.winFor(r1[0], s.me)) : 0;
    const ok = loss < 6;
    D.setBoard(s.cg, u.after, { last: u.lan, orient: D.col(s.me), movable: false });
    D.slab({ cls: ok ? 'win' : 'inaccuracy', big: D.rich(C.fig(u.san)), label: ok ? $t('Надёжный ход!') : $t`Потеря ${Math.round(loss)}% шансов` });
  }
  $('#acts').innerHTML = $t('<button class="pri" id="fnx">Следующая</button>');
  $('#fnx').onclick = () => nextFilter(s);
}

// ---------- 3. «Считай в уме» (Blind Calculation) ----------
export function openBlind() {
  stop();
  const s = S = { mode: 'blind', p: null, startFen: '', me: 'w', entered: [], orig: null };
  shell($t('Считай в уме'));
  s.cg = D.makeBoard($('#board'), () => {});
  $('#board').onclick = e => blindClick(s, e);
  nextBlind(s);
}

function nextBlind(s) {
  if (!live(s)) return;
  s.p = pickPuzzle(3, 5);
  const ch = new Chess(s.p.fen);
  const foe = ch.move(C.uciMove(s.p.mv[0]));
  s.startFen = ch.fen(); s.me = ch.turn(); s.entered = []; s.orig = null;
  D.setBoard(s.cg, s.startFen, { last: foe.lan, orient: D.col(s.me), movable: false });
  drawBlind(s);
}

function sqFromEvent(s, e) {
  const wrap = $('#board'); if (!wrap) return null;
  const r = wrap.getBoundingClientRect();
  const fx = Math.floor((e.clientX - r.left) / (r.width / 8));
  const ry = Math.floor((e.clientY - r.top) / (r.height / 8));
  if (fx < 0 || fx > 7 || ry < 0 || ry > 7) return null;
  const file = s.me === 'w' ? 'abcdefgh'[fx] : 'hgfedcba'[fx];
  const rank = s.me === 'w' ? String(8 - ry) : String(ry + 1);
  return file + rank;
}

function blindClick(s, e) {
  if (!live(s) || s.done) return;
  const sq = sqFromEvent(s, e); if (!sq) return;
  if (!s.orig) { s.orig = sq; drawBlind(s); return; }
  if (s.orig === sq) { s.orig = null; drawBlind(s); return; }
  const uci = s.orig + sq;
  s.orig = null;
  if (s.entered.length < s.p.mv.length - 1) s.entered.push(uci);
  drawBlind(s);
}

function drawBlind(s) {
  const needLen = s.p.mv.length - 1;
  const shapes = s.entered.map((u, i) => D.arrow(u, i % 2 === 0 ? 'best' : 'foe'));
  if (s.orig) shapes.push({ orig: s.orig, brush: 'live' });
  s.cg.setAutoShapes(shapes);
  const lineTxt = s.entered.map((u, i) => `<span class="${i % 2 ? 'foe' : ''}">${i + 1}. ${u}</span>`).join(' ');
  D.slab({ inv: true, big: `${s.entered.length}/${needLen}`, label: $t('Посчитай всю ветку в уме'), text: $t`<p>Фигуры не двигаются. Кликай поля <b>откуда → куда</b> по очереди (твой ход, ответ соперника, добивание).</p>` });
  $('#task').innerHTML = `<div class="blind-line">${lineTxt || $t('<span class="mut">Пока ни одного хода</span>')}</div>`;
  $('#acts').innerHTML = $t`<button id="bundo" ${s.entered.length ? '' : 'disabled'}>Стереть последний</button><button class="pri" id="bchk" ${s.entered.length >= needLen ? '' : 'disabled'}>Проверить расчёт</button>`;
  $('#bundo').onclick = () => { s.entered.pop(); drawBlind(s); };
  $('#bchk').onclick = () => verifyBlind(s);
}

async function verifyBlind(s) {
  const exp = s.p.mv.slice(1);
  const res = checkBlindLine(exp, s.entered, s.startFen);
  s.done = true;
  D.slab({
    cls: res.ok ? 'win' : 'mistake',
    big: res.ok ? $t('Точно!') : $t`Ошибка на ${res.wrongAt + 1}-м`,
    label: res.ok ? $t('Вся ветка рассчитана верно') : $t('Смотри правильную ветку на доске'),
    text: $t`<p>Решение: ${D.rich(C.numbered(s.startFen, C.pvSans(s.startFen, exp, 8)))}</p>`,
  });
  const ch = new Chess(s.startFen);
  for (const u of exp) {
    try { const m = ch.move(C.uciMove(u)); D.setBoard(s.cg, ch.fen(), { last: m.lan, orient: D.col(s.me), movable: false }); } catch { break; }
    await D.sleep(550); if (!live(s)) return;
  }
  $('#acts').innerHTML = $t('<button class="pri" id="bnx">Следующая задача</button>');
  $('#bnx').onclick = () => { s.done = false; nextBlind(s); };
}
