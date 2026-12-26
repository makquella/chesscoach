import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Rush from '../web/rush.js';

describe('rush: aim and selection', () => {
  it('starts 600 below rating floored at 400 and ramps +60 per solve', () => {
    assert.equal(Rush.startAim(1500), 900);
    assert.equal(Rush.startAim(800), 400);
    assert.equal(Rush.aimAt(900, 0), 900);
    assert.equal(Rush.aimAt(900, 5), 1200);
    assert.equal(Rush.aimAt(2800, 10), 2900);
  });

  it('picks short unseen puzzle closest to aim', () => {
    const list = [
      { id: 'a', r: 1000, mv: ['e2e4', 'e7e5'] },
      { id: 'b', r: 1020, mv: ['e2e4', 'e7e5', 'd2d4', 'd7d5', 'c2c4', 'c7c6', 'b1c3', 'g8f6'] },
      { id: 'c', r: 2200, mv: ['e2e4', 'e7e5'] },
    ];
    const picked = Rush.pickRush(list, 1010, new Set());
    assert.equal(picked.id, 'a');
  });
});

describe('rush: record', () => {
  it('updates best score and caps history at 50', () => {
    const r1 = Rush.record(null, 3, 10, 1);
    assert.equal(r1.best, true);
    assert.equal(r1.rush.best3, 10);

    const r2 = Rush.record(r1.rush, 3, 8, 2);
    assert.equal(r2.best, false);
    assert.equal(r2.rush.best3, 10);

    let st = r2.rush;
    for (let i = 0; i < 60; i++) st = Rush.record(st, 5, i, 10 + i).rush;
    assert.equal(st.runs.length, 50);
    assert.equal(st.best5, 59);
  });
});
