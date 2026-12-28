// Заставка и подготовка плана при запуске: обход доски конём, файлы только для Windows, расчёт кусками равен обычному.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess, DEFAULT_POSITION } from '../web/lib/chess.js';
import * as C from '../web/core.js';
import { OPENINGS } from '../web/openings.js';
import { TOUR, cells, holdFor, MIN_MS } from '../web/splash.js';
import { sliced, drain } from '../web/idle.js';
import { head, weakestSteps } from '../web/dayplan.js';
import * as Today from '../web/today.js';
import * as Endings from '../web/endings-ui.js';
import { steps, build } from '../web/repertoire.js';

const read = f => readFileSync(new URL('../web/' + f, import.meta.url), 'utf8');
const score = (g, side = g.hero) => g.result === '1/2-1/2' ? 'd' : g.result === '*' || !side ? 'x' : (g.result === '1-0') === (side === 'w') ? '1' : '0';

// Легальные партии из разных дебютов с правдоподобным разбором.
const games = Array.from({ length: 40 }, (_, i) => {
  const ch = new Chess(), line = OPENINGS[i % OPENINGS.length].lines[0][1].split(' ').slice(0, 6 + i % 5);
  for (const san of line) ch.move(san);
  let x = 1000 + i * 17;
  const next = n => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) % n; };
  while (ch.history().length < 24 + i % 16 && !ch.isGameOver()) { const ms = ch.moves(); ch.move(ms[next(ms.length)]); }
  const g = { id: 'sp' + i, start: DEFAULT_POSITION, moves: ch.history({ verbose: true }).map(m => m.lan), white: 'a', black: 'b', hero: i % 7 === 6 ? null : i % 2 ? 'w' : 'b',
    result: ['1-0', '0-1', '1/2-1/2', '*'][i % 4], url: i % 5 ? 'u' + i % 30 : undefined };
  const ev = Array.from({ length: g.moves.length + 1 }, (_, k) => ({ cp: next(2000) - 1000, lines: [{ cp: 0, depth: 12, pv: [g.moves[k] || 'a2a3'] }] }));
  // Разбор собираем сами: C.finish на случайных ходах слишком медленный для теста.
  const notes = g.moves.map((_, k) => { const c = k % 2 ? 'b' : 'w', loss = Math.max(0, C.winFor(ev[k], c) - C.winFor(ev[k + 1], c)); return { cls: k < 4 ? 'book' : loss > 20 ? 'blunder' : 'good', loss, ph: k > 16 ? 2 : 1 }; });
  g.an = { ev, notes, acc: { w: 50, b: 50 }, v: C.VERSION };
  return g;
});

describe('заставка', () => {
  it('конь обходит все 64 клетки своими ходами и возвращается в начало', () => {
    assert.deepEqual([...TOUR].sort((a, b) => a - b), Array.from({ length: 64 }, (_, i) => i));
    for (const c of cells()) assert.deepEqual([Math.abs(c.dx), Math.abs(c.dy)].sort(), [1, 2], 'клетка ' + c.sq);
  });
  it('держится не меньше минимума и не дольше, если загрузка затянулась', () => {
    assert.equal(holdFor(100, 400), MIN_MS - 300);
    assert.equal(holdFor(100, 5000), 0);
    assert.equal(holdFor(500, 100), MIN_MS); // часы первого кадра ещё не выставлены
  });
  it('рисует того же коня, что и логотип в шапке', () => {
    const ds = s => [...s.matchAll(/\bd="([^"$]+)"/g)].map(m => m[1]), src = read('splash.js');
    const knight = ds(read('pieces/bN.svg'));
    assert.equal(knight.length, 2);
    for (const d of knight) assert.ok(src.includes(`'${d}'`), 'контур разошёлся с pieces/bN.svg');
  });
  it('подключается только внутри WebView2: сайт и iPhone её не загружают', () => {
    const run = webview => {
      let out = ''; const cls = new Set();
      new Function('location', 'document', 'window', read('theme.js'))({ search: '?black&max' }, { documentElement: { dataset: {}, classList: { add: c => cls.add(c) } }, write: s => { out += s; } }, webview ? { chrome: { webview: {} } } : {});
      return { out, cls };
    };
    assert.match(run(true).out, /splash\.css.*splash\.js/);
    assert.equal(run(false).out, ''); assert.equal(run(false).cls.size, 0);
    assert.doesNotMatch(read('index.html') + read('sw.js') + read('style.css'), /splash/);
    assert.match(read('app.js'), /BROWSER \? null : await import\('\.\/splash\.js'\)/);
  });
});

describe('подготовка плана кусками', () => {
  it('первые ходы партии совпадают с полным проигрыванием', () => {
    for (const g of games) assert.equal(head(g), C.replay(g).slice(0, 8).map(m => m.san).join(' ') + ' ');
  });
  it('самый слабый дебют тот же, что при обычном расчёте', async () => {
    const opStats = c => {
      const seen = new Set(), r = { n: 0, s: 0 };
      for (const g of games) {
        const pts = { d: .5, 1: 1, 0: 0 }[score(g)];
        if (!g.hero || g.hero !== c.side || pts == null || (g.url && seen.has(g.url)) || !c.key.test(C.replay(g).slice(0, 8).map(m => m.san).join(' ') + ' ')) continue;
        if (g.url) seen.add(g.url); r.n++; r.s += pts;
      }
      return r;
    };
    for (const isNew of [() => true, (c, k) => k === 0 && c.side === 'b', () => false]) {
      const st = new Map(OPENINGS.map(c => [c, opStats(c)])), lost = c => st.get(c).n - st.get(c).s;
      const want = OPENINGS.filter(c => st.get(c).n >= 3 && c.lines.some((l, k) => isNew(c, k))).sort((a, b) => lost(b) - lost(a))[0];
      assert.equal((await sliced(weakestSteps(OPENINGS, games, score, isNew)))?.id, want?.id);
    }
  });
  it('preparePlan() даёт тот же план, что и plan(), и не считает лишнего', async () => {
    const COURSES = OPENINGS.map(c => ({ ...c, lines: c.lines.map(([name, pgn]) => ({ name, pgn })) }));
    const setup = srs => {
      const db = { games, srs, days: {}, plan: null }, st = k => !srs[k] ? 'new' : srs[k].due <= Date.now() ? 'due' : 'known';
      Endings.init({ db: () => db, srsState: st });
      const opState = (c, k) => st(`op:${c.id}:${k}`);
      Today.init({ db: () => db, courses: COURSES, endings: Endings.endings, dueEndings: Endings.dueEndings, egKey: Endings.egKey, opState, srsState: st, weakest: () => COURSES[7], save() {}, duePuzzles: () => [],
        dueLines: () => COURSES.flatMap(c => c.lines.map((l, k) => ({ c, k }))).filter(x => opState(x.c, x.k) === 'due'), nextLine: c => { const i = c.lines.findIndex((l, k) => opState(c, k) === 'new'); return i < 0 ? null : i; } });
      return db;
    };
    const id = COURSES[3].id, soon = Date.now() + 1e6;
    for (const [srs, asked] of [[{}, 1], [{ [`op:${id}:0`]: { due: soon, box: 1 } }, 0], [{ [`op:${id}:0`]: { due: 1, box: 1 } }, 0]]) {
      setup(srs); const want = Today.plan();
      const db = setup(srs); let calls = 0;
      await Today.preparePlan(async () => { calls++; return COURSES[7]; });
      assert.deepEqual(db.plan, want); assert.equal(calls, asked);
      await Today.preparePlan(async () => { calls++; }); // план на сегодня уже есть
      assert.equal(calls, asked);
    }
  });
  it('репертуар по шагам равен репертуару за один раз и прерывается на каждой партии', async () => {
    const all = build(games); let n = 0;
    for (const it = steps(games); !it.next().done;) n++;
    assert.ok(n >= games.filter(g => g.hero).length);
    assert.deepEqual(await sliced(steps(games), 1), all);
    const it = steps(games); it.next(); it.next(); // фон начал, экран досчитал остаток
    assert.deepEqual(drain(it), all);
  });
  it('sliced() отдаёт управление между кусками', async () => {
    let ticks = 0; const t = setInterval(() => ticks++, 1);
    const v = await sliced((function* () { for (let i = 0; i < 30; i++) { const e = performance.now() + 2; while (performance.now() < e); yield; } return 'ok'; })(), 5);
    clearInterval(t); assert.equal(v, 'ok'); assert.ok(ticks >= 5, 'таймер сработал ' + ticks);
  });
});

describe('концовки из своих партий без полного проигрывания', () => {
  const color = i => i % 2 ? 'b' : 'w';
  it('«Дожми перевес»: те же позиции, не больше 12', () => {
    const want = games.filter(g => g.hero && g.result !== '*' && score(g) !== '1').map(g => {
      let peak = -1, w = 0; C.replay(g).forEach((m, i) => { const x = C.winFor(g.an.ev[i], g.hero); if (m.color === g.hero && x >= 85 && x > w) { peak = i; w = x; } });
      return peak < 0 ? null : g.id + ':' + peak;
    }).filter(Boolean);
    assert.ok(want.length > 0);
    assert.deepEqual(Endings.conversionPositions(games).map(p => p.id), want.slice(0, 12));
    assert.equal(Endings.conversionPositions(Array.from({ length: 5 }, () => games).flat()).length, 12);
  });
  it('упущенные концовки: текст с ходом из партии', () => {
    Endings.init({ db: () => ({ games }), srsState: () => 'new' });
    const own = Endings.ownEndings();
    assert.ok(own.length > 0 && own.length <= 12);
    for (const p of own) { assert.equal(color(p.i), p.g.hero); assert.ok(p.how.includes(C.fig(C.replay(p.g)[p.i].san))); }
  });
});
