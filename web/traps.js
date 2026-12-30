// Тренер по любительским ловушкам: 12 классических дебютных ловушек (атака и защита).
import { Chess } from './lib/chess.js';
import * as C from './core.js';
import { $t } from './i18n.js';

export const TRAPS = [
  {
    id: 'scholar', side: 'b', name: $t('Защита от детского мата'),
    idea: $t('На ранний выпад ферзя спокойно защищаем e5 конём и прогоняем ферзя пешкой g6.'),
    pgn: 'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6',
  },
  {
    id: 'legal', side: 'w', name: $t('Мат Легаля'),
    idea: $t('Жертва ферзя на d1 ради красивого мата лёгкими фигурами в центре.'),
    pgn: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#',
  },
  {
    id: 'fried-liver', side: 'b', name: $t('Защита от жареной печени'),
    idea: $t('Вместо пассивной защиты f7 отвечаем контрударом по центру и отгоняем слона на a5.'),
    pgn: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5',
  },
  {
    id: 'stafford', side: 'w', name: $t('Опровержение гамбита Стаффорда'),
    idea: $t('Укрепляем центр простым d3 и перекрываем диагональ b4-e1, сохраняя лишнюю пешку.'),
    pgn: 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3',
  },
  {
    id: 'noah-ark', side: 'b', name: $t('Ловушка Ноя в Испанской'),
    idea: $t('Чёрные заманивают ферзя и запирают белого слона на b3 пешками c5-c4.'),
    pgn: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4 Qxd4 c5 Qd5 Be6 Qc6+ Bd7 Qd5 c4',
  },
  {
    id: 'elephant', side: 'b', name: $t('Слоновая ловушка в ферзевом'),
    idea: $t('Белые забывают, что после взятия ферзя на d8 следует промежуточный шах Bb4+.'),
    pgn: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8',
  },
  {
    id: 'caro-smother', side: 'w', name: $t('Спёртый мат в Каро-Канн'),
    idea: $t('Выпад Qe2 связывает пешку e7, и конь ставит мат прямо на поле d6.'),
    pgn: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6#',
  },
  {
    id: 'englund', side: 'w', name: $t('Наказание гамбита Энглунда'),
    idea: $t('Отрезаем ферзя чёрных на a5 с помощью Rb1-Rb3 и сохраняем огромный перевес.'),
    pgn: 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Nc3 Bb4 Rb1 Qa3 Rb3 Qa5 a3',
  },
  {
    id: 'blackburne', side: 'b', name: $t('Гамбит Блэкберна — Шиллинга'),
    idea: $t('Белые жадно берут на e5 и f7, получая сокрушительный спёртый мат конём на f3.'),
    pgn: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#',
  },
  {
    id: 'siberian', side: 'b', name: $t('Сибирская ловушка (Смит — Морра)'),
    idea: $t('Вместо жадного взятия готовим атаку на пункт f2 и h2 связкой слона и коня.'),
    pgn: 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 Rd1 Bc5',
  },
  {
    id: 'fishing-pole', side: 'b', name: $t('Ловушка «Удочка» в Испанской'),
    idea: $t('Наживкой служит конь на g4: после взятия открывается линия h для ладьи.'),
    pgn: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3 h5 hxg4 hxg4',
  },
  {
    id: 'french-queen', side: 'w', name: $t('Выигрыш ферзя во Французской'),
    idea: $t('Вскрытый шах Bb5+ на неосторожное взятие пешки d4 выигрывает чёрного ферзя.'),
    pgn: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Bd3 cxd4 cxd4 Nxd4 Nxd4 Qxd4 Bb5+',
  },
];

const parseTrap = tr => {
  if (tr._mv) return tr._mv;
  const ch = new Chess();
  for (const s of tr.pgn.split(/\s+/).filter(Boolean)) ch.move(s);
  return tr._mv = ch.history({ verbose: true });
};

let H = null, cur = null, demo = 0;
const KEY = tr => 'tr:' + tr.id;
const state = tr => { const s = H?.db().srs[KEY(tr)]; return !s ? 'new' : s.due <= Date.now() ? 'due' : s.box ? 'known' : 'wait'; };

export function init(h) { H = h; }
export const stop = () => { demo++; cur = null; };
export const due = () => H ? TRAPS.filter(tr => state(tr) === 'due').sort((a, b) => H.db().srs[KEY(a)].due - H.db().srs[KEY(b)].due) : [];

export function section() {
  if (!H) return '';
  const d = due(), { esc, plural } = H;
  const head = $t`<div class="hd"><h2>Ловушки для любителей</h2><span class="sp"></span>${d.length ? $t`<button class="btn pri" id="trrep">Повторить ${plural(d.length, $t('ловушку'), $t('ловушки'), $t('ловушек'))}</button>` : ''}</div>`;
  const cards = TRAPS.map((tr, k) => {
    const st = state(tr), lbl = { new: $t('Новая'), due: $t('Пора повторить'), known: $t('Выучена'), wait: $t('Скоро повтор') }[st];
    return `<button class="egc trcard" data-tr="${k}"><span class="mini"></span><b>${esc(tr.name)}</b><span class="egg2">${tr.side === 'w' ? $t('Белыми') : $t('Чёрными')} · ${lbl}</span></button>`;
  }).join('');
  return $t`<section class="traps">${head}<p class="mut">12 частых дебютных ловушек: как ставить их самому и как не попадаться.</p><div class="egg">${cards}</div></section>`;
}

export function bind(root) {
  if (!H) return;
  root.querySelectorAll('[data-tr]').forEach(b => {
    const tr = TRAPS[+b.dataset.tr], mv = parseTrap(tr);
    H.mini(b.firstChild, mv.at(-1).after, tr.side, mv.at(-1).lan);
    b.onclick = () => start(tr);
  });
  const rep = root.querySelector('#trrep');
  if (rep) rep.onclick = () => { const d = due(); if (d.length) start(d[0], d.slice(1)); };
}

const $ = s => H.main.querySelector(s);
const live = t0 => cur === t0 && H.view() === 'openings' && H.main.contains(t0.el);

export function start(tr, queue = []) {
  const { ico, cs, esc } = H, mv = parseTrap(tr);
  // Стартуем за пару ходов до кульминации, чтобы игрок сам нашёл ключевую часть ловушки.
  const startIdx = Math.max(0, mv.length - 6);
  const t0 = cur = { tr, mv, i: startIdx, errs: 0, queue };
  H.main.innerHTML = $t`<div class="play nobar"><div class="board" id="board"></div><section class="side">
    <div class="pl"><button id="back" class="bk">${ico('prev')}Все дебюты</button><span class="sp"></span>${cs(tr.side)}<span>Ловушка</span></div>
    <div class="slab tall" id="coach" aria-live="polite"></div>
    <div class="task"><div class="row"><b>${esc(tr.name)}</b><span class="mut">${queue.length ? $t`ещё ${queue.length}` : tr.side === 'w' ? $t('За белых') : $t('За чёрных')}</span></div><p class="opm" id="opm"></p></div>
    <div class="acts" id="acts"></div></section></div>`;
  t0.el = $('#board');
  $('#back').onclick = () => { stop(); H.back(); };
  t0.cg = H.makeBoard(t0.el, (a, b) => onMove(t0, a, b));
  step(t0);
}

function step(t0) {
  const { tr, mv, i } = t0, m = mv[i], prev = mv[i - 1], mine = m?.color === tr.side, orient = H.col(tr.side);
  const { rich, setBoard, arrow, sleep } = H;
  $('#opm').innerHTML = i ? rich(C.fig(C.numbered(mv[0].before, mv.slice(0, i).map(x => x.san)))) : '';
  setBoard(t0.cg, m ? m.before : prev.after, { last: prev?.lan, orient, movable: mine });
  if (!m) return finish(t0);
  if (!mine) {
    const id = ++demo;
    if (!prev) H.slab({ big: '…', label: $t('Соперник начинает') });
    else H.slab({ inv: true, big: rich(C.fig(prev.san)), label: $t('Ход соперника') });
    sleep(prev ? 550 : 400).then(() => { if (demo === id && live(t0)) { t0.i++; step(t0); } });
    return;
  }
  H.slab({ inv: true, big: '?', label: $t('Твой ход в ловушке'), text: `<p>${rich(tr.idea)}</p>${prev ? $t`<p class="tipx">Соперник сыграл ${rich(C.fig(prev.san))}.</p>` : ''}` });
  $('#acts').innerHTML = $t('<button id="hint">Подсказка</button>');
  $('#hint').onclick = () => { t0.errs++; t0.cg.setAutoShapes([arrow(m.lan, 'best')]); };
}

async function onMove(t0, from, to) {
  const m = t0.mv[t0.i], u = await H.promo(m.before, from, to);
  if (!live(t0)) return;
  if (!u) return step(t0);
  if (u.lan === m.lan) { t0.i++; return step(t0); }
  t0.errs++;
  H.slab({ cls: 'inaccuracy', big: H.rich(C.fig(u.san)), label: $t('Не тот ход'), text: $t`<p>Для ловушки нужен ход ${H.rich(C.fig(m.san))}.</p>` });
  H.setBoard(t0.cg, m.before, { last: t0.mv[t0.i - 1]?.lan, orient: H.col(t0.tr.side), shapes: [H.arrow(m.lan, 'best')] });
}

function finish(t0) {
  const { tr, errs, queue } = t0, db = H.db(), key = KEY(tr), was = db.srs[key] || { box: 0 };
  const clean = errs === 0, box = clean ? Math.min(5, was.box + 1) : 0;
  db.srs[key] = { box, due: Date.now() + (clean ? H.INTERVAL[box] * H.DAY : 6e5) };
  H.save(); H.jobLabel();
  H.slab({ cls: clean ? 'win' : undefined, big: clean ? $t('Поймано!') : $t('Пройдено'), label: clean ? $t('Без единой ошибки') : $t`Ошибок: ${errs}`, text: `<p>${H.rich(tr.idea)}</p><p class="tipx">${clean ? $t('Повторим через ') + H.plural(H.INTERVAL[box], $t('день'), $t('дня'), $t('дней')) + '.' : $t('Повторим через 10 минут.')}</p>` });
  const nx = queue[0];
  $('#acts').innerHTML = $t`<button id="ag">Ещё раз</button><button class="pri" id="nx">${nx ? $t('Следующая ловушка') : $t('К дебютам')}</button>`;
  $('#ag').onclick = () => start(tr, queue);
  $('#nx').onclick = () => { if (nx) start(nx, queue.slice(1)); else { stop(); H.back(); } };
  $('#nx').focus({ focusVisible: false });
}
