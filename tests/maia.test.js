import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { adjustRating, nearest, skipMaia, maia, FOES, nearestFoe, foePolicy, foeFromEval, draw } from '../web/maia.js';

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

describe('maia: сила соперника', () => {
  // Типичная позиция: главный ход, два разумных, зевок и ход, который почти никто не сыграет.
  const P = [['e2e4', 60], ['d2d4', 25], ['g1f3', 12], ['f2f3', 2.8], ['g2g4', .2]], top = (l, web) => foePolicy(P, l, web)[0][1];

  it('чем выше уровень, тем чаще главный ход и тем реже зевок, и в программе, и в браузере', () => {
    for (const nets of [l => l === 1100 || l < 1100, l => l >= 1200]) { // внутри одной сети порядок строгий
      const ls = FOES.filter(nets);
      for (let i = 1; i < ls.length; i++) {
        assert.ok(top(ls[i], false) > top(ls[i - 1], false), `${ls[i]} против ${ls[i - 1]}`);
        assert.ok(foePolicy(P, ls[i], false)[3][1] < foePolicy(P, ls[i - 1], false)[3][1]);
      }
    }
    assert.ok(top(600, true) < top(900, true) && top(900, true) < top(1300, true));
    assert.ok(top(1400, true) < top(1600, true) && top(1700, true) < top(1900, true));
  });

  it('вероятности в сумме дают 100, а ходы реже 0,4% отброшены', () => {
    for (const l of FOES) {
      const p = foePolicy(P, l, false);
      assert.ok(Math.abs(p.reduce((s, x) => s + x[1], 0) - 100) < 1e-9);
      assert.ok(!p.some(x => x[0] === 'g2g4'));
    }
    assert.deepEqual(foePolicy([['a2a3', .1]], 900, false), [['a2a3', 100]]);
    assert.deepEqual(foePolicy(null, 900), []);
  });

  it('уровни от 600 до 1900, сети ниже 1100 нет', async () => {
    assert.deepEqual([FOES[0], FOES.at(-1), FOES.length], [600, 1900, 14]);
    assert.equal(nearestFoe(230), 600);
    assert.equal(nearestFoe(849), 800);
    assert.equal(nearestFoe(2500), 1900);
    assert.equal(nearest(600), 1100);
    maia.clearCache(); maia.dead = 'offline';
    maia.cache.set('1100|x', [['e2e4', 35]]);
    assert.deepEqual(await maia.policy(700, 'startpos', 'x'), [['e2e4', 35]]);
    maia.clearCache(); maia.dead = '';
  });

  it('запасной соперник: слабый уровень чаще отдаёт фигуру, лучший ход всё равно самый частый', () => {
    const L = [{ uci: 'e2e4', win: 55 }, { uci: 'd2d4', win: 54 }, { uci: 'f2f3', win: 40 }, { uci: 'd1h5', win: 12 }];
    const at = l => Object.fromEntries(foeFromEval(L, l));
    assert.ok(at(600).d1h5 > at(1200).d1h5 && at(1200).d1h5 > at(1900).d1h5);
    assert.equal(foeFromEval(L, 600)[0][0], 'e2e4');
    assert.ok(at(1900).f2f3 < 2);
  });

  it('draw выбирает ход по вероятностям', () => {
    const p = [['a', 70], ['b', 30]];
    assert.equal(draw(p, () => 0), 'a');
    assert.equal(draw(p, () => .69), 'a');
    assert.equal(draw(p, () => .71), 'b');
    assert.equal(draw([], () => .5), undefined);
  });
});
