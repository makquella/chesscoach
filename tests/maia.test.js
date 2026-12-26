import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { adjustRating, nearest, skipMaia, maia } from '../web/maia.js';
import { engineStrengthCommands } from '../web/engine.js';

describe('maia: adjustRating', () => {
  it('applies chess.com to Lichess offset and leaves Lichess ratings unchanged', () => {
    assert.equal(adjustRating(1500, false), 1500);
    assert.equal(adjustRating(1200, true), 1450);
    assert.equal(adjustRating(1300, true), 1550);
    assert.equal(adjustRating(1800, true), 1900);
    assert.equal(adjustRating(2100, true), 2100);
    assert.equal(nearest(adjustRating(1200, true)), 1500);
  });
});

describe('maia: skipMaia and LRU cache', () => {
  it('skips book and forced notes only', () => {
    assert.equal(skipMaia({ cls: 'book' }), true);
    assert.equal(skipMaia({ cls: 'forced' }), true);
    assert.equal(skipMaia({ cls: 'good' }), false);
    assert.equal(skipMaia({ cls: 'blunder' }), false);
    assert.equal(skipMaia(null), false);
  });

  it('tracks hits and clears cache cleanly', async () => {
    maia.clearCache();
    assert.deepEqual(maia.stats, { hits: 0, misses: 0 });
    maia.dead = 'offline';
    const r = await maia.policy(1500, 'startpos', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');
    assert.equal(r, null);
    // Cache hit returns pre-populated entry even if backend is dead
    maia.cache.set('1500|rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', [['e2e4', 35]]);
    const hit = await maia.policy(1500, 'startpos', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');
    assert.deepEqual(hit, [['e2e4', 35]]);
    assert.equal(maia.stats.hits, 1);
    maia.clearCache();
    assert.equal(maia.cache.size, 0);
    maia.dead = '';
  });
});

describe('engine: engineStrengthCommands', () => {
  it('resets strength limits when elo is 0', () => {
    assert.deepEqual(engineStrengthCommands(0), [
      'setoption name UCI_LimitStrength value false',
      'setoption name Skill Level value 20',
    ]);
  });

  it('uses UCI_Elo for 1320..3190 and Skill Level below 1320', () => {
    assert.deepEqual(engineStrengthCommands(1500), [
      'setoption name Skill Level value 20',
      'setoption name UCI_LimitStrength value true',
      'setoption name UCI_Elo value 1500',
    ]);
    assert.deepEqual(engineStrengthCommands(1100), [
      'setoption name UCI_LimitStrength value false',
      'setoption name Skill Level value 3',
    ]);
  });
});
