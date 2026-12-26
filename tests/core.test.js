import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../web/lib/chess.js';
import * as C from '../web/core.js';

const OPERA = `[Event "Opera Game"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Date "1858.??.??"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

describe('core: win/evText', () => {
  it('computes symmetric win percentages around 50%', () => {
    assert.equal(C.win({ cp: 0 }), 50);
    assert.ok(C.win({ cp: 300 }) > 70);
    assert.ok(Math.abs(C.win({ cp: 200 }) + C.win({ cp: -200 }) - 100) < 1e-6);
    assert.equal(C.win({ mate: 3 }), 100);
    assert.equal(C.win({ mate: -1 }), 0);
    assert.equal(C.win({ wp: 50 }), 50);
    assert.equal(C.winFor({ cp: 300 }, 'b'), 100 - C.win({ cp: 300 }));
  });

  it('formats evaluation text', () => {
    assert.equal(C.evText(null), '…');
    assert.equal(C.evText({ wp: 50 }), '½');
    assert.equal(C.evText({ wp: 100 }), '#');
    assert.equal(C.evText({ mate: 2 }), 'M2');
    assert.equal(C.evText({ mate: -3 }), '−M3');
    assert.equal(C.evText({ cp: 0 }), '0.0');
    assert.equal(C.evText({ cp: 150 }), '+1.5');
    assert.equal(C.evText({ cp: -230 }), '−2.3');
  });
});

describe('core: PGN parsing and replay', () => {
  it('splits multiple PGNs and strips BOM', () => {
    const out = C.splitPgn('\uFEFF' + OPERA + '\n\n' + OPERA);
    assert.equal(out.length, 2);
  });

  it('parses Opera Game and clocks', () => {
    const g = C.parseGame(OPERA);
    assert.equal(g.white, 'Paul Morphy');
    assert.equal(g.result, '1-0');
    assert.equal(g.moves.length, 33);
    assert.equal(C.replay(g).length, 33);
    assert.equal(g.clocks, null);

    const withClk = '[Result "*"]\n1. e4 {[%clk 0:03:00]} e5 {[%clk 0:02:58]} *';
    const gc = C.parseGame(withClk);
    assert.deepEqual(gc.clocks, ['0:03:00', '0:02:58']);
  });

  it('rejects unsupported variants and empty games', () => {
    assert.throws(() => C.parseGame('[Variant "Crazyhouse"]\n1. e4 e5'), /не поддерживается/);
    assert.throws(() => C.parseGame('[White "A"]\n*'), /нет ходов/);
  });
});

describe('core: phases, sacrifice, judge, accuracy, finish/refresh', () => {
  it('detects game phases from opening to endgame', () => {
    const g = C.parseGame(OPERA);
    const ph = C.phases(C.replay(g));
    assert.equal(ph[0], 0);
    assert.equal(ph.at(-1), 2);
  });

  it('classifies book, forced, best, blunder, miss, and brilliant moves', () => {
    const g = C.parseGame('[Result "*"]\n1. e4 e5 2. Nf3 *');
    const mvs = C.replay(g);
    const book = { [C.epd(mvs[0].after)]: ['B00', 'King Pawn'] };
    const ev = [
      { cp: 30, lines: [{ cp: 30, depth: 10, pv: ['e2e4'] }] },
      { cp: 25, lines: [{ cp: 25, depth: 10, pv: ['e7e5'] }] },
      { cp: 30, lines: [{ cp: 30, depth: 10, pv: ['g1f3'] }] },
      { cp: 25, lines: [{ cp: 25, depth: 10, pv: ['b8c6'] }] },
    ];
    assert.equal(C.judge(mvs, ev, 0, book, 0, true, 0).cls, 'book');
    assert.equal(C.judge(mvs, ev, 1, book, 0, false, 0).cls, 'best');

    // forced move: only legal reply to double/sole escape
    const fg = C.parseGame('[FEN "7k/8/8/8/8/8/6Q1/4K2R w - - 0 1"]\n[SetUp "1"]\n1. Qg7+ Kxg7 *');
    const fmvs = C.replay(fg);
    const fev = [
      { cp: 1000, lines: [{ cp: 1000, depth: 10, pv: ['g2g7'] }] },
      { cp: -500, lines: [{ cp: -500, depth: 10, pv: ['h8g7'] }] },
      { cp: -500, lines: [{ cp: -500, depth: 10, pv: ['e1d1'] }] },
    ];
    assert.equal(C.judge(fmvs, fev, 1, {}, 0, false, 2).cls, 'forced');

    // blunder: losing huge eval (played e4, best was d4)
    const bev = [
      { cp: 30, lines: [{ cp: 30, depth: 10, pv: ['d2d4'] }] },
      { cp: -600, lines: [{ cp: -600, depth: 10, pv: ['e7e5'] }] },
    ];
    assert.equal(C.judge([mvs[0]], bev, 0, {}, 0, false, 0).cls, 'blunder');

    // miss: opponent blundered (>=10) and we kept >=40% but lost >=10%
    const mev = [
      { cp: 400, lines: [{ cp: 400, depth: 10, pv: ['d2d4'] }] },
      { cp: 0, lines: [{ cp: 0, depth: 10, pv: ['e7e5'] }] },
    ];
    assert.equal(C.judge([mvs[0]], mev, 0, {}, 15, false, 0).cls, 'miss');
  });

  it('recognizes brilliant queen sacrifice in Opera Game (16. Qb8+)', () => {
    const g = C.parseGame(OPERA);
    const mvs = C.replay(g);
    const qb8 = mvs[30]; // 16. Qb8+
    const sac = C.sacrifice(qb8, mvs[29].before);
    assert.ok(sac);
    assert.equal(sac.piece, 'q');
    assert.equal(sac.sq, 'b8');
  });

  it('computes accuracy and runs finish/refresh', () => {
    const g = C.parseGame('[Result "*"]\n1. e4 e5 2. Nf3 Nc6 *');
    const ev = Array.from({ length: 5 }, (_, i) => ({
      cp: 20,
      lines: [{ cp: 20, depth: 8, pv: [g.moves[i] || 'a2a3'] }],
    }));
    const an = C.finish(g, ev, {});
    assert.equal(an.v, C.VERSION);
    assert.equal(C.VERSION, 4);
    assert.equal(an.acc.w, 100);
    assert.equal(an.acc.b, 100);
    g.an = { ...an, preset: 'normal', mz: { w: 1500, b: 1500 } };
    g.an.notes[0].hp = 42;
    C.refresh(g, {});
    assert.equal(g.an.notes[0].hp, 42);
    assert.equal(g.an.preset, 'normal');
  });

  it('exports annotated PGN that round-trips via parseGame', () => {
    const g = C.parseGame('[Event "Test"]\n[White "A"]\n[Black "B"]\n[TimeControl "180+2"]\n[Result "1-0"]\n1. e4 {[%clk 0:03:00]} e5 {[%clk 0:02:58]} 2. Qh5 {[%clk 0:02:55]} 1-0');
    g.an = {
      ev: [{ cp: 30 }, { cp: 25 }, { cp: 20 }, { cp: -150 }],
      notes: [
        { cls: 'book', text: 'Теория.' },
        { cls: 'best', text: 'Хорошо {очень}' },
        { cls: 'mistake', text: 'Рано вывел ферзя.' },
      ],
    };
    const pgn = C.exportPgn(g);
    assert.match(pgn, /\[Event "Test"\]/);
    assert.match(pgn, /\$2/);
    assert.match(pgn, /\[%eval -1\.50\]/);
    assert.match(pgn, /\[%clk 0:02:55\]/);
    assert.match(pgn, /Хорошо \(очень\)/);
    const rt = C.parseGame(pgn);
    assert.deepEqual(rt.moves, g.moves);
    assert.equal(rt.result, '1-0');
  });
});
