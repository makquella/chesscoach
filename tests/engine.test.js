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

// Пул: основной движок (все потоки) для живых запросов и однопоточные процессы для разбора (batch).
// При старте пул спит и поднимается лениво при первом batch-запросе.
const wakePool = (e, n) => {
  for (let i = 0; i < n; i++) { feed(`uciw ${i} uciok`); feed(`uciw ${i} readyok`); }
};
const startPool = (n, errs) => {
  const e = new Engine(m => errs?.push(m)); e.start(12, n);
  feed('uci uciok'); feed('uci readyok');
  return e;
};

test('пул Stockfish: ленивый запуск при первом разборе, засыпание при простое и повторное пробуждение', async () => {
  sent.length = 0;
  const e = startPool(4);
  e.idleMs = 25;
  assert.equal(e.pool, 4);
  assert.ok(sent.includes('uci setoption name Threads value 10'));
  assert.ok(sent.includes('uci setoption name Hash value 256'));
  assert.ok(!sent.some(s => s.startsWith('enginew ')), 'на старте пул не должен запускаться');

  const p1 = e.search({ pos: 'startpos', turn: 'w', depth: 18, nodes: 1000, multipv: 1, batch: true }).promise;
  for (let i = 0; i < 4; i++) assert.ok(sent.includes(`enginew ${i}`));
  wakePool(e, 4);
  for (let i = 0; i < 4; i++) {
    assert.ok(sent.includes(`uciw ${i} setoption name Threads value 1`));
    assert.ok(sent.includes(`uciw ${i} setoption name Hash value 32`));
  }
  const active = sent.find(s => /^uciw (\d+) go /.test(s));
  const wi = /^uciw (\d+) /.exec(active)[1];
  feed(`uciw ${wi} info depth 18 multipv 1 score cp 12 pv e2e4`);
  feed(`uciw ${wi} bestmove e2e4`);
  assert.equal((await p1)[0].cp, 12);

  await new Promise(r => setTimeout(r, 60));
  for (let i = 0; i < 4; i++) assert.ok(sent.includes(`stopw ${i}`), `ожидалась остановка воркера ${i}`);

  sent.length = 0;
  const p2 = e.search({ pos: 'startpos', turn: 'w', depth: 18, nodes: 1000, multipv: 1, batch: true }).promise;
  assert.ok(sent.includes('enginew 0'), 'после сна пул снова просыпается');
  wakePool(e, 4);
  const wi2 = /^uciw (\d+) /.exec(sent.find(s => /^uciw (\d+) go /.test(s)))[1];
  feed(`uciw ${wi2} info depth 18 multipv 1 score cp 24 pv d2d4`);
  feed(`uciw ${wi2} bestmove d2d4`);
  assert.equal((await p2)[0].cp, 24);
  e.sleepPool();
});

test('пул Stockfish: разбор идёт в пул с потолком по узлам, порядок ответов сохраняется', async () => {
  sent.length = 0;
  const e = startPool(4);
  const jobs = [0, 1, 2, 3].map(() => e.search({ pos: 'startpos', turn: 'w', depth: 18, movetime: 1000, nodes: 2000000, multipv: 1, batch: true, fresh: true }).promise);
  wakePool(e, 4);
  for (let i = 0; i < 4; i++) {
    assert.ok(sent.includes(`uciw ${i} ucinewgame`));
    assert.ok(sent.includes(`uciw ${i} go depth 18 nodes 2000000`));
  }
  assert.ok(!sent.some(s => s.startsWith('uci go')), 'основной движок разбор не берёт');
  for (const i of [3, 2, 1, 0]) {
    feed(`uciw ${i} info depth 18 multipv 1 score cp ${(i + 1) * 10} pv e2e4`);
    feed(`uciw ${i} bestmove e2e4`);
  }
  const res = await Promise.all(jobs);
  assert.deepEqual(res.map(r => r[0].cp), [10, 20, 30, 40]);
  e.sleepPool();
});

test('пул Stockfish: живые запросы идут в основной движок по времени, их отмена не трогает разбор', async () => {
  sent.length = 0;
  const e = startPool(2);
  const bg = e.search({ pos: 'startpos', turn: 'w', depth: 18, nodes: 1000, movetime: 500, multipv: 1, batch: true }).promise;
  wakePool(e, 2);
  sent.length = 0;
  const lv = e.search({ pos: 'startpos', turn: 'w', movetime: 500, multipv: 1, live: true }).promise;
  assert.ok(sent.includes('uci go movetime 500'));
  e.cancelLive();
  assert.equal(await lv, null);
  assert.ok(sent.includes('uci stop'));
  assert.ok(!sent.some(s => /^uciw \d stop/.test(s)));
  feed('uciw 0 info depth 12 multipv 1 score cp 42 pv e2e4');
  feed('uciw 0 bestmove e2e4');
  assert.equal((await bg)[0].cp, 42);
  e.sleepPool();
});

test('пул Stockfish: при падении процесса пула задача переходит к другому', async () => {
  sent.length = 0;
  const errs = [];
  const e = startPool(2, errs);
  const p1 = e.search({ pos: 'startpos', turn: 'w', depth: 18, nodes: 1000, multipv: 1, batch: true }).promise;
  const p2 = e.search({ pos: 'startpos', turn: 'w', depth: 18, nodes: 1000, multipv: 1, batch: true }).promise;
  wakePool(e, 2);
  feed('uciw 1 info depth 10 multipv 1 score cp 15 pv d2d4');
  feed('uciw 1 bestmove d2d4');
  feed('exitw 0 crash');
  feed('uciw 1 info depth 12 multipv 1 score cp 33 pv e2e4');
  feed('uciw 1 bestmove e2e4');
  assert.equal((await p2)[0].cp, 15);
  assert.equal((await p1)[0].cp, 33);
  assert.equal(errs.length, 0);
  e.sleepPool();
});

test('пул Stockfish: если пул не поднимается, разбор переходит в основной движок', async () => {
  sent.length = 0;
  const errs = [];
  const e = startPool(1, errs);
  assert.equal(e.pool, 1);
  // Один процесс пула при pool=1 не создаётся: разбор сразу в основном движке по времени.
  const p = e.search({ pos: 'startpos', turn: 'w', depth: 18, nodes: 1000, movetime: 300, multipv: 1, batch: true }).promise;
  assert.ok(sent.includes('uci go depth 18 movetime 300'));
  feed('uci info depth 18 multipv 1 score cp 5 pv e2e4');
  feed('uci bestmove e2e4');
  assert.equal((await p)[0].cp, 5);
  const e2 = startPool(2, errs);
  const p2 = e2.search({ pos: 'startpos', turn: 'w', depth: 18, nodes: 1000, movetime: 300, multipv: 1, batch: true }).promise;
  wakePool(e2, 2);
  for (let k = 0; k < 4; k++) { feed('exitw 0 x'); feed('exitw 1 x'); }
  assert.equal(e2.pool, 1);
  feed('uci info depth 18 multipv 1 score cp 7 pv e2e4');
  feed('uci bestmove e2e4');
  assert.equal((await p2)[0].cp, 7);
  assert.equal(errs.length, 0);
});

test('пул Stockfish: позиции одного куска идут в один процесс, хеш чистится только в начале куска', async () => {
  sent.length = 0;
  const e = startPool(2);
  const run = lane => [0, 1].map(j => e.search({ pos: `fen lane${lane}-${j}`, turn: 'w', depth: 18, nodes: 1000, multipv: 1, batch: true, lane, fresh: j === 0 }).promise);
  const a = run(1), b = run(0);
  wakePool(e, 2);
  // Первые позиции кусков: кусок 1 — в процесс 1, кусок 0 — в процесс 0, оба с ucinewgame.
  assert.ok(sent.includes('uciw 1 position fen lane1-0') && sent.includes('uciw 0 position fen lane0-0'));
  assert.equal(sent.filter(s => s.endsWith('ucinewgame')).length, 2);
  sent.length = 0;
  feed('uciw 1 info depth 18 multipv 1 score cp 1 pv e2e4'); feed('uciw 1 bestmove e2e4');
  // Освободился процесс 1: он берёт вторую позицию своего куска, а не чужого, и без сброса хеша.
  assert.ok(sent.includes('uciw 1 position fen lane1-1'));
  assert.ok(!sent.some(s => s.includes('lane0-1')));
  assert.ok(!sent.some(s => s.endsWith('ucinewgame')));
  feed('uciw 0 info depth 18 multipv 1 score cp 2 pv e2e4'); feed('uciw 0 bestmove e2e4');
  feed('uciw 1 info depth 18 multipv 1 score cp 3 pv e2e4'); feed('uciw 1 bestmove e2e4');
  feed('uciw 0 info depth 18 multipv 1 score cp 4 pv e2e4'); feed('uciw 0 bestmove e2e4');
  assert.deepEqual((await Promise.all([...a, ...b])).map(r => r[0].cp), [1, 3, 2, 4]);
  e.sleepPool();
});
