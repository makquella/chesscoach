import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../web/core.js';
import { PRESETS, planWork, fillOnly, refineTargets, runLanes } from '../web/analysis.js';

const OPERA = `[Event "Opera"]\n[White "Morphy"]\n[Black "Duke"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
const tick = () => new Promise(r => setTimeout(r, 0));

describe('analysis: plan', () => {
  it('asks for two lines on normal and three on smaller presets, one in book or forced positions', () => {
    const g = C.parseGame(OPERA), book = { [C.epd(C.replay(g)[0].after)]: ['C41', 'Королевская пешка'] };
    const { work, ev, n } = planWork(g, book, PRESETS.normal);
    assert.equal(PRESETS.normal.mpv, 2); assert.equal(PRESETS.fast.mpv, 3); assert.equal(PRESETS.phone.mpv, 3);
    assert.ok(PRESETS.normal.steal && !PRESETS.fast.steal);
    assert.ok(ev[n]?.mate != null || ev[n]?.wp != null, 'мат в конце оценён без движка');
    assert.ok(work.every(x => x.mpv === (x.depth === PRESETS.normal.depth ? 2 : 1)));
    assert.deepEqual(work.map(x => x.i), [...work.map(x => x.i)].sort((a, b) => b - a), 'с конца партии к началу');
    assert.equal(planWork(g, {}, PRESETS.normal, { mpv: 3 }).work.filter(x => x.mpv === 3).length, work.filter(x => x.mpv === 2).length);
  });
  it('fills a forced move from the next position', () => {
    const g = C.parseGame(OPERA), mvs = C.replay(g), ev = [];
    ev[5] = { cp: 40, lines: [{ cp: 40, depth: 18, pv: ['a2a3'] }] };
    const rest = fillOnly(g, PRESETS.normal, mvs, ev, [{ i: 4, turn: 'w' }, { i: 7, turn: 'b' }]);
    assert.equal(ev[4].cp, 40);
    assert.equal(ev[4].lines[0].pv[0], mvs[4].lan);
    assert.deepEqual(rest.map(x => x.i), [7]);
  });
  it('refines around serious mistakes, latest first', () => {
    const notes = [{ cls: 'best' }, { cls: 'blunder' }, { cls: 'good' }, { cls: 'miss' }], ev = [1, 2, 3, 4, 5].map(() => ({ lines: [] }));
    assert.deepEqual(refineTargets(notes, ev), [4, 3, 2, 1]);
    assert.deepEqual(refineTargets(notes, ev, { limit: 2 }), [4, 3]);
  });
  it('on normal also refines brilliancies and near mistakes, most important first', () => {
    const notes = [{ cls: 'inaccuracy', loss: 8 }, { cls: 'best' }, { cls: 'brilliant' }, { cls: 'mistake', loss: 12 }, { cls: 'blunder', loss: 30 }, { cls: 'inaccuracy', loss: 5 }];
    const ev = notes.map(() => ({ lines: [] })).concat([{ lines: [] }]);
    assert.deepEqual(refineTargets(notes, ev, { wide: true, limit: 4 }), [5, 4, 3, 2].filter(Boolean));
    assert.deepEqual(refineTargets(notes, ev, { wide: true, limit: 10 }), [5, 4, 3, 2, 1, 0]);
    assert.equal(PRESETS.normal.refine.wide, true);
    assert.equal(PRESETS.fast.refine.depth, PRESETS.normal.depth, 'быстрый разбор уточняет как раньше');
    assert.equal(PRESETS.deep.refine, undefined);
  });
});

describe('analysis: lanes', () => {
  const work = Array.from({ length: 40 }, (_, k) => ({ i: 40 - k }));
  // Позиции из первой четверти очереди «дорогие»: без перехвата один процесс тянул бы всё.
  const cost = item => item.i > 30 ? 8 : 1;
  async function go(opts) {
    const done = [], byLane = new Map();
    await runLanes(work, 4, async (item, lane, fresh) => {
      const l = byLane.get(lane) || []; byLane.set(lane, l);
      if (fresh) l.push([]);
      l.at(-1).push(item.i);
      for (let t = 0; t < cost(item); t++) await tick();
      done.push(item.i);
    }, opts);
    return { done, byLane };
  }
  it('counts every position once and keeps each chunk contiguous from the end', async () => {
    const { done, byLane } = await go({ steal: true });
    assert.deepEqual([...done].sort((a, b) => a - b), work.map(x => x.i).sort((a, b) => a - b));
    for (const chunks of byLane.values()) for (const c of chunks) c.forEach((x, k) => k && assert.equal(x, c[k - 1] - 1));
  });
  it('takes over half of the busiest chunk when a process runs dry', async () => {
    const steal = await go({ steal: true }), still = await go({});
    const chunks = m => [...m.byLane.values()].reduce((s, c) => s + c.length, 0);
    assert.equal(chunks(still), 4);
    assert.ok(chunks(steal) > 4, 'был перехват');
  });
  it('runs in order on one process and stops when asked', async () => {
    const seen = [];
    let n = 0;
    await runLanes(work, 1, async (item, lane, fresh) => { seen.push([item.i, lane, fresh]); n++; }, { stopped: () => n >= 3 });
    assert.deepEqual(seen, [[40, null, true], [39, null, true], [38, null, true]]);
  });
});
