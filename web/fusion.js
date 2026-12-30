// Слияние Stockfish × Maia: человеческая сложность, практические ловушки, время против сложности.
import * as C from './core.js';
import * as Tm from './time.js';
import { $t } from './i18n.js';

// Энтропия Шеннона (в битах) по распределению вероятностей ходов Maia: [[uci, pct], …].
export function entropy(ht) {
  if (!ht?.length) return 0;
  const sum = ht.reduce((s, x) => s + Math.max(0, +x[1] || 0), 0);
  if (sum <= 0) return 0;
  let h = 0;
  for (const [, raw] of ht) {
    const p = Math.max(0, +raw || 0) / sum;
    if (p > 0) h -= p * Math.log2(p);
  }
  return +h.toFixed(3);
}

// Оценка сложности позиции и типа ошибки на стыке движка (ev) и человека (note.hp/hb/ht).
export function complexity(ev, note, color) {
  const ls = ev?.lines || [];
  const top = ls[0], second = ls[1];
  const side = color || (ev?.turn ?? 'w');
  const wa = top ? C.winFor(top, side) : 50;
  const secondWin = second ? C.winFor(second, side) : wa;
  const gap = second ? Math.max(0, +(wa - secondWin).toFixed(1)) : 0;
  const ent = entropy(note?.ht);
  const score = Math.round(Math.min(100, Math.max(0, gap * 2.1 + ent * 22)));

  if (note && C.isBad(note.cls) && note.hb != null && note.hb < 3 && note.hp != null && note.hp >= 20) {
    return {
      score, gap, ent, tag: 'computer',
      label: $t('Компьютерная придирка'),
      detail: $t`Точный ресурс находят меньше 3% игроков твоего уровня — не ругай себя за этот ход.`,
    };
  }
  if (note && C.isSerious(note.cls) && note.hb != null && note.hb >= 35) {
    return {
      score, gap, ent, tag: 'human',
      label: $t('Человеческий промах'),
      detail: $t`Лучший ход находят ${Math.round(note.hb)}% игроков твоего уровня — приоритет №1 для роста.`,
    };
  }
  if (gap >= 18 && (ent >= 1.1 || !note?.ht)) {
    return {
      score, gap, ent, tag: 'critical',
      label: $t('Критическая точка'),
      detail: $t`Единственный сильный ход: разрыв со вторым ${Math.round(gap)}% шансов.`,
    };
  }
  return { score, gap, ent, tag: '', label: '', detail: '' };
}

// Оценка практических ловушек: сравнивает объективную оценку Stockfish (sfWin)
// с матожиданием по вероятностям ответов Maia (humanWin).
// candidates: [{ uci, san, sfWin, replies: [{ uci, san, pct, winAfter }] }]
export function trapScore(candidates) {
  if (!candidates?.length) return [];
  const scored = candidates.map(c => {
    const rs = (c.replies || []).filter(r => (+r.pct || 0) > 0);
    const sumPct = rs.reduce((s, r) => s + (+r.pct), 0);
    if (!sumPct) return { ...c, humanWin: c.sfWin, gain: 0, blunderPct: 0, trap: false };
    let humanWin = 0, blunderSum = 0;
    for (const r of rs) {
      const p = (+r.pct) / sumPct;
      humanWin += p * r.winAfter;
      if (r.winAfter - c.sfWin >= 12) blunderSum += p * 100;
    }
    const gain = +(humanWin - c.sfWin).toFixed(1);
    const blunderPct = Math.round(blunderSum);
    return {
      ...c,
      humanWin: +humanWin.toFixed(1),
      gain,
      blunderPct,
      trap: gain >= 8 && blunderPct >= 35,
    };
  });
  return scored.sort((a, b) => (b.trap - a.trap) || (b.gain - a.gain));
}

const sideOf = (g, i) => (i % 2 === 0) === (g.start.split(' ')[1] !== 'b') ? 'w' : 'b';

// Сопоставляет сложность позиций и время, которое игрок на них потратил.
export function timeVsComplexity(g) {
  const sp = Tm.spent(g), tc = Tm.parseTc(g.tc);
  if (!sp || !tc || !g.an?.notes?.length || !g.hero) return null;
  const lim = Tm.limits(tc);
  let rushedCritical = 0, overthoughtEasy = 0, criticalTotal = 0;
  for (let i = 0; i < g.an.notes.length; i++) {
    if (sideOf(g, i) !== g.hero) continue;
    const s = sp[i]; if (!s) continue;
    const cx = complexity(g.an.ev[i], g.an.notes[i], g.hero);
    const isCrit = cx.tag === 'critical' || (cx.gap >= 18);
    if (isCrit) {
      criticalTotal++;
      if (s.t <= lim.fast && s.left >= lim.spare) rushedCritical++;
    }
    if (cx.score < 25 && !C.isSerious(g.an.notes[i].cls) && s.t >= lim.long) overthoughtEasy++;
  }
  let text = '';
  if (rushedCritical && overthoughtEasy) text = $t`В ${rushedCritical} критических точках ты сходил в спешке, а на ${overthoughtEasy} простых потратил лишнее время.`;
  else if (rushedCritical) text = $t`Спешка в критических точках: ${rushedCritical} из ${criticalTotal} решающих ходов сделаны почти сразу.`;
  else if (overthoughtEasy) text = $t`На ${overthoughtEasy} простых позициях ушло слишком много времени — береги его для сложных моментов.`;
  return { rushedCritical, overthoughtEasy, criticalTotal, text };
}

export function timeVsComplexitySummary(games) {
  let rushedCritical = 0, overthoughtEasy = 0, criticalTotal = 0, count = 0;
  for (const g of games) {
    const r = timeVsComplexity(g);
    if (!r) continue;
    count++;
    rushedCritical += r.rushedCritical;
    overthoughtEasy += r.overthoughtEasy;
    criticalTotal += r.criticalTotal;
  }
  if (count < 2 || (!rushedCritical && !overthoughtEasy)) return null;
  return { count, rushedCritical, overthoughtEasy, criticalTotal };
}
