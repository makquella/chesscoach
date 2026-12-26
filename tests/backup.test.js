import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../web/backup.js';

const validDb = (over = {}) => ({
  games: [{ id: 'g1', moves: ['e2e4', 'e7e5'], an: { v: 3 } }],
  srs: { 'g1:0': { box: 1, due: 100 } },
  nicks: ['alice'],
  days: { '2026.12.25': { t: 5 } },
  tac: { r: 1500, n: 10, ok: 7, th: {}, seen: ['p1'], h: [1500] },
  rush: { best3: 12, best5: 18, runs: [] },
  ...over,
});

describe('backup: fileName, parse, summary, apply', () => {
  it('formats date-stamped backup filename', () => {
    assert.equal(B.fileName(new Date(2026, 11, 5)), 'chesscoach-backup-2026-12-05.json');
  });

  it('parses valid and wrapped JSON backups', () => {
    const raw = B.serialize(validDb());
    assert.equal(B.parse(raw).db.games.length, 1);
    assert.equal(B.parse('\uFEFF' + JSON.stringify({ db: validDb() })).db.games.length, 1);
  });

  it('rejects malformed JSON and invalid schemas', () => {
    assert.ok(B.parse('not json').error);
    assert.ok(B.parse('{}').error);
    assert.ok(B.parse(JSON.stringify({ games: [{ id: 123, moves: [] }], srs: {} })).error);
    assert.ok(B.parse(JSON.stringify(validDb({ nicks: 'oops' }))).error);
  });

  it('computes summary counts', () => {
    assert.deepEqual(B.summary(validDb()), { games: 1, analysed: 1, tactics: 10, days: 1 });
  });

  it('applies backup without prototype pollution', () => {
    const cur = { games: [], srs: {}, theme: 'black' };
    const inc = JSON.parse('{"games":[],"srs":{},"__proto__":{"polluted":true}}');
    const out = B.apply(cur, inc);
    assert.equal(out.theme, 'black');
    assert.equal(({}).polluted, undefined);
  });

  it('merges backups keeping best analyses, latest SRS, max days/rush, and unioning nicks', () => {
    const cur = {
      games: [
        { id: 'g1', moves: ['e2e4'], an: { v: 3, preset: 'phone' }, hero: 'w' },
        { id: 'g2', moves: ['d2d4'], an: null },
      ],
      srs: { k1: { box: 2, due: 200 }, k2: { box: 1, due: 100 } },
      days: { '2026.12.25': { t: 5, m: 1 } },
      nicks: ['Alice'],
      rush: { best3: 10, best5: 20, runs: [{ at: 1, min: 3, n: 10 }] },
      tac: { r: 1500, n: 10, ok: 7, seen: ['p1'] },
      theme: 'black',
      ccNick: '',
    };
    const inc = {
      games: [
        { id: 'g1', moves: ['e2e4'], an: { v: 4, preset: 'normal', mz: { w: 1500, b: 1500 } }, url: 'https://chess.com/g1' },
        { id: 'g3', moves: ['c2c4'], an: null },
      ],
      srs: { k1: { box: 1, due: 999 }, k2: { box: 3, due: 50 }, k3: { box: 0, due: 10 } },
      days: { '2026.12.25': { t: 3, o: 1 }, '2026.12.26': { t: 2 } },
      nicks: ['alice', 'Bob'],
      rush: { best3: 14, best5: 12, runs: [{ at: 1, min: 3, n: 10 }, { at: 2, min: 3, n: 14 }] },
      tac: { r: 1560, n: 25, ok: 18, seen: ['p1', 'p2'] },
      theme: 'white',
      ccNick: 'alice',
    };
    const m = B.merge(cur, inc);
    assert.equal(m.games.length, 3);
    const g1 = m.games.find(g => g.id === 'g1');
    assert.equal(g1.an.v, 4);
    assert.equal(g1.hero, 'w');
    assert.equal(g1.url, 'https://chess.com/g1');
    assert.equal(m.srs.k1.box, 2);
    assert.equal(m.srs.k2.box, 3);
    assert.equal(m.srs.k3.box, 0);
    assert.deepEqual(m.days['2026.12.25'], { t: 5, m: 1, o: 1 });
    assert.deepEqual(m.days['2026.12.26'], { t: 2 });
    assert.deepEqual(m.nicks, ['Alice', 'Bob']);
    assert.equal(m.rush.best3, 14);
    assert.equal(m.rush.best5, 20);
    assert.equal(m.rush.runs.length, 2);
    assert.equal(m.tac.n, 25);
    assert.deepEqual(m.tac.seen, ['p1', 'p2']);
    assert.equal(m.theme, 'black');
    assert.equal(m.ccNick, 'alice');
  });
});

describe('backup: журнал упражнений', () => {
  it('при слиянии копий по дню берётся большее число', async () => {
    const B = await import('../web/backup.js');
    const out = B.merge({ games: [], tlog: { fork: { '2026.12.01': 3 } } }, { games: [], tlog: { fork: { '2026.12.01': 5, '2026.12.02': 1 }, pin: { '2026.12.02': 2 } } });
    assert.deepEqual(out.tlog, { fork: { '2026.12.01': 5, '2026.12.02': 1 }, pin: { '2026.12.02': 2 } });
  });
});
