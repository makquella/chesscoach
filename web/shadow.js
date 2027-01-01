// «Дуэль с тенью»: каждый день пять позиций из твоих старых партий. Ты ходишь заново, а тень — ты тогдашний —
// отвечает ходом, который был в партии. Кто сыграл точнее, решает Stockfish по сохранённому разбору.
// Тени идут поколениями по месяцам: обыграй тень месяца три раза, и придёт тень посвежее, вплоть до тебя
// этого месяца. Проигранные раунды возвращаются реваншем на следующий день.
import { Chess } from './lib/chess.js';
import * as C from './core.js';
import { dayKey } from './chesscom.js';
import { playedAt } from './proof.js';
import { $t, plural, LOC } from './i18n.js';

export const ROUNDS = 5;           // раундов в дуэли
export const WINS_TO_ADVANCE = 3;  // столько побед над тенью месяца, и приходит следующая
export const EDGE = 3;             // на сколько процентов шансов нужно сыграть точнее, чтобы взять раунд
export const MIN_POOL = 6;         // ошибок в месяце, чтобы у него была своя тень
export const REST_DAYS = 21;       // позиция не повторяется раньше, разве что реваншем
export const MAX_REMATCH = 2;

// ---------- позиции ----------
// Позиции тени: ход героя, где разбор уверен, что выбор был. err — тогда ход стоил шансов,
// held — тогда ты нашёл единственный сильный ход, и его надо повторить.
export function pool(games) {
  const out = [];
  for (const g of games || []) {
    if (!g?.an?.notes || !g.an.ev || !g.hero || !g.moves?.length) continue;
    const t = playedAt(g); if (!t) continue;
    const month = dayKey(new Date(t)).slice(0, 7), black = String(g.start).split(' ')[1] === 'b';
    g.an.notes.forEach((n, i) => {
      const color = (i % 2 === 0) !== black ? 'w' : 'b';
      if (color !== g.hero || !n || n.cls === 'book' || n.cls === 'forced') return;
      const ev = g.an.ev[i], top = ev?.lines?.[0];
      if (!top?.pv?.length || !g.moves[i]) return;
      const wa = C.winFor(ev, color);
      if (wa < 12 || wa > 92) return; // партия уже решена: сравнивать нечего
      const second = ev.lines[1], gap = second ? wa - C.winFor(second, color) : 0;
      const kind = n.loss >= 5 ? 'err' : n.loss < 2 && gap >= 12 && top.pv[0] === g.moves[i] ? 'held' : null;
      if (kind) out.push({ key: g.id + ':' + i, g, i, n, month, kind, loss: n.loss || 0, theme: n.theme || null, t });
    });
  }
  return out;
}

// Поколения теней: месяцы по порядку, в которых хватает ошибок.
export function gens(P) {
  const n = {};
  for (const p of P) if (p.kind === 'err') n[p.month] = (n[p.month] || 0) + 1;
  const ms = Object.keys(n).filter(m => n[m] >= MIN_POOL).sort();
  if (ms.length) return ms;
  const any = Object.keys(n).sort();
  return P.filter(p => p.kind === 'err').length >= ROUNDS ? [any.at(-1)] : [];
}
export const ready = P => gens(P).length > 0;

export const state = db => {
  const s = db.shadow ||= {};
  s.beat ||= {}; s.days ||= {}; s.rematch ||= [];
  return s;
};
// Текущая тень: сохранённая, а если её месяца больше нет — ближайшая к нему, иначе самая ранняя.
export function current(s, G) {
  if (!G.length) return null;
  if (G.includes(s.gen)) return s.gen;
  return (s.gen && G.find(m => m >= s.gen)) || G[0];
}
export const nextGen = (G, gen) => G[G.indexOf(gen) + 1] || null;

// Детерминированный случай от строки: одна и та же дуэль на весь день.
export function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

// Ключи позиций, сыгранных за последние REST_DAYS дней.
function recent(s, day) {
  const lim = Date.parse(day.replace(/\./g, '-')) - REST_DAYS * 864e5, out = new Set();
  for (const [d, x] of Object.entries(s.days)) if (Date.parse(d.replace(/\./g, '-')) >= lim) for (const k of x.keys || []) out.add(k);
  return out;
}

// Пять позиций дуэли: сначала реванши, потом ошибки тени этого месяца (одна позиция — «удержи свой лучший ход»).
export function pick(P, gen, s, day) {
  const r = rng(day + gen), by = new Map(P.map(p => [p.key, p])), used = recent(s, day), keys = [];
  for (const k of s.rematch) if (by.has(k) && keys.length < MAX_REMATCH && !keys.includes(k)) keys.push(k);
  const fresh = p => !keys.includes(p.key) && !used.has(p.key);
  const weigh = p => Math.min(p.loss, 40) / 40 + r();
  const take = (list, n) => { for (const p of list.map(p => [weigh(p), p]).sort((a, b) => b[0] - a[0]).map(x => x[1])) { if (keys.length >= n) break; if (!keys.includes(p.key)) keys.push(p.key); } };
  const mine = P.filter(p => p.month === gen && fresh(p));
  const held = mine.filter(p => p.kind === 'held');
  take(mine.filter(p => p.kind === 'err'), ROUNDS - (held.length ? 1 : 0));
  take(held, ROUNDS);
  // Месяц исчерпан: добираем из соседних, сначала старых.
  if (keys.length < ROUNDS) take(P.filter(p => p.kind === 'err' && fresh(p) && p.month <= gen), ROUNDS);
  if (keys.length < ROUNDS) take(P.filter(p => p.kind === 'err' && !keys.includes(p.key)), ROUNDS);
  // Порядок раундов перемешан, но реванш идёт первым: так он заметнее.
  const head = keys.filter(k => s.rematch.includes(k)), tail = keys.filter(k => !head.includes(k));
  for (let i = tail.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [tail[i], tail[j]] = [tail[j], tail[i]]; }
  return [...head, ...tail];
}

// ---------- судейство ----------
// Раунд: 'w' — ты точнее тени, 'l' — тень точнее, 'd' — ничья.
export function judge(lossThen, lossNow) {
  if (lossThen < 2 && lossNow < 2) return 'd';
  const d = lossThen - lossNow;
  return d >= EDGE ? 'w' : d <= -EDGE ? 'l' : 'd';
}
export const PTS = { w: 1, d: 0.5, l: 0 };
export function score(r) {
  let me = 0, sh = 0;
  for (const x of r || []) { me += PTS[x] ?? 0; sh += 1 - (PTS[x] ?? 1); }
  return { me, sh };
}
export const half = v => (Math.floor(v) || (v % 1 ? '' : '0')) + (v % 1 ? '½' : '');
export const outcome = r => { const { me, sh } = score(r); return me > sh ? 'w' : me < sh ? 'l' : 'd'; };

// Потеря шансов от хода сейчас: из сохранённого разбора, если ход в нём есть, иначе по свежей оценке.
export function storedLoss(p, uci) {
  const ev = p.g.an.ev[p.i], me = p.g.hero;
  if (uci === p.g.moves[p.i]) return p.loss;
  const wa = C.winFor(ev, me), line = ev.lines?.find(l => l.pv[0] === uci);
  if (ev.lines?.[0]?.pv[0] === uci) return 0;
  return line ? Math.max(0, +(wa - C.winFor(line, me)).toFixed(1)) : null;
}
export const lossFrom = (p, evAfter) => Math.max(0, +(C.winFor(p.g.an.ev[p.i], p.g.hero) - C.winFor(evAfter, p.g.hero)).toFixed(1));

// Дуэль закончена: победа приближает следующую тень, проигранные раунды уходят в реванш.
export function settle(s, day, G) {
  const d = s.days[day]; if (!d || d.done) return null;
  d.done = true;
  const res = outcome(d.r), gen = d.gen;
  const lost = d.keys.filter((k, i) => d.r[i] === 'l'), won = new Set(d.keys.filter((k, i) => d.r[i] !== 'l'));
  s.rematch = [...lost, ...s.rematch.filter(k => !won.has(k) && !lost.includes(k))].slice(0, 6);
  let advanced = null;
  if (res === 'w') {
    s.beat[gen] = (s.beat[gen] || 0) + 1;
    const nx = nextGen(G, gen);
    if (s.beat[gen] >= WINS_TO_ADVANCE && nx) { s.gen = nx; advanced = { from: gen, to: nx }; }
  }
  return { res, advanced };
}

// ---------- календарь ----------
const prevDay = (day, n = 1) => { const [y, m, d] = day.split('.').map(Number); return dayKey(new Date(y, m - 1, d - n, 12)); };
const finished = (s, d) => !!s.days[d]?.done;
// Сколько дней подряд ты выходил на дуэль; сегодняшняя не обрывает серию, пока день не кончился.
export function streak(s, day) {
  let n = 0, d = finished(s, day) ? day : prevDay(day);
  while (finished(s, d)) { n++; d = prevDay(d); }
  return n;
}
// Клетки месяца для карточки: res — итог дня, если дуэль сыграна.
export function month(s, ym) {
  const [y, m] = ym.split('.').map(Number), len = new Date(y, m, 0).getDate(), lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = [];
  let w = 0, d = 0, l = 0, me = 0, sh = 0;
  for (let i = 1; i <= len; i++) {
    const k = `${ym}.${String(i).padStart(2, '0')}`, x = s.days[k];
    const res = x?.done ? outcome(x.r) : null;
    if (res) { ({ w: () => w++, d: () => d++, l: () => l++ })[res](); const sc = score(x.r); me += sc.me; sh += sc.sh; }
    days.push({ day: i, key: k, res, sc: x?.done ? score(x.r) : null });
  }
  return { lead, days, w, d, l, me, sh };
}

// ---------- тексты ----------
// «тень ноября»: месяц в родительном падеже берём у самой локали.
export function monthGen(ym, now = new Date()) {
  const [y, m] = ym.split('.').map(Number), dt = new Date(y, m - 1, 1);
  const g = dt.toLocaleString(LOC, { day: 'numeric', month: 'long' }).replace(/\d+/g, '').trim();
  return y === now.getFullYear() ? g : `${g} ${y}`;
}
const lc = s => s && s[0].toLowerCase() + s.slice(1);
export const name = (ym, now) => ym ? $t`Тень ${monthGen(ym, now)}` : $t('Тень');
// Слабое место тени: самая частая тема её ошибок.
export function weakness(P, gen) {
  const n = {};
  for (const p of P) if (p.month === gen && p.kind === 'err' && p.theme && C.THEMES[p.theme]) n[p.theme] = (n[p.theme] || 0) + 1;
  const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return top ? C.THEMES[top[0]].name : '';
}
// Точность героя в партиях месяца.
export function accuracy(games, gen) {
  const a = (games || []).filter(g => g.an?.acc && g.hero && g.an.acc[g.hero] != null && dayKey(new Date(playedAt(g))).slice(0, 7) === gen).map(g => g.an.acc[g.hero]);
  return a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
}
const MARK = { w: '●', d: '◐', l: '○' };
export const marks = r => (r || []).map(x => MARK[x]).join('');
export function shareText(s, day, now) {
  const d = s.days[day]; if (!d) return '';
  const sc = score(d.r), st = streak(s, day);
  return [`Chess Coach · ${$t('Дуэль с тенью')} · ${day.split('.').reverse().join('.')}`,
    $t`Я ${half(sc.me)} : ${half(sc.sh)} ${lc(name(d.gen, now))}`,
    marks(d.r) + (st > 1 ? $t` · ${plural(st, $t('день'), $t('дня'), $t('дней'))} подряд` : '')].join('\n');
}

// ---------- экран ----------
let D = null; // помощники из app.js
let S = null; // идущая дуэль
export function init(deps) { D = deps; }
const $ = s => document.querySelector(s), main = () => $('#main');
const live = x => S === x && D.view() === 'train';
const today = () => dayKey(new Date());
export function stop() { S = null; }

// Что нужно экрану «Сегодня»: есть ли дуэль, сколько раундов сыграно, позиция для превью и подпись.
export function plan() {
  const db = D.db(), P = pool(db.games), G = gens(P);
  if (!G.length) return null;
  const s = state(db), gen = current(s, G), day = today(), d = s.days[day];
  const keys = d?.keys || pick(P, gen, s, day), first = P.find(p => p.key === keys[0]);
  const played = d?.r?.length || 0, nx = nextGen(G, gen), beat = s.beat[gen] || 0;
  const sub = d?.done ? $t`Сегодня ${half(score(d.r).me)} : ${half(score(d.r).sh)}. Новая дуэль завтра.`
    : (s.rematch.length && keys.some(k => s.rematch.includes(k)) ? $t('Реванш за вчерашний раунд, потом новые позиции. ') : '')
      + (nx ? $t`${name(gen)}: ещё ${plural(WINS_TO_ADVANCE - beat, $t('победа'), $t('победы'), $t('побед'))}, и придёт ${lc(name(nx))}.` : $t`${name(gen)}: это ты совсем недавно. Обыграй себя.`);
  return { rounds: keys.length, played, done: !!d?.done, sub, fen: first ? C.replay(first.g)[first.i].before : null, side: first?.g.hero };
}

export function start() {
  const db = D.db(), P = pool(db.games), G = gens(P), s = state(db), day = today();
  main().scrollTop = 0;
  if (!G.length) {
    main().innerHTML = $t`<div class="blank"><h1>Тени пока нет</h1><p class="mut">Тень собирается из твоих разобранных партий: нужно хотя бы ${plural(ROUNDS, $t('ошибка'), $t('ошибки'), $t('ошибок'))} в своих ходах. Разбери несколько партий, и тень появится.</p><button class="btn pri" id="tolib">К партиям</button></div>`;
    $('#tolib').onclick = () => D.go('library'); return;
  }
  const gen = current(s, G);
  if (!s.days[day]) { s.days[day] = { gen, keys: pick(P, gen, s, day), r: [], mv: [] }; D.save(); }
  const d = s.days[day], by = new Map(P.map(p => [p.key, p]));
  // Позиции, которых больше нет (партию удалили), из дуэли выпадают.
  const ps = d.keys.map(k => by.get(k));
  if (ps.some(p => !p) && !d.r.length) { d.keys = d.keys.filter(k => by.has(k)); D.save(); }
  if (d.done || d.r.length >= d.keys.length) return summary(d, P, G);
  const x = S = { d, P, G, by, gen: d.gen, idx: d.r.length, busy: false };
  main().innerHTML = $t`<div class="play nobar shd"><div class="board" id="board"></div>
  <section class="side"><div class="pl"><button id="back" class="bk">${D.ico('prev')}Сегодня</button><span class="sp"></span><span>${name(d.gen)}</span></div>
  <div class="shd-sc" id="shsc"></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task" id="shtask"></div>
  <div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => D.go('today');
  x.cg = D.makeBoard($('#board'), (from, to) => move(x, from, to));
  round(x);
}

function drawScore(x) {
  const r = x.d.r, sc = score(r), n = x.d.keys.length;
  $('#shsc').innerHTML = $t`<span class="me"><small>Ты</small><b class="num">${half(sc.me)}</b></span><span class="rd" role="img" aria-label="Раунд ${Math.min(r.length + 1, n)} из ${n}">${x.d.keys.map((k, i) => `<i class="${r[i] || (i === r.length ? 'now' : '')}"></i>`).join('')}</span><span class="sh"><b class="num">${half(sc.sh)}</b><small>${name(x.d.gen)}</small></span>`;
}

function round(x) {
  if (!live(x)) return;
  const p = x.by.get(x.d.keys[x.idx]);
  if (!p) { x.d.r.push('d'); x.d.mv.push(''); x.idx++; D.save(); return x.idx >= x.d.keys.length ? end(x) : round(x); }
  D.relang?.(p.g); x.p = p; x.m = C.replay(p.g)[p.i]; x.busy = false;
  const re = D.db().shadow.rematch.includes(p.key), dt = p.g.date ? p.g.date.split('.').reverse().join('.') : '';
  drawScore(x);
  $('#shtask').innerHTML = $t`<div class="row"><b>${D.cs(p.g.hero)} Ход ${p.g.hero === 'w' ? $t('белых') : $t('чёрных')}</b><span class="mut">${D.esc(p.g.white)} – ${D.esc(p.g.black)}${dt ? ', ' + dt : ''}, ${x.m.before.split(' ')[5]}-й ход</span></div>`;
  D.setBoard(x.cg, x.m.before, { last: C.replay(p.g)[p.i - 1]?.lan, orient: D.col(p.g.hero) });
  D.slab({ inv: true, big: re ? $t('Реванш') : $t`Раунд ${x.idx + 1}`, label: re ? $t('Вчера тень была точнее здесь') : $t('Тень уже сходила'), text: $t`<p>${re ? $t('Та же позиция, что вчера. Тень ответит тем же ходом из партии.') : $t`Это позиция из твоей партии. Тогда ты сделал здесь ход, и он спрятан до твоего. Сыграй точнее себя тогдашнего.`}</p>` });
  $('#acts').innerHTML = '';
}

async function move(x, from, to) {
  if (!live(x) || x.busy) return;
  const p = x.p, u = await D.promoIfNeeded(x.m.before, from, to);
  if (!live(x) || x.p !== p || x.busy) return;
  if (!u) return D.setBoard(x.cg, x.m.before, { orient: D.col(p.g.hero) });
  x.busy = true;
  D.setBoard(x.cg, u.after, { last: u.lan, orient: D.col(p.g.hero), movable: false });
  let loss = storedLoss(p, u.lan);
  if (loss == null) {
    D.slab({ big: D.rich(C.fig(u.san)), label: $t('Stockfish судит') });
    const ch = new Chess(u.after);
    let ev = C.terminal(ch);
    if (!ev) { const r = await D.engine.search({ pos: 'fen ' + u.after, turn: ch.turn(), movetime: 1200, live: true, multipv: 1 }).promise; if (!live(x) || x.p !== p) return; ev = r?.[0]; }
    if (!ev) { x.busy = false; return D.setBoard(x.cg, x.m.before, { orient: D.col(p.g.hero) }); }
    loss = lossFrom(p, ev);
  }
  reveal(x, u, loss);
}

function reveal(x, u, loss) {
  const p = x.p, m = x.m, res = judge(p.loss, loss), best = p.g.an.ev[p.i].lines[0].pv[0];
  x.d.r.push(res); x.d.mv.push(u.lan); x.idx++;
  if (p.theme) D.log([p.theme]);
  D.mark('s'); D.save(); D.sound?.play(res === 'l' ? 'low' : 'move');
  const shapes = [D.arrow(m.lan, 'shadow'), D.arrow(u.lan, 'live')];
  if (best !== u.lan && best !== m.lan) shapes.push(D.arrow(best, 'best'));
  D.setBoard(x.cg, m.before, { orient: D.col(p.g.hero), movable: false, shapes });
  drawScore(x);
  const bestSan = C.fig(new Chess(m.before).move(C.uciMove(best)).san), pct = v => v < 1 ? $t('без потерь') : $t`минус ${Math.round(v)}%`;
  const big = { w: $t('Раунд твой'), d: $t('Ничья'), l: $t('Раунд тени') }[res];
  const label = res === 'w' ? $t('Ты сыграл точнее себя тогдашнего') : res === 'd' ? (p.kind === 'held' && loss < 2 ? $t('Ты снова нашёл свой лучший ход') : $t('Оба хода почти равны')) : $t('Тогда ты играл здесь сильнее');
  const said = String(p.n.text || '');
  D.slab({ say: true, cls: res === 'w' ? 'win' : res === 'l' ? 'mistake' : undefined, inv: res === 'd', big, label,
    text: $t`<div class="shd-mv"><p><b>Ты:</b> ${D.rich(C.fig(u.san))}, ${pct(loss)}</p><p><b>Тень:</b> ${D.rich(C.fig(m.san))}, ${pct(p.loss)}</p>${best !== u.lan && best !== m.lan ? $t`<p><b>Stockfish:</b> ${D.rich(bestSan)}</p>` : ''}</div>${p.kind === 'err' && said ? `<p class="tipx">${D.rich(C.fig($t`О ходе тени ${m.san}: ${said[0].toLowerCase() + said.slice(1)}`))}</p>` : ''}` });
  const last = x.idx >= x.d.keys.length;
  $('#acts').innerHTML = $t`<button id="og">Открыть партию</button><button class="pri" id="nx">${last ? $t('Итоги дуэли') : $t('Следующий раунд')}</button>`;
  $('#og').onclick = () => D.openGame(p.g, p.i + 1);
  $('#nx').onclick = () => last ? end(x) : round(x); $('#nx').focus({ focusVisible: false });
}

function end(x) {
  const db = D.db(), s = state(db), day = Object.keys(s.days).find(k => s.days[k] === x.d) || today();
  const done = settle(s, day, x.G); D.save();
  if (done) D.sound?.play('end');
  summary(x.d, x.P, x.G, done);
}

// Итоги дня: счёт, что дальше с тенью и карточка месяца.
function summary(d, P, G, done) {
  S = null;
  const db = D.db(), s = state(db), day = today(), sc = score(d.r), res = outcome(d.r), gen = d.gen, nx = nextGen(G, s.gen === gen ? gen : s.gen);
  const adv = done?.advanced, beat = s.beat[gen] || 0, st = streak(s, day), acc = accuracy(db.games, gen), weak = weakness(P, gen), lost = d.r.filter(x => x === 'l').length;
  const head = res === 'w' ? $t`Победа над тенью ${monthGen(gen)}` : res === 'l' ? $t('Сегодня тень сильнее') : $t('Ничья с тенью');
  const nextLine = adv ? $t`Тень ${monthGen(adv.from)} повержена. Завтра тебя ждёт ${lc(name(adv.to))}: ты из более свежих партий.`
    : nx && s.gen === gen ? $t`До следующей тени: ${plural(Math.max(0, WINS_TO_ADVANCE - beat), $t('победа'), $t('победы'), $t('побед'))}.` : !nx ? $t('Это самая свежая тень: она растёт вместе с новыми партиями.') : '';
  main().scrollTop = 0;
  main().innerHTML = $t`<div class="egs shd-end"><div class="oph"><div><h1>Дуэль с тенью</h1><p>${head}. ${nextLine}</p></div><div class="row"><button class="btn" id="shcp">Скопировать итог</button><button class="btn pri" id="shgo">${D.planned('s') ? $t('К плану') : $t('Сыграть партию')}</button></div></div>
  <section class="duo"><div><b class="huge num">${half(sc.me)} : ${half(sc.sh)}</b><h3>${marks(d.r)}</h3><p class="mut">${lost ? $t`Завтра реванш: ${plural(lost, $t('позиция'), $t('позиции'), $t('позиций'))}, где тень была точнее.` : $t('Ни одного проигранного раунда.')}</p></div>
  <div><b class="huge num">${st}</b><h3>${$t('Серия дуэлей')}</h3><p class="mut">${[acc != null ? $t`Точность тени в партиях: ${acc}%.` : '', weak ? $t`Её слабое место: ${weak.toLowerCase()}.` : ''].filter(Boolean).join(' ')}</p></div></section>
  <section><h2>${$t('Карточка месяца')}</h2>${card(s, day.slice(0, 7))}</section></div>`;
  $('#shgo').onclick = () => D.planned('s') ? D.go('today') : D.go('play');
  $('#shcp').onclick = async () => { const t = shareText(s, day); try { await navigator.clipboard.writeText(t); D.toast($t('Итог скопирован')); } catch { D.toast(t); } };
}

// Карточка месяца: дни с итогами дуэлей и счёт против себя за месяц.
export function card(s, ym) {
  const M = month(s, ym), [y, m] = ym.split('.').map(Number), title = new Date(y, m - 1, 1).toLocaleString(LOC, { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
  const days = [$t('пн'), $t('вт'), $t('ср'), $t('чт'), $t('пт'), $t('сб'), $t('вс')], now = today();
  const tip = x => x.res ? `${x.key.split('.').reverse().join('.')}: ${half(x.sc.me)} : ${half(x.sc.sh)}` : x.key.split('.').reverse().join('.');
  return $t`<div class="shd-card"><div class="row"><b>${title}</b><span class="sp"></span><span class="num">${half(M.me)} : ${half(M.sh)}</span></div><div class="shd-cal" role="img" aria-label="Дуэли за месяц: побед ${M.w}, ничьих ${M.d}, поражений ${M.l}">${days.map(x => `<span>${x}</span>`).join('')}${'<i class="no"></i>'.repeat(M.lead)}${M.days.map(x => `<i class="${x.res || ''}${x.key === now ? ' td' : ''}${x.key > now ? ' fut' : ''}" title="${tip(x)}"><em>${x.day}</em></i>`).join('')}</div><p class="mut">${$t`Побед ${M.w}, ничьих ${M.d}, поражений ${M.l}`}</p></div>`;
}
// Короткая карточка для экрана «Сегодня».
export function aside() {
  const db = D.db(), P = pool(db.games), G = gens(P);
  if (!G.length) return '';
  const s = state(db), gen = current(s, G), st = streak(s, today());
  return $t`<div class="shd-side"><h2>${name(gen)}</h2><p class="mut">${st ? $t`Серия дуэлей: ${plural(st, $t('день'), $t('дня'), $t('дней'))}.` : $t('Каждый день пять позиций из твоих партий против тебя тогдашнего.')}</p>${card(s, today().slice(0, 7))}</div>`;
}
