import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Risk from '../web/risk.js';
import * as C from '../web/core.js';

const PGN = '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Nxd4 5. Qxd4 d6 6. Bc4 Nf6 7. Nc3 Be7 8. Bg5 O-O 9. O-O-O Be6 10. Bxe6 fxe6 11. Qc4 Qd7 12. Bxf6 Bxf6 13. Qxe6+ Qxe6 14. Rd3 Bxc3 15. Rxc3 Qxe4 *';

// Белые ошибаются только сразу после взятия или шаха соперника.
function game(id) {
  const g = C.parseGame(PGN);
  g.id = id; g.hero = 'w';
  const mvs = C.replay(g);
  const ev = mvs.map(() => ({ cp: 20 })); ev.push({ cp: 20 });
  const notes = mvs.map((m, i) => {
    const prev = mvs[i - 1], reply = prev && (prev.captured || /[+#]/.test(prev.san));
    return { cls: i < 2 ? 'book' : m.color === 'w' && reply ? 'blunder' : 'good', ph: i < 16 ? 0 : 1 };
  });
  g.an = { ev, notes };
  return g;
}

describe('risk: situations', () => {
  it('marks own moves that answer a capture or check', () => {
    const s = Risk.situations(game('a'));
    assert.ok(s.length >= 10);
    assert.ok(s.every(x => !x.bad || x.keys.includes('reply')));
    assert.ok(s.some(x => x.keys.includes('reply')) && s.some(x => !x.keys.includes('reply')));
  });
  it('skips unanalysed games and opponent moves', () => {
    assert.deepEqual(Risk.situations({ hero: 'w' }), []);
    const g = game('b'); g.hero = 'b';
    assert.ok(Risk.situations(g).every(x => !x.bad));
  });
});

describe('risk: profile', () => {
  it('needs enough moves and at least one mistake', () => {
    assert.equal(Risk.profile([game('a')]), null);
    assert.equal(Risk.profile([]), null);
  });
  it('finds the situation where mistakes cluster', () => {
    const p = Risk.profile([1, 2, 3, 4, 5, 6].map(i => game('g' + i)));
    assert.ok(p.moves >= 60);
    assert.equal(p.risky[0].key, 'reply');
    assert.ok(p.risky[0].rr > 1.3);
    assert.ok(p.rows.every((r, i, a) => i === 0 || a[i - 1].rr >= r.rr));
  });
});

describe('risk: live warning', () => {
  it('reads phase, reply and time trouble from the live position', () => {
    const keys = Risk.liveKeys({ fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', last: { san: 'Nxe5', captured: 'p' }, ply: 6, left: 5, tc: { base: 180, inc: 0 } });
    assert.deepEqual(keys.sort(), ['low', 'ph:0', 'reply']);
    const end = Risk.liveKeys({ fen: '8/5k2/8/8/8/8/2R5/4K3 w - - 0 50', last: { san: 'Kf7' }, ply: 98, left: 100, tc: { base: 180, inc: 0 } });
    assert.deepEqual(end, ['ph:2']);
  });
  it('warns only for risky situations', () => {
    const p = Risk.profile([1, 2, 3, 4, 5, 6].map(i => game('g' + i)));
    assert.match(Risk.warn(p, ['ph:0', 'reply']), /сразу после взятия или шаха соперника ты ошибаешься в \d,\d раза чаще/);
    assert.equal(Risk.warn(p, ['ph:2']), null);
    assert.equal(Risk.warn(null, ['reply']), null);
  });
});
