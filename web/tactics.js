// Задачи на тактику из открытой базы Lichess: загрузка, подбор по уровню и темам, рейтинг.
// Строка tactics.txt: id|позиция до хода соперника|ходы (первый за соперника)|рейтинг|коды тем.
import { $t } from './i18n.js';

// Пример на плитке — настоящая лёгкая задача из той же базы: позиция, ход соперника, первый ход решения.
export const KINDS = {
  1: { name: $t('Мат в 1 ход'), how: $t('Перебери все шахи. После нужного королю некуда уйти, а шах нечем закрыть и некому взять.'), ex: ['1k6/8/1K4R1/p5p1/6B1/8/6r1/8 b - - 2 52', 'g2g4', 'g6g8'] },
  2: { name: $t('Мат в 2 хода'), how: $t('Начни с шахов и ходов, которые отнимают у короля последнее поле.'), ex: ['6k1/6p1/3K1pP1/5r2/8/8/1R6/8 b - - 1 82', 'f5e5', 'b2b8'] },
  3: { name: $t('Мат в 3 хода'), how: $t('Считай только ответы, которые у соперника есть. Каждый шах сокращает их число.'), ex: ['5r1k/7p/6bP/8/6K1/8/8/2R5 b - - 8 47', 'f8f2', 'c1c8'] },
  b: { name: $t('Последняя горизонталь'), how: $t('Король заперт своими пешками. Ищи, как ладье или ферзю попасть на последний ряд.'), ex: ['7k/6pp/8/8/R7/2P4r/1P4K1/8 b - - 1 42', 'h3d3', 'a4a8'] },
  f: { name: $t('Вилка'), how: $t('Один ход, две цели. Ищи поле, с которого фигура бьёт сразу короля и ещё что-нибудь.'), ex: ['8/2r2k2/4p1p1/6N1/8/5P2/6K1/8 b - - 2 58', 'f7g7', 'g5e6'] },
  p: { name: $t('Связка'), how: $t('Фигура не может уйти: за ней король или что-то дороже. Нападай на неё ещё раз.'), ex: ['8/R7/6p1/4pp2/6k1/4n3/5K2/8 b - - 1 45', 'e3c4', 'a7a4'] },
  s: { name: $t('Сквозной удар'), how: $t('Нападай на дорогую фигуру: она уйдёт, а бить будешь ту, что стояла за ней.'), ex: ['8/8/3P1R2/4k3/8/6pK/6P1/3r4 w - - 0 47', 'f6h6', 'd1h1'] },
  d: { name: $t('Вскрытое нападение'), how: $t('Одна фигура отходит с ударом и открывает линию другой. Отбить сразу два удара трудно.'), ex: ['8/8/8/3ppk2/5r2/4KP2/8/5R2 b - - 1 55', 'e5e4', 'f3e4'] },
  h: { name: $t('Фигура без защиты'), how: $t('После хода соперника проверь, что он перестал защищать.'), ex: ['8/8/6k1/1p2KpP1/2b5/8/3B4/8 b - - 14 59', 'c4d5', 'e5d5'] },
  t: { name: $t('Пойманная фигура'), how: $t('У фигуры не осталось полей для отхода. Не спеши с шахом, сначала закрой последнее.'), ex: ['8/2k2p2/b7/P1K1P3/1P6/8/8/8 b - - 6 49', 'c7b7', 'b4b5'] },
  l: { name: $t('Отвлечение и завлечение'), how: $t('Заставь защитника уйти с важного поля или замани фигуру туда, где по ней ударят.'), ex: ['8/8/8/R6P/P5k1/4n3/6r1/7K b - - 1 50', 'g4g3', 'a5g5'] },
  g: { name: $t('Снятие защиты'), how: $t('Найди, кто защищает нужную фигуру, и забери этого защитника.'), ex: ['6k1/8/4PRK1/6P1/8/8/1b2r1P1/8 w - - 9 73', 'g2g4', 'b2f6'] },
  z: { name: $t('Промежуточный ход'), how: $t('Не бери сразу. Сначала шах или угроза посильнее, а взять успеешь потом.'), ex: ['8/8/8/5pk1/7R/5P1K/3r2P1/8 b - - 0 48', 'd2g2', 'f3f4'] },
  x: { name: $t('Жертва'), how: $t('Отдай материал, если дальше все ответы соперника вынужденные.'), ex: ['8/8/2k5/p6P/3B4/1p1n2K1/8/8 b - - 0 49', 'b3b2', 'd4b2'] },
  q: { name: $t('Тихий ход'), how: $t('Ни шаха, ни взятия, а отбиться нечем. Ищи ход с угрозой.'), ex: ['8/8/7K/p5p1/6P1/1k3P1P/8/8 w - - 1 49', 'h6g5', 'a5a4'] },
  k: { name: $t('Атака на короля'), how: $t('Считай, кто атакует и кто защищает. Начинай с самых сильных ударов у короля.'), ex: ['6k1/5ppp/2p2Nr1/8/n2N3b/P3R3/2P2PP1/4K3 b - - 3 29', 'g7f6', 'e3e8'] },
  c: { name: $t('Защита'), how: $t('Сначала пойми, чем грозит соперник. Верный ход тут часто единственный.'), ex: ['8/8/K7/1R1pk3/r7/8/PP6/8 w - - 2 57', 'b5a5', 'a4a5'] },
  a: { name: $t('Проходная пешка'), how: $t('Пешка у цели стоит фигуры. Проверь, успевает ли соперник её остановить.'), ex: ['8/8/7K/p5P1/3k4/2p3P1/B7/8 w - - 0 63', 'g5g6', 'c3c2'] },
};
// Каким темам задач учат ошибки из партий (ключи THEMES из explain.js).
export const FROM = { hung: 'hc', guard: 'g', ignored: 'c', fork: 'f', pin: 'ps', disc: 'd', trap: 't', allowed: 'clz', mateIn: '2bc', back: 'b', mateOut: '123', missed: 'hf' };

let list = null;
export async function load() {
  list ||= (await (await fetch('tactics.txt')).text()).trim().split(/\r?\n/).map(l => { const [id, fen, mv, r, k] = l.split('|'); return { id, fen: fen + ' 0 1', mv: mv.split(' '), r: +r, k: (k || '').trim() }; });
  return list;
}
export const byId = id => list?.find(p => p.id === id);
export const all = () => list || [];
export const fresh = r => ({ r, n: 0, ok: 0, th: {}, seen: [], h: [] });

// Вес темы: базовый, плюс частота таких ошибок в партиях, плюс промахи в самих задачах.
export function weights(st, own) {
  const w = {}, sum = Object.values(own).reduce((s, n) => s + n, 0) || 1;
  for (const k in KINDS) w[k] = 1;
  if (st.r > 1300) w[1] = .2;
  if (st.r > 1700) w[2] = .5;
  if (st.r < 1200) { w[3] = .3; w.q = .3; w.z = .5; }
  for (const [t, ks] of Object.entries(FROM)) for (const k of ks) w[k] += 8 * (own[t] || 0) / sum / ks.length;
  for (const [k, [n, ok]] of Object.entries(st.th)) if (n >= 4) w[k] *= 1 + 1.5 * (1 - ok / n);
  return w;
}
export const ownCount = (own, k) => Object.entries(FROM).reduce((s, [t, ks]) => s + (ks.includes(k) ? own[t] || 0 : 0), 0);

const rnd = a => a[Math.floor(Math.random() * a.length)];
// Задача чуть легче рейтинга: верных решений должно выходить около двух третей.
export function pick(st, own, only) {
  const w = weights(st, own), aim = st.r - 110 + Math.random() * 180 - 90;
  let k = only;
  if (!k) { let r = Math.random() * Object.values(w).reduce((s, x) => s + x, 0); k = Object.keys(w).find(x => (r -= w[x]) <= 0) || 'f'; }
  const all = list.filter(p => p.k.includes(k)), seen = new Set(st.seen);
  for (let d = 60; d < 3000; d *= 1.7) { const c = all.filter(p => !seen.has(p.id) && Math.abs(p.r - aim) < d); if (c.length >= 4 || (c.length && d > 400)) return rnd(c); }
  // Тема решена целиком: начинаем её заново.
  const ids = new Set(all.map(p => p.id)); st.seen = st.seen.filter(id => !ids.has(id));
  return rnd(all.filter(p => Math.abs(p.r - aim) < 300)) || rnd(all);
}
// Рейтинг считается как в шахматах: первые задачи двигают его сильно, дальше меньше.
export function rate(st, p, ok) {
  const e = 1 / (1 + 10 ** ((p.r - st.r) / 400)), k = st.n < 15 ? 70 : st.n < 50 ? 32 : 16;
  const was = st.r, d = Math.round(k * (ok - e)) || (ok ? 1 : -1);
  st.r = Math.min(2800, Math.max(400, st.r + d)); st.n++; st.ok += +ok; st.seen.push(p.id);
  st.h.push(st.r); if (st.h.length > 60) st.h.shift();
  for (const c of p.k) { const t = st.th[c] ||= [0, 0]; t[0]++; t[1] += +ok; }
  return st.r - was;
}
