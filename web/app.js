import { Chess, DEFAULT_POSITION } from './lib/chess.js';
import { Chessground } from './lib/chessground.min.js';
import { host, Engine } from './engine.js';
import * as C from './core.js';
import { cc, connect, openMonth, refresh, KIND, tcText, dayKey } from './chesscom.js';
import { li, liConnect, liRefresh } from './lichess.js';
import { maia, LEVELS, nearest, adjustRating, BROWSER } from './maia.js';
// В веб-версии Maia нет: вместо неё играет ослабленный Stockfish.
const FOE = BROWSER ? 'Stockfish' : 'Maia';
import { OPENINGS } from './openings.js';
import { ENDGAMES, GROUPS } from './endgames.js';
import * as T from './tactics.js';
import { sound } from './sound.js';
import * as Tm from './time.js';
import * as R from './repertoire.js';
import * as Rush from './rush.js';
import * as Backup from './backup.js';

const $ = s => document.querySelector(s), main = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
// Значки фигур в нотации рисуем силуэтами с доски.
const FG = { '♔': ['k', 'король'], '♕': ['q', 'ферзь'], '♖': ['r', 'ладья'], '♗': ['b', 'слон'], '♘': ['n', 'конь'] };
const rich = s => esc(s).replace(/([♔♕♖♗♘])(\S*)/g, (_, c, t) => `<span class="nw"><i class="fg ${FG[c][0]}" role="img" aria-label="${FG[c][1]}"></i>${t}</span>`);
// phone — умолчание веб-версии: телефону 1 с на позицию слишком долго, ошибки потом уточняются точнее (refine).
const PRESETS = { phone: ['Телефон', 300], fast: ['Быстро', 400], normal: ['Обычно', 1000], deep: ['Глубоко', 3000] };
const BOARDS = { graphite: 'Графит', wood: 'Дерево', green: 'Зелёная', blue: 'Синяя' };
const DAY = 864e5, INTERVAL = [0, 1, 3, 7, 16, 35];
const LOUD = new Set(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']);
const chip = c => `<i class="chip ${LOUD.has(c) ? '' : 'qt'}" style="--c:${C.CLS[c].c}" title="${C.CLS[c].name}">${C.CLS[c].g}</i>`;
const cs = c => `<i class="cs ${c}"></i>`;
const plural = (n, a, b, c) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
const ICO = { first: 'M3 2h3v14H3zM16 2v14L7 9z', prev: 'M14 2v14L4 9z', next: 'M4 2v14l10-7z', last: 'M12 2h3v14h-3zM2 2v14l9-7z', flip: 'M5 1l4 5H6v7H4V6H1zM13 17l-4-5h3V5h2v7h3z' };
const ico = k => `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${ICO[k]}"/></svg>`;

let db = { games: [], nicks: [], ccNick: '', liNick: '', preset: 'normal', srs: {}, theme: 'auto', board: 'graphite', level: 'auto', device: 'gpu', play: null, auto: true, sound: true, tac: null, days: {}, plan: null, seen: null };
let book = {}, view = 'library', queue = [], running = null;
let cur = null;      // открытая партия
let ply = 0;         // сколько полуходов сделано
let vari = null;     // { base, line:[{san,uci,fen}], idx }
let flip = false, cg = null, live = null;
let tab = 'day', editNick = false;

// ---------- хранение ----------
let saveT;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => host.send('save ' + JSON.stringify(db)), 250); };
let toastT;
function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 4200); }
const engine = new Engine(m => toast('Движок не запустился: ' + m));
host.on('savefail', m => toast('Не удалось сохранить данные: ' + m));
host.on('saved', () => {});
maia.onFallback = () => toast('Видеокарта не подошла, Maia считает на процессоре');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let demoId = 0; // растёт, когда показ варианта на доске надо прервать
let follow = false, tipT = 0; // доска идёт за разбором, пока пользователь сам не листает ходы; таймер подсказок экрана разбора

// ---------- тема ----------
const sysDark = matchMedia('(prefers-color-scheme: dark)');
const themeNow = () => db.theme === 'auto' ? (sysDark.matches ? 'black' : 'white') : db.theme;
function applyTheme(animate) {
  const t = themeNow(), root = document.documentElement;
  const set = () => { root.dataset.theme = t; root.dataset.board = db.board; host.send(`theme ${db.theme} ${t}`); };
  if (animate && root.dataset.theme !== t && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(set); else set();
}
sysDark.onchange = () => { if (db.theme === 'auto') applyTheme(true); };
$('#theme').onclick = () => { db.theme = themeNow() === 'black' ? 'white' : 'black'; save(); applyTheme(true); };

const heroOf = g => { const n = db.nicks.map(x => x.toLowerCase()); return n.includes(g.white.toLowerCase()) ? 'w' : n.includes(g.black.toLowerCase()) ? 'b' : null; };
const byId = id => db.games.find(g => g.id === id);
const score = (g, side = g.hero) => g.result === '1/2-1/2' ? 'd' : g.result === '*' || !side ? 'x' : (g.result === '1-0') === (side === 'w') ? '1' : '0';

// ---------- импорт ----------
function importText(text) {
  text = text.trim();
  if (!text) return;
  if (/^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7} [wb]/.test(text)) {
    const f = text.split(/\s+/); while (f.length < 6) f.push(['', '', '-', '-', '0', '1'][f.length]);
    try { new Chess(f.join(' ')); } catch { return toast('Такая FEN-позиция невозможна'); }
    return openBoard(f.join(' '));
  }
  let added = 0, dup = 0, err = '', bad = 0, last = null;
  for (const p of C.splitPgn(text)) {
    try {
      const g = C.parseGame(p), old = byId(g.id);
      if (old) { dup++; last = old; continue; }
      g.hero = heroOf(g); g.added = Date.now(); db.games.unshift(g); added++; last = g;
    } catch (e) { bad++; err ||= e.message; }
  }
  if (added) save();
  toast([added && 'Добавлено: ' + added, dup && 'уже были: ' + dup, bad && `не прочитано: ${bad} (${err.slice(0, 120)})`].filter(Boolean).join(', '));
  if (added + dup === 1) openGame(last); else if (added) { tab = 'all'; go('library'); }
}
function openBoard(fen = DEFAULT_POSITION) {
  cur = { id: 'free' + Math.random(), free: true, white: 'Белые', black: 'Чёрные', start: fen, moves: [], result: '*' };
  ply = 0; vari = { base: 0, line: [], idx: 0 }; flip = fen.split(' ')[1] === 'b'; go('review');
}
function openGame(g, at = 0) {
  cur = g; ply = at; vari = null; flip = g.hero === 'b'; follow = !g.an && !at;
  if (g.fresh) { g.fresh = false; save(); }
  if (!g.an && running?.id !== g.id) {
    // Открытая партия важнее любого другого разбора: тот уступает место и начнётся заново после неё.
    queue = queue.filter(id => id !== g.id);
    if (running) { running.stop = true; running.job?.cancel(); queue.unshift(running.id); }
    enqueue([g.id], true);
  }
  go('review'); if (stale(g)) backfill(g);
}

// ---------- Maia: как сыграли бы люди ----------
// Уровень стороны: рейтинг из партии, для своих ходов его можно задать вручную.
function sideLevel(g, c) {
  if (c === g.hero && db.level !== 'auto') return +db.level;
  const [a, b] = c === 'w' ? [g.we, g.be] : [g.be, g.we];
  const raw = +a || +b;
  if (!raw) return nearest(db.level === 'auto' ? 1500 : +db.level);
  const isCC = /chess\.com/i.test(g.url || '');
  return nearest(adjustRating(raw, isCC));
}
function heroLevel() {
  if (db.level !== 'auto') return +db.level;
  const g = [...db.games].filter(g => g.hero && +(g.hero === 'w' ? g.we : g.be)).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  return g ? nearest(+(g.hero === 'w' ? g.we : g.be)) : 1500;
}
const old = g => !!g?.an && g.an.v !== C.VERSION;
const stale = g => !!g?.an && (old(g) || !g.an.mz || g.an.mz.w !== sideLevel(g, 'w') || g.an.mz.b !== sideLevel(g, 'b'));
const posAt = (g, i) => `fen ${g.start}` + (i ? ' moves ' + g.moves.slice(0, i).join(' ') : '');
// hp — доля людей, сыгравших бы как в партии, hb — нашедших лучший ход, ht — три самых частых хода.
async function human(g) {
  const an = g.an, mvs = C.replay(g), lv = { w: sideLevel(g, 'w'), b: sideLevel(g, 'b') }, out = [];
  for (const c of ['w', 'b']) for (let i = 0; i < mvs.length; i++) {
    if (mvs[i].color !== c) continue;
    const p = await maia.policy(lv[c], posAt(g, i));
    if (!p || g.an !== an) return false;
    const of = u => p.find(x => x[0] === u)?.[1] ?? 0, top = an.ev[i].lines?.[0]?.pv[0];
    out[i] = { hp: of(mvs[i].lan), hb: top ? of(top) : null, ht: p.slice(0, 3) };
  }
  an.notes.forEach((n, i) => Object.assign(n, out[i])); an.mz = lv;
  return true;
}
let filling = false;
async function backfill(first) {
  if (filling) return;
  filling = true; let any = false;
  for (const g of [...(first ? [first] : []), ...db.games]) {
    if (running) break;
    if (old(g)) { C.refresh(g, book); any = true; save(); if (view === 'review' && cur?.id === g.id) update(); await sleep(0); }
    if (!maia.dead && stale(g) && await human(g)) { any = true; save(); if (view === 'review' && cur?.id === g.id) update(); }
  }
  filling = false;
  if (any && view === 'progress') render();
}
const share = p => p < 1 ? 'меньше 1%' : Math.round(p) + '%';
const typical = n => n.hp >= 15, slip = n => n.hp != null && n.hp < 5;
function humanText(n, lv) {
  if (n.hp == null || n.cls === 'book' || n.cls === 'forced') return '';
  if (C.isBad(n.cls)) return (typical(n) ? `<b>Типичная ошибка:</b> на уровне ${lv} так играют ${share(n.hp)}.` : slip(n) ? `<b>Случайный промах:</b> на уровне ${lv} так играют ${share(n.hp)}.` : `На уровне ${lv} так играют <b>${share(n.hp)}</b>.`) + (n.hb != null ? ` Лучший ход находят ${share(n.hb)}.` : '');
  return `На уровне ${lv} этот ход находят <b>${share(n.hp)}</b>.`;
}

// ---------- анализ ----------
function enqueue(ids, front) { queue = front ? [...ids, ...queue] : [...queue, ...ids.filter(i => !queue.includes(i))]; runQueue(); }
async function runQueue() {
  if (running) return;
  while (queue.length) {
    const g = byId(queue.shift());
    if (!g) continue;
    running = { id: g.id, i: 0, n: g.moves.length + 1, ev: [], at: -1, t0: Date.now(), tip: Math.floor(Math.random() * 1e3) };
    jobLabel(); if (view === 'library') drawList();
    try {
      let ev = await analyse(g, db.preset);
      if (ev && PRESETS[db.preset][1] < 1000 && !await refine(g, ev)) ev = null;
      if (ev && byId(g.id)) {
        const an = C.finish(g, ev, book), mvs = C.replay(g);
        for (const [i, n] of an.notes.entries()) if (n.sac) {
          if (running.stop) { ev = null; break; }
          const job = engine.search({ pos: `fen ${mvs[i].after} moves ${n.sac.uci}`, turn: mvs[i].color, movetime: PRESETS[db.preset][1], multipv: 1 });
          running.job = job;
          const r = await job.promise;
          running.job = null;
          if (running.stop) { ev = null; break; }
          if (r?.length) C.explainSac(n, mvs[i].after, r[0]);
        }
        if (ev && !running.stop) { g.an = { ...an, preset: db.preset }; await human(g); save(); }
      }
    } catch (e) { console.error(e); toast('Ошибка анализа: ' + e.message); }
    running = null; jobLabel();
    if (view === 'library') { drawCC(); drawList(); } else if (view === 'progress' || view === 'today' || (view === 'review' && cur?.id === g.id)) render();
  }
  backfill();
}
// Быстрый разбор (меньше 1 с на позицию) пересчитывает точнее только позиции вокруг ошибок, зевков и упущенных шансов.
async function refine(g, ev) {
  const mvs = C.replay(g), ids = new Set();
  C.finish(g, ev, book).notes.forEach((q, i) => { if (['mistake', 'blunder', 'miss'].includes(q.cls)) ids.add(i).add(i + 1); });
  const todo = [...ids].filter(i => ev[i]?.lines).sort((a, b) => b - a).slice(0, 12);
  running.fix = todo.length; running.fixed = 0;
  for (const i of todo) {
    if (running.stop) return false;
    running.at = i;
    const job = engine.search({ pos: `fen ${g.start}` + (i ? ' moves ' + g.moves.slice(0, i).join(' ') : ''), turn: i ? mvs[i - 1].after.split(' ')[1] : g.start.split(' ')[1], movetime: 1000 });
    running.job = job;
    const res = await job.promise;
    running.job = null;
    if (running.stop) return false;
    if (res?.length) { const b = res[0]; ev[i] = { ...(b.mate != null ? { mate: b.mate } : { cp: b.cp }), lines: res, only: ev[i].only }; }
    running.fixed++;
    if (view === 'review' && cur?.id === g.id) { drawProgress(); drawGraph(); if (ply === i && !vari) { live = ev[i]; drawEval(); } }
  }
  return true;
}
// Идём с конца партии: найденное в поздних позициях остаётся в хеше движка и помогает оценить ранние.
async function analyse(g, preset) {
  const mvs = C.replay(g), ev = running.ev, n = mvs.length, ch = new Chess(g.start);
  let bookEnd = 0;
  while (bookEnd < n && book[C.epd(mvs[bookEnd].after)] !== undefined) bookEnd++;
  for (const u of g.moves) ch.move(C.uciMove(u));
  for (let i = n; i >= 0; i--) {
    if (running.stop) return null;
    const t = C.terminal(ch);
    running.at = i;
    if (t && (i === n || ch.isGameOver() && !ch.isThreefoldRepetition())) ev[i] = t;
    else {
      const only = ch.moves().length === 1;
      const next = ev[i + 1];
      if (only && i < n && next?.cp != null) {
        const pv = [mvs[i].lan, ...(next.lines?.[0]?.pv || [])];
        ev[i] = { cp: next.cp, lines: [{ cp: next.cp, depth: next.lines?.[0]?.depth || 1, pv }], only: true };
      } else {
        if (view === 'review' && cur?.id === g.id && follow && !vari && ply !== i) { ply = i; update(); }
        const inBook = i < bookEnd - 1;
        const mt = only ? Math.min(150, PRESETS[preset][1]) : inBook ? Math.min(120, PRESETS[preset][1]) : PRESETS[preset][1];
        const mpv = (only || inBook) ? 1 : 3;
        const job = engine.search({
          pos: `fen ${g.start}` + (i ? ' moves ' + g.moves.slice(0, i).join(' ') : ''), turn: ch.turn(), movetime: mt, multipv: mpv, newGame: running.i === 0,
        });
        running.job = job;
        const res = await job.promise;
        running.job = null;
        if (running.stop) return null;
        if (!res?.length) throw new Error('движок не вернул оценку');
        const { pv, depth, ...score } = res[0];
        ev[i] = { ...score, lines: res, only };
      }
    }
    ch.undo();
    running.i = n - i + 1; jobLabel();
    if (view === 'review' && cur?.id === g.id) { drawProgress(); drawGraph(); if (ply === i && !vari) { live = ev[i]; drawEval(); } }
  }
  return ev;
}
function jobLabel() {
  $('#job').textContent = running ? `Разбираю ${running.i} из ${running.n}` + (queue.length ? `, в очереди ${queue.length}` : '') : '';
  const b = $('#jobbar'); b.classList.toggle('on', !!running); if (running) b.style.setProperty('--p', 100 * running.i / running.n + '%');
  const w = $('.ac.run'); if (w && running) w.textContent = Math.round(100 * running.i / running.n) + '%';
  $('#due').textContent = duePuzzles().length + dueTacs().length || ''; $('#dueop').textContent = dueLines().length + R.due().length || ''; $('#dueeg').textContent = dueEndings().length || '';
}

// ---------- доска ----------
const dests = ch => { const m = new Map(); for (const x of ch.moves({ verbose: true })) { if (!m.has(x.from)) m.set(x.from, []); m.get(x.from).push(x.to); } return m; };
const col = c => c === 'w' ? 'white' : 'black';
const BRUSH = { best: { key: 'best', color: '#4f9a1c', opacity: .95, lineWidth: 13 }, live: { key: 'live', color: '#0d0d0e', opacity: .6, lineWidth: 11 }, foe: { key: 'foe', color: '#e3321f', opacity: .95, lineWidth: 13 } };
function makeBoard(el, onMove) {
  return Chessground(el, {
    coordinates: true, animation: { duration: 180 }, highlight: { lastMove: true, check: true }, premovable: { enabled: false },
    movable: { free: false, showDests: true, events: { after: onMove } }, drawable: { enabled: true, eraseOnMovablePieceClick: true, brushes: BRUSH },
  });
}
function setBoard(board, fen, { last, orient, shapes = [], movable = true, cls }) {
  const ch = new Chess(fen), mark = cls && (LOUD.has(cls) || cls === 'best') && last, was = board.shown;
  board.shown = fen;
  // Звук только у хода вперёд: шаг назад и прыжок по партии проходят молча.
  if (was && last && was !== fen) try { const m = new Chess(was).move(C.uciMove(last)); if (m.after === fen) sound.move(m); } catch { /* другая позиция */ }
  board.set({
    fen, turnColor: col(ch.turn()), orientation: orient, check: ch.inCheck(), lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : undefined,
    movable: { color: movable ? col(ch.turn()) : undefined, dests: movable ? dests(ch) : new Map() },
    highlight: { custom: new Map(mark && LOUD.has(cls) ? [[last.slice(0, 2), 'v v-' + cls], [last.slice(2, 4), 'v v-' + cls]] : []) },
  });
  board.setAutoShapes(shapes);
}
async function promoIfNeeded(fen, from, to) {
  const ch = new Chess(fen), all = ch.moves({ verbose: true }).filter(m => m.from === from && m.to === to);
  if (!all[0]?.promotion) return all[0];
  const d = $('#promo');
  d.innerHTML = '<div>' + [['q', 'Ферзь'], ['r', 'Ладья'], ['b', 'Слон'], ['n', 'Конь']].map(([p, t]) => `<button value="${p}" aria-label="${t}" style="background-image:url(pieces/${ch.turn()}${p.toUpperCase()}.svg)"></button>`).join('') + '</div>';
  d.showModal();
  const p = await new Promise(r => { d.onclick = e => { const b = e.target.closest('button'); if (b) { r(b.value); d.close(); } }; d.onclose = () => r(null); });
  return all.find(m => m.promotion === p) || null;
}
const arrow = (u, brush = 'best') => ({ orig: u.slice(0, 2), dest: u.slice(2, 4), brush });
// Знак стоит в углу поля, внутри доски: у краёв ничего не обрезается.
const badgeShape = (sq, c) => ({ orig: sq, customSvg: { html: `<g transform="translate(65 0)"><rect width="35" height="35" fill="${C.CLS[c].c}"/><text x="17" y="25" text-anchor="middle" font-family="Unb,Segoe UI Symbol" font-weight="800" font-size="${C.CLS[c].g.length > 1 ? 18 : 21}" letter-spacing="-1" fill="#0d0d0e">${C.CLS[c].g}</text></g>` } });

// ---------- разбор ----------
function position() {
  const mvs = C.replay(cur);
  if (vari?.idx) { const v = vari.line[vari.idx - 1]; return { fen: v.fen, last: v.uci }; }
  const m = mvs[ply - 1];
  return { fen: m ? m.after : cur.start, last: m?.lan };
}
function posCmd() {
  const mv = [...cur.moves.slice(0, vari ? vari.base : ply), ...(vari ? vari.line.slice(0, vari.idx).map(x => x.uci) : [])];
  return `fen ${cur.start}` + (mv.length ? ' moves ' + mv.join(' ') : '');
}
const evalNow = () => vari?.idx || !cur.an ? live : cur.an.ev[ply];
const atReport = () => !!cur.an && ply === 0 && !vari;

// Плашка вердикта: главный элемент экрана разбора и тренировки.
function slab({ big = '', label = '', text = '', cls, inv, more = '', html }) {
  const el = $('#coach'); if (!el) return;
  const tall = el.classList.contains('tall'), loud = cls && (LOUD.has(cls) || cls === 'win'), c = cls === 'win' ? C.CLS.best.c : loud ? C.CLS[cls].c : '';
  const len = big.replace(/<i[^>]*><\/i>/g, 'Ж').replace(/<[^>]+>|&#\d+;/g, '').length;
  el.className = (tall ? 'slab tall' : 'slab') + (loud ? ' loud' : inv ? ' inv' : ''); el.style.setProperty('--c', c);
  el.innerHTML = html ?? `${loud && cls !== 'win' ? `<i class="gl" aria-hidden="true">${C.CLS[cls].g}</i>` : ''}<div class="big${len > 9 ? ' xs' : len > 6 || /[а-яё]{6}/i.test(big) ? ' s' : ''}">${big}</div><div class="lb">${label}</div>${text ? `<div class="tx">${text}</div>` : ""}${more}`;
}

function renderReview() {
  if (!cur) {
    main.innerHTML = '<div class="blank"><h1>Выбери партию</h1><p class="mut">Открой любую со вкладки «Партии» или поставь свою позицию на пустой доске.</p><div class="row"><button class="btn pri" id="tolib">К партиям</button><button class="btn" id="fr">Пустая доска</button></div></div>';
    $('#tolib').onclick = () => go('library'); $('#fr').onclick = () => openBoard(); return;
  }
  const busy = running?.id === cur.id;
  main.innerHTML = `<div class="play"><div class="board" id="board"></div><div class="bar" id="bar"><i></i><span class="num"></span></div>
  <section class="side"><div class="pl" id="top"></div><div class="slab" id="coach" aria-live="polite"></div><div id="graph"></div>
  <div class="low"><div id="lines"></div><div id="moves"></div></div>
  <div class="ctl"><button data-k="Home" title="В начало (Home)">${ico('first')}</button><button data-k="ArrowLeft" title="Назад (←)">${ico('prev')}</button><button data-k="ArrowRight" title="Вперёд (→)">${ico('next')}</button><button data-k="End" title="В конец (End)">${ico('last')}</button><button data-k="f" title="Перевернуть доску (F)">${ico('flip')}</button><button id="fen" title="Скопировать позицию">FEN</button>${cur.free ? '' : `<button id="pgnout" title="Скопировать PGN с разбором">PGN</button><button id="re" title="Разобрать партию заново" ${busy ? 'disabled' : ''}>Заново</button>`}</div>
  <div class="pl" id="bot"></div></section></div>`;
  cg = makeBoard($('#board'), onUserMove);
  main.querySelectorAll('.ctl [data-k]').forEach(b => b.onclick = () => key(b.dataset.k));
  $('.side').onclick = e => { const b = e.target.closest('[data-h]'); if (b) setHero(cur, cur.hero === b.dataset.h ? null : b.dataset.h); };
  if ($('#re')) $('#re').onclick = () => { cur.an = null; follow = true; enqueue([cur.id], true); renderReview(); };
  $('#fen').onclick = () => navigator.clipboard.writeText(position().fen).then(() => toast('Позиция скопирована'), () => toast(position().fen));
  if ($('#pgnout')) $('#pgnout').onclick = () => { const p = C.exportPgn(cur); navigator.clipboard.writeText(p).then(() => toast('PGN с разбором скопирован'), () => toast('Не удалось скопировать PGN')); };
  drawGraph(); drawMoves(); update();
}
function setHero(g, side) {
  g.hero = side;
  const name = side === 'w' ? g.white : side === 'b' ? g.black : '';
  if (name && !['Белые', 'Чёрные'].includes(name) && !db.nicks.some(n => n.toLowerCase() === name.toLowerCase())) {
    db.nicks.push(name);
    for (const o of db.games) o.hero ??= heroOf(o);
    toast(`Запомнил: ${name} — это ты`);
  }
  flip = side === 'b'; save(); jobLabel(); update();
}
function drawProgress() {
  if (!$('#coach') || cur.an || vari?.idx) return;
  const r = running?.id === cur.id ? running : null; anlTick();
  if (!r) return slab({ big: 'В очереди', label: 'Начну, как только закончу предыдущую', text: '<p class="mut">Ходы уже можно листать.</p>' });
  // Экран разбора: процент, позиция, которую сейчас считает движок, её оценка, резкие повороты и сменяющиеся советы.
  const fix = r.fix != null, quick = PRESETS[db.preset][1] < 1000, n = cur.moves.length, ev = r.ev, mvs = C.replay(cur);
  const pc = Math.min(100, Math.round(quick ? 90 * r.i / r.n + (fix ? 10 * r.fixed / Math.max(1, r.fix) : 0) : 100 * r.i / r.n));
  const at = ev[r.at] || r.at >= n ? r.at : r.at + 1, m = mvs[at - 1];
  let turns = 0; for (let j = 0; j < n; j++) if (ev[j] && ev[j + 1] && Math.abs(C.win(ev[j + 1]) - C.win(ev[j])) >= 20) turns++;
  const t = (Date.now() - r.t0) / 1e3, left = !fix && r.i >= 3 ? Math.round(t / r.i * (r.n - r.i) * (quick ? 1.15 : 1)) : 0;
  const sub = fix ? `${r.fixed} из ${r.fix} спорных позиций` : `${r.i} из ${r.n} позиций` + (left > 4 ? `, ещё ≈ ${left > 90 ? Math.round(left / 60) + ' мин' : left + ' с'}` : '');
  const tl = TIPS(), tip = tl[(r.tip + Math.floor(Date.now() / 6000)) % tl.length];
  // Каркас строим один раз и дальше меняем части: так полоса плавно растёт, а совет не мигает.
  let el = $('#coach .anl');
  if (!el) {
    slab({ html: '<div class="anl"><div class="anl-h"><b class="anl-pc num"></b><span class="anl-st"><b></b><span></span></span></div><div class="anl-bar"><i></i></div><div class="anl-row"><span></span><b class="num"></b><em></em></div><p class="anl-tip"></p><button class="btn" id="fol">Следить за разбором</button></div>' });
    el = $('#coach .anl'); $('#fol').onclick = () => { follow = true; drawProgress(); };
  }
  const q = s => el.querySelector(s), tp = q('.anl-tip');
  q('.anl-pc').innerHTML = `${pc}<small>%</small>`; q('.anl-st b').textContent = fix ? 'Уточняю ошибки' : 'Разбираю с конца'; q('.anl-st span').textContent = sub;
  q('.anl-bar i').style.width = pc + '%';
  q('.anl-row span').innerHTML = at > 0 && m ? rich(C.numbered(m.before, [m.san])) : 'Начальная позиция'; q('.anl-row b').textContent = C.evText(ev[at]);
  q('.anl-row em').textContent = turns ? plural(turns, 'резкий поворот', 'резких поворота', 'резких поворотов') : '';
  if (tp.textContent !== tip) { tp.textContent = tip; tp.classList.remove('in'); void tp.offsetWidth; tp.classList.add('in'); }
  $('#fol').hidden = follow;
  // Доска показывает позицию, которую сейчас считает движок (пока пользователь сам не листает ходы).
  if (follow && !vari && r.at != null && ply !== r.at && $('#board')) { ply = r.at; update(); }
}
let tips = null;
const TIPS = () => tips ||= Object.values(C.THEMES).flatMap(t => t.tips);
// Пока открыт экран разбора, раз в 3 секунды обновляем время и совет. Сам останавливается, когда разбор кончился или экран сменился.
function anlTick() {
  if (tipT) return;
  tipT = setInterval(() => {
    if (view !== 'review' || !cur || cur.an || cur.free || (running?.id !== cur.id && !queue.includes(cur.id))) { clearInterval(tipT); tipT = 0; return; }
    drawProgress();
  }, 3000);
}
function drawReport() {
  const an = cur.an, name = an.opening?.[1] || 'Партия разобрана';
  slab({ inv: true, html: `<div class="rep"><h2>${esc(name)}</h2><div class="two">${['w', 'b'].map(c => `<div><b>${an.acc[c] ?? '–'}</b><span>Точность, ${c === 'w' ? 'белые' : 'чёрные'}</span></div>`).join('')}</div></div>` });
}
function update() {
  if (!$('#board')) return;
  const p = position(), an = cur.an, mvs = C.replay(cur);
  const off = !!vari?.idx || cur.free;
  const note = !off && an && ply ? an.notes[ply - 1] : null, m = mvs[ply - 1];
  const shapes = [];
  if (note) {
    shapes.push(badgeShape(m.to, note.cls));
    const top = an.ev[ply - 1].lines?.[0]?.pv[0];
    if (top && top !== m.lan && !m.san.endsWith('#') && !['book', 'forced'].includes(note.cls)) shapes.unshift(arrow(top));
    const hit = C.isSerious(note.cls) && an.ev[ply].lines?.[0]?.pv[0]; // красным — чем соперник может наказать
    if (hit) shapes.unshift(arrow(hit, 'foe'));
  }
  const foe = vari?.foe && vari.idx && p.fen.split(' ')[1] !== vari.foe;
  setBoard(cg, p.fen, { last: p.last, orient: flip ? 'black' : 'white', shapes, cls: note?.cls ?? (foe ? 'blunder' : undefined) });

  const pl = c => {
    const nm = c === 'w' ? cur.white : cur.black, el = c === 'w' ? cur.we : cur.be, i = ply - ((ply % 2 === 1) === (c === 'w') ? 1 : 2);
    const clk = cur.clocks?.[i];
    return `${cs(c)}<b class="nm">${esc(nm)}</b><span class="mut">${esc(el)}</span>${cur.free ? '' : `<button class="me" data-h="${c}" aria-pressed="${cur.hero === c}">Это я</button>`}<span class="sp"></span>${clk ? `<span class="clk num">${esc(clk.replace(/^0:/, ''))}</span>` : ''}${an ? `<span class="acc" title="Точность">${an.acc[c] ?? '–'}</span>` : ''}`;
  };
  $('#top').innerHTML = pl(flip ? 'w' : 'b'); $('#bot').innerHTML = pl(flip ? 'b' : 'w');

  // Живой анализ нужен там, где нет готовой оценки.
  if (off || (!an && running?.id !== cur.id && !queue.includes(cur.id))) startLive(p); else { stopLive(); if (!an) live = running?.id === cur.id ? running.ev[ply] : null; }
  drawEval(); drawCoach(note, m);
  document.querySelectorAll('.mv.on').forEach(x => x.classList.remove('on'));
  const b = document.querySelector(`.mv[data-i="${vari ? 'v' + vari.idx : ply}"]`), bx = $('#moves');
  if (b) { b.classList.add('on'); if (b.offsetTop < bx.scrollTop || b.offsetTop > bx.scrollTop + bx.clientHeight - 34) bx.scrollTop = b.offsetTop - bx.clientHeight / 2; } else bx.scrollTop = 0;
  const c = $('.graph .cur'); if (c) c.style.left = 100 * ply / Math.max(1, mvs.length) + '%';
}
let liveKey = '';
function stopLive() { liveKey = ''; engine.cancelLive(); }
function startLive(p) {
  const k = posCmd(); if (k === liveKey) return;
  liveKey = k; live = null;
  const ch = new Chess(p.fen), t = C.terminal(ch);
  if (t) { engine.cancelLive(); live = t; return; }
  let raf = 0;
  const upd = lines => { if (liveKey !== k) return; const { pv, depth, ...s } = lines[0]; live = { ...s, lines }; raf ||= requestAnimationFrame(() => { raf = 0; if (liveKey !== k || !$('#board')) return; drawEval(); if (vari?.idx || cur.free) { cg.setAutoShapes([arrow(lines[0].pv[0], 'live')]); drawCoach(null); } }); };
  engine.search({ pos: k, turn: ch.turn(), movetime: 6000, live: true, onInfo: upd }).promise.then(l => l?.length && upd(l));
}
function drawEval() {
  const e = evalNow(), bar = $('#bar'); if (!bar) return;
  const w = e ? C.win(e) : 50, i = bar.firstElementChild, s = bar.lastElementChild;
  bar.classList.toggle('flip', flip); i.style.setProperty('--w', w + '%');
  const low = (w >= 50) !== flip; s.className = 'num ' + (low ? 'lo' : 'hi') + (w >= 50 ? ' d' : ''); s.textContent = C.evText(e).replace(/^[+−]/, '');
  const el = $('#lines');
  if (atReport()) return drawCounts(el);
  const fen = position().fen, ls = e?.lines || [];
  const hum = humanRow(fen);
  el.innerHTML = (ls.length ? ls.map((l, n) => `<button class="ln" data-n="${n}" title="Показать на доске. Глубина ${l.depth}"><b class="num ${C.win(l) >= 50 ? 'w' : ''}">${C.evText(l)}</b><span>${rich(C.numbered(fen, C.pvSans(fen, l.pv, 9)))}</span></button>`).join('') : `<div class="mut">${e?.wp != null ? 'Партия окончена' : 'Считаю…'}</div>`) + hum;
  el.querySelectorAll('.ln').forEach(b => b.onclick = () => playLine(ls[b.dataset.n].pv));
}
// Строка «что сыграли бы люди»: для ходов партии она уже посчитана, для своих вариантов спрашиваем Maia на ходу.
let humLive = { key: '' };
function humanRow(fen) {
  const own = !vari?.idx && cur.an?.mz && cur.an.notes[ply];
  let ht, lv;
  if (own) { ht = own.ht; lv = cur.an.mz[fen.split(' ')[1]]; }
  else if (vari?.idx || cur.free) {
    const k = posCmd(); lv = cur.free ? heroLevel() : sideLevel(cur, fen.split(' ')[1]);
    if (humLive.key !== k) { humLive = { key: k }; maia.policy(lv, k).then(p => { if (humLive.key === k && p?.length) { humLive.ht = p.slice(0, 3); if (view === 'review') drawEval(); } }); }
    ht = humLive.ht;
  }
  if (!ht?.length) return '';
  const ch = new Chess(fen), san = u => { try { const s = ch.move(C.uciMove(u)).san; ch.undo(); return s; } catch { return u; } };
  return `<div class="hum" title="Как сыграли бы люди с рейтингом ${lv}, по расчёту Maia"><b class="num">${lv}</b>${ht.map(([u, p]) => `<span style="--w:${p}%">${rich(C.fig(san(u)))} <em class="num">${share(p).replace('меньше ', '<')}</em></span>`).join('')}</div>`;
}
function drawCounts(el) {
  const an = cur.an, mvs = C.replay(cur), n = { w: {}, b: {} };
  an.notes.forEach((x, i) => { (n[mvs[i].color][x.cls] ||= []).push(i + 1); });
  const cell = (c, k) => n[c][k] ? `<button data-j="${n[c][k][0]}" title="Перейти к первому">${n[c][k].length}</button>` : '<em>0</em>';
  const hasForced = !!(n.w.forced || n.b.forced);
  const left = ['brilliant', 'great', 'best', 'excellent', 'good', ...(hasForced ? ['forced'] : [])];
  const right = ['book', 'inaccuracy', 'mistake', 'miss', 'blunder'], hd = `<div class="ct hd"><span></span><span></span>${cs('w')}${cs('b')}</div>`;
  const row = k => `<div class="ct">${chip(k)}<span>${C.CLS[k].many}</span>${cell('w', k)}${cell('b', k)}</div>`;
  el.innerHTML = `<div class="cnt"><div>${hd}${left.map(row).join('')}</div><div>${hd}${right.map(row).join('')}</div></div>`;
  el.querySelectorAll('[data-j]').forEach(b => b.onclick = () => { ply = +b.dataset.j; update(); });
}
function drawCoach(note, m) {
  if (vari?.idx || cur.free) {
    const e = live, who = !e ? 'Считаю' : e.wp != null ? (e.wp === 50 ? 'Ничья' : e.wp ? 'Белые поставили мат' : 'Чёрные поставили мат') : e.mate != null ? `${e.mate > 0 ? 'Белые' : 'Чёрные'} ставят мат в ${Math.abs(e.mate)}` : Math.abs(e.cp) < 40 ? 'Примерное равенство' : `Лучше стоят ${e.cp > 0 ? 'белые' : 'чёрные'}`;
    slab({ big: C.evText(e), label: who, text: '<p class="mut">Ходи за обе стороны, оценка обновляется на ходу.</p>', more: cur.free ? '' : '<button class="btn" id="back">Вернуться к партии</button>' });
    const b = $('#back'); if (b) b.onclick = () => { ply = vari.base; vari = null; drawMoves(); update(); };
    return;
  }
  if (!cur.an) return drawProgress();
  if (!note) return drawReport();
  const hu = cur.an.mz ? humanText(note, cur.an.mz[m.color]) : '', pv = C.isBad(note.cls) && cur.an.ev[ply].lines?.[0]?.pv;
  const tn = Tm.note(cur, ply - 1);
  slab({ cls: note.cls, big: rich(C.fig(m.san)), label: C.CLS[note.cls].name, text: `<p>${rich(note.text)}</p>` + (tn ? `<p>${esc(tn)}</p>` : '') + (hu ? `<p>${hu}</p>` : note.theme && C.isSerious(note.cls) ? `<p class="tipx">${C.tip(note.theme, ply)}</p>` : ''),
    more: pv ? `<button class="btn demo" id="demo">${ico('next')}На доске</button>` : '' });
  if (pv) $('#demo').onclick = () => demo(m, cur.an.ev[ply]);
}
// Проигрывает на доске, чем соперник наказывает за ошибку.
async function demo(m, e) {
  const id = ++demoId, line = C.punish(m.after, e.lines[0].pv, e.mate != null ? 9 : 5);
  playLine(line.map(x => x.uci), m.color === 'w' ? 'b' : 'w');
  while (vari && vari.idx < vari.line.length) {
    await sleep(950); if (demoId !== id || !vari || view !== 'review') return;
    vari.idx++; update();
  }
}
function drawMoves() {
  const el = $('#moves'), mvs = C.replay(cur), an = cur.an; if (!el) return;
  const base = +cur.start.split(' ')[5], blackFirst = cur.start.split(' ')[1] === 'b';
  let h = '';
  const vh = () => vari?.line.length ? `<div class="vr">${vari.line.map((v, i) => { const s = C.numbered(i ? vari.line[i - 1].fen : fenAt(vari.base), [v.san]); return `<button class="mv" data-i="v${i + 1}">${rich(i ? s.replace(/^\d+… /, '') : s)}</button>`; }).join('')}</div>` : '';
  if (vari?.base === 0) h += vh();
  mvs.forEach((m, i) => {
    const k = i + (blackFirst ? 1 : 0);
    if (k % 2 === 0) h += `<span class="no num">${base + (k >> 1)}</span>`; else if (i === 0) h += `<span class="no num">${base}</span><span class="mv">…</span>`;
    const c = an?.notes[i].cls;
    h += `<button class="mv" data-i="${i + 1}">${c ? chip(c) : ''}<span>${rich(C.fig(m.san))}</span>${an ? `<small class="num">${C.evText(an.ev[i + 1])}</small>` : ''}</button>`;
    if (vari?.base === i + 1 && vari.line.length) h += (k % 2 === 0 ? '<span></span>' : '') + vh() + (k % 2 === 0 && mvs[i + 1] ? '<span></span><span></span>' : '');
  });
  el.innerHTML = h || '<span class="mut" style="grid-column:1/-1;padding:6px 18px">Сделай ход на доске.</span>';
  el.querySelectorAll('button.mv').forEach(b => b.onclick = () => { demoId++; follow = false; const i = b.dataset.i; if (i[0] === 'v') vari.idx = +i.slice(1); else { ply = +i; if (vari) { vari = null; drawMoves(); } } update(); });
}
const fenAt = i => i ? C.replay(cur)[i - 1].after : cur.start;
// График шансов. Пока идёт разбор, рисуется справа налево: анализ начинается с конца партии.
function drawGraph() {
  const el = $('#graph'), an = cur.an, run = running?.id === cur.id ? running : null; if (!el) return;
  if (cur.free || (!an && !run)) { el.innerHTML = ''; return; }
  const ev = an ? an.ev : run.ev, n = cur.moves.length, mvs = C.replay(cur); let k = 0; while (k <= n && !ev[k]) k++;
  const x = i => 100 * i / n, pts = []; for (let i = k; i <= n; i++) pts.push([x(i), 100 - C.win(ev[i])]);
  el.innerHTML = `<div class="graph" role="img" aria-label="График шансов белых по ходам"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${pts.length ? `<path style="fill:var(--gw)" d="M${x(k)} 100 ${pts.map(p => 'L' + p.join(' ')).join('')} L100 100Z"/>` : ''}<path stroke="#8d8d92" stroke-width="1" stroke-dasharray="3 4" vector-effect="non-scaling-stroke" d="M0 50H100"/></svg>${k ? `<span class="todo" style="width:${Math.min(100, x(k))}%"></span>` : ''}
  ${an ? an.notes.map((q, i) => LOUD.has(q.cls) && q.cls !== 'inaccuracy' ? `<span class="dot" style="left:${pts[i + 1][0]}%;top:${Math.min(91, Math.max(9, pts[i + 1][1]))}%;background:${C.CLS[q.cls].c}"></span>` : '').join('') : ''}<span class="hov"></span><span class="cur" style="left:${x(ply)}%"></span></div>${Tm.bars(cur)}`;
  if (an) hover(el.firstElementChild, n, i => (i ? `${C.numbered(mvs[i - 1].before, [mvs[i - 1].san])}, ${C.CLS[an.notes[i - 1].cls].name.toLowerCase()}, ` : 'Начало, ') + C.evText(an.ev[i]) + (i ? Tm.took(cur, i - 1) : ''), i => { ply = i; if (vari) { vari = null; drawMoves(); } update(); });
}
function hover(el, n, text, click) {
  const t = $('.tip'), hv = el.querySelector('.hov'), idx = e => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(n, Math.round(n * (e.clientX - r.left) / r.width))); };
  el.onpointermove = e => { const i = idx(e); hv.style.display = t.style.display = 'block'; hv.style.left = (n ? 100 * i / n : 50) + '%'; t.innerHTML = rich(text(i)); t.style.left = Math.min(innerWidth - t.offsetWidth - 8, e.clientX + 12) + 'px'; t.style.top = e.clientY + 18 + 'px'; };
  el.onpointerleave = () => { hv.style.display = t.style.display = 'none'; };
  el.onclick = e => { el.onpointerleave(); click(idx(e)); };
}
function addVar(m) {
  if (!vari) vari = { base: ply, line: [], idx: 0 };
  vari.line = [...vari.line.slice(0, vari.idx), { san: m.san, uci: m.lan, fen: m.after }]; vari.idx++;
}
async function onUserMove(from, to) {
  demoId++; follow = false;
  const m = await promoIfNeeded(position().fen, from, to);
  if (!m) return update();
  if (!vari && C.replay(cur)[ply]?.lan === m.lan) ply++;
  else if (vari && vari.line[vari.idx]?.uci === m.lan) vari.idx++;
  else { addVar(m); drawMoves(); }
  update();
}
function playLine(pv, foe) {
  const ch = new Chess(position().fen); let n = 0;
  const at = vari ? vari.idx : 0;
  for (const u of pv.slice(0, 8)) { try { addVar(ch.move(C.uciMove(u))); n++; } catch { break; } }
  if (n) { vari.idx = at + 1; vari.foe = foe; drawMoves(); update(); }
}
function key(k) {
  const n = cur.moves.length; demoId++; if (!/^[fFаА]$/.test(k)) follow = false;
  if (/^[fFаА]$/.test(k)) flip = !flip;
  else if (vari) {
    if (k === 'ArrowLeft') vari.idx--; else if (k === 'ArrowRight') vari.idx = Math.min(vari.line.length, vari.idx + 1);
    else if (k === 'Home') vari.idx = 0; else if (k === 'End') vari.idx = vari.line.length;
    if (vari.idx <= 0) { if (cur.free) vari.idx = 0; else { ply = vari.base; vari = null; drawMoves(); } }
  } else if (k === 'ArrowLeft') ply = Math.max(0, ply - 1); else if (k === 'ArrowRight') ply = Math.min(n, ply + 1);
  else if (k === 'Home') ply = 0; else if (k === 'End') ply = n;
  update();
}
addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
  if (view === 'review' && cur && ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'f', 'F', 'а', 'А'].includes(e.key)) { e.preventDefault(); if (byMouse) main.focus({ preventScroll: true }); key(e.key); return; }
  if (['train', 'openings', 'endings'].includes(view)) {
    // Если кнопку выбрали с клавиатуры (Tab), Enter нажимает её, а не главную кнопку экрана.
    const own = e.target.tagName === 'BUTTON' && (e.key === ' ' || !byMouse);
    if ((e.key === 'Enter' || e.key === ' ') && !own) {
      const p = main.querySelector('.acts .pri:not(:disabled)');
      if (p) { e.preventDefault(); p.click(); }
    } else if (/^[hHрР]$/.test(e.key)) {
      const h = main.querySelector('#hint:not(:disabled), #tell:not(:disabled)');
      if (h) { e.preventDefault(); h.click(); }
    }
  }
});

// После клика мышью стрелки не должны зажигать рамку на последней нажатой кнопке.
let byMouse = true;
addEventListener('pointerdown', () => { byMouse = true; }, true); addEventListener('keydown', e => { if (e.key === 'Tab') byMouse = false; }, true);
main.tabIndex = -1; main.focus();
// Когда окно снова становится активным, WebView2 сам ставит фокус на первую кнопку меню. Без клавиши Tab он там не нужен.
$('header').addEventListener('focusin', () => { if (byMouse) main.focus({ preventScroll: true }); });

// ---------- партии ----------
const SAMPLE = `[Event "Оперная партия"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Date "1858.??.??"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
const nickForm = big => `<form id="ccf">${big ? '<label for="ccn">Какой у тебя ник на chess.com?</label>' : ''}<div style="display:flex"><input type="text" id="ccn" aria-label="Ник на chess.com" placeholder="${big ? 'Ник' : 'Ник на chess.com'}" value="${esc(db.ccNick)}" autocomplete="off" spellcheck="false"><button class="btn pri">${big ? 'Загрузить партии' : 'Загрузить'}</button></div></form>`;
function bindNick() {
  $('#ccf').onsubmit = e => {
    e.preventDefault(); const n = $('#ccn').value.trim();
    if (n && !/^[\w-]{1,40}$/.test(n)) return toast('В нике могут быть только латинские буквы, цифры, _ и -');
    db.ccNick = n; editNick = false; tab = n ? 'day' : 'all';
    save(); renderLibrary();
    connect(n, ccChanged).then(() => { // ник запоминаем, только если такой игрок нашёлся
      if (!n || cc.error || cc.nick !== n || db.nicks.some(x => x.toLowerCase() === n.toLowerCase())) return;
      db.nicks.push(n); for (const g of db.games) g.hero ??= heroOf(g); save(); jobLabel();
    });
  };
}
function renderLibrary() {
  if (!db.ccNick && !db.liNick && !db.games.length) {
    main.innerHTML = `<div class="hello"><div>${nickForm(true)}<p class="mut" style="max-width:46ch">Партии подтянутся сами и разложатся по дням. Пароль не нужен: chess.com отдаёт сыгранные партии открыто.</p><div class="row"><button class="lnk" id="imp">Вставить PGN</button><button class="lnk" id="free">Пустая доска</button><button class="lnk" id="sample">Пример: партия Морфи</button></div></div><aside aria-hidden="true"><i class="n"></i></aside></div>`;
    bindNick(); $('#imp').onclick = importDlg; $('#free').onclick = () => openBoard(); $('#sample').onclick = () => importText(SAMPLE); return;
  }
  if (!db.ccNick && !db.liNick) tab = 'all';
  main.innerHTML = '<div class="lib"><aside id="cc"></aside><section id="list"></section></div>';
  drawCC(); drawList();
}
const ccChanged = () => { if (view === 'library' && $('#cc')) { drawCC(); if (tab === 'day') drawList(); } autoNew(); };
// Свежие партии разбираются сами. Первый раз берём три последние, дальше всё новое, но не больше десяти за раз.
const autoIds = new Set();
function autoNew() {
  if (!db.auto || !(cc.nick || li.nick) || cc.nick !== db.ccNick || li.nick !== db.liNick || cc.month !== cc.months.at(-1) || !cc.cache[cc.month]) return;
  const all = Object.values(cc.cache[cc.month]).flat().sort((a, b) => b.t - a.t), seenKey = `${cc.nick || ''}|${li.nick || ''}`;
  const first = db.seen?.key ? db.seen.key !== seenKey : !(db.seen?.nick === cc.nick && !li.nick), ids = [];
  if (!all.length || (!first && +all[0].t <= db.seen.t)) return;
  for (const x of (first ? all.slice(0, 3) : all.filter(x => +x.t > db.seen.t).slice(0, 10))) {
    const g = tryParse(x); if (!g || g.an || g.moves.length < 10) continue;
    ccAdd(x); g.fresh = true; ids.push(g.id);
  }
  db.seen = { key: seenKey, nick: cc.nick, t: +all[0].t }; save();
  if (ids.length) { ids.forEach(id => autoIds.add(id)); enqueue(ids); if (view === 'today') render(); }
}
// Программу закрыли посреди фонового разбора: продолжаем.
function autoResume() { const ids = db.games.filter(g => g.fresh && !g.an).map(g => g.id); if (db.auto && ids.length) { ids.forEach(id => autoIds.add(id)); enqueue(ids); } }
const ccGame = new Map(); // чтобы не разбирать PGN одного дня повторно
function ccParse(x) {
  let g = ccGame.get(x.url);
  if (!g) { g = C.parseGame(x.pgn); g.hero = x.side; g.date = dayKey(x.t); g.url = x.url; ccGame.set(x.url, g); }
  return byId(g.id) || g;
}
const tryParse = x => { try { return ccParse(x); } catch { return null; } };
function ccAdd(x) {
  const g = ccParse(x);
  if (!byId(g.id)) { g.added = Date.now(); db.games.unshift(g); save(); }
  return g;
}
const RES = { 'Победа': '1', 'Ничья': 'd', 'Поражение': '0' };
function drawCC() {
  const el = $('#cc'); if (!el) return;
  const typed = document.activeElement?.id === 'ccn' ? $('#ccn').value : null;
  const days = cc.cache[cc.month] || {}, mi = cc.months.indexOf(cc.month), form = !db.ccNick || editNick || !!cc.error;
  let cal = '';
  if (cc.month) {
    const [y, mo] = cc.month.split('/').map(Number), first = new Date(y, mo - 1, 1), off = (first.getDay() + 6) % 7, n = new Date(y, mo, 0).getDate(), cells = Math.ceil((off + n) / 7) * 7;
    const mx = Math.max(1, ...Object.values(days).map(d => d.length));
    cal = `<div class="mon"><button id="pm" aria-label="Предыдущий месяц" ${mi <= 0 ? 'disabled' : ''}>${ico('prev')}</button><b>${first.toLocaleString('ru', { month: 'long' })} ${y}</b><button id="nm" aria-label="Следующий месяц" ${mi >= cc.months.length - 1 ? 'disabled' : ''}>${ico('next')}</button></div>
    <div class="cal">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(d => `<span class="dw">${d}</span>`).join('')}${Array.from({ length: cells }, (_, i) => {
      const d = i - off + 1, k = i % 2 ? 'k' : '';
      if (d < 1 || d > n) return `<span class="d ${k}"></span>`;
      const key = dayKey(new Date(y, mo - 1, d)), l = days[key];
      if (!l) return `<span class="d ${k}"><b>${d}</b></span>`;
      const q = { 1: 0, d: 0, 0: 0 }; for (const x of l) q[RES[x.res]]++;
      return `<button class="d ${k} ${key === cc.day && tab === 'day' ? 'on' : ''}" data-d="${key}" aria-label="${d}, ${plural(l.length, 'партия', 'партии', 'партий')}" title="Побед ${q[1]}, ничьих ${q.d}, поражений ${q[0]}"><b>${d}</b><small>${l.length}</small><u><i class="rw1" style="flex:${q[1]}"></i><i class="rwd" style="flex:${q.d}"></i><i class="rwl" style="flex:${q[0]}"></i><i style="flex:${Math.max(0, mx - l.length) * (l.length < mx ? .35 : 0)}"></i></u></button>`;
    }).join('')}</div>`;
  }
  const title = db.ccNick || db.liNick, canRefresh = (db.ccNick && !form) || (!db.ccNick && db.liNick);
  el.innerHTML = `<div class="nick">${title ? `<h1 title="${esc(title)}">${esc(title)}</h1>` : ''}${form ? nickForm(false) : ''}
  ${cc.error ? `<p style="margin-top:10px">${esc(cc.error)}</p>` : ''}${canRefresh ? `<div class="row"><button class="lnk" id="rf">Обновить партии</button>${db.ccNick && !form ? '<button class="lnk" id="en">Сменить ник</button>' : ''}</div>` : ''}${!cc.error && title && !cc.month ? `<p class="mut">${cc.loading || li.loading ? 'Загружаю партии…' : 'У этого игрока пока нет партий.'}</p>` : ''}</div>
  ${cal}<div class="foot"><button class="btn" id="imp">Вставить PGN</button><button class="btn" id="free">Пустая доска</button></div>`;
  if ($('#ccf')) bindNick();
  if (typed != null && $('#ccn')) { $('#ccn').value = typed; $('#ccn').focus(); }
  const on = (s, f) => { const b = $(s); if (b) b.onclick = f; };
  on('#rf', () => Promise.all([refresh(ccChanged), liRefresh(ccChanged)]).then(() => toast('Список партий обновлён')));
  on('#en', () => { editNick = true; drawCC(); $('#ccn').focus(); $('#ccn').select(); });
  on('#pm', () => { tab = 'day'; openMonth(cc.months[mi - 1], ccChanged); }); on('#nm', () => { tab = 'day'; openMonth(cc.months[mi + 1], ccChanged); });
  on('#imp', importDlg); on('#free', () => openBoard());
  el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { cc.day = b.dataset.d; tab = 'day'; drawCC(); drawList(true); });
}
const scoreBox = (s, raw = '–') => `<span class="sc s${s}" aria-label="${{ 1: 'Победа', 0: 'Поражение', d: 'Ничья', x: 'Без результата' }[s]}" title="${{ 1: 'Победа', 0: 'Поражение', d: 'Ничья', x: '' }[s]}">${s === 'x' ? raw : s === 'd' ? '½' : s}</span>`;
// Ход партии глазами игрока: чем выше заливка, тем лучше стоял он.
function spark(g) {
  if (!g?.an) return '<span></span>';
  const me = g.hero || 'w', n = g.an.ev.length - 1;
  return `<svg class="spark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100${g.an.ev.map((e, i) => `L${(100 * i / n).toFixed(1)} ${(100 - C.winFor(e, me)).toFixed(0)}`).join('')}L100 100Z"/></svg>`;
}
function accCell(g) {
  if (g?.an) return `<span class="ac">${g.hero ? g.an.acc[g.hero] ?? '–' : ''}</span>`;
  const s = !g ? 'не читается' : running?.id === g.id ? '…' : queue.includes(g.id) ? 'в очереди' : '';
  return `<span class="ac wt ${running && running.id === g?.id ? 'run' : ''}">${s}</span>`;
}
const listFlt = { q: '', side: 'all', res: 'all', src: 'all' };
const srcOf = g => /chess\.com/i.test(g.url || '') ? 'cc' : /lichess\.org/i.test(g.url || '') ? 'li' : /^Игра с /i.test(g.event || '') ? 'maia' : 'other';
function matchFlt(g) {
  if (listFlt.side !== 'all' && g.hero !== listFlt.side) return false;
  if (listFlt.res !== 'all' && score(g) !== listFlt.res) return false;
  if (listFlt.src !== 'all' && srcOf(g) !== listFlt.src) return false;
  if (listFlt.q) {
    const q = listFlt.q.toLowerCase();
    const hay = `${g.white} ${g.black} ${g.an?.opening?.[1] || ''}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}
function drawList(top) {
  const el = $('#list'); if (!el) return;
  const fq = document.activeElement?.id === 'lq' ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const pos = top ? 0 : $('.rows')?.scrollTop || 0, idle = g => g && !g.an && !queue.includes(g.id) && running?.id !== g.id;
  const tabs = db.ccNick || db.liNick ? `<div class="tabs"><button data-t="day" class="${tab === 'day' ? 'on' : ''}">По дням</button><button data-t="all" class="${tab === 'all' ? 'on' : ''}">Мои разборы, ${db.games.length}</button></div>` : '';
  const halt = queue.length || running ? '<button class="btn" id="halt">Остановить</button>' : '';
  let head = '', rows = '', act = null, list = [];
  if (tab === 'day') {
    list = cc.cache[cc.month]?.[cc.day] || [];
    const todo = list.filter(x => idle(tryParse(x)));
    if (!cc.day) { el.innerHTML = `<div class="lh">${tabs}<h1>${cc.loading ? 'Загружаю' : 'Партий нет'}</h1></div><p class="none">${cc.loading ? 'Забираю список партий с chess.com.' : esc(cc.error || 'В этом месяце партий нет. Выбери другой или вставь PGN.')}</p>`; bindTabs(); return; }
    const q = { 1: 0, d: 0, 0: 0 }; for (const x of list) q[RES[x.res]]++;
    const d = new Date(cc.day.replace(/\./g, '-') + 'T12:00');
    head = `<h1>${d.toLocaleString('ru', { day: 'numeric', month: 'long' })}</h1><div class="row"><span>${d.toLocaleString('ru', { weekday: 'long' })}, ${plural(list.length, 'партия', 'партии', 'партий')}: <b>${plural(q[1], 'победа', 'победы', 'побед')}</b>, ${plural(q.d, 'ничья', 'ничьи', 'ничьих')}, ${plural(q[0], 'поражение', 'поражения', 'поражений')}</span><span class="sp"></span>${halt}${todo.length ? `<button class="btn pri" id="ad">Разобрать весь день</button>` : ''}</div>`;
    rows = list.map((x, i) => { const g = tryParse(x); return `<div class="rwx"><button class="rw" data-x="${i}"><span class="num mut">${x.t.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</span>${scoreBox(RES[x.res])}<span class="op">${cs(x.side)}<b>${esc(x.op)}</b> <span class="mut num">${esc(x.opr)}</span></span><span class="mut">${x.src === 'li' ? 'Lichess, ' : ''}${KIND[x.kind] || ''} ${esc(tcText(x.tc))}</span>${spark(g)}${accCell(g)}</button></div>`; }).join('');
    act = () => { enqueue(todo.map(x => ccAdd(x).id)); drawList(); };
  } else {
    const allSorted = [...db.games].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.added - a.added);
    list = allSorted.filter(matchFlt);
    const todo = allSorted.filter(idle);
    const fbtn = (k, v, t) => `<button data-f="${k}:${v}" class="${listFlt[k] === v ? 'on' : ''}">${t}</button>`;
    const fltBar = db.games.length ? `<div class="flt"><input type="text" id="lq" placeholder="Поиск по сопернику или дебюту" value="${esc(listFlt.q)}" aria-label="Поиск партий">
      <div class="opt">${fbtn('side', 'all', 'Все')}${fbtn('side', 'w', 'Белые')}${fbtn('side', 'b', 'Чёрные')}</div>
      <div class="opt">${fbtn('res', 'all', 'Любой')}${fbtn('res', '1', 'Победы')}${fbtn('res', 'd', 'Ничьи')}${fbtn('res', '0', 'Пораж.')}</div>
      <div class="opt">${fbtn('src', 'all', 'Все ист.')}${fbtn('src', 'cc', 'chess.com')}${fbtn('src', 'li', 'Lichess')}${fbtn('src', 'maia', FOE)}</div></div>` : '';
    const countTxt = list.length !== allSorted.length ? `${list.length} из ${allSorted.length}` : plural(allSorted.length, 'партия', 'партии', 'партий');
    head = `<h1>Мои разборы</h1><div class="row"><span>${countTxt}</span><span class="sp"></span>${halt}${todo.length ? `<button class="btn pri" id="ad">Разобрать остальные, ${todo.length}</button>` : ''}</div>${fltBar}`;
    rows = list.map(g => `<div class="rwx"><button class="rw" data-id="${g.id}"><span class="num mut">${esc(g.date.split('.').reverse().join('.'))}</span>${scoreBox(score(g), g.result === '*' ? '–' : g.result.replace('-', ':'))}<span class="op">${g.hero ? cs(g.hero) : ''}<b>${esc(g.white)} – ${esc(g.black)}</b><small>${esc(g.an?.opening?.[1] || '')}</small></span>${spark(g)}${accCell(g)}</button><button class="del" data-del="${g.id}" aria-label="Удалить партию" title="Удалить">✕</button></div>`).join('') || (allSorted.length ? '<p class="none">По фильтру ничего не найдено.</p>' : '<p class="none">Здесь появятся партии, которые ты откроешь или вставишь.</p>');
    act = () => { enqueue(todo.map(g => g.id)); drawList(); };
  }
  el.innerHTML = `<div class="lh">${tabs}${head}</div><div class="rows ${tab}">${rows}</div>`;
  $('.rows').scrollTop = pos; bindTabs();
  if ($('#lq')) {
    if (fq) { $('#lq').focus(); $('#lq').setSelectionRange(fq[0], fq[1]); }
    $('#lq').oninput = e => { listFlt.q = e.target.value; drawList(true); };
  }
  el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const [k, v] = b.dataset.f.split(':'); listFlt[k] = v; drawList(true); });
  if ($('#ad')) $('#ad').onclick = act;
  if ($('#halt')) $('#halt').onclick = () => { queue = []; if (running) { running.stop = true; running.job?.cancel(); } for (const g of db.games) if (!g.an) g.fresh = false; save(); drawList(); };
  el.querySelectorAll('[data-x]').forEach(r => r.onclick = () => { try { openGame(ccAdd(list[r.dataset.x])); } catch (e) { toast('Партия не читается: ' + e.message); } });
  el.querySelectorAll('[data-id]').forEach(r => r.onclick = () => openGame(byId(r.dataset.id)));
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    if (b.dataset.sure) { const id = b.dataset.del; autoIds.delete(id); if (running?.id === id) { running.stop = true; running.job?.cancel(); } queue = queue.filter(x => x !== id); db.games = db.games.filter(g => g.id !== id); for (const k in db.srs) if (k.startsWith(id + ':')) delete db.srs[k]; if (cur?.id === id) cur = null; save(); jobLabel(); if (db.games.length || db.ccNick || db.liNick) drawList(); else renderLibrary(); }
    else { b.dataset.sure = 1; b.textContent = 'Удалить?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '✕'; } }, 3000); }
  });
}
function bindTabs() { document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; drawCC(); drawList(true); }); }

function dialog(html) { const d = $('#dlg'); d.innerHTML = html; d.onclick = e => { if (e.target === d) d.close(); }; if (!d.open) d.showModal(); return d; }
function importDlg() {
  const d = dialog('<h2>Вставить партию</h2><textarea id="pgn" aria-label="PGN или FEN" placeholder="PGN одной или нескольких партий либо FEN позиции" spellcheck="false"></textarea><div class="row"><button class="btn pri" id="add">Добавить</button><button class="btn" id="file">Открыть файл .pgn</button><span class="sp"></span><button class="lnk" id="cl">Закрыть</button></div><input type="file" id="fi" accept=".pgn,.txt" multiple hidden>');
  $('#add').onclick = () => { const t = $('#pgn').value; if (!t.trim()) return $('#pgn').focus(); d.close(); importText(t); };
  $('#file').onclick = () => $('#fi').click(); $('#fi').onchange = e => { d.close(); readFiles(e.target.files); }; $('#cl').onclick = () => d.close();
}
async function readFiles(fs) { importText((await Promise.all([...fs].map(f => f.text()))).join('\n\n')); }
const dz = on => $('#dropz').classList.toggle('on', on);
addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); dz(true); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) dz(false); });
addEventListener('drop', e => { dz(false); if (e.dataTransfer.files.length) { e.preventDefault(); readFiles(e.dataTransfer.files); } });

function settings() {
  const opt = (k, v, t, extra = '') => `<button data-${k}="${v}" class="${db[{ th: 'theme', bd: 'board', pr: 'preset', dv: 'device', au: 'auto', sn: 'sound' }[k]] === v ? 'on' : ''}" ${extra}>${t}</button>`;
  const d = dialog(`<h2>Настройки</h2><div class="set"><div><h3>Тема</h3><div class="opt">${opt('th', 'white', 'Белые')}${opt('th', 'black', 'Чёрные')}${opt('th', 'auto', BROWSER ? 'Как в системе' : 'Как в Windows')}</div></div>
  <div><h3>Доска</h3><div class="opt bd">${Object.entries(BOARDS).map(([k, n]) => opt('bd', k, '', `data-board="${k}" aria-label="${n}" title="${n}"`)).join('')}</div></div>
  <div><h3>Глубина разбора, секунд на ход</h3><div class="opt">${Object.entries(PRESETS).filter(([k]) => k !== 'phone' || BROWSER || db.preset === k).map(([k, [n, ms]]) => opt('pr', k, `${n}, ${String(ms / 1000).replace('.', ',')}`)).join('')}</div></div>
  ${BROWSER ? '' : `<div><h3>Maia считает на</h3><div class="opt">${opt('dv', 'gpu', 'Видеокарте')}${opt('dv', 'cpu', 'Процессоре')}</div></div>
  <div><h3>С какими игроками тебя сравнивать</h3><select id="lvl"><option value="auto">По рейтингу из партии</option>${LEVELS.map(l => `<option ${db.level == l ? 'selected' : ''}>${l}</option>`).join('')}</select><p class="mut" style="margin-top:6px">Maia училась на партиях Lichess, там рейтинг обычно выше, чем на chess.com. Если сравнение не похоже на правду, выбери уровень сам.</p></div>`}
  <div><h3>Новые партии с chess.com${db.liNick ? ' и Lichess' : ''}</h3><div class="opt">${opt('au', true, 'Разбирать сразу')}${opt('au', false, 'Только вручную')}</div></div>
  <div><h3>Звуки доски</h3><div class="opt">${opt('sn', true, 'Включены')}${opt('sn', false, 'Выключены')}</div></div>
  <div><h3>Ник на Lichess</h3><input type="text" id="linick" value="${esc(db.liNick || '')}" placeholder="Необязательно" autocomplete="off" spellcheck="false"><p class="mut" style="margin-top:6px">${li.error ? esc(li.error) : 'Партии за два месяца лягут в тот же календарь, что и chess.com.'}</p></div>
  <div><h3>Мои ники через запятую</h3><input type="text" id="nicks" value="${esc(db.nicks.join(', '))}" spellcheck="false"><p class="mut" style="margin-top:6px">По ним программа понимает, где твои ходы.</p></div>
  ${Backup.section()}</div>
  <div class="row"><button class="btn pri" id="cl">Готово</button><span class="sp"></span><button class="lnk" id="ab">О программе и лицензии</button></div>`);
  const again = () => { save(); settings(); };
  d.querySelectorAll('[data-th]').forEach(b => b.onclick = () => { db.theme = b.dataset.th; applyTheme(true); again(); });
  d.querySelectorAll('[data-bd]').forEach(b => b.onclick = () => { db.board = b.dataset.bd; applyTheme(); again(); });
  d.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { db.preset = b.dataset.pr; db.pset = true; again(); });
  d.querySelectorAll('[data-dv]').forEach(b => b.onclick = () => { db.device = b.dataset.dv; maia.use(db.device); again(); });
  d.querySelectorAll('[data-au]').forEach(b => b.onclick = () => { db.auto = b.dataset.au === 'true'; again(); if (db.auto) { autoNew(); autoResume(); } });
  d.querySelectorAll('[data-sn]').forEach(b => b.onclick = () => { sound.on = db.sound = b.dataset.sn === 'true'; again(); sound.play('move'); });
  if ($('#lvl')) $('#lvl').onchange = e => { db.level = e.target.value; save(); backfill(cur?.free ? null : cur); };
  $('#linick').onchange = e => {
    const n = e.target.value.trim();
    if (n && !/^[\w-]{2,30}$/.test(n)) return toast('Ник на Lichess: от 2 до 30 латинских букв, цифр, _ и -');
    db.liNick = n; save();
    liConnect(n, ccChanged).then(() => { // ник запоминаем, только если такой игрок нашёлся
      if (li.error) return toast(li.error);
      if (view === 'library' && !$('#cc')) renderLibrary();
      if (!n || li.nick !== n || db.nicks.some(x => x.toLowerCase() === n.toLowerCase())) return;
      db.nicks.push(n); for (const g of db.games) g.hero ??= heroOf(g); save(); jobLabel();
      if ($('#nicks')) $('#nicks').value = db.nicks.join(', ');
    });
  };
  $('#nicks').onchange = e => { db.nicks = e.target.value.split(',').map(s => s.trim()).filter(Boolean); for (const g of db.games) g.hero = heroOf(g) ?? g.hero; save(); jobLabel(); if (view !== 'train') render(); };
  $('#cl').onclick = () => d.close(); $('#ab').onclick = about;
  const restore = (next, msg) => {
    const nick = db.ccNick, lin = db.liNick; db = next; queue = []; save(); applyTheme(); maia.use(db.device); sound.on = db.sound;
    d.close(); go(view === 'review' ? 'library' : view); toast(msg);
    if ((db.ccNick || '') !== (nick || '')) connect(db.ccNick || '', ccChanged);
    if ((db.liNick || '') !== (lin || '')) liConnect(db.liNick || '', ccChanged);
  };
  Backup.bind(d, { db: () => db, merge: inc => restore(Backup.merge(db, inc), 'Данные объединены с резервной копией'), load: inc => restore(Backup.apply(db, inc), 'Данные загружены из резервной копии') });
}
$('#gear').onclick = settings;
function about() {
  const d = dialog(`<h2>Chess Coach</h2><p>Движок Stockfish 19 и доска chessground, GPL-3.0. Нейросети Maia, CSSLab, и движок Lc0, GPL-3.0. ONNX Runtime и mimalloc, MIT. Фигуры mpchess, Maxime Chupin, GPL-3.0. Правила chess.js, BSD-2. Дебюты lichess-org/chess-openings и задачи из открытой базы Lichess, CC0. Звуки доски: 344 Audio, набор Sonniss GDC 2023. Шрифты Unbounded и Golos Text, OFL. Окно Microsoft WebView2.</p><p class="mut" style="margin:10px 0">Из-за GPL: если будешь раздавать программу другим, прикладывай её исходный код.</p><p class="mut">${BROWSER ? 'Данные хранятся в этом браузере. Сохраняй резервную копию в настройках.' : 'Данные хранятся в папке ChessCoach твоего профиля Windows.'}</p><h3>Тексты лицензий</h3><select id="lic">${['stockfish-GPL3', 'lc0-GPL3', 'maia-GPL3', 'onnxruntime-MIT', 'mimalloc-MIT', 'chessground-GPL3', 'chess.js', 'unbounded-OFL', 'golos-text-OFL', 'webview2', 'sonniss-GDC'].map(x => `<option>${x}</option>`).join('')}</select><pre id="lt"></pre><div class="row"><button class="btn pri" id="cl">Закрыть</button></div>`);
  const load = async () => { $('#lt').textContent = await (await fetch('licenses/' + $('#lic').value + '.txt')).text(); };
  $('#lic').onchange = load; $('#cl').onclick = () => d.close(); load();
}
const poll = () => { if (document.visibilityState === 'visible') { refresh(ccChanged); liRefresh(ccChanged); } };
setInterval(poll, 5 * 60e3);
let lastPoll = 0; addEventListener('focus', () => { if (Date.now() - lastPoll > 60e3) { lastPoll = Date.now(); poll(); } });

// ---------- тренировка ----------
function puzzles() {
  const out = [];
  for (const g of db.games) {
    if (!g.an || !g.hero) continue;
    const black = g.start.split(' ')[1] === 'b';
    g.an.notes.forEach((n, i) => {
      const color = (i % 2 === 0) !== black ? 'w' : 'b';
      if (color !== g.hero || !C.isSerious(n.cls) || C.winFor(g.an.ev[i], color) < 20) return;
      out.push({ key: g.id + ':' + i, g, i, n });
    });
  }
  return out;
}
const duePuzzles = () => { const t = Date.now(); return puzzles().filter(p => (db.srs[p.key]?.due ?? 0) <= t).sort((a, b) => (db.srs[a.key]?.due ?? 1) - (db.srs[b.key]?.due ?? 1) || worth(b.n) - worth(a.n) || b.n.loss - a.n.loss); };
// Полезнее всего ошибки, типичные для уровня, у которых лучший ход людям по силам.
const worth = n => (typical(n) ? 2 : 0) + (n.hb >= 5 ? 1 : 0);
let tr = null;
function renderMist() {
  const all = puzzles(), due = duePuzzles();
  if (!due.length) {
    const next = Math.min(...all.map(p => db.srs[p.key]?.due ?? Infinity));
    main.innerHTML = `<div class="blank"><h1>${all.length ? 'На сегодня всё' : 'Ошибок пока нет'}</h1><p class="mut">${all.length ? `Следующее повторение: ${new Date(next).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` : 'Задания собираются из твоих ошибок. Разбери свою партию, и здесь появятся позиции, где был ход лучше.'}</p><button class="btn pri" id="tolib">${all.length ? 'К задачам' : 'К партиям'}</button></div>`;
    $('#tolib').onclick = () => go(all.length ? 'train' : 'library'); return;
  }
  const p = due[0], m = C.replay(p.g)[p.i], me = m.color;
  tr = { p, m, me, tried: false, done: false, back() { ask(); resetTrain(); } };
  main.innerHTML = `<div class="play nobar"><div class="board" id="board"></div>
  <section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}Тактика</button><span class="sp"></span><span>Свои ошибки</span></div><div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b>${cs(me)} Ход ${me === 'w' ? 'белых' : 'чёрных'}</b><span class="mut">${esc(p.g.white)} – ${esc(p.g.black)}${p.g.date ? ', ' + esc(p.g.date.split('.').reverse().join('.')) : ''}, ${m.before.split(' ')[5]}-й ход</span></div>
  <div class="row" style="gap:12px"><span>Осталось на сегодня: ${due.length}</span><span class="pips" aria-hidden="true">${'<i></i>'.repeat(Math.min(due.length, 40))}</span></div></div>
  <div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => go('train');
  cg = makeBoard($('#board'), tryMove);
  ask(); resetTrain();
}
function ask() {
  const n = tr.p.n, lv = tr.p.g.an.mz?.[tr.me];
  slab({ inv: true, big: `<s>${rich(C.fig(tr.m.san))}</s>`, label: 'Найди ход лучше', text: `<p>В партии ты сыграл так и потерял ${Math.round(n.loss)}% шансов на победу.</p>${lv ? `<p class="tipx">${humanText(n, lv)}</p>` : ''}` });
  $('#acts').innerHTML = '<button id="hint">Подсказка</button><button id="show">Показать решение</button>';
  $('#hint').onclick = () => { tr.tried = true; const u = best(); cg.setAutoShapes([{ orig: u.slice(0, 2), brush: 'best' }]); };
  $('#show').onclick = () => { tr.tried = true; endTrain(false); };
}
// Неверный ход: соперник отвечает прямо на доске, ход за ходом.
function refute(t, u, ev, cls, label) {
  t.tried = true;
  const line = ev?.pv ? C.punish(u.after, ev.pv, ev.mate != null ? 9 : 5) : [], orient = col(t.me);
  const seq = line.map((x, i) => `<span class="${i % 2 ? '' : 'foe'}">${rich(C.numbered(i ? line[i - 1].fen : u.after, [x.san]).replace(i ? /^\d+… / : /^$/, ''))}</span>`).join('');
  slab({ cls, big: rich(C.fig(u.san)), label, text: line.length ? `<p>Вот что сделает соперник:</p><div class="seq">${seq}</div>` : '' });
  $('#acts').innerHTML = `${line.length ? '<button id="again">Показать ещё раз</button>' : ''}<button class="pri" id="retry">Попробовать снова</button>`;
  const show = async () => {
    const id = ++demoId, ok = () => demoId === id && tr === t && view === 'train', marks = document.querySelectorAll('.seq span');
    marks.forEach(s => s.classList.remove('on'));
    setBoard(cg, u.after, { last: u.lan, orient, movable: false, cls, shapes: [badgeShape(u.to, cls)] });
    for (const [i, x] of line.entries()) {
      await sleep(i ? 450 : 700); if (!ok()) return;
      if (i % 2 === 0) { cg.setAutoShapes([arrow(x.uci, 'foe')]); await sleep(650); if (!ok()) return; }
      setBoard(cg, x.fen, { last: x.uci, orient, movable: false, cls: i % 2 ? undefined : 'blunder' });
      marks[i]?.classList.add('on');
    }
  };
  if ($('#again')) $('#again').onclick = show;
  $('#retry').onclick = () => { demoId++; t.back(); };
  $('#retry').focus({ focusVisible: false });
  show();
}
const best = () => tr.p.g.an.ev[tr.p.i].lines[0].pv[0];
const resetTrain = () => setBoard(cg, tr.m.before, { last: C.replay(tr.p.g)[tr.p.i - 1]?.lan, orient: col(tr.me) });
async function tryMove(from, to) {
  const t = tr, u = await promoIfNeeded(t.m.before, from, to);
  if (tr !== t) return;
  if (!u) return resetTrain();
  if (u.lan === best()) return endTrain(true, u);
  if (u.lan === t.m.lan) return refute(t, u, t.p.g.an.ev[t.p.i + 1].lines?.[0], 'blunder', 'Этот ход и был в партии');
  slab({ big: rich(C.fig(u.san)), label: 'Проверяю' }); setBoard(cg, u.after, { last: u.lan, orient: col(t.me), movable: false });
  const ch = new Chess(u.after);
  let ev = C.terminal(ch);
  if (!ev) { const r = await engine.search({ pos: 'fen ' + u.after, turn: ch.turn(), movetime: 900, live: true, multipv: 1 }).promise; if (tr !== t || view !== 'train') return; if (!r?.length) return resetTrain(); ev = r[0]; }
  const loss = C.winFor(t.p.g.an.ev[t.p.i], t.me) - C.winFor(ev, t.me);
  if (loss < 5) return endTrain(true, u);
  refute(t, u, ev, loss < 10 ? 'inaccuracy' : 'mistake', 'Не то');
}
function endTrain(ok, mv) {
  const { p, m } = tr, s = db.srs[p.key] || { box: 0 }, clean = ok && !tr.tried; tr.done = true;
  const box = clean ? Math.min(5, s.box + 1) : 0;
  db.srs[p.key] = { box, due: Date.now() + (clean ? INTERVAL[box] * DAY : 6e5) }; mark('m'); jobLabel();
  const u = best(), sol = C.pvSans(m.before, p.g.an.ev[p.i].lines[0].pv, 6), sans = C.numbered(m.before, sol);
  if (mv) setBoard(cg, mv.after, { last: mv.lan, orient: col(tr.me), movable: false, shapes: [badgeShape(mv.to, mv.lan === u ? 'best' : 'excellent')] });
  else setBoard(cg, m.before, { orient: col(tr.me), movable: false, shapes: [arrow(u)] });
  slab({ cls: ok ? 'win' : undefined, big: rich(C.fig(mv ? mv.san : sol[0])), label: ok ? 'Верно!' : 'Было сильнее', text: `${p.n.text.includes(sans.slice(0, 14)) ? '' : `<p>${rich(sans)}</p>`}<p>О ходе ${rich(C.fig(m.san))} из партии: ${rich(p.n.text[0].toLowerCase() + p.n.text.slice(1))}</p><p class="tipx">${clean ? 'Повторим через ' + plural(INTERVAL[box], 'день', 'дня', 'дней') + '.' : 'Повторим через 10 минут.'}</p>` });
  $('#acts').innerHTML = `<button id="og">Открыть партию</button><button class="pri" id="nx">${planned('m') ? 'К плану' : 'Дальше'}</button>`;
  $('#nx').onclick = () => planned('m') ? go('today') : renderMist(); $('#nx').focus({ focusVisible: false }); $('#og').onclick = () => openGame(p.g, p.i + 1);
}

// ---------- задачи на тактику ----------
const tac = () => db.tac ||= T.fresh(heroLevel());
const dueTacs = () => Object.keys(db.srs).filter(k => k.startsWith('t:') && db.srs[k].due <= Date.now()).sort((a, b) => db.srs[a].due - db.srs[b].due).map(k => T.byId(k.slice(2))).filter(Boolean);
// Сколько раз какая тема всплывала в ошибках из своих партий.
function ownThemes() {
  const th = {};
  for (const g of db.games) {
    if (!g.an || !g.hero) continue;
    const black = g.start.split(' ')[1] === 'b';
    g.an.notes.forEach((n, i) => { if (n.theme && C.isSerious(n.cls) && ((i % 2 === 0) !== black ? 'w' : 'b') === g.hero) th[n.theme] = (th[n.theme] || 0) + 1; });
  }
  return th;
}
const needed = () => { const own = ownThemes(), w = T.weights(tac(), own); return Object.keys(T.KINDS).filter(k => T.ownCount(own, k)).sort((a, b) => w[b] - w[a]); };
function example(el, k) {
  const [fen, foe, sol] = T.KINDS[k].ex, ch = new Chess(fen); ch.move(C.uciMove(foe));
  Chessground(el, { fen: ch.fen(), orientation: col(ch.turn()), viewOnly: true, coordinates: false, animation: { enabled: false }, lastMove: [foe.slice(0, 2), foe.slice(2, 4)], drawable: { enabled: false, brushes: BRUSH, autoShapes: [arrow(sol)] } });
}
let run = null; // серия задач: выбранная тема и итоги
function renderTrain() {
  tr = run = null;
  const st = tac(), own = ownThemes(), all = puzzles().length, due = duePuzzles().length, rep = dueTacs().length, top = needed().slice(0, 4), rest = Object.keys(T.KINDS).filter(k => !top.includes(k));
  const card = k => { const [n, ok] = st.th[k] || [0, 0], m = T.ownCount(own, k); return `<button class="egc" data-k="${k}"><span class="mini"></span><b>${T.KINDS[k].name}</b><span class="egg2">${[top.includes(k) && plural(m, 'ошибка', 'ошибки', 'ошибок') + ' в партиях', n ? `решено ${ok} из ${n}` : top.includes(k) ? '' : 'ещё не решал'].filter(Boolean).join(', ')}</span></button>`; };
  const X = i => 100 * i / Math.max(1, st.h.length - 1), lo = Math.min(...st.h), hi = Math.max(...st.h);
  main.innerHTML = `<div class="egs"><div class="oph"><div><h1>Тактика</h1><p>${top.length ? 'Задачи подобраны под твой уровень. Чаще других попадаются темы, на которых ты ошибаешься в партиях.' : 'Задачи подобраны под твой уровень. Когда разберёшь свои партии, программа начнёт чаще давать темы, на которых ты ошибаешься.'}</p></div><div class="row"><button class="btn" id="rush">На скорость</button><button class="btn pri" id="solve">Решать</button></div></div>
  <section class="duo"><div><b>${st.r}</b><h3>Твой рейтинг в задачах</h3><p class="mut">${st.n ? `С первой попытки решено ${st.ok} из ${st.n}.` : 'Это начальная оценка. Первые задачи быстро её уточнят.'}${rep ? ` ${plural(rep, 'задача ждёт', 'задачи ждут', 'задач ждут')} повторения.` : ''}</p>${st.h.length > 4 ? `<svg class="rline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${st.h.map((v, i) => X(i) + ',' + (hi > lo ? 96 - 92 * (v - lo) / (hi - lo) : 50)).join(' ')}"/></svg>` : ''}</div>
  <div><b>${due}</b><h3>${due % 10 === 1 && due % 100 !== 11 ? 'Своя ошибка ждёт' : 'Своих ошибок ждут'} исправления</h3><p class="mut">${all ? 'Позиции из твоих партий, где был ход лучше.' : 'Разбери свою партию, и здесь появятся позиции, где был ход лучше.'}</p>${due ? '<button class="btn" id="mist">Исправить</button>' : ''}</div></section>
  ${top.length ? `<section class="inv"><h2>Тебе нужнее всего</h2><div class="egg">${top.map(card).join('')}</div></section>` : ''}
  <section><h2>${top.length ? 'Остальные темы' : 'Темы'}</h2><div class="egg">${rest.map(card).join('')}</div></section></div>`;
  main.querySelectorAll('[data-k]').forEach(b => { example(b.firstChild, b.dataset.k); b.onclick = () => startTac(b.dataset.k); });
  $('#solve').onclick = () => startTac(); $('#rush').onclick = () => Rush.open(); if ($('#mist')) $('#mist').onclick = () => renderMist();
}
function startTac(only) { main.scrollTop = 0; run = { only, log: [] }; nextTac(); }
function nextTac() {
  demoId++;
  const last = tr?.p.id, rep = dueTacs().filter(p => p.id !== last && (!run.only || p.k.includes(run.only)))[0], p = rep || T.pick(tac(), ownThemes(), run.only), me = p.fen.split(' ')[1] === 'w' ? 'b' : 'w';
  const t = tr = { p, me, rep: !!rep, ch: new Chess(p.fen), i: 1, tried: false, soft: false, back: tacAsk };
  main.innerHTML = `<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}Тактика</button><span class="sp"></span><span>Твой рейтинг <b class="num" id="myr">${tac().r}</b></span></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b>${cs(me)} Ход ${me === 'w' ? 'белых' : 'чёрных'}</b><span class="mut">${rep ? 'Повторение, задача' : 'Задача'} на ${p.r}</span></div><span class="sq" id="log"></span></div>
  <div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => go('train');
  cg = makeBoard($('#board'), tacMove); tacLog();
  setBoard(cg, p.fen, { orient: col(me), movable: false });
  slab({ big: '…', label: 'Соперник ходит' });
  sleep(600).then(() => { if (tr !== t || view !== 'train') return; t.ch.move(C.uciMove(p.mv[0])); t.start = t.ch.fen(); tacAsk(); });
}
function tacLog() { const el = $('#log'), l = run.log; el.innerHTML = l.slice(-30).map(ok => `<i class="${ok ? 'known' : ''}"></i>`).join(''); el.setAttribute('role', 'img'); el.setAttribute('aria-label', l.length ? `В этой серии с первой попытки ${l.filter(Boolean).length} из ${l.length}` : 'Серия только началась'); }
function tacAsk() {
  const t = tr, last = t.ch.history({ verbose: true }).at(-1), id = ++demoId, kind = T.KINDS[run.only];
  setBoard(cg, t.ch.fen(), { last: last.lan, orient: col(t.me), shapes: [arrow(last.lan, 'foe')] });
  sleep(1100).then(() => { if (demoId === id && tr === t) cg.setAutoShapes([]); });
  slab({ inv: true, big: rich(C.fig(last.san)), label: t.i > 1 ? 'Верно, ищи дальше' : t.ch.inCheck() ? 'Тебе шах. Найди лучший ответ' : 'Найди лучший ответ', text: `<p>${kind ? `<b>${kind.name}.</b> ${kind.how}` : t.i > 1 ? 'Соперник ответил. Доведи дело до конца.' : 'Соперник только что сделал этот ход. Чем он плох?'}</p>` });
  $('#acts').innerHTML = '<button id="hint">Подсказка</button><button id="show">Показать решение</button>';
  $('#hint').onclick = () => { demoId++; tacFail(t); cg.setAutoShapes([{ orig: t.p.mv[t.i].slice(0, 2), brush: 'best' }]); };
  $('#show').onclick = () => tacShow(t);
}
// Первая осечка сразу меняет рейтинг и отправляет задачу на повторение.
function tacFail(t) {
  if (t.tried) return;
  t.tried = true; if (!t.rep) t.d = T.rate(tac(), t.p, false);
  db.srs['t:' + t.p.id] = { box: 0, due: Date.now() + 6e5 }; save(); jobLabel(); $('#myr').textContent = tac().r;
}
async function tacShow(t) {
  tacFail(t); const id = ++demoId; $('#acts').innerHTML = ''; let u = null;
  slab({ big: '…', label: 'Показываю решение' });
  for (; t.i <= t.p.mv.length; t.i++) {
    const mine = t.i % 2 === 1, v = t.p.mv[t.i]; if (!v) break;
    cg.setAutoShapes([arrow(v, mine ? 'best' : 'foe')]); await sleep(650); if (demoId !== id || tr !== t) return;
    u = t.ch.move(C.uciMove(v)); setBoard(cg, t.ch.fen(), { last: u.lan, orient: col(t.me), movable: false }); await sleep(450); if (demoId !== id || tr !== t) return;
  }
  tacEnd(false, u);
}
async function tacMove(from, to) {
  const t = tr, fen = t.ch.fen(), u = await promoIfNeeded(fen, from, to), orient = col(t.me);
  if (tr !== t) return;
  if (!u) return tacAsk();
  demoId++;
  const mate = u.san.endsWith('#');
  if (u.lan === t.p.mv[t.i] || mate) {
    t.ch.move(C.uciMove(u.lan)); setBoard(cg, t.ch.fen(), { last: u.lan, orient, movable: false, shapes: [badgeShape(u.to, 'best')] });
    if (mate || !t.p.mv[t.i + 1]) return tacEnd(true, u);
    $('#acts').innerHTML = ''; await sleep(550); if (tr !== t || view !== 'train') return;
    t.ch.move(C.uciMove(t.p.mv[t.i + 1])); t.i += 2; return tacAsk();
  }
  slab({ big: rich(C.fig(u.san)), label: 'Проверяю' }); $('#acts').innerHTML = ''; setBoard(cg, u.after, { last: u.lan, orient, movable: false });
  const ch = new Chess(u.after); let ev = C.terminal(ch);
  if (!ev) { const r = await engine.search({ pos: 'fen ' + u.after, turn: ch.turn(), movetime: 600, live: true, multipv: 1 }).promise; if (tr !== t || view !== 'train') return; if (!r?.length) return tacAsk(); ev = r[0]; }
  // Ход тоже выигрывает: один раз просим поискать сильнее и ошибкой не считаем.
  if (!t.soft && C.winFor(ev, t.me) >= 90) {
    t.soft = true; slab({ inv: true, big: rich(C.fig(u.san)), label: 'Тоже выигрывает', text: '<p>Но есть ход ещё сильнее. Поищи его, это не считается ошибкой.</p>' });
    $('#acts').innerHTML = '<button class="pri" id="retry">Искать дальше</button>'; $('#retry').onclick = tacAsk; $('#retry').focus({ focusVisible: false }); return;
  }
  tacFail(t); refute(t, u, ev, 'mistake', 'Не то');
}
function tacEnd(ok, u) {
  const t = tr, st = tac(), clean = ok && !t.tried, key = 't:' + t.p.id; demoId++;
  if (clean && !t.rep) t.d = T.rate(st, t.p, true);
  let when = 'Эта задача вернётся через 10 минут.';
  if (clean) { // повторяем только то, что однажды не решилось; после трёх чистых раз отпускаем
    const box = (db.srs[key]?.box || 0) + 1;
    if (!t.rep || box > 3) { delete db.srs[key]; when = t.rep ? 'Больше не повторяем, ты её выучил.' : ''; } else { db.srs[key] = { box, due: Date.now() + INTERVAL[box] * DAY }; when = `Повторим через ${plural(INTERVAL[box], 'день', 'дня', 'дней')}.`; }
  }
  run.log.push(clean); mark('t'); jobLabel(); tacLog(); $('#myr').textContent = st.r;
  const sol = t.p.mv.slice(1), first = new Chess(t.start).move(C.uciMove(sol[0])), i1 = C.idea(t.start, sol[0], 1), names = [...t.p.k].map(k => T.KINDS[k].name);
  setBoard(cg, t.ch.fen(), { last: u?.lan, orient: col(t.me), movable: false, shapes: u && u.color === t.me ? [badgeShape(u.to, 'best')] : [] });
  slab({ cls: ok ? 'win' : undefined, big: rich(C.fig(first.san)), label: `${clean ? 'Верно!' : ok ? 'Решено, но не сразу.' : 'Вот решение.'}${t.d ? ` Рейтинг ${t.d > 0 ? '+' : '−'}${Math.abs(t.d)}` : ''}`,
    text: `<p>${i1 ? rich(C.fig(first.san)) + ' ' + rich(C.fig(i1)) + '. ' : ''}${sol.length > 1 ? 'Решение: ' + rich(C.numbered(t.start.replace(/\d+$/, '1'), C.pvSans(t.start, sol, 12))) : ''}</p><p class="tipx">${names.length > 1 ? 'Темы' : 'Тема'}: ${names.map(n => n[0].toLowerCase() + n.slice(1)).join(', ')}. ${when}</p>` });
  $('#acts').innerHTML = `<button id="og">Разобрать на доске</button><button class="pri" id="nx">${planned('t') ? 'К плану' : 'Следующая'}</button>`;
  $('#og').onclick = () => openBoard(t.start); $('#nx').onclick = () => planned('t') ? go('today') : nextTac(); $('#nx').focus({ focusVisible: false });
}

// ---------- план на день ----------
const today = () => dayKey(new Date());
const did = k => db.days[today()]?.[k] || 0;
const need = k => k === 't' ? 5 : k === 'm' ? Math.min(3, did('m') + duePuzzles().length) : 1;
let flow = null; // какой пункт плана сейчас идёт
const planned = k => flow === k && did(k) >= need(k);
function mark(k) { const d = db.days[today()] ||= {}; d[k] = (d[k] || 0) + 1; save(); }
// Вариант дебюта и эндшпиль выбираются утром и до вечера не меняются.
function plan() {
  const P = db.plan, okE = P && endings().some(e => e.id === P.e);
  if (P?.d === today() && okE) return P;
  const due = dueLines()[0], c = due?.c || COURSES.find(c => c.lines.some((l, k) => opState(c, k) !== 'new') && nextLine(c) != null) || weakest() || COURSES[0];
  const e = dueEndings()[0] || endings().find(p => srsState(egKey(p)) === 'new') || ENDGAMES[0];
  db.plan = { d: today(), o: P?.d === today() ? P.o : [c.id, due ? due.k : nextLine(c) ?? 0], e: e.id }; save();
  return db.plan;
}
const weakest = () => { const st = new Map(COURSES.map(c => [c, opStats(c)])); return COURSES.filter(c => st.get(c).n >= 3 && c.lines.some((l, k) => opState(c, k) === 'new')).sort((a, b) => lost(st.get(b)) - lost(st.get(a)))[0]; };
const trained = d => Object.values(db.days[d] || {}).some(n => n > 0);
const dayAgo = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return dayKey(d); };
function streak() { let n = 0, i = trained(today()) ? 0 : 1; while (trained(dayAgo(i))) { n++; i++; } return n; }
// Самый дорогой ход игрока в партии.
function turning(g) {
  const black = g.start.split(' ')[1] === 'b'; let b = -1;
  g.an.notes.forEach((n, i) => { if (((i % 2 === 0) !== black ? 'w' : 'b') === g.hero && C.isSerious(n.cls) && (b < 0 || n.loss > g.an.notes[b].loss)) b = i; });
  return b;
}
function renderToday() {
  const P = plan(), c = COURSES.find(c => c.id === P.o[0]) || COURSES[0], k = c.lines[P.o[1]] ? P.o[1] : 0, e = endings().find(e => e.id === P.e), top = needed()[0], mist = duePuzzles()[0];
  const items = [
    { k: 't', name: 'Задачи на тактику', sub: top ? `Чаще других будет тема «${T.KINDS[top].name.toLowerCase()}»: на ней ты теряешь больше всего.` : `Под твой рейтинг в задачах, сейчас это ${tac().r}.`, min: 5, draw: el => example(el, top || 'f') },
    { k: 'm', name: 'Свои ошибки', sub: 'Позиции из твоих партий, где был ход лучше.', min: need('m'), draw: el => mini(el, mist ? C.replay(mist.g)[mist.i].before : DEFAULT_POSITION, mist?.g.hero) },
    { k: 'o', name: c.name, sub: `Дебют за ${c.side === 'w' ? 'белых' : 'чёрных'}: ${c.lines[k].name.toLowerCase()}.`, min: 2, draw: el => mini(el, lineMv(c.lines[k]).at(-1).after, c.side) },
    { k: 'e', name: e.own ? 'Концовка из твоей партии' : e.name, sub: e.own ? e.name + '. ' + goalText(e) + ' в этот раз.' : `Эндшпиль: ${goalText(e).toLowerCase()} против Stockfish.`, min: 3, draw: el => mini(el, egFen(e), egFen(e).split(' ')[1]) },
  ].filter(x => need(x.k));
  const left = items.filter(x => did(x.k) < need(x.k)), next = left[0], any = items.some(x => did(x.k)), min = left.reduce((s, x) => s + Math.ceil(x.min * (1 - did(x.k) / need(x.k))), 0);
  const fresh = db.games.filter(g => g.fresh && g.an && g.hero).slice(0, 4), wait = db.games.filter(g => g.fresh && !g.an).length, days = streak(), wd = (new Date().getDay() + 6) % 7;
  const cells = Array.from({ length: 14 }, (_, i) => { const n = 7 + wd - i, d = dayAgo(n); return n < 0 ? `<i class="${i % 2 ? 'k' : ''} no"></i>` : `<i class="${i % 2 ? 'k' : ''} ${trained(d) ? 'on' : ''}" title="${d.split('.').reverse().join('.')}${trained(d) ? ', тренировался' : ''}"></i>`; }).join('');
  main.innerHTML = `<div class="tdy"><div class="tdl"><div class="oph"><div><h1>Сегодня</h1><p>${!next ? 'План выполнен. Теперь самое время сыграть партию.' : `${new Date().toLocaleString('ru', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, x => x.toUpperCase())}. ${any ? 'Осталось' : 'Это займёт'} примерно ${plural(min, 'минуту', 'минуты', 'минут')}.`}</p></div><button class="btn pri" id="st">${!next ? 'Сыграть с ' + FOE : any ? 'Продолжить' : 'Начать'}</button></div>
  ${items.map(x => { const n = need(x.k), d = Math.min(n, did(x.k)); return `<button class="oprow tdr ${x === next ? 'now' : d >= n ? 'fin' : ''}" data-p="${x.k}"><span class="mini"></span><span class="ot"><b>${esc(x.name)}</b><span class="mv1">${rich(C.fig(x.sub))}</span><span class="sq" role="img" aria-label="Сделано ${d} из ${n}">${Array.from({ length: n }, (_, i) => `<i class="${i < d ? 'known' : ''}"></i>`).join('')}</span></span><span class="tm">${d >= n ? 'Готово' : x.min + ' мин'}</span></button>`; }).join('')}</div>
  <aside><div class="stk">${days ? `<b class="huge">${days}</b>` : ''}<h3>${!days ? 'Первая тренировка начнёт серию дней' : days % 10 === 1 && days % 100 !== 11 ? 'день подряд' : days % 10 >= 2 && days % 10 <= 4 && (days % 100 < 12 || days % 100 > 14) ? 'дня подряд' : 'дней подряд'}</h3><div class="wks" role="img" aria-label="Тренировки за две недели">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(d => `<span>${d}</span>`).join('')}${cells}</div></div>
  ${fresh.length || wait ? `<div class="frs"><h2>Новые партии</h2>${wait ? `<p class="mut">${running && autoIds.has(running.id) ? 'Разбираю' : 'Ждут разбора'}: ${plural(wait, 'партия', 'партии', 'партий')}.</p>` : ''}${fresh.map((g, i) => { const b = turning(g), m = b >= 0 && C.replay(g)[b]; return `<button data-f="${i}">${scoreBox(score(g))}<span><b>${esc(g.hero === 'w' ? g.black : g.white)}</b><span>${m ? `Решил ход ${rich(C.numbered(m.before, [m.san]))}: минус ${Math.round(g.an.notes[b].loss)}% шансов` : 'Без серьёзных ошибок'}</span></span><em>${g.an.acc[g.hero] ?? '–'}</em></button>`; }).join('')}</div>` : ''}</aside></div>`;
  main.querySelectorAll('.tdr').forEach(b => { const x = items.find(x => x.k === b.dataset.p); x.draw(b.firstChild); b.onclick = () => startPlan(x.k); });
  main.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const g = fresh[b.dataset.f], i = turning(g); openGame(g, i + 1); });
  $('#st').onclick = () => next ? startPlan(next.k) : go('play');
}
const mini = (el, fen, side) => Chessground(el, { fen, orientation: col(side || 'w'), viewOnly: true, coordinates: false, animation: { enabled: false } });
function startPlan(k) {
  const P = plan(); go({ t: 'train', m: 'train', o: 'openings', e: 'endings' }[k]); flow = k;
  if (k === 't') startTac(); else if (k === 'm') renderMist();
  else if (k === 'o') { const c = COURSES.find(c => c.id === P.o[0]) || COURSES[0], i = c.lines[P.o[1]] ? P.o[1] : 0; startLine(c, i, opState(c, i) !== 'new'); }
  else startEnding(endings().find(e => e.id === P.e));
}

// ---------- прогресс ----------
function renderProgress() {
  const gs = db.games.filter(g => g.an && g.hero && g.an.acc[g.hero] != null).sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || a.added - b.added);
  if (!gs.length) { main.innerHTML = '<div class="blank"><h1>Сначала разбери партию</h1><p class="mut">После первой своей партии здесь появятся точность, частые ошибки и советы.</p><button class="btn pri" id="tolib">К партиям</button></div>'; $('#tolib').onclick = () => go('library'); return; }
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0, acc = gs.map(g => g.an.acc[g.hero]);
  const th = {}, ph = [[], [], []], ops = {}, gems = []; let brill = 0, blun = 0, typ = 0, slips = 0, known = false;
  for (const g of gs) {
    const mv = C.replay(g);
    g.an.notes.forEach((n, i) => {
      if (mv[i].color !== g.hero) return;
      if (n.cls === 'brilliant') brill++; if (n.cls === 'blunder') blun++;
      if (n.theme && C.isSerious(n.cls)) th[n.theme] = (th[n.theme] || 0) + 1;
      ph[n.ph].push(n.loss);
      if (n.hp == null) return;
      known = true;
      if (C.isSerious(n.cls)) { if (typical(n)) typ++; else if (slip(n)) slips++; }
      const w = C.winFor(g.an.ev[i], g.hero);
      if (['brilliant', 'great', 'best'].includes(n.cls) && n.hp < 12 && w > 12 && w < 97) gems.push({ g, i, n, m: mv[i] });
    });
    const o = (g.an.opening?.[1] || 'Без названия').split(':')[0], k = o + '|' + g.hero, r = ops[k] ||= { o, h: g.hero, n: 0, s: 0, f: 0, a: [] };
    r.n++; r.a.push(g.an.acc[g.hero]); if (g.result !== '*') { r.f++; r.s += { d: .5, 1: 1, 0: 0 }[score(g)]; }
  }
  const last = acc.slice(-10), before = acc.slice(-20, -10), d = before.length >= 5 ? avg(last) - avg(before) : null;
  const top = Object.entries(th).sort((a, b) => b[1] - a[1]), mx = top[0]?.[1] || 1;
  const phn = ['Дебют', 'Миттельшпиль', 'Эндшпиль'], pl = ph.map(avg), pm = Math.max(...pl) || 1, worst = pl.reduce((b, x, i) => ph[i].length >= 10 && x > (b < 0 ? 0 : pl[b]) ? i : b, -1);
  const X = i => acc.length === 1 ? 50 : 100 * i / (acc.length - 1), lo = Math.max(0, Math.floor((Math.min(...acc) - 5) / 10) * 10), Y = v => 100 * (100 - v) / (100 - lo), step = lo >= 60 ? 10 : 20;
  const ticks = []; for (let v = 100; v >= lo; v -= step) ticks.push(v);
  main.innerHTML = `<div class="pg"><section class="top"><div><span>Средняя точность, ${last.length > 1 ? 'последние ' : ''}${plural(last.length, 'партия', 'партии', 'партий')}</span><div class="huge">${avg(last).toFixed(1)}</div>${d == null ? '' : `<span>${d >= 0 ? 'Выросла' : 'Упала'} на ${Math.abs(d).toFixed(1)}: до этого было ${avg(before).toFixed(1)}</span>`}
  <dl><div><dt>Разобрано партий</dt><dd>${gs.length}</dd></div><div><dt>Зевков за партию</dt><dd>${(blun / gs.length).toFixed(1)}</dd></div><div><dt>Бриллиантов</dt><dd>${brill}</dd></div></dl></div>
  <div><h2>Точность по партиям</h2><div class="chart" id="ch">${ticks.map(v => `<div class="gl" style="top:${Y(v)}%"><span class="num">${v}</span></div>`).join('')}<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline fill="none" style="stroke:var(--ink)" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${acc.map((v, i) => X(i) + ',' + Y(v)).join(' ')}"/></svg>${acc.length <= 60 ? acc.map((v, i) => `<span class="pt" style="left:${X(i)}%;top:${Y(v)}%"></span>`).join('') : ''}<span class="hov"></span></div></div></section>
  <section><div class="hd"><h2>Над чем работать</h2><span class="sp"></span>${top.length ? '<button class="btn pri" id="tt">Тренировать мои ошибки</button>' : ''}</div>${top.map(([k, n], i) => `<div class="wk"><span class="c">${n}</span><h3>${C.THEMES[k].name}</h3><p class="mut">${i < 3 ? C.tip(k, Math.floor(Date.now() / DAY) + i) : ''}</p><div class="ln2"><i style="width:${100 * n / mx}%"></i></div></div>`).join('') || '<p>Серьёзных ошибок в разобранных партиях нет.</p>'}</section>
  ${known ? `<section class="duo"><div><b>${typ}</b><h3>${typ === 1 ? 'Типичная ошибка' : 'Типичных ошибок'}</h3><p class="mut">Так же часто ошибаются игроки твоего уровня. Исправишь их и обгонишь остальных: с них начинается тренировка.</p></div><div><b>${slips}</b><h3>${slips === 1 ? 'Случайный промах' : 'Случайных промахов'}</h3><p class="mut">На твоём уровне так почти не играют. Чаще всего это спешка, помогает проверка перед ходом.</p></div></section>` : ''}
  ${gems.length ? `<section><h2>Твои редкие находки</h2><p class="mut" style="margin-top:6px">Сильные ходы, которые мало кто нашёл бы на твоём уровне.</p><div class="gems">${gems.sort((a, b) => a.n.hp - b.n.hp).slice(0, 3).map((x, k) => `<button data-g="${k}"><span class="gm">${rich(C.fig(x.m.san))}</span><span>Нашли бы ${share(x.n.hp)}</span><span class="mut">${esc(x.g.white)} – ${esc(x.g.black)}</span></button>`).join('')}</div></section>` : ''}
  ${Tm.section(gs)}<section><div class="hd"><h2>Где теряешь больше</h2><span class="sp"></span>${worst === 0 ? '<button class="btn" id="tosch" data-to="openings">Подтянуть дебюты</button>' : worst === 2 ? '<button class="btn" id="tosch" data-to="endings">Подтянуть эндшпили</button>' : ''}</div><p class="mut" style="margin-top:6px">Сколько процентов шансов на победу в среднем уходит за один ход.</p><div class="ph">${phn.map((n, i) => `<div class="${i === worst ? 'worst' : ''}"><div class="col"><i style="height:${ph[i].length ? Math.max(3, 100 * pl[i] / pm) : 0}%"></i></div><b>${ph[i].length ? pl[i].toFixed(1) : '–'}</b>${n}</div>`).join('')}</div></section>
  <section style="border:0"><h2>Дебюты</h2><table><thead><tr><th>Дебют</th><th>Цвет</th><th class="r">Партий</th><th class="r">Очки</th><th class="r">Точность</th></tr></thead><tbody>${Object.values(ops).sort((a, b) => b.n - a.n).slice(0, 15).map(r => `<tr><td><b>${esc(r.o)}</b></td><td>${cs(r.h)} ${r.h === 'w' ? 'белые' : 'чёрные'}</td><td class="r num">${r.n}</td><td class="r num">${r.f ? Math.round(100 * r.s / r.f) + '%' : '–'}</td><td class="r num">${avg(r.a).toFixed(1)}</td></tr>`).join('')}</tbody></table></section></div>`;
  hover($('#ch'), acc.length - 1, i => `${gs[i].white} – ${gs[i].black}: ${acc[i]}`, i => openGame(gs[i]));
  if ($('#tt')) $('#tt').onclick = () => { go('train'); renderMist(); };
  if ($('#tosch')) $('#tosch').onclick = e => go(e.currentTarget.dataset.to);
  main.querySelectorAll('[data-g]').forEach(b => b.onclick = () => openGame(gems[b.dataset.g].g, gems[b.dataset.g].i + 1));
}

// ---------- дебюты ----------
const COURSES = OPENINGS.map(c => ({ ...c, lines: c.lines.map(([name, pgn]) => ({ name, pgn })) }));
const lineMv = l => l.mv ||= l.pgn.split(' ').reduce((ch, s) => (ch.move(s), ch), new Chess()).history({ verbose: true });
const opKey = (c, k) => `op:${c.id}:${k}`;
const srsState = key => { const s = db.srs[key]; return !s ? 'new' : s.due <= Date.now() ? 'due' : s.box ? 'known' : 'wait'; };
const opState = (c, k) => srsState(opKey(c, k));
const dueLines = () => COURSES.flatMap(c => c.lines.map((l, k) => ({ c, k }))).filter(x => opState(x.c, x.k) === 'due').sort((a, b) => db.srs[opKey(a.c, a.k)].due - db.srs[opKey(b.c, b.k)].due);
// Сколько первых ходов у всех вариантов дебюта общие: отсюда начинается сам дебют.
function opStart(c) {
  const all = c.lines.map(l => l.pgn.split(' ')); let i = 0;
  while (all.every(a => a[i] && a[i] === all[0][i])) i++;
  return i;
}
// Результаты игрока в дебюте: разобранные партии и загруженные месяцы chess.com.
function opStats(c) {
  const seen = new Set(), r = { n: 0, s: 0 };
  const add = (url, side, head, pts) => { if (side !== c.side || pts == null || (url && seen.has(url)) || !c.key.test(head)) return; if (url) seen.add(url); r.n++; r.s += pts; };
  for (const g of db.games) if (g.hero) add(g.url, g.hero, C.replay(g).slice(0, 8).map(m => m.san).join(' ') + ' ', { d: .5, 1: 1, 0: 0 }[score(g)]);
  for (const g of Object.values(cc.cache).flatMap(d => Object.values(d).flat())) {
    g.head ??= g.pgn.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, '').replace(/\d+\.+/g, ' ').trim().split(/\s+/).slice(0, 8).join(' ') + ' ';
    add(g.url, g.side, g.head, { 'Победа': 1, 'Поражение': 0, 'Ничья': .5 }[g.res]);
  }
  return r;
}
let opn = null, les = null; // открытый дебют и идущий урок
function renderOpenings() { les ? renderLesson() : opn ? renderCourse() : renderOpList(); }
function renderOpList() {
  const due = dueLines(), st = new Map(COURSES.map(c => [c, opStats(c)]));
  const weak = weakest(), s = weak && st.get(weak);
  const row = c => { const s = st.get(c); return `<button class="oprow" data-c="${c.id}"><span class="mini"></span><span class="ot"><b>${esc(c.name)}</b><span class="mv1">${rich(C.fig(C.numbered(DEFAULT_POSITION, c.lines[0].pgn.split(' ').slice(0, 5))))}</span>
    <span class="sq" role="img" aria-label="Выучено ${c.lines.filter((l, k) => db.srs[opKey(c, k)]?.box).length} из ${c.lines.length}">${c.lines.map((l, k) => `<i class="${opState(c, k)}"></i>`).join('')}</span>${s.n ? `<small>${plural(s.n, 'партия', 'партии', 'партий')}, ${Math.round(100 * s.s / s.n)}% очков</small>` : ''}</span></button>`; };
  main.innerHTML = `<div class="ops"><div class="oph"><div><h1>Дебюты</h1><p>${weak ? `Больше всего очков уходит здесь: ${esc(weak.name)}, ${plural(s.n, 'партия', 'партии', 'партий')}, ${Math.round(100 * s.s / s.n)}% очков. Начни с этого дебюта.` : 'Выбери один дебют за белых и пару за чёрных: ответ на e4 и ответ на d4. Этого хватит надолго.'}</p></div>
  ${due.length ? `<button class="btn pri" id="rep">Повторить ${plural(due.length, 'вариант', 'варианта', 'вариантов')}</button>` : weak ? '<button class="btn pri" id="weak">Учить</button>' : ''}</div>
  ${[['w', 'Белыми'], ['b', 'Чёрными']].map(([c, t]) => `<section class="half ${c}"><h2>${t}</h2>${COURSES.filter(x => x.side === c).map(row).join('')}</section>`).join('')}${R.section()}</div>`;
  main.querySelectorAll('.oprow').forEach(b => {
    const c = COURSES.find(c => c.id === b.dataset.c), L = lineMv(c.lines[0]);
    Chessground(b.firstChild, { fen: L.at(-1).after, orientation: col(c.side), viewOnly: true, coordinates: false, animation: { enabled: false } });
    b.onclick = () => { opn = c; main.scrollTop = 0; renderOpenings(); };
  });
  if ($('#rep')) $('#rep').onclick = () => startLine(due[0].c, due[0].k, true, due.slice(1));
  if ($('#weak')) $('#weak').onclick = () => { opn = weak; main.scrollTop = 0; renderOpenings(); };
  R.bind(main);
}
// Репертуар из своих партий живёт в repertoire.js: передаём ему помощники отсюда.
R.init({ main, db: () => db, view: () => view, save, jobLabel, slab, setBoard, makeBoard, arrow, badgeShape, rich, esc, ico, cs, col, plural, promo: promoIfNeeded, engine, sleep, openGame, back: () => { les = opn = null; main.scrollTop = 0; renderOpenings(); }, INTERVAL, DAY,
  mini: (el, fen, side, last, shapes) => Chessground(el, { fen, orientation: col(side), viewOnly: true, coordinates: false, animation: { enabled: false }, lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : undefined, drawable: { enabled: false, brushes: BRUSH, autoShapes: shapes } }) });
const lost = s => s.n - s.s;
// Как часто живые игроки твоего уровня выбирают каждый вариант: перемножаем вероятности ответов соперника до развилки.
async function opOdds(c) {
  const lv = heroLevel(), memo = {}, from = opStart(c);
  if (c.odds && c.lv === lv) return true;
  const pr = c.lines.map(() => []);
  for (const [k, l] of c.lines.entries()) for (const [i, m] of lineMv(l).entries()) {
    if (m.color === c.side) continue;
    const at = lineMv(l).slice(0, i).map(x => x.lan).join(' ');
    memo[at] ??= await maia.policy(lv, `fen ${DEFAULT_POSITION}` + (at ? ' moves ' + at : ''));
    if (!memo[at]) return false;
    pr[k][i] = memo[at].find(x => x[0] === m.lan)?.[1] ?? 0;
  }
  c.pr = pr; c.lv = lv;
  c.odds = c.lines.map((l, k) => {
    const a = l.pgn.split(' '); let end = from;
    for (const o of c.lines) if (o !== l) { const b = o.pgn.split(' '); let i = 0; while (a[i] && a[i] === b[i]) i++; end = Math.max(end, i + 1); }
    return 100 * a.slice(0, end).reduce((s, _, i) => i >= from && pr[k][i] != null ? s * pr[k][i] / 100 : s, 1);
  });
  return true;
}
const nextLine = c => c.lines.map((l, k) => k).filter(k => opState(c, k) === 'due')[0] ?? c.lines.map((l, k) => k).filter(k => opState(c, k) === 'new').sort((a, b) => c.odds ? c.odds[b] - c.odds[a] : a - b)[0];
const inDays = t => { const d = Math.ceil((t - Date.now()) / DAY); return t - Date.now() < 36e5 ? 'скоро повтор' : d <= 1 ? 'повтор завтра' : 'повтор через ' + plural(d, 'день', 'дня', 'дней'); };
function renderCourse() {
  const c = opn, nx = nextLine(c), show = k => { const L = lineMv(c.lines[k]); setBoard(cg, L.at(-1).after, { last: L.at(-1).lan, orient: col(c.side), movable: false }); };
  main.innerHTML = `<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}Все дебюты</button><span class="sp"></span>${cs(c.side)}<span>за ${c.side === 'w' ? 'белых' : 'чёрных'}</span></div>
  <div class="slab tall inv" id="coach"><h1 class="onm">${esc(c.name)}</h1><div class="tx"><p>${rich(C.fig(c.plan))}</p></div></div>
  <div class="task ol"><div class="olh mut"><span>Варианты</span><span id="oddsh"></span></div>${c.lines.map((l, k) => { const s = opState(c, k), r = db.srs[opKey(c, k)]; return `<button class="olr" data-k="${k}"><i class="${s}"></i><b>${esc(l.name)}</b><span class="mut">${{ new: '', due: 'пора повторить', known: inDays(r?.due), wait: 'скоро повтор' }[s]}</span><em class="num"></em></button>`; }).join('')}</div>
  <div class="acts" id="acts"><button id="prac">Сыграть с ${FOE}</button>${nx == null ? '' : `<button class="pri" id="learn">${opState(c, nx) === 'due' ? 'Повторить' : 'Учить'}</button>`}</div></section></div>`;
  cg = makeBoard($('#board'), () => {}); show(0);
  $('#back').onclick = () => { opn = null; renderOpenings(); };
  main.querySelectorAll('.olr').forEach(b => { const k = +b.dataset.k; b.onmouseenter = b.onfocus = () => show(k); b.onclick = () => startLine(c, k, opState(c, k) !== 'new'); });
  if ($('#learn')) $('#learn').onclick = () => { const k = nextLine(c); startLine(c, k, opState(c, k) !== 'new'); };
  $('#prac').onclick = e => practice(e.currentTarget, c, lineMv(c.lines[0]).slice(0, opStart(c)).map(m => m.lan));
  opOdds(c).then(ok => {
    if (!ok || view !== 'openings' || opn !== c || les) return;
    $('#oddsh').textContent = `Как часто встретится на уровне ${c.lv}`;
    main.querySelectorAll('.olr em').forEach((e, k) => { e.textContent = share(c.odds[k]).replace('меньше ', '<'); });
  });
}
// Партия с Maia из позиции дебюта: соперник отвечает так, как играют люди твоего уровня.
function practice(btn, c, moves) {
  const P = db.play;
  if (P && P.moves.length > (P.from || 0) && !playResult(playPos()) && !btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = 'Бросить прошлую партию?'; return; }
  db.play = { level: heroLevel(), side: c.side, moves, from: moves.length, course: c.id, at: Date.now(), resigned: false }; save(); go('play');
}
function startLine(c, k, test, queue = []) { opn = c; les = { c, k, L: lineMv(c.lines[k]), i: 0, errs: 0, test, queue }; opOdds(c); renderLesson(); }
function renderLesson() {
  const s = les, l = s.c.lines[s.k];
  main.innerHTML = `<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}${esc(s.c.name)}</button></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b>${esc(l.name)}</b><span class="mut">${s.test ? 'без подсказок' : 'с подсказками'}</span></div><span class="pips done" id="pips" aria-hidden="true"></span><p class="opm" id="opm"></p></div>
  <div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => { demoId++; les = null; renderOpenings(); };
  cg = makeBoard($('#board'), lessonMove);
  step();
}
const why1 = (c, m, sep = ' ') => { const t = c.notes[m.san] || C.idea(m.before, m.lan, 0); return `${rich(C.fig(m.san))}${t ? sep + rich(C.fig(t)) : ''}.`; };
function step() {
  const s = les, m = s.L[s.i], prev = s.L[s.i - 1], me = s.c.side, mine = m?.color === me, orient = col(me), my = s.L.filter(x => x.color === me).length;
  $('#pips').innerHTML = Array.from({ length: my }, (_, i) => `<i class="${i < s.L.slice(0, s.i).filter(x => x.color === me).length ? 'on' : ''}"></i>`).join('');
  $('#opm').innerHTML = s.i ? rich(C.fig(C.numbered(DEFAULT_POSITION, s.L.slice(0, s.i).map(x => x.san))).replace(/(\d\.) /g, '$1\u00a0')) : '';
  setBoard(cg, m ? m.before : prev.after, { last: prev?.lan, orient, movable: mine, shapes: mine && !s.test ? [arrow(m.lan)] : [] });
  if (!m) return endLine();
  if (!mine) { const id = ++demoId; if (!prev) slab({ big: '…', label: 'Белые начинают' }); sleep(prev ? 600 : 800).then(() => { if (demoId === id && les === s && view === 'openings') { s.i++; step(); } }); return; }
  const p = prev && s.c.pr?.[s.k][s.i - 1], foe = prev ? `Соперник сыграл ${rich(C.fig(prev.san))}${p != null ? `, на уровне ${s.c.lv} так ${s.i > 1 ? 'отвечают' : 'начинают'} ${share(p)}` : ''}.` : '';
  if (s.test) slab({ inv: true, big: '?', label: prev ? 'Твой ход' : 'Начинай', text: foe ? `<p>${foe}</p>` : '' });
  else slab({ inv: true, big: rich(C.fig(m.san)), label: 'Сыграй этот ход', text: `<p>${why1(s.c, m)}</p>${foe ? `<p class="tipx">${foe}</p>` : ''}` });
  $('#acts').innerHTML = s.test ? '<button id="tell">Показать ход</button>' : '<button id="skip">Уже знаю, проверь меня</button>';
  if ($('#tell')) $('#tell').onclick = () => { s.errs++; correct(m, ''); };
  if ($('#skip')) $('#skip').onclick = () => startLine(s.c, s.k, true, s.queue);
}
// Ученик пошёл иначе или попросил показать ход: рисуем нужный ход стрелкой и ждём его на доске.
function correct(m, played, other) {
  const s = les, prev = s.L[s.i - 1];
  slab({ cls: played && !other ? 'inaccuracy' : undefined, inv: !played || other, big: rich(C.fig(played || m.san)), label: !played ? 'Сыграй этот ход' : other ? 'Это ход из другого варианта' : 'По плану другой ход', text: `<p>${played ? 'Сейчас играй ' + why1(s.c, m, ': ') : why1(s.c, m)}</p>` });
  setBoard(cg, m.before, { last: prev?.lan, orient: col(s.c.side), shapes: [arrow(m.lan)] });
}
async function lessonMove(from, to) {
  const s = les, m = s.L[s.i], u = await promoIfNeeded(m.before, from, to);
  if (les !== s) return;
  if (!u) return step();
  if (u.lan === m.lan) { s.i++; return step(); }
  const other = s.c.lines.some((l, k) => k !== s.k && lineMv(l)[s.i]?.before === m.before && lineMv(l)[s.i].lan === u.lan);
  if (!other) s.errs++;
  correct(m, u.san, other);
}
function endLine() {
  const s = les, key = opKey(s.c, s.k), a = $('#acts'), was = db.srs[key] || { box: 0 };
  if (!s.test) {
    db.srs[key] ||= { box: 0, due: Date.now() }; save(); jobLabel();
    slab({ cls: 'win', big: 'Готово', label: 'Теперь сам, без подсказок', text: `<p>${rich(C.fig(s.c.plan))}</p>` });
    a.innerHTML = '<button id="again">Ещё раз с подсказками</button><button class="pri" id="nx">Проверить себя</button>';
    $('#again').onclick = () => startLine(s.c, s.k, false, s.queue); $('#nx').onclick = () => startLine(s.c, s.k, true, s.queue);
  } else {
    const box = s.errs ? 0 : Math.min(5, was.box + 1);
    db.srs[key] = { box, due: Date.now() + (s.errs ? 6e5 : INTERVAL[box] * DAY) }; mark('o'); jobLabel();
    const q = s.queue[0], nk = q ? q.k : nextLine(s.c), nc = q ? q.c : s.c;
    slab({ cls: s.errs ? undefined : 'win', big: s.errs ? 'Почти' : 'Выучено', label: s.errs ? `Не сразу: ${plural(s.errs, 'ход', 'хода', 'ходов')}` : 'Ни одной ошибки', text: `<p>${s.errs ? 'Пройди вариант ещё раз, пока он свежий в памяти.' : 'Повторим через ' + plural(INTERVAL[box], 'день', 'дня', 'дней') + `. А пока можешь доиграть эту позицию с ${FOE}.`}</p>` });
    a.innerHTML = `<button id="prac">Доиграть с ${FOE}</button>${s.errs ? '<button class="pri" id="nx">Ещё раз</button>' : nk != null ? '<button class="pri" id="nx">Следующий вариант</button>' : '<button class="pri" id="nx">К дебюту</button>'}`;
    $('#prac').onclick = e => practice(e.currentTarget, s.c, s.L.map(m => m.lan));
    if (planned('o')) { if (s.errs) { $('#prac').id = 'pl'; $('#pl').textContent = 'К плану'; $('#pl').onclick = () => go('today'); } else $('#nx').textContent = 'К плану'; }
    $('#nx').onclick = () => s.errs ? startLine(s.c, s.k, true, s.queue) : planned('o') ? go('today') : nk != null ? startLine(nc, nk, opState(nc, nk) !== 'new', s.queue.slice(1)) : $('#back').click();
  }
  $('#nx').focus({ focusVisible: false });
}
// Подсказка в партии с Maia: где ход разошёлся с изученным.
function theory(P, h, ch) {
  const c = COURSES.find(c => c.id === P.course); if (!c) return '';
  if (!c.tree) { c.tree = new Map(); for (const l of c.lines) for (const m of lineMv(l)) { const k = C.epd(m.before); if (!c.tree.has(k)) c.tree.set(k, new Map()); c.tree.get(k).set(m.lan, m); } }
  const i = h.findIndex((m, i) => i >= P.from && !c.tree.get(C.epd(m.before))?.has(m.lan));
  if (i < 0) return c.tree.has(C.epd(ch.fen())) && ch.turn() === P.side ? 'Это ты учил. Вспомни ход.' : '';
  if (i < h.length - 2) return '';
  const known = c.tree.get(C.epd(h[i].before));
  if (!known) return 'Изученный вариант закончился, дальше играй сам.';
  return h[i].color === P.side ? `По плану здесь ${[...known.values()].map(m => rich(C.fig(m.san))).join(' или ')}. Можно вернуть ход.` : 'Соперник свернул с изученного. Дальше играй сам: развивай фигуры и рокируй.';
}

// ---------- эндшпили ----------
// Концовки из своих партий: ученик ходил в выигранной или ровной позиции и упустил её.
function ownEndings() {
  const out = [];
  for (const g of db.games) {
    if (!g.an || !g.hero) continue;
    const black = g.start.split(' ')[1] === 'b'; let b = null;
    g.an.notes.forEach((n, i) => {
      if (n.ph !== 2 || n.loss < 10 || ((i % 2 === 0) !== black ? 'w' : 'b') !== g.hero) return;
      const w = C.winFor(g.an.ev[i], g.hero), after = C.winFor(g.an.ev[i + 1], g.hero);
      const goal = w >= 80 ? 'win' : w >= 40 && w < 65 && after < LOST ? 'draw' : null;
      if (goal && (!b || n.loss > b.loss)) b = { id: g.id + ':' + i, own: true, g, i, goal, loss: n.loss, name: `${g.white} – ${g.black}`, how: `В партии после ${C.fig(C.replay(g)[i].san)} шансы на победу упали с ${Math.round(w)}% до ${Math.round(after)}%. Доиграй эту позицию лучше.` };
    });
    if (b) out.push(b);
  }
  return out.slice(0, 12);
}
// Границы проверены по точным таблицам: выигранные позиции Stockfish оценивает выше 70%, проигранные ниже 15%.
const LOST = 26, WON = 62;
const egKey = p => 'eg:' + p.id, egFen = p => p.own ? C.replay(p.g)[p.i].before : p.fen;
const endings = () => [...ownEndings(), ...ENDGAMES];
const dueEndings = () => endings().filter(p => srsState(egKey(p)) === 'due').sort((a, b) => db.srs[egKey(a)].due - db.srs[egKey(b)].due);
const goalText = p => p.goal === 'win' ? 'Выиграй' : 'Удержи ничью';
let eg = null; // эндшпиль, который сейчас разыгрывается
function renderEndings() { eg ? renderEnding() : renderEgList(); }
function renderEgList() {
  const own = ownEndings(), due = dueEndings(), all = endings(), next = all.find(p => srsState(egKey(p)) === 'new');
  const card = p => `<button class="egc" data-e="${esc(p.id)}"><span class="mini"></span><b>${esc(p.name)}</b><span class="egg2"><i class="${srsState(egKey(p))}"></i>${goalText(p)}</span></button>`;
  main.innerHTML = `<div class="egs"><div class="oph"><div><h1>Эндшпили</h1><p>${own.length ? 'Сначала доиграй концовки, которые упустил в своих партиях. ' : ''}Соперник здесь Stockfish: он защищается до конца и сразу находит спасение, если ошибёшься.</p></div>
  ${due.length ? `<button class="btn pri" id="rep">Повторить ${plural(due.length, 'позицию', 'позиции', 'позиций')}</button>` : next ? '<button class="btn pri" id="nxe">Начать</button>' : ''}</div>
  ${own.length ? `<section class="inv"><h2>Из твоих партий</h2><div class="egg">${own.map(card).join('')}</div></section>` : ''}
  ${GROUPS.map(([k, t]) => `<section><h2>${t}</h2><div class="egg">${ENDGAMES.filter(p => p.group === k).map(card).join('')}</div></section>`).join('')}</div>`;
  main.querySelectorAll('.egc').forEach(b => {
    const p = all.find(p => p.id === b.dataset.e), fen = egFen(p);
    Chessground(b.firstChild, { fen, orientation: col(fen.split(' ')[1]), viewOnly: true, coordinates: false, animation: { enabled: false } });
    b.onclick = () => startEnding(p);
  });
  if ($('#rep')) $('#rep').onclick = () => startEnding(due[0], due.slice(1));
  if ($('#nxe')) $('#nxe').onclick = () => startEnding(next);
}
function startEnding(p, queue = []) {
  demoId++; engine.cancelLive(); const fen = egFen(p);
  eg = { p, fen, me: fen.split(' ')[1], ch: new Chess(fen), n: 0, slips: 0, prom: false, queue, floor: p.goal === 'draw' ? LOST : p.own ? Math.min(WON, C.winFor(p.g.an.ev[p.i], p.g.hero) - 15) : WON };
  main.scrollTop = 0; renderEnding();
}
function renderEnding() {
  const e = eg;
  main.innerHTML = `<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}Все эндшпили</button><span class="sp"></span>${cs(e.me)}<span>${goalText(e.p)}</span></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b>${esc(e.p.name)}</b></div><p class="opm" id="opm"></p></div>
  <div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => { demoId++; engine.cancelLive(); eg = null; renderEndings(); };
  cg = makeBoard($('#board'), egMove);
  egAsk();
}
function egBoard(o = {}) {
  const h = eg.ch.history({ verbose: true });
  setBoard(cg, eg.ch.fen(), { last: h.at(-1)?.lan, orient: col(eg.me), ...o });
  $('#opm').innerHTML = h.length ? rich(C.fig(C.numbered(eg.fen, h.map(m => m.san))).replace(/(\d(?:\.|…)) /g, '$1\u00a0')) : '';
}
function egAsk() {
  const e = eg, last = e.ch.history({ verbose: true }).at(-1), how = `<p class="${last ? 'tipx' : ''}">${rich(e.p.how)}</p>`;
  egBoard();
  if (last) { const id = ++demoId; cg.setAutoShapes([arrow(last.lan, 'foe')]); sleep(1300).then(() => { if (demoId === id && eg === e) cg.setAutoShapes([]); }); }
  slab(last ? { inv: true, big: rich(C.fig(last.san)), label: e.ch.inCheck() ? 'Тебе шах, твой ход' : 'Твой ход', text: how } : { inv: true, big: e.p.goal === 'win' ? 'Выиграй' : 'Удержи', label: e.p.goal === 'win' ? (e.p.group === 'mate' ? 'Поставь мат' : 'Доведи до победы') : 'Не дай сопернику выиграть', text: how });
  $('#acts').innerHTML = `${last ? '<button id="re">Сначала</button>' : ''}<button id="tell">Показать ход</button>`;
  if ($('#re')) $('#re').onclick = () => startEnding(e.p, e.queue);
  $('#tell').onclick = async ev => {
    ev.currentTarget.disabled = true; demoId++;
    const r = await egSearch(e, 700); if (eg !== e || !r?.length) return;
    const u = r[0].pv[0], m = new Chess(e.ch.fen()).move(C.uciMove(u)), t = C.idea(e.ch.fen(), u, 2); e.slips++;
    egBoard({ shapes: [arrow(u)] });
    slab({ inv: true, big: rich(C.fig(m.san)), label: 'Сыграй этот ход', text: `<p>${rich(C.fig(m.san))}${t ? ' ' + rich(C.fig(t)) : ''}.</p><p class="tipx">${rich(e.p.how)}</p>` });
  };
}
const egPos = (e, extra) => { const h = [...e.ch.history({ verbose: true }).map(m => m.lan), ...(extra ? [extra] : [])]; return `fen ${e.fen}` + (h.length ? ' moves ' + h.join(' ') : ''); };
const egSearch = (e, movetime, multipv = 1, extra) => engine.search({ pos: egPos(e, extra), turn: extra ? e.me : e.ch.turn(), movetime, multipv, live: true }).promise;
async function egMove(from, to) {
  const e = eg, u = await promoIfNeeded(e.ch.fen(), from, to);
  if (eg !== e) return;
  if (!u) return egBoard();
  demoId++; e.ch.move(C.uciMove(u.lan)); e.n++; if (u.promotion) e.prom = true;
  egBoard({ movable: false }); slab({ big: rich(C.fig(u.san)), label: 'Соперник думает' }); $('#acts').innerHTML = '';
  let ev = C.terminal(e.ch), lines = null;
  if (!ev) {
    lines = await egSearch(e, 400, e.p.goal === 'draw' ? 5 : 1); if (eg !== e) return;
    // Сомнительный приговор перепроверяем подольше.
    if (lines?.length && C.winFor(lines[0], e.me) < e.floor + 8) lines = await egSearch(e, 1500, e.p.goal === 'draw' ? 5 : 1);
    if (eg !== e) return;
    if (!lines?.length) { e.ch.undo(); e.n--; return egAsk(); }
    ev = lines[0];
  }
  const w = C.winFor(ev, e.me);
  if (e.ch.isCheckmate()) return egEnd('Мат');
  if (ev.wp === 50) return e.p.goal === 'draw' ? egEnd(drawWhy(e.ch)) : egSlip(u, null, w);
  if (w < e.floor) return egSlip(u, lines[0].pv[0], w);
  if (egDone(e, ev, w)) return egEnd(e.p.goal === 'draw' ? 'Дальше соперник не пробьётся' : e.p.own ? 'Соперник сдался' : 'Дальше дело техники');
  const r = e.p.goal === 'draw' ? await trickiest(e, lines) : lines[0].pv[0];
  await sleep(250); if (eg !== e) return;
  const m = e.ch.move(C.uciMove(r || lines[0].pv[0]));
  if (e.ch.isDraw()) { if (e.p.goal === 'draw') { egBoard({ movable: false }); return egEnd(drawWhy(e.ch)); } e.ch.undo(); return egSlip(u, m.lan, 50); }
  egAsk();
}
const drawWhy = ch => ch.isStalemate() ? 'Пат' : ch.isInsufficientMaterial() ? 'Матовать нечем' : ch.isThreefoldRepetition() ? 'Троекратное повторение' : '50 ходов без взятий и ходов пешками';
function egDone(e, ev, w) {
  if (e.p.group === 'mate') return false;
  if (e.p.goal === 'draw') return e.n >= 10 || w >= 90;
  if (e.p.own) return e.n >= 5 && w >= 97;
  const men = e.ch.board().flat().filter(Boolean);
  return w >= 90 && men.some(p => p.color === e.me && 'qr'.includes(p.type)) && (e.prom || men.filter(p => p.color !== e.me).length === 1);
}
// Нападающий выбирает ход, после которого у защиты меньше всего верных ответов, и не топчется на месте.
async function trickiest(e, lines) {
  const seen = new Set(e.ch.history({ verbose: true }).map(m => C.epd(m.after))); let best = null;
  for (const l of lines) {
    if (C.winFor(l, e.me) > C.winFor(lines[0], e.me) + 5) continue;
    const ch = new Chess(e.ch.fen()); ch.move(C.uciMove(l.pv[0]));
    if (C.terminal(ch)) continue;
    const r = await egSearch(e, 80, 12, l.pv[0]); if (eg !== e) return null;
    if (!r?.length) continue;
    const hangs = ch.moves({ verbose: true }).some(m => m.captured && C.see(ch, m.to) >= 1); // просто отдать фигуру — не ловушка
    const rank = r.filter(x => C.winFor(x, e.me) >= LOST).length + (hangs ? 10 : 0) + (seen.has(C.epd(ch.fen())) ? 20 : 0);
    if (!best || rank < best.rank) best = { rank, u: l.pv[0] };
  }
  return best?.u;
}
// Ошибка: показываем на доске, как соперник ей пользуется, и даём вернуть ход.
function egSlip(u, reply, w) {
  const e = eg, win = e.p.goal === 'win', m = reply && new Chess(u.after).move(C.uciMove(reply)), R = m && rich(C.fig(m.san)); e.slips++;
  slab({ cls: 'blunder', big: rich(C.fig(u.san)), label: !win ? 'Ничья упущена' : w < LOST ? 'Теперь выигрывает соперник' : !m && e.ch.isStalemate() ? 'Это пат' : 'Выигрыш упущен',
    text: `<p>${!m ? (e.ch.isStalemate() ? 'Сопернику нечем ходить, партия сразу закончилась вничью.' : drawWhy(e.ch) + ': партия закончилась вничью.') : win && w >= LOST ? `Соперник отвечает ${R}, и выиграть уже нельзя.` : `Соперник отвечает ${R} и выигрывает.`}</p><p class="tipx">${rich(e.p.how)}</p>` });
  $('#acts').innerHTML = `${m ? '<button id="again">Показать ещё раз</button>' : ''}<button class="pri" id="undo">Вернуть ход</button>`;
  const show = async () => {
    const id = ++demoId, ok = () => demoId === id && eg === e;
    egBoard({ movable: false, cls: 'blunder', shapes: [badgeShape(u.to, 'blunder')] });
    if (!m) return;
    await sleep(700); if (!ok()) return; cg.setAutoShapes([arrow(reply, 'foe')]);
    await sleep(700); if (!ok()) return; setBoard(cg, m.after, { last: m.lan, orient: col(e.me), movable: false, cls: 'blunder' });
  };
  if ($('#again')) $('#again').onclick = show;
  $('#undo').onclick = () => { demoId++; e.ch.undo(); e.n--; if (u.promotion) e.prom = false; egAsk(); };
  $('#undo').focus({ focusVisible: false });
  show();
}
function egEnd(why) {
  const e = eg, key = egKey(e.p), box = e.slips ? 0 : Math.min(5, (db.srs[key]?.box || 0) + 1);
  db.srs[key] = { box, due: Date.now() + (e.slips ? 6e5 : INTERVAL[box] * DAY) }; mark('e'); jobLabel();
  egBoard({ movable: false });
  const nx = e.queue[0] || endings().find(p => srsState(egKey(p)) === 'new');
  slab({ cls: 'win', big: e.p.goal === 'win' ? 'Победа' : 'Ничья', label: why, text: `<p>${e.slips ? `Были ошибки или подсказки: ${e.slips}. Сыграй ещё раз без них.` : 'Ни одной ошибки. Повторим через ' + plural(INTERVAL[box], 'день', 'дня', 'дней') + '.'}</p>` });
  $('#acts').innerHTML = `${e.p.own ? '<button id="og">Открыть партию</button>' : ''}<button id="re" class="${e.slips ? 'pri' : ''}">Ещё раз</button><button id="nx" class="${e.slips ? '' : 'pri'}">${planned('e') ? 'К плану' : nx ? 'Дальше' : 'Все эндшпили'}</button>`;
  if ($('#og')) $('#og').onclick = () => openGame(e.p.g, e.p.i + 1);
  $('#re').onclick = () => startEnding(e.p, e.queue);
  $('#nx').onclick = () => planned('e') ? go('today') : nx ? startEnding(nx, e.queue.slice(1)) : $('#back').click();
  $(e.slips ? '#re' : '#nx').focus({ focusVisible: false });
}

// ---------- игра против Maia ----------
const setup = { level: 0, side: 'w', tc: '' };
const RANK = { 1100: 'p', 1200: 'p', 1300: 'n', 1400: 'n', 1500: 'b', 1600: 'b', 1700: 'r', 1800: 'r', 1900: 'q' };
let thinking = null;
// Часы: у стороны, чей ход, время идёт, пока открыта вкладка с партией. Ушёл на другую вкладку — партия на паузе.
const CLOCKS = [['', 'Без часов'], ['180+2', '3+2'], ['300', '5 минут'], ['600', '10 минут'], ['900+10', '15+10']];
let clock = null;
const clkText = ms => { const s = Math.max(0, ms) / 1000, p = n => String(n).padStart(2, '0'); return s < 20 ? s.toFixed(1) : `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${s >= 3600 ? p(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${p(Math.floor(s) % 60)}`; };
const clkPgn = ms => { const s = Math.max(0, ms) / 1000; return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
function clockTake() { const now = performance.now(), { P, side } = clock; P.clk[side] = Math.max(0, P.clk[side] - (now - clock.t0)); clock.t0 = now; return P.clk[side]; }
function clockStop() { if (!clock) return; clockTake(); clearInterval(clock.id); clock = null; save(); }
function clockRun(P, side) {
  if (clock?.P === P && clock.side === side) return;
  clockStop(); let tick = 11, n = 0;
  clock = { P, side, t0: performance.now(), id: setInterval(() => {
    const left = clockTake(), s = Math.ceil(left / 1000);
    drawClocks(P);
    if (side === P.side && s <= 10 && s < tick && left) { tick = s; sound.play('low'); }
    if (!left) { P.flag = side; clockStop(); thinking = null; drawPlay(); }
    if (++n % 50 === 0) save(); // остаток на часах не пропадёт, если программа закроется аварийно
  }, 100) };
}
// Свернул приложение — часы на паузе; вернулся — снова идут у того, чей ход.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (clock) clockStop(); return; }
  if (view === 'play' && db.play?.tc && !clock && $('#board')) drawPlay();
});
addEventListener('beforeunload', () => { if (clock) clockStop(); });
function drawClocks(P) {
  for (const c of ['w', 'b']) { const el = $('#ck-' + c); if (!el) continue; el.textContent = clkText(P.clk[c]); el.classList.toggle('on', clock?.side === c); el.classList.toggle('short', P.clk[c] < 2e4); }
}
// Ход сделан: останавливаем часы, добавляем секунды и запоминаем остаток.
function played(P, uci) {
  if (P.tc) { const side = playPos().turn(); clockStop(); P.clk[side] += 1000 * (+P.tc.split('+')[1] || 0); P.clks.push(clkPgn(P.clk[side])); }
  P.moves.push(uci); save();
}
function renderPlay() {
  if (!db.play) return renderSetup();
  const P = db.play, foe = P.side === 'w' ? 'b' : 'w', me = db.ccNick || db.nicks[0] || 'Ты';
  const ck = c => P.tc ? `<span class="sp"></span><span class="ck num" id="ck-${c}"></span>` : '';
  main.innerHTML = `<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl">${cs(foe)}<b class="nm">${FOE}</b><span class="mut num">${P.level}</span>${ck(foe)}</div>
  <div class="slab" id="coach" aria-live="polite"></div><div class="low"><div id="moves"></div></div><div class="acts" id="acts"></div><div class="pl">${cs(P.side)}<b class="nm">${esc(me)}</b>${ck(P.side)}</div></section></div>`;
  cg = makeBoard($('#board'), async (from, to) => {
    const m = await promoIfNeeded(playPos().fen(), from, to);
    if (db.play !== P || P.flag || P.resigned) return; // пока выбирал фигуру, вышло время
    if (m) played(P, m.lan);
    drawPlay();
  });
  drawPlay();
}
function renderSetup() {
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
    db.play = { level: setup.level, side: setup.side === 'r' ? (Math.random() < .5 ? 'w' : 'b') : setup.side, moves: [], at: Date.now(), resigned: false, ...(setup.tc && { tc: setup.tc, clk: { w: ms, b: ms }, clks: [] }) };
    save(); renderPlay();
  };
}
function playPos() { const ch = new Chess(); for (const u of db.play.moves) ch.move(C.uciMove(u)); return ch; }
function playResult(ch) {
  const P = db.play;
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
function drawPlay() {
  const P = db.play, ch = playPos(), h = ch.history({ verbose: true }), last = h.at(-1), end = playResult(ch), mine = ch.turn() === P.side;
  setBoard(cg, ch.fen(), { last: last?.lan, orient: col(P.side), movable: mine && !end });
  if (mine && last && !end) { cg.setAutoShapes([arrow(last.lan, 'foe')]); setTimeout(() => { if (view === 'play' && db.play === P && P.moves.length === h.length) cg.setAutoShapes([]); }, 1400); }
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
  on('#more', () => { db.play = null; save(); renderPlay(); });
  on('#rev', () => { const g = playToGame(end.r); db.play = null; save(); openGame(g); });
  on('#undo', () => { P.moves.splice(mine ? -2 : -1); thinking = null; save(); drawPlay(); });
  on('#gg', e => { const b = $('#gg'); if (b.dataset.sure) { P.resigned = true; save(); drawPlay(); } else { b.dataset.sure = 1; b.textContent = 'Точно сдаться?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Сдаться'; } }, 3000); } });
  if (!mine && !end) maiaMove(P);
}
async function maiaMove(P) {
  if (thinking?.P === P && thinking.n === P.moves.length) return;
  const me = thinking = { P, n: P.moves.length }, wait = sleep(pace(P));
  const pos = `fen ${DEFAULT_POSITION}` + (P.moves.length ? ' moves ' + P.moves.join(' ') : ''), p = BROWSER ? await weakMove(pos, P.level) : await maia.policy(P.level, pos);
  await wait;
  if (thinking !== me || db.play !== P || P.resigned) return;
  thinking = null;
  if (!p?.length) return toast('Maia не запустилась: ' + (maia.dead || 'нет ответа'));
  // Ход выбирается с той же вероятностью, с какой его сделали бы люди. Совсем редкие отбрасываем.
  let c = p.filter(x => x[1] >= 2); if (!c.length) c = p.slice(0, 1);
  let r = Math.random() * c.reduce((s, x) => s + x[1], 0); const u = (c.find(x => (r -= x[1]) <= 0) || c[0])[0];
  played(P, u); if (view === 'play') drawPlay();
}
// Веб-версия: Maia нет, играет Stockfish с калиброванной силой (UCI_Elo для 1320+, Skill Level ниже).
// Ответ в том же виде, что у Maia: [[ход, вес], …].
async function weakMove(pos, level) {
  // Сила задаётся самим движком (UCI_Elo от 1320, ниже Skill Level), поэтому берём его итоговый ход из bestmove:
  // лучшие линии из info считаются в полную силу. MultiPV 4 нужен Skill Level, чтобы было из чего выбирать.
  const me = playPos().turn();
  const r = await engine.search({ pos, turn: me, movetime: 300, multipv: level >= 1320 ? 1 : 4, elo: level, live: true }).promise; // вперёд очереди фонового разбора
  if (!r?.length) return null;
  const u = r.best && r.best !== '(none)' ? r.best : r[0].pv?.[0];
  return u ? [[u, 100]] : null;
}
// Сколько Maia думает: с часами она, как человек, тратит долю остатка и ускоряется, когда времени мало.
function pace(P) {
  if (!P.tc) return 500 + Math.random() * 900;
  const left = P.clk[P.side === 'w' ? 'b' : 'w'], share = left / (P.moves.length < 12 ? 90 : 38);
  return Math.min(left * .3, Math.max(250, share * (.3 + 1.5 * Math.random() ** 2)), 14e3);
}
function playToGame(result) {
  const P = db.play, ch = playPos(), me = db.ccNick || db.nicks[0] || 'Я', d = new Date(P.at), foe = FOE;
  for (const [k, v] of Object.entries({ Event: 'Игра с ' + FOE, White: P.side === 'w' ? me : foe, Black: P.side === 'w' ? foe : me, Date: dayKey(d), UTCTime: d.toISOString().slice(11, 19), [P.side === 'w' ? 'BlackElo' : 'WhiteElo']: String(P.level), Result: result })) ch.setHeader(k, v);
  if (P.tc) {
    ch.setHeader('TimeControl', P.tc); const h = ch.history(); while (ch.undo());
    h.forEach((s, i) => { ch.move(s); if (P.clks[i]) ch.setComment(`[%clk ${P.clks[i]}]`); });
  }
  const g = C.parseGame(ch.pgn()); g.hero = P.side; g.added = Date.now();
  if (byId(g.id)) return byId(g.id);
  db.games.unshift(g); return g;
}

// ---------- запуск ----------
function render() { ({ today: renderToday, library: renderLibrary, play: renderPlay, openings: renderOpenings, endings: renderEndings, review: renderReview, train: renderTrain, progress: renderProgress })[view](); }
function go(v) {
  view = v; stopLive(); clockStop(); tr = run = les = opn = eg = flow = null; Rush.stop(); demoId++; $('.tip').style.display = 'none';
  if (byMouse) main.focus({ preventScroll: true });
  document.querySelectorAll('#nav button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); if (b.dataset.v === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  main.scrollTop = 0; render(); jobLabel();
}
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => go(b.dataset.v));
Rush.init({ db: () => db, view: () => view, rating: () => tac().r, save, mark, go, openBoard, makeBoard, setBoard, promoIfNeeded, slab, arrow, col, sleep, sound, ico, cs });
host.on('env', n => engine.start(+n));
host.on('data', async s => {
  try { db = { ...db, ...JSON.parse(s) }; } catch { toast('Файл данных повреждён, начинаю с пустой базы'); }
  if (BROWSER && !db.pset && db.preset === 'normal') db.preset = 'phone'; // глубину сам не выбирал — в браузере быстрее
  if (!PRESETS[db.preset]) db.preset = 'normal';
  applyTheme(); maia.use(db.device); sound.on = db.sound;
  await Promise.all([fetch('book.json').then(r => r.json()).then(b => { book = b; }), T.load()].map(p => p.catch(e => console.error(e))));
  go(db.ccNick || db.liNick || db.games.some(g => g.an) ? 'today' : 'library'); window.ready = true; lastPoll = Date.now();
  if (db.ccNick) connect(db.ccNick, ccChanged);
  if (db.liNick) liConnect(db.liNick, ccChanged);
  autoResume(); backfill();
});
host.send('hello');
