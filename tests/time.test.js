import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Tm from '../web/time.js';
import * as C from '../web/core.js';

describe('time: parseTc and limits', () => {
  it('parses base and increment time controls', () => {
    assert.deepEqual(Tm.parseTc('600'), { base: 600, inc: 0 });
    assert.deepEqual(Tm.parseTc('180+2'), { base: 180, inc: 2 });
    assert.equal(Tm.parseTc('1/86400'), null);
    assert.equal(Tm.parseTc(''), null);
  });

  it('computes sane thresholds', () => {
    const l = Tm.limits({ base: 600, inc: 0 });
    assert.ok(l.fast > 0 && l.fast < l.move && l.move < l.long);
    assert.ok(l.low > 0 && l.spare > l.low);
  });
});

describe('time: spent and note', () => {
  it('calculates per-move spent time and flags rushed blunders', () => {
    const g = C.parseGame('[TimeControl "600"]\n[Result "*"]\n1. e4 {[%clk 0:09:59]} e5 {[%clk 0:09:58]} 2. Qh5 {[%clk 0:09:58]} Nc6 {[%clk 0:09:55]} *');
    g.hero = 'w';
    g.an = {
      ev: [{ cp: 30 }, { cp: 25 }, { cp: 20 }, { cp: -400 }, { cp: -380 }],
      notes: [
        { cls: 'book', loss: 0 },
        { cls: 'book', loss: 0 },
        { cls: 'blunder', loss: 40, hb: 10 },
        { cls: 'best', loss: 0, hb: 60 },
      ],
    };
    const sp = Tm.spent(g);
    assert.equal(sp[0].t, 1);
    assert.equal(sp[0].left, 600);
    assert.equal(sp[2].t, 1);
    assert.equal(sp[2].left, 599);
    assert.match(Tm.note(g, 2), /сек|Спешить|спешке/);
    assert.equal(Tm.took(g, 0), ', 1 с');
  });

  it('returns null summary when fewer than 3 games', () => {
    assert.equal(Tm.summary([]), null);
  });
});
