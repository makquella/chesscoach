// Программа на украинском: язык ставится до импорта модулей, как в i18n-en.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.CC_LANG = 'uk';
const I = await import('../web/i18n.js');
const C = await import('../web/core.js');
const E = await import('../web/explain.js');
const V = await import('../web/voice.js');
const S = await import('../web/shadow.js');

test('язык украинский', () => { assert.equal(I.LANG, 'uk'); assert.equal(I.LOC, 'uk'); assert.ok(I.isUk); assert.ok(!I.isEn); });

test('классы ходов принятыми словами', () => {
  assert.equal(C.CLS.blunder.name, 'Груба помилка');
  assert.equal(C.CLS.mistake.name, 'Помилка');
  assert.equal(C.CLS.inaccuracy.name, 'Неточність');
  assert.equal(C.CLS.brilliant.name, 'Блискучий');
});

test('числа со словом по украинским правилам', () => {
  const p = n => I.plural(n, I.$t('партия'), I.$t('партии'), I.$t('партий'));
  assert.equal(p(1), '1 партія'); assert.equal(p(3), '3 партії'); assert.equal(p(5), '5 партій'); assert.equal(p(21), '21 партія'); assert.equal(p(12), '12 партій');
});

test('фигуры в падежах: пішак, тура', () => {
  assert.equal(E.material(1), 'пішака'); assert.equal(E.material(5), 'туру');
});

test('голос читает ходы по-украински', () => {
  assert.equal(V.square('e4'), 'е чотири');
  assert.match(V.sanSpeech('Rxe5'), /^тура /);
});

test('тень называется по месяцу в родительном падеже', () => {
  assert.equal(S.monthGen('2026.11', new Date(2026, 11, 31)), 'листопада');
  assert.equal(S.name('2026.11', new Date(2026, 11, 31)), 'Тінь листопада');
});

test('стратегическое объяснение на украинском', () => {
  const g = { id: 'uk-strat', start: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: ['e2e4', 'e7e5', 'f2f3', 'g8f6', 'b1c3', 'c7c5'] };
  const r = E.why({ mvs: C.replay(g), i: 5, phase: 0, line: ['f1c4', 'd7d6', 'd2d3', 'a7a6'], best: ['f8c5', 'c3a4', 'c5e7', 'd2d4'], down: 0, up: 0, wa: 58, wb: 46 });
  assert.match(r.text, /d5/); assert.match(r.text, /Шанси на перемогу/); assert.doesNotMatch(r.text, /[ыэёъ]/i);
});
