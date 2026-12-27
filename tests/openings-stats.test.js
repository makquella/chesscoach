import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, DEFAULT_POSITION } from '../web/lib/chess.js';
import * as C from '../web/core.js';
import { OPENINGS } from '../web/openings.js';
import { computeAllOpStats, pickWeakest } from '../web/opstats.js';

const scoreOf = (g, side = g.hero) => g.result === '1/2-1/2' ? 'd' : g.result === '*' || !side ? 'x' : (g.result === '1-0') === (side === 'w') ? '1' : '0';

// Генерация легальной партии нужной длины с заданным дебютным началом.
function makeGame(id, seed, prefixSans, targetPlies, extra = {}) {
  const ch = new Chess(extra.start || DEFAULT_POSITION);
  for (const san of prefixSans) ch.move(san);
  let x = seed | 1;
  const next = n => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) % n; };
  while (ch.history().length < targetPlies && !ch.isGameOver()) {
    const ms = ch.moves();
    ch.move(ms[next(ms.length)]);
  }
  const hist = ch.history({ verbose: true });
  return {
    id,
    start: extra.start || DEFAULT_POSITION,
    moves: hist.map(m => m.lan),
    hero: extra.hero ?? (seed % 2 ? 'w' : 'b'),
    result: extra.result ?? ['1-0', '0-1', '1/2-1/2'][seed % 3],
    url: extra.url,
  };
}

describe('core: replayHead и кэш replay', () => {
  it('совпадает с полным replay на обычной, короткой, пустой и нестандартной позиции', () => {
    const normal = makeGame('rh-normal', 7, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], 20);
    const short = makeGame('rh-short', 11, ['d4', 'd5'], 3);
    const empty = { id: 'rh-empty', start: DEFAULT_POSITION, moves: [] };
    const customFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const custom = makeGame('rh-custom', 13, ['c5', 'Nf3', 'd6'], 12, { start: customFen });

    for (const g of [normal, short, empty, custom]) {
      const expected = C.replay(g).slice(0, 8).map(m => m.san).join(' ') + ' ';
      assert.equal(C.replayHead(g, 8), expected);
    }
  });

  it('инвалидирует кэш replay и replayHead при изменении moves или start с тем же id', () => {
    const g1 = makeGame('rh-inv', 1, ['e4', 'e5', 'Nf3', 'Nc6'], 10);
    assert.match(C.replayHead(g1, 8), /^e4 e5 Nf3 Nc6 /);
    const r1 = C.replay(g1);
    assert.equal(r1[0].san, 'e4');

    const g2 = makeGame('rh-inv', 2, ['d4', 'd5', 'c4', 'e6'], 10);
    assert.match(C.replayHead(g2, 8), /^d4 d5 c4 e6 /);
    const r2 = C.replay(g2);
    assert.equal(r2[0].san, 'd4');
    assert.notEqual(r1, r2);

    const customFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const g3 = makeGame('rh-inv', 3, ['e5', 'Nf3'], 6, { start: customFen });
    assert.match(C.replayHead(g3, 8), /^e5 Nf3 /);
  });

  it('не вымывает кэш replay при проходе по 120 партиям', () => {
    const games = Array.from({ length: 120 }, (_, i) => makeGame('evict-' + i, i + 100, ['e4', 'e5'], 12));
    const first = C.replay(games[0]);
    for (let i = 1; i < games.length; i++) C.replay(games[i]);
    assert.equal(C.replay(games[0]), first);
  });
});

describe('opstats: 300 партий — эквивалентность и скорость', () => {
  it('результат совпадает 1-в-1 со старым opStats и работает быстрее 1.5 с (повторно < 50 мс)', () => {
    const prefixes = [
      ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'],
      ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'],
      ['e4', 'c5'],
      ['d4', 'd5', 'Bf4'],
      ['e4', 'e6'],
      ['d4', 'Nf6', 'c4', 'g6'],
      ['e4', 'd5'],
    ];
    const games = Array.from({ length: 300 }, (_, i) => {
      const p = prefixes[i % prefixes.length];
      return makeGame('bulk300-' + i, 1000 + i * 17, p, 40 + (i % 16), {
        url: i < 200 ? 'https://chess.com/game/' + i : undefined,
      });
    });
    const ccCache = {
      alice: {
        '2026-12': [
          { url: 'https://chess.com/game/0', side: 'w', res: 'Победа', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6' },
          { url: 'https://chess.com/game/9001', side: 'w', res: 'Поражение', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6' },
          { url: 'https://chess.com/game/9002', side: 'b', res: 'Ничья', pgn: '1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. e5 Nfd7' },
        ],
      },
    };
    const isNew = (c, k) => k === 0;

    // Новый алгоритм (холодный прогон)
    const t0 = performance.now();
    const stNew = computeAllOpStats(OPENINGS, games, ccCache, scoreOf);
    const weakNew = pickWeakest(OPENINGS, stNew, isNew);
    const coldMs = performance.now() - t0;

    // Повторный прогон (имитация перехода на вкладку «Дебюты» после weakest())
    const t1 = performance.now();
    const stWarm = computeAllOpStats(OPENINGS, games, ccCache, scoreOf);
    const weakWarm = pickWeakest(OPENINGS, stWarm, isNew);
    const warmMs = performance.now() - t1;

    // Эталон (точная логика старого opStats)
    const fullHeads = games.map(g => g.hero ? C.replay(g).slice(0, 8).map(m => m.san).join(' ') + ' ' : '');
    const oldOpStats = c => {
      const seen = new Set(), r = { n: 0, s: 0 };
      const add = (url, side, head, pts) => {
        if (side !== c.side || pts == null || (url && seen.has(url)) || !c.key.test(head)) return;
        if (url) seen.add(url);
        r.n++;
        r.s += pts;
      };
      games.forEach((g, idx) => {
        if (g.hero) add(g.url, g.hero, fullHeads[idx], { d: 0.5, 1: 1, 0: 0 }[scoreOf(g)]);
      });
      for (const g of Object.values(ccCache).flatMap(d => Object.values(d).flat())) {
        const h = g.pgn.replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, '').replace(/\d+\.+/g, ' ').trim().split(/\s+/).slice(0, 8).join(' ') + ' ';
        add(g.url, g.side, h, { 'Победа': 1, 'Поражение': 0, 'Ничья': 0.5 }[g.res]);
      }
      return r;
    };
    const stOld = new Map(OPENINGS.map(c => [c, oldOpStats(c)]));
    const weakOld = OPENINGS
      .filter(c => stOld.get(c).n >= 3 && c.lines.some((l, k) => isNew(c, k)))
      .sort((a, b) => (stOld.get(b).n - stOld.get(b).s) - (stOld.get(a).n - stOld.get(a).s))[0];

    for (const c of OPENINGS) {
      assert.deepEqual(stNew.get(c), stOld.get(c), `несовпадение по дебюту ${c.id}`);
      assert.deepEqual(stWarm.get(c), stOld.get(c), `несовпадение (warm) по дебюту ${c.id}`);
    }
    assert.equal(weakNew?.id, weakOld?.id);
    assert.equal(weakWarm?.id, weakOld?.id);
    assert.ok(coldMs < 1500, `холодный прогон 300 партий слишком медленный: ${coldMs.toFixed(1)} мс`);
    assert.ok(warmMs < 50, `повторный прогон 300 партий слишком медленный: ${warmMs.toFixed(1)} мс`);
  });
});
