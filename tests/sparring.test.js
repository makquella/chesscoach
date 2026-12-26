import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { biasPolicy, isBlunderDrop } from '../web/play.js';
import { conversionPositions } from '../web/endings-ui.js';
import * as C from '../web/core.js';

describe('play: biasPolicy and isBlunderDrop', () => {
  it('boosts bad replies by 2.5x and normalizes to ~100%', () => {
    const out = biasPolicy([['e7e5', 50], ['c7c5', 50]], new Set(['c7c5']));
    assert.equal(out[0][0], 'c7c5');
    assert.ok(out[0][1] > out[1][1] * 2.4);
    const sum = out.reduce((s, x) => s + x[1], 0);
    assert.ok(Math.abs(sum - 100) < 0.1);
  });

  it('detects blunder drops accurately', () => {
    assert.equal(isBlunderDrop(60, 40), true);
    assert.equal(isBlunderDrop(50, 40), false);
    assert.equal(isBlunderDrop(20, 2), false); // already completely lost
  });
});

describe('endings-ui: conversionPositions', () => {
  it('extracts peak winning position from non-won games only', () => {
    const lost = C.parseGame('[Result "0-1"]\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 0-1');
    lost.id = 'l1'; lost.hero = 'w';
    lost.an = { ev: [{ cp: 30 }, { cp: 20 }, { cp: 600 }, { cp: 500 }, { cp: -400 }, { cp: -500 }, { cp: -600 }], notes: Array(6).fill({ cls: 'good', loss: 0 }) };

    const won = C.parseGame('[Result "1-0"]\n1. e4 e5 2. Nf3 Nc6 1-0');
    won.id = 'w1'; won.hero = 'w';
    won.an = { ev: [{ cp: 600 }, { cp: 600 }, { cp: 600 }, { cp: 600 }, { cp: 600 }], notes: Array(4).fill({ cls: 'best', loss: 0 }) };

    const cv = conversionPositions([lost, won]);
    assert.equal(cv.length, 1);
    assert.equal(cv[0].g.id, 'l1');
    assert.equal(cv[0].i, 2);
    assert.equal(cv[0].goal, 'win');
    assert.equal(cv[0].conv, true);
  });
});
