import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { visualShapes } from '../web/xai.js';

describe('xai: visualShapes', () => {
  it('returns empty array on invalid FEN', () => {
    assert.deepEqual(visualShapes('not-a-fen', 'e2e4', null, 'e2e4', 1), []);
  });

  it('draws ray/rings for a pin motif', () => {
    // d7 pawn is gone so Bb5 genuinely pins knight c6 to Black king e8
    const fen = 'r1bqkbnr/ppp2ppp/2np4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4';
    const shapes = visualShapes(fen, 'a2a3', { theme: 'plan' }, 'f1b5', 0);
    assert.ok(shapes.length >= 2);
    assert.ok(shapes.some(s => s.orig === 'c6' || s.orig === 'e8' || s.dest === 'e8'));
  });

  it('draws warning halo on king for mateIn/back themes', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1';
    const shapes = visualShapes(fen, 'e1e2', { theme: 'back' }, 'e1e8', 2);
    assert.ok(shapes.some(s => s.orig === 'g1' && s.customSvg?.html?.includes('rect')));
  });

  it('draws ring for hanging/guard themes', () => {
    // White moves Qh5 hanging queen? Use a simple bishop left attacked
    const fen = '4k3/8/8/3b4/8/8/4N3/4K3 b - - 0 1';
    const shapes = visualShapes(fen, 'd5e4', { theme: 'hung' }, 'd5c6', 2);
    assert.ok(shapes.some(s => s.customSvg?.html?.includes('circle')));
  });

  it('draws rule-of-the-square shapes in pawn endgame', () => {
    const fen = '8/8/8/P7/8/8/7k/4K3 w - - 0 1';
    const shapes = visualShapes(fen, 'a5a6', { theme: 'endgame' }, 'a5a6', 2);
    assert.ok(shapes.some(s => s.orig === 'a8' && s.customSvg));
    assert.ok(shapes.some(s => s.orig === 'a6' && s.dest === 'a8'));
  });
});
