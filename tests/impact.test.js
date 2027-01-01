import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../web/impact.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const DAY = 864e5, T0 = Date.UTC(2026, 9, 1, 12);
// Партия на 40 полуходов: точность acc, errs зевков героя, рейтинг героя elo.
function game(k, { hero = 'w', nick = 'MainNick', acc = 70, errs = 0, elo = 1200, tc = '180+2', url = 'https://lichess.org/g' + k, opErrs = 0 } = {}) {
  const notes = Array.from({ length: 40 }, (_, i) => {
    const mine = (i % 2 === 0) === (hero === 'w'), n = Math.floor(i / 2);
    return { cls: mine ? (n < errs ? 'blunder' : 'good') : (n < opErrs ? 'blunder' : 'good') };
  });
  return { id: 'g' + k, ts: T0 + k * DAY, hero, white: hero === 'w' ? nick : 'Opponent', black: hero === 'b' ? nick : 'Opponent', start: START, moves: [], url, tc, we: hero === 'w' ? String(elo) : '1500', be: hero === 'b' ? String(elo) : '1500', an: { acc: { [hero]: acc }, notes, ev: [] } };
}

describe('impact: польза в цифрах', () => {
  it('зевки считаются только свои, в том числе за чёрных', () => {
    assert.equal(I.blunders(game(1, { errs: 2, opErrs: 3 })), 2);
    assert.equal(I.blunders(game(1, { hero: 'b', errs: 1, opErrs: 4 })), 1);
    assert.equal(I.blunders({ ...game(1, { errs: 1 }), start: START.replace(' w ', ' b ') }), 0); // первым ходил соперник
  });

  it('вид партии по контролю времени', () => {
    assert.equal(I.speed('60'), 'bullet');
    assert.equal(I.speed('180+2'), 'blitz');
    assert.equal(I.speed('600'), 'rapid');
    assert.equal(I.speed('1800+30'), 'classical');
    assert.equal(I.speed('1/86400'), 'daily');
    assert.equal(I.speed('-'), '');
    assert.equal(I.speed(''), '');
  });

  it('мало партий: только счётчики, без «было → стало»', () => {
    const s = I.summary([game(1), game(2), { id: 'x', moves: [] }]);
    assert.equal(s.analysed, 2);
    assert.equal(s.moves, 80);
    assert.equal(s.acc, null);
    assert.equal(s.rating, null);
    assert.equal(s.days, 1);
  });

  it('сравнивает первые и последние партии и берёт самый частый рейтинг', () => {
    const gs = [];
    for (let k = 0; k < 20; k++) gs.push(game(k, { acc: k < 10 ? 60 : 80, errs: k < 10 ? 2 : 1, elo: 1200 + 10 * k }));
    gs.push(game(30, { acc: 80, errs: 1, tc: '600', url: 'https://www.chess.com/game/live/1', elo: 900 })); // один рапид на chess.com не перебьёт блиц
    const s = I.summary(gs.reverse(), { tlog: { fork: { '2026.10.02': 5, '2026.10.03': 7 } } });
    assert.deepEqual(s.acc, { from: 60, to: 80, n: 10 });
    assert.deepEqual(s.blunders, { from: 2, to: 1, n: 10 });
    assert.deepEqual(s.rating, { site: 'li', speed: 'blitz', from: 1200, to: 1390, games: 20 });
    assert.equal(s.drills, 12);
    assert.equal(s.days, 30);
  });

  it('не склеивает рейтинги двух аккаунтов Lichess в одном контроле', () => {
    const gs = Array.from({ length: 6 }, (_, k) => game(k, {
      nick: k < 3 ? 'MainNick' : 'SecondNick', elo: k < 3 ? 1600 + k : 1100 + k - 3,
    }));
    const s = I.summary(gs);
    assert.equal(s.rating, null); // по три партии вместо шести на одном аккаунте
    assert.equal(s.analysed, 6);
    assert.doesNotMatch(I.text(s), /рейтинг|−498/);
    assert.doesNotMatch(I.section(s), /Рейтинг, /);
  });

  it('считает только партии одного ника независимо от регистра и цвета', () => {
    const gs = Array.from({ length: 6 }, (_, k) => game(k, {
      hero: k % 2 ? 'b' : 'w', nick: k % 2 ? 'mainNICK' : 'MainNick', elo: 1600 + k,
    }));
    gs.push(game(7, { nick: 'SecondNick', elo: 1102 }), game(8, { nick: '', elo: 900 }));
    const s = I.summary(gs.reverse());
    assert.deepEqual(s.rating, { site: 'li', speed: 'blitz', from: 1600, to: 1605, games: 6 });
    assert.match(I.text(s), /рейтинг \(блиц, Lichess\): \+5 за 6 партий/);
    assert.doesNotMatch(I.text(s), /mainnick|secondnick|opponent/i);
  });

  it('текст для буфера без ников, соперников и самого рейтинга', () => {
    const gs = Array.from({ length: 12 }, (_, k) => ({ ...game(k, { acc: 70 + k, elo: 1300 + k }), white: 'SecretNick', black: 'Opponent' }));
    const t = I.text(I.summary(gs));
    assert.match(t, /разобрано партий: 12/);
    assert.match(t, /точность: 72.5 → 78.5 \(первые и последние 6 партий\)/);
    assert.match(t, /рейтинг \(блиц, Lichess\): \+11 за 12 партий/);
    assert.doesNotMatch(t, /SecretNick|Opponent|1300|1311|lichess\.org/);
  });

  it('блок для экрана «Прогресс» со счётчиками', () => {
    const html = I.section(I.summary([game(1), game(2)]));
    assert.match(html, /Польза в цифрах/);
    assert.match(html, /id="impcp"/);
    assert.match(html, /появится после 6/);
  });
});
