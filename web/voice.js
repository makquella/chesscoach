// Голосовой тренер: читает вслух разбор ходов, решения задач и предупреждения тренера по-русски.
// Синтез речи встроен в браузер и Windows (Web Speech API): без сети и без сервера.
const LET = { a: 'а', b: 'бэ', c: 'цэ', d: 'дэ', e: 'е', f: 'эф', g: 'жэ', h: 'аш' };
const NUM = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь'];
const PIECE = { K: 'король', Q: 'ферзь', R: 'ладья', B: 'слон', N: 'конь' };
const PROMO = { Q: 'ферзя', R: 'ладью', B: 'слона', N: 'коня' };
const FIG = { '♔': 'король', '♕': 'ферзь', '♖': 'ладья', '♗': 'слон', '♘': 'конь', '♚': 'король', '♛': 'ферзь', '♜': 'ладья', '♝': 'слон', '♞': 'конь' };

export const square = sq => `${LET[sq[0]]} ${NUM[+sq[1]]}`;

// Ход в записи SAN словами: Nxe5+ → «конь бьёт е пять, шах».
export function sanSpeech(san) {
  const s = String(san).trim(), c = s.replace(/[!?]+$/, ''), tail = /#$/.test(c) ? ', мат' : /\+$/.test(c) ? ', шах' : '', b = c.replace(/[+#]+$/, '');
  if (/^(O-O-O|0-0-0)$/.test(b)) return 'длинная рокировка' + tail;
  if (/^(O-O|0-0)$/.test(b)) return 'короткая рокировка' + tail;
  const m = /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?$/.exec(b);
  if (!m) return s;
  const [, p, ff, fr, x, to, pr] = m, w = [];
  if (p) w.push(PIECE[p]);
  if (ff) w.push(LET[ff]);
  if (fr) w.push(NUM[+fr]);
  if (x) w.push('бьёт');
  w.push(square(to));
  if (pr) w.push(', превращение в ' + PROMO[pr]);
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
    .replace(/(^|[^\w])x([a-h][1-8])(?![\w])/g, (_, a, sq) => `${a}бьёт ${square(sq)}`);
  return t.replace(/\s+([.,!?:;])/g, '$1').replace(/([.!?])(\s*\.)+/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

// Лучший русский голос из доступных: сначала известные качественные, потом любой русский.
export function pickVoice(list) {
  const ru = (list || []).filter(v => /^ru/i.test(v.lang || ''));
  return ru.find(v => /google|milena|yuri|irina|pavel|svetlana|dmitry|dariya/i.test(v.name || '')) || ru[0] || null;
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
  u.lang = 'ru-RU'; u.rate = 1.05; if (voice) u.voice = voice;
  synth().speak(u);
}
