import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../web/lib/chess.js';
import { POLICY_MAP, MOVE_TO_IDX, encodePosition, moveToPolicyKey, decodePolicy } from '../web/lc0-codec.js';

describe('lc0-codec: POLICY_MAP', () => {
  it('contains exactly 1858 unique moves', () => {
    assert.equal(POLICY_MAP.length, 1858);
    assert.equal(MOVE_TO_IDX.size, 1858);
  });

  it('maps every legal move in start, black, castling, and promotion positions', () => {
    const fens = [
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
      'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1',
      '1r6/P7/8/8/8/8/7k/4K3 w - - 0 1',
      '4k3/7K/8/8/8/8/p7/1R6 b - - 0 1',
    ];
    for (const fen of fens) {
      const ch = new Chess(fen);
      const isBlack = ch.turn() === 'b';
      for (const mv of ch.moves({ verbose: true })) {
        const key = moveToPolicyKey(mv, isBlack);
        const idx = MOVE_TO_IDX.get(key);
        assert.notEqual(idx, undefined, `missing policy index for ${mv.lan} (key=${key}) in ${fen}`);
        assert.ok(idx >= 0 && idx < 1858);
      }
    }
  });
});

describe('lc0-codec: encodePosition', () => {
  it('encodes 112 classical planes accurately for White and Black', () => {
    const w = encodePosition('startpos');
    assert.ok(w instanceof Float32Array);
    assert.equal(w.length, 112 * 64);
    // White pawn on e2 (plane 0, r=1, f=4)
    assert.equal(w[0 * 64 + 1 * 8 + 4], 1);
    // Black king on e8 (plane 11, r=7, f=4)
    assert.equal(w[11 * 64 + 7 * 8 + 4], 1);
    // Castling planes 104..107 all 1
    for (const p of [104, 105, 106, 107]) assert.equal(w[p * 64], 1);
    // Side to move plane 108 = 0 for White, rule50 109 = 0, plane 110 = 0, plane 111 = 1
    assert.equal(w[108 * 64], 0);
    assert.equal(w[109 * 64], 0);
    assert.equal(w[110 * 64], 0);
    assert.equal(w[111 * 64], 1);

    // Black to move after 1. e4 with rule50=7
    const b = encodePosition('fen rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b Kq - 7 1');
    // Black is mirrored: Black pawn on e7 sits at r=1, f=4 in "our" pawn plane (0)
    assert.equal(b[0 * 64 + 1 * 8 + 4], 1);
    // White pawn on e4 sits at mirrored r=4, f=4 in "their" pawn plane (6)
    assert.equal(b[6 * 64 + 4 * 8 + 4], 1);
    // Castling for Black: ourQ (q)=1 (104), ourK (k)=0 (105), theirQ (Q)=0 (106), theirK (K)=1 (107)
    assert.equal(b[104 * 64], 1);
    assert.equal(b[105 * 64], 0);
    assert.equal(b[106 * 64], 0);
    assert.equal(b[107 * 64], 1);
    // Side to move plane 108 = 1, raw integer rule50 = 7
    assert.equal(b[108 * 64], 1);
    assert.equal(b[109 * 64], 7);
    assert.equal(b[110 * 64], 0);
    assert.equal(b[111 * 64], 1);
  });

  it('keeps history planes oriented from the current player perspective', () => {
    const pos = 'startpos moves e2e4';
    const x = encodePosition(pos);
    // At i=1 (previous position, startpos), current player is Black -> White pawn e2 is in "their" pawns (plane 13+6=19), mirrored r=6, f=4
    assert.equal(x[(13 + 6) * 64 + 6 * 8 + 4], 1);
    assert.equal(x[(13 + 0) * 64 + 6 * 8 + 4], 0);
  });
});

describe('lc0-codec: decodePolicy', () => {
  it('masks illegal moves, translates castling and Black coordinates, and normalizes to 100%', () => {
    const logits = new Float32Array(1858);
    // Boost Black castling e8g8 (LC0 key when flipped: e1h1)
    const pos = 'fen r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1';
    logits[MOVE_TO_IDX.get('e1h1')] = 8;
    // Also put huge logit on illegal move d1d8 (no piece on d8 for Black)
    logits[MOVE_TO_IDX.get('d1d8')] = 100;

    const out = decodePolicy(logits, pos);
    assert.ok(out.length > 0);
    assert.equal(out[0][0], 'e8g8');
    assert.ok(!out.some(([u]) => u === 'd8d1' || u === 'd1d8'));
    const total = out.reduce((s, [, p]) => s + p, 0);
    assert.ok(Math.abs(total - 100) < 1e-4, `expected ~100%, got ${total}`);
  });
});
