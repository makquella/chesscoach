import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../web/repertoire.js';
import * as C from '../web/core.js';

function makeGame(id, pgn, hero, blunderIdx, bestUci) {
  const g = C.parseGame(pgn);
  g.id = id;
  g.hero = hero;
  const mvs = C.replay(g);
  const ev = mvs.map((_, i) => ({ cp: 20, lines: [{ cp: 20, depth: 10, pv: [i === blunderIdx ? bestUci : mvs[i].lan] }] }));
  ev.push({ cp: 20, lines: [{ cp: 20, depth: 10, pv: ['a2a3'] }] });
  const notes = mvs.map((_, i) => ({
    cls: i < blunderIdx ? 'book' : i === blunderIdx ? 'blunder' : 'good',
    loss: i === blunderIdx ? 25 : 0,
  }));
  g.an = { ev, notes, acc: { w: 70, b: 80 }, v: C.VERSION };
  return g;
}

describe('repertoire: build', () => {
  it('builds opening tree and deduplicates holes by EPD', () => {
    const g1 = makeGame('g1', '[Result "0-1"]\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 0-1', 'w', 2, 'g1f3');
    const g2 = makeGame('g2', '[Result "0-1"]\n1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 0-1', 'w', 2, 'g1f3');
    const { tree, holes } = R.build([g1, g2]);
    assert.equal(tree.w.n, 2);
    assert.equal(tree.w.kids.get('e2e4').n, 2);
    assert.equal(holes.length, 1);
    assert.equal(holes[0].games, 2);
    assert.equal(holes[0].usual.san, 'Qh5');
    assert.equal(holes[0].best, 'g1f3');
  });
});
