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

describe('tactics: рейтинг в задачах', () => {
  const P = (r, k = 'f') => ({ id: 'x' + Math.random(), r, k });
  it('стартует выше игрового рейтинга, как у игроков Lichess', () => {
    assert.equal(T.startRating(1100), 1389);
    assert.equal(T.startRating(500), 842);
    assert.equal(T.startRating(2000), 2100);
    for (let r = 400; r < 2400; r += 50) assert.ok(T.startRating(r + 50) >= T.startRating(r), 'не убывает: ' + r);
    assert.equal(T.startRating(0), T.startRating(1500));
  });
  it('первые задачи двигают рейтинг сильно, сотая — слабо', () => {
    const st = T.fresh(1400), t = 1.8e12;
    const first = T.rate(st, P(1400), true, t);
    assert.ok(first >= 70 && first <= 130, 'первый шаг ' + first);
    for (let i = 0; i < 100; i++) T.rate(st, P(st.r), i % 2 === 0, t);
    assert.ok(Math.abs(T.rate(st, P(st.r), true, t)) <= 12);
    const rd = st.rd; st.at = t;
    T.rate(st, P(st.r), true, t + 120 * 864e5);
    assert.ok(st.rd > rd, 'после перерыва рейтинг снова подвижнее');
  });
  it('сходится к настоящей силе', () => {
    let s = 7, err = 0; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, N = 60, skill = 1850;
    for (let g = 0; g < N; g++) {
      const st = T.fresh(T.startRating(1250));
      for (let i = 0; i < 40; i++) { const r = st.r - 110; T.rate(st, P(r, ''), rnd() < 1 / (1 + 10 ** ((r - skill) / 400)), 1.8e12); }
      err += Math.abs(st.r - skill) / N;
    }
    assert.ok(err < 90, 'средняя ошибка после 40 задач ' + err);
  });
  it('принимает рейтинг из старой версии', () => {
    const st = { r: 1500, n: 80, ok: 50, th: { f: [10, 4] }, seen: [], h: [] };
    assert.ok(T.themeSkill(st, 'f') < 0);
    T.rate(st, P(1400, 'f'), true, 1.8e12);
    assert.equal(st.th.f.length, 4); assert.equal(st.th.f[0], 11);
    assert.ok(st.rd > 50 && st.rd < 75);
  });
  it('слабая тема выпадает чаще, лёгкие задачи не делают тему сильной', () => {
    const st = T.fresh(1500), t = 1.8e12;
    for (let i = 0; i < 12; i++) { T.rate(st, P(st.r, 'p'), false, t); T.rate(st, P(st.r, 'f'), true, t); }
    const w = T.weights(st, {});
    assert.ok(T.themeSkill(st, 'p') < -40 && T.themeSkill(st, 'f') > 40);
    assert.ok(w.p > 2 * w.f, `${w.p} против ${w.f}`);
    const easy = T.fresh(1800); for (let i = 0; i < 12; i++) T.rate(easy, P(900, 's'), true, t);
    assert.ok(T.themeSkill(easy, 's') < 10, 'двенадцать очевидных задач ничего не говорят о теме');
  });
});
