import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../web/lib/chess.js';
import * as C from '../web/core.js';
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

// Позиции из живых партий Lichess; линии посчитал Stockfish, глубже проверены отдельно.
describe('explain: потеря и выигрыш пешки видны в линии', () => {
  const ev = (fen, san, a, b) => {
    const ch = new Chess(fen), m = ch.move(san), line = (cp, pv) => ({ cp, lines: [{ cp, depth: 20, pv: pv.split(' ') }] });
    return C.judge([m], [line(...a), line(...b)], 0, {}, 0, false, 1);
  };
  it('упущенная пешка: называет её и показывает линию до взятия', () => {
    const n = ev('r2qkbnr/pp2pppp/2np4/2p5/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 2 5', 'h3',
      [150, 'c4f7 e8f7 f3g5 f7e8 d1g4 g8f6 g4e2'], [20, 'g4f3 d1f3 e7e6 d2d3 a7a6 c4b3 c6d4']);
    assert.equal(n.theme, 'missed');
    assert.match(n.text, /выиграть пешку: 5\. ♗xf7\+ ♔xf7 6\. ♘g5\+ ♔e8 7\. ♕xg4\.$/);
  });
  it('потерянная пешка: линия кончается взятием, дальше ход сильнее', () => {
    const n = ev('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQ1RK1 b kq - 0 5', 'O-O',
      [-30, 'f6e4 c4d5 e4f6 d5c6 d7c6 f3e5 c5d6'], [90, 'd2d4 c5e7 d4d5 c6b8 f3e5 d7d6 e5f3']);
    assert.equal(n.theme, 'allowed');
    assert.match(n.text, /^Ход теряет пешку: 6\. d4 ♗e7 7\. d5 ♘b8 8\. ♘xe5\. /);
  });
  it('пешку берут первым же ходом: остаётся короткая фраза без линии', () => {
    const n = ev('rn1qkb1r/ppp2ppp/3p1n2/4p3/4P1b1/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4', 'a3',
      [40, 'h2h3 g4f3 d1f3 b8c6'], [-80, 'f6e4 d2d3 e4f6 c1g5']);
    assert.doesNotMatch(n.text, /теряет/);
  });
  it('соперник взял, а ты не забрал в ответ', () => {
    const ch = new Chess('rnbqkbnr/ppp1pppp/8/3p4/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 1 2'), a = ch.move('dxe4'), m = ch.move('a3');
    const e = (cp, pv) => ({ cp, lines: [{ cp, depth: 20, pv }] });
    const n = C.judge([a, m], [e(0, ['d5e4']), e(40, ['c3e4', 'g8f6', 'e4f6', 'e7f6']), e(-90, ['g8f6', 'f2f3', 'e7e5'])], 1, {}, 0, false, 0);
    assert.equal(n.theme, 'missed');
    assert.match(n.text, /взял на e4, и нужно было забрать в ответ: ♘xe4\./);
  });
  it('swing считает, сколько ходов до последнего взятия и были ли это только пешки', () => {
    const fen = 'r2qkbnr/pp2pppp/2np4/2p5/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 2 5', s = C.swing(fen, 'c4f7 e8f7 f3g5 f7e8 d1g4 g8f6 g4e2'.split(' '), 'w');
    assert.deepEqual([s.v, s.n, s.big], [1, 5, 0]);
  });
});

it('рокировка с шахом — не вскрытый шах', () => {
  const m = E.motif('5k2/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1');
  assert.ok(!m || m.kind !== 'disc', 'рокировка помечена как вскрытый шах');
});
