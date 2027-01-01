// «Дуэль с тенью»: отбор позиций, поколения теней, судейство, реванши и карточка месяца.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../web/shadow.js';
import * as B from '../web/backup.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SHUFFLE = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
// Партия белыми: на ходах героя из errs — ошибка, из held — единственный сильный ход, остальное спокойно.
function game(id, date, { errs = [], held = [], hero = 'w', cp = 0 } = {}) {
  const moves = Array.from({ length: 40 }, (_, i) => SHUFFLE[i % 4]);
  const ev = moves.map((u, i) => ({ cp, lines: [{ cp, pv: [errs.includes(i) ? 'b1c3' : u] }, { cp: cp - 400, pv: ['h2h3'] }] }));
  const notes = moves.map((u, i) => errs.includes(i) ? { cls: 'mistake', loss: 15, theme: 'fork', text: 'Была вилка.' } : held.includes(i) ? { cls: 'great', loss: 0 } : { cls: 'good', loss: 3 });
  return { id, date, hero, start: START, moves, white: 'me', black: 'foe', an: { notes, ev, acc: { w: 70, b: 80 } } };
}
const nov = Array.from({ length: 3 }, (_, k) => game('n' + k, '2026.11.0' + (k + 1), { errs: [2, 6, 10], held: [14] }));
const dec = Array.from({ length: 3 }, (_, k) => game('d' + k, '2026.12.0' + (k + 1), { errs: [4, 8, 12] }));

describe('тень: позиции', () => {
  it('берёт только ходы героя: ошибки и единственные сильные ходы', () => {
    const P = S.pool([...nov, ...dec]);
    assert.ok(P.every(p => p.i % 2 === 0));
    assert.equal(P.filter(p => p.kind === 'err').length, 18);
    assert.equal(P.filter(p => p.kind === 'held').length, 3);
    assert.equal(P.find(p => p.key === 'n0:2').month, '2026.11');
  });
  it('решённые партии и чужие ходы не попадают', () => {
    assert.equal(S.pool([game('x', '2026.11.05', { errs: [2], cp: 900 })]).length, 0);
    assert.equal(S.pool([{ ...game('y', '2026.11.05', { errs: [3] }) }]).length, 0);
    assert.equal(S.pool([{ ...game('z', '2026.11.05', { errs: [2] }), hero: null }]).length, 0);
  });
  it('поколения — месяцы по порядку', () => {
    const P = S.pool([...dec, ...nov]);
    assert.deepEqual(S.gens(P), ['2026.11', '2026.12']);
    assert.deepEqual(S.gens(S.pool([nov[0], dec[0]])), ['2026.12']); // мало ошибок: одна тень из всего
    assert.deepEqual(S.gens(S.pool([game('q', '2026.11.01', { errs: [2] })])), []);
  });
});

describe('тень: дуэль дня', () => {
  const P = S.pool([...nov, ...dec]);
  it('пять позиций тени месяца, одна из них — удержать свой лучший ход', () => {
    const k = S.pick(P, '2026.11', { days: {}, rematch: [], beat: {} }, '2026.12.31');
    assert.equal(k.length, 5); assert.equal(new Set(k).size, 5);
    assert.ok(k.every(x => x.startsWith('n')));
    assert.equal(k.filter(x => P.find(p => p.key === x).kind === 'held').length, 1);
  });
  it('один и тот же день — одна и та же дуэль, другой день — другая', () => {
    const s = { days: {}, rematch: [], beat: {} };
    assert.deepEqual(S.pick(P, '2026.11', s, '2026.12.31'), S.pick(P, '2026.11', s, '2026.12.31'));
    assert.notDeepEqual(S.pick(P, '2026.11', s, '2026.12.31'), S.pick(P, '2026.11', s, '2027.01.01'));
  });
  it('реванш идёт первым, недавние позиции не повторяются', () => {
    const s = { days: { '2026.12.30': { keys: ['n0:2', 'n0:6'], r: ['l', 'w'], done: true } }, rematch: ['n0:2'], beat: {} };
    const k = S.pick(P, '2026.11', s, '2026.12.31');
    assert.equal(k[0], 'n0:2'); assert.ok(!k.includes('n0:6'));
  });
  it('нехватку добирают из соседних месяцев', () => {
    const k = S.pick(S.pool([nov[0], ...dec]), '2026.11', { days: {}, rematch: [], beat: {} }, '2026.12.31');
    assert.equal(k.length, 5);
  });
});

describe('тень: судейство', () => {
  it('раунд берёт тот, кто точнее на 3% и больше', () => {
    assert.equal(S.judge(15, 0), 'w'); assert.equal(S.judge(15, 13), 'd'); assert.equal(S.judge(0, 8), 'l'); assert.equal(S.judge(1, 1.5), 'd');
  });
  it('потеря хода из сохранённого разбора', () => {
    const p = S.pool([nov[0]]).find(p => p.key === 'n0:2');
    assert.equal(S.storedLoss(p, 'b1c3'), 0);       // лучший ход
    assert.equal(S.storedLoss(p, 'f3g1'), 15);      // тот же ход, что тогда
    assert.ok(S.storedLoss(p, 'h2h3') > 30);        // второй вариант из разбора
    assert.equal(S.storedLoss(p, 'a2a3'), null);    // нужен движок
    assert.equal(S.lossFrom(p, { cp: 0 }), 0);
  });
  it('счёт, половинки и значки раундов', () => {
    assert.deepEqual(S.score(['w', 'd', 'l', 'w', 'w']), { me: 3.5, sh: 1.5 });
    assert.equal(S.half(3.5), '3½'); assert.equal(S.half(0.5), '½'); assert.equal(S.half(0), '0'); assert.equal(S.half(2), '2');
    assert.equal(S.outcome(['l', 'd']), 'l');
    assert.equal(S.marks(['w', 'd', 'l']), '●◐○');
  });
});

describe('тень: поколения и реванши', () => {
  const G = ['2026.11', '2026.12'];
  it('после трёх побед приходит следующая тень', () => {
    const s = { gen: '2026.11', beat: { '2026.11': 2 }, rematch: [], days: { '2026.12.31': { gen: '2026.11', keys: ['a', 'b', 'c'], r: ['w', 'w', 'l'] } } };
    const r = S.settle(s, '2026.12.31', G);
    assert.deepEqual(r.advanced, { from: '2026.11', to: '2026.12' });
    assert.equal(s.gen, '2026.12'); assert.deepEqual(s.rematch, ['c']);
    assert.equal(S.settle(s, '2026.12.31', G), null); // второй раз не считается
  });
  it('выигранный реванш уходит из списка, последняя тень остаётся', () => {
    const s = { gen: '2026.12', beat: { '2026.12': 5 }, rematch: ['a', 'z'], days: { '2026.12.31': { gen: '2026.12', keys: ['a', 'b'], r: ['w', 'd'] } } };
    const r = S.settle(s, '2026.12.31', G);
    assert.equal(r.advanced, null); assert.deepEqual(s.rematch, ['z']); assert.equal(s.gen, '2026.12');
  });
  it('текущая тень переживает удалённые партии', () => {
    assert.equal(S.current({ gen: '2026.10' }, G), '2026.11');
    assert.equal(S.current({ gen: '2027.01' }, G), '2026.11');
    assert.equal(S.current({}, G), '2026.11');
    assert.equal(S.current({}, []), null);
  });
});

describe('тень: календарь', () => {
  const s = { days: {
    '2026.12.29': { r: ['w', 'w', 'w', 'l', 'd'], done: true }, '2026.12.30': { r: ['l', 'l', 'w', 'd', 'l'], done: true },
    '2026.12.31': { r: ['w'], done: false }, '2026.12.27': { r: ['d'], done: true },
  } };
  it('серия считает законченные дуэли подряд, сегодняшняя её не рвёт', () => {
    assert.equal(S.streak(s, '2026.12.31'), 2);
    assert.equal(S.streak(s, '2027.01.02'), 0);
  });
  it('карточка месяца', () => {
    const M = S.month(s, '2026.12');
    assert.equal(M.days.length, 31); assert.equal(M.lead, 1); // 1 декабря 2026 — вторник
    assert.equal(M.w, 1); assert.equal(M.l, 1); assert.equal(M.d, 1);
    assert.equal(M.days[28].res, 'w'); assert.equal(M.days[30].res, null);
  });
  it('имя тени: месяц в родительном падеже', () => {
    assert.equal(S.monthGen('2026.11', new Date(2026, 11, 31)), 'ноября');
    assert.equal(S.monthGen('2025.11', new Date(2026, 11, 31)), 'ноября 2025');
    assert.equal(S.name('2026.11', new Date(2026, 11, 31)), 'Тень ноября');
  });
  it('итог для копирования', () => {
    const t = S.shareText({ days: { '2026.12.31': { gen: '2026.12', r: ['w', 'w', 'd', 'l', 'w'], done: true }, '2026.12.30': { r: ['w'], done: true } } }, '2026.12.31', new Date(2026, 11, 31));
    assert.match(t, /Дуэль с тенью · 31\.12\.2026/); assert.match(t, /Я 3½ : 1½ тень декабря/); assert.match(t, /●●◐○● · 2 дня подряд/);
  });
});

describe('тень: резервная копия', () => {
  it('слияние берёт законченную дуэль и большее число побед', () => {
    const a = { games: [], srs: {}, shadow: { gen: '2026.11', beat: { '2026.11': 2 }, rematch: ['x'], days: { '2026.12.31': { gen: '2026.11', keys: ['a'], r: ['w'] } } } };
    const b = { games: [], srs: {}, shadow: { gen: '2026.12', beat: { '2026.11': 1, '2026.12': 1 }, rematch: ['y'], days: { '2026.12.31': { gen: '2026.11', keys: ['a', 'b'], r: ['w', 'l'], done: true }, __proto__: null } } };
    const m = B.merge(a, b).shadow;
    assert.equal(m.gen, '2026.12'); assert.deepEqual(m.beat, { '2026.11': 2, '2026.12': 1 });
    assert.equal(m.days['2026.12.31'].done, true); assert.deepEqual(m.rematch, ['x', 'y']);
  });
  it('повреждённое поле тени в файле отклоняется', () => {
    assert.ok(B.parse(JSON.stringify({ games: [], srs: {}, shadow: [] })).error);
  });
});
