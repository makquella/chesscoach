import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/tactics.js';

describe('tactics: CRLF stripping', () => {
  it('strips \\r from theme codes when tactics.txt has Windows line endings', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      text: async () => 'p1|8/8/8/8/8/8/8/4K2k w - -|e1d1 e2d2|1200|1f\r\np2|8/8/8/8/8/8/8/4K2k w - -|e1d1 e2d2|1400|2p\r\n',
    });
    try {
      const list = await T.load();
      assert.equal(list.length, 2);
      assert.equal(list[0].k, '1f');
      assert.equal(list[1].k, '2p');
      assert.ok(!list[0].k.includes('\r'));
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
