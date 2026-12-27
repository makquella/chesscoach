import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseWinState, maxButtonMeta } from '../web/titlebar.js';

describe('titlebar: parseWinState', () => {
  it('разбирает max и normal с отступом сверху', () => {
    assert.deepEqual(parseWinState('max 0'), { max: true, topPad: 0 });
    assert.deepEqual(parseWinState('normal 5'), { max: false, topPad: 5 });
    assert.deepEqual(parseWinState('normal 8'), { max: false, topPad: 8 });
  });

  it('безопасно подставляет значения по умолчанию', () => {
    assert.deepEqual(parseWinState('max'), { max: true, topPad: 0 });
    assert.deepEqual(parseWinState('normal -3'), { max: false, topPad: 5 });
    assert.deepEqual(parseWinState(''), { max: false, topPad: 5 });
    assert.deepEqual(parseWinState('normal 999'), { max: false, topPad: 24 });
  });
});

describe('titlebar: maxButtonMeta', () => {
  it('переключает подпись и иконку между Развернуть и Восстановить', () => {
    const n = maxButtonMeta(false);
    const m = maxButtonMeta(true);
    assert.equal(n.label, 'Развернуть');
    assert.equal(m.label, 'Восстановить');
    assert.notEqual(n.icon, m.icon);
  });
});
