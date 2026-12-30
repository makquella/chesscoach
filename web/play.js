// Экран «Играть»: партия против Maia (Windows) или калиброванного Stockfish (веб-версия) с часами.
import { Chess, DEFAULT_POSITION } from './lib/chess.js';
import * as C from './core.js';
import { why as explainWhy, gainOf } from './explain.js';
import { maia, LEVELS, BROWSER, nearest } from './maia.js';
import * as Prep from './prep.js';
import { dayKey } from './chesscom.js';
import * as Risk from './risk.js';
import * as Tm from './time.js';
import { $t } from './i18n.js';

const setup = { level: 0, side: 'w', tc: '', mode: 'normal' };
const MODES = [['normal', $t('Обычная')], ['coach', $t('С тренером')], ['provoke', $t('Провокатор')]];
const RANK = { 1100: 'p', 1200: 'p', 1300: 'n', 1400: 'n', 1500: 'b', 1600: 'b', 1700: 'r', 1800: 'r', 1900: 'q' };
const CLOCKS = [['', $t('Без часов')], ['180+2', '3+2'], ['300', $t('5 минут')], ['600', $t('10 минут')], ['900+10', '15+10']];

let D = null;
let thinking = null;
let clock = null;
let cg = null;
let coachHold = null; // { n, msg, best, tries }
let coachTries = {};
let lastBeforeEv = { key: '', ev: null };

// Смещает веса ходов соперника в сторону тех, после которых игрок чаще ошибался (×2.5, с нормировкой).
export function biasPolicy(policy, badReplies) {
  if (!policy?.length || !badReplies) return policy || [];
  const has = u => badReplies instanceof Set ? badReplies.has(u) : badReplies instanceof Map ? badReplies.has(u) : !!badReplies[u];
  const raw = policy.map(([u, p]) => [u, Math.max(0, +p || 0) * (has(u) ? 2.5 : 1)]);
  const sum = raw.reduce((s, x) => s + x[1], 0);
  if (sum <= 0) return policy;
  return raw.map(([u, w]) => [u, +(100 * w / sum).toFixed(2)]).sort((a, b) => b[1] - a[1]);
}

// Считается ли провал оценки грубым зевком для подсказки «Стоп!».
export function isBlunderDrop(winBefore, winAfter) {
  return (winBefore - winAfter) >= 15 && winBefore >= 25;
}

export function init(deps) { D = deps; }
const $ = s => D.main.querySelector(s);

const clkText = ms => { const s = Math.max(0, ms) / 1000, p = n => String(n).padStart(2, '0'); return s < 20 ? s.toFixed(1) : `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${s >= 3600 ? p(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${p(Math.floor(s) % 60)}`; };
const clkPgn = ms => { const s = Math.max(0, ms) / 1000; return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
function clockTake() { const now = performance.now(), { P, side } = clock; P.clk[side] = Math.max(0, P.clk[side] - (now - clock.t0)); clock.t0 = now; return P.clk[side]; }
export function clockStop() { if (!clock) return; clockTake(); clearInterval(clock.id); clock = null; D.save(); }
export const hasClock = () => !!clock;

function clockRun(P, side) {
  if (clock?.P === P && clock.side === side) return;
  clockStop(); let tick = 11, n = 0;
  clock = { P, side, t0: performance.now(), id: setInterval(() => {
    const left = clockTake(), s = Math.ceil(left / 1000);
    drawClocks(P);
    if (side === P.side && s <= 10 && s < tick && left) { tick = s; D.sound.play('low'); }
    if (!left) { P.flag = side; clockStop(); thinking = null; drawPlay(); }
    if (++n % 50 === 0) D.save(); // остаток на часах не пропадёт, если программа закроется аварийно
  }, 100) };
}
// Вернулся в приложение — часы снова идут у того, чей ход.
export function resume() { if (!clock && D.view() === 'play' && D.db().play?.tc && cg && $('#board')) drawPlay(); }

function drawClocks(P) {
  for (const c of ['w', 'b']) { const el = $('#ck-' + c); if (!el) continue; el.textContent = clkText(P.clk[c]); el.classList.toggle('on', clock?.side === c); el.classList.toggle('short', P.clk[c] < 2e4); }
}

// Забрать свой последний ход: вместе с ним уходят добавка на часах и запись времени в PGN.
function takeBack(P) {
  if (!P.moves.length) return;
  if (P.tc && P.clks?.length) { P.clk[P.side] = Math.max(0, P.clk[P.side] - 1000 * (+P.tc.split('+')[1] || 0)); P.clks.pop(); }
  P.moves.pop();
}
function played(P, uci) {
  if (P.tc) { const side = playPos().turn(); clockStop(); P.clk[side] += 1000 * (+P.tc.split('+')[1] || 0); P.clks.push(clkPgn(P.clk[side])); }
  P.moves.push(uci); D.save();
}

export function playPos() {
  const P = D.db().play;
  const ch = P.start ? new Chess(P.start) : new Chess();
  for (const u of P.moves) ch.move(C.uciMove(u));
  return ch;
}

export function sparring(fen, side, opts = {}) {
  const db = D.db();
  coachHold = null; coachTries = {}; lastBeforeEv = { key: '', ev: null };
  db.play = {
    level: opts.level || D.heroLevel(),
    side: side || fen.split(' ')[1] || 'w',
    start: fen,
    moves: [],
    from: 0,
    mode: opts.mode || 'coach',
    at: Date.now(),
    resigned: false,
  };
  D.save(); D.go('play');
}

export function playResult(ch) {
  const P = D.db().play, FOE = D.FOE;
  if (P.resigned) return { r: P.side === 'w' ? '0-1' : '1-0', big: $t('Поражение'), why: $t('Ты сдался') };
  if (P.flag) {
    const whose = P.flag === P.side ? $t('Твоё время вышло') : $t`У ${FOE} вышло время`;
    if (ch.board().flat().filter(p => p && p.color !== P.flag).length === 1) return { r: '1/2-1/2', big: $t('Ничья'), why: whose + $t(', но матовать нечем') };
    return { r: P.flag === 'w' ? '0-1' : '1-0', big: P.flag === P.side ? $t('Поражение') : $t('Победа'), why: whose };
  }
  if (ch.isCheckmate()) { const win = ch.turn() !== P.side; return { r: ch.turn() === 'w' ? '0-1' : '1-0', big: win ? $t('Победа') : $t('Поражение'), why: $t('Мат') }; }
  if (!ch.isDraw()) return null;
  return { r: '1/2-1/2', big: $t('Ничья'), why: ch.isStalemate() ? $t('Пат') : ch.isThreefoldRepetition() ? $t('Троекратное повторение') : ch.isInsufficientMaterial() ? $t('Не хватает фигур для мата') : $t('50 ходов без взятий и ходов пешками') };
}

export function practice(btn, c, moves) {
  const db = D.db(), P = db.play;
  if (P && P.moves.length > (P.from || 0) && !playResult(playPos()) && !btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = $t('Бросить прошлую партию?'); return; }
  db.play = { level: D.heroLevel(), side: c.side, moves, from: moves.length, course: c.id, at: Date.now(), resigned: false }; D.save(); D.go('play');
}

function theory(P, h, ch) {
  const c = D.courses.find(c => c.id === P.course); if (!c) return '';
  if (!c.tree) { c.tree = new Map(); for (const l of c.lines) for (const m of D.lineMv(l)) { const k = C.epd(m.before); if (!c.tree.has(k)) c.tree.set(k, new Map()); c.tree.get(k).set(m.lan, m); } }
  const i = h.findIndex((m, i) => i >= P.from && !c.tree.get(C.epd(m.before))?.has(m.lan));
  if (i < 0) return c.tree.has(C.epd(ch.fen())) && ch.turn() === P.side ? $t('Это ты учил. Вспомни ход.') : '';
  if (i < h.length - 2) return '';
  const known = c.tree.get(C.epd(h[i].before));
  if (!known) return $t('Изученный вариант закончился, дальше играй сам.');
  return h[i].color === P.side ? $t`По плану здесь ${[...known.values()].map(m => D.rich(C.fig(m.san))).join($t(' или '))}. Можно вернуть ход.` : $t('Соперник свернул с изученного. Дальше играй сам: развивай фигуры и рокируй.');
}

export function renderPlay() {
  const { main, db, cs, esc, FOE, makeBoard, promoIfNeeded } = D;
  if (!db().play) return renderSetup();
  const P = db().play, foe = P.side === 'w' ? 'b' : 'w', me = db().ccNick || db().nicks[0] || $t('Ты');
  const ck = c => P.tc ? `<span class="sp"></span><span class="ck num" id="ck-${c}"></span>` : '';
  main.innerHTML = `<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl">${cs(foe)}<b class="nm">${P.opp ? esc(P.opp.nick) : FOE}</b><span class="mut num">${P.level}</span>${ck(foe)}</div>
  <div class="slab" id="coach" aria-live="polite"></div><div class="low"><div id="moves"></div></div><div class="acts" id="acts"></div><div class="pl">${cs(P.side)}<b class="nm">${esc(me)}</b>${ck(P.side)}</div></section></div>`;
  cg = makeBoard($('#board'), async (from, to) => {
    const m = await promoIfNeeded(playPos().fen(), from, to);
    if (db().play !== P || P.flag || P.resigned) return;
    if (m) played(P, m.lan);
    drawPlay();
  });
  drawPlay();
}

// ---------- подготовка к сопернику ----------
const prep = { src: 'cc', nick: '', busy: false, error: '', data: null };
const SRC = [['cc', 'chess.com'], ['li', 'Lichess']];
function prepHtml() {
  const { esc, rich } = D, d = prep.data;
  const line = (start, sans) => rich(C.fig(C.numbered(start, sans)));
  const ml = side => { const l = Prep.mainLine(d.book, side, 8); return l.length ? $t`${line(Prep.START + ' 0 1', l.map(x => x.san))} <span class="mut">(${l[0].n} парт.)</span>` : $t('<span class="mut">мало партий</span>'); };
  const rep = first => { const r = Prep.replies(d.book, first); return r.length ? r.map(x => `${rich(C.fig(x.san))} <span class="mut">${x.share}%</span>`).join(', ') : $t('<span class="mut">не встречалось</span>'); };
  const res = d ? $t`<div class="prep-res"><p><b>${esc(d.nick)}</b>: ${d.stat.n} партий, средний рейтинг ${d.stat.rating || '—'}.</p>
    <p><b>Белыми</b> ${ml('w')}</p>
    <p><b>Чёрными</b> на 1.e4: ${rep('e4')}; на 1.d4: ${rep('d4')}</p>
    ${d.holes.length ? $t`<h4>Где он набирает меньше всего</h4>${d.holes.map(h => $t`<p>${h.side === 'w' ? $t('Его белыми') : $t('Его чёрными')}: ${line(h.start, h.line)} <span class="mut">— ${h.pct}% очков в ${h.n} парт.</span></p>`).join('')}` : $t`<p class="mut">Явных слабых линий пока не видно: нужно хотя бы ${Prep.MIN_HOLE} партии в одной линии.</p>`}
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" id="opp-b" ${d.stat.w ? '' : 'disabled'}>Сыграть против его белых</button><button class="btn" id="opp-w" ${d.stat.b ? '' : 'disabled'}>Сыграть против его чёрных</button></div></div>` : '';
  return $t`<div class="prep"><h3>Подготовка к сопернику</h3><p class="mut">Введи ник соперника: покажу его дебюты и слабые линии, а потом можно сыграть против его настоящих ходов.</p>
  <div class="opt">${SRC.map(([v, t]) => `<button data-src="${v}" class="${v === prep.src ? 'on' : ''}">${t}</button>`).join('')}</div>
  <form id="prepf" class="row" style="gap:8px;margin-top:8px"><input type="text" id="prepn" placeholder="Ник соперника" value="${esc(prep.nick)}" autocomplete="off" spellcheck="false"><button class="btn" id="prepgo" ${prep.busy ? 'disabled' : ''}>${prep.busy ? $t('Загружаю…') : $t('Найти')}</button></form>
  ${prep.error ? `<p class="mut">${esc(prep.error)}</p>` : ''}${res}</div>`;
}
function bindPrep() {
  const { main } = D;
  main.querySelectorAll('[data-src]').forEach(b => b.onclick = () => { prep.src = b.dataset.src; renderSetup(); });
  const f = $('#prepf');
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const nick = $('#prepn').value.trim(); if (!nick || prep.busy) return;
    Object.assign(prep, { nick, busy: true, error: '', data: null }); renderSetup();
    try {
      const games = await Prep.fetchGames(prep.src, nick);
      if (!games.length) throw new Error($t('У этого игрока не нашлось обычных шахматных партий.'));
      const { book, stat } = Prep.build(games);
      prep.data = { nick, games, book, stat, holes: Prep.holes(games, book) };
    } catch (err) { prep.error = err.message || String(err); }
    prep.busy = false;
    if (D.view() === 'play' && !D.db().play) renderSetup();
  };
  // Цвет соперника: «против его белых» — он белыми, ты чёрными.
  const start = opp => () => {
    const d = prep.data, db = D.db(), lvl = Math.min(LEVELS.at(-1), Math.max(LEVELS[0], nearest(d.stat.rating || D.heroLevel())));
    coachHold = null; coachTries = {}; lastBeforeEv = { key: '', ev: null };
    db.play = { level: lvl, side: opp === 'w' ? 'b' : 'w', mode: 'normal', moves: [], at: Date.now(), resigned: false, opp: { nick: d.nick, side: opp, book: Prep.compact(d.book, opp) } };
    D.save(); renderPlay();
  };
  if ($('#opp-b')) $('#opp-b').onclick = start('w');
  if ($('#opp-w')) $('#opp-w').onclick = start('b');
}

export function renderSetup() {
  const { main, db, heroLevel, save, FOE } = D;
  setup.level ||= heroLevel();
  main.innerHTML = $t`<div class="hello vs"><div><div><h1>Сыграй с ${FOE}</h1><p>${BROWSER ? $t('В веб-версии вместо Maia играет Stockfish, ослабленный под выбранный уровень: чем ниже уровень, тем чаще он берёт не лучший ход.') : $t('Эта нейросеть училась на партиях живых людей. Она играет и ошибается как они, а не как компьютер.')}</p></div>
  <div><h3>Уровень</h3><div class="lvls">${LEVELS.map(l => `<button data-l="${l}" class="${l === setup.level ? 'on' : ''}">${l}</button>`).join('')}</div></div>
  <div><h3>Твой цвет</h3><div class="opt">${[['w', $t('Белые')], ['b', $t('Чёрные')], ['r', $t('Случайно')]].map(([v, t]) => `<button data-s="${v}" class="${v === setup.side ? 'on' : ''}">${t}</button>`).join('')}</div></div>
  <div><h3>Часы</h3><div class="opt">${CLOCKS.map(([v, t]) => `<button data-tc="${v}" class="${v === setup.tc ? 'on' : ''}">${t}</button>`).join('')}</div></div>
  <div><h3>Режим</h3><div class="opt">${MODES.map(([v, t]) => `<button data-md="${v}" class="${v === setup.mode ? 'on' : ''}">${t}</button>`).join('')}</div></div>
  <button class="btn pri" id="start">Начать партию</button>${prepHtml()}</div><aside aria-hidden="true"><i class="${RANK[setup.level]}"></i><b>${setup.level}</b></aside></div>`;
  main.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { setup.level = +b.dataset.l; renderSetup(); });
  main.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { setup.side = b.dataset.s; renderSetup(); });
  main.querySelectorAll('[data-tc]').forEach(b => b.onclick = () => { setup.tc = b.dataset.tc; renderSetup(); });
  main.querySelectorAll('[data-md]').forEach(b => b.onclick = () => { setup.mode = b.dataset.md; renderSetup(); });
  bindPrep();
  $('#start').onclick = () => {
    const ms = 1000 * parseInt(setup.tc);
    coachHold = null; coachTries = {}; lastBeforeEv = { key: '', ev: null };
    db().play = { level: setup.level, side: setup.side === 'r' ? (Math.random() < .5 ? 'w' : 'b') : setup.side, mode: setup.mode, moves: [], at: Date.now(), resigned: false, ...(setup.tc && { tc: setup.tc, clk: { w: ms, b: ms }, clks: [] }) };
    save(); renderPlay();
  };
}

// Тренер на плече предупреждает, если ты попал в ситуацию, где обычно ошибаешься чаще (карта риска зевков).
let riskMemo = { n: -1, p: null };
function riskWarn(P, ch, last, ply) {
  const gs = D.db().games;
  if (riskMemo.n !== gs.length) riskMemo = { n: gs.length, p: Risk.profile(gs.filter(g => g.an && g.hero)) };
  const tc = Tm.parseTc(P.tc), left = P.tc ? P.clk[P.side] / 1000 : null;
  return Risk.warn(riskMemo.p, Risk.liveKeys({ fen: ch.fen(), last, ply, left, tc }));
}

function drawPlay(skipCoachN) {
  const { db, setBoard, col, arrow, rich, slab, save, sound, openGame, view, FOE } = D;
  const P = db().play, ch = playPos(), h = ch.history({ verbose: true }), last = h.at(-1), end = playResult(ch), mine = ch.turn() === P.side;
  setBoard(cg, ch.fen(), { last: last?.lan, orient: col(P.side), movable: mine && !end });
  if (mine && last && !end) { cg.setAutoShapes([arrow(last.lan, 'foe')]); setTimeout(() => { if (view() === 'play' && db().play === P && P.moves.length === h.length) cg.setAutoShapes([]); }, 1400); }
  const san = last && rich(C.fig(last.san));
  if (P.tc) { if (end) clockStop(); else if (h.length) clockRun(P, ch.turn()); drawClocks(P); }
  if (end && !P.over) { P.over = true; save(); if (!ch.isCheckmate()) sound.play('end'); }
  if (end) slab({ inv: true, big: end.big, label: end.why });
  else if (coachHold && coachHold.n === P.moves.length) {
    slab({ say: $t`Стоп! ${rich(coachHold.msg)}`, cls: 'blunder', big: $t('Стоп!'), label: $t('Тренер на плече'), text: `<p>${rich(coachHold.msg)}</p>` });
  }
  else if (!last) slab({ big: mine ? $t('Твой ход') : $t`Ходит ${P.opp ? P.opp.nick : FOE}`, label: P.side === 'w' ? $t('Ты играешь белыми') : $t('Ты играешь чёрными') });
  else { const t = theory(P, h, ch), rw = mine && P.mode === 'coach' ? riskWarn(P, ch, last, h.length) : ''; slab({ inv: mine, big: san, label: mine ? (ch.inCheck() ? $t('Тебе шах, твой ход') : P.opp && P.inBook === h.length ? $t`${P.opp.nick} так и играет, твой ход` : P.opp ? $t('Дальше он импровизирует, твой ход') : BROWSER ? $t('Соперник сходил, твой ход') : $t('Maia сходила, твой ход')) : BROWSER ? $t('Соперник думает') : $t('Maia думает'), text: (t ? `<p>${t}</p>` : '') + (rw ? `<p class="tipx">${rw}</p>` : '') }); }
  const el = $('#moves');
  el.innerHTML = h.map((m, i) => (i % 2 ? '' : `<span class="no num">${(i >> 1) + 1}</span>`) + `<span class="mv ${i === h.length - 1 ? 'on' : ''}"><span>${rich(C.fig(m.san))}</span></span>`).join('');
  el.scrollTop = el.scrollHeight;
  const a = $('#acts');
  if (coachHold && coachHold.n === P.moves.length && !end) {
    a.innerHTML = $t('<button class="pri" id="cretry">Переходить</button><button id="ckeep">Оставить ход</button>');
    $('#cretry').onclick = () => { coachHold = null; takeBack(P); thinking = null; save(); drawPlay(); };
    $('#ckeep').onclick = () => { const skip = P.moves.length; coachHold = null; drawPlay(skip); };
    return;
  }
  a.innerHTML = end ? $t`<button id="more">Новая партия</button>${h.length ? $t('<button class="pri" id="rev">Разобрать партию</button>') : ''}` : $t`${P.tc ? '' : $t`<button id="undo" ${h.length - (P.from || 0) < (mine ? 2 : 1) ? 'disabled' : ''}>Вернуть ход</button>`}<button id="gg">Сдаться</button>`;
  const on = (s, f) => { const b = $(s); if (b) b.onclick = f; };
  on('#more', () => { coachHold = null; db().play = null; save(); renderPlay(); });
  on('#rev', () => { const g = playToGame(end.r); coachHold = null; db().play = null; save(); openGame(g); });
  on('#undo', () => { coachHold = null; P.moves.splice(mine ? -2 : -1); thinking = null; save(); drawPlay(); });
  on('#gg', () => { const b = $('#gg'); if (b.dataset.sure) { coachHold = null; P.resigned = true; save(); drawPlay(); } else { b.dataset.sure = 1; b.textContent = $t('Точно сдаться?'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = $t('Сдаться'); } }, 3000); } });
  if (mine && !end && P.mode === 'coach') cacheBeforeEval(P);
  if (!mine && !end) maiaMove(P, skipCoachN);
}

async function cacheBeforeEval(P) {
  const pos = `fen ${P.start || DEFAULT_POSITION}` + (P.moves.length ? ' moves ' + P.moves.join(' ') : '');
  if (lastBeforeEv.key === pos) return;
  lastBeforeEv = { key: pos, ev: null };
  const r = await D.engine.search({ pos, turn: P.side, movetime: 200, multipv: 1, live: true }).promise;
  if (lastBeforeEv.key === pos && r?.[0]) lastBeforeEv.ev = r[0];
}

async function coachCheck(P, n) {
  if (P.mode !== 'coach' || n < 1 || (coachTries[n] || 0) >= 2) return null;
  const base = P.start || DEFAULT_POSITION;
  const prevMoves = P.moves.slice(0, -1), prevKey = `fen ${base}` + (prevMoves.length ? ' moves ' + prevMoves.join(' ') : '');
  let evBefore = lastBeforeEv.key === prevKey ? lastBeforeEv.ev : null;
  if (!evBefore) {
    const r0 = await D.engine.search({ pos: prevKey, turn: P.side, movetime: 250, multipv: 1, live: true }).promise;
    evBefore = r0?.[0];
  }
  const ch = playPos(), h = ch.history({ verbose: true }), m = h.at(-1);
  if (!evBefore || !m) return null;
  const term = C.terminal(ch);
  let evAfter = term;
  if (!evAfter) {
    const r1 = await D.engine.search({ pos: `fen ${base} moves ${P.moves.join(' ')}`, turn: ch.turn(), movetime: 250, multipv: 1, live: true }).promise;
    evAfter = r1?.[0];
  }
  if (!evAfter) return null;
  const wb = C.winFor(evBefore, P.side), wa = C.winFor(evAfter, P.side);
  if (!isBlunderDrop(wb, wa)) return null;
  coachTries[n] = (coachTries[n] || 0) + 1;
  // Как в разборе партии: мат и материал считаем по линиям движка, а не подставляем наугад.
  const sign = P.side === 'w' ? 1 : -1, mateOf = x => x?.mate != null ? x.mate * sign : null;
  const ma = mateOf(evBefore), mb = mateOf(evAfter), line = evAfter.pv || [], best = evBefore.pv || [];
  const res = explainWhy({
    mvs: h, i: h.length - 1, phase: 1, line, best,
    down: C.swing(m.after, line, P.side).v + gainOf(m), up: C.swing(m.before, best, P.side).v,
    mateFor: mb < 0 && !(ma < 0) ? -mb : 0, mateHad: ma > 0 && ma <= 6 ? ma : 0,
    wa: wb, wb: wa, drawn: evAfter.wp === 50, // в explain.why wa — шансы до хода, wb — после
  });
  const pct = res.text.includes($t('Шансы на победу')) ? '' : $t` Шансы упали с ${Math.round(wb)}% до ${Math.round(wa)}%.`;
  return { n, msg: $t`${res.text}${pct} Попробуй найти ход лучше.` };
}

async function maiaMove(P, skipCoachN) {
  if (thinking?.P === P && thinking.n === P.moves.length) return;
  const { db, sleep, toast, view } = D;
  const me = thinking = { P, n: P.moves.length };
  if (P.mode === 'coach' && skipCoachN !== P.moves.length) {
    const warn = await coachCheck(P, P.moves.length);
    if (thinking !== me || db().play !== P || P.resigned) return;
    if (warn) { thinking = null; coachHold = warn; if (view() === 'play') drawPlay(); return; }
  }
  const wait = sleep(pace(P));
  // Против подготовленного соперника: пока позиция ему знакома, ходим, как ходил он сам.
  const own = P.opp ? Prep.pickMove(P.opp.book, P.opp.side, playPos().fen()) : null;
  if (own) {
    await wait;
    if (thinking !== me || db().play !== P || P.resigned) return;
    thinking = null; P.inBook = P.moves.length + 1;
    played(P, own); if (view() === 'play') drawPlay();
    return;
  }
  const base = P.start || DEFAULT_POSITION;
  const pos = `fen ${base}` + (P.moves.length ? ' moves ' + P.moves.join(' ') : '');
  let p = BROWSER ? await weakMove(pos, P.level) : await maia.policy(P.level, pos);
  await wait;
  if (thinking !== me || db().play !== P || P.resigned) return;
  thinking = null;
  if (!p?.length) return toast($t('Maia не запустилась: ') + (maia.dead || $t('нет ответа')));
  if (P.mode === 'provoke' && D.badReplies) p = biasPolicy(p, D.badReplies());
  let c = p.filter(x => x[1] >= 2); if (!c.length) c = p.slice(0, 1);
  let r = Math.random() * c.reduce((s, x) => s + x[1], 0); const u = (c.find(x => (r -= x[1]) <= 0) || c[0])[0];
  played(P, u); if (view() === 'play') drawPlay();
}

export async function weakMove(pos, level) {
  // Сила задаётся самим движком (UCI_Elo от 1320, ниже Skill Level), поэтому берём его итоговый ход из bestmove:
  // лучшие линии из info считаются в полную силу. MultiPV 4 нужен Skill Level, чтобы было из чего выбирать.
  const me = playPos().turn();
  const r = await D.engine.search({ pos, turn: me, movetime: 300, multipv: level >= 1320 ? 1 : 4, elo: level, live: true }).promise;
  if (!r?.length) return null;
  const u = r.best && r.best !== '(none)' ? r.best : r[0].pv?.[0];
  return u ? [[u, 100]] : null;
}

function pace(P) {
  if (!P.tc) return 500 + Math.random() * 900;
  const left = P.clk[P.side === 'w' ? 'b' : 'w'], share = left / (P.moves.length < 12 ? 90 : 38);
  return Math.min(left * .3, Math.max(250, share * (.3 + 1.5 * Math.random() ** 2)), 14e3);
}

export function playToGame(result) {
  const db = D.db(), P = db.play, ch = playPos(), me = db.ccNick || db.nicks[0] || $t('Я'), d = new Date(P.at), foe = P.opp?.nick || D.FOE;
  for (const [k, v] of Object.entries({ Event: $t('Игра с ') + foe, White: P.side === 'w' ? me : foe, Black: P.side === 'w' ? foe : me, Date: dayKey(d), UTCTime: d.toISOString().slice(11, 19), [P.side === 'w' ? 'BlackElo' : 'WhiteElo']: String(P.level), Result: result })) ch.setHeader(k, v);
  if (P.tc) {
    ch.setHeader('TimeControl', P.tc); const h = ch.history(); while (ch.undo());
    h.forEach((s, i) => { ch.move(s); if (P.clks[i]) ch.setComment(`[%clk ${P.clks[i]}]`); });
  }
  if (P.start && P.start !== DEFAULT_POSITION) { ch.setHeader('SetUp', '1'); ch.setHeader('FEN', P.start); }
  const g = C.parseGame(ch.pgn()); g.hero = P.side; g.added = Date.now();
  const existing = D.byId(g.id);
  if (existing) return existing;
  db.games.unshift(g); return g;
}
