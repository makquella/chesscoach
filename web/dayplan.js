// Подготовка плана дня при запуске, по шагам: генераторы прокручивает idle.js, чтобы окно не зависало.
import { Chess } from './lib/chess.js';
import * as C from './core.js';

const PTS = { d: .5, 1: 1, 0: 0 };

// Первые восемь полуходов партии: по ним узнаётся дебют. Всю партию ради них проигрывать незачем.
export function head(g) {
  const ch = new Chess(g.start);
  return g.moves.slice(0, 8).map(u => ch.move(C.uciMove(u)).san).join(' ') + ' ';
}

// Самый слабый дебют, как weakest() в app.js, но за один проход по партиям и с остановкой после каждой.
// Партий из календаря chess.com здесь нет: при запуске он ещё не загружен.
export function* weakestSteps(courses, games, score, isNew) {
  const st = courses.map(c => ({ c, n: 0, s: 0, seen: new Set() }));
  for (const g of games) {
    const pts = PTS[score(g)];
    if (!g.hero || pts == null) continue;
    const h = head(g);
    for (const x of st) {
      if (x.c.side !== g.hero || (g.url && x.seen.has(g.url)) || !x.c.key.test(h)) continue;
      if (g.url) x.seen.add(g.url);
      x.n++; x.s += pts;
    }
    yield;
  }
  return st.filter(x => x.n >= 3 && x.c.lines.some((l, k) => isNew(x.c, k))).sort((a, b) => (b.n - b.s) - (a.n - a.s))[0]?.c;
}

// Партии, чьи позиции понадобятся первому экрану, проигрываем заранее, по одной за шаг: дальше их отдаёт кэш C.replay.
export function* replaySteps(games) {
  for (const g of new Set(games)) { C.replay(g); yield; }
}
