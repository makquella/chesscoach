import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../web/lib/chess.js';
import * as Calc from '../web/calc.js';

describe('calc: flipTurn', () => {
  it('flips side to move and clears en passant square', () => {
    const out = Calc.flipTurn('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
    assert.ok(out);
    assert.equal(out.split(' ')[1], 'w');
    assert.equal(out.split(' ')[3], '-');
  });

  it('returns null if flipping leaves the opponent in check', () => {
    assert.equal(Calc.flipTurn('4k3/8/8/8/8/8/8/4R2K b - - 0 1'), null);
  });
});

describe('calc: QUIET_FALLBACK and quietPositions', () => {
  it('contains 10 valid legal chess positions', () => {
    assert.equal(Calc.QUIET_FALLBACK.length, 10);
    for (const fen of Calc.QUIET_FALLBACK) {
      const ch = new Chess(fen);
      assert.ok(ch.moves().length > 0);
    }
  });

  it('returns fallback positions when no games provided', () => {
    const qs = Calc.quietPositions([]);
    assert.equal(qs.length, 10);
  });
});

describe('calc: checkBlindLine', () => {
  it('validates exact lines, wrong step index, and alternative checkmate', () => {
    assert.deepEqual(Calc.checkBlindLine(['e2e4', 'e7e5', 'g1f3'], ['e2e4', 'e7e5', 'g1f3']), { ok: true, wrongAt: -1 });
    assert.deepEqual(Calc.checkBlindLine(['e2e4', 'e7e5', 'g1f3'], ['e2e4', 'c7c5', 'g1f3']), { ok: false, wrongAt: 1 });
    // Alternative mate on last move: Qf7-g7# vs Qf7-f8#
    const mateFen = '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1';
    assert.deepEqual(Calc.checkBlindLine(['f7g7'], ['f7f8'], mateFen), { ok: true, wrongAt: -1 });
  });
});
