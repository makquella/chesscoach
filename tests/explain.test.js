import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../web/lib/chess.js';
import * as E from '../web/explain.js';

describe('explain: see', () => {
  it('evaluates hanging piece and protected capture', () => {
    const hanging = new Chess('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1');
    assert.equal(E.see(hanging, 'd5'), 3);

    const defended = new Chess('4k3/8/4p3/3n4/8/8/8/3QK3 w - - 0 1');
    assert.equal(E.see(defended, 'd5'), 0); // Qxd5? exd5 loses Q for N
  });
});

describe('explain: motif', () => {
  it('detects knight fork', () => {
    const m = E.motif('8/2q1k3/8/8/8/2N5/8/4K3 w - - 0 1', 'c3d5');
    assert.ok(m);
    assert.equal(m.kind, 'fork');
    assert.ok(m.targets.some(t => t.type === 'k'));
    assert.ok(m.targets.some(t => t.type === 'q'));
  });

  it('detects bishop pin', () => {
    const realPin = E.motif('4k3/8/2r5/8/8/8/4B3/4K3 w - - 0 1', 'e2b5');
    assert.ok(realPin);
    assert.equal(realPin.kind, 'pin');
    assert.equal(realPin.front.type, 'r');
    assert.equal(realPin.back.type, 'k');
  });

  it('detects skewer', () => {
    const realSk = E.motif('4q3/8/8/4k3/8/8/8/R6K w - - 0 1', 'a1e1');
    assert.ok(realSk);
    assert.equal(realSk.kind, 'skewer');
    assert.equal(realSk.front.type, 'k');
    assert.equal(realSk.back.type, 'q');
  });

  it('detects discovered attack', () => {
    const disc = E.motif('4q2k/8/8/8/4N3/8/8/4R2K w - - 0 1', 'e4f6');
    assert.ok(disc);
    assert.equal(disc.kind, 'disc');
    assert.equal(disc.target.type, 'q');
  });

  it('detects back-rank mate and smothered mate', () => {
    const back = E.motif('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8');
    assert.equal(back?.kind, 'mate');
    assert.equal(back?.pattern, 'back');

    const mateSm = E.motif('6rk/6pp/8/6N1/8/8/8/7K w - - 0 1', 'g5f7');
    assert.equal(mateSm?.kind, 'mate');
    assert.equal(mateSm?.pattern, 'smother');
  });
});

describe('explain: idea and why', () => {
  it('explains castling in Russian', () => {
    assert.match(E.idea('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1', 0), /короля|ладью/);
  });

  it('produces hanging-piece explanation via why()', () => {
    const ch = new Chess('4r2k/8/8/8/8/8/8/3Q3K w - - 0 1');
    const m = ch.move('Qe2');
    const res = E.why({
      mvs: [m], i: 0, phase: 2,
      line: ['e8e2'], best: ['d1d8'],
      down: -9, up: 0, mateFor: 0, mateHad: 0, wa: 90, wb: 5, drawn: false,
    });
    assert.equal(res.theme, 'hung');
    assert.match(res.text, /ферз/i);
  });
});
