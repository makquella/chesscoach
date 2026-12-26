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
