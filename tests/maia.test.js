import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { adjustRating, nearest } from '../web/maia.js';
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
