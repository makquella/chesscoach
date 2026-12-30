// «Думай кандидатами»: перед ходом отмечаешь ходы, которые стоит рассмотреть, потом выбираешь один.
// Тренер сравнивает с движком и копит статистику: видишь ли ты лучший ход среди кандидатов
// и какие ходы (шахи, взятия, отступления, тихие) чаще всего даже не рассматриваешь.
import { Chess } from './lib/chess.js';
import * as C from './core.js';
import * as T from './tactics.js';
import { $t, isEn } from './i18n.js';

export const MAX_CANDS = 3;
export const NEAR = 5; // ход не хуже лучшего на столько процентов шансов считается равноценным

// Что это за ход: так проще увидеть, какие ходы ты пропускаешь.
export const KIND = { check: $t('шахи'), capture: $t('взятия'), retreat: $t('отступления'), quiet: $t('тихие ходы') };
export function moveKind(fen, uci) {
  let m; try { m = new Chess(fen).move(C.uciMove(uci)); } catch { return null; }
  if (m.san.includes('+') || m.san.includes('#')) return 'check';
  if (m.captured) return 'capture';
  const back = m.color === 'w' ? m.to[1] < m.from[1] : m.to[1] > m.from[1];
  if (back && m.piece !== 'p' && m.piece !== 'k') return 'retreat';
  return 'quiet';
}

// cands: [{ uci, win }] — шансы после каждого кандидата для того, кто ходит; best — шансы после лучшего хода движка.
export function judge(cands, bestWin, chosen) {
  const good = c => c.win >= bestWin - NEAR;
  const sawBest = cands.some(good), pick = cands.find(c => c.uci === chosen);
  const choseBest = !!pick && good(pick);
  return { sawBest, choseBest, evalError: sawBest && !choseBest, loss: pick ? Math.max(0, Math.round(bestWin - pick.win)) : null };
}

export const fresh = () => ({ n: 0, saw: 0, chose: 0, cands: 0, missed: {}, seen: {} });
// Записать позицию в статистику. bestKind — тип лучшего хода движка.
export function record(st, res, bestKind, nCands) {
  st.n++; st.cands += nCands;
  if (res.sawBest) st.saw++;
  if (res.choseBest) st.chose++;
  if (bestKind) { st.seen[bestKind] = (st.seen[bestKind] || 0) + 1; if (!res.sawBest) st.missed[bestKind] = (st.missed[bestKind] || 0) + 1; }
  return st;
}

// Вывод по статистике: что ты чаще всего не рассматриваешь. null, пока позиций мало.
export function summary(st) {
  if (!st || st.n < 5) return null;
  const pct = x => Math.round(100 * x / st.n);
  let worst = null;
  for (const [k, n] of Object.entries(st.seen)) {
    if (n < 3) continue;
    const miss = (st.missed[k] || 0) / n;
    if (!worst || miss > worst.miss) worst = { kind: k, miss, n };
  }
  const head = $t`Лучший ход был среди твоих кандидатов в ${pct(st.saw)}% позиций, сыгран — в ${pct(st.chose)}%.`;
  const evalErr = st.saw - st.chose;
  const tail = worst && worst.miss >= .4 ? $t` Чаще всего ты даже не рассматриваешь ${KIND[worst.kind]}: пропущено ${Math.round(100 * worst.miss)}%.`
    : evalErr >= Math.max(2, st.n / 4) ? $t(' Кандидаты ты находишь, но часто выбираешь не тот: досчитывай каждый до конца.') : '';
  return { text: head + tail, saw: pct(st.saw), chose: pct(st.chose), worst };
}

// ---------- экран ----------
let D = null, S = null;
export function init(deps) { D = deps; }
export function stop() { S = null; }
const $ = s => D.main.querySelector(s);
const live = s => S === s && D.view() === 'train';
const rnd = a => a[Math.floor(Math.random() * a.length)];

// Позиция: своя ошибка из партий (чаще) или задача на тактику после хода соперника.
function nextPos() {
  const own = D.positions();
  if (own.length && Math.random() < .7) { const p = rnd(own); return { fen: C.replay(p.g)[p.i].before, from: $t('Позиция из твоей партии') }; }
  const list = T.all(), aim = D.rating(), near = list.filter(p => Math.abs(p.r - aim) < 250);
  const p = rnd(near.length ? near : list);
  if (!p) return null;
  const ch = new Chess(p.fen); ch.move(C.uciMove(p.mv[0]));
  return { fen: ch.fen(), from: $t('Задача на тактику') };
}

export async function open() {
  stop();
  if (!T.all().length) await T.load();
  const s = S = { stage: 'cands', fen: '', me: 'w', cands: [], lines: null };
  D.main.scrollTop = 0;
  D.main.innerHTML = $t`<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${D.ico('prev')}Тактика</button><span class="sp"></span><span>Думай кандидатами</span></div>
  <div class="slab tall" id="coach" aria-live="polite"></div><div class="task" id="task"></div><div class="acts" id="acts"></div></section></div>`;
  $('#back').onclick = () => { stop(); D.go('train'); };
  s.cg = D.makeBoard($('#board'), (a, b) => onMove(s, a, b));
  next(s);
}

function next(s) {
  if (!live(s)) return;
  const p = nextPos();
  if (!p) return D.slab({ big: '…', label: $t('Нет позиций'), text: $t('<p>Разбери свою партию или открой задачи на тактику.</p>') });
  Object.assign(s, { stage: 'cands', fen: p.fen, from: p.from, me: p.fen.split(' ')[1], cands: [], lines: null });
  // Движок считает, пока ты думаешь.
  s.calc = D.engine.search({ pos: 'fen ' + s.fen, turn: s.me, movetime: 900, multipv: 3, live: true }).promise;
  draw(s);
}

function draw(s) {
  const { rich, slab, setBoard, arrow, col, cs } = D;
  setBoard(s.cg, s.fen, { orient: col(s.me), movable: s.stage === 'cands', shapes: s.cands.map(c => arrow(c.uci, 'live')) });
  $('#task').innerHTML = $t`<div class="row"><b>${cs(s.me)} Ход ${s.me === 'w' ? $t('белых') : $t('чёрных')}</b><span class="sp"></span><span class="mut">${s.from}</span></div>
  <p class="mut">${s.cands.length ? $t('Кандидаты: ') + s.cands.map(c => rich(C.fig(c.san))).join(', ') : $t('Пока ни одного кандидата.')}</p>`;
  if (s.stage === 'cands') {
    slab({ inv: true, big: `${s.cands.length}/${MAX_CANDS}`, label: $t('Найди ходы-кандидаты'), text: $t`<p>Сделай на доске до ${MAX_CANDS} ходов, которые стоит рассмотреть: шахи, взятия, угрозы, отступления. Фигура вернётся на место.</p>` });
    $('#acts').innerHTML = $t`<button id="tclr" ${s.cands.length ? '' : 'disabled'}>Стереть</button><button class="pri" id="tok" ${s.cands.length ? '' : 'disabled'}>Выбрать из них</button>`;
    $('#tclr').onclick = () => { s.cands = []; draw(s); };
    $('#tok').onclick = () => { s.stage = 'pick'; draw(s); };
  } else if (s.stage === 'pick') {
    slab({ inv: true, big: '?', label: $t('Какой сыграешь?'), text: $t('<p>Досчитай каждый кандидат и выбери один.</p>') });
    $('#acts').innerHTML = s.cands.map((c, k) => `<button data-c="${k}">${rich(C.fig(c.san))}</button>`).join('');
    D.main.querySelectorAll('[data-c]').forEach(b => b.onclick = () => finish(s, s.cands[+b.dataset.c].uci));
  }
}

async function onMove(s, from, to) {
  if (!live(s) || s.stage !== 'cands') return;
  const u = await D.promoIfNeeded(s.fen, from, to);
  if (!live(s)) return;
  if (u && !s.cands.some(c => c.uci === u.lan) && s.cands.length < MAX_CANDS) s.cands.push({ uci: u.lan, san: u.san });
  draw(s);
}

// Шансы после хода для того, кто ходит.
async function winAfter(fen, uci, me) {
  const ch = new Chess(fen); ch.move(C.uciMove(uci));
  const t = C.terminal(ch);
  if (t) return C.winFor(t, me);
  const r = await D.engine.search({ pos: 'fen ' + ch.fen(), turn: ch.turn(), movetime: 300, multipv: 1, live: true }).promise;
  return r?.[0] ? C.winFor(r[0], me) : null;
}

async function finish(s, chosen) {
  const { rich, slab, setBoard, arrow, col } = D;
  s.stage = 'done';
  slab({ big: '…', label: $t('Проверяю кандидатов') });
  $('#acts').innerHTML = '';
  const lines = await s.calc;
  if (!live(s)) return;
  const best = lines?.[0]?.pv?.[0];
  if (!best) return next(s);
  const bestWin = C.winFor(lines[0], s.me);
  for (const c of s.cands) {
    const l = lines.find(x => x.pv?.[0] === c.uci);
    c.win = l ? C.winFor(l, s.me) : await winAfter(s.fen, c.uci, s.me);
    if (!live(s)) return;
    if (c.win == null) c.win = 0;
  }
  const res = judge(s.cands, bestWin, chosen), kind = moveKind(s.fen, best);
  const db = D.db(); db.think = record(db.think || fresh(), res, kind, s.cands.length); D.save();
  const bestSan = C.fig(new Chess(s.fen).move(C.uciMove(best)).san), sum = summary(db.think);
  const head = res.choseBest ? $t('Отлично') : res.sawBest ? $t('Видел, но не выбрал') : $t('Не рассмотрел');
  const why = res.choseBest ? $t('Лучший ход был среди кандидатов, и ты его выбрал.')
    : res.sawBest ? $t`Лучший ход ${rich(bestSan)} был в твоём списке, но ты выбрал другой и теряешь ${res.loss}% шансов.`
    : $t`Лучший ход ${rich(bestSan)} (${KIND[kind]}) ты даже не рассматривал. Выбранный ход теряет ${res.loss}% шансов.`;
  slab({ cls: res.choseBest ? 'best' : res.sawBest ? 'inaccuracy' : 'mistake', big: head, label: isEn ? `${db.think.n} ${db.think.n === 1 ? 'position' : 'positions'} done` : `${db.think.n} ${db.think.n % 10 === 1 && db.think.n % 100 !== 11 ? 'позиция' : 'позиций'} пройдено`,
    text: $t`<p>${why}</p><p class="mut">${s.cands.map(c => `${rich(C.fig(c.san))} ${Math.round(c.win)}%`).join(' · ')} · лучший ${rich(bestSan)} ${Math.round(bestWin)}%</p>${sum ? `<p class="tipx">${sum.text}</p>` : ''}` });
  setBoard(s.cg, s.fen, { orient: col(s.me), movable: false, shapes: [...s.cands.map(c => arrow(c.uci, 'live')), arrow(best, 'best')] });
  $('#acts').innerHTML = $t('<button class="pri" id="tnx">Следующая позиция</button>');
  $('#tnx').onclick = () => next(s);
}
