import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../web/bulk.js';

const game = (id, opts = {}) => ({ id, moves: Array(opts.moves ?? 40).fill('e2e4'), an: opts.an });
const item = (id, t, opts) => ({ id, t: new Date(t), g: game(id, opts) });
const parse = x => x.g;

describe('bulk: pick', () => {
  it('skips analysed, queued, short and repeated games and keeps the limit', () => {
    const items = [item('a', 5), item('b', 4, { an: {} }), item('c', 3, { moves: 6 }), item('d', 2), item('a', 1), item('e', 0)];
    const out = B.pick(items, { parse, busy: id => id === 'd', limit: 2 });
    assert.deepEqual(out.map(x => x.g.id), ['a', 'e']);
  });
  it('drops games that cannot be parsed', () => {
    assert.deepEqual(B.pick([{}, item('x', 1)], { parse: x => x.g || null, busy: () => false }).map(x => x.g.id), ['x']);
  });
});

describe('bulk: collect', () => {
  const months = { '2026/10': [item('o1', 10), item('o2', 9)], '2026/11': [item('n1', 20), item('n2', 19, { an: {} })], '2026/12': [item('d1', 30)] };
  it('goes from the newest month back and stops loading once the limit is reached', async () => {
    const loaded = [];
    const out = await B.collect({ months: Object.keys(months), load: async m => { loaded.push(m); }, itemsOf: m => months[m], parse, busy: () => false, limit: 2 });
    assert.deepEqual(out.map(x => x.g.id), ['d1', 'n1']);
    assert.deepEqual(loaded, ['2026/12', '2026/11']);
  });
  it('takes everything with no limit and stops when asked', async () => {
    const all = await B.collect({ months: Object.keys(months), load: async () => {}, itemsOf: m => months[m], parse, busy: () => false });
    assert.deepEqual(all.map(x => x.g.id), ['d1', 'n1', 'o1', 'o2']);
    let n = 0;
    const part = await B.collect({ months: Object.keys(months), load: async () => { n++; }, itemsOf: m => months[m], parse, busy: () => false, stopped: () => n >= 1 });
    assert.deepEqual(part, []);
  });
});

describe('bulk: month and progress', () => {
  it('flattens a month newest first', () => {
    const days = { '2026.12.01': [item('a', 1)], '2026.12.02': [item('c', 3), item('b', 2)] };
    assert.deepEqual(B.flatMonth(days).map(x => x.id), ['c', 'b', 'a']);
    assert.deepEqual(B.flatMonth(undefined), []);
  });
  it('counts done games and notices the end', () => {
    const run = { ids: ['a', 'b', 'c'] };
    assert.deepEqual(B.progress(run, ['c'], 'b'), { done: 1, total: 3, pct: 33, over: false });
    assert.equal(B.progress(run, [], null).over, true);
    assert.equal(B.progress(null, [], null), null);
  });
});
