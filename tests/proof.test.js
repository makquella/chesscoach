import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../web/proof.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SHUFFLE = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
const DAY = 864e5, T0 = Date.UTC(2026, 10, 1, 12);
// Партия белыми на 40 полуходов: errs своих зевков на теме theme.
function game(id, ts, errs, theme = 'fork') {
  const moves = Array.from({ length: 40 }, (_, i) => SHUFFLE[i % 4]);
  const notes = moves.map((_, i) => ({ cls: i % 2 === 0 && i / 2 < errs ? 'blunder' : 'good', theme: i % 2 === 0 && i / 2 < errs ? theme : undefined }));
  return { id, ts, hero: 'w', start: START, moves, an: { notes, ev: [] } };
}
const dk = t => { const d = new Date(t); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };

describe('proof: доказанный прогресс', () => {
  it('задачи с кодами тем засчитываются нужным темам ошибок', () => {
    assert.ok(P.themesForKinds('f').includes('fork'));
    assert.ok(P.themesForKinds('ps').includes('pin'));
    assert.deepEqual(P.themesForKinds(''), []);
  });

  it('журнал упражнений копится по дням', () => {
    const db = {};
    P.log(db, ['fork', 'нет-такой'], new Date(T0));
    P.log(db, ['fork'], new Date(T0));
    assert.equal(db.tlog.fork[dk(T0)], 2);
    assert.equal(db.tlog['нет-такой'], undefined);
  });

  it('тема тренирована с дня, когда набралось 10 упражнений', () => {
    const tlog = { fork: { [dk(T0)]: 6, [dk(T0 + 2 * DAY)]: 5 } };
    const r = P.trainedSince(tlog, 'fork');
    assert.equal(r.total, 11);
    assert.equal(dk(r.since), dk(T0 + 2 * DAY));
  });

  it('биномиальная функция распределения', () => {
    assert.ok(Math.abs(P.binomCdf(0, 3, .5) - .125) < 1e-9);
    assert.ok(Math.abs(P.binomCdf(1, 3, .5) - .5) < 1e-9);
    assert.equal(P.binomCdf(5, 5, .3), 1);
  });

  const tlog = { fork: { [dk(T0)]: 12 } };
  const before = Array.from({ length: 8 }, (_, i) => game('b' + i, T0 - (i + 1) * DAY, 3));

  it('ошибок после тренировки сильно меньше — «работает»', () => {
    const after = Array.from({ length: 8 }, (_, i) => game('a' + i, T0 + (i + 2) * DAY, 0));
    const r = P.effect([...before, ...after], tlog, 'fork');
    assert.equal(r.before.errs, 24);
    assert.equal(r.after.errs, 0);
    assert.equal(r.change, -100);
    assert.equal(r.verdict, 'proven');
    assert.match(P.text(r).verdict, /Работает/);
  });

  it('столько же ошибок — разницы не видно', () => {
    const after = Array.from({ length: 8 }, (_, i) => game('a' + i, T0 + (i + 2) * DAY, 3));
    assert.equal(P.effect([...before, ...after], tlog, 'fork').verdict, 'same');
  });

  it('мало партий после тренировки — ждём', () => {
    const after = [game('a0', T0 + 2 * DAY, 0)];
    const r = P.effect([...before, ...after], tlog, 'fork');
    assert.equal(r.verdict, 'wait');
    assert.match(P.text(r).verdict, /Сыграй ещё 2 партии/);
  });

  it('партии в день начала тренировки не считаются ни «до», ни «после»', () => {
    const same = game('s', T0 + 3600e3, 5);
    const r = P.effect([...before, same], tlog, 'fork');
    assert.equal(r.before.games, 8);
    assert.equal(r.after.games, 0);
  });

  it('нет тренировки — нет вывода', () => {
    assert.equal(P.effect(before, { fork: { [dk(T0)]: 3 } }, 'fork'), null);
    assert.deepEqual(P.all(before, {}), []);
  });
});
