// План разбора партии и раздача позиций процессам пула. Общий для программы (app.js) и стенда замеров
// (tools/bench), чтобы стенд мерил ровно то, что делает программа.
import { Chess } from './lib/chess.js';
import * as C from './core.js';

// Пресеты разбора: целевая глубина и потолок. Основной движок (браузер, телефон, мало ядер) ограничен временем (ms),
// пул однопоточных процессов в программе для Windows — числом узлов (nodes): так каждый процесс доходит до глубины
// на любом процессоре, а результат одинаков от запуска к запуску.
// phone — умолчание веб-версии: телефону глубокий проход слишком долгий, ошибки потом уточняются точнее (refine).
// mpv — сколько лучших ходов считать. Разбору нужны два: второй — для «Единственного хода», бриллиантов, сложности
// позиции и тренажёра расчёта; третий стоит почти столько же, сколько первые два вместе.
// steal — перехват работы между процессами пула (см. runLanes).
// По стенду (tools/bench) на «Обычно» два варианта и перехват дают −45% времени без потери качества.
// На «Быстро» оба шага снижали совпадение оценок с эталоном (на 2–3 пункта), поэтому мелкие пресеты остались как были;
// «Глубоко» стендом не мерили.
// refine — пересчёт ключевых моментов после основного прохода: глубина и потолки, сколько позиций,
// wide — брать кроме ошибок ещё бриллианты, «единственные» ходы и неточности на грани ошибки.
const REFINE_NORMAL = { depth: 18, ms: 1000, nodes: 2000000, limit: 12 };
export const PRESETS = {
  phone:  { name: 'Телефон', depth: 14, ms: 300, nodes: 400000, mpv: 3, steal: false, refine: REFINE_NORMAL },
  fast:   { name: 'Быстро',  depth: 16, ms: 400, nodes: 800000, mpv: 3, steal: false, refine: REFINE_NORMAL },
  normal: { name: 'Обычно',  depth: 18, ms: 1000, nodes: 2000000, mpv: 2, steal: true, refine: { depth: 22, ms: 2500, nodes: 5000000, limit: 10, wide: true } },
  deep:   { name: 'Глубоко', depth: 22, ms: 3000, nodes: 12000000, mpv: 3, steal: false },
};
export const SHALLOW_DEPTH = 12, SHALLOW_NODES = 200000;
// Кусок меньше этого не делится: каждый перехват — это старт с пустым хешем.
export const MIN_STEAL = 4;

const posOf = (g, i) => `fen ${g.start}` + (i ? ' moves ' + g.moves.slice(0, i).join(' ') : '');

// Позиции партии с конца к началу. ev получает готовые оценки конечных позиций.
// work — позиции для движка, only — позиции с единственным ходом (их оценка берётся из следующей).
export function planWork(g, book, pr, { mpv = pr.mpv || 3 } = {}) {
  const mvs = C.replay(g), n = mvs.length, ch = new Chess(g.start), ev = [], work = [], only = [];
  let bookEnd = 0, ended = 0;
  while (bookEnd < n && book[C.epd(mvs[bookEnd].after)] !== undefined) bookEnd++;
  for (const u of g.moves) ch.move(C.uciMove(u));
  for (let i = n; i >= 0; i--) {
    const t = C.terminal(ch);
    if (t && (i === n || ch.isGameOver() && !ch.isThreefoldRepetition())) { ev[i] = t; ended++; }
    else {
      const isOnly = ch.moves().length === 1;
      if (isOnly && i < n) only.push({ i, turn: ch.turn() });
      else {
        const inBook = i < bookEnd - 1, shallow = isOnly || inBook;
        work.push({
          i, pos: posOf(g, i), turn: ch.turn(),
          depth: shallow ? Math.min(SHALLOW_DEPTH, pr.depth) : pr.depth,
          mt: isOnly ? Math.min(150, pr.ms) : inBook ? Math.min(120, pr.ms) : pr.ms,
          nodes: shallow ? SHALLOW_NODES : pr.nodes,
          mpv: shallow ? 1 : mpv,
          only: isOnly,
        });
      }
    }
    ch.undo();
  }
  return { mvs, n, ev, work, only, ended };
}

// Позиции с единственным ходом: оценка — как у позиции после него. Возвращает те, что всё же надо считать.
export function fillOnly(g, pr, mvs, ev, only, onFilled = () => {}) {
  const rest = [];
  for (const { i, turn } of only) {
    const next = ev[i + 1];
    if (next?.cp != null) {
      const pv = [mvs[i].lan, ...(next.lines?.[0]?.pv || [])];
      ev[i] = { cp: next.cp, lines: [{ cp: next.cp, depth: next.lines?.[0]?.depth || 1, pv }], only: true };
      onFilled();
    } else rest.push({ i, pos: posOf(g, i), turn, depth: Math.min(SHALLOW_DEPTH, pr.depth), mt: Math.min(150, pr.ms), nodes: SHALLOW_NODES, mpv: 1, only: true });
  }
  return rest;
}

// Позиции, которые разбор пересчитывает точнее: вокруг ошибок, зевков и упущенных шансов (позиция до хода и после).
// wide: ещё бриллианты, «единственные» ходы и неточности на грани ошибки, самые важные первыми.
const SERIOUS = new Set(['mistake', 'blunder', 'miss']);
export function refineTargets(notes, ev, { limit = 12, wide = false } = {}) {
  if (!wide) {
    const ids = new Set();
    notes.forEach((q, i) => { if (SERIOUS.has(q.cls)) ids.add(i).add(i + 1); });
    return [...ids].filter(i => ev[i]?.lines).sort((a, b) => b - a).slice(0, limit);
  }
  const rank = q => SERIOUS.has(q.cls) ? 3 : q.cls === 'brilliant' || q.cls === 'great' ? 2 : q.cls === 'inaccuracy' && q.loss >= 7 ? 1 : 0;
  const order = notes.map((q, i) => ({ i, r: rank(q), loss: q.loss || 0 })).filter(x => x.r).sort((a, b) => b.r - a.r || b.loss - a.loss);
  const ids = [];
  for (const { i } of order) {
    for (const k of [i, i + 1]) if (ev[k]?.lines && !ids.includes(k)) ids.push(k);
    if (ids.length >= limit) break;
  }
  return ids.slice(0, limit).sort((a, b) => b - a);
}

// Раздаёт позиции по lanes процессам. Каждый процесс считает свой непрерывный кусок подряд с конца, так найденное
// в поздних позициях остаётся в его хеше. Освободившийся процесс забирает у самого загруженного дальнюю половину
// оставшегося куска (тоже непрерывную) — без этого быстрые куски ждут медленный, а часть процессов простаивает.
// run(item, lane, fresh) считает одну позицию; fresh — начало куска (сбросить хеш).
export async function runLanes(work, lanes, run, { steal = false, stopped = () => false, minSteal = MIN_STEAL } = {}) {
  if (lanes <= 1) { for (const item of work) { if (stopped()) return; await run(item, null, true); } return; }
  const parts = Array.from({ length: lanes }, (_, k) => ({ items: work.slice(Math.floor(k * work.length / lanes), Math.floor((k + 1) * work.length / lanes)), at: 0 }));
  const take = p => {
    let v = null;
    for (const q of parts) if (q !== p && q.items.length - q.at >= minSteal && (!v || q.items.length - q.at > v.items.length - v.at)) v = q;
    if (!v) return false;
    const half = Math.floor((v.items.length - v.at) / 2);
    p.items = v.items.splice(v.items.length - half, half); p.at = 0;
    return true;
  };
  await Promise.all(parts.map(async (p, k) => {
    let fresh = true;
    for (;;) {
      if (stopped()) return;
      if (p.at >= p.items.length) { if (!steal || !take(p)) return; fresh = true; }
      const item = p.items[p.at++];
      await run(item, k, fresh);
      fresh = false;
    }
  }));
}
