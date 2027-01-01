// «Мой репертуар»: дерево дебютов из своих партий и позиции, где в дебюте уходят очки.
import { Chess } from './lib/chess.js';
import * as C from './core.js';
import { sliced, drain } from './idle.js';
import { $t, isEn, isUk } from './i18n.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const TREE = 12;   // сколько полуходов в дереве
const OPEN = 30;   // дальше этого полухода дыры уже не дебютные
const LOSS = 5;    // от такой потери ход вне теории считается дырой
const PTS = { d: .5, 1: 1, 0: 0 };

const pts = g => g.result === '1/2-1/2' ? 'd' : g.result === '*' ? null : (g.result === '1-0') === (g.hero === 'w') ? '1' : '0';
const own = g => !!(g.an && g.hero && g.an.notes?.length && g.an.ev?.length && C.epd(g.start) === START);

// Дерево ходов по цвету и дыры. Чистая функция: на входе партии, на выходе { tree, holes }.
export const build = games => drain(steps(games));
// Тот же расчёт по шагам: после каждой партии его можно прервать.
export function* steps(games) {
  const tree = { w: node(), b: node() }, map = new Map();
  for (const g of games) {
    if (!own(g)) continue;
    yield;
    const mvs = C.replay(g), { notes } = g.an, p = pts(g), me = g.hero;
    // дерево
    let nd = tree[me]; nd.n++; if (p) { nd.f++; nd.s += PTS[p]; }
    for (let i = 0; i < Math.min(TREE, mvs.length); i++) {
      const m = mvs[i];
      nd = nd.kids.get(m.lan) || nd.kids.set(m.lan, node(m.san, m.lan)).get(m.lan);
      nd.n++; if (p) { nd.f++; nd.s += PTS[p]; }
      if (m.color === me) { nd.mine = true; nd.loss += notes[i]?.loss ?? 0; nd.at ||= []; nd.at.push({ g, i }); }
    }
    // дыры
    const out = notes.findIndex(n => n.cls !== 'book');
    if (out < 0 || out >= OPEN) continue;
    if (mvs[out].color === me) { if (notes[out].loss >= LOSS) add(map, g, mvs, out, 'out'); continue; }
    // Соперник свернул с теории: смотрим два следующих своих хода.
    for (const j of [out + 1, out + 3]) if (mvs[j] && C.isSerious(notes[j]?.cls)) { add(map, g, mvs, j, 'foe'); break; }
  }
  // Частая ветка с плохим счётом: свой ход, сыгранный хотя бы трижды, принёс не больше трети очков.
  const walk = function* (nd) { for (const k of nd.kids.values()) {
    if (k.mine && k.n >= 3 && k.f >= 3 && k.s / k.f <= .35 && k.loss / k.n >= 3) for (const { g, i } of k.at) { add(map, g, C.replay(g), i, 'score'); yield; }
    yield* walk(k);
  } };
  yield* walk(tree.w); yield* walk(tree.b);
  const holes = [...map.values()].map(h => {
    const ms = [...h.moves.values()].filter(x => x.lan !== h.best).sort((a, b) => b.n - a.n);
    const res = { ...h, usual: ms[0], moves: ms, games: h.games.size, avg: h.loss / h.games.size, kinds: [...h.kinds] };
    res.impact = expectedImpact(res);
    return res;
  }).filter(h => h.usual).sort((a, b) => (b.impact - a.impact) || (b.loss - a.loss));
  return { tree, holes };
}
// Ожидаемая отдача от исправления дыры: частота × средняя потеря шансов × логарифм числа партий.
export function expectedImpact(hole, freqPct = 100) {
  return Math.round(((freqPct || 0) / 100) * (hole.avg || 0) * Math.log2((hole.games || 1) + 1) * 10) / 10;
}
// Экспорт дерева партий в PGN с вариантами и статистикой в комментариях.
export function exportTreePgn(tree, side = 'w', maxDepth = TREE, maxKids = 3) {
  const root = tree?.[side];
  if (!root || !root.kids?.size) return '';
  const fmt = (nd, ply) => {
    const kids = [...nd.kids.values()].sort((a, b) => b.n - a.n).slice(0, maxKids);
    if (!kids.length || ply >= maxDepth) return '';
    const num = Math.floor(ply / 2) + 1, isW = ply % 2 === 0;
    const label = (k, forceNum) => {
      const pct = k.f ? Math.round(100 * k.s / k.f) + '%' : '—';
      const mv = (isW ? `${num}. ` : forceNum ? `${num}... ` : '') + k.san;
      return $t`${mv} {${k.n} игр, ${pct}}`;
    };
    const [main, ...alts] = kids;
    let s = label(main, true);
    const rest = fmt(main, ply + 1);
    if (alts.length) {
      const vars = alts.map(k => {
        const sub = fmt(k, ply + 1);
        return `(${label(k, true)}${sub ? ' ' + sub : ''})`;
      }).join(' ');
      s += ' ' + vars;
    }
    if (rest) s += ' ' + rest;
    return s;
  };
  const hdr = `[Event "ChessCoach Repertoire (${side === 'w' ? 'White' : 'Black'})"]\n[Result "*"]\n\n`;
  return hdr + fmt(root, 0) + ' *';
}
function node(san = '', lan = '') { return { san, lan, n: 0, s: 0, f: 0, loss: 0, kids: new Map() }; }

// Позиции сливаются по FEN без счётчиков ходов: одна и та же дыра из разных партий.
function add(map, g, mvs, i, kind) {
  const m = mvs[i], key = C.epd(m.before), top = g.an.ev[i]?.lines?.[0];
  let h = map.get(key);
  if (!h) {
    if (!top?.pv?.[0]) return;
    h = { key, fen: m.before, side: m.color, last: mvs[i - 1]?.lan, best: top.pv[0], pv: top.pv, depth: top.depth ?? 0, ev: g.an.ev[i],
      bestSan: C.pvSans(m.before, top.pv, 1)[0], line: C.numbered(g.start, mvs.slice(0, i).map(x => x.san)), moves: new Map(), games: new Set(), loss: 0, kinds: new Set() };
    map.set(key, h);
  } else if ((top?.depth ?? 0) > h.depth && top.pv?.[0]) Object.assign(h, { best: top.pv[0], pv: top.pv, depth: top.depth, ev: g.an.ev[i], bestSan: C.pvSans(m.before, top.pv, 1)[0] });
  h.kinds.add(kind);
  if (h.games.has(g.id)) return;
  h.games.add(g.id); h.loss += g.an.notes[i]?.loss ?? 0;
  const x = h.moves.get(m.lan) || h.moves.set(m.lan, { lan: m.lan, san: m.san, n: 0, g: g.id, i }).get(m.lan); x.n++;
}

// ---------- связь с приложением ----------
let H = null, memo = { sig: null, holes: [], tree: { w: node(), b: node() } }, t = null, demo = 0;
let treeSide = 'w', treePath = [], treeMaia = null;
// h: { main, db(), view(), save, jobLabel, slab, setBoard, makeBoard, mini, arrow, badgeShape, rich, esc, ico, cs, col, plural, promo, engine, sleep, openGame, back, INTERVAL, DAY }
export function init(h) { H = h; }

let job = null; // расчёт, который prepare() ведёт в фоне: { sig, it }
const signature = () => {
  const gs = H.db().games;
  return H.db().nicks.join(',') + '|' + gs.map(g => `${g.id}:${g.hero || ''}:${g.an?.v || ''}:${g.an?.preset || ''}:${g.an?.acc?.w ?? ''}:${g.an?.acc?.b ?? ''}`).join(';');
};
function ensure() {
  if (!H) return memo;
  const sig = signature();
  if (memo.sig !== sig) {
    // Понадобился раньше, чем закончил фон: досчитываем остаток, а не начинаем заново.
    memo = { sig, ...drain(job?.sig === sig ? job.it : steps(H.db().games)) };
    job = null;
  }
  return memo;
}
// Считает репертуар кусками, чтобы первое обращение к нему не остановило окно.
export async function prepare() {
  const my = job = { sig: signature(), it: steps(H.db().games) }, res = await sliced(my.it);
  if (job === my) { memo = { sig: my.sig, ...res }; job = null; }
}
export const holes = () => ensure().holes;
export const treeOf = () => ensure().tree;
const KEY = h => 'rp:' + h.key;
const state = h => { const s = H.db().srs[KEY(h)]; return !s ? 'new' : s.due <= Date.now() ? 'due' : s.box ? 'known' : 'wait'; };
export const due = () => holes().filter(h => state(h) === 'due').sort((a, b) => H.db().srs[KEY(a)].due - H.db().srs[KEY(b)].due);

function blurb(h) {
  const { rich, plural } = H, fig = s => rich(C.fig(s));
  const pre = h.kinds.includes('foe') ? $t('Соперник свернул с теории. ') : h.kinds.includes('score') && h.games >= 3 ? $t('Частая у тебя линия, а очков в ней мало. ') : '';
  return $t`${pre}В ${isEn ? plural(h.games, 'game', '', 'games') : isUk ? plural(h.games, 'партії', 'партіях', 'партіях') : plural(h.games, 'партии', 'партиях', 'партиях')} ты здесь играл ${fig(h.usual.san)} и терял в среднем ${Math.round(h.avg)}% шансов. Сильнее ${fig(h.bestSan)}.`;
}

// Секция для экрана дебютов.
function treeHtml() {
  const tr = treeOf(), root = tr[treeSide];
  let cur = root;
  const crumbs = [];
  for (const lan of treePath) {
    const next = cur.kids.get(lan);
    if (!next) { treePath = treePath.slice(0, crumbs.length); break; }
    cur = next; crumbs.push(cur);
  }
  const kids = [...cur.kids.values()].sort((a, b) => b.n - a.n).slice(0, 8);
  const canMaia = !!H.maiaPolicy && !H.maiaDead?.();
  const rows = kids.map(k => {
    const pct = k.f ? Math.round(100 * k.s / k.f) + '%' : '—';
    const avg = k.mine && k.n ? $t`потери ${Math.round(k.loss / k.n)}%` : '';
    return `<button class="tree-row" data-tn="${k.lan}"><b>${rich0(k.san)}</b><span class="mut num">${H.plural(k.n, $t('партия'), $t('партии'), $t('партий'))}</span><span class="num">${pct}</span><span class="mut num">${avg}</span></button>`;
  }).join('') || $t('<p class="mut">Дальше ходов в дереве нет.</p>');
  const maiaBox = treeMaia?.key === `${treeSide}:${treePath.join(' ')}` && treeMaia.list?.length
    ? $t`<div class="tree-maia"><span class="mut">Ответы людей (Maia):</span> ${treeMaia.list.map(([san, p]) => `<span><b>${rich0(san)}</b> ${Math.round(p)}%</span>`).join('')}</div>` : '';
  return $t`<div class="tree">
    <div class="hd"><h3>Дерево партий</h3><span class="sp"></span>
      <div class="opt"><button data-ts="w" class="${treeSide === 'w' ? 'on' : ''}">Белыми</button><button data-ts="b" class="${treeSide === 'b' ? 'on' : ''}">Чёрными</button></div>
      <button class="btn" id="treepgn">Экспорт PGN</button>
    </div>
    <div class="tree-crumb"><button data-tb="-1">Начало</button>${crumbs.map((c, i) => `<span>/</span><button data-tb="${i}">${rich0(c.san)}</button>`).join('')}
      ${canMaia ? $t('<span class="sp"></span><button class="lnk" id="treemaia">Как отвечают люди</button>') : ''}
    </div>
    ${maiaBox}
    <div class="tree-list">${rows}</div>
  </div>`;
}
export function section() {
  const list = holes().slice(0, 6), d = due(), any = H.db().games.some(own);
  const head = $t`<div class="hd"><h2>Мой репертуар</h2><span class="sp"></span>${d.length ? $t`<button class="btn pri" id="rprep">Повторить ${H.plural(d.length, $t('позицию'), $t('позиции'), $t('позиций'))}</button>` : ''}</div>`;
  const treeBlock = any ? treeHtml() : '';
  if (!list.length) return `<section class="rpt">${head}<p class="mut">${any ? $t('В разобранных партиях дебют без дыр: дорогих ошибок в первых ходах нет.') : $t('Секция заполнится, когда разберёшь свои партии: здесь появятся позиции из твоих дебютов, где уходят очки.')}</p>${treeBlock}</section>`;
  return $t`<section class="rpt">${head}<p class="mut">Позиции из твоих партий, где в дебюте теряется больше всего (отсортировано по ожидаемой отдаче).</p><div class="rpl">${list.map((h, k) => $t`<div class="rph"><span class="mini"></span><span class="ot"><span class="mv1">${rich0(h.line || $t('Начальная позиция'))}</span><span>${blurb(h)}</span><span class="rst ${state(h)}">${{ new: $t('Новая'), due: $t('Пора повторить'), known: $t('Выучена'), wait: $t('Скоро повтор') }[state(h)]}</span><span class="row" style="gap:8px"><button class="btn" data-rp="${k}">Тренировать</button>${H.sparring ? $t`<button class="btn" data-rsp="${k}">Сыграть</button>` : ''}</span></span></div>`).join('')}</div>${treeBlock}</section>`;
}
const rich0 = s => H.rich(C.fig(s));
export function bind(root) {
  const list = holes().slice(0, 6);
  root.querySelectorAll('.rph').forEach((el, k) => { const h = list[k]; H.mini(el.firstChild, h.fen, h.side, h.last, [H.arrow(h.usual.lan, 'foe')]); });
  root.querySelectorAll('[data-rp]').forEach(b => b.onclick = () => train(list[+b.dataset.rp]));
  root.querySelectorAll('[data-rsp]').forEach(b => b.onclick = () => H.sparring(list[+b.dataset.rsp]));
  const r = root.querySelector('#rprep'); if (r) r.onclick = () => { const d = due(); train(d[0], d.slice(1)); };
  const redraw = () => {
    const oldEl = root.querySelector('.tree');
    if (!oldEl) return;
    oldEl.outerHTML = treeHtml();
    bindTree(root);
  };
  bindTree(root, redraw);
}
function bindTree(root, redraw = () => { const el = root.querySelector('.tree'); if (el) { el.outerHTML = treeHtml(); bindTree(root); } }) {
  root.querySelectorAll('[data-ts]').forEach(b => b.onclick = () => { treeSide = b.dataset.ts; treePath = []; treeMaia = null; redraw(); });
  root.querySelectorAll('[data-tb]').forEach(b => b.onclick = () => { const i = +b.dataset.tb; treePath = i < 0 ? [] : treePath.slice(0, i + 1); treeMaia = null; redraw(); });
  root.querySelectorAll('[data-tn]').forEach(b => b.onclick = () => { treePath = [...treePath, b.dataset.tn]; treeMaia = null; redraw(); });
  const pg = root.querySelector('#treepgn');
  if (pg) pg.onclick = () => {
    const pgn = exportTreePgn(treeOf(), treeSide);
    if (!pgn) return H.toast?.($t('Дерево пустое'));
    navigator.clipboard.writeText(pgn).then(() => H.toast?.($t('PGN дерева скопирован')), () => H.toast?.($t('Не удалось скопировать PGN')));
  };
  const mp = root.querySelector('#treemaia');
  if (mp) mp.onclick = async () => {
    const key = `${treeSide}:${treePath.join(' ')}`;
    mp.disabled = true; mp.textContent = $t('Считаю…');
    const pos = 'startpos' + (treePath.length ? ' moves ' + treePath.join(' ') : '');
    const p = await H.maiaPolicy(pos);
    if (!p?.length) { mp.disabled = false; mp.textContent = $t('Недоступно'); return; }
    const ch = new Chess();
    for (const u of treePath) { try { ch.move(C.uciMove(u)); } catch { break; } }
    const list = p.slice(0, 4).map(([u, pct]) => {
      try { const s = ch.move(C.uciMove(u)).san; ch.undo(); return [s, pct]; } catch { return [u, pct]; }
    });
    treeMaia = { key, list };
    redraw();
  };
}

// ---------- тренировка: найди ход сильнее своего ----------
const $ = s => H.main.querySelector(s);
const live = t0 => t === t0 && H.view() === 'openings' && H.main.contains(t0.el);
export function train(h, queue = []) {
  const { ico, cs, plural, esc } = H, t0 = t = { h, queue, tried: false };
  H.main.innerHTML = $t`<div class="play nobar"><div class="board" id="board"></div><section class="side"><div class="pl"><button id="back" class="bk">${ico('prev')}Все дебюты</button><span class="sp"></span><span>Мой репертуар</span></div>
  <div class="slab tall" id="coach" aria-live="polite"></div>
  <div class="task"><div class="row"><b>${cs(h.side)} Ход ${h.side === 'w' ? $t('белых') : $t('чёрных')}</b><span class="mut">${esc(plural(h.games, $t('партия'), $t('партии'), $t('партий')))}${queue.length ? $t`, ещё ${queue.length}` : ''}</span></div><p class="opm">${rich0(h.line || $t('Начальная позиция'))}</p></div>
  <div class="acts" id="acts"></div></section></div>`;
  t0.el = $('#board');
  $('#back').onclick = () => { demo++; t = null; H.back(); };
  t0.cg = H.makeBoard(t0.el, (a, b) => move(t0, a, b));
  ask(t0);
}
const reset = t0 => H.setBoard(t0.cg, t0.h.fen, { last: t0.h.last, orient: H.col(t0.h.side) });
function ask(t0) {
  const h = t0.h;
  H.slab({ inv: true, big: `<s>${rich0(h.usual.san)}</s>`, label: $t('Найди ход сильнее'), text: $t`<p>Так ты играл ${h.usual.n > 1 ? (isEn ? h.usual.n + ' times' : isUk ? H.plural(h.usual.n, 'раз', 'рази', 'разів') : H.plural(h.usual.n, 'раз', 'раза', 'раз')) : $t('в партии')} и терял в среднем ${Math.round(h.avg)}% шансов на победу.</p>` });
  $('#acts').innerHTML = $t('<button id="hint">Подсказка</button><button id="show">Показать ход</button>');
  $('#hint').onclick = () => { t0.tried = true; t0.cg.setAutoShapes([{ orig: h.best.slice(0, 2), brush: 'best' }]); };
  $('#show').onclick = () => { t0.tried = true; end(t0, false); };
  reset(t0);
}
async function move(t0, from, to) {
  const h = t0.h, u = await H.promo(h.fen, from, to);
  if (!live(t0)) return;
  if (!u) return reset(t0);
  if (u.lan === h.best) return end(t0, true, u);
  const was = h.moves.find(x => x.lan === u.lan), g = was && H.db().games.find(x => x.id === was.g);
  if (g?.an) return refute(t0, u, g.an.ev[was.i + 1]?.lines?.[0], 'blunder', $t('Так ты и играл'));
  H.slab({ big: rich0(u.san), label: $t('Проверяю') }); H.setBoard(t0.cg, u.after, { last: u.lan, orient: H.col(h.side), movable: false });
  const ch = new Chess(u.after);
  let ev = C.terminal(ch);
  if (!ev) { const r = await H.engine.search({ pos: 'fen ' + u.after, turn: ch.turn(), movetime: 900, live: true, multipv: 1 }).promise; if (!live(t0)) return; if (!r?.length) return ask(t0); ev = r[0]; }
  const loss = C.winFor(h.ev, h.side) - C.winFor(ev, h.side);
  if (loss < 5) return end(t0, true, u);
  refute(t0, u, ev, loss < 10 ? 'inaccuracy' : 'mistake', $t('Не то'));
}
// Неверный ход: соперник отвечает прямо на доске.
function refute(t0, u, ev, cls, label) {
  t0.tried = true;
  const { rich, setBoard, arrow, badgeShape, sleep } = H, orient = H.col(t0.h.side);
  const line = ev?.pv ? C.punish(u.after, ev.pv, ev.mate != null ? 9 : 5) : [];
  const seq = line.map((x, i) => `<span class="${i % 2 ? '' : 'foe'}">${rich(C.numbered(i ? line[i - 1].fen : u.after, [x.san]).replace(i ? /^\d+… / : /^$/, ''))}</span>`).join('');
  H.slab({ cls, big: rich0(u.san), label, text: line.length ? $t`<p>Вот что сделает соперник:</p><div class="seq">${seq}</div>` : '' });
  $('#acts').innerHTML = $t`${line.length ? $t('<button id="again">Показать ещё раз</button>') : ''}<button class="pri" id="retry">Попробовать снова</button>`;
  const show = async () => {
    const id = ++demo, ok = () => demo === id && live(t0), marks = H.main.querySelectorAll('.seq span');
    marks.forEach(s => s.classList.remove('on'));
    setBoard(t0.cg, u.after, { last: u.lan, orient, movable: false, cls, shapes: [badgeShape(u.to, cls)] });
    for (const [i, x] of line.entries()) {
      await sleep(i ? 450 : 700); if (!ok()) return;
      if (i % 2 === 0) { t0.cg.setAutoShapes([arrow(x.uci, 'foe')]); await sleep(650); if (!ok()) return; }
      setBoard(t0.cg, x.fen, { last: x.uci, orient, movable: false, cls: i % 2 ? undefined : 'blunder' });
      marks[i]?.classList.add('on');
    }
  };
  if ($('#again')) $('#again').onclick = show;
  $('#retry').onclick = () => { demo++; ask(t0); };
  $('#retry').focus({ focusVisible: false });
  show();
}
function end(t0, ok, mv) {
  const h = t0.h, db = H.db(), key = KEY(h), s = db.srs[key] || { box: 0 }, clean = ok && !t0.tried, { INTERVAL, DAY, plural } = H;
  const box = clean ? Math.min(5, s.box + 1) : 0;
  db.srs[key] = { box, due: Date.now() + (clean ? INTERVAL[box] * DAY : 6e5) }; H.save(); H.jobLabel();
  const orient = H.col(h.side), sans = C.numbered(h.fen, C.pvSans(h.fen, h.pv, 6));
  if (mv) H.setBoard(t0.cg, mv.after, { last: mv.lan, orient, movable: false, shapes: [H.badgeShape(mv.to, mv.lan === h.best ? 'best' : 'excellent')] });
  else H.setBoard(t0.cg, h.fen, { last: h.last, orient, movable: false, shapes: [H.arrow(h.best)] });
  H.slab({ cls: ok ? 'win' : undefined, big: rich0(mv ? mv.san : h.bestSan), label: ok ? $t('Верно!') : $t('Здесь сильнее'), text: `<p>${H.rich(sans)}</p><p class="tipx">${clean ? $t('Повторим через ') + plural(INTERVAL[box], $t('день'), $t('дня'), $t('дней')) + '.' : $t('Повторим через 10 минут.')}</p>` });
  const nx = t0.queue[0], g = H.db().games.find(x => x.id === h.usual.g);
  $('#acts').innerHTML = `${g ? $t('<button id="og">Открыть партию</button>') : ''}<button class="pri" id="nx">${nx ? $t('Следующая позиция') : $t('К дебютам')}</button>`;
  if (g) $('#og').onclick = () => { t = null; H.openGame(g, h.usual.i + 1); };
  $('#nx').onclick = () => { if (nx) train(nx, t0.queue.slice(1)); else { t = null; H.back(); } };
  $('#nx').focus({ focusVisible: false });
}
