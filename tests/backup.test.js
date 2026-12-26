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
});
