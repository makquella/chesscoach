import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../web/fusion.js';
import * as C from '../web/core.js';

describe('fusion: entropy', () => {
  it('returns 0 for empty or deterministic distribution and higher for spread moves', () => {
    assert.equal(F.entropy([]), 0);
    assert.equal(F.entropy([['e2e4', 100]]), 0);
    const flat = F.entropy([['e2e4', 25], ['d2d4', 25], ['c2c4', 25], ['g1f3', 25]]);
    assert.ok(Math.abs(flat - 2) < 0.01);
  });
});

describe('fusion: complexity', () => {
  it('classifies computer nitpick, human miss, and critical point', () => {
    const ev = { lines: [{ cp: 100, pv: ['e2e4'] }, { cp: -250, pv: ['a2a3'] }] };
    assert.equal(F.complexity(ev, { cls: 'mistake', hb: 1.5, hp: 35, ht: [['e2e4', 2], ['a2a3', 35]] }, 'w').tag, 'computer');
    assert.equal(F.complexity(ev, { cls: 'blunder', hb: 58, hp: 4, ht: [['e2e4', 58], ['a2a3', 4]] }, 'w').tag, 'human');
    assert.equal(F.complexity(ev, { cls: 'best', hb: 30, hp: 30, ht: [['e2e4', 30], ['d2d4', 30], ['c2c4', 25]] }, 'w').tag, 'critical');
  });
});

describe('fusion: trapScore', () => {
  it('identifies practical traps where human expected score exceeds SF eval', () => {
    const res = F.trapScore([
      { uci: 'f1c4', san: 'Bc4', sfWin: 58, replies: [{ uci: 'f8c5', san: 'Bc5', pct: 80, winAfter: 58 }, { uci: 'g8f6', san: 'Nf6', pct: 20, winAfter: 60 }] },
      { uci: 'g1f3', san: 'Ng5', sfWin: 52, replies: [{ uci: 'd7d5', san: 'd5', pct: 40, winAfter: 50 }, { uci: 'h7h6', san: 'h6', pct: 60, winAfter: 74 }] },
    ]);
    assert.equal(res[0].san, 'Ng5');
    assert.equal(res[0].trap, true);
    assert.equal(res[0].blunderPct, 60);
    assert.ok(res[0].gain > 8);
  });
});

describe('fusion: timeVsComplexity', () => {
  it('flags rushed decisions in critical positions', () => {
    const g = C.parseGame('[TimeControl "600"]\n[Result "*"]\n1. e4 {[%clk 0:09:59]} e5 {[%clk 0:09:58]} *');
    g.hero = 'w';
    g.an = {
      ev: [{ cp: 150, lines: [{ cp: 150, pv: ['e2e4'] }, { cp: -200, pv: ['a2a3'] }] }, { cp: 20, lines: [{ cp: 20, pv: ['e7e5'] }] }, { cp: 20, lines: [] }],
      notes: [{ cls: 'good', loss: 2, ht: [['e2e4', 35], ['d2d4', 35], ['c2c4', 20]] }, { cls: 'book', loss: 0 }],
    };
    const r = F.timeVsComplexity(g);
    assert.ok(r);
    assert.equal(r.criticalTotal, 1);
    assert.equal(r.rushedCritical, 1);
    assert.match(r.text, /критических/);
  });
});
