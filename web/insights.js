// Инсайты тренера: «История партии», детектор тильта, радар навыков по 6 осям и цель недели.
import * as C from './core.js';
import * as Tm from './time.js';
import { $t } from './i18n.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const sideOf = (g, i) => (i % 2 === 0) === (g.start.split(' ')[1] !== 'b') ? 'w' : 'b';
const scoreOf = g => g.result === '1/2-1/2' ? 0.5 : g.result === '*' || !g.hero ? null : (g.result === '1-0') === (g.hero === 'w') ? 1 : 0;

// 2–5 ключевых глав партии: дебют, переломы, время, главный вывод.
export function gameStory(g) {
  if (!g?.an?.notes?.length) return [];
  const { notes, ev, opening } = g.an, mvs = C.replay(g), me = g.hero || 'w';
  const chapters = [];

  const outIdx = notes.findIndex(n => n.cls !== 'book');
  const opName = opening?.[1] || $t('Нестандартное начало');
  if (outIdx > 0) {
    const wOut = Math.round(C.winFor(ev[outIdx], me));
    chapters.push({
      kind: 'opening', ply: outIdx,
      title: $t`Дебют · ход ${Math.floor(outIdx / 2) + 1}`,
      text: $t`${opName}. Выход из теории при ${wOut}% шансов.`,
    });
  } else {
    chapters.push({
      kind: 'opening', ply: Math.min(1, mvs.length),
      title: $t('Старт партии'),
      text: opName === $t('Нестандартное начало') ? $t('Свой вариант с первых ходов.') : opName,
    });
  }

  // Главные переломы: до 2 самых дорогих моментов партии.
  const swings = notes.map((n, i) => ({
    i, n, m: mvs[i],
    delta: ev[i] && ev[i + 1] ? Math.abs(C.winFor(ev[i + 1], me) - C.winFor(ev[i], me)) : 0,
    mine: mvs[i].color === me,
  })).filter(x => x.delta >= 18 || (x.mine && C.isSerious(x.n.cls)));
  swings.sort((a, b) => (b.mine - a.mine) * 5 + b.delta - a.delta);
  const picked = [];
  for (const s of swings) {
    if (picked.length >= 2) break;
    if (picked.every(p => Math.abs(p.i - s.i) >= 4)) picked.push(s);
  }
  picked.sort((a, b) => a.i - b.i).forEach((s, idx) => {
    const who = s.mine ? $t('Твой ход') : $t('Ход соперника');
    const num = +s.m.before.split(' ')[5] || Math.floor(s.i / 2) + 1;
    chapters.push({
      kind: 'turn', ply: s.i + 1,
      title: $t`Перелом #${idx + 1} · ${num}. ${C.fig(s.m.san)}`,
      text: $t`${who}: ${C.CLS[s.n.cls].name.toLowerCase()} (шансы ${Math.round(C.winFor(ev[s.i], me))}% → ${Math.round(C.winFor(ev[s.i + 1], me))}%).`,
    });
  });

  // Время: спешка или цейтнот.
  const sp = Tm.spent(g), tc = Tm.parseTc(g.tc);
  if (sp && tc) {
    const lim = Tm.limits(tc);
    const lowIdx = sp.findIndex((s, i) => s && sideOf(g, i) === me && s.left < lim.low && C.isSerious(notes[i]?.cls));
    if (lowIdx >= 0) {
      chapters.push({
        kind: 'time', ply: lowIdx + 1,
        title: $t`Цейтнот · ход ${Math.floor(lowIdx / 2) + 1}`,
        text: $t`Ошибка на последних секундах (${Math.floor(sp[lowIdx].left)} с на часах).`,
      });
    }
  }

  // Главный вывод.
  const counts = {};
  notes.forEach((n, i) => { if (mvs[i].color === me && n.theme && C.isSerious(n.cls)) counts[n.theme] = (counts[n.theme] || 0) + 1; });
  const topTheme = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  const lastPhase = notes.at(-1)?.ph ?? 1;
  chapters.push({
    kind: 'summary', ply: mvs.length,
    title: $t('Итог'),
    text: topTheme
      ? $t`Главная тема ошибок: ${C.THEMES[topTheme].name.toLowerCase()}.`
      : $t('Партия без грубых тактических промахов.'),
    action: topTheme === 'opening' ? 'openings' : lastPhase === 2 && topTheme === 'endgame' ? 'endings' : 'mistakes',
  });
  return chapters.slice(0, 5);
}

// Детектор тильта: сравнивает точность и очки после победы, сразу после поражения (≤ 5 мин) и после 2+ поражений подряд.
export function tiltStats(games) {
  const gs = games
    .filter(g => g.an && g.hero && g.an.acc[g.hero] != null && (g.ts || g.added))
    .sort((a, b) => (a.ts || a.added) - (b.ts || b.added));
  if (gs.length < 6) return null;

  const afterWin = [], afterLoss = [], streak2 = [], fresh = [];
  let lossStreak = 0;
  for (let i = 0; i < gs.length; i++) {
    const g = gs[i], prev = gs[i - 1], acc = g.an.acc[g.hero], sc = scoreOf(g);
    const gapMin = prev ? ((g.ts || g.added) - (prev.ts || prev.added)) / 6e4 : Infinity;
    const prevSc = prev ? scoreOf(prev) : null;
    if (!prev || gapMin > 20) {
      fresh.push({ acc, sc });
      lossStreak = 0;
    } else if (prevSc === 0) {
      lossStreak++;
      if (gapMin <= 5) afterLoss.push({ acc, sc });
      if (lossStreak >= 2) streak2.push({ acc, sc });
    } else {
      lossStreak = 0;
      if (prevSc === 1) afterWin.push({ acc, sc });
    }
  }

  const pack = arr => arr.length ? {
    n: arr.length,
    acc: +avg(arr.map(x => x.acc)).toFixed(1),
    pts: arr.some(x => x.sc != null) ? Math.round(100 * avg(arr.filter(x => x.sc != null).map(x => x.sc))) : null,
  } : null;

  const w = pack(afterWin) || pack(fresh), l = pack(afterLoss), s2 = pack(streak2);
  if (!w && !l && !s2) return null;

  let advice = $t('Заметного тильта не видно: серии партий проходят ровно.');
  if (s2 && w && s2.n >= 2 && w.acc - s2.acc >= 6) {
    advice = $t`После 2+ поражений подряд точность падает с ${w.acc} до ${s2.acc}. Делай паузу 10 минут — это бережёт рейтинг.`;
  } else if (l && w && l.n >= 2 && w.acc - l.acc >= 5) {
    advice = $t`Когда стартуешь сразу после поражения (≤5 мин), точность падает с ${w.acc} до ${l.acc}. Передохни 5–10 минут.`;
  }
  return { fresh: pack(fresh), afterWin: w, afterLoss: l, streak2: s2, advice };
}

// Радар навыков по 6 осям (0..100).
export function skillRadar(games, tac) {
  const gs = games.filter(g => g.an && g.hero);
  const ph = [[], [], []];
  let convOk = 0, convTot = 0, defOk = 0, defTot = 0;
  let fastBad = 0, serious = 0;

  for (const g of gs) {
    const mvs = C.replay(g), sc = scoreOf(g), sp = Tm.spent(g), tc = Tm.parseTc(g.tc), lim = tc ? Tm.limits(tc) : null;
    let hadWin = false, hadLost = false;
    g.an.notes.forEach((n, i) => {
      if (mvs[i].color !== g.hero) return;
      if (ph[n.ph]) ph[n.ph].push(n.loss);
      const w = C.winFor(g.an.ev[i], g.hero);
      if (w >= 85) hadWin = true;
      if (w <= 35) hadLost = true;
      if (C.isSerious(n.cls)) {
        serious++;
        if (sp?.[i] && lim && sp[i].t <= lim.fast && sp[i].left >= lim.spare) fastBad++;
      }
    });
    if (hadWin && sc != null) { convTot++; if (sc === 1) convOk++; }
    if (hadLost && sc != null) { defTot++; if (sc >= 0.5) defOk++; }
  }

  const lossScore = arr => arr.length ? Math.round(clamp(100 - avg(arr) * 9, 10, 100)) : 50;
  const tacScore = tac?.r ? Math.round(clamp((tac.r - 400) / 18, 15, 100)) : 50;
  const convScore = convTot >= 2 ? Math.round(clamp(100 * convOk / convTot, 10, 100)) : 50;
  const defScore = defTot >= 2 ? Math.round(clamp(20 + 160 * defOk / defTot, 10, 100)) : 50;
  const timeScore = serious >= 3 ? Math.round(clamp(100 - 140 * fastBad / serious, 10, 100)) : 50;

  const axes = [
    { id: 'opening', name: $t('Дебют'), val: lossScore(ph[0]), n: ph[0].length },
    { id: 'tactics', name: $t('Тактика'), val: tacScore, n: tac?.n || 0 },
    { id: 'convert', name: $t('Реализация'), val: convScore, n: convTot },
    { id: 'defense', name: $t('Защита'), val: defScore, n: defTot },
    { id: 'endgame', name: $t('Эндшпиль'), val: lossScore(ph[2]), n: ph[2].length },
    { id: 'time', name: $t('Время'), val: timeScore, n: serious },
  ];
  const measured = axes.filter(a => a.n > 0);
  const weakest = (measured.length ? measured : axes).reduce((a, b) => b.val < a.val ? b : a);
  const strongest = (measured.length ? measured : axes).reduce((a, b) => b.val > a.val ? b : a);
  return { axes, weakest, strongest };
}

// Десять последних партий: по ним считается профиль для цели недели.
export const recentGames = gs => [...gs].sort((a, b) => (b.ts || b.added || 0) - (a.ts || a.added || 0)).slice(0, 10);
// 1 измеримая цель недели по главному узкому месту.
export function weeklyGoal(games, tac) {
  const gs = games.filter(g => g.an && g.hero);
  const recent = recentGames(gs);
  // Пока своих разобранных партий меньше трёх, оценкам по осям не на чем стоять: цель — набрать данные.
  if (gs.length < 3) {
    return {
      title: $t('Разобрать свои партии'),
      detail: $t`Разобрано ${gs.length} из 3. После трёх своих партий появится цель по главному слабому месту.`,
      current: `${gs.length}`, target: '3',
      pct: Math.round(clamp(gs.length / 3 * 100, 10, 100)),
      view: 'library',
    };
  }
  const radar = skillRadar(recent.length >= 3 ? recent : gs, tac);
  const tm = Tm.summary(gs);
  if (tm && tm.serious >= 5 && tm.fast / tm.serious >= 0.25) {
    const cur = Math.round(100 * tm.fast / tm.serious);
    return {
      title: $t('Снизить спешные ошибки'),
      detail: $t`Сейчас ${cur}% серьёзных ошибок сделаны в спешке. Цель — ниже 15%.`,
      current: `${cur}%`, target: '<15%',
      pct: Math.round(clamp((45 - cur) / 30 * 100, 10, 100)),
      view: 'progress',
    };
  }
  const w = radar.weakest;
  if (w.id === 'convert') {
    return {
      title: $t('Дожимать выигранные партии'),
      detail: $t`Реализация перевеса сейчас ${w.val}%. Цель недели — довести до 80%.`,
      current: `${w.val}%`, target: '80%',
      pct: Math.round(clamp(w.val / 80 * 100, 10, 100)),
      view: 'endings',
    };
  }
  if (w.id === 'opening') {
    return {
      title: $t('Закрыть дыры в дебюте'),
      detail: $t`Оценка дебюта ${w.val}/100. Повтори 5 позиций из «Моего репертуара».`,
      current: `${w.val}`, target: '75',
      pct: Math.round(clamp(w.val / 75 * 100, 10, 100)),
      view: 'openings',
    };
  }
  if (w.id === 'endgame') {
    return {
      title: $t('Подтянуть эндшпили'),
      detail: $t`Оценка эндшпиля ${w.val}/100. Пройди 3 учебные или свои концовки.`,
      current: `${w.val}`, target: '75',
      pct: Math.round(clamp(w.val / 75 * 100, 10, 100)),
      view: 'endings',
    };
  }
  return {
    title: $t('Поднять тактический потолок'),
    detail: $t`Рейтинг в задачах ${tac?.r || 1500}. Решай по 5 задач в день с акцентом на свои ошибки.`,
    current: `${tac?.r || 1500}`, target: `${Math.min(2800, (tac?.r || 1500) + 50)}`,
    pct: Math.min(100, Math.round(((tac?.n || 0) % 25) / 25 * 100) || 15),
    view: 'train',
  };
}
