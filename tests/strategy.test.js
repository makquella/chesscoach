// Стратегические объяснения: слабые поля, пешечные слабости, проходные, активность — и только по линиям движка.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as St from '../web/strategy.js';
import * as E from '../web/explain.js';
import * as C from '../web/core.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// 1.e4 e5 2.f3 Nf6 3.Nc3 c5?! — после c5 поле d5 у чёрных навсегда без пешечной защиты.
const HOLE = { fen: 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/2N2P2/PPPP2PP/R1BQKBNR b KQkq - 2 3', played: 'c7c5', line: ['f1c4', 'd7d6', 'd2d3', 'a7a6'], best: ['f8c5', 'c3a4', 'c5e7', 'd2d4', 'e5d4'] };

describe('strategy: признаки позиции', () => {
  it('дыра и опорный пункт', () => {
    const ps = St.men(St.follow(HOLE.fen, ['c7c5'], 1).fen);
    assert.ok(St.hole(ps, 'b', 'd5')); assert.ok(!St.hole(ps, 'b', 'f5'));
    assert.ok(St.outposts(ps, 'b').includes('d5'));
    assert.ok(!St.outposts(St.men(HOLE.fen), 'b').includes('d5'));
  });
  it('изолированная, сдвоенная и отсталая пешки', () => {
    assert.deepEqual(St.weakPawns(St.men('4k3/8/8/8/8/8/P2P4/4K3 w - - 0 1'), 'w').map(x => x.kind), ['iso', 'iso']);
    assert.ok(St.weakPawns(St.men('4k3/8/8/8/8/2P5/1PP5/4K3 w - - 0 1'), 'w').some(x => x.kind === 'dbl'));
    // c3 отстаёт: b4 ушла вперёд, а поле c4 бьёт пешка b5.
    assert.deepEqual(St.weakPawns(St.men('4k3/8/8/1p6/1P6/2P5/8/4K3 w - - 0 1'), 'w'), [{ square: 'c3', kind: 'back' }]);
  });
  it('проходные', () => {
    assert.deepEqual(St.passed(St.men('4k3/8/8/3P4/8/8/p7/4K3 w - - 0 1'), 'w'), ['d5']);
    assert.deepEqual(St.passed(St.men('4k3/2p5/8/3P4/8/8/8/4K3 w - - 0 1'), 'w'), []);
  });
  it('подвижность и материал', () => {
    assert.equal(St.mobility(START, 'w'), 4);
    assert.equal(St.balance(St.men('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'), 'w'), 5);
  });
});

describe('strategy: причина ошибки', () => {
  it('ход c5 отдаёт поле d5', () => {
    const r = St.reason({ ...HOLE, phase: 0, loss: 12 });
    assert.equal(r.kind, 'outpost'); assert.equal(r.square, 'd5'); assert.equal(r.knight, true);
  });
  it('зевки и тактика — не стратегия', () => {
    assert.equal(St.reason({ ...HOLE, loss: 25 }), null);
    assert.equal(St.reason({ ...HOLE, best: ['c7c5'] }), null);
    // Лучший ход забирает фигуру: материал в концах линий разный, причину не придумываем.
    const hang = { fen: 'rnbqkbnr/pppp1ppp/8/4p3/3NP3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 2', played: 'c7c5', line: ['d4f5', 'd7d6'], best: ['e5d4', 'c2c3', 'd4c3'] };
    assert.equal(St.reason({ ...hang, loss: 12 }), null);
  });
  it('тренер объясняет словами и называет оценку движка', () => {
    const g = { id: 'strat-test', start: START, moves: ['e2e4', 'e7e5', 'f2f3', 'g8f6', 'b1c3', 'c7c5'] }, mvs = C.replay(g);
    const r = E.why({ mvs, i: 5, phase: 0, line: HOLE.line, best: HOLE.best, down: 0, up: 0, wa: 58, wb: 46 });
    assert.equal(r.strat, 'outpost'); assert.match(r.text, /d5/); assert.match(r.text, /было 58%, стало 46%/);
  });
  it('план из знакомой структуры', () => {
    const t = C.planTip('r1bqk2r/pp2bppp/2n1pn2/2pp4/2PP4/2N1PN2/PP3PPP/R1BQKB1R w KQkq - 0 1', 'w', 0, 'outpost');
    assert.equal(typeof t, 'string');
    assert.equal(C.planTip('8/8/8/8/8/8/8/K6k w - - 0 1', 'w', 0, 'passive'), ''); // в открытом центре про пассивность план не нужен
    assert.equal(C.planTip('8/8/8/8/8/8/8/K6k w - - 0 1', 'w', 0, 'active'), '');
  });
});
