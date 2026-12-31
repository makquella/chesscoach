// Голосовой тренер: читает вслух разбор ходов, решения задач и предупреждения тренера по-русски.
// Синтез речи встроен в браузер и Windows (Web Speech API): без сети и без сервера.
import { $t, isEn, isUk } from './i18n.js';
// По-английски поля читаются как есть: «e5», а фигуры называются английскими словами.
const LET = isEn ? { a: 'a', b: 'b', c: 'c', d: 'd', e: 'e', f: 'f', g: 'g', h: 'h' } : isUk ? { a: 'а', b: 'бе', c: 'це', d: 'де', e: 'е', f: 'еф', g: 'же', h: 'аш' } : { a: 'а', b: 'бэ', c: 'цэ', d: 'дэ', e: 'е', f: 'эф', g: 'жэ', h: 'аш' };
const NUM = isEn ? ['', '1', '2', '3', '4', '5', '6', '7', '8'] : isUk ? ['', 'один', 'два', 'три', 'чотири', 'пʼять', 'шість', 'сім', 'вісім'] : ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь'];
const PIECE = isEn ? { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' } : isUk ? { K: 'король', Q: 'ферзь', R: 'тура', B: 'слон', N: 'кінь' } : { K: 'король', Q: 'ферзь', R: 'ладья', B: 'слон', N: 'конь' };
const PROMO = isEn ? PIECE : isUk ? { Q: 'ферзя', R: 'туру', B: 'слона', N: 'коня' } : { Q: 'ферзя', R: 'ладью', B: 'слона', N: 'коня' };
const FIG = Object.fromEntries([...'♔♕♖♗♘'].flatMap((c, i) => [[c, PIECE['KQRBN'[i]]], [String.fromCharCode(c.charCodeAt(0) + 6), PIECE['KQRBN'[i]]]]));

export const square = sq => isEn ? sq : `${LET[sq[0]]} ${NUM[+sq[1]]}`;

// Ход в записи SAN словами: Nxe5+ → «конь бьёт е пять, шах».
export function sanSpeech(san) {
  const s = String(san).trim(), c = s.replace(/[!?]+$/, ''), tail = /#$/.test(c) ? $t(', мат') : /\+$/.test(c) ? $t(', шах') : '', b = c.replace(/[+#]+$/, '');
  if (/^(O-O-O|0-0-0)$/.test(b)) return $t('длинная рокировка') + tail;
  if (/^(O-O|0-0)$/.test(b)) return $t('короткая рокировка') + tail;
  const m = /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?$/.exec(b);
  if (!m) return s;
  const [, p, ff, fr, x, to, pr] = m, w = [];
  if (p) w.push(PIECE[p]);
  if (ff) w.push(LET[ff]);
  if (fr) w.push(NUM[+fr]);
  if (x) w.push($t('бьёт'));
  w.push(square(to));
  if (pr) w.push($t(', превращение в ') + PROMO[pr]);
  return w.join(' ').replace(' ,', ',') + tail;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', mdash: '—', ndash: '–', laquo: '«', raquo: '»' };

// Текст для озвучки из HTML слайда: фигурки словами, ходы и поля словами, без разметки.
export function speech(html) {
  let t = String(html ?? '')
    .replace(/<i[^>]*aria-label="([^"]*)"[^>]*><\/i>/g, '$1 ')
    .replace(/<img[^>]*alt="([^"]*)"[^>]*>/g, '$1 ')
    .replace(/<\/(p|div|li)>/g, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#\d+|[a-z]+);/g, (e, k) => k[0] === '#' ? String.fromCharCode(+k.slice(1)) : ENT[k] ?? ' ')
    .replace(/[♔♕♖♗♘♚♛♜♝♞]/g, c => FIG[c] + ' ');
  t = t.replace(/(^|[^\w])(O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?)(?![\w])/g, (_, a, san) => a + sanSpeech(san))
    .replace(/(^|[^\w])x([a-h][1-8])(?![\w])/g, (_, a, sq) => $t`${a}бьёт ${square(sq)}`);
  return t.replace(/\s+([.,!?:;])/g, '$1').replace(/([.!?])(\s*\.)+/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

// Лучший русский голос из доступных: сначала известные качественные, потом любой русский.
export function pickVoice(list) {
  const ru = (list || []).filter(v => (isEn ? /^en/i : isUk ? /^uk/i : /^ru/i).test(v.lang || ''));
  return ru.find(v => (isEn ? /google|samantha|daniel|aria|jenny|guy|zira|david/i : isUk ? /google|lesya|polina|ostap|natalia/i : /google|milena|yuri|irina|pavel|svetlana|dmitry|dariya/i).test(v.name || '')) || ru[0] || null;
}

let on = false, voice = null;
const synth = () => globalThis.speechSynthesis;
export const supported = () => !!synth() && typeof globalThis.SpeechSynthesisUtterance === 'function';
const refresh = () => { voice = pickVoice(synth().getVoices()); };
export function setOn(v) {
  on = !!v && supported();
  if (!supported()) return;
  if (on) { refresh(); synth().onvoiceschanged = refresh; } else stop();
}
export const isOn = () => on;
export function hasRussian() { if (!supported()) return false; refresh(); return !!voice; }
export function stop() { if (supported()) synth().cancel(); }

// Новая фраза обрывает старую: при листании ходов тренер не отстаёт.
export function say(html) {
  if (!on) return;
  const t = speech(html); if (!t) return;
  stop();
  const u = new globalThis.SpeechSynthesisUtterance(t);
  u.lang = isEn ? 'en-US' : isUk ? 'uk-UA' : 'ru-RU'; u.rate = 1.05; if (voice) u.voice = voice;
  synth().speak(u);
}
