// «Польза в цифрах»: что ChessCoach уже дал игроку, коротко и без личных данных.
// Всё считается на устройстве и никуда не отправляется. Кнопка «Скопировать сводку» кладёт в буфер
// обезличенный текст: без ников, соперников, партий, дат и самого рейтинга (только его изменение).
import { playedAt, all as proofAll } from './proof.js';
import { $t, plural } from './i18n.js';

const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const r1 = x => Math.round(x * 10) / 10;
const other = c => c === 'w' ? 'b' : 'w';
// Чей ход первым в партии: из FEN начальной позиции.
const firstMover = g => (g.start || '').split(' ')[1] === 'b' ? 'b' : 'w';

// Зевки игрока в одной разобранной партии.
export function blunders(g) {
  const f = firstMover(g); let n = 0;
  (g.an?.notes || []).forEach((x, i) => { if (x?.cls === 'blunder' && (i % 2 ? other(f) : f) === g.hero) n++; });
  return n;
}
// Контроль времени из PGN → вид партии. Как на Lichess: база плюс 40 добавок.
export function speed(tc) {
  if (!tc || tc === '-') return '';
  if (tc.includes('/')) return 'daily';
  const [b, i = 0] = tc.split('+').map(Number);
  if (!Number.isFinite(b) || !Number.isFinite(i)) return '';
  const t = b + 40 * i;
  return t < 180 ? 'bullet' : t < 480 ? 'blitz' : t < 1500 ? 'rapid' : 'classical';
}
const siteOf = g => /chess\.com/i.test(g.url || '') ? 'cc' : /lichess\.org/i.test(g.url || '') ? 'li' : '';
export const MIN = 6; // меньше партий — сравнивать «было → стало» рано
// Сколько первых и последних партий сравнивать: до 10, но не больше половины.
export const win = n => Math.min(10, Math.floor(n / 2));

// Сводка по всем партиям. tlog — журнал упражнений из proof.js.
export function summary(games, { tlog } = {}) {
  const an = (games || []).filter(g => g?.an?.notes);
  const mine = an.filter(g => g.hero && g.an.acc?.[g.hero] != null).sort((a, b) => playedAt(a) - playedAt(b));
  const s = { analysed: an.length, moves: an.reduce((n, g) => n + g.an.notes.length, 0), mine: mine.length, days: 0, acc: null, blunders: null, rating: null, drills: 0, better: 0 };
  if (mine.length >= 2) s.days = Math.max(1, Math.round((playedAt(mine.at(-1)) - playedAt(mine[0])) / 864e5));
  if (mine.length >= MIN) {
    const w = win(mine.length), a = mine.slice(0, w), b = mine.slice(-w);
    s.acc = { from: r1(avg(a.map(g => g.an.acc[g.hero]))), to: r1(avg(b.map(g => g.an.acc[g.hero]))), n: w };
    s.blunders = { from: r1(avg(a.map(blunders))), to: r1(avg(b.map(blunders))), n: w };
  }
  // Рейтинг сравним только внутри одного аккаунта на одном сайте и в одном контроле.
  const groups = {};
  for (const g of mine) {
    const r = parseInt(g.hero === 'w' ? g.we : g.be, 10), site = siteOf(g), sp = speed(g.tc);
    const name = g.hero === 'w' ? g.white : g.black;
    const nick = typeof name === 'string' ? name.trim().toLowerCase() : '';
    if (site && sp && nick && Number.isFinite(r) && r >= 100) (groups[site + '|' + sp + '|' + nick] ||= []).push(r);
  }
  const top = Object.entries(groups).filter(([, l]) => l.length >= MIN).sort((x, y) => y[1].length - x[1].length)[0];
  if (top) { const [site, sp] = top[0].split('|'), l = top[1]; s.rating = { site, speed: sp, from: l[0], to: l.at(-1), games: l.length }; }
  for (const m of Object.values(tlog || {})) for (const n of Object.values(m || {})) if (typeof n === 'number') s.drills += n;
  s.better = proofAll(games || [], tlog).filter(r => r.verdict === 'proven' || r.verdict === 'likely').length;
  return s;
}

const num = x => x.toFixed(1); // как точность на остальных экранах
const signed = x => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x);
export const SPEED = { bullet: $t('пуля'), blitz: $t('блиц'), rapid: $t('рапид'), classical: $t('классика'), daily: $t('по переписке') };
const SITE = { cc: 'chess.com', li: 'Lichess' };
const games = n => plural(n, $t('партия'), $t('партии'), $t('партий'));

// Текст для буфера обмена: только числа, которые можно показать кому угодно.
export function text(s) {
  const out = [s.days ? $t`ChessCoach, за ${plural(s.days, $t('день'), $t('дня'), $t('дней'))}:` : 'ChessCoach:'];
  out.push($t`— разобрано партий: ${s.analysed}, ходов: ${s.moves}`);
  if (s.acc) out.push($t`— точность: ${num(s.acc.from)} → ${num(s.acc.to)} (первые и последние ${games(s.acc.n)})`);
  if (s.blunders) out.push($t`— зевков за партию: ${num(s.blunders.from)} → ${num(s.blunders.to)}`);
  if (s.rating) out.push($t`— рейтинг (${SPEED[s.rating.speed]}, ${SITE[s.rating.site]}): ${signed(s.rating.to - s.rating.from)} за ${plural(s.rating.games, $t('партию'), $t('партии'), $t('партий'))}`);
  if (s.drills) out.push($t`— упражнений на своих ошибках и задачах: ${s.drills}`);
  if (s.better) out.push($t`— тем, где ошибок в партиях стало меньше после тренировки: ${s.better}`);
  out.push($t('Посчитано на моём устройстве, партии и ники никуда не уходят. github.com/makquella/chesscoach'));
  return out.join('\n');
}

// Блок на экране «Прогресс».
export function section(s) {
  const pair = (a, b) => `${num(a)} <span class="mut">→</span> ${num(b)}`;
  const cell = (v, t, sub = '') => `<div><dd>${v}</dd><dt>${t}</dt>${sub ? `<p class="mut">${sub}</p>` : ''}</div>`;
  const cells = [cell(s.analysed, $t('Разобрано партий'), plural(s.moves, $t('ход'), $t('хода'), $t('ходов')))];
  if (s.acc) cells.push(cell(pair(s.acc.from, s.acc.to), $t('Точность'), $t`первые и последние ${games(s.acc.n)}`));
  if (s.blunders) cells.push(cell(pair(s.blunders.from, s.blunders.to), $t('Зевков за партию'), $t`первые и последние ${games(s.blunders.n)}`));
  if (s.rating) cells.push(cell(`${s.rating.from} <span class="mut">→</span> ${s.rating.to}`, $t`Рейтинг, ${SPEED[s.rating.speed]}`, `${SITE[s.rating.site]}, ${games(s.rating.games)}`));
  if (s.drills) cells.push(cell(s.drills, $t('Упражнений'), $t('свои ошибки, задачи, дебюты')));
  if (s.better) cells.push(cell(s.better, $t('Тем стало лучше'), $t('ошибок в партиях меньше после тренировки')));
  const wait = s.acc ? '' : $t`<p class="mut">Сравнение «было → стало» появится после ${MIN} разобранных своих партий.</p>`;
  return $t`<section class="impact"><div class="hd"><h2>Польза в цифрах</h2><span class="sp"></span><button class="btn" id="impcp">Скопировать сводку</button></div><p class="mut" style="margin-top:6px">Что ChessCoach уже дал тебе. Считается только на этом устройстве. В сводку не попадают ни ники, ни соперники, ни партии, ни даты: ею можно поделиться.</p>${wait}<dl>${cells.join('')}</dl></section>`;
}
