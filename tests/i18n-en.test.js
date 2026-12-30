// Программа на английском: модули берут язык при загрузке, поэтому язык ставится до импорта.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.CC_LANG = 'en';
const I = await import('../web/i18n.js');
const C = await import('../web/core.js');
const V = await import('../web/voice.js');
const Ch = await import('../web/chesscom.js');

test('язык английский', () => { assert.equal(I.LANG, 'en'); assert.equal(I.LOC, 'en-US'); });

test('классы ходов называются как на chess.com и Lichess', () => {
  assert.equal(C.CLS.brilliant.name, 'Brilliant');
  assert.equal(C.CLS.inaccuracy.name, 'Inaccuracy');
  assert.equal(C.CLS.mistake.name, 'Mistake');
  assert.equal(C.CLS.blunder.name, 'Blunder');
  assert.equal(C.CLS.book.name, 'Book');
});

test('шаблоны и числа', () => {
  assert.equal(I.plural(1, I.$t('партия'), I.$t('партии'), I.$t('партий')), '1 game');
  assert.equal(I.plural(3, I.$t('партия'), I.$t('партии'), I.$t('партий')), '3 games');
  assert.equal(I.plural(21, I.$t('партия'), I.$t('партии'), I.$t('партий')), '21 games');
  const n = 3;
  assert.equal(I.$t`Разбираю ${n} из ${7}`, 'Analyzing 3 of 7');
  assert.equal(I.$t('Строка, которой нет в словаре'), 'Строка, которой нет в словаре');
});

test('голос тренера читает ходы по-английски', () => {
  assert.equal(V.sanSpeech('Nxe5+'), 'knight takes e5, check');
  assert.equal(V.sanSpeech('O-O'), 'castles kingside');
  assert.equal(V.sanSpeech('e8=Q#'), 'e8, promotes to queen, checkmate');
});

test('контроль времени и виды партий', () => {
  assert.equal(Ch.KIND.blitz, 'Blitz');
  assert.equal(Ch.tcText('1/86400'), '1 d per move');
});

test('фигурки ставятся только в записи хода, а не в английских словах', () => {
  assert.equal(C.fig('Black plays Nf3, Rook endings, e8=Q'), 'Black plays ♘f3, Rook endings, e8=♕');
});
