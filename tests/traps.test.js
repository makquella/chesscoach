import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../web/lib/chess.js';
import { TRAPS } from '../web/traps.js';

describe('traps', () => {
  it('contains 12 unique traps with legal PGN sequences', () => {
    assert.equal(TRAPS.length, 12);
    const ids = new Set();
    for (const tr of TRAPS) {
      assert.ok(tr.id && !ids.has(tr.id), `duplicate or empty id: ${tr.id}`);
      ids.add(tr.id);
      assert.ok(tr.side === 'w' || tr.side === 'b', `invalid side for ${tr.id}`);
      assert.ok(tr.name && tr.idea && tr.pgn);
      const ch = new Chess();
      const moves = tr.pgn.split(/\s+/).filter(Boolean);
      assert.ok(moves.length >= 6, `too short trap: ${tr.id}`);
      for (const san of moves) {
        const res = ch.move(san);
        assert.ok(res, `illegal move ${san} in trap ${tr.id}`);
      }
    }
  });
});
