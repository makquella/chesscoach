// Перевод интерфейса: у каждой строки из кода есть английский вариант с теми же вставками и разметкой.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keys } from '../tools/i18n/keys.mjs';
import EN from '../web/i18n/en.js';
import UK from '../web/i18n/uk.js';

const TXT = /\s(aria-label|title|placeholder|alt|data-aq)="[^"]*"/g;
const tags = s => (s.match(/<[^>]+>/g) || []).map(t => t.replace(TXT, ''));
const holes = s => (s.match(/\{\d+\}/g) || []).sort();

test('у каждой строки интерфейса есть перевод', () => {
  const ks = keys(), miss = [...ks].filter(k => !(k in EN)), extra = Object.keys(EN).filter(k => !ks.has(k));
  assert.deepEqual(miss, [], 'нет перевода');
  assert.deepEqual(extra, [], 'лишние строки в en.js');
});

test('перевод сохраняет вставки и разметку, русских букв в нём нет', () => {
  const bad = [];
  for (const [k, v] of Object.entries(EN)) {
    if (holes(k).join() !== holes(v).join()) bad.push('вставки: ' + k.slice(0, 60));
    if (tags(k).join() !== tags(v).join()) bad.push('разметка: ' + k.slice(0, 60));
    if (/[А-Яа-яЁё]/.test(v)) bad.push('по-русски: ' + v.slice(0, 60));
  }
  assert.deepEqual(bad, []);
});

test('у каждой строки интерфейса есть украинский перевод', () => {
  const ks = keys(), miss = [...ks].filter(k => !(k in UK)), extra = Object.keys(UK).filter(k => !ks.has(k));
  assert.deepEqual(miss, [], 'нет перевода');
  assert.deepEqual(extra, [], 'лишние строки в uk.js');
});

test('украинский перевод сохраняет вставки и разметку, русских букв в нём нет', () => {
  const bad = [];
  for (const [k, v] of Object.entries(UK)) {
    if (holes(k).join() !== holes(v).join()) bad.push('вставки: ' + k.slice(0, 60));
    if (tags(k).join() !== tags(v).join()) bad.push('разметка: ' + k.slice(0, 60));
    if (/[ЫыЭэЁёЪъ]/.test(v)) bad.push('по-русски: ' + v.slice(0, 60));
  }
  assert.deepEqual(bad, []);
});
