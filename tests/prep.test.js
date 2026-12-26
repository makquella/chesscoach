import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../web/prep.js';

// chess.com: соперник «rival» белыми всегда 1.e4; против 1...c5 играет 2.Nf3 и проигрывает, против 1...e5 — 2.Nf3 и выигрывает.
const cc = (white, black, pgn, res) => ({ rules: 'chess', pgn, white: { username: white, rating: 1600, result: res === 'w' ? 'win' : res === 'd' ? 'agreed' : 'checkmated' }, black: { username: black, rating: 1500, result: res === 'b' ? 'win' : res === 'd' ? 'agreed' : 'checkmated' }, end_time: 1.7e9, time_class: 'blitz' });
const SIC = '1. e4 c5 2. Nf3 d6 3. d4 cxd4 *', OPEN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *', QG = '1. d4 d5 2. c4 e6 *';
const games = P.fromChessCom([
  cc('Rival', 'a', SIC, 'b'), cc('Rival', 'b', SIC, 'b'), cc('Rival', 'c', SIC, 'b'),
  cc('Rival', 'd', OPEN, 'w'), cc('Rival', 'e', OPEN, 'w'),
  cc('x', 'Rival', QG, 'd'), cc('y', 'Rival', '1. e4 e6 2. d4 d5 *', 'b'),
  { rules: 'chess960', pgn: SIC, white: { username: 'Rival' }, black: { username: 'z' } },
], 'rival');

describe('prep: подготовка к сопернику', () => {
  it('партии chess.com: цвет соперника, его очки, рейтинг; не шахматы пропускаем', () => {
    assert.equal(games.length, 7);
    assert.deepEqual(games.slice(0, 3).map(g => [g.side, g.score]), [['w', 0], ['w', 0], ['w', 0]]);
    assert.equal(games[5].score, .5);
    assert.equal(games[6].side, 'b');
    assert.equal(games[6].score, 1);
  });

  const { book, stat } = P.build(games);

  it('книга и статистика', () => {
    assert.equal(stat.n, 7); assert.equal(stat.w, 5); assert.equal(stat.b, 2);
    assert.equal(stat.rating, Math.round((1600 * 5 + 1500 * 2) / 7));
  });

  it('главная линия белыми — его самые частые ходы', () => {
    const l = P.mainLine(book, 'w', 4).map(x => x.san);
    assert.deepEqual(l.slice(0, 3), ['e4', 'c5', 'Nf3']);
    assert.equal(P.mainLine(book, 'w', 1)[0].n, 5);
  });

  it('ответы чёрными на первый ход', () => {
    const r = P.replies(book, 'e4');
    assert.equal(r.length, 1); assert.equal(r[0].san, 'e6'); assert.equal(r[0].pct, 100);
    assert.deepEqual(P.replies(book, 'c4'), []);
  });

  it('слабое место: Сицилианская, где он набирает 0%, а не его победная линия', () => {
    const h = P.holes(games, book);
    assert.ok(h.length >= 1);
    assert.equal(h[0].side, 'w');
    assert.equal(h[0].pct, 0);
    assert.deepEqual(h[0].line, ['e4', 'c5']);
    assert.ok(!h.some(x => x.line.includes('e5')));
  });

  it('ход «как он» — только его ходы и по частоте', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    assert.equal(P.pickMove(book, 'w', start, () => 0), 'e2e4');
    const afterC5 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    assert.equal(P.pickMove(book, 'w', afterC5, () => .5), 'g1f3');
    // позиция, где ходит не он: его ходов нет
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    assert.equal(P.pickMove(book, 'w', afterE4), null);
    assert.equal(P.pickMove(book, 'w', '8/8/8/8/8/8/8/K6k w - - 0 1'), null);
  });

  it('сжатая книга хранит только его ходы за нужный цвет', () => {
    const c = P.compact(book, 'w');
    assert.deepEqual(Object.keys(c), ['w']);
    assert.ok(Object.values(c.w).every(p => Object.values(p.moves).every(e => e.his)));
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    assert.equal(P.pickMove(c, 'w', start, () => 0), 'e2e4');
  });

  it('партии Lichess', () => {
    const line = g => JSON.stringify(g);
    const body = [
      line({ id: 'a1', variant: 'standard', status: 'mate', winner: 'black', createdAt: 1, lastMoveAt: 2, speed: 'blitz', pgn: SIC, players: { white: { user: { id: 'rival', name: 'Rival' }, rating: 1700 }, black: { user: { id: 'q', name: 'q' }, rating: 1600 } } }),
      line({ id: 'a2', variant: 'chess960', status: 'mate', pgn: SIC, players: { white: { user: { id: 'rival', name: 'Rival' } }, black: { user: { id: 'q', name: 'q' } } } }),
      'не json',
    ].join('\n');
    const g = P.fromLichess(body, 'Rival');
    assert.equal(g.length, 1);
    assert.deepEqual([g[0].side, g[0].score, g[0].rating], ['w', 0, 1700]);
  });

  it('неверный ник не уходит в сеть', async () => {
    await assert.rejects(P.fetchGames('cc', 'плохой ник'), /латиницу/);
  });
});
