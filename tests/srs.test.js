import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../web/srs.js';

const now = new Date(2027, 0, 10, 20, 30).getTime(), H = 36e5;
const K = (key, x = {}) => ({ key, ...x });

describe('srs: сроки', () => {
  it('решённая сразу возвращается через шаг, срок начинается с полуночи', () => {
    const a = S.review(undefined, true, now);
    assert.equal(a.box, 1);
    assert.equal(a.due, new Date(2027, 0, 11).getTime());
    assert.ok(a.due <= now + 12 * H, 'завтра утром уже видно, хотя решал вечером');
    assert.equal(S.review({ box: 3 }, true, now).due, new Date(2027, 0, 26).getTime());
    assert.equal(S.review({ box: 5 }, true, now).box, 5);
  });
  it('нерешённая возвращается завтра, а не через 10 минут, и шаги начинаются заново', () => {
    const a = S.review({ box: 4 }, false, now);
    assert.deepEqual(a, { box: 0, due: new Date(2027, 0, 11).getTime() });
  });
  it('перевод часов не сдвигает срок с полуночи', () => {
    const d = new Date(S.dueIn(1, new Date(2027, 2, 27, 23, 50).getTime()));
    assert.equal(d.getHours(), 0); assert.equal(d.getDate(), 28);
  });
});

describe('srs: очередь', () => {
  const items = ['n1', 'n2', 'n3', 'r1', 'r2', 'r3', 'wait'].map(k => K(k));
  const srs = {
    r1: { box: 2, due: now - 24 * H },        // шаг 3 дня, просрочен на треть
    r2: { box: 0, due: now - 20 * H },        // не решена в прошлый раз
    r3: { box: 1, due: now - 48 * H },        // шаг 1 день, просрочен вдвое
    wait: { box: 1, due: now + 24 * H },
  };
  const order = o => S.queue(items, srs, { now, ...o }).map(p => p.key);
  it('повторы не тонут за новыми: два повтора, потом одна новая', () => {
    assert.deepEqual(order(), ['r2', 'r3', 'n1', 'r1', 'n2', 'n3']);
  });
  it('счёт продолжается в течение дня', () => {
    assert.deepEqual(order({ done: 2 }).slice(0, 3), ['n1', 'r2', 'r3']);
  });
  it('новые идут по своей важности, а срок ещё не подошёл — позиции нет', () => {
    const o = order({ fresh: (a, b) => b.key.localeCompare(a.key) });
    assert.equal(o.find(k => k[0] === 'n'), 'n3');
    assert.ok(!o.includes('wait'));
  });
  it('без новых или без повторов очередь не рвётся', () => {
    assert.deepEqual(S.queue([K('r1')], srs, { now }).map(p => p.key), ['r1']);
    assert.deepEqual(S.queue([K('a'), K('b')], {}, { now }).map(p => p.key), ['a', 'b']);
  });
  it('два месяца по 3 позиции в день, по 2 новые ошибки в день: нерешённые возвращаются все', () => {
    const st = {}, list = []; let t = new Date(2027, 0, 1, 19).getTime(), id = 0, failed = 0, back = 0;
    for (let i = 0; i < 40; i++) list.push(K('p' + id++));
    for (let d = 0; d < 60; d++, t += 24 * H) {
      list.push(K('p' + id++), K('p' + id++));
      for (let q = 0; q < 3; q++) {
        const p = S.queue(list, st, { now: t + q * 6e4, done: q })[0], was = st[p.key];
        if (was && !was.box) back++;
        const ok = (d * 3 + q) % 2 === 0;
        st[p.key] = S.review(was, ok, t + q * 6e4);
        if (!ok && d < 55) failed++;
      }
    }
    assert.ok(back >= failed * .9, `вернулось ${back} из ${failed}`);
  });
});
