import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../web/voice.js';

describe('voice: moves in words', () => {
  const cases = [
    ['e4', 'е четыре'], ['Nf3', 'конь эф три'], ['exd5', 'е бьёт дэ пять'], ['Nxe5+', 'конь бьёт е пять, шах'],
    ['Qh7#', 'ферзь аш семь, мат'], ['O-O', 'короткая рокировка'], ['O-O-O+', 'длинная рокировка, шах'],
    ['Nbd2', 'конь бэ дэ два'], ['R1e2', 'ладья один е два'], ['e8=Q', 'е восемь, превращение в ферзя'], ['Bxf7+!', 'слон бьёт эф семь, шах'],
  ];
  for (const [san, want] of cases) it(san, () => assert.equal(V.sanSpeech(san), want));
  it('leaves non-moves alone', () => assert.equal(V.sanSpeech('ничья'), 'ничья'));
});

describe('voice: slide text', () => {
  it('reads figurines, squares and plain text', () => {
    const html = '<span class="nw"><i class="fg wn" role="img" aria-label="конь"></i>f3</span>. Неточность. <p>Лучше было e4, а после ♘xe5 соперник выигрывает пешку &amp; темп.</p>';
    assert.equal(V.speech(html), 'конь эф три. Неточность. Лучше было е четыре, а после конь бьёт е пять соперник выигрывает пешку & темп.');
  });
  it('does not mangle ordinary words and numbers', () => {
    assert.equal(V.speech('Точность 85%, 3 ошибки в 12 ходах'), 'Точность 85%, 3 ошибки в 12 ходах');
    assert.equal(V.speech(''), '');
  });
});

describe('voice: picking a voice', () => {
  it('prefers a known Russian voice, then any Russian one', () => {
    const list = [{ name: 'Samantha', lang: 'en-US' }, { name: 'Some Russian', lang: 'ru-RU' }, { name: 'Milena', lang: 'ru-RU' }];
    assert.equal(V.pickVoice(list).name, 'Milena');
    assert.equal(V.pickVoice(list.slice(0, 2)).name, 'Some Russian');
    assert.equal(V.pickVoice([{ name: 'Samantha', lang: 'en-US' }]), null);
  });
  it('is silent without speech support', () => {
    assert.equal(V.supported(), false);
    V.setOn(true); assert.equal(V.isOn(), false);
    assert.doesNotThrow(() => V.say('e4'));
  });
});
