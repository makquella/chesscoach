import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../web/insights.js';
import * as C from '../web/core.js';

function analysedGame({ id, ts, result, hero = 'w', acc = 80, blunderIdx = 2 }) {
  const g = C.parseGame(`[Result "${result}"]\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# ${result}`);
  g.id = id;
  g.ts = ts;
  g.hero = hero;
  const mvs = C.replay(g);
  const ev = mvs.map((_, i) => ({ cp: i === blunderIdx ? 500 : i === blunderIdx + 1 ? -200 : 30 }));
  ev.push({ cp: 100 });
  const notes = mvs.map((_, i) => ({
    cls: i === 0 ? 'book' : i === blunderIdx ? 'blunder' : 'good',
    loss: i === blunderIdx ? 35 : 0,
    ph: i < 2 ? 0 : i < 5 ? 1 : 2,
    theme: i === blunderIdx ? 'hung' : undefined,
  }));
  g.an = { ev, notes, acc: { w: acc, b: 80 }, opening: ['C20', 'Дебют'], v: C.VERSION };
  return g;
}

describe('insights: gameStory', () => {
  it('builds opening, turning point, and summary chapters', () => {
    const g = analysedGame({ id: 's1', ts: 1000, result: '1-0' });
    const st = I.gameStory(g);
    assert.ok(st.length >= 3 && st.length <= 5);
    assert.equal(st[0].kind, 'opening');
    assert.ok(st.some(c => c.kind === 'turn'));
    assert.equal(st.at(-1).kind, 'summary');
  });
});

describe('insights: tiltStats', () => {
  it('returns null with fewer than 6 games and detects accuracy drop after loss streak', () => {
    assert.equal(I.tiltStats([]), null);
    const base = 1700000000000;
    const gs = [
      analysedGame({ id: '1', ts: base, result: '1-0', acc: 86 }),
      analysedGame({ id: '2', ts: base + 120e3, result: '0-1', acc: 84 }),
      analysedGame({ id: '3', ts: base + 240e3, result: '0-1', acc: 72 }),
      analysedGame({ id: '4', ts: base + 360e3, result: '0-1', acc: 68 }),
      analysedGame({ id: '5', ts: base + 3600e3, result: '1-0', acc: 85 }),
      analysedGame({ id: '6', ts: base + 3720e3, result: '1-0', acc: 88 }),
    ];
    const t = I.tiltStats(gs);
    assert.ok(t);
    assert.ok(t.streak2 && t.afterWin);
    assert.ok(t.afterWin.acc > t.streak2.acc);
    assert.match(t.advice, /поражени|паузу/);
  });
});

describe('insights: skillRadar and weeklyGoal', () => {
  it('produces 6 axes in 0..100 and picks one measurable goal', () => {
    const gs = [
      analysedGame({ id: 'r1', ts: 1000, result: '0-1', acc: 70 }),
      analysedGame({ id: 'r2', ts: 2000, result: '0-1', acc: 72 }),
    ];
    const radar = I.skillRadar(gs, { r: 1450, n: 15 });
    assert.equal(radar.axes.length, 6);
    for (const a of radar.axes) assert.ok(a.val >= 0 && a.val <= 100);
    const goal = I.weeklyGoal(gs, { r: 1450, n: 15 });
    assert.ok(goal.title && goal.detail && goal.view);
    assert.ok(goal.pct >= 0 && goal.pct <= 100);
  });
});

describe('insights: исправления', () => {
  const mk = (t, res, acc) => ({ hero: 'w', result: res, ts: t, an: { acc: { w: acc }, notes: [], ev: [] }, start: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: [] });
  it('«после 2+ поражений» не считает партию после одного поражения', () => {
    const gs = [];
    for (let k = 0; k < 4; k++) { const t = 1e12 + k * 36e5; gs.push(mk(t, '0-1', 80), mk(t + 18e4, '1-0', 60)); }
    const r = I.tiltStats(gs);
    assert.equal(r.streak2, null);
    assert.equal(r.afterLoss.n, 4);
  });
  it('без своих партий цель недели — разобрать партии', () => {
    assert.equal(I.weeklyGoal([], null).view, 'library');
  });
});
