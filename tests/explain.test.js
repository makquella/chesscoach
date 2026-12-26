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

  it('detects double check and discovered check even when moving piece can be captured', () => {
    // White knight on e4 moves to f6 giving check, discovering check from rook on e1 to king on e8
    const dbl = E.motif('4k3/8/8/8/4N3/8/8/4R2K w - - 0 1', 'e4f6');
    assert.equal(dbl?.kind, 'doubleCheck');
    assert.equal(dbl?.by.length, 2);

    // Discovered check from rook on e1 when knight moves to c5 (doesn't check e8 itself)
    const dch = E.motif('4k3/8/1p6/8/4N3/8/8/4R2K w - - 0 1', 'e4c5');
    assert.equal(dch?.kind, 'disc');
    assert.equal(dch?.check, true);
  });

  it('detects overloaded defender', () => {
    // Black queen on d6 is the sole defender of rook on d8 and bishop on b6; white moves Rc6? Wait let's use exact geometry:
    // White rook on d1, white queen on b1, black king on h8, black queen on d6 defending rook on d8 and knight on b6 -> white plays Bxb6? Better: white pawn/bishop attacks b6 while Rd1 already attacks d8?
    // Position: 3rk3/8/1n1q4/8/8/8/8/3R2BK w - - 0 1
    // No: d6 defends b6 and d8? Wait d6 defends d8 along d-file, b6 along 6th rank.
    // White rook d1 attacks d8 (blocked by d6). Wait put white rook on c8? No, simple:
    // 7k/3r4/8/3q4/3R4/8/5N2/7K -> let's test bishop attacking one piece while another is attacked:
    // Black queen on c7 uniquely defends black rook on c5 and black knight on f7.
    // White rook on c1 attacks c5 (if unobstructed — so put white rook on a5 attacking c5!).
    // White bishop moves from e6? No, white knight on e5? Moves to d7?
    // Cleanest: 6k1/2q2n2/8/R1r5/8/8/8/1B5K w - - 0 1 -> wait queen c7 defends c5 (yes) and f7 (yes). Move b1-h7? No, b1-f5? No. Move b1-g6 attacks f7!
    // Check black attackers on f7: only c7 queen (g8 king is on g8, also defends f7!). Put black king on h8 so only Qc7 defends f7!
    // Check white attackers on f7 after Bg6: Bg6. Wait can black pawn/queen capture Bg6? No pawns, Qc7 can't go to g6 (c7->g6 not diagonal).
    // Check black attackers on c5: only Qc7. White attackers on c5: Ra5.
    const ov = E.motif('7k/2q2n2/8/R1r5/8/8/8/1B5K w - - 0 1', 'b1g6');
    assert.equal(ov?.kind, 'overload');
    assert.equal(ov?.defender.type, 'q');
    assert.equal(ov?.targets.length, 2);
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

it('рокировка с шахом — не вскрытый шах', () => {
  const m = E.motif('5k2/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1');
  assert.ok(!m || m.kind !== 'disc', 'рокировка помечена как вскрытый шах');
});
