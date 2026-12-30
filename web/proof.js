// «Доказанный прогресс»: работает ли тренировка темы в настоящих партиях.
// Сравниваем, как часто ты ошибался на этой теме в своих партиях до тренировки и после неё,
// и честно говорим, хватает ли партий, чтобы разница не была случайной.
import * as C from './core.js';
import { FROM } from './tactics.js';
import { dayKey } from './chesscom.js';
import { $t } from './i18n.js';

export const MIN_TRAIN = 10;   // столько упражнений по теме — и тема считается «тренированной»
export const MIN_BEFORE = 5;   // партий до тренировки, чтобы было с чем сравнивать
export const MIN_AFTER = 3;    // партий после

// Темы ошибок из партий (ключи C.THEMES), которым учат задачи с такими кодами тем.
export function themesForKinds(kinds) {
  const out = new Set();
  for (const k of String(kinds || '')) for (const [t, ks] of Object.entries(FROM)) if (ks.includes(k)) out.add(t);
  return [...out];
}

// Записать упражнение: db.tlog[тема][день] = сколько упражнений.
export function log(db, themes, when = new Date()) {
  const day = dayKey(when);
  db.tlog ||= {};
  for (const t of themes || []) {
    if (!C.THEMES[t]) continue;
    const m = db.tlog[t] ||= {};
    m[day] = (m[day] || 0) + 1;
  }
}

const dayMs = d => { const [y, m, dd] = d.split('.').map(Number); return new Date(y, m - 1, dd).getTime(); };
// Когда сыграна партия: точное время с chess.com/Lichess, иначе дата из PGN, иначе когда добавлена.
export function playedAt(g) {
  if (g.ts) return +g.ts;
  if (/^\d{4}\.\d{2}\.\d{2}$/.test(g.date || '')) return dayMs(g.date) + 12 * 36e5;
  return g.added || 0;
}

// С какого дня тема тренирована (набрано MIN_TRAIN упражнений) и сколько упражнений всего.
export function trainedSince(tlog, theme) {
  const days = Object.entries(tlog?.[theme] || {}).sort(([a], [b]) => a.localeCompare(b));
  let sum = 0, since = null;
  for (const [d, n] of days) { sum += n; if (since == null && sum >= MIN_TRAIN) since = dayMs(d); }
  return { since, total: sum };
}

// Сколько ходов сделал ты и сколько из них — серьёзные ошибки на этой теме.
function count(gs, theme) {
  let moves = 0, errs = 0;
  for (const g of gs) {
    const mvs = C.replay(g);
    g.an.notes.forEach((n, i) => {
      if (mvs[i]?.color !== g.hero || n.cls === 'book' || n.cls === 'forced') return;
      moves++;
      if (n.theme === theme && C.isSerious(n.cls)) errs++;
    });
  }
  return { games: gs.length, moves, errs, rate: moves ? 100 * errs / moves : 0 };
}

// P(X <= k) для X ~ Binomial(n, p): насколько вероятно получить так мало ошибок после тренировки случайно.
export function binomCdf(k, n, p) {
  if (k >= n) return 1;
  if (p <= 0) return 1;
  if (p >= 1) return k >= n ? 1 : 0;
  let term = (1 - p) ** n, sum = term;
  for (let i = 1; i <= k; i++) { term *= (n - i + 1) / i * p / (1 - p); sum += term; }
  return Math.min(1, sum);
}

// Итог по одной теме. verdict: 'proven' — надёжно меньше, 'likely' — похоже меньше,
// 'same' — разницы не видно, 'worse' — ошибок стало больше, 'wait' — мало партий после тренировки.
export function effect(games, tlog, theme) {
  const { since, total } = trainedSince(tlog, theme);
  if (since == null) return null;
  const gs = games.filter(g => g.an?.notes?.length && g.hero);
  const before = count(gs.filter(g => playedAt(g) < since), theme);
  const after = count(gs.filter(g => playedAt(g) >= since + 864e5), theme); // день начала тренировки не считаем
  const res = { theme, name: C.THEMES[theme].name, since, total, before, after, change: null, p: null, verdict: 'wait' };
  if (before.games < MIN_BEFORE || !before.errs) { res.verdict = before.games < MIN_BEFORE ? 'nobase' : 'clean'; return res; }
  if (after.games < MIN_AFTER || after.moves < 60) return res;
  res.change = Math.round(100 * (after.rate - before.rate) / before.rate);
  // При одной и той же частоте ошибок доля ошибок «после» среди всех ошибок темы пропорциональна числу ходов.
  const k = before.errs + after.errs, share = after.moves / (after.moves + before.moves);
  res.p = binomCdf(after.errs, k, share);
  const pWorse = 1 - binomCdf(after.errs - 1, k, share);
  res.verdict = res.p < .05 ? 'proven' : res.p < .2 && res.change < 0 ? 'likely' : pWorse < .1 ? 'worse' : 'same';
  return res;
}

const ORDER = { proven: 0, likely: 1, worse: 2, same: 3, wait: 4, clean: 5, nobase: 6 };
export function all(games, tlog) {
  return Object.keys(tlog || {}).map(t => C.THEMES[t] && effect(games, tlog, t)).filter(Boolean)
    .sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || b.total - a.total);
}

const r1 = x => x.toFixed(1).replace('.', ',');
const VERDICT = {
  proven: r => $t`Работает: ошибок стало на ${-r.change}% меньше, и это уже не случайность.`,
  likely: r => $t`Похоже, работает: ошибок на ${-r.change}% меньше. Ещё несколько партий подтвердят.`,
  same: () => $t('Разницы в партиях пока не видно. Тренируй тему в разных позициях, не только в задачах.'),
  worse: r => $t`Ошибок на ${r.change}% больше. Возможно, соперники стали сильнее: проверь на следующих партиях.`,
  wait: r => $t`Сыграй ещё ${Math.max(1, MIN_AFTER - r.after.games)} ${MIN_AFTER - r.after.games === 1 ? $t('партию') : $t('партии')}, и станет видно, помогает ли тренировка.`,
  clean: () => $t('До тренировки ошибок на этой теме в партиях не было: сравнивать не с чем.'),
  nobase: () => $t('Мало партий до тренировки, сравнивать не с чем. Следи за результатом дальше.'),
};
// Короткий текст для карточки темы.
export function text(r) {
  const nums = r.after.games ? $t`До: ${r1(r.before.rate)} на 100 ходов (${r.before.games} парт.), после: ${r1(r.after.rate)} (${r.after.games} парт.).` : '';
  return { verdict: VERDICT[r.verdict](r), nums };
}
