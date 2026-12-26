import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../web/lichess.js';

const sample = (over = {}) => ({
  id: 'abcd1234',
  variant: 'standard',
  speed: 'blitz',
  status: 'mate',
  createdAt: 1700000000000,
  lastMoveAt: 1700000300000,
  players: {
    white: { user: { id: 'alice', name: 'Alice' }, rating: 1500 },
    black: { user: { id: 'bob', name: 'Bob' }, rating: 1520 },
  },
  winner: 'white',
  clock: { initial: 180, increment: 2 },
  pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#',
  ...over,
});

describe('lichess: toItem and parse', () => {
  it('maps finished standard game to calendar item', () => {
    const item = L.toItem(sample(), 'Alice');
    assert.ok(item);
    assert.equal(item.side, 'w');
    assert.equal(item.op, 'Bob');
    assert.equal(item.res, 'Победа');
    assert.equal(item.tc, '180+2');
    assert.equal(item.kind, 'blitz');
    assert.equal(item.src, 'li');
    assert.equal(item.url, 'https://lichess.org/abcd1234');
  });

  it('skips started, aborted, and non-standard games', () => {
    assert.equal(L.toItem(sample({ status: 'started' }), 'Alice'), null);
    assert.equal(L.toItem(sample({ status: 'aborted' }), 'Alice'), null);
    assert.equal(L.toItem(sample({ variant: 'chess960' }), 'Alice'), null);
  });

  it('parses NDJSON ignoring invalid lines', () => {
    const body = JSON.stringify(sample()) + '\n{broken\n' + JSON.stringify(sample({ id: 'z', status: 'started' }));
    const parsed = L.parse(body, 'Alice');
    assert.equal(parsed.length, 2);
    assert.ok(parsed[0].x);
    assert.equal(parsed[1].x, null);
  });
});

describe('lichess: nextSince', () => {
  it('advances past finished games', () => {
    const parsed = L.parse(JSON.stringify(sample({ createdAt: 1000 })), 'Alice');
    assert.equal(L.nextSince(500, parsed), 1001);
  });

  it('does not jump past an active (started) game so it is picked up later', () => {
    const body = [
      JSON.stringify(sample({ id: 'done1', status: 'mate', createdAt: 2000 })),
      JSON.stringify(sample({ id: 'live1', status: 'started', createdAt: 1500 })),
    ].join('\n');
    const parsed = L.parse(body, 'Alice');
    assert.equal(L.nextSince(500, parsed), 1500);

    // Once that game finishes, nextSince advances past both
    const body2 = [
      JSON.stringify(sample({ id: 'done1', status: 'mate', createdAt: 2000 })),
      JSON.stringify(sample({ id: 'live1', status: 'resign', createdAt: 1500 })),
    ].join('\n');
    assert.equal(L.nextSince(1500, L.parse(body2, 'Alice')), 2001);
  });
});
