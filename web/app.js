import { Chess, DEFAULT_POSITION } from './lib/chess.js';
import { Chessground } from './lib/chessground.min.js';
import { host, Engine } from './engine.js';
import * as C from './core.js';
import { cc, connect, openMonth, loadMonth, refresh, KIND, tcText, dayKey } from './chesscom.js';
import * as Bulk from './bulk.js';
import { PRESETS, planWork, fillOnly, refineTargets, runLanes } from './analysis.js';
import { li, liConnect, liRefresh } from './lichess.js';
import * as Acc from './accounts.js';
import * as Sync from './sync.js';
import { maia, LEVELS, nearest, nearestFoe, adjustRating, skipMaia, BROWSER, MAC } from './maia.js';
// В веб-версии Maia нет: вместо неё играет ослабленный Stockfish.
const FOE = 'Maia';
import { OPENINGS } from './openings.js';
import { computeAllOpStats, pickWeakest } from './opstats.js';
import * as T from './tactics.js';
import { sound } from './sound.js';
import * as Tm from './time.js';
import * as Fusion from './fusion.js';
import * as Insights from './insights.js';
import * as R from './repertoire.js';
import * as Rush from './rush.js';
import * as Calc from './calc.js';
import * as Think from './think.js';
import * as Traps from './traps.js';
import * as Voice from './voice.js';
import * as Struct from './struct.js';
import * as Xai from './xai.js';
import * as AiCoach from './aicoach.js';
import * as Backup from './backup.js';
import * as Updater from './updater.js';
import * as Titlebar from './titlebar.js';
import * as Proof from './proof.js';
import * as Srs from './srs.js';
import * as Progress from './progress.js';
import * as Today from './today.js';
import * as Shadow from './shadow.js';
import * as Endings from './endings-ui.js';
import * as Play from './play.js';
import { sliced } from './idle.js';
import * as DayPlan from './dayplan.js';
import { $t, plural, isEn, isUk, tr3, LOC, LANG, setLang } from './i18n.js';

const $ = s => document.querySelector(s), main = $('#main');
// Тексты из index.html на выбранном языке. Оболочке exe язык нужен для её собственных окон.
{
  document.documentElement.lang = LANG;
  const NAV = { today: $t('Сегодня'), library: $t('Партии'), play: $t('Играть'), review: $t('Разбор'), train: $t('Тактика'), openings: $t('Дебюты'), endings: $t('Эндшпили'), progress: $t('Прогресс') };
  const text = (el, s) => { const n = [...(el?.childNodes || [])].find(x => x.nodeType === 3 && x.textContent.trim()); if (n) n.textContent = s; };
  for (const [v, s] of Object.entries(NAV)) text($(`#nav [data-v=${v}]`), s);
  text($('#more'), $t('Ещё')); text($('#gear'), $t('Настройки')); text($('#dropz'), $t('Отпусти файл .pgn'));
  $('#theme')?.setAttribute('aria-label', $t('Сменить тему'));
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
// Значки фигур в нотации рисуем силуэтами с доски.
const FG = { '♔': ['k', $t('король')], '♕': ['q', $t('ферзь')], '♖': ['r', $t('ладья')], '♗': ['b', $t('слон')], '♘': ['n', $t('конь')] };
const rich = s => esc(s).replace(/([♔♕♖♗♘])(\S*)/g, (_, c, t) => `<span class="nw"><i class="fg ${FG[c][0]}" role="img" aria-label="${FG[c][1]}"></i>${t}</span>`);
const BOARDS = { graphite: $t('Графит'), wood: $t('Дерево'), green: $t('Зелёная'), blue: $t('Синяя') };
const { DAY, INTERVAL } = Srs;
const LOUD = new Set(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']);
const chip = c => `<i class="chip ${LOUD.has(c) ? '' : 'qt'}" style="--c:${C.CLS[c].c}" title="${C.CLS[c].name}">${C.CLS[c].g}</i>`;
const cs = c => `<i class="cs ${c}"></i>`;
const ICO = { sync: 'M9 2a7 7 0 1 0 7 7h-2a5 5 0 1 1-1.46-3.54L10 8h6V2l-2.05 2.05A6.97 6.97 0 0 0 9 2z', first: 'M3 2h3v14H3zM16 2v14L7 9z', prev: 'M14 2v14L4 9z', next: 'M4 2v14l10-7z', last: 'M12 2h3v14h-3zM2 2v14l9-7z', flip: 'M5 1l4 5H6v7H4V6H1zM13 17l-4-5h3V5h2v7h3z' };
const ico = k => `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${ICO[k]}"/></svg>`;
// Иконки нижних вкладок на телефоне. На компьютере их не видно.
const NAV_ICO = {
  today: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3v3H8z', library: 'M4 6h16M4 12h16M4 18h10',
  review: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20', train: 'M13 3 5 13h6l-1 8 8-10h-6z',
  more: 'M5 12h.01M12 12h.01M19 12h.01', play: 'M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9.5 10 8 16h8l-1.5-6M6 20h12v-4H6z',
  openings: 'M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z', endings: 'M5 21V4h12l-2.5 4L17 12H5',
  progress: 'M4 20V11M10 20V5M16 20v-6M2 20h20', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1',
  theme: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18',
};
const navIco = k => `<svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><path d="${NAV_ICO[k]}"/></svg>`;
const MORE = ['play', 'openings', 'endings', 'progress']; // на телефоне эти разделы живут в «Ещё»

let db = { games: [], nicks: [], ccNick: '', liNick: '', more: [], preset: 'normal', srs: {}, theme: 'auto', board: 'graphite', level: 'auto', device: 'gpu', play: null, auto: true, sound: true, xai: true, ai: { ...AiCoach.DEFAULT_AI }, tac: null, days: {}, plan: null, seen: null };
let book = {}, view = 'library', queue = [], running = null;
let bulk = null, collecting = null; // «Разобрать все»: { ids } поставленных партий и идущий сбор
let cur = null;      // открытая партия
let ply = 0;         // сколько полуходов сделано
let vari = null;     // { base, line:[{san,uci,fen}], idx }
let flip = false, cg = null, live = null;
let tab = 'day', editNick = false;

// ---------- хранение ----------
const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;
const pendingAn = new Map();
host.on('gamean', arg => {
  const i = arg.indexOf(' ');
  if (i > 0) try { pendingAn.set(arg.slice(0, i), JSON.parse(arg.slice(i + 1))); } catch { /* пропускаем битый файл */ }
});
// Разбор уходит из data.json только после того, как хост подтвердил запись отдельного файла (gamesaved).
// Пока подтверждения нет (или запись не удалась), разбор остаётся и в data.json — так он не потеряется.
const unconfirmed = new Map(); // id → сколько записей отправлено и ещё не подтверждено
function saveGame(g) {
  if (!g?.an || !SAFE_ID.test(g.id)) return;
  g._anSaved = false;
  unconfirmed.set(g.id, (unconfirmed.get(g.id) || 0) + 1);
  host.send('savegame ' + g.id + ' ' + JSON.stringify(g.an));
}
host.on('gamesaved', id => {
  const n = (unconfirmed.get(id) || 1) - 1;
  if (n > 0) { unconfirmed.set(id, n); return; }
  unconfirmed.delete(id);
  const g = db.games.find(x => x.id === id);
  if (g?.an) { g._anSaved = true; save(); }
});
function stripMeta(d) {
  return {
    ...d,
    games: d.games.map(g => {
      if (!g._anSaved && !('_anSaved' in g)) return g;
      const copy = { ...g };
      if (copy._anSaved) delete copy.an;
      delete copy._anSaved;
      return copy;
    }),
  };
}
let aiSeq = 0;
const aiWait = new Map();
host.on('ai', arg => {
  const i1 = arg.indexOf(' '), i2 = arg.indexOf(' ', i1 + 1);
  if (i1 <= 0 || i2 <= i1) return;
  const id = arg.slice(0, i1), status = +arg.slice(i1 + 1, i2), body = arg.slice(i2 + 1);
  const done = aiWait.get(id);
  if (done) { aiWait.delete(id); done({ status, body }); }
});
const sendAi = (url, authB64, bodyJson) => new Promise(res => {
  const id = String(++aiSeq);
  aiWait.set(id, res);
  host.send(`ai ${id} ${url} ${authB64} ${bodyJson}`);
});
let saveT = 0;
const sendSave = () => {
  saveT = 0;
  // Разбор сброшен (например, «Заново»): убираем и отдельный файл, иначе при запуске вернётся старый.
  for (const g of db.games) if (g._anSaved && !g.an) { delete g._anSaved; if (SAFE_ID.test(g.id)) host.send('delgame ' + g.id); }
  host.send('save ' + JSON.stringify(stripMeta(db)));
};
const save = () => { clearTimeout(saveT); saveT = setTimeout(sendSave, 250); };
const flushSave = () => { if (saveT) { clearTimeout(saveT); sendSave(); } };
Updater.init({ host, flushSave, isBrowser: BROWSER || MAC });
Titlebar.init({ host, isBrowser: BROWSER || MAC });
let toastT;
function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 4200); }
const engine = new Engine(m => toast($t('Движок не запустился: ') + m));
host.on('savefail', m => toast($t('Не удалось сохранить данные: ') + m));
host.on('saved', () => {});
maia.onFallback = () => toast($t('Видеокарта не подошла, Maia считает на процессоре'));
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
    try { new Chess(f.join(' ')); } catch { return toast($t('Такая FEN-позиция невозможна')); }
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
  toast([added && $t('Добавлено: ') + added, dup && $t('уже были: ') + dup, bad && $t`не прочитано: ${bad} (${err.slice(0, 120)})`].filter(Boolean).join(', '));
  if (added + dup === 1) openGame(last); else if (added) { tab = 'all'; go('library'); }
}
function openBoard(fen = DEFAULT_POSITION) {
  cur = { id: 'free' + Math.random(), free: true, white: $t('Белые'), black: $t('Чёрные'), start: fen, moves: [], result: '*' };
  ply = 0; vari = { base: 0, line: [], idx: 0 }; flip = fen.split(' ')[1] === 'b'; go('review');
}
// Разбор сохранён на другом языке: тексты тренера пересобираются из сохранённых оценок, движок не нужен.
// У жертв пропадает только строчка про ответ соперника, которую считал движок.
function relang(g) {
  const an = g?.an;
  if (!an?.ev || (an.lang || 'ru') === LANG || !Object.keys(book).length) return;
  try { C.finish(g, an.ev, book).notes.forEach((n, i) => { if (an.notes[i]) an.notes[i].text = n.text; }); an.lang = LANG; saveGame(g); } catch { /* оставим как было */ }
}
function openGame(g, at = 0) {
  relang(g);
  cur = g; ply = at; vari = null; flip = g.hero === 'b'; follow = !g.an && !at;
  if (g.fresh) { g.fresh = false; save(); }
  if (!g.an && running?.id !== g.id) {
    // Открытая партия важнее любого другого разбора: тот уступает место и начнётся заново после неё.
    queue = queue.filter(id => id !== g.id);
    if (running) { stopRunning(); queue.unshift(running.id); }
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
  return nearest(adjustRating(raw, isCC(g)));
}
// Партия с chess.com: по ссылке, а у вставленного PGN по заголовку Event.
const isCC = g => /chess\.com/i.test(g.url || '') || /^(live|daily) chess$/i.test(g.event || '');
// Последний свой рейтинг из партий в шкале Lichess: chess.com у того же игрока ниже. 0, если рейтинга нет.
function heroElo() {
  const g = [...db.games].filter(g => g.hero && +(g.hero === 'w' ? g.we : g.be)).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  return g ? adjustRating(+(g.hero === 'w' ? g.we : g.be), isCC(g)) : 0;
}
function heroLevel() {
  if (db.level !== 'auto') return +db.level;
  return nearest(heroElo() || 1500);
}
// Уровень соперника по умолчанию: свой, он бывает и ниже самой слабой сети.
const foeLevel = () => nearestFoe(db.level !== 'auto' ? +db.level : heroElo() || 1500);
const old = g => !!g?.an && g.an.v !== C.VERSION;
const stale = g => !!g?.an && (old(g) || !g.an.mz || g.an.mz.w !== sideLevel(g, 'w') || g.an.mz.b !== sideLevel(g, 'b'));
const posAt = (g, i) => `fen ${g.start}` + (i ? ' moves ' + g.moves.slice(0, i).join(' ') : '');
// hp — доля людей, сыгравших бы как в партии, hb — нашедших лучший ход, ht — три самых частых хода.
async function human(g) {
  const an = g.an, mvs = C.replay(g), lv = { w: sideLevel(g, 'w'), b: sideLevel(g, 'b') }, out = [];
  for (const c of ['w', 'b']) for (let i = 0; i < mvs.length; i++) {
    if (mvs[i].color !== c) continue;
    if (skipMaia(an.notes[i])) continue;
    if (running) return false;
    const p = await maia.policy(lv[c], posAt(g, i), C.epd(mvs[i].before));
    if (!p || g.an !== an || running) return false;
    const of = u => p.find(x => x[0] === u)?.[1] ?? 0, top = an.ev[i].lines?.[0]?.pv[0];
    out[i] = { hp: of(mvs[i].lan), hb: top ? of(top) : null, ht: p.slice(0, 3) };
  }
  an.notes.forEach((n, i) => Object.assign(n, out[i])); an.mz = lv;
  return true;
}
let filling = false, refill = false, refillFirst = null;
async function backfill(first) {
  if (filling) { refill = true; if (first) refillFirst = first; return; }
  filling = true; let any = false;
  for (const g of [...(first ? [first] : []), ...db.games]) {
    if (running) break;
    if (old(g)) { C.refresh(g, book); any = true; saveGame(g); save(); if (view === 'review' && cur?.id === g.id) update(); await sleep(0); }
    if (!maia.dead && stale(g) && await human(g)) { any = true; saveGame(g); save(); if (view === 'review' && cur?.id === g.id) update(); }
  }
  filling = false;
  if (any && view === 'progress') render();
  if (refill && !running) { const next = refillFirst; refill = false; refillFirst = null; backfill(next); }
}
const share = p => p < 1 ? $t('меньше 1%') : Math.round(p) + '%';
const typical = n => n.hp >= 15, slip = n => n.hp != null && n.hp < 5;
function humanText(n, lv) {
  if (n.hp == null || n.cls === 'book' || n.cls === 'forced') return '';
  if (C.isBad(n.cls)) return (typical(n) ? $t`<b>Типичная ошибка:</b> на уровне ${lv} так играют ${share(n.hp)}.` : slip(n) ? $t`<b>Случайный промах:</b> на уровне ${lv} так играют ${share(n.hp)}.` : $t`На уровне ${lv} так играют <b>${share(n.hp)}</b>.`) + (n.hb != null ? $t` Лучший ход находят ${share(n.hb)}.` : '');
  return $t`На уровне ${lv} этот ход находят <b>${share(n.hp)}</b>.`;
}

const UI_THROTTLE = 100;
let uiRaf = 0, uiTimer = 0, uiLast = 0, uiPend = null;
function flushAnalysisUi() {
  uiRaf = 0;
  const id = uiPend; uiPend = null;
  if (!id || !running || running.id !== id) return;
  uiLast = performance.now();
  jobLabel();
  if (view === 'review' && cur?.id === id) {
    if (follow && !vari && running.at >= 0 && ply !== running.at) { ply = running.at; update(); }
    else drawProgress();
    drawGraph();
    if (!vari && running.ev[ply] && live !== running.ev[ply]) { live = running.ev[ply]; drawEval(); }
  }
}
function scheduleAnalysisUi(id) {
  uiPend = id;
  if (uiRaf || uiTimer) return;
  const wait = UI_THROTTLE - (performance.now() - uiLast);
  if (wait <= 0) uiRaf = requestAnimationFrame(flushAnalysisUi);
  else uiTimer = setTimeout(() => { uiTimer = 0; uiRaf = requestAnimationFrame(flushAnalysisUi); }, wait);
}
function clearAnalysisUi() {
  uiPend = null;
  if (uiTimer) { clearTimeout(uiTimer); uiTimer = 0; }
}
function stopRunning() {
  if (!running) return;
  running.stop = true;
  if (running.jobs) {
    for (const j of running.jobs) j.cancel();
    running.jobs.clear();
  }
}
function trackJob(job) {
  const run = running;
  run?.jobs.add(job);
  return job.promise.finally(() => run?.jobs.delete(job));
}
// ---------- анализ ----------
function enqueue(ids, front) { queue = front ? [...ids, ...queue.filter(i => !ids.includes(i))] : [...queue, ...ids.filter(i => !queue.includes(i))]; runQueue(); }
async function runQueue() {
  if (running) return;
  let lastDone = null;
  while (queue.length) {
    const g = byId(queue.shift());
    if (!g) continue;
    const pr = PRESETS[db.preset] || PRESETS.normal;
    running = { id: g.id, i: 0, n: g.moves.length + 1, ev: [], at: -1, t0: Date.now(), tip: Math.floor(Math.random() * 1e3), jobs: new Set() };
    uiLast = 0;
    jobLabel(); if (view === 'library') drawList();
    try {
      let ev = await analyse(g, db.preset);
      if (ev && pr.depth < PRESETS.normal.depth && !await refine(g, ev)) ev = null;
      if (ev && byId(g.id)) {
        const an = C.finish(g, ev, book), mvs = C.replay(g);
        for (const [i, n] of an.notes.entries()) if (n.sac) {
          if (running.stop) { ev = null; break; }
          const r = await trackJob(engine.search({ pos: `fen ${mvs[i].after} moves ${n.sac.uci}`, turn: mvs[i].color, depth: pr.depth, movetime: pr.ms, nodes: pr.nodes, multipv: 1, batch: true, fresh: true }));
          if (running.stop) { ev = null; break; }
          if (r?.length) C.explainSac(n, mvs[i].after, r[0]);
        }
        if (ev && !running.stop) { g.an = { ...an, preset: db.preset, lang: LANG }; lastDone = g; saveGame(g); save(); }
      }
    } catch (e) { stopRunning(); console.error(e); toast($t('Ошибка анализа: ') + e.message); }
    clearAnalysisUi();
    running = null; jobLabel();
    if (view === 'library') { drawCC(); drawList(); } else if (view === 'progress' || view === 'today' || (view === 'review' && cur?.id === g.id)) render();
  }
  backfill(cur && !cur.free ? cur : lastDone);
}
// Быстрый разбор пересчитывает точнее только позиции вокруг ошибок, зевков и упущенных шансов.
async function refine(g, ev) {
  const mvs = C.replay(g), todo = refineTargets(C.finish(g, ev, book).notes, ev);
  const run = running;
  run.fix = todo.length; run.fixed = 0;
  const pr = PRESETS.normal, mpv = (PRESETS[db.preset] || PRESETS.normal).mpv;
  const runOne = async i => {
    if (run.stop) return;
    run.at = i;
    scheduleAnalysisUi(g.id);
    const res = await trackJob(engine.search({ pos: `fen ${g.start}` + (i ? ' moves ' + g.moves.slice(0, i).join(' ') : ''), turn: i ? mvs[i - 1].after.split(' ')[1] : g.start.split(' ')[1], depth: pr.depth, movetime: pr.ms, nodes: pr.nodes, multipv: mpv, batch: true, fresh: true }));
    if (run.stop) return;
    if (res?.length) { const b = res[0]; ev[i] = { ...(b.mate != null ? { mate: b.mate } : { cp: b.cp }), lines: res, only: ev[i].only }; }
    run.fixed++;
    scheduleAnalysisUi(g.id);
  };
  if (engine.pool > 1) await Promise.all(todo.map(runOne));
  else for (const i of todo) { if (run.stop) return false; await runOne(i); }
  return !run.stop;
}
// Идём с конца партии: в пуле позиции раздаются процессам кусками (см. runLanes), в одном потоке — с конца к началу.
async function analyse(g, preset) {
  const pr = PRESETS[preset] || PRESETS.normal;
  const run = running;
  const { mvs, ev, work, only, ended } = planWork(g, book, pr);
  Object.assign(run.ev, ev); run.i += ended;
  engine.newGame();
  // run — этот разбор: если он прервётся ошибкой, задачи, ещё идущие в пуле, не тронут следующий.
  const runItem = async (item, lane = null, fresh = true) => {
    if (run.stop) return;
    run.at = item.i;
    scheduleAnalysisUi(g.id);
    const res = await trackJob(engine.search({
      pos: item.pos, turn: item.turn, depth: item.depth, movetime: item.mt, nodes: item.nodes, multipv: item.mpv, batch: true, lane, fresh,
    }));
    if (run.stop) return;
    if (!res?.length) { run.stop = true; throw new Error($t('движок не вернул оценку')); }
    const { pv, depth: _depth, ...score } = res[0];
    run.ev[item.i] = { ...score, lines: res, only: item.only };
    run.i++;
    scheduleAnalysisUi(g.id);
  };
  await runLanes(work, engine.pool, runItem, { steal: pr.steal, stopped: () => run.stop });
  if (run.stop) return null;
  const rest = fillOnly(g, pr, mvs, run.ev, only, () => { run.i++; scheduleAnalysisUi(g.id); });
  if (engine.pool > 1) await Promise.all(rest.map(item => runItem(item)));
  else for (const item of rest) { if (run.stop) return null; await runItem(item); }
  return run.stop ? null : run.ev;
}
let warming = false; // репертуар ещё считается в фоне: его повторения появятся на вкладке, когда он будет готов
function jobLabel() {
  const bp = bulkProgress();
  $('#job').textContent = running ? (bp && bulk?.ids.includes(running.id) ? $t`Разбор всех: ${bp.done + 1} из ${bp.total}, позиция ${running.i} из ${running.n}` : $t`Разбираю ${running.i} из ${running.n}` + (queue.length ? $t`, в очереди ${queue.length}` : '')) : '';
  const b = $('#jobbar'); b.classList.toggle('on', !!running); if (running) b.style.setProperty('--p', 100 * running.i / running.n + '%');
  const w = $('.ac.run'); if (w && running) w.textContent = Math.round(100 * running.i / running.n) + '%';
  $('#due').textContent = duePuzzles().length + dueTacs().length || ''; $('#dueop').textContent = dueLines().length + (warming ? 0 : R.due().length) + Traps.due().length || ''; $('#dueeg').textContent = Endings.dueEndings().length || ''; $('#duemore').textContent = (+$('#dueop').textContent || 0) + (+$('#dueeg').textContent || 0) || '';
}

// ---------- доска ----------
const dests = ch => { const m = new Map(); for (const x of ch.moves({ verbose: true })) { if (!m.has(x.from)) m.set(x.from, []); m.get(x.from).push(x.to); } return m; };
const col = c => c === 'w' ? 'white' : 'black';
const BRUSH = { best: { key: 'best', color: '#4f9a1c', opacity: .95, lineWidth: 13 }, live: { key: 'live', color: '#0d0d0e', opacity: .6, lineWidth: 11 }, foe: { key: 'foe', color: '#e3321f', opacity: .95, lineWidth: 13 }, shadow: { key: 'shadow', color: '#8a63d2', opacity: .9, lineWidth: 12 } };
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
  d.innerHTML = '<div>' + [['q', $t('Ферзь')], ['r', $t('Ладья')], ['b', $t('Слон')], ['n', $t('Конь')]].map(([p, t]) => `<button value="${p}" aria-label="${t}" style="background-image:url(pieces/${ch.turn()}${p.toUpperCase()}.svg)"></button>`).join('') + '</div>';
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
// say: true — прочитать слайд вслух, строка — прочитать её (если голос тренера включён).
function slab({ big = '', label = '', text = '', cls, inv, more = '', html, say }) {
  const el = $('#coach'); if (!el) return;
  if (say) Voice.say(say === true ? [big, label, text].filter(Boolean).join('. ') : say);
  const tall = el.classList.contains('tall'), loud = cls && (LOUD.has(cls) || cls === 'win'), c = cls === 'win' ? C.CLS.best.c : loud ? C.CLS[cls].c : '';
  const len = big.replace(/<i[^>]*><\/i>/g, 'Ж').replace(/<[^>]+>|&#\d+;/g, '').length;
  el.className = (tall ? 'slab tall' : 'slab') + (loud ? ' loud' : inv ? ' inv' : ''); el.style.setProperty('--c', c);
  el.innerHTML = html ?? `${loud && cls !== 'win' ? `<i class="gl" aria-hidden="true">${C.CLS[cls].g}</i>` : ''}<div class="big${len > 9 ? ' xs' : len > 6 || /[а-яё]{6}/i.test(big) ? ' s' : ''}">${big}</div><div class="lb">${label}</div>${text ? `<div class="tx">${text}</div>` : ""}${more}`;
}

function renderReview() {
  if (!cur) {
    main.innerHTML = $t('<div class="blank"><h1>Выбери партию</h1><p class="mut">Открой любую со вкладки «Партии» или поставь свою позицию на пустой доске.</p><div class="row"><button class="btn pri" id="tolib">К партиям</button><button class="btn" id="fr">Пустая доска</button></div></div>');
    $('#tolib').onclick = () => go('library'); $('#fr').onclick = () => openBoard(); return;
  }
  const busy = running?.id === cur.id;
  const aiPanel = db.ai?.mode && db.ai.mode !== 'off' ? $t`<details class="aicoach" id="aipanel"><summary>Спросить тренера</summary><div class="ai-q"><button class="lnk" data-aq="Почему этот ход — ошибка или неточность?">Почему это ошибка?</button><button class="lnk" data-aq="Какой здесь лучший план?">Какой план?</button><button class="lnk" data-aq="Что грозит сопернику?">Что грозит?</button></div><form id="aiform"><input type="text" id="aiinp" placeholder="Задай вопрос или проверь ход (напр. Фh5, Nf3)" autocomplete="off"><button class="btn pri" id="aisend">Спросить</button></form><div class="ai-out" id="aiout"></div></details>` : '';
  main.innerHTML = $t`<div class="play"><div class="board" id="board"></div><div class="bar" id="bar"><i></i><span class="num"></span></div>
  <section class="side"><div class="pl" id="top"></div><div class="slab" id="coach" aria-live="polite"></div>${aiPanel}<div id="graph"></div>
  <div class="low"><div id="lines"></div><div id="moves"></div></div>
  <div class="ctl"><button data-k="Home" title="В начало (Home)">${ico('first')}</button><button data-k="ArrowLeft" title="Назад (←)">${ico('prev')}</button><button data-k="ArrowRight" title="Вперёд (→)">${ico('next')}</button><button data-k="End" title="В конец (End)">${ico('last')}</button><button data-k="f" title="Перевернуть доску (F)">${ico('flip')}</button><button id="xai" title="Визуальные подсказки XAI (связки, висячие фигуры, опасность королю)" aria-pressed="${db.xai !== false}">${db.xai !== false ? 'XAI' : $t('XAI выкл')}</button><button id="fen" title="Скопировать позицию">FEN</button>${cur.free ? '' : $t`<button id="pgnout" title="Скопировать PGN с разбором">PGN</button><button id="re" title="Разобрать партию заново" ${busy ? 'disabled' : ''}>Заново</button>`}</div>
  <div class="pl" id="bot"></div></section></div>`;
  cg = makeBoard($('#board'), onUserMove);
  main.querySelectorAll('.ctl [data-k]').forEach(b => b.onclick = () => key(b.dataset.k));
  $('.side').onclick = e => { const b = e.target.closest('[data-h]'); if (b) setHero(cur, cur.hero === b.dataset.h ? null : b.dataset.h); };
  if ($('#xai')) $('#xai').onclick = e => { db.xai = db.xai === false; e.currentTarget.setAttribute('aria-pressed', db.xai !== false); e.currentTarget.textContent = db.xai !== false ? 'XAI' : $t('XAI выкл'); save(); update(); };
  if ($('#re')) $('#re').onclick = () => { cur.an = null; follow = true; enqueue([cur.id], true); renderReview(); };
  $('#fen').onclick = () => navigator.clipboard.writeText(position().fen).then(() => toast($t('Позиция скопирована')), () => toast(position().fen));
  if ($('#pgnout')) $('#pgnout').onclick = () => { const p = C.exportPgn(cur); navigator.clipboard.writeText(p).then(() => toast($t('PGN с разбором скопирован')), () => toast($t('Не удалось скопировать PGN'))); };
  if ($('#aiform')) {
    const runAsk = async question => {
      const q = question.trim(), out = $('#aiout'), btn = $('#aisend');
      if (!q || !out) return;
      btn.disabled = true; out.textContent = $t('Проверяю варианты и думаю…');
      try {
        const p = position(), mvs = C.replay(cur), off = !!vari?.idx || cur.free;
        const note = !off && cur.an && ply ? cur.an.notes[ply - 1] : null, m = mvs[ply - 1];
        const fenCheck = note ? m.before : p.fen;
        const mentioned = AiCoach.extractMentionedMoves(q, fenCheck);
        const refutations = [];
        for (const mv of mentioned) {
          const ch = new Chess(fenCheck);
          try {
            ch.move(C.uciMove(mv.uci));
            const t = C.terminal(ch);
            let ev = t;
            if (!ev) {
              const r = await engine.search({ pos: 'fen ' + ch.fen(), turn: ch.turn(), movetime: 400, multipv: 1, live: true }).promise;
              ev = r?.[0] || null;
            }
            if (ev) {
              const pvText = ev.lines?.[0]?.pv ? C.pvSans(ch.fen(), ev.lines[0].pv, 4).join(' ') : ev.pv ? C.pvSans(ch.fen(), ev.pv, 4).join(' ') : '';
              refutations.push({ san: mv.san, ev, pvText });
            }
          } catch { /* пропускаем */ }
        }
        const evalBefore = !off && cur.an ? cur.an.ev[Math.max(0, ply - 1)] : evalNow();
        const evalAfter = !off && cur.an && ply ? cur.an.ev[ply] : null;
        const fusion = note ? Fusion.complexity(evalBefore, note, m.color) : null;
        const timeNote = note ? Tm.note(cur, ply - 1) : '';
        const ctx = AiCoach.buildCoachContext({ fen: fenCheck, ply, moveSan: m?.san, note, evalBefore, evalAfter, fusion, timeNote, maiaRow: note?.ht, refutations });
        const ans = await AiCoach.askCoach(db.ai, ctx, q, sendAi);
        out.textContent = ans;
      } catch (e) { out.textContent = $t('Ошибка: ') + (e?.message || e); }
      if ($('#aisend')) $('#aisend').disabled = false;
    };
    $('#aiform').onsubmit = e => { e.preventDefault(); runAsk($('#aiinp').value); };
    main.querySelectorAll('[data-aq]').forEach(b => b.onclick = () => { $('#aiinp').value = b.dataset.aq; runAsk(b.dataset.aq); });
  }
  drawGraph(); drawMoves(); update();
}
function setHero(g, side) {
  g.hero = side;
  const name = side === 'w' ? g.white : side === 'b' ? g.black : '';
  if (name && ![$t('Белые'), $t('Чёрные')].includes(name) && !db.nicks.some(n => n.toLowerCase() === name.toLowerCase())) {
    db.nicks.push(name);
    for (const o of db.games) o.hero ??= heroOf(o);
    toast($t`Запомнил: ${name} — это ты`);
  }
  flip = side === 'b'; save(); jobLabel(); update();
}
function drawProgress() {
  if (!$('#coach') || cur.an || vari?.idx) return;
  const r = running?.id === cur.id ? running : null; anlTick();
  if (!r) return slab({ big: $t('В очереди'), label: $t('Начну, как только закончу предыдущую'), text: $t('<p class="mut">Ходы уже можно листать.</p>') });
  // Экран разбора: процент, позиция, которую сейчас считает движок, её оценка, резкие повороты и сменяющиеся советы.
  const fix = r.fix != null, quick = (PRESETS[db.preset] || PRESETS.normal).depth < PRESETS.normal.depth, n = cur.moves.length, ev = r.ev, mvs = C.replay(cur);
  const pc = Math.min(100, Math.round(quick ? 90 * r.i / r.n + (fix ? 10 * r.fixed / Math.max(1, r.fix) : 0) : 100 * r.i / r.n));
  const at = ev[r.at] || r.at >= n ? r.at : r.at + 1, m = mvs[at - 1];
  let turns = 0; for (let j = 0; j < n; j++) if (ev[j] && ev[j + 1] && Math.abs(C.win(ev[j + 1]) - C.win(ev[j])) >= 20) turns++;
  const t = (Date.now() - r.t0) / 1e3, left = !fix && r.i >= 3 ? Math.round(t / r.i * (r.n - r.i) * (quick ? 1.15 : 1)) : 0;
  const sub = fix ? $t`${r.fixed} из ${r.fix} спорных позиций` : $t`${r.i} из ${r.n} позиций` + (left > 4 ? $t`, ещё ≈ ${left > 90 ? Math.round(left / 60) + $t(' мин') : left + $t(' с')}` : '');
  const tl = TIPS(), tip = tl[(r.tip + Math.floor(Date.now() / 6000)) % tl.length];
  // Каркас строим один раз и дальше меняем части: так полоса плавно растёт, а совет не мигает.
  let el = $('#coach .anl');
  if (!el) {
    slab({ html: $t('<div class="anl"><div class="anl-h"><b class="anl-pc num"></b><span class="anl-st"><b></b><span></span></span></div><div class="anl-bar"><i></i></div><div class="anl-row"><span></span><b class="num"></b><em></em></div><p class="anl-tip"></p><button class="btn" id="fol">Следить за разбором</button></div>') });
    el = $('#coach .anl'); $('#fol').onclick = () => { follow = true; drawProgress(); };
  }
  const q = s => el.querySelector(s), tp = q('.anl-tip');
  q('.anl-pc').innerHTML = `${pc}<small>%</small>`; q('.anl-st b').textContent = fix ? $t('Уточняю ошибки') : $t('Разбираю с конца'); q('.anl-st span').textContent = sub;
  q('.anl-bar i').style.width = pc + '%';
  q('.anl-row span').innerHTML = at > 0 && m ? rich(C.numbered(m.before, [m.san])) : $t('Начальная позиция'); q('.anl-row b').textContent = C.evText(ev[at]);
  q('.anl-row em').textContent = turns ? plural(turns, $t('резкий поворот'), $t('резких поворота'), $t('резких поворотов')) : '';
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
  const an = cur.an, name = an.opening?.[1] || $t('Партия разобрана');
  const tc = Fusion.timeVsComplexity(cur);
  const story = Insights.gameStory(cur);
  const storyHtml = story.length ? `<div class="story">${story.map(c => `<button data-sp="${c.ply}"><b>${esc(c.title)}</b><span>${rich(c.text)}</span></button>`).join('')}</div>` : '';
  slab({ inv: true, html: `<div class="rep"><h2>${esc(name)}</h2><div class="two">${['w', 'b'].map(c => $t`<div><b>${an.acc[c] ?? '–'}</b><span>Точность, ${c === 'w' ? $t('белые') : $t('чёрные')}</span></div>`).join('')}</div>${tc?.text ? `<p class="mut" style="margin-top:6px">${esc(tc.text)}</p>` : ''}${storyHtml}</div>` });
  main.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => { ply = +b.dataset.sp; if (vari) { vari = null; drawMoves(); } update(); });
}
function update() {
  if (!$('#board')) return;
  const p = position(), an = cur.an, mvs = C.replay(cur);
  const off = !!vari?.idx || cur.free;
  const note = !off && an && ply ? an.notes[ply - 1] : null, m = mvs[ply - 1];
  const shapes = [];
  if (note) {
    const top = an.ev[ply - 1].lines?.[0]?.pv[0];
    if (db.xai !== false) shapes.push(...Xai.visualShapes(m.before, m.lan, note, top, note.ph ?? 1));
    shapes.push(badgeShape(m.to, note.cls));
    if (top && top !== m.lan && !m.san.endsWith('#') && !['book', 'forced'].includes(note.cls)) shapes.unshift(arrow(top));
    const hit = C.isSerious(note.cls) && an.ev[ply].lines?.[0]?.pv[0]; // красным — чем соперник может наказать
    if (hit) shapes.unshift(arrow(hit, 'foe'));
  }
  const foe = vari?.foe && vari.idx && p.fen.split(' ')[1] !== vari.foe;
  setBoard(cg, p.fen, { last: p.last, orient: flip ? 'black' : 'white', shapes, cls: note?.cls ?? (foe ? 'blunder' : undefined) });

  const pl = c => {
    const nm = c === 'w' ? cur.white : cur.black, el = c === 'w' ? cur.we : cur.be, i = ply - ((ply % 2 === 1) === (c === 'w') ? 1 : 2);
    const clk = cur.clocks?.[i];
    return `${cs(c)}<b class="nm">${esc(nm)}</b><span class="mut">${esc(el)}</span>${cur.free ? '' : $t`<button class="me" data-h="${c}" aria-pressed="${cur.hero === c}">Это я</button>`}<span class="sp"></span>${clk ? `<span class="clk num">${esc(clk.replace(/^0:/, ''))}</span>` : ''}${an ? $t`<span class="acc" title="Точность">${an.acc[c] ?? '–'}</span>` : ''}`;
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
  const canTrap = !maia.dead && ls.length >= 2 && !e?.wp;
  const trapBtn = canTrap ? $t`<div class="hum" style="justify-content:space-between"><span class="mut">Практическая проверка (Maia × Stockfish)</span><button class="lnk" id="trap">Ловушки</button></div><div id="trapout"></div>` : '';
  el.innerHTML = (ls.length ? ls.map((l, n) => $t`<button class="ln" data-n="${n}" title="Показать на доске. Глубина ${l.depth}"><b class="num ${C.win(l) >= 50 ? 'w' : ''}">${C.evText(l)}</b><span>${rich(C.numbered(fen, C.pvSans(fen, l.pv, 9)))}</span></button>`).join('') : `<div class="mut">${e?.wp != null ? $t('Партия окончена') : $t('Считаю…')}</div>`) + hum + trapBtn;
  el.querySelectorAll('.ln').forEach(b => b.onclick = () => playLine(ls[b.dataset.n].pv));
  if ($('#trap')) $('#trap').onclick = () => scanTraps(fen, ls.slice(0, 3));
}
async function scanTraps(fen, ls) {
  const out = $('#trapout'), btn = $('#trap'); if (!out || !btn) return;
  btn.disabled = true; btn.textContent = $t('Считаю…');
  const k0 = posCmd(), side = fen.split(' ')[1], ch = new Chess(fen), cands = [];
  for (const l of ls) {
    const uci = l.pv?.[0]; if (!uci) continue;
    let m; try { m = ch.move(C.uciMove(uci)); } catch { continue; }
    const p = await maia.policy(sideLevel(cur, ch.turn()), `${k0.includes(' moves ') ? k0 + ' ' + uci : k0 + ' moves ' + uci}`);
    const replies = [];
    for (const [ru, pct] of (p || []).slice(0, 3)) {
      let rm; try { rm = ch.move(C.uciMove(ru)); } catch { continue; }
      const t = C.terminal(ch);
      let winAfter = t ? C.winFor(t, side) : C.winFor(l, side);
      if (!t) {
        const res = await engine.search({ pos: 'fen ' + ch.fen(), turn: ch.turn(), movetime: 120, multipv: 1, live: true }).promise;
        if (posCmd() !== k0) { ch.undo(); ch.undo(); return; }
        if (res?.[0]) winAfter = C.winFor(res[0], side);
      }
      replies.push({ uci: ru, san: rm.san, pct, winAfter });
      ch.undo();
    }
    cands.push({ uci, san: m.san, sfWin: C.winFor(l, side), replies });
    ch.undo();
  }
  if (posCmd() !== k0 || !$('#trapout')) return;
  const ranked = Fusion.trapScore(cands), top = ranked.find(x => x.trap) || ranked[0];
  btn.disabled = false; btn.textContent = $t('Ловушки');
  out.innerHTML = ranked.map(x => $t`<div class="fus-row ${x.trap ? 'trap' : ''}"><b>${rich(C.fig(x.san))}</b><span class="num mut">SF ${Math.round(x.sfWin)}% → вживую ${Math.round(x.humanWin)}%</span>${x.trap ? $t`<em>Ловушка: ошибаются ${x.blunderPct}%</em>` : ''}</div>`).join('') || (top ? '' : $t('<p class="mut">Недостаточно данных.</p>'));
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
  return $t`<div class="hum" title="Как сыграли бы люди с рейтингом ${lv}, по расчёту Maia"><b class="num">${lv}</b>${ht.map(([u, p]) => `<span style="--w:${p}%">${rich(C.fig(san(u)))} <em class="num">${share(p).replace($t('меньше '), '<')}</em></span>`).join('')}</div>`;
}
function drawCounts(el) {
  const an = cur.an, mvs = C.replay(cur), n = { w: {}, b: {} };
  an.notes.forEach((x, i) => { (n[mvs[i].color][x.cls] ||= []).push(i + 1); });
  const cell = (c, k) => n[c][k] ? $t`<button data-j="${n[c][k][0]}" title="Перейти к первому">${n[c][k].length}</button>` : '<em>0</em>';
  const hasForced = !!(n.w.forced || n.b.forced);
  const left = ['brilliant', 'great', 'best', 'excellent', 'good', ...(hasForced ? ['forced'] : [])];
  const right = ['book', 'inaccuracy', 'mistake', 'miss', 'blunder'], hd = `<div class="ct hd"><span></span><span></span>${cs('w')}${cs('b')}</div>`;
  const row = k => `<div class="ct">${chip(k)}<span>${C.CLS[k].many}</span>${cell('w', k)}${cell('b', k)}</div>`;
  el.innerHTML = `<div class="cnt"><div>${hd}${left.map(row).join('')}</div><div>${hd}${right.map(row).join('')}</div></div>`;
  el.querySelectorAll('[data-j]').forEach(b => b.onclick = () => { ply = +b.dataset.j; update(); });
}
function drawCoach(note, m) {
  if (vari?.idx || cur.free) {
    const e = live, who = !e ? $t('Считаю') : e.wp != null ? (e.wp === 50 ? $t('Ничья') : e.wp ? $t('Белые поставили мат') : $t('Чёрные поставили мат')) : e.mate != null ? $t`${e.mate > 0 ? $t('Белые') : $t('Чёрные')} ставят мат в ${Math.abs(e.mate)}` : Math.abs(e.cp) < 40 ? $t('Примерное равенство') : $t`Лучше стоят ${e.cp > 0 ? $t('белые') : $t('чёрные')}`;
    slab({ big: C.evText(e), label: who, text: $t('<p class="mut">Ходи за обе стороны, оценка обновляется на ходу.</p>'), more: cur.free ? '' : $t('<button class="btn" id="back">Вернуться к партии</button>') });
    const b = $('#back'); if (b) b.onclick = () => { ply = vari.base; vari = null; drawMoves(); update(); };
    return;
  }
  if (!cur.an) return drawProgress();
  if (!note) return drawReport();
  const hu = cur.an.mz ? humanText(note, cur.an.mz[m.color]) : '', pv = C.isBad(note.cls) && cur.an.ev[ply].lines?.[0]?.pv;
  const tn = Tm.note(cur, ply - 1), fx = Fusion.complexity(cur.an.ev[ply - 1], note, m.color);
  const fbadge = fx.tag ? `<p class="fus-tag ${fx.tag}"><b>${esc(fx.label)}:</b> ${esc(fx.detail)}</p>` : '';
  slab({ say: `${rich(C.fig(m.san))}. ${C.CLS[note.cls].name}. ${rich(note.text)}`, cls: note.cls, big: rich(C.fig(m.san)), label: C.CLS[note.cls].name, text: `<p>${rich(note.text)}</p>` + fbadge + (tn ? `<p>${esc(tn)}</p>` : '') + (hu ? `<p>${hu}</p>` : note.theme && C.isSerious(note.cls) ? `<p class="tipx">${C.tip(note.theme, ply)}</p>` : ''),
    more: pv ? $t`<button class="btn demo" id="demo">${ico('next')}На доске</button>` : '' });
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
  el.innerHTML = h || $t('<span class="mut" style="grid-column:1/-1;padding:6px 18px">Сделай ход на доске.</span>');
  el.querySelectorAll('button.mv').forEach(b => b.onclick = () => { demoId++; follow = false; const i = b.dataset.i; if (i[0] === 'v') vari.idx = +i.slice(1); else { ply = +i; if (vari) { vari = null; drawMoves(); } } update(); });
}
const fenAt = i => i ? C.replay(cur)[i - 1].after : cur.start;
// График шансов. Пока идёт разбор, рисуется справа налево: анализ начинается с конца партии.
function drawGraph() {
  const el = $('#graph'), an = cur.an, run = running?.id === cur.id ? running : null; if (!el) return;
  if (cur.free || (!an && !run)) { el.innerHTML = ''; return; }
  const ev = an ? an.ev : run.ev, n = cur.moves.length, mvs = C.replay(cur);
  const x = i => 100 * i / n, pts = [];
  for (let i = 0; i <= n; i++) if (ev[i]) pts.push([x(i), 100 - C.win(ev[i])]);
  const firstX = pts.length ? pts[0][0] : 100, lastX = pts.length ? pts.at(-1)[0] : 100;
  el.innerHTML = $t`<div class="graph" role="img" aria-label="График шансов белых по ходам"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${pts.length ? `<path style="fill:var(--gw)" d="M${firstX} 100 ${pts.map(p => 'L' + p.join(' ')).join('')} L${lastX} 100Z"/>` : ''}<path stroke="#8d8d92" stroke-width="1" stroke-dasharray="3 4" vector-effect="non-scaling-stroke" d="M0 50H100"/></svg>${!an && firstX > 0 ? `<span class="todo" style="width:${Math.min(100, firstX)}%"></span>` : ''}
  ${an ? an.notes.map((q, i) => LOUD.has(q.cls) && q.cls !== 'inaccuracy' ? `<span class="dot" style="left:${pts[i + 1][0]}%;top:${Math.min(91, Math.max(9, pts[i + 1][1]))}%;background:${C.CLS[q.cls].c}"></span>` : Fusion.complexity(an.ev[i], q, mvs[i].color).tag === 'critical' ? $t`<span class="cdot" style="left:${pts[i + 1][0]}%" title="Критическая точка"></span>` : '').join('') : ''}<span class="hov"></span><span class="cur" style="left:${x(ply)}%"></span></div>${Tm.bars(cur)}`;
  if (an) hover(el.firstElementChild, n, i => (i ? `${C.numbered(mvs[i - 1].before, [mvs[i - 1].san])}, ${C.CLS[an.notes[i - 1].cls].name.toLowerCase()}, ` : $t('Начало, ')) + C.evText(an.ev[i]) + (i ? Tm.took(cur, i - 1) : ''), i => { ply = i; if (vari) { vari = null; drawMoves(); } update(); });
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
  // В программе F5 и Ctrl+R (на Mac Cmd+R) забирают новые партии: перезагружать окно незачем.
  if (!BROWSER && (e.key === 'F5' || ((e.ctrlKey || (MAC && e.metaKey)) && /^[rRкК]$/.test(e.key)))) { e.preventDefault(); if (!document.querySelector('dialog[open]')) syncNow(); return; }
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
const SAMPLE = $t`[Event "Оперная партия"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Date "1858.??.??"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
// Есть ли хоть один аккаунт, с которого тянутся партии: основные ники или дополнительные.
const hasAcc = () => !!(db.ccNick || db.liNick || Acc.clean(db.more).length);
// Ключ подключённых аккаунтов для отметки «что уже видели». Без дополнительных он прежний.
const accKey = () => { const m = Acc.loadedKey(); return `${cc.nick || ''}|${li.nick || ''}` + (m ? '|' + m : ''); };
const nickForm = big => $t`<form id="ccf">${big ? $t('<label for="ccn">Какой у тебя ник на chess.com?</label>') : ''}<div style="display:flex"><input type="text" id="ccn" aria-label="Ник на chess.com" placeholder="${big ? $t('Ник') : $t('Ник на chess.com')}" value="${esc(db.ccNick)}" autocomplete="off" spellcheck="false"><button class="btn pri">${big ? $t('Загрузить партии') : $t('Загрузить')}</button></div></form>`;
function bindNick() {
  $('#ccf').onsubmit = e => {
    e.preventDefault(); const n = $('#ccn').value.trim();
    if (n && !/^[\w-]{1,40}$/.test(n)) return toast($t('В нике могут быть только латинские буквы, цифры, _ и -'));
    db.ccNick = n; editNick = false; tab = n ? 'day' : 'all';
    save(); renderLibrary();
    connect(n, ccChanged).then(() => { // ник запоминаем, только если такой игрок нашёлся
      if (!n || cc.error || cc.nick !== n || db.nicks.some(x => x.toLowerCase() === n.toLowerCase())) return;
      db.nicks.push(n); for (const g of db.games) g.hero ??= heroOf(g); save(); jobLabel();
    });
  };
}
function renderLibrary() {
  if (!hasAcc() && !db.games.length) {
    main.innerHTML = $t`<div class="hello"><div>${nickForm(true)}<p class="mut" style="max-width:46ch">Партии подтянутся сами и разложатся по дням. Пароль не нужен: chess.com отдаёт сыгранные партии открыто.</p><div class="row"><button class="lnk" id="imp">Вставить PGN</button><button class="lnk" id="free">Пустая доска</button><button class="lnk" id="sample">Пример: партия Морфи</button></div></div><aside aria-hidden="true"><i class="n"></i></aside></div>`;
    bindNick(); $('#imp').onclick = importDlg; $('#free').onclick = () => openBoard(); $('#sample').onclick = () => importText(SAMPLE); return;
  }
  if (!hasAcc()) tab = 'all';
  main.innerHTML = '<div class="lib"><aside id="cc"></aside><section id="list"></section></div>';
  drawCC(); drawList();
}
const ccChanged = () => { if (view === 'library' && $('#cc')) { drawCC(); if (tab === 'day') drawList(); } autoNew(); };
// Свежие партии разбираются сами. Первый раз берём три последние, дальше всё новое, но не больше десяти за раз.
const autoIds = new Set();
function autoNew() {
  if (!db.auto || !(cc.nick || li.nick || Acc.loadedKey()) || cc.nick !== db.ccNick || li.nick !== db.liNick || Acc.loadedKey() !== Acc.listKey(db.more) || cc.month !== cc.months.at(-1) || !cc.cache[cc.month]) return;
  const all = Object.values(cc.cache[cc.month]).flat().sort((a, b) => b.t - a.t), seenKey = accKey();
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
function autoResume() {
  const ids = db.games.filter(g => g.fresh && !g.an).map(g => g.id); if (db.auto && ids.length) { ids.forEach(id => autoIds.add(id)); enqueue(ids); }
  // «Разобрать все» продолжается после перезапуска, даже если автоматический разбор выключен.
  const rest = db.games.filter(g => g.bulk && !g.an).map(g => g.id);
  if (rest.length) { bulk = { ids: rest }; enqueue(rest); }
}

// ---------- кнопка «Обновить» ----------
// Забирает только что сыгранные партии и сразу ставит их в разбор первыми, без перезапуска программы.
let syncing = false;
const canSync = hasAcc;
const syncBtn = (t = $t('Обновить')) => canSync() ? $t`<button class="lnk syncb${syncing ? ' spin' : ''}" data-sync ${syncing ? 'disabled' : ''} aria-label="Обновить партии" title="Забрать новые партии с ${db.ccNick ? 'chess.com' : 'Lichess'}${db.ccNick && db.liNick ? $t(' и Lichess') : ''}${BROWSER ? '' : MAC ? ' (⌘R)' : ' (F5)'}">${ico('sync')}<span>${syncing ? $t('Обновляю…') : t}</span></button>` : '';
function bindSync(root = document) { root.querySelectorAll('[data-sync]').forEach(b => b.onclick = syncNow); }
function syncMark() { document.querySelectorAll('[data-sync]').forEach(b => { b.disabled = syncing; b.classList.toggle('spin', syncing); const t = b.querySelector('span'); if (t) t.textContent = syncing ? $t('Обновляю…') : b.id === 'rf' ? $t('Обновить партии') : $t('Обновить'); }); }
async function syncNow() {
  if (syncing || !canSync()) return;
  syncing = true; syncMark();
  const redraw = () => { if (view === 'library' && $('#cc')) { drawCC(); if (tab === 'day') drawList(); } };
  const key = accKey(), seenT = () => db.seen?.key === key ? +db.seen.t || 0 : 0;
  let msg;
  try {
    // Отметка «что уже видели»: самая новая партия в календаре или та, до которой дошёл автоматический разбор.
    const last0 = cc.months.at(-1);
    if (last0 && !cc.cache[last0]) await loadMonth(last0).catch(() => false);
    const since = Math.max(Sync.newestT(cc.cache), seenT());
    await Promise.all([refresh(redraw, { loud: true }), liRefresh(redraw, { loud: true }), Acc.moreRefresh(redraw, { loud: true })]);
    const m = cc.months.at(-1);
    if (m && !cc.cache[m]) await loadMonth(m);
    const got = m ? Sync.fresh(cc.cache[m], since) : [], ids = []; let done = 0, short = 0;
    for (const x of got) {
      const g = tryParse(x); if (!g) continue;
      if (g.moves.length < 10) { short++; continue; }
      const h = ccAdd(x); if (h.an) { done++; continue; }
      h.fresh = true; ids.push(h.id);
    }
    if (got.length) {
      db.seen = { key, nick: cc.nick, t: Math.max(+got[0].t, seenT()) }; save();
      cc.month = m; cc.day = dayKey(got[0].t); tab = 'day';
    }
    if (ids.length) { ids.forEach(id => autoIds.add(id)); enqueue(ids, true); }
    msg = Sync.report({ n: ids.length, done, short, cc: !!db.ccNick }, plural);
  } catch (e) { msg = e.message || $t('Не удалось обновить партии.'); }
  syncing = false;
  if (view === 'library') renderLibrary(); else if (view === 'today') render(); else syncMark();
  toast(msg);
}

// ---------- «Разобрать все» ----------
function bulkProgress() {
  const p = Bulk.progress(bulk, queue, running?.id);
  if (p?.over) bulk = null;
  return p && !p.over ? p : null;
}
function bulkStop() { if (collecting) collecting.stop = true; if (bulk) for (const id of bulk.ids) { const g = byId(id); if (g && !g.an) g.bulk = false; } bulk = null; }
function bulkDlg() {
  const d = dialog($t`<h2>Разобрать все партии</h2><p>Возьму последние партии и разберу те из них, что ещё не разобраны. Уже разобранные пропущу. Разбор идёт в фоне: программой можно пользоваться, а остановить его можно кнопкой «Остановить» в списке партий.</p>
  <div class="opt" style="margin:14px 0">${Bulk.CHOICES.map(([n, t], i) => `<button data-bn="${i}">${t}</button>`).join('')}</div>
  <p class="mut" id="bst">${hasAcc() ? $t('Партии подтянутся с chess.com и Lichess за все месяцы, до которых дойдёт счёт.') : $t('Возьму сохранённые партии.')}</p><div class="row"><button class="btn" id="bcl">Отмена</button></div>`);
  $('#bcl').onclick = () => { if (collecting) collecting.stop = true; d.close(); };
  d.querySelectorAll('[data-bn]').forEach(b => b.onclick = () => bulkStart(Bulk.CHOICES[+b.dataset.bn][0], d));
}
async function bulkStart(limit, d) {
  if (collecting) return;
  const run = collecting = { stop: false }, st = $('#bst');
  d.querySelectorAll('[data-bn]').forEach(b => { b.disabled = true; });
  const busy = id => queue.includes(id) || running?.id === id;
  let got = [];
  const tally = { n: 0, done: 0, queued: 0 };
  try {
    if (cc.months.length) got = await Bulk.collect({
      months: cc.months, load: m => loadMonth(m), itemsOf: m => Bulk.flatMonth(cc.cache[m]), parse: tryParse, busy, limit, tally,
      stopped: () => run.stop, onMonth: (m, n) => { if (st) st.textContent = $t`Смотрю ${m.replace('/', '.')}: просмотрено ${plural(n, $t('партия'), $t('партии'), $t('партий'))}`; },
    });
  } catch (e) { toast($t('Не удалось загрузить партии: ') + e.message); }
  collecting = null;
  if (run.stop) return;
  // Сохранённые партии не из календаря (вставленный PGN, партии с Maia) — после, тоже новыми первыми.
  const seen = new Set(got.map(x => x.g.id)), saved = [...db.games].sort((a, b) => (b.ts || b.added || 0) - (a.ts || a.added || 0));
  got.push(...Bulk.pick(saved, { parse: g => g, busy, limit, seen, tally }));
  // Сколько из выбранных последних партий уже готово: это видно сразу, а не после нового разбора.
  const ready = [tally.done && $t`${plural(tally.done, $t('партия'), $t('партии'), $t('партий'))} уже ${tally.done === 1 ? $t('разобрана') : $t('разобраны')}`, tally.queued && $t`${tally.queued} уже в очереди`].filter(Boolean).join(', ');
  if (!got.length) { if (st) st.textContent = tally.n ? $t`Все ${plural(tally.n, $t('последняя партия'), $t('последние партии'), $t('последних партий'))} уже ${tally.queued ? $t('разобраны или в очереди') : $t('разобраны')}.` : $t('Партий для разбора нет.'); d.querySelectorAll('[data-bn]').forEach(b => { b.disabled = false; }); return; }
  const ids = got.map(({ x, g }) => { const a = byId(g.id) || ccAdd(x); a.bulk = true; return a.id; });
  save();
  bulk = { ids: [...new Set([...(bulk?.ids || []), ...ids])] };
  enqueue(ids); d.close();
  toast($t`${ready ? $t`Из последних ${tally.n}: ${ready}. ` : ''}В очереди ${plural(ids.length, $t('партия'), $t('партии'), $t('партий'))}, разбор идёт в фоне.`);
  if (view === 'library') drawList();
}
const ccGame = new Map(); // чтобы не разбирать PGN одного дня повторно
function ccParse(x) {
  let g = ccGame.get(x.url);
  if (!g) { g = C.parseGame(x.pgn); g.hero = x.side; g.date = dayKey(x.t); g.url = x.url; ccGame.set(x.url, g); }
  return byId(g.id) || g;
}
const tryParse = x => { try { return ccParse(x); } catch { return null; } };
function ccAdd(x) {
  const g = ccParse(x);
  if (!byId(g.id)) { g.ts = +x.t || g.ts || null; g.added = Date.now(); db.games.unshift(g); save(); }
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
    cal = $t`<div class="mon"><button id="pm" aria-label="Предыдущий месяц" ${mi <= 0 ? 'disabled' : ''}>${ico('prev')}</button><b>${first.toLocaleString(LOC, { month: 'long' })} ${y}</b><button id="nm" aria-label="Следующий месяц" ${mi >= cc.months.length - 1 ? 'disabled' : ''}>${ico('next')}</button></div>
    <div class="cal">${[$t('пн'), $t('вт'), $t('ср'), $t('чт'), $t('пт'), $t('сб'), $t('вс')].map(d => `<span class="dw">${d}</span>`).join('')}${Array.from({ length: cells }, (_, i) => {
      const d = i - off + 1, k = i % 2 ? 'k' : '';
      if (d < 1 || d > n) return `<span class="d ${k}"></span>`;
      const key = dayKey(new Date(y, mo - 1, d)), l = days[key];
      if (!l) return `<span class="d ${k}"><b>${d}</b></span>`;
      const q = { 1: 0, d: 0, 0: 0 }; for (const x of l) q[RES[x.res]]++;
      return $t`<button class="d ${k} ${key === cc.day && tab === 'day' ? 'on' : ''}" data-d="${key}" aria-label="${d}, ${plural(l.length, $t('партия'), $t('партии'), $t('партий'))}" title="Побед ${q[1]}, ничьих ${q.d}, поражений ${q[0]}"><b>${d}</b><small>${l.length}</small><u><i class="rw1" style="flex:${q[1]}"></i><i class="rwd" style="flex:${q.d}"></i><i class="rwl" style="flex:${q[0]}"></i><i style="flex:${Math.max(0, mx - l.length) * (l.length < mx ? .35 : 0)}"></i></u></button>`;
    }).join('')}</div>`;
  }
  const more = Acc.clean(db.more), title = db.ccNick || db.liNick || more[0]?.nick, canRefresh = (db.ccNick && !form) || (!db.ccNick && (db.liNick || more.length));
  el.innerHTML = $t`<div class="nick">${title ? `<h1 title="${esc(title)}">${esc(title)}</h1>` : ''}${form ? nickForm(false) : ''}
  ${cc.error ? `<p style="margin-top:10px">${esc(cc.error)}</p>` : ''}${canRefresh ? `<div class="row"><button class="lnk syncb${syncing ? ' spin' : ''}" id="rf" data-sync ${syncing ? 'disabled' : ''}>${ico('sync')}<span>${syncing ? $t('Обновляю…') : $t('Обновить партии')}</span></button>${db.ccNick && !form ? $t('<button class="lnk" id="en">Сменить ник</button>') : ''}</div>` : ''}${!cc.error && title && !cc.month ? `<p class="mut">${cc.loading || li.loading ? $t('Загружаю партии…') : $t('У этого игрока пока нет партий.')}</p>` : ''}</div>
  ${cal}<div class="foot"><button class="btn" id="imp">Вставить PGN</button><button class="btn" id="free">Пустая доска</button></div>`;
  // Без основных ников заголовком стал первый дополнительный: в строке «Ещё» его не повторяем.
  const rest = db.ccNick || db.liNick ? more : more.slice(1);
  if (rest.length) el.querySelector('.nick h1, .nick form')?.insertAdjacentHTML('afterend', moreLine(rest));
  if ($('#ccf')) bindNick();
  bindSync(el);
  if (typed != null && $('#ccn')) { $('#ccn').value = typed; $('#ccn').focus(); }
  const on = (s, f) => { const b = $(s); if (b) b.onclick = f; };
  on('#en', () => { editNick = true; drawCC(); $('#ccn').focus(); $('#ccn').select(); });
  on('#pm', () => { tab = 'day'; openMonth(cc.months[mi - 1], ccChanged); }); on('#nm', () => { tab = 'day'; openMonth(cc.months[mi + 1], ccChanged); });
  on('#imp', importDlg); on('#free', () => openBoard());
  el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { cc.day = b.dataset.d; tab = 'day'; drawCC(); drawList(true); });
}
// Строка под ником в календаре: какие ещё аккаунты подмешаны и не сломался ли какой.
function moreLine(more) {
  const one = a => { const st = Acc.state[Acc.keyOf(a)]; return `<span title="${esc(st?.error || '')}">${esc(a.nick)} <span class="mut">${Acc.SITES[a.site]}</span>${st?.error ? ' ⚠' : ''}</span>`; };
  return `<p class="accl mut">${$t('Ещё:')} ${more.map(one).join(', ')}</p>`;
}
const scoreBox = (s, raw = '–') => `<span class="sc s${s}" aria-label="${{ 1: $t('Победа'), 0: $t('Поражение'), d: $t('Ничья'), x: $t('Без результата') }[s]}" title="${{ 1: $t('Победа'), 0: $t('Поражение'), d: $t('Ничья'), x: '' }[s]}">${s === 'x' ? raw : s === 'd' ? '½' : s}</span>`;
// Ход партии глазами игрока: чем выше заливка, тем лучше стоял он.
function spark(g) {
  if (!g?.an) return '<span></span>';
  const me = g.hero || 'w', n = g.an.ev.length - 1;
  return `<svg class="spark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100${g.an.ev.map((e, i) => `L${(100 * i / n).toFixed(1)} ${(100 - C.winFor(e, me)).toFixed(0)}`).join('')}L100 100Z"/></svg>`;
}
function accCell(g) {
  if (g?.an) return `<span class="ac">${g.hero ? g.an.acc[g.hero] ?? '–' : ''}</span>`;
  const s = !g ? $t('не читается') : running?.id === g.id ? '…' : queue.includes(g.id) ? $t('в очереди') : '';
  return `<span class="ac wt ${running && running.id === g?.id ? 'run' : ''}">${s}</span>`;
}
const listFlt = { q: '', side: 'all', res: 'all', src: 'all' };
const srcOf = g => /chess\.com/i.test(g.url || '') ? 'cc' : /lichess\.org/i.test(g.url || '') ? 'li' : /^(Игра с |Game vs )/i.test(g.event || '') ? 'maia' : 'other';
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
  const tabs = hasAcc() ? $t`<div class="lt"><div class="tabs"><button data-t="day" class="${tab === 'day' ? 'on' : ''}">По дням</button><button data-t="all" class="${tab === 'all' ? 'on' : ''}">Мои разборы, ${db.games.length}</button></div>${syncBtn()}</div>` : '';
  const bp = bulkProgress();
  const halt = (bp ? $t`<span class="mut num">Разбор всех: ${bp.done} из ${bp.total}</span>` : '') + (queue.length || running ? $t('<button class="btn" id="halt">Остановить</button>') : '');
  const aall = !bp && (hasAcc() || db.games.some(g => !g.an)) ? $t('<button class="btn" id="aall">Разобрать все</button>') : '';
  let head = '', rows = '', act = null, list = [];
  if (tab === 'day') {
    list = cc.cache[cc.month]?.[cc.day] || [];
    const todo = list.filter(x => idle(tryParse(x)));
    if (!cc.day) { el.innerHTML = `<div class="lh">${tabs}<h1>${cc.loading ? $t('Загружаю') : $t('Партий нет')}</h1></div><p class="none">${cc.loading ? $t('Забираю список партий с chess.com.') : esc(cc.error || $t('В этом месяце партий нет. Выбери другой или вставь PGN.'))}</p>`; bindTabs(); bindSync(el); return; }
    const q = { 1: 0, d: 0, 0: 0 }; for (const x of list) q[RES[x.res]]++;
    const d = new Date(cc.day.replace(/\./g, '-') + 'T12:00');
    head = `<h1>${d.toLocaleString(LOC, { day: 'numeric', month: 'long' })}</h1><div class="row"><span>${d.toLocaleString(LOC, { weekday: 'long' })}, ${plural(list.length, $t('партия'), $t('партии'), $t('партий'))}: <b>${plural(q[1], $t('победа'), $t('победы'), $t('побед'))}</b>, ${plural(q.d, $t('ничья'), $t('ничьи'), $t('ничьих'))}, ${plural(q[0], $t('поражение'), $t('поражения'), $t('поражений'))}</span><span class="sp"></span>${halt}${aall}${todo.length ? $t`<button class="btn pri" id="ad">Разобрать весь день</button>` : ''}</div>`;
    rows = list.map((x, i) => { const g = tryParse(x); return `<div class="rwx"><button class="rw" data-x="${i}"><span class="num mut">${x.t.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</span>${scoreBox(RES[x.res])}<span class="op">${cs(x.side)}<b>${esc(x.op)}</b> <span class="mut num">${esc(x.opr)}</span></span><span class="mut">${x.acc ? `${esc(x.acc)} · ${x.src === 'li' ? 'Lichess' : 'chess.com'}, ` : x.src === 'li' ? 'Lichess, ' : ''}${KIND[x.kind] || ''} ${esc(tcText(x.tc))}</span>${spark(g)}${accCell(g)}</button></div>`; }).join('');
    act = () => { enqueue(todo.map(x => ccAdd(x).id)); drawList(); };
  } else {
    const allSorted = [...db.games].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.added - a.added);
    list = allSorted.filter(matchFlt);
    const todo = allSorted.filter(idle);
    const fbtn = (k, v, t) => `<button data-f="${k}:${v}" class="${listFlt[k] === v ? 'on' : ''}">${t}</button>`;
    const fltBar = db.games.length ? $t`<div class="flt"><input type="text" id="lq" placeholder="Поиск по сопернику или дебюту" value="${esc(listFlt.q)}" aria-label="Поиск партий">
      <div class="opt">${fbtn('side', 'all', $t('Все'))}${fbtn('side', 'w', $t('Белые'))}${fbtn('side', 'b', $t('Чёрные'))}</div>
      <div class="opt">${fbtn('res', 'all', $t('Любой'))}${fbtn('res', '1', $t('Победы'))}${fbtn('res', 'd', $t('Ничьи'))}${fbtn('res', '0', $t('Пораж.'))}</div>
      <div class="opt">${fbtn('src', 'all', $t('Все ист.'))}${fbtn('src', 'cc', 'chess.com')}${fbtn('src', 'li', 'Lichess')}${fbtn('src', 'maia', FOE)}</div></div>` : '';
    const countTxt = list.length !== allSorted.length ? $t`${list.length} из ${allSorted.length}` : plural(allSorted.length, $t('партия'), $t('партии'), $t('партий'));
    head = $t`<h1>Мои разборы</h1><div class="row"><span>${countTxt}</span><span class="sp"></span>${halt}${aall}${todo.length ? $t`<button class="btn pri" id="ad">Разобрать остальные, ${todo.length}</button>` : ''}</div>${fltBar}`;
    rows = list.map(g => $t`<div class="rwx"><button class="rw" data-id="${g.id}"><span class="num mut">${esc(g.date.split('.').reverse().join('.'))}</span>${scoreBox(score(g), g.result === '*' ? '–' : g.result.replace('-', ':'))}<span class="op">${g.hero ? cs(g.hero) : ''}<b>${esc(g.white)} – ${esc(g.black)}</b><small>${esc(g.an?.opening?.[1] || '')}</small></span>${spark(g)}${accCell(g)}</button><button class="del" data-del="${g.id}" aria-label="Удалить партию" title="Удалить">✕</button></div>`).join('') || (allSorted.length ? $t('<p class="none">По фильтру ничего не найдено.</p>') : $t('<p class="none">Здесь появятся партии, которые ты откроешь или вставишь.</p>'));
    act = () => { enqueue(todo.map(g => g.id)); drawList(); };
  }
  el.innerHTML = `<div class="lh">${tabs}${head}</div><div class="rows ${tab}">${rows}</div>`;
  $('.rows').scrollTop = pos; bindTabs(); bindSync(el);
  if ($('#lq')) {
    if (fq) { $('#lq').focus(); $('#lq').setSelectionRange(fq[0], fq[1]); }
    $('#lq').oninput = e => { listFlt.q = e.target.value; drawList(true); };
  }
  el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const [k, v] = b.dataset.f.split(':'); listFlt[k] = v; drawList(true); });
  if ($('#ad')) $('#ad').onclick = act;
  if ($('#halt')) $('#halt').onclick = () => { queue = []; stopRunning(); bulkStop(); for (const g of db.games) if (!g.an) g.fresh = false; save(); drawList(); };
  if ($('#aall')) $('#aall').onclick = bulkDlg;
  el.querySelectorAll('[data-x]').forEach(r => r.onclick = () => { try { openGame(ccAdd(list[r.dataset.x])); } catch (e) { toast($t('Партия не читается: ') + e.message); } });
  el.querySelectorAll('[data-id]').forEach(r => r.onclick = () => openGame(byId(r.dataset.id)));
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    if (b.dataset.sure) { const id = b.dataset.del; autoIds.delete(id); if (running?.id === id) stopRunning(); queue = queue.filter(x => x !== id); db.games = db.games.filter(g => g.id !== id); if (SAFE_ID.test(id)) host.send('delgame ' + id); for (const k in db.srs) if (k.startsWith(id + ':')) delete db.srs[k]; if (cur?.id === id) cur = null; save(); jobLabel(); if (db.games.length || hasAcc()) drawList(); else renderLibrary(); }
    else { b.dataset.sure = 1; b.textContent = $t('Удалить?'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '✕'; } }, 3000); }
  });
}
function bindTabs() { document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; drawCC(); drawList(true); }); }

function dialog(html) { const d = $('#dlg'); d.innerHTML = html; d.onclick = e => { if (e.target === d) d.close(); }; if (!d.open) d.showModal(); return d; }
function importDlg() {
  const d = dialog($t('<h2>Вставить партию</h2><textarea id="pgn" aria-label="PGN или FEN" placeholder="PGN одной или нескольких партий либо FEN позиции" spellcheck="false"></textarea><div class="row"><button class="btn pri" id="add">Добавить</button><button class="btn" id="file">Открыть файл .pgn</button><span class="sp"></span><button class="lnk" id="cl">Закрыть</button></div><input type="file" id="fi" accept=".pgn,.txt" multiple hidden>'));
  $('#add').onclick = () => { const t = $('#pgn').value; if (!t.trim()) return $('#pgn').focus(); d.close(); importText(t); };
  $('#file').onclick = () => $('#fi').click(); $('#fi').onchange = e => { d.close(); readFiles(e.target.files); }; $('#cl').onclick = () => d.close();
}
async function readFiles(fs) { importText((await Promise.all([...fs].map(f => f.text()))).join('\n\n')); }
const dz = on => $('#dropz').classList.toggle('on', on);
addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); dz(true); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) dz(false); });
addEventListener('drop', e => { dz(false); if (e.dataTransfer.files.length) { e.preventDefault(); readFiles(e.dataTransfer.files); } });

// «Ещё аккаунты» в настройках: вторые ники на chess.com и Lichess.
function moreBlock() {
  const more = Acc.clean(db.more);
  const row = (a, i) => { const st = Acc.state[Acc.keyOf(a)]; return `<div class="acc"><b>${esc(a.nick)}</b><span class="mut">${Acc.SITES[a.site]}</span><span class="mut">${st?.loading ? $t('загружаю…') : st?.error ? esc(st.error) : ''}</span><button class="lnk" data-accdel="${i}">${$t('Убрать')}</button></div>`; };
  const form = more.length < Acc.MAX ? `<form id="accf" class="accf"><select id="accs" aria-label="${$t('Сайт')}"><option value="cc">chess.com</option><option value="li">Lichess</option></select><input type="text" id="accn" aria-label="${$t('Ник')}" placeholder="${$t('Ник')}" autocomplete="off" spellcheck="false"><button class="btn">${$t('Добавить')}</button></form>` : '';
  return `<div id="moreacc"><h3>${$t('Ещё аккаунты')}</h3>${more.map(row).join('')}${form}<p class="mut" style="margin-top:6px">${$t('Второй ник на chess.com или Lichess, например старый аккаунт. Его партии за последние два месяца с игрой лягут в тот же календарь.')}</p></div>`;
}
function bindMore() {
  const redraw = () => { const el = $('#moreacc'); if (!el) return; el.outerHTML = moreBlock(); bindMore(); };
  const f = $('#accf');
  if (f) f.onsubmit = e => {
    e.preventDefault(); const site = $('#accs').value, nick = $('#accn').value.trim();
    const err = Acc.check(db.more, db, site, nick); if (err) return toast(err);
    db.more = [...Acc.clean(db.more), { site, nick }]; save();
    const loading = Acc.moreConnect(db.more, ccChanged); redraw(); // сразу видно «загружаю…»
    loading.then(() => { // ник в «Мои ники» добавляем, только если такой игрок нашёлся
      redraw();
      const st = Acc.state[Acc.keyOf({ site, nick })];
      if (!st) return;
      if (st.error) return toast(st.error);
      if (view === 'library' && !$('#cc')) renderLibrary();
      if (db.nicks.some(x => x.toLowerCase() === nick.toLowerCase())) return;
      db.nicks.push(nick); for (const g of db.games) g.hero ??= heroOf(g); save(); jobLabel();
      if ($('#nicks')) $('#nicks').value = db.nicks.join(', ');
    });
  };
  document.querySelectorAll('[data-accdel]').forEach(b => b.onclick = () => {
    const l = Acc.clean(db.more); l.splice(+b.dataset.accdel, 1); db.more = l; save();
    const loading = Acc.moreConnect(db.more, ccChanged); redraw();
    if (!hasAcc() && view === 'library') renderLibrary(); // аккаунтов не осталось: вместо календаря свои разборы
    loading.then(redraw);
  });
}
function settings() {
  const opt = (k, v, t, extra = '') => `<button data-${k}="${v}" class="${(k === 'vo' ? !!db.voice : db[{ th: 'theme', bd: 'board', pr: 'preset', dv: 'device', au: 'auto', sn: 'sound', vo: 'voice' }[k]]) === v ? 'on' : ''}" ${extra}>${t}</button>`;
  const lang = `<div><h3>${$t('Язык')} · Language</h3><div class="opt"><button data-lang="ru" class="${LANG === 'ru' ? 'on' : ''}" lang="ru">Русский</button><button data-lang="en" class="${LANG === 'en' ? 'on' : ''}" lang="en">English</button><button data-lang="uk" class="${LANG === 'uk' ? 'on' : ''}" lang="uk">Українська</button></div></div>`;
  const d = dialog($t`<h2>Настройки</h2><div class="set"><div><h3>Тема</h3><div class="opt">${opt('th', 'white', tr3('Белые', 'Light', 'Світла'))}${opt('th', 'black', tr3('Чёрные', 'Dark', 'Темна'))}${opt('th', 'auto', BROWSER || MAC ? $t('Как в системе') : $t('Как в Windows'))}</div></div>
  <div><h3>Доска</h3><div class="opt bd">${Object.entries(BOARDS).map(([k, n]) => opt('bd', k, '', `data-board="${k}" aria-label="${n}" title="${n}"`)).join('')}</div></div>
  <div><h3>Глубина разбора</h3><div class="opt">${Object.entries(PRESETS).filter(([k]) => k !== 'phone' || BROWSER || db.preset === k).map(([k, p]) => opt('pr', k, $t`${p.name}, гл. ${p.depth}`)).join('')}</div></div>
  ${BROWSER ? '' : $t`<div><h3>Maia считает на</h3><div class="opt">${opt('dv', 'gpu', $t('Видеокарте'))}${opt('dv', 'cpu', $t('Процессоре'))}</div></div>
  <div><h3>С какими игроками тебя сравнивать</h3><select id="lvl"><option value="auto">По рейтингу из партии</option>${LEVELS.map(l => `<option ${db.level == l ? 'selected' : ''}>${l}</option>`).join('')}</select><p class="mut" style="margin-top:6px">Maia училась на партиях Lichess, там рейтинг обычно выше, чем на chess.com. Если сравнение не похоже на правду, выбери уровень сам.</p></div>`}
  <div><h3>Новые партии с chess.com${db.liNick ? $t(' и Lichess') : ''}</h3><div class="opt">${opt('au', true, $t('Разбирать сразу'))}${opt('au', false, $t('Только вручную'))}</div></div>
  <div><h3>Звуки доски</h3><div class="opt">${opt('sn', true, $t('Включены'))}${opt('sn', false, $t('Выключены'))}</div></div>
  ${Voice.supported() ? $t`<div><h3>Голос тренера</h3><div class="opt">${opt('vo', true, $t('Включён'))}${opt('vo', false, $t('Выключен'))}</div><p class="mut" style="margin-top:6px">${db.voice && !Voice.hasRussian() ? $t('Русского голоса в системе не нашлось, читаю голосом по умолчанию. Русский голос добавляется в настройках языка системы.') : $t('Читает вслух разбор ходов, решения задач и предупреждения тренера в партии.')}</p></div>` : ''}
  <div><h3>Ник на Lichess</h3><input type="text" id="linick" value="${esc(db.liNick || '')}" placeholder="Необязательно" autocomplete="off" spellcheck="false"><p class="mut" style="margin-top:6px">${li.error ? esc(li.error) : $t('Партии за два месяца лягут в тот же календарь, что и chess.com.')}</p></div>
  <div><h3>Мои ники через запятую</h3><input type="text" id="nicks" value="${esc(db.nicks.join(', '))}" spellcheck="false"><p class="mut" style="margin-top:6px">По ним программа понимает, где твои ходы.</p></div>
  <div><h3>ИИ-тренер (необязательно)</h3><div class="opt"><button data-aim="off" class="${(db.ai?.mode || 'off') === 'off' ? 'on' : ''}">Выкл</button><button data-aim="ollama" class="${db.ai?.mode === 'ollama' ? 'on' : ''}">Ollama</button><button data-aim="openai" class="${db.ai?.mode === 'openai' ? 'on' : ''}">OpenAI API</button></div>${db.ai?.mode && db.ai.mode !== 'off' ? `<div class="ai-cfg"><input type="text" id="aiurl" placeholder="${esc(AiCoach.DEFAULTS[db.ai.mode]?.url || '')}" value="${esc(db.ai.url || '')}" spellcheck="false"><input type="text" id="aimod" placeholder="${esc(AiCoach.DEFAULTS[db.ai.mode]?.model || '')}" value="${esc(db.ai.model || '')}" spellcheck="false">${db.ai.mode === 'openai' ? $t`<input type="password" id="aikey" placeholder="API-ключ (хранится только локально)" value="${esc(db.ai.key || '')}" autocomplete="off">` : ''}</div>` : ''}<p class="mut" style="margin-top:6px">По умолчанию выключен. Ключ не попадает в резервные копии.</p></div>
  ${BROWSER || MAC ? '' : Updater.section()}
  ${Backup.section()}</div>
  <div class="row"><button class="btn pri" id="cl">Готово</button><span class="sp"></span><button class="lnk" id="ab">О программе и лицензии</button></div>`);
  const again = () => { save(); settings(); };
  d.querySelector('.set').insertAdjacentHTML('afterbegin', lang);
  $('#linick').parentElement.insertAdjacentHTML('afterend', moreBlock()); bindMore();
  // Новый язык: тексты считаются при загрузке модулей, поэтому окно перезагружается.
  d.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => { if (b.dataset.lang === LANG) return; setLang(b.dataset.lang); host.send('lang ' + b.dataset.lang); flushSave(); setTimeout(() => location.reload(), 150); });
  d.querySelectorAll('[data-th]').forEach(b => b.onclick = () => { db.theme = b.dataset.th; applyTheme(true); again(); });
  d.querySelectorAll('[data-bd]').forEach(b => b.onclick = () => { db.board = b.dataset.bd; applyTheme(); again(); });
  d.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { db.preset = b.dataset.pr; db.pset = true; again(); });
  d.querySelectorAll('[data-dv]').forEach(b => b.onclick = () => { db.device = b.dataset.dv; maia.use(db.device); again(); });
  d.querySelectorAll('[data-au]').forEach(b => b.onclick = () => { db.auto = b.dataset.au === 'true'; again(); if (db.auto) { autoNew(); autoResume(); } });
  d.querySelectorAll('[data-sn]').forEach(b => b.onclick = () => { sound.on = db.sound = b.dataset.sn === 'true'; again(); sound.play('move'); });
  d.querySelectorAll('[data-vo]').forEach(b => b.onclick = () => { db.voice = b.dataset.vo === 'true'; Voice.setOn(db.voice); save(); again(); if (db.voice) Voice.say($t('Голос тренера включён.')); });
  if ($('#lvl')) $('#lvl').onchange = e => { db.level = e.target.value; save(); backfill(cur?.free ? null : cur); };
  $('#linick').onchange = e => {
    const n = e.target.value.trim();
    if (n && !/^[\w-]{2,30}$/.test(n)) return toast($t('Ник на Lichess: от 2 до 30 латинских букв, цифр, _ и -'));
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
  d.querySelectorAll('[data-aim]').forEach(b => b.onclick = () => { db.ai = { ...AiCoach.DEFAULT_AI, ...(db.ai || {}), mode: b.dataset.aim }; again(); });
  if ($('#aiurl')) $('#aiurl').onchange = e => { db.ai = { ...AiCoach.DEFAULT_AI, ...(db.ai || {}), url: e.target.value.trim() }; save(); };
  if ($('#aimod')) $('#aimod').onchange = e => { db.ai = { ...AiCoach.DEFAULT_AI, ...(db.ai || {}), model: e.target.value.trim() }; save(); };
  if ($('#aikey')) $('#aikey').onchange = e => { db.ai = { ...AiCoach.DEFAULT_AI, ...(db.ai || {}), key: e.target.value.trim() }; save(); };
  $('#cl').onclick = () => d.close(); $('#ab').onclick = about;
  const restore = (next, msg) => {
    const nick = db.ccNick, lin = db.liNick, mk = Acc.listKey(db.more); db = next; queue = []; bulk = null;
    for (const g of db.games) if (g.an) saveGame(g);
    save(); applyTheme(); maia.use(db.device); sound.on = db.sound; Voice.setOn(db.voice);
    d.close(); go(view === 'review' ? 'library' : view); toast(msg);
    if ((db.ccNick || '') !== (nick || '')) connect(db.ccNick || '', ccChanged);
    if ((db.liNick || '') !== (lin || '')) liConnect(db.liNick || '', ccChanged);
    if (Acc.listKey(db.more) !== mk) Acc.moreConnect(db.more, ccChanged);
  };
  if (!BROWSER && !MAC) Updater.bind(d);
  Backup.bind(d, { db: () => db, merge: inc => restore(Backup.merge(db, inc), $t('Данные объединены с резервной копией')), load: inc => restore(Backup.apply(db, inc), $t('Данные загружены из резервной копии')) });
}
$('#gear').onclick = settings;
function about() {
  const d = dialog($t`<h2>Chess Coach</h2><p>Chess Coach — свободная программа под GNU GPL v3, исходный код: <a href="https://github.com/makquella/chesscoach" target="_blank" rel="noopener">github.com/makquella/chesscoach</a>.</p><p>Движок <a href="https://stockfishchess.org" target="_blank" rel="noopener">Stockfish</a> 19 и доска chessground, GPL-3.0. Нейросети Maia, CSSLab, и движок Lc0, GPL-3.0. ONNX Runtime и mimalloc, MIT. Фигуры mpchess, Maxime Chupin, GPL-3.0. Правила chess.js, BSD-2. Дебюты lichess-org/chess-openings и задачи из открытой базы Lichess, CC0. Звуки доски: 344 Audio, набор Sonniss GDC 2023. Шрифты Unbounded и Golos Text, OFL. Окно Microsoft WebView2.</p><p class="mut" style="margin:10px 0">Если будешь раздавать программу другим, давай вместе с ней ссылку на исходный код или сам код: этого требует GPL.</p><p class="mut">${BROWSER ? $t('Данные хранятся в этом браузере. Сохраняй резервную копию в настройках.') : MAC ? $t('Данные хранятся в папке ~/Library/Application Support/ChessCoach.') : $t('Данные хранятся в папке ChessCoach твоего профиля Windows.')}</p><h3>Тексты лицензий</h3><select id="lic">${['stockfish-GPL3', 'lc0-GPL3', 'maia-GPL3', 'onnxruntime-MIT', 'mimalloc-MIT', 'chessground-GPL3', 'chess.js', 'unbounded-OFL', 'golos-text-OFL', 'webview2', 'sonniss-GDC'].map(x => `<option>${x}</option>`).join('')}</select><pre id="lt"></pre><div class="row"><button class="btn pri" id="cl">Закрыть</button></div>`);
  const load = async () => { $('#lt').textContent = await (await fetch('licenses/' + $('#lic').value + '.txt')).text(); };
  // В программе для Windows ссылки открывает сама система: окно WebView2 новых окон не открывает.
  if (!BROWSER) d.querySelectorAll('a[href^="https://"]').forEach(a => a.onclick = e => { e.preventDefault(); host.send('openlink ' + a.href.replace(/\/$/, '')); });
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
const duePuzzles = () => Srs.queue(puzzles(), db.srs, { done: Today.did('m'), fresh: (a, b) => worth(b.n) - worth(a.n) || b.n.loss - a.n.loss });
// Полезнее всего ошибки, типичные для уровня, у которых лучший ход людям по силам.
const worth = n => (typical(n) ? 2 : 0) + (n.hb >= 5 ? 1 : 0);
let tr = null;
function renderMist() {
  const all = puzzles(), due = duePuzzles();
  if (!due.length) {
    const next = Math.min(...all.map(p => db.srs[p.key]?.due ?? Infinity));
    main.innerHTML = `<div class="blank"><h1>${all.length ? $t('На сегодня всё') : $t('Ошибок пока нет')}</h1><p class="mut">${all.length ? $t`Следующее повторение: ${new Date(next).toLocaleString(LOC, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` : $t('Задания собираются из твоих ошибок. Разбери свою партию, и здесь появятся позиции, где был ход лучше.')}</p><button class="btn pri" id="tolib">${all.length ? $t('К задачам') : $t('К партиям')}</button></div>`;
    $('#tolib').onclick = () => go(all.length ? 'train' : 'library'); return;
  }
  const p = due[0]; relang(p.g); const m = C.replay(p.g)[p.i], me = m.color;
  tr = { p, m, me, tried: false, done: false, back() { ask(); resetTrain(); } };
  main.innerHTML = $t`<div class="play nobar"><div class="board" id="board"></div>
  <section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}Тактика</button><span class="sp"></span><span>Свои ошибки</span></div><div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b>${cs(me)} Ход ${me === 'w' ? $t('белых') : $t('чёрных')}</b><span class="mut">${esc(p.g.white)} – ${esc(p.g.black)}${p.g.date ? ', ' + esc(p.g.date.split('.').reverse().join('.')) : ''}, ${m.before.split(' ')[5]}-й ход</span></div>
  <div class="row" style="gap:12px"><span>Осталось на сегодня: ${due.length}</span><span class="pips" aria-hidden="true">${'<i></i>'.repeat(Math.min(due.length, 40))}</span></div></div>
  <div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => go('train');
  cg = makeBoard($('#board'), tryMove);
  ask(); resetTrain();
}
function ask() {
  const n = tr.p.n, lv = tr.p.g.an.mz?.[tr.me];
  slab({ inv: true, big: `<s>${rich(C.fig(tr.m.san))}</s>`, label: $t('Найди ход лучше'), text: $t`<p>В партии ты сыграл так и потерял ${Math.round(n.loss)}% шансов на победу.</p>${lv ? `<p class="tipx">${humanText(n, lv)}</p>` : ''}` });
  $('#acts').innerHTML = $t('<button id="hint">Подсказка</button><button id="show">Показать решение</button>');
  $('#hint').onclick = () => { tr.tried = true; const u = best(); cg.setAutoShapes([{ orig: u.slice(0, 2), brush: 'best' }]); };
  $('#show').onclick = () => { tr.tried = true; endTrain(false); };
}
// Неверный ход: соперник отвечает прямо на доске, ход за ходом.
function refute(t, u, ev, cls, label) {
  t.tried = true;
  const line = ev?.pv ? C.punish(u.after, ev.pv, ev.mate != null ? 9 : 5) : [], orient = col(t.me);
  const seq = line.map((x, i) => `<span class="${i % 2 ? '' : 'foe'}">${rich(C.numbered(i ? line[i - 1].fen : u.after, [x.san]).replace(i ? /^\d+… / : /^$/, ''))}</span>`).join('');
  slab({ cls, big: rich(C.fig(u.san)), label, text: line.length ? $t`<p>Вот что сделает соперник:</p><div class="seq">${seq}</div>` : '' });
  $('#acts').innerHTML = $t`${line.length ? $t('<button id="again">Показать ещё раз</button>') : ''}<button class="pri" id="retry">Попробовать снова</button>`;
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
  if (u.lan === t.m.lan) return refute(t, u, t.p.g.an.ev[t.p.i + 1].lines?.[0], 'blunder', $t('Этот ход и был в партии'));
  slab({ big: rich(C.fig(u.san)), label: $t('Проверяю') }); setBoard(cg, u.after, { last: u.lan, orient: col(t.me), movable: false });
  const ch = new Chess(u.after);
  let ev = C.terminal(ch);
  if (!ev) { const r = await engine.search({ pos: 'fen ' + u.after, turn: ch.turn(), movetime: 900, live: true, multipv: 1 }).promise; if (tr !== t || view !== 'train') return; if (!r?.length) return resetTrain(); ev = r[0]; }
  const loss = C.winFor(t.p.g.an.ev[t.p.i], t.me) - C.winFor(ev, t.me);
  if (loss < 5) return endTrain(true, u);
  refute(t, u, ev, loss < 10 ? 'inaccuracy' : 'mistake', $t('Не то'));
}
function endTrain(ok, mv) {
  const { p, m } = tr, clean = ok && !tr.tried, { box } = db.srs[p.key] = Srs.review(db.srs[p.key], clean); tr.done = true;
  Today.mark('m'); Proof.log(db, [p.g.an.notes[p.i]?.theme]); jobLabel();
  const u = best(), sol = C.pvSans(m.before, p.g.an.ev[p.i].lines[0].pv, 6), sans = C.numbered(m.before, sol);
  if (mv) setBoard(cg, mv.after, { last: mv.lan, orient: col(tr.me), movable: false, shapes: [badgeShape(mv.to, mv.lan === u ? 'best' : 'excellent')] });
  else setBoard(cg, m.before, { orient: col(tr.me), movable: false, shapes: [arrow(u)] });
  slab({ say: true, cls: ok ? 'win' : undefined, big: rich(C.fig(mv ? mv.san : sol[0])), label: ok ? $t('Верно!') : $t('Было сильнее'), text: $t`${p.n.text.includes(sans.slice(0, 14)) ? '' : `<p>${rich(sans)}</p>`}<p>О ходе ${rich(C.fig(m.san))} из партии: ${rich(p.n.text[0].toLowerCase() + p.n.text.slice(1))}</p><p class="tipx">${clean ? $t('Повторим через ') + plural(INTERVAL[box], $t('день'), $t('дня'), $t('дней')) + '.' : $t('Вернётся завтра.')}</p>` });
  $('#acts').innerHTML = $t`<button id="og">Открыть партию</button><button class="pri" id="nx">${Today.planned('m') ? $t('К плану') : $t('Дальше')}</button>`;
  $('#nx').onclick = () => Today.planned('m') ? go('today') : renderMist(); $('#nx').focus({ focusVisible: false }); $('#og').onclick = () => openGame(p.g, p.i + 1);
}

// ---------- задачи на тактику ----------
const tac = () => db.tac ||= T.fresh(T.startRating(heroElo() || (db.level !== 'auto' ? +db.level : 1500)));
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
  const shp = Shadow.plan();
  const st = tac(), own = ownThemes(), all = puzzles().length, due = duePuzzles().length, rep = dueTacs().length, top = needed().slice(0, 4), rest = Object.keys(T.KINDS).filter(k => !top.includes(k));
  const card = k => { const [n, ok] = st.th[k] || [0, 0], m = T.ownCount(own, k); return `<button class="egc" data-k="${k}"><span class="mini"></span><b>${T.KINDS[k].name}</b><span class="egg2">${[top.includes(k) && plural(m, $t('ошибка'), $t('ошибки'), $t('ошибок')) + $t(' в партиях'), n ? $t`решено ${ok} из ${n}` : top.includes(k) ? '' : $t('ещё не решал')].filter(Boolean).join(', ')}</span></button>`; };
  const X = i => 100 * i / Math.max(1, st.h.length - 1), lo = Math.min(...st.h), hi = Math.max(...st.h);
  main.innerHTML = $t`<div class="egs"><div class="oph"><div><h1>Тактика</h1><p>${top.length ? $t('Задачи подобраны под твой уровень. Чаще других попадаются темы, на которых ты ошибаешься в партиях.') : $t('Задачи подобраны под твой уровень. Когда разберёшь свои партии, программа начнёт чаще давать темы, на которых ты ошибаешься.')}</p></div><div class="row"><button class="btn" id="rush">На скорость</button><button class="btn pri" id="solve">Решать</button></div></div>
  <section class="duo"><div><b>${st.r}</b><h3>Твой рейтинг в задачах</h3><p class="mut">${st.n ? $t`С первой попытки решено ${st.ok} из ${st.n}.` : $t('Это начальная оценка. Первые задачи быстро её уточнят.')}${rep ? $t` ${plural(rep, $t('задача ждёт'), $t('задачи ждут'), $t('задач ждут'))} повторения.` : ''}</p>${st.h.length > 4 ? `<svg class="rline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${st.h.map((v, i) => X(i) + ',' + (hi > lo ? 96 - 92 * (v - lo) / (hi - lo) : 50)).join(' ')}"/></svg>` : ''}</div>
  <div><b>${due}</b><h3>${isEn ? (due === 1 ? 'mistake to fix' : 'mistakes to fix') : isUk ? (due % 10 === 1 && due % 100 !== 11 ? 'Своя помилка чекає на виправлення' : due % 10 >= 2 && due % 10 <= 4 && (due % 100 < 12 || due % 100 > 14) ? 'Свої помилки чекають на виправлення' : 'Своїх помилок чекають на виправлення') : due % 10 === 1 && due % 100 !== 11 ? 'Своя ошибка ждёт исправления' : 'Своих ошибок ждут исправления'}</h3><p class="mut">${all ? $t('Позиции из твоих партий, где был ход лучше.') : $t('Разбери свою партию, и здесь появятся позиции, где был ход лучше.')}</p>${due ? $t('<button class="btn" id="mist">Исправить</button>') : ''}</div></section>
  ${(shp ? $t`<section class="shd-tr"><button class="egc" id="shd"><b>Дуэль с тенью</b><span class="egg2">${esc(shp.sub)}</span></button></section>` : '') + (top.length ? $t`<section class="inv"><h2>Тебе нужнее всего</h2><div class="egg">${top.map(card).join('')}</div></section>` : '')}
  <section><h2>Зал расчёта</h2><div class="calc-grid">
    <button class="egc" id="cg-threat"><b>Зачем он так пошёл?</b><span class="egg2">Найди угрозу соперника до своего хода</span></button>
    <button class="egc" id="cg-filter"><b>Тактика или спокойный ход?</b><span class="egg2">Половина позиций — без выигрывающего удара</span></button>
    <button class="egc" id="cg-blind"><b>Считай в уме</b><span class="egg2">Вся ветка без движения фигур на доске</span></button>
    <button class="egc" id="cg-think"><b>Думай кандидатами</b><span class="egg2">${Think.summary(db.think) ? $t`Лучший ход среди твоих кандидатов: ${Think.summary(db.think).saw}%` : $t('Отметь кандидатов до хода — тренер покажет, что ты упускаешь')}</span></button>
  </div></section>
  <section><h2>${top.length ? $t('Остальные темы') : $t('Темы')}</h2><div class="egg">${rest.map(card).join('')}</div></section></div>`;
  main.querySelectorAll('[data-k]').forEach(b => { example(b.firstChild, b.dataset.k); b.onclick = () => startTac(b.dataset.k); });
  $('#solve').onclick = () => startTac(); $('#rush').onclick = () => Rush.open(); if ($('#shd')) $('#shd').onclick = () => Shadow.start(); if ($('#mist')) $('#mist').onclick = () => renderMist();
  $('#cg-threat').onclick = () => Calc.openThreat();
  $('#cg-filter').onclick = () => Calc.openFilter();
  $('#cg-blind').onclick = () => Calc.openBlind();
  $('#cg-think').onclick = () => Think.open();
}
function startTac(only) { main.scrollTop = 0; run = { only, log: [] }; nextTac(); }
function nextTac() {
  demoId++;
  const last = tr?.p.id, rep = dueTacs().filter(p => p.id !== last && (!run.only || p.k.includes(run.only)))[0], p = rep || T.pick(tac(), ownThemes(), run.only), me = p.fen.split(' ')[1] === 'w' ? 'b' : 'w';
  const t = tr = { p, me, rep: !!rep, ch: new Chess(p.fen), i: 1, tried: false, soft: false, back: tacAsk };
  main.innerHTML = $t`<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}Тактика</button><span class="sp"></span><span>Твой рейтинг <b class="num" id="myr">${tac().r}</b></span></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b>${cs(me)} Ход ${me === 'w' ? $t('белых') : $t('чёрных')}</b><span class="mut">${rep ? $t('Повторение, задача') : $t('Задача')} на ${p.r}</span></div><span class="sq" id="log"></span></div>
  <div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => go('train');
  cg = makeBoard($('#board'), tacMove); tacLog();
  setBoard(cg, p.fen, { orient: col(me), movable: false });
  slab({ big: '…', label: $t('Соперник ходит') });
  sleep(600).then(() => { if (tr !== t || view !== 'train') return; t.ch.move(C.uciMove(p.mv[0])); t.start = t.ch.fen(); tacAsk(); });
}
function tacLog() { const el = $('#log'), l = run.log; el.innerHTML = l.slice(-30).map(ok => `<i class="${ok ? 'known' : ''}"></i>`).join(''); el.setAttribute('role', 'img'); el.setAttribute('aria-label', l.length ? $t`В этой серии с первой попытки ${l.filter(Boolean).length} из ${l.length}` : $t('Серия только началась')); }
function tacAsk() {
  const t = tr, last = t.ch.history({ verbose: true }).at(-1), id = ++demoId, kind = T.KINDS[run.only];
  setBoard(cg, t.ch.fen(), { last: last.lan, orient: col(t.me), shapes: [arrow(last.lan, 'foe')] });
  sleep(1100).then(() => { if (demoId === id && tr === t) cg.setAutoShapes([]); });
  slab({ inv: true, big: rich(C.fig(last.san)), label: t.i > 1 ? $t('Верно, ищи дальше') : t.ch.inCheck() ? $t('Тебе шах. Найди лучший ответ') : $t('Найди лучший ответ'), text: `<p>${kind ? `<b>${kind.name}.</b> ${kind.how}` : t.i > 1 ? $t('Соперник ответил. Доведи дело до конца.') : $t('Соперник только что сделал этот ход. Чем он плох?')}</p>` });
  $('#acts').innerHTML = $t('<button id="hint">Подсказка</button><button id="show">Показать решение</button>');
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
  slab({ big: '…', label: $t('Показываю решение') });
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
  slab({ big: rich(C.fig(u.san)), label: $t('Проверяю') }); $('#acts').innerHTML = ''; setBoard(cg, u.after, { last: u.lan, orient, movable: false });
  const ch = new Chess(u.after); let ev = C.terminal(ch);
  if (!ev) { const r = await engine.search({ pos: 'fen ' + u.after, turn: ch.turn(), movetime: 600, live: true, multipv: 1 }).promise; if (tr !== t || view !== 'train') return; if (!r?.length) return tacAsk(); ev = r[0]; }
  // Ход тоже выигрывает: один раз просим поискать сильнее и ошибкой не считаем.
  if (!t.soft && C.winFor(ev, t.me) >= 90) {
    t.soft = true; slab({ inv: true, big: rich(C.fig(u.san)), label: $t('Тоже выигрывает'), text: $t('<p>Но есть ход ещё сильнее. Поищи его, это не считается ошибкой.</p>') });
    $('#acts').innerHTML = $t('<button class="pri" id="retry">Искать дальше</button>'); $('#retry').onclick = tacAsk; $('#retry').focus({ focusVisible: false }); return;
  }
  tacFail(t); refute(t, u, ev, 'mistake', $t('Не то'));
}
function tacEnd(ok, u) {
  const t = tr, st = tac(), clean = ok && !t.tried, key = 't:' + t.p.id; demoId++;
  if (clean && !t.rep) t.d = T.rate(st, t.p, true);
  let when = $t('Эта задача вернётся через 10 минут.');
  if (clean) { // повторяем только то, что однажды не решилось; после трёх чистых раз отпускаем
    const box = (db.srs[key]?.box || 0) + 1;
    if (!t.rep || box > 3) { delete db.srs[key]; when = t.rep ? $t('Больше не повторяем, ты её выучил.') : ''; } else { db.srs[key] = { box, due: Date.now() + INTERVAL[box] * DAY }; when = $t`Повторим через ${plural(INTERVAL[box], $t('день'), $t('дня'), $t('дней'))}.`; }
  }
  run.log.push(clean); Today.mark('t'); Proof.log(db, Proof.themesForKinds(t.p.k)); jobLabel(); tacLog(); $('#myr').textContent = st.r;
  const sol = t.p.mv.slice(1), first = new Chess(t.start).move(C.uciMove(sol[0])), i1 = C.idea(t.start, sol[0], 1), names = [...t.p.k].map(k => T.KINDS[k].name);
  setBoard(cg, t.ch.fen(), { last: u?.lan, orient: col(t.me), movable: false, shapes: u && u.color === t.me ? [badgeShape(u.to, 'best')] : [] });
  slab({ say: true, cls: ok ? 'win' : undefined, big: rich(C.fig(first.san)), label: `${clean ? $t('Верно!') : ok ? $t('Решено, но не сразу.') : $t('Вот решение.')}${t.d ? $t` Рейтинг ${t.d > 0 ? '+' : '−'}${Math.abs(t.d)}` : ''}`,
    text: `<p>${i1 ? rich(C.fig(first.san)) + ' ' + rich(C.fig(i1)) + '. ' : ''}${sol.length > 1 ? $t('Решение: ') + rich(C.numbered(t.start.replace(/\d+$/, '1'), C.pvSans(t.start, sol, 12))) : ''}</p><p class="tipx">${names.length > 1 ? $t('Темы') : $t('Тема')}: ${names.map(n => n[0].toLowerCase() + n.slice(1)).join(', ')}. ${when}</p>` });
  $('#acts').innerHTML = $t`<button id="og">Разобрать на доске</button><button class="pri" id="nx">${Today.planned('t') ? $t('К плану') : $t('Следующая')}</button>`;
  $('#og').onclick = () => openBoard(t.start); $('#nx').onclick = () => Today.planned('t') ? go('today') : nextTac(); $('#nx').focus({ focusVisible: false });
}

const mini = (el, fen, side) => Chessground(el, { fen, orientation: col(side || 'w'), viewOnly: true, coordinates: false, animation: { enabled: false } });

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
// Результаты игрока по всем дебютам: один проход по партиям и загруженным месяцам chess.com.
const allOpStats = () => computeAllOpStats(COURSES, db.games, cc.cache, score);
let opn = null, les = null; // открытый дебют и идущий урок
function renderOpenings() { les ? renderLesson() : opn ? renderCourse() : renderOpList(); }
function renderOpList() {
  const due = dueLines(), st = allOpStats();
  const weak = weakest(st), s = weak && st.get(weak);
  const row = c => { const s = st.get(c); return $t`<button class="oprow" data-c="${c.id}"><span class="mini"></span><span class="ot"><b>${esc(c.name)}</b><span class="mv1">${rich(C.fig(C.numbered(DEFAULT_POSITION, c.lines[0].pgn.split(' ').slice(0, 5))))}</span>
    <span class="sq" role="img" aria-label="Выучено ${c.lines.filter((l, k) => db.srs[opKey(c, k)]?.box).length} из ${c.lines.length}">${c.lines.map((l, k) => `<i class="${opState(c, k)}"></i>`).join('')}</span>${s.n ? $t`<small>${plural(s.n, $t('партия'), $t('партии'), $t('партий'))}, ${Math.round(100 * s.s / s.n)}% очков</small>` : ''}</span></button>`; };
  main.innerHTML = $t`<div class="ops"><div class="oph"><div><h1>Дебюты</h1><p>${weak ? $t`Больше всего очков уходит здесь: ${esc(weak.name)}, ${plural(s.n, $t('партия'), $t('партии'), $t('партий'))}, ${Math.round(100 * s.s / s.n)}% очков. Начни с этого дебюта.` : $t('Выбери один дебют за белых и пару за чёрных: ответ на e4 и ответ на d4. Этого хватит надолго.')}</p></div>
  ${due.length ? $t`<button class="btn pri" id="rep">Повторить ${plural(due.length, $t('вариант'), $t('варианта'), $t('вариантов'))}</button>` : weak ? $t('<button class="btn pri" id="weak">Учить</button>') : ''}</div>
  ${[['w', $t('Белыми')], ['b', $t('Чёрными')]].map(([c, t]) => `<section class="half ${c}"><h2>${t}</h2>${COURSES.filter(x => x.side === c).map(row).join('')}</section>`).join('')}${R.section()}${Struct.section()}${Traps.section()}</div>`;
  main.querySelectorAll('.oprow').forEach(b => {
    const c = COURSES.find(c => c.id === b.dataset.c), L = lineMv(c.lines[0]);
    Chessground(b.firstChild, { fen: L.at(-1).after, orientation: col(c.side), viewOnly: true, coordinates: false, animation: { enabled: false } });
    b.onclick = () => { opn = c; main.scrollTop = 0; renderOpenings(); };
  });
  if ($('#rep')) $('#rep').onclick = () => startLine(due[0].c, due[0].k, true, due.slice(1));
  if ($('#weak')) $('#weak').onclick = () => { opn = weak; main.scrollTop = 0; renderOpenings(); };
  R.bind(main); Struct.bind(main); Traps.bind(main);
}
// Репертуар из своих партий живёт в repertoire.js: передаём ему помощники отсюда.
const opMini = (el, fen, side, last, shapes = []) => Chessground(el, { fen, orientation: col(side), viewOnly: true, coordinates: false, animation: { enabled: false }, lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : undefined, drawable: { enabled: false, brushes: BRUSH, autoShapes: shapes } });
const opBack = () => { les = opn = null; main.scrollTop = 0; renderOpenings(); };
R.init({ main, db: () => db, view: () => view, save, jobLabel, slab, setBoard, makeBoard, arrow, badgeShape, rich, esc, ico, cs, col, plural, promo: promoIfNeeded, engine, sleep, toast, openGame, maiaPolicy: pos => maia.policy(heroLevel(), pos), maiaDead: () => !!maia.dead, sparring: h => Play.sparring(h.fen, h.side, { mode: 'coach' }), back: opBack, INTERVAL, DAY, mini: opMini });
Struct.init({ db: () => db, esc, plural, mini: opMini, sparring: (fen, side) => Play.sparring(fen, side, { mode: 'coach' }) });
Traps.init({ main, db: () => db, view: () => view, save, jobLabel, slab, setBoard, makeBoard, arrow, rich, esc, ico, cs, col, plural, promo: promoIfNeeded, sleep, back: opBack, INTERVAL, DAY, mini: opMini });
const weakest = (st = allOpStats()) => pickWeakest(COURSES, st, (c, k) => opState(c, k) === 'new');
// Как часто живые игроки твоего уровня выбирают каждый вариант: перемножаем вероятности ответов соперника до развилки.
async function opOdds(c) {
  const lv = heroLevel(), memo = {}, from = opStart(c);
  if (c.odds && c.lv === lv) return true;
  const pr = c.lines.map(() => []);
  for (const [k, l] of c.lines.entries()) for (const [i, m] of lineMv(l).entries()) {
    if (m.color === c.side) continue;
    const at = lineMv(l).slice(0, i).map(x => x.lan).join(' ');
    memo[at] ??= await maia.policy(lv, `fen ${DEFAULT_POSITION}` + (at ? ' moves ' + at : ''), C.epd(m.before));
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
const inDays = t => { const d = Math.ceil((t - Date.now()) / DAY); return t - Date.now() < 36e5 ? $t('скоро повтор') : d <= 1 ? $t('повтор завтра') : $t('повтор через ') + plural(d, $t('день'), $t('дня'), $t('дней')); };
function renderCourse() {
  const c = opn, nx = nextLine(c), show = k => { const L = lineMv(c.lines[k]); setBoard(cg, L.at(-1).after, { last: L.at(-1).lan, orient: col(c.side), movable: false }); };
  main.innerHTML = $t`<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}Все дебюты</button><span class="sp"></span>${cs(c.side)}<span>за ${c.side === 'w' ? $t('белых') : $t('чёрных')}</span></div>
  <div class="slab tall inv" id="coach"><h1 class="onm">${esc(c.name)}</h1><div class="tx"><p>${rich(C.fig(c.plan))}</p></div></div>
  <div class="task ol"><div class="olh mut"><span>Варианты</span><span id="oddsh"></span></div>${c.lines.map((l, k) => { const s = opState(c, k), r = db.srs[opKey(c, k)]; return `<button class="olr" data-k="${k}"><i class="${s}"></i><b>${esc(l.name)}</b><span class="mut">${{ new: '', due: $t('пора повторить'), known: inDays(r?.due), wait: $t('скоро повтор') }[s]}</span><em class="num"></em></button>`; }).join('')}</div>
  <div class="acts" id="acts"><button id="prac">Сыграть с ${FOE}</button>${nx == null ? '' : `<button class="pri" id="learn">${opState(c, nx) === 'due' ? $t('Повторить') : $t('Учить')}</button>`}</div></section></div>`;
  cg = makeBoard($('#board'), () => {}); show(0);
  $('#back').onclick = () => { opn = null; renderOpenings(); };
  main.querySelectorAll('.olr').forEach(b => { const k = +b.dataset.k; b.onmouseenter = b.onfocus = () => show(k); b.onclick = () => startLine(c, k, opState(c, k) !== 'new'); });
  if ($('#learn')) $('#learn').onclick = () => { const k = nextLine(c); startLine(c, k, opState(c, k) !== 'new'); };
  $('#prac').onclick = e => Play.practice(e.currentTarget, c, lineMv(c.lines[0]).slice(0, opStart(c)).map(m => m.lan));
  opOdds(c).then(ok => {
    if (!ok || view !== 'openings' || opn !== c || les) return;
    $('#oddsh').textContent = $t`Как часто встретится на уровне ${c.lv}`;
    main.querySelectorAll('.olr em').forEach((e, k) => { e.textContent = share(c.odds[k]).replace($t('меньше '), '<'); });
  });
}
function startLine(c, k, test, queue = []) { opn = c; les = { c, k, L: lineMv(c.lines[k]), i: 0, errs: 0, test, queue }; opOdds(c); renderLesson(); }
function renderLesson() {
  const s = les, l = s.c.lines[s.k];
  main.innerHTML = `<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}${esc(s.c.name)}</button></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b>${esc(l.name)}</b><span class="mut">${s.test ? $t('без подсказок') : $t('с подсказками')}</span></div><span class="pips done" id="pips" aria-hidden="true"></span><p class="opm" id="opm"></p></div>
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
  if (!mine) { const id = ++demoId; if (!prev) slab({ big: '…', label: $t('Белые начинают') }); sleep(prev ? 600 : 800).then(() => { if (demoId === id && les === s && view === 'openings') { s.i++; step(); } }); return; }
  const p = prev && s.c.pr?.[s.k][s.i - 1], foe = prev ? $t`Соперник сыграл ${rich(C.fig(prev.san))}${p != null ? $t`, на уровне ${s.c.lv} так ${s.i > 1 ? $t('отвечают') : $t('начинают')} ${share(p)}` : ''}.` : '';
  if (s.test) slab({ inv: true, big: '?', label: prev ? $t('Твой ход') : $t('Начинай'), text: foe ? `<p>${foe}</p>` : '' });
  else slab({ inv: true, big: rich(C.fig(m.san)), label: $t('Сыграй этот ход'), text: `<p>${why1(s.c, m)}</p>${foe ? `<p class="tipx">${foe}</p>` : ''}` });
  $('#acts').innerHTML = s.test ? $t('<button id="tell">Показать ход</button>') : $t('<button id="skip">Уже знаю, проверь меня</button>');
  if ($('#tell')) $('#tell').onclick = () => { s.errs++; correct(m, ''); };
  if ($('#skip')) $('#skip').onclick = () => startLine(s.c, s.k, true, s.queue);
}
// Ученик пошёл иначе или попросил показать ход: рисуем нужный ход стрелкой и ждём его на доске.
function correct(m, played, other) {
  const s = les, prev = s.L[s.i - 1];
  slab({ cls: played && !other ? 'inaccuracy' : undefined, inv: !played || other, big: rich(C.fig(played || m.san)), label: !played ? $t('Сыграй этот ход') : other ? $t('Это ход из другого варианта') : $t('По плану другой ход'), text: `<p>${played ? $t('Сейчас играй ') + why1(s.c, m, ': ') : why1(s.c, m)}</p>` });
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
    slab({ cls: 'win', big: $t('Готово'), label: $t('Теперь сам, без подсказок'), text: `<p>${rich(C.fig(s.c.plan))}</p>` });
    a.innerHTML = $t('<button id="again">Ещё раз с подсказками</button><button class="pri" id="nx">Проверить себя</button>');
    $('#again').onclick = () => startLine(s.c, s.k, false, s.queue); $('#nx').onclick = () => startLine(s.c, s.k, true, s.queue);
  } else {
    const box = s.errs ? 0 : Math.min(5, was.box + 1);
    db.srs[key] = { box, due: Date.now() + (s.errs ? 6e5 : INTERVAL[box] * DAY) }; Today.mark('o'); Proof.log(db, ['opening']); jobLabel();
    const q = s.queue[0], nk = q ? q.k : nextLine(s.c), nc = q ? q.c : s.c;
    slab({ cls: s.errs ? undefined : 'win', big: s.errs ? $t('Почти') : $t('Выучено'), label: s.errs ? $t`Не сразу: ${plural(s.errs, $t('ход'), $t('хода'), $t('ходов'))}` : $t('Ни одной ошибки'), text: `<p>${s.errs ? $t('Пройди вариант ещё раз, пока он свежий в памяти.') : $t('Повторим через ') + plural(INTERVAL[box], $t('день'), $t('дня'), $t('дней')) + $t`. А пока можешь доиграть эту позицию с ${FOE}.`}</p>` });
    a.innerHTML = $t`<button id="prac">Доиграть с ${FOE}</button>${s.errs ? $t('<button class="pri" id="nx">Ещё раз</button>') : nk != null ? $t('<button class="pri" id="nx">Следующий вариант</button>') : $t('<button class="pri" id="nx">К дебюту</button>')}`;
    $('#prac').onclick = e => Play.practice(e.currentTarget, s.c, s.L.map(m => m.lan));
    if (Today.planned('o')) { if (s.errs) { $('#prac').id = 'pl'; $('#pl').textContent = $t('К плану'); $('#pl').onclick = () => go('today'); } else $('#nx').textContent = $t('К плану'); }
    $('#nx').onclick = () => s.errs ? startLine(s.c, s.k, true, s.queue) : Today.planned('o') ? go('today') : nk != null ? startLine(nc, nk, opState(nc, nk) !== 'new', s.queue.slice(1)) : $('#back').click();
  }
  $('#nx').focus({ focusVisible: false });
}

// ---------- запуск ----------
// Свернул приложение — часы на паузе; вернулся — снова идут.
document.addEventListener('visibilitychange', () => { if (!document.hidden) Play.resume(); else if (Play.hasClock()) Play.clockStop(); });
addEventListener('beforeunload', () => { if (Play.hasClock()) Play.clockStop(); });

function render() { ({ today: Today.renderToday, library: renderLibrary, play: Play.renderPlay, openings: renderOpenings, endings: Endings.renderEndings, review: renderReview, train: renderTrain, progress: Progress.renderProgress })[view](); }
function go(v) {
  view = v; stopLive(); Voice.stop(); Play.clockStop(); tr = run = les = opn = null; Endings.reset(); Today.clearFlow(); Rush.stop(); Shadow.stop(); Calc.stop(); Think.stop(); Traps.stop(); demoId++; $('.tip').style.display = 'none';
  if (byMouse) main.focus({ preventScroll: true });
  $('#more').classList.toggle('on', MORE.includes(v));
  document.querySelectorAll('#nav button[data-v]').forEach(b => { b.classList.toggle('on', b.dataset.v === v); if (b.dataset.v === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  main.scrollTop = 0; render(); jobLabel();
}
document.querySelectorAll('#nav button[data-v]').forEach(b => { b.insertAdjacentHTML('afterbegin', navIco(b.dataset.v)); b.onclick = () => go(b.dataset.v); });
$('#more').insertAdjacentHTML('afterbegin', navIco('more'));
$('#more').onclick = moreSheet;
// «Ещё» на телефоне: разделы, которым не хватило места внизу, настройки и тема.
function moreSheet() {
  const name = v => document.querySelector(`#nav [data-v=${v}]`).childNodes[1].textContent.trim();
  const due = { openings: $('#dueop').textContent, endings: $('#dueeg').textContent };
  const row = (k, text, n = '') => `<button data-k="${k}" class="${view === k ? 'on' : ''}">${navIco(k)}<span>${esc(text)}</span>${n ? `<i>${esc(n)}</i>` : ''}</button>`;
  const d = dialog(`<div class="more">${MORE.map(v => row(v, name(v), due[v])).join('')}${row('gear', $t('Настройки'))}${row('theme', themeNow() === 'black' ? $t('Светлая тема') : $t('Тёмная тема'))}</div>`);
  d.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
    const k = b.dataset.k; d.close();
    if (k === 'gear') settings(); else if (k === 'theme') $('#theme').click(); else go(k);
  });
}
Progress.init({ main, db: () => db, tac, go, score, plural, typical, slip, share, rich, esc, cs, hover, openGame, renderMist, DAY, toast });
Endings.init({ main, db: () => db, srsState, esc, plural, col, ico, cs, rich, makeBoard, setBoard, arrow, badgeShape, promoIfNeeded, slab, sleep, engine, mark: k => { Today.mark(k); if (k === 'e') Proof.log(db, ['endgame']); }, jobLabel, planned: k => Today.planned(k), go, openGame, INTERVAL, DAY, bumpDemo: () => ++demoId, getDemo: () => demoId });
Today.init({ main, db: () => db, courses: COURSES, endings: Endings.endings, dueEndings: Endings.dueEndings, egKey: Endings.egKey, egFen: Endings.egFen, goalText: Endings.goalText, lineMv, needed, duePuzzles, dueLines, opState, nextLine, weakest, srsState, tac, example, mini, plural, esc, rich, scoreBox, score, openGame, go, startTac, renderMist, startLine, startEnding: Endings.startEnding, shadow: Shadow, save, running: () => running, autoIds, syncBtn, bindSync, canSync, FOE });
Play.init({ main, db: () => db, courses: COURSES, lineMv, foeLevel, save, go, view: () => view, openGame, byId, makeBoard, setBoard, promoIfNeeded, slab, arrow, col, cs, esc, rich, sleep, toast, sound, engine, badReplies: () => new Set(R.holes().map(h => h.last).filter(Boolean)), FOE });
Shadow.init({ db: () => db, view: () => view, save, relang, mark: k => Today.mark(k), planned: k => Today.planned(k), log: th => Proof.log(db, th), go, openGame, makeBoard, setBoard, promoIfNeeded, slab, arrow, col, ico, cs, esc, rich, engine, sound, toast });
Rush.init({ db: () => db, view: () => view, rating: () => tac().r, save, mark: k => Today.mark(k), go, openBoard, makeBoard, setBoard, promoIfNeeded, slab, arrow, col, sleep, sound, ico, cs });
Calc.init({ main, db: () => db, view: () => view, rating: () => tac().r, go, makeBoard, setBoard, promoIfNeeded, slab, arrow, col, sleep, ico, cs, esc, rich, engine });
Think.init({ main, db: () => db, view: () => view, rating: () => tac().r, positions: () => puzzles(), go, save, makeBoard, setBoard, promoIfNeeded, slab, arrow, col, ico, cs, esc, rich, engine });
host.on('env', arg => {
  const [cores, pool] = String(arg).trim().split(/\s+/).map(Number);
  engine.start(cores, pool || 1);
});
// Программа для Windows считает план и репертуар кусками под заставкой, веб-версия работает как раньше.
async function warmUp() {
  await Today.preparePlan(() => sliced(DayPlan.weakestSteps(COURSES, db.games, score, (c, k) => opState(c, k) === 'new')));
  await sliced(DayPlan.replaySteps(Today.firstGames()));
}
function warmRepertoire() {
  warming = true;
  setTimeout(() => R.prepare().catch(e => console.error(e)).finally(() => { warming = false; jobLabel(); }));
}
host.on('data', async s => {
  const splash = BROWSER ? null : await import('./splash.js');
  try { await openData(s, splash); } finally { splash?.finish(); }
});
async function openData(s, splash) {
  try { db = { ...db, ...JSON.parse(s) }; } catch { toast($t('Файл данных повреждён, начинаю с пустой базы')); }
  for (const g of db.games) {
    if (!g.an && pendingAn.has(g.id)) { g.an = pendingAn.get(g.id); g._anSaved = true; }
  }
  pendingAn.clear();
  if (!db.ai) db.ai = { ...AiCoach.DEFAULT_AI };
  if (BROWSER && !db.pset && db.preset === 'normal') db.preset = 'phone'; // глубину сам не выбирал — в браузере быстрее
  if (!PRESETS[db.preset]) db.preset = 'normal';
  applyTheme(); maia.use(db.device); sound.on = db.sound; Voice.setOn(db.voice);
  await Promise.all([fetch('book.json').then(r => r.json()).then(b => { book = b; }), T.load()].map(p => p.catch(e => console.error(e))));
  const first = hasAcc() || db.games.some(g => g.an) ? 'today' : 'library';
  if (splash) {
    splash.note($t('Считаю план на сегодня'));
    if (first === 'today') await warmUp().catch(e => console.error(e)); // не вышло — экран посчитает план сам, как раньше
    warmRepertoire();
  }
  go(first); window.ready = true; lastPoll = Date.now(); performance.mark('ui-ready');
  if (db.ccNick) connect(db.ccNick, ccChanged);
  if (db.liNick) liConnect(db.liNick, ccChanged);
  if (Acc.clean(db.more).length) Acc.moreConnect(db.more, ccChanged);
  autoResume(); backfill();
}
host.send('lang ' + LANG);
host.send('hello');
