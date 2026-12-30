// «На скорость»: задачи на время, как Puzzle Storm на Lichess. Начинаем с лёгких, каждая решённая сложнее прошлой.
// Ошибка — задача проиграна, сразу следующая; три ошибки кончают забег. Рейтинг в задачах и повторения не трогаем.
import { Chess } from './lib/chess.js';
import * as C from './core.js';
import * as T from './tactics.js';
import { $t, isEn } from './i18n.js';

export const MINUTES = [3, 5], LIVES = 3;
// Первая задача на 600 ниже рейтинга, не легче 400; дальше +60 за каждую решённую.
export const startAim = r => Math.max(400, Math.round(r) - 600);
export const aimAt = (start, solved) => Math.min(2900, start + 60 * solved);
const rnd = a => a[Math.floor(Math.random() * a.length)];
// Задача поближе к цели, без повторов в забеге. Короткие решения в приоритете: тут важна скорость.
export function pickRush(list, aim, seen) {
  const ok = p => !seen.has(p.id) && p.mv.length <= 6;
  for (let d = 40; d < 3000; d *= 1.6) { const c = list.filter(p => ok(p) && Math.abs(p.r - aim) < d); if (c.length >= 5 || (c.length && d > 300)) return rnd(c); }
  return rnd(list.filter(p => !seen.has(p.id))) || rnd(list);
}
// Итог забега в db.rush: рекорды по режимам и последние забеги.
export function record(rush, min, n, at = Date.now()) {
  const r = rush || { best3: 0, best5: 0, runs: [] }, k = 'best' + min, was = r[k] || 0;
  r[k] = Math.max(was, n); r.runs = [...(r.runs || []), { at, min, n }].slice(-50);
  return { rush: r, best: n > was && n > 0, was };
}

let D = null; // помощники из app.js
let R = null; // идущий забег
export function init(deps) { D = deps; }
const $ = s => document.querySelector(s), main = () => $('#main');
const live = r => R === r && D.view() === 'train';
const mins = m => isEn ? m + (m === 1 ? ' minute' : ' minutes') : m + (m % 10 === 1 && m % 100 !== 11 ? ' минута' : m % 10 >= 2 && m % 10 <= 4 && (m % 100 < 12 || m % 100 > 14) ? ' минуты' : ' минут');
const clk = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export function stop() { if (R) { clearInterval(R.tick); R = null; } }
export const active = () => !!R;

// Экран выбора режима.
export function open() {
  stop();
  const rush = D.db().rush || {}, last = (rush.runs || []).slice(-8).reverse();
  main().scrollTop = 0;
  main().innerHTML = $t`<div class="egs rush"><div class="oph"><div><h1>На скорость</h1><p>Решай, пока идут часы. Первые задачи лёгкие, каждая следующая труднее. Один неверный ход, и задача не засчитана. Три ошибки, и забег окончен. Рейтинг в задачах от этого не меняется.</p></div><button class="btn" id="rbk">К тактике</button></div>
  <section class="duo">${MINUTES.map(m => $t`<div><b class="huge">${rush['best' + m] || 0}</b><h3>Рекорд за ${mins(m)}</h3><button class="btn pri" data-min="${m}">${mins(m)}</button></div>`).join('')}</section>
  ${last.length ? $t`<section><h2>Последние забеги</h2><p class="mut">${last.map(r => $t`${r.n} за ${r.min} мин`).join(' · ')}</p></section>` : ''}</div>`;
  $('#rbk').onclick = () => D.go('train');
  main().querySelectorAll('[data-min]').forEach(b => b.onclick = () => start(+b.dataset.min));
}

function start(min) {
  stop();
  const base = startAim(D.rating());
  const r = R = { min, base, n: 0, fails: [], seen: new Set(), log: [], end: 0, tick: 0, p: null, ch: null, i: 1, me: 'w', over: false };
  main().scrollTop = 0;
  main().innerHTML = $t`<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${D.ico('prev')}Тактика</button><span class="sp"></span><span>Рекорд <b class="num">${D.db().rush?.['best' + min] || 0}</b></span></div>
  <div class="rclk"><b class="num" id="rclk" role="timer" aria-label="Осталось времени">${clk(min * 6e4)}</b><span><b class="num" id="rn">0</b> решено</span></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b id="rside"></b><span class="sp"></span><span class="rlv" id="rlv" aria-label="Ошибок 0 из ${LIVES}">${'<i></i>'.repeat(LIVES)}</span></div><span class="sq" id="log"></span></div>
  <div class="acts" id="acts"><button id="rquit">Закончить</button></div></section></div>`;
  $('#back').onclick = () => D.go('train');
  $('#rquit').onclick = () => finish(r, $t('Забег остановлен'));
  r.cg = D.makeBoard($('#board'), (from, to) => move(r, from, to));
  D.mark('t'); // забег — тоже тренировка тактики
  next(r);
}

function draw(r) {
  $('#rn').textContent = r.n;
  const lv = $('#rlv'); lv.innerHTML = Array.from({ length: LIVES }, (_, i) => `<i class="${i < r.fails.length ? 'x' : ''}"></i>`).join(''); lv.setAttribute('aria-label', $t`Ошибок ${r.fails.length} из ${LIVES}`);
  $('#log').innerHTML = r.log.slice(-40).map(ok => `<i class="${ok ? 'known' : ''}"></i>`).join('');
}

function next(r) {
  if (!live(r) || r.over) return;
  const p = r.p = pickRush(T.all(), aimAt(r.base, r.n), r.seen); r.seen.add(p.id);
  r.ch = new Chess(p.fen); r.i = 1; r.me = p.fen.split(' ')[1] === 'w' ? 'b' : 'w';
  $('#rside').innerHTML = $t`${D.cs(r.me)} Ход ${r.me === 'w' ? $t('белых') : $t('чёрных')} <span class="mut">· задача на ${p.r}</span>`;
  D.setBoard(r.cg, p.fen, { orient: D.col(r.me), movable: false });
  D.sleep(r.end ? 250 : 500).then(() => {
    if (R !== r || r.p !== p || r.over) return;
    const u = r.ch.move(C.uciMove(p.mv[0]));
    D.setBoard(r.cg, r.ch.fen(), { last: u.lan, orient: D.col(r.me), shapes: [D.arrow(u.lan, 'foe')] });
    if (!r.end) { r.end = performance.now() + r.min * 6e4; r.tick = setInterval(() => tick(r), 100); }
    D.slab({ inv: true, big: r.n ? $t('Дальше') : $t('Поехали'), label: r.ch.inCheck() ? $t('Тебе шах. Найди лучший ответ') : $t('Найди лучший ответ') });
  });
}

function tick(r) {
  if (R !== r) return clearInterval(r.tick);
  if (D.view() !== 'train') return stop();
  const left = r.end - performance.now(), el = $('#rclk');
  if (el) { el.textContent = clk(left); el.classList.toggle('low', left < 15e3); }
  if (left <= 0) finish(r, $t('Время вышло'));
}

async function move(r, from, to) {
  if (R !== r || r.over) return;
  const p = r.p, u = await D.promoIfNeeded(r.ch.fen(), from, to);
  if (R !== r || r.p !== p || r.over) return;
  if (!u) return D.setBoard(r.cg, r.ch.fen(), { last: r.ch.history({ verbose: true }).at(-1)?.lan, orient: D.col(r.me) });
  const mate = u.san.endsWith('#');
  if (u.lan === p.mv[r.i] || mate) {
    r.ch.move(C.uciMove(u.lan)); D.setBoard(r.cg, r.ch.fen(), { last: u.lan, orient: D.col(r.me), movable: false });
    if (mate || !p.mv[r.i + 1]) { r.n++; r.log.push(true); draw(r); return next(r); }
    await D.sleep(220); if (R !== r || r.p !== p || r.over) return;
    const v = r.ch.move(C.uciMove(p.mv[r.i + 1])); r.i += 2;
    return D.setBoard(r.cg, r.ch.fen(), { last: v.lan, orient: D.col(r.me) });
  }
  // Ошибка: задачу не засчитываем, запоминаем позицию до хода соперника, чтобы потом разобрать.
  D.sound.play('low');
  r.fails.push(p); r.log.push(false); draw(r);
  D.setBoard(r.cg, u.after, { last: u.lan, orient: D.col(r.me), movable: false, shapes: [D.arrow(p.mv[r.i], 'best')] });
  if (r.fails.length >= LIVES) return finish(r, $t('3 ошибки'));
  D.slab({ big: $t('Мимо'), label: $t('Задача не засчитана') });
  await D.sleep(700); next(r);
}

function finish(r, why) {
  if (r.over) return;
  r.over = true; clearInterval(r.tick);
  const db = D.db(), res = record(db.rush, r.min, r.n); db.rush = res.rush; D.save();
  D.sound.play('end');
  if (!live(r)) return;
  r.cg.set({ movable: { color: undefined, dests: new Map() } });
  if (why === $t('Время вышло')) $('#rclk').textContent = '0:00';
  D.slab({ cls: res.best ? 'win' : undefined, inv: !res.best, big: String(r.n), label: `${why}. ${res.best ? $t('Новый рекорд!') : $t`Рекорд за ${mins(r.min)}: ${db.rush['best' + r.min]}`}`,
    text: $t`<p>Решено ${r.n}, последняя задача на ${aimAt(r.base, Math.max(0, r.n - 1))}. ${r.fails.length ? $t('Ошибки ниже, каждую можно разобрать на доске.') : $t('Без единой ошибки.')}</p>` });
  $('.task').innerHTML = r.fails.length ? $t`<h3>Ошибки</h3><div class="rfl">${r.fails.map((p, i) => $t`<button data-i="${i}">Задача на ${p.r}<span class="mut">${[...p.k].map(k => T.KINDS[k]?.name).filter(Boolean)[0] || ''}</span></button>`).join('')}</div>` : $t('<p class="mut">Ошибок не было.</p>');
  $('.task').querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
    const p = r.fails[+b.dataset.i], ch = new Chess(p.fen); ch.move(C.uciMove(p.mv[0])); stop(); D.openBoard(ch.fen());
  });
  $('#acts').innerHTML = $t('<button id="rmenu">К выбору</button><button class="pri" id="ragain">Ещё раз</button>');
  $('#rmenu').onclick = open; $('#ragain').onclick = () => start(r.min); $('#ragain').focus({ focusVisible: false });
}
