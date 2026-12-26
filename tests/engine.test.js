import { test } from 'node:test';
import assert from 'node:assert/strict';

// Подменяем оболочку WebView2: тест сам отвечает за Stockfish.
let onMsg = null; const sent = [];
globalThis.window = { chrome: { webview: { addEventListener: (_, f) => { onMsg = f; }, postMessage: s => sent.push(s) } } };
const { Engine } = await import('../web/engine.js');
const feed = s => onMsg({ data: s });

test('при ограничении силы отдаётся ход из bestmove, а не из полной линии info', async () => {
  const e = new Engine(() => {}); e.start(4);
  feed('uci uciok'); feed('uci readyok');
  const p = e.search({ pos: 'startpos', turn: 'w', movetime: 100, multipv: 1, elo: 1500 }).promise;
  feed('uci info depth 10 seldepth 12 multipv 1 score cp 30 nodes 1 nps 1 pv e2e4 e7e5');
  feed('uci bestmove d2d4 ponder d7d5');
  const r = await p;
  assert.equal(r.best, 'd2d4');
  assert.equal(r[0].pv[0], 'e2e4');
  assert.ok(sent.some(s => s.includes('UCI_Elo value 1500')));
});

test('depth и movetime передаются вместе как цель и предохранитель', async () => {
  sent.length = 0;
  const e = new Engine(() => {}); e.start(4);
  feed('uci uciok'); feed('uci readyok');
  const p = e.search({ pos: 'startpos', turn: 'w', depth: 18, movetime: 1000, multipv: 3 }).promise;
  feed('uci info depth 18 seldepth 22 multipv 1 score cp 25 nodes 100 nps 1000 pv e2e4 e7e5');
  feed('uci info depth 18 seldepth 22 multipv 2 score cp 20 nodes 100 nps 1000 pv d2d4 d7d5');
  feed('uci info depth 18 seldepth 22 multipv 3 score cp 15 nodes 100 nps 1000 pv g1f3 d7d5');
  feed('uci bestmove e2e4 ponder e7e5');
  const r = await p;
  assert.equal(r.length, 3);
  assert.ok(sent.includes('uci setoption name MultiPV value 3'));
  assert.ok(sent.includes('uci position startpos'));
  assert.ok(sent.includes('uci go depth 18 movetime 1000'));
});

test('пул Stockfish: Threads=1, Hash=64, параллельность и сохранение порядка', async () => {
  sent.length = 0;
  const e = new Engine(() => {}); e.start(12, 4);
  for (let i = 0; i < 4; i++) { feed(`uciw ${i} uciok`); feed(`uciw ${i} readyok`); }
  for (let i = 0; i < 4; i++) {
    assert.ok(sent.includes(`uciw ${i} setoption name Threads value 1`));
    assert.ok(sent.includes(`uciw ${i} setoption name Hash value 64`));
  }
  const jobs = [0, 1, 2, 3].map(k => e.search({ pos: 'startpos', turn: 'w', depth: 18, movetime: 1000, multipv: 1 }).promise);
  // Ответы приходят в обратном порядке (3 -> 0), но Promise.all сохраняет исходный порядок.
  for (const i of [3, 2, 1, 0]) {
    feed(`uciw ${i} info depth 18 multipv 1 score cp ${(i + 1) * 10} pv e2e4`);
    feed(`uciw ${i} bestmove e2e4`);
  }
  const res = await Promise.all(jobs);
  assert.deepEqual(res.map(r => r[0].cp), [10, 20, 30, 40]);
});

test('пул Stockfish: newGame отправляет ucinewgame каждому воркеру один раз', async () => {
  sent.length = 0;
  const e = new Engine(() => {}); e.start(12, 2);
  for (let i = 0; i < 2; i++) { feed(`uciw ${i} uciok`); feed(`uciw ${i} readyok`); }
  e.newGame();
  const p1 = e.search({ pos: 'startpos', turn: 'w', movetime: 100, multipv: 1 }).promise;
  const p2 = e.search({ pos: 'startpos', turn: 'w', movetime: 100, multipv: 1 }).promise;
  assert.equal(sent.filter(s => s === 'uciw 0 ucinewgame').length, 1);
  assert.equal(sent.filter(s => s === 'uciw 1 ucinewgame').length, 1);
  feed('uciw 0 bestmove e2e4'); feed('uciw 1 bestmove d2d4');
  await Promise.all([p1, p2]);
  sent.length = 0;
  const p3 = e.search({ pos: 'startpos', turn: 'w', movetime: 100, multipv: 1 }).promise;
  assert.equal(sent.filter(s => s.endsWith('ucinewgame')).length, 0);
  feed('uciw 0 bestmove e2e4');
  await p3;
});

test('пул Stockfish: cancelLive останавливает только live-воркер', async () => {
  sent.length = 0;
  const e = new Engine(() => {}); e.start(12, 2);
  for (let i = 0; i < 2; i++) { feed(`uciw ${i} uciok`); feed(`uciw ${i} readyok`); }
  const bg = e.search({ pos: 'startpos', turn: 'w', movetime: 500, multipv: 1 }).promise;
  const lv = e.search({ pos: 'startpos', turn: 'w', movetime: 500, multipv: 1, live: true }).promise;
  e.cancelLive();
  assert.equal(await lv, null);
  assert.ok(sent.includes('uciw 1 stop'));
  assert.ok(!sent.includes('uciw 0 stop'));
  feed('uciw 0 info depth 12 multipv 1 score cp 42 pv e2e4');
  feed('uciw 0 bestmove e2e4');
  assert.equal((await bg)[0].cp, 42);
});

test('пул Stockfish: при падении воркера задача перекидывается на другой', async () => {
  sent.length = 0;
  const errs = [];
  const e = new Engine(m => errs.push(m)); e.start(12, 2);
  for (let i = 0; i < 2; i++) { feed(`uciw ${i} uciok`); feed(`uciw ${i} readyok`); }
  const p1 = e.search({ pos: 'startpos', turn: 'w', movetime: 500, multipv: 1 }).promise;
  const p2 = e.search({ pos: 'startpos', turn: 'w', movetime: 500, multipv: 1 }).promise;
  feed('uciw 1 info depth 10 multipv 1 score cp 15 pv d2d4');
  feed('uciw 1 bestmove d2d4');
  feed('exitw 0 crash');
  // После exitw 0 освободившийся воркер 1 должен подхватить задачу воркера 0.
  feed('uciw 1 info depth 12 multipv 1 score cp 33 pv e2e4');
  feed('uciw 1 bestmove e2e4');
  assert.equal((await p2)[0].cp, 15);
  assert.equal((await p1)[0].cp, 33);
  assert.equal(errs.length, 0);
});
