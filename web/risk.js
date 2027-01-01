// «Карта риска зевков»: в каких ситуациях ты ошибаешься чаще своего обычного.
// По разобранным партиям считаем частоту серьёзных ошибок в каждой ситуации и сравниваем с твоей средней.
import * as C from './core.js';
import * as Tm from './time.js';
import { $t, isEn } from './i18n.js';

export const MIN_N = 15;     // ходов в ситуации, чтобы о ней говорить
export const MIN_RR = 1.3;   // во сколько раз чаще обычного — уже риск

export const LABEL = {
  'ph:0': $t('в дебюте'), 'ph:1': $t('в миттельшпиле'), 'ph:2': $t('в эндшпиле'),
  reply: $t('сразу после взятия или шаха соперника'),
  low: $t('когда на часах почти не осталось времени'),
  fast: $t('когда ходишь быстро, хотя время есть'),
  only: $t('когда хороший ход только один'),
  ahead: $t('когда у тебя большой перевес'),
  behind: $t('когда ты проигрываешь'),
};

// Ситуации каждого своего хода в партии: [{ keys, bad }].
export function situations(g) {
  if (!g?.an?.notes?.length || !g.hero) return [];
  const mvs = C.replay(g), sp = Tm.spent(g), tc = Tm.parseTc(g.tc), lim = tc ? Tm.limits(tc) : null, out = [];
  g.an.notes.forEach((n, i) => {
    const m = mvs[i];
    if (!m || m.color !== g.hero || n.cls === 'book' || n.cls === 'forced') return;
    const keys = ['ph:' + (n.ph ?? 1)], prev = mvs[i - 1], ev = g.an.ev[i];
    if (prev && (prev.captured || /[+#]/.test(prev.san))) keys.push('reply');
    const s = sp?.[i];
    if (s && lim) { if (s.left < lim.low) keys.push('low'); else if (s.t <= lim.fast && s.left >= lim.spare) keys.push('fast'); }
    const ls = ev?.lines || [];
    if (ls[1]) { const gap = C.winFor(ls[0], m.color) - C.winFor(ls[1], m.color); if (gap >= 18) keys.push('only'); }
    if (ev) { const w = C.winFor(ev, m.color); if (w >= 75) keys.push('ahead'); else if (w <= 25) keys.push('behind'); }
    out.push({ keys, bad: C.isSerious(n.cls) });
  });
  return out;
}

// Профиль риска: средняя частота ошибок и ситуации, где она заметно выше.
export function profile(games) {
  const cnt = {};
  let moves = 0, bad = 0;
  for (const g of games || []) for (const s of situations(g)) {
    moves++; if (s.bad) bad++;
    for (const k of s.keys) { const c = cnt[k] ||= { n: 0, bad: 0 }; c.n++; if (s.bad) c.bad++; }
  }
  if (moves < 60 || !bad) return null;
  const base = bad / moves;
  const rows = Object.entries(cnt).filter(([k, c]) => LABEL[k] && c.n >= MIN_N).map(([k, c]) => ({ key: k, label: LABEL[k], n: c.n, bad: c.bad, rate: c.bad / c.n, rr: (c.bad / c.n) / base }))
    .sort((a, b) => b.rr - a.rr);
  return { moves, bad, base, rows, risky: rows.filter(r => r.rr >= MIN_RR) };
}

// Ситуация в текущей партии (то, что видно без движка): фаза, ответ на удар, цейтнот.
// left — секунд на твоих часах, tc — контроль { base, inc } из Tm.parseTc.
export function liveKeys({ fen, last, ply, left, tc }) {
  const keys = [], pc = (String(fen).split(' ')[0].match(/[nbrq]/gi) || []).length;
  keys.push('ph:' + (pc <= 6 ? 2 : pc <= 10 || ply >= 24 ? 1 : 0));
  if (last && (last.captured || /[+#]/.test(last.san))) keys.push('reply');
  if (left != null && tc) { const lim = Tm.limits(tc); if (left < lim.low) keys.push('low'); }
  return keys;
}

// Предупреждение для текущей позиции: самая рискованная из совпавших ситуаций.
export function warn(prof, keys) {
  if (!prof) return null;
  const r = prof.risky.find(x => keys.includes(x.key));
  return r ? $t`Осторожно: ${r.label} ты ошибаешься в ${times(r.rr)} чаще обычного.` : null;
}

export const times = rr => isEn ? rr.toFixed(1) + '×' : rr.toFixed(1).replace('.', ',') + ' раза' // так и по-украински: «у 2,5 раза»;
