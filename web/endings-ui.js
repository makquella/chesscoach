// Тренажёр эндшпилей: учебные позиции (сверенные с Syzygy) и упущенные концовки из своих партий.
import { Chess } from './lib/chess.js';
import { Chessground } from './lib/chessground.min.js';
import * as C from './core.js';
import { ENDGAMES, GROUPS } from './endgames.js';
import { $t } from './i18n.js';

// Границы проверены по точным таблицам: выигранные позиции Stockfish оценивает выше 70%, проигранные ниже 15%.
const LOST = 26, WON = 62;
let D = null;
let eg = null; // эндшпиль, который сейчас разыгрывается
let cg = null;

export function init(deps) { D = deps; }
export function reset() { eg = null; cg = null; }

// Концовки из своих партий: ученик ходил в выигранной или ровной позиции и упустил её.
export function ownEndings() {
  const out = [];
  for (const g of D.db().games) {
    if (out.length === 12) break;
    if (!g.an || !g.hero) continue;
    const black = g.start.split(' ')[1] === 'b'; let b = null;
    g.an.notes.forEach((n, i) => {
      if (n.ph !== 2 || n.loss < 10 || ((i % 2 === 0) !== black ? 'w' : 'b') !== g.hero) return;
      const w = C.winFor(g.an.ev[i], g.hero), after = C.winFor(g.an.ev[i + 1], g.hero);
      const goal = w >= 80 ? 'win' : w >= 40 && w < 65 && after < LOST ? 'draw' : null;
      if (goal && (!b || n.loss > b.loss)) b = { id: g.id + ':' + i, own: true, g, i, goal, loss: n.loss, name: `${g.white} – ${g.black}`,
        // Ход берём из партии, только когда текст понадобился: список строится при каждой смене экрана.
        get how() { return $t`В партии после ${C.fig(C.replay(g)[i].san)} шансы на победу упали с ${Math.round(w)}% до ${Math.round(after)}%. Доиграй эту позицию лучше.`; } };
    });
    if (b) out.push(b);
  }
  return out;
}

// «Дожми перевес»: позиции любой фазы, где у игрока было >= 85% шансов, но партия не выиграна.
export function conversionPositions(games) {
  const out = [];
  for (const g of games || []) {
    if (out.length === 12) break;
    if (!g.an || !g.hero || g.result === '*') continue;
    const won = (g.result === '1-0' && g.hero === 'w') || (g.result === '0-1' && g.hero === 'b');
    if (won) continue;
    const black = g.start.split(' ')[1] === 'b';
    let peak = -1, peakW = 0;
    for (let i = 0; i < g.moves.length; i++) {
      if (((i % 2 === 0) !== black ? 'w' : 'b') !== g.hero) continue;
      const w = C.winFor(g.an.ev[i], g.hero);
      if (w >= 85 && w > peakW) { peak = i; peakW = w; }
    }
    if (peak >= 0) {
      out.push({
        id: g.id + ':' + peak, own: true, conv: true, g, i: peak, goal: 'win',
        loss: g.an.notes[peak]?.loss || 0,
        name: `${g.white} – ${g.black}`,
        how: $t`У тебя здесь было ${Math.round(peakW)}% шансов на победу, но партия не закончилась выигрышем. Дожми перевес спокойно.`,
      });
    }
  }
  return out;
}

export const egKey = p => (p.conv ? 'cv:' : 'eg:') + p.id;
export const egFen = p => p.own ? C.replay(p.g)[p.i].before : p.fen;
export const endings = () => [...ownEndings(), ...ENDGAMES];
export const dueEndings = () => [...conversionPositions(D.db().games), ...endings()].filter(p => D.srsState(egKey(p)) === 'due').sort((a, b) => D.db().srs[egKey(a)].due - D.db().srs[egKey(b)].due);
export const goalText = p => p.goal === 'win' ? $t('Выиграй') : $t('Удержи ничью');

const $ = s => D.main.querySelector(s);

export function renderEndings() { eg ? renderEnding() : renderEgList(); }

function renderEgList() {
  const { main, srsState, esc, plural, col } = D;
  const conv = conversionPositions(D.db().games), own = ownEndings(), due = dueEndings(), all = [...conv, ...endings()], next = all.find(p => srsState(egKey(p)) === 'new');
  const card = p => `<button class="egc" data-e="${esc(egKey(p))}"><span class="mini"></span><b>${esc(p.name)}</b><span class="egg2"><i class="${srsState(egKey(p))}"></i>${goalText(p)}</span></button>`;
  main.innerHTML = $t`<div class="egs"><div class="oph"><div><h1>Эндшпили</h1><p>${own.length || conv.length ? $t('Сначала дожми перевес и концовки из своих партий. ') : ''}Соперник здесь Stockfish: он защищается до конца и сразу находит спасение, если ошибёшься.</p></div>
  ${due.length ? $t`<button class="btn pri" id="rep">Повторить ${plural(due.length, $t('позицию'), $t('позиции'), $t('позиций'))}</button>` : next ? $t('<button class="btn pri" id="nxe">Начать</button>') : ''}</div>
  ${conv.length ? $t`<section class="inv"><h2>Дожми перевес</h2><div class="egg">${conv.map(card).join('')}</div></section>` : ''}
  ${own.length ? $t`<section class="inv"><h2>Из твоих партий</h2><div class="egg">${own.map(card).join('')}</div></section>` : ''}
  ${GROUPS.map(([k, t]) => `<section><h2>${t}</h2><div class="egg">${ENDGAMES.filter(p => p.group === k).map(card).join('')}</div></section>`).join('')}</div>`;
  main.querySelectorAll('.egc').forEach(b => {
    const p = all.find(p => egKey(p) === b.dataset.e), fen = egFen(p);
    Chessground(b.firstChild, { fen, orientation: col(fen.split(' ')[1]), viewOnly: true, coordinates: false, animation: { enabled: false } });
    b.onclick = () => startEnding(p);
  });
  if ($('#rep')) $('#rep').onclick = () => startEnding(due[0], due.slice(1));
  if ($('#nxe')) $('#nxe').onclick = () => startEnding(next);
}

export function startEnding(p, queue = []) {
  D.bumpDemo(); D.engine.cancelLive(); const fen = egFen(p);
  eg = { p, fen, me: fen.split(' ')[1], ch: new Chess(fen), n: 0, slips: 0, prom: false, queue, floor: p.goal === 'draw' ? LOST : p.own ? Math.min(WON, C.winFor(p.g.an.ev[p.i], p.g.hero) - 15) : WON };
  D.main.scrollTop = 0; renderEnding();
}

function renderEnding() {
  const { main, ico, cs, esc, makeBoard, engine } = D, e = eg;
  main.innerHTML = $t`<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}Все эндшпили</button><span class="sp"></span>${cs(e.me)}<span>${goalText(e.p)}</span></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b>${esc(e.p.name)}</b></div><p class="opm" id="opm"></p></div>
  <div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => { D.bumpDemo(); engine.cancelLive(); eg = null; renderEndings(); };
  cg = makeBoard($('#board'), egMove);
  egAsk();
}

function egBoard(o = {}) {
  const h = eg.ch.history({ verbose: true });
  D.setBoard(cg, eg.ch.fen(), { last: h.at(-1)?.lan, orient: D.col(eg.me), ...o });
  $('#opm').innerHTML = h.length ? D.rich(C.fig(C.numbered(eg.fen, h.map(m => m.san))).replace(/(\d(?:\.|…)) /g, '$1\u00a0')) : '';
}

function egAsk() {
  const { rich, arrow, sleep, slab } = D, e = eg, last = e.ch.history({ verbose: true }).at(-1), how = `<p class="${last ? 'tipx' : ''}">${rich(e.p.how)}</p>`;
  egBoard();
  if (last) { const id = D.bumpDemo(); cg.setAutoShapes([arrow(last.lan, 'foe')]); sleep(1300).then(() => { if (D.getDemo() === id && eg === e) cg.setAutoShapes([]); }); }
  slab(last ? { inv: true, big: rich(C.fig(last.san)), label: e.ch.inCheck() ? $t('Тебе шах, твой ход') : $t('Твой ход'), text: how } : { inv: true, big: e.p.goal === 'win' ? $t('Выиграй') : $t('Удержи'), label: e.p.goal === 'win' ? (e.p.group === 'mate' ? $t('Поставь мат') : $t('Доведи до победы')) : $t('Не дай сопернику выиграть'), text: how });
  $('#acts').innerHTML = $t`${last ? $t('<button id="re">Сначала</button>') : ''}<button id="tell">Показать ход</button>`;
  if ($('#re')) $('#re').onclick = () => startEnding(e.p, e.queue);
  $('#tell').onclick = async ev => {
    ev.currentTarget.disabled = true; D.bumpDemo();
    const r = await egSearch(e, 700); if (eg !== e || !r?.length) return;
    const u = r[0].pv[0], m = new Chess(e.ch.fen()).move(C.uciMove(u)), t = C.idea(e.ch.fen(), u, 2); e.slips++;
    egBoard({ shapes: [arrow(u)] });
    slab({ inv: true, big: rich(C.fig(m.san)), label: $t('Сыграй этот ход'), text: `<p>${rich(C.fig(m.san))}${t ? ' ' + rich(C.fig(t)) : ''}.</p><p class="tipx">${rich(e.p.how)}</p>` });
  };
}

const egPos = (e, extra) => { const h = [...e.ch.history({ verbose: true }).map(m => m.lan), ...(extra ? [extra] : [])]; return `fen ${e.fen}` + (h.length ? ' moves ' + h.join(' ') : ''); };
const egSearch = (e, movetime, multipv = 1, extra) => D.engine.search({ pos: egPos(e, extra), turn: extra ? e.me : e.ch.turn(), movetime, multipv, live: true }).promise;

async function egMove(from, to) {
  const { promoIfNeeded, rich, slab, sleep } = D, e = eg, u = await promoIfNeeded(e.ch.fen(), from, to);
  if (eg !== e) return;
  if (!u) return egBoard();
  D.bumpDemo(); e.ch.move(C.uciMove(u.lan)); e.n++; if (u.promotion) e.prom = true;
  egBoard({ movable: false }); slab({ big: rich(C.fig(u.san)), label: $t('Соперник думает') }); $('#acts').innerHTML = '';
  let ev = C.terminal(e.ch), lines = null;
  if (!ev) {
    lines = await egSearch(e, 400, e.p.goal === 'draw' ? 5 : 1); if (eg !== e) return;
    if (lines?.length && C.winFor(lines[0], e.me) < e.floor + 8) lines = await egSearch(e, 1500, e.p.goal === 'draw' ? 5 : 1);
    if (eg !== e) return;
    if (!lines?.length) { e.ch.undo(); e.n--; return egAsk(); }
    ev = lines[0];
  }
  const w = C.winFor(ev, e.me);
  if (e.ch.isCheckmate()) return egEnd($t('Мат'));
  if (ev.wp === 50) return e.p.goal === 'draw' ? egEnd(drawWhy(e.ch)) : egSlip(u, null, w);
  if (w < e.floor) return egSlip(u, lines[0].pv[0], w);
  if (egDone(e, ev, w)) return egEnd(e.p.goal === 'draw' ? $t('Дальше соперник не пробьётся') : e.p.own ? $t('Соперник сдался') : $t('Дальше дело техники'));
  const r = e.p.goal === 'draw' ? await trickiest(e, lines) : lines[0].pv[0];
  await sleep(250); if (eg !== e) return;
  const m = e.ch.move(C.uciMove(r || lines[0].pv[0]));
  if (e.ch.isDraw()) { if (e.p.goal === 'draw') { egBoard({ movable: false }); return egEnd(drawWhy(e.ch)); } e.ch.undo(); return egSlip(u, m.lan, 50); }
  egAsk();
}

const drawWhy = ch => ch.isStalemate() ? $t('Пат') : ch.isInsufficientMaterial() ? $t('Матовать нечем') : ch.isThreefoldRepetition() ? $t('Троекратное повторение') : $t('50 ходов без взятий и ходов пешками');
function egDone(e, ev, w) {
  if (e.p.group === 'mate') return false;
  if (e.p.goal === 'draw') return e.n >= 10 || w >= 90;
  if (e.p.conv) return e.n >= 6 && w >= 97;
  if (e.p.own) return e.n >= 5 && w >= 97;
  const men = e.ch.board().flat().filter(Boolean);
  return w >= 90 && men.some(p => p.color === e.me && 'qr'.includes(p.type)) && (e.prom || men.filter(p => p.color !== e.me).length === 1);
}

async function trickiest(e, lines) {
  const seen = new Set(e.ch.history({ verbose: true }).map(m => C.epd(m.after))); let best = null;
  for (const l of lines) {
    if (C.winFor(l, e.me) > C.winFor(lines[0], e.me) + 5) continue;
    const ch = new Chess(e.ch.fen()); ch.move(C.uciMove(l.pv[0]));
    if (C.terminal(ch)) continue;
    const r = await egSearch(e, 80, 12, l.pv[0]); if (eg !== e) return null;
    if (!r?.length) continue;
    const hangs = ch.moves({ verbose: true }).some(m => m.captured && C.see(ch, m.to) >= 1);
    const rank = r.filter(x => C.winFor(x, e.me) >= LOST).length + (hangs ? 10 : 0) + (seen.has(C.epd(ch.fen())) ? 20 : 0);
    if (!best || rank < best.rank) best = { rank, u: l.pv[0] };
  }
  return best?.u;
}

function egSlip(u, reply, w) {
  const { rich, slab, badgeShape, arrow, setBoard, sleep, col } = D;
  const e = eg, win = e.p.goal === 'win', m = reply && new Chess(u.after).move(C.uciMove(reply)), R = m && rich(C.fig(m.san)); e.slips++;
  slab({ cls: 'blunder', big: rich(C.fig(u.san)), label: !win ? $t('Ничья упущена') : w < LOST ? $t('Теперь выигрывает соперник') : !m && e.ch.isStalemate() ? $t('Это пат') : $t('Выигрыш упущен'),
    text: `<p>${!m ? (e.ch.isStalemate() ? $t('Сопернику нечем ходить, партия сразу закончилась вничью.') : drawWhy(e.ch) + $t(': партия закончилась вничью.')) : win && w >= LOST ? $t`Соперник отвечает ${R}, и выиграть уже нельзя.` : $t`Соперник отвечает ${R} и выигрывает.`}</p><p class="tipx">${rich(e.p.how)}</p>` });
  $('#acts').innerHTML = $t`${m ? $t('<button id="again">Показать ещё раз</button>') : ''}<button class="pri" id="undo">Вернуть ход</button>`;
  const show = async () => {
    const id = D.bumpDemo(), ok = () => D.getDemo() === id && eg === e;
    egBoard({ movable: false, cls: 'blunder', shapes: [badgeShape(u.to, 'blunder')] });
    if (!m) return;
    await sleep(700); if (!ok()) return; cg.setAutoShapes([arrow(reply, 'foe')]);
    await sleep(700); if (!ok()) return; setBoard(cg, m.after, { last: m.lan, orient: col(e.me), movable: false, cls: 'blunder' });
  };
  if ($('#again')) $('#again').onclick = show;
  $('#undo').onclick = () => { D.bumpDemo(); e.ch.undo(); e.n--; if (u.promotion) e.prom = false; egAsk(); };
  $('#undo').focus({ focusVisible: false });
  show();
}

function egEnd(why) {
  const { db, mark, jobLabel, srsState, slab, plural, planned, go, openGame, INTERVAL, DAY } = D;
  const e = eg, key = egKey(e.p), box = e.slips ? 0 : Math.min(5, (db().srs[key]?.box || 0) + 1);
  db().srs[key] = { box, due: Date.now() + (e.slips ? 6e5 : INTERVAL[box] * DAY) }; mark('e'); jobLabel();
  egBoard({ movable: false });
  const nx = e.queue[0] || endings().find(p => srsState(egKey(p)) === 'new');
  slab({ cls: 'win', big: e.p.goal === 'win' ? $t('Победа') : $t('Ничья'), label: why, text: `<p>${e.slips ? $t`Были ошибки или подсказки: ${e.slips}. Сыграй ещё раз без них.` : $t('Ни одной ошибки. Повторим через ') + plural(INTERVAL[box], $t('день'), $t('дня'), $t('дней')) + '.'}</p>` });
  $('#acts').innerHTML = $t`${e.p.own ? $t('<button id="og">Открыть партию</button>') : ''}<button id="re" class="${e.slips ? 'pri' : ''}">Ещё раз</button><button id="nx" class="${e.slips ? '' : 'pri'}">${planned('e') ? $t('К плану') : nx ? $t('Дальше') : $t('Все эндшпили')}</button>`;
  if ($('#og')) $('#og').onclick = () => openGame(e.p.g, e.p.i + 1);
  $('#re').onclick = () => startEnding(e.p, e.queue);
  $('#nx').onclick = () => planned('e') ? go('today') : nx ? startEnding(nx, e.queue.slice(1)) : $('#back').click();
  $(e.slips ? '#re' : '#nx').focus({ focusVisible: false });
}
