import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../web/struct.js';
import * as C from '../web/core.js';

describe('struct: classify', () => {
  const cases = [
    ['french', 'w', 'r1bqkbnr/pp3ppp/2n1p3/2ppP3/3P4/2P2N2/PP3PPP/RNBQKB1R b KQkq - 0 5'],
    ['iqp', 'w', 'r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 0 10'],
    ['iqp', 'b', 'r1bq1rk1/pp3ppp/2nb1n2/3p4/8/2N1PN2/PP2BPPP/R2QKB1R w KQ - 0 10'],
    ['carlsbad', 'w', 'r1bq1rk1/pp2bppp/2p2n2/3p4/3P4/2NBPN2/PP3PPP/R2QK2R w KQ - 0 10'],
    ['maroczy', 'w', 'r1bqk2r/pp2ppbp/2np1np1/8/2PNP3/2N5/PP2BPPP/R1BQK2R w KQkq - 0 8'],
    ['open', null, 'r1bqk2r/ppp2ppp/2n2n2/2b5/2B5/2N2N2/PPP2PPP/R1BQK2R w KQkq - 0 7'],
  ];
  for (const [key, owner, fen] of cases) it(`finds ${key} for ${owner}`, () => assert.deepEqual(S.classify(fen), { key, owner }));
  it('returns null for the starting position', () => assert.equal(S.classify('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), null));
  it('has plans for every structure and both sides', () => {
    for (const s of Object.values(S.STRUCTS)) { assert.equal(s.own.length, 3); assert.equal(s.vs.length, 3); }
  });
});

const TARRASCH = '1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5 5. Nf3 Nc6 6. g3 Nf6 7. Bg2 Be7 8. O-O O-O 9. dxc5 Bxc5 10. Bg5 d4 11. Bxf6 Qxf6 12. Nd5 Qd8 13. Nd2 Re8 14. Rc1 Bb6';
function game(id, hero, result) {
  const g = C.parseGame(`[Result "${result}"]\n${TARRASCH} ${result}`);
  Object.assign(g, { id, hero, ts: id.length });
  return g;
}

describe('struct: games', () => {
  it('finds the structure that holds after the opening', () => {
    const s = S.ofGame(game('a', 'w', '1-0'));
    assert.equal(s.key, 'iqp'); assert.equal(s.owner, 'b');
    assert.ok(s.ply >= S.FROM && s.fen);
  });
  it('summarises by structure and role with score', () => {
    const l = S.summary([game('a', 'b', '0-1'), game('bb', 'b', '1-0'), game('ccc', 'b', '1/2-1/2'), game('d', 'w', '1-0')]);
    assert.equal(l.length, 1);
    assert.deepEqual([l[0].key, l[0].role, l[0].n, l[0].pct], ['iqp', 'own', 3, 50]);
    assert.equal(l[0].games[0].id, 'ccc');
    assert.equal(S.plans(l[0])[0], S.STRUCTS.iqp.own[0]);
  });
  it('puts a losing structure first', () => {
    const a = { key: 'iqp', n: 5, f: 5, pct: 70 }, b = { key: 'french', n: 3, f: 3, pct: 20 };
    assert.deepEqual(S.order([a, b]).map(e => e.key), ['french', 'iqp']);
  });
});
