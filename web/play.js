// Экран «Играть»: партия против Maia (Windows) или калиброванного Stockfish (веб-версия) с часами.
import { Chess, DEFAULT_POSITION } from './lib/chess.js';
import * as C from './core.js';
import { maia, LEVELS, BROWSER } from './maia.js';
import { dayKey } from './chesscom.js';

const setup = { level: 0, side: 'w', tc: '' };
const RANK = { 1100: 'p', 1200: 'p', 1300: 'n', 1400: 'n', 1500: 'b', 1600: 'b', 1700: 'r', 1800: 'r', 1900: 'q' };
const CLOCKS = [['', 'Без часов'], ['180+2', '3+2'], ['300', '5 минут'], ['600', '10 минут'], ['900+10', '15+10']];

let D = null;
let thinking = null;
let clock = null;
let cg = null;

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

function played(P, uci) {
  if (P.tc) { const side = playPos().turn(); clockStop(); P.clk[side] += 1000 * (+P.tc.split('+')[1] || 0); P.clks.push(clkPgn(P.clk[side])); }
  P.moves.push(uci); D.save();
}

export function playPos() { const ch = new Chess(); for (const u of D.db().play.moves) ch.move(C.uciMove(u)); return ch; }

export function playResult(ch) {
  const P = D.db().play, FOE = D.FOE;
  if (P.resigned) return { r: P.side === 'w' ? '0-1' : '1-0', big: 'Поражение', why: 'Ты сдался' };
  if (P.flag) {
    const whose = P.flag === P.side ? 'Твоё время вышло' : `У ${FOE} вышло время`;
    if (ch.board().flat().filter(p => p && p.color !== P.flag).length === 1) return { r: '1/2-1/2', big: 'Ничья', why: whose + ', но матовать нечем' };
    return { r: P.flag === 'w' ? '0-1' : '1-0', big: P.flag === P.side ? 'Поражение' : 'Победа', why: whose };
  }
  if (ch.isCheckmate()) { const win = ch.turn() !== P.side; return { r: ch.turn() === 'w' ? '0-1' : '1-0', big: win ? 'Победа' : 'Поражение', why: 'Мат' }; }
  if (!ch.isDraw()) return null;
  return { r: '1/2-1/2', big: 'Ничья', why: ch.isStalemate() ? 'Пат' : ch.isThreefoldRepetition() ? 'Троекратное повторение' : ch.isInsufficientMaterial() ? 'Не хватает фигур для мата' : '50 ходов без взятий и ходов пешками' };
}

export function practice(btn, c, moves) {
  const db = D.db(), P = db.play;
  if (P && P.moves.length > (P.from || 0) && !playResult(playPos()) && !btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = 'Бросить прошлую партию?'; return; }
  db.play = { level: D.heroLevel(), side: c.side, moves, from: moves.length, course: c.id, at: Date.now(), resigned: false }; D.save(); D.go('play');
}

function theory(P, h, ch) {
  const c = D.courses.find(c => c.id === P.course); if (!c) return '';
  if (!c.tree) { c.tree = new Map(); for (const l of c.lines) for (const m of D.lineMv(l)) { const k = C.epd(m.before); if (!c.tree.has(k)) c.tree.set(k, new Map()); c.tree.get(k).set(m.lan, m); } }
  const i = h.findIndex((m, i) => i >= P.from && !c.tree.get(C.epd(m.before))?.has(m.lan));
  if (i < 0) return c.tree.has(C.epd(ch.fen())) && ch.turn() === P.side ? 'Это ты учил. Вспомни ход.' : '';
  if (i < h.length - 2) return '';
  const known = c.tree.get(C.epd(h[i].before));
  if (!known) return 'Изученный вариант закончился, дальше играй сам.';
  return h[i].color === P.side ? `По плану здесь ${[...known.values()].map(m => D.rich(C.fig(m.san))).join(' или ')}. Можно вернуть ход.` : 'Соперник свернул с изученного. Дальше играй сам: развивай фигуры и рокируй.';
}

export function renderPlay() {
  const { main, db, cs, esc, FOE, makeBoard, promoIfNeeded } = D;
  if (!db().play) return renderSetup();
  const P = db().play, foe = P.side === 'w' ? 'b' : 'w', me = db().ccNick || db().nicks[0] || 'Ты';
  const ck = c => P.tc ? `<span class="sp"></span><span class="ck num" id="ck-${c}"></span>` : '';
  main.innerHTML = `<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl">${cs(foe)}<b class="nm">${FOE}</b><span class="mut num">${P.level}</span>${ck(foe)}</div>
  <div class="slab" id="coach" aria-live="polite"></div><div class="low"><div id="moves"></div></div><div class="acts" id="acts"></div><div class="pl">${cs(P.side)}<b class="nm">${esc(me)}</b>${ck(P.side)}</div></section></div>`;
  cg = makeBoard($('#board'), async (from, to) => {
    const m = await promoIfNeeded(playPos().fen(), from, to);
    if (db().play !== P || P.flag || P.resigned) return;
    if (m) played(P, m.lan);
    drawPlay();
  });
  drawPlay();
}

export function renderSetup() {
  const { main, db, heroLevel, save, FOE } = D;
  setup.level ||= heroLevel();
  main.innerHTML = `<div class="hello vs"><div><div><h1>Сыграй с ${FOE}</h1><p>${BROWSER ? 'В веб-версии вместо Maia играет Stockfish, ослабленный под выбранный уровень: чем ниже уровень, тем чаще он берёт не лучший ход.' : 'Эта нейросеть училась на партиях живых людей. Она играет и ошибается как они, а не как компьютер.'}</p></div>
  <div><h3>Уровень</h3><div class="lvls">${LEVELS.map(l => `<button data-l="${l}" class="${l === setup.level ? 'on' : ''}">${l}</button>`).join('')}</div></div>
  <div><h3>Твой цвет</h3><div class="opt">${[['w', 'Белые'], ['b', 'Чёрные'], ['r', 'Случайно']].map(([v, t]) => `<button data-s="${v}" class="${v === setup.side ? 'on' : ''}">${t}</button>`).join('')}</div></div>
  <div><h3>Часы</h3><div class="opt">${CLOCKS.map(([v, t]) => `<button data-tc="${v}" class="${v === setup.tc ? 'on' : ''}">${t}</button>`).join('')}</div></div>
  <button class="btn pri" id="start">Начать партию</button></div><aside aria-hidden="true"><i class="${RANK[setup.level]}"></i><b>${setup.level}</b></aside></div>`;
  main.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { setup.level = +b.dataset.l; renderSetup(); });
  main.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { setup.side = b.dataset.s; renderSetup(); });
  main.querySelectorAll('[data-tc]').forEach(b => b.onclick = () => { setup.tc = b.dataset.tc; renderSetup(); });
  $('#start').onclick = () => {
    const ms = 1000 * parseInt(setup.tc);
    db().play = { level: setup.level, side: setup.side === 'r' ? (Math.random() < .5 ? 'w' : 'b') : setup.side, moves: [], at: Date.now(), resigned: false, ...(setup.tc && { tc: setup.tc, clk: { w: ms, b: ms }, clks: [] }) };
    save(); renderPlay();
  };
}

function drawPlay() {
  const { db, setBoard, col, arrow, rich, slab, save, sound, openGame, view, FOE } = D;
  const P = db().play, ch = playPos(), h = ch.history({ verbose: true }), last = h.at(-1), end = playResult(ch), mine = ch.turn() === P.side;
  setBoard(cg, ch.fen(), { last: last?.lan, orient: col(P.side), movable: mine && !end });
  if (mine && last && !end) { cg.setAutoShapes([arrow(last.lan, 'foe')]); setTimeout(() => { if (view() === 'play' && db().play === P && P.moves.length === h.length) cg.setAutoShapes([]); }, 1400); }
  const san = last && rich(C.fig(last.san));
  if (P.tc) { if (end) clockStop(); else if (h.length) clockRun(P, ch.turn()); drawClocks(P); }
  if (end && !P.over) { P.over = true; save(); if (!ch.isCheckmate()) sound.play('end'); }
  if (end) slab({ inv: true, big: end.big, label: end.why });
  else if (!last) slab({ big: mine ? 'Твой ход' : `Ходит ${FOE}`, label: P.side === 'w' ? 'Ты играешь белыми' : 'Ты играешь чёрными' });
  else { const t = theory(P, h, ch); slab({ inv: mine, big: san, label: mine ? (ch.inCheck() ? 'Тебе шах, твой ход' : BROWSER ? 'Соперник сходил, твой ход' : 'Maia сходила, твой ход') : BROWSER ? 'Соперник думает' : 'Maia думает', text: t ? `<p>${t}</p>` : '' }); }
  const el = $('#moves');
  el.innerHTML = h.map((m, i) => (i % 2 ? '' : `<span class="no num">${(i >> 1) + 1}</span>`) + `<span class="mv ${i === h.length - 1 ? 'on' : ''}"><span>${rich(C.fig(m.san))}</span></span>`).join('');
  el.scrollTop = el.scrollHeight;
  const a = $('#acts');
  a.innerHTML = end ? `<button id="more">Новая партия</button>${h.length ? '<button class="pri" id="rev">Разобрать партию</button>' : ''}` : `${P.tc ? '' : `<button id="undo" ${h.length - (P.from || 0) < (mine ? 2 : 1) ? 'disabled' : ''}>Вернуть ход</button>`}<button id="gg">Сдаться</button>`;
  const on = (s, f) => { const b = $(s); if (b) b.onclick = f; };
  on('#more', () => { db().play = null; save(); renderPlay(); });
  on('#rev', () => { const g = playToGame(end.r); db().play = null; save(); openGame(g); });
  on('#undo', () => { P.moves.splice(mine ? -2 : -1); thinking = null; save(); drawPlay(); });
  on('#gg', () => { const b = $('#gg'); if (b.dataset.sure) { P.resigned = true; save(); drawPlay(); } else { b.dataset.sure = 1; b.textContent = 'Точно сдаться?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Сдаться'; } }, 3000); } });
  if (!mine && !end) maiaMove(P);
}

async function maiaMove(P) {
  if (thinking?.P === P && thinking.n === P.moves.length) return;
  const { db, sleep, toast, view } = D;
  const me = thinking = { P, n: P.moves.length }, wait = sleep(pace(P));
  const pos = `fen ${DEFAULT_POSITION}` + (P.moves.length ? ' moves ' + P.moves.join(' ') : ''), p = BROWSER ? await weakMove(pos, P.level) : await maia.policy(P.level, pos);
  await wait;
  if (thinking !== me || db().play !== P || P.resigned) return;
  thinking = null;
  if (!p?.length) return toast('Maia не запустилась: ' + (maia.dead || 'нет ответа'));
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
  const db = D.db(), P = db.play, ch = playPos(), me = db.ccNick || db.nicks[0] || 'Я', d = new Date(P.at), foe = D.FOE;
  for (const [k, v] of Object.entries({ Event: 'Игра с ' + foe, White: P.side === 'w' ? me : foe, Black: P.side === 'w' ? foe : me, Date: dayKey(d), UTCTime: d.toISOString().slice(11, 19), [P.side === 'w' ? 'BlackElo' : 'WhiteElo']: String(P.level), Result: result })) ch.setHeader(k, v);
  if (P.tc) {
    ch.setHeader('TimeControl', P.tc); const h = ch.history(); while (ch.undo());
    h.forEach((s, i) => { ch.move(s); if (P.clks[i]) ch.setComment(`[%clk ${P.clks[i]}]`); });
  }
  const g = C.parseGame(ch.pgn()); g.hero = P.side; g.added = Date.now();
  const existing = D.byId(g.id);
  if (existing) return existing;
  db.games.unshift(g); return g;
}
