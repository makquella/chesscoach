import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../web/think.js';

describe('think: думай кандидатами', () => {
  it('тип хода: шах, взятие, отступление, тихий', () => {
    assert.equal(K.moveKind('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8'), 'check');
    assert.equal(K.moveKind('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', 'e4d6'), 'check');
    assert.equal(K.moveKind('4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1', 'd1d5'), 'capture');
    assert.equal(K.moveKind('4k3/8/8/8/3N4/8/8/4K3 w - - 0 1', 'd4b3'), 'retreat');
    assert.equal(K.moveKind('4k3/8/8/8/3n4/8/8/4K3 b - - 0 1', 'd4b5'), 'retreat');
    assert.equal(K.moveKind('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3'), 'quiet');
    assert.equal(K.moveKind('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'a1a8'), null);
  });

  it('оценка выбора', () => {
    const c = [{ uci: 'a', win: 60 }, { uci: 'b', win: 30 }];
    assert.deepEqual(K.judge(c, 62, 'a'), { sawBest: true, choseBest: true, evalError: false, loss: 2 });
    assert.deepEqual(K.judge(c, 62, 'b'), { sawBest: true, choseBest: false, evalError: true, loss: 32 });
    assert.equal(K.judge(c, 90, 'a').sawBest, false);
  });

  it('статистика и вывод: что ты не рассматриваешь', () => {
    const st = K.fresh();
    assert.equal(K.summary(st), null);
    // отступления: 4 раза из 4 не рассмотрены; шахи: найдены
    for (let i = 0; i < 4; i++) K.record(st, { sawBest: false, choseBest: false }, 'retreat', 2);
    for (let i = 0; i < 3; i++) K.record(st, { sawBest: true, choseBest: true }, 'check', 3);
    const s = K.summary(st);
    assert.equal(st.n, 7);
    assert.equal(s.saw, 43);
    assert.equal(s.worst.kind, 'retreat');
    assert.match(s.text, /не рассматриваешь отступления: пропущено 100%/);
  });

  it('вывод про оценку, когда кандидаты находятся, а выбор хромает', () => {
    const st = K.fresh();
    for (let i = 0; i < 6; i++) K.record(st, { sawBest: true, choseBest: i < 2 }, 'quiet', 3);
    assert.match(K.summary(st).text, /выбираешь не тот/);
  });
});
