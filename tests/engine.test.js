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
