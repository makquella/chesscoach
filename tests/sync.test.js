import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newestT, fresh, report } from '../web/sync.js';

const at = h => new Date(Date.UTC(2026, 11, 28, h));
const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;

test('newestT берёт самую новую партию из всех месяцев', () => {
  const cache = { '2026/11': { '2026.11.30': [{ t: at(1) }] }, '2026/12': { '2026.12.27': [{ t: at(3) }, { t: at(2) }], '2026.12.28': [] } };
  assert.equal(newestT(cache), +at(3));
  assert.equal(newestT({}), 0);
  assert.equal(newestT(undefined), 0);
});

test('fresh отдаёт только партии новее отметки, свежие первыми', () => {
  const days = { '2026.12.27': [{ t: at(5), id: 'a' }], '2026.12.28': [{ t: at(9), id: 'c' }, { t: at(7), id: 'b' }] };
  assert.deepEqual(fresh(days, +at(5)).map(x => x.id), ['c', 'b']);
  assert.deepEqual(fresh(days, +at(9)), []);
  assert.deepEqual(fresh(days, 0, 2).map(x => x.id), ['c', 'b']);
  assert.deepEqual(fresh(undefined, 0), []);
});

test('report говорит, что произошло', () => {
  assert.equal(report({ n: 1 }, plural), 'Нашёл 1 новую партию, разбираю её.');
  assert.equal(report({ n: 3 }, plural), 'Нашёл 3 новые партии, разбираю их.');
  assert.equal(report({ done: 2 }, plural), 'Новые партии уже разобраны: 2.');
  assert.equal(report({ short: 1 }, plural), 'Новая партия слишком короткая для разбора.');
  assert.match(report({}, plural), /^Новых партий пока нет\. chess\.com/);
  assert.equal(report({ cc: false }, plural), 'Новых партий пока нет.');
});
