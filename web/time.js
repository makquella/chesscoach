// Разбор времени: сколько уходит на ход, где спешка, а где лишние раздумья. Работает по часам из PGN.
import * as C from './core.js';
import { $t, plural, isEn, isUk } from './i18n.js';

const HERO_MOVES = 40; // на столько ходов рассчитываем контроль, как это делает Lichess

// "600", "180+2" → секунды. Переписка, контроль на число ходов и пустое поле → null.
export function parseTc(tc) {
  const m = /^(\d+(?:\.\d+)?)(?:\+(\d+(?:\.\d+)?))?$/.exec(String(tc ?? '').trim());
  return m && +m[1] > 0 ? { base: +m[1], inc: +(m[2] || 0) } : null;
}
const round = x => { const k = x < 15 ? 1 : x < 40 ? 5 : 10; return k * Math.round(x / k); };
// Границы для контроля. fast — ход на скорую руку, long — долгое раздумье, low — времени почти нет,
// spare — запас, при котором спешить незачем: хватит ещё на 20 ходов, даже если думать вдвое дольше.
export function limits({ base, inc }) {
  const move = (base + HERO_MOVES * inc) / HERO_MOVES, fast = Math.max(1, Math.round(.9 * move ** .6));
  return {
    move, fast, long: round(5 * move ** .9), spare: Math.round(Math.max(40 * fast - 20 * inc, .2 * base)),
    low: Math.round(Math.max(Math.min(10, base / 3), Math.min(120, .1 * base) - 2 * inc)),
  };
}
const clock = s => { const m = /^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(s || ''); return m ? (m[1] || 0) * 3600 + m[2] * 60 + +m[3] : null; };
const sideOf = (g, i) => (i % 2 === 0) === (g.start.split(' ')[1] !== 'b') ? 'w' : 'b';

// По полуходам: t — секунд ушло на ход, left — осталось перед ним. Где часов нет, там null.
const memo = new WeakMap();
export function spent(g) {
  if (memo.has(g)) return memo.get(g);
  const tc = parseTc(g.tc); let out = null;
  if (tc && g.clocks?.length) {
    const c = g.clocks.map(clock);
    out = g.moves.map((_, i) => {
      const left = i < 2 ? tc.base : c[i - 2], now = c[i];
      if (left == null || now == null) return null;
      const t = left + tc.inc - now;
      // Небольшой минус даёт округление. Большой значит, что соперник подарил время: сколько ушло на ход, не узнать.
      return t < -2 ? null : { t: Math.max(0, +t.toFixed(1)), left };
    });
    if (!out.some(Boolean)) out = null;
  }
  memo.set(g, out);
  return out;
}

// Что не так со временем на ходу игрока: 'fast' | 'low' | 'long' | 'easy' | 'only' | ''.
function kind(g, i) {
  const s = spent(g)?.[i], n = g.an?.notes[i];
  if (!s || !n || sideOf(g, i) !== g.hero) return '';
  const l = limits(parseTc(g.tc));
  if (C.isSerious(n.cls)) return s.left < l.low ? 'low' : s.t <= l.fast && s.left >= l.spare ? 'fast' : s.t >= l.long ? 'long' : '';
  if (s.t < l.long) return '';
  return n.cls === 'forced' ? 'only' : ['best', 'great'].includes(n.cls) && n.hb >= 60 ? 'easy' : '';
}

const secs = t => { t = Math.max(1, Math.round(t)); return t < 60 ? plural(t, $t('секунду'), $t('секунды'), $t('секунд')) : $t`${Math.floor(t / 60)} мин` + (t % 60 ? $t` ${t % 60} с` : ''); };
const quick = t => t < .95 ? $t('меньше чем за секунду') : t < 1.5 ? $t('за секунду') : $t('за ') + secs(t);
const face = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = x => String(x).padStart(2, '0'); return (h ? h + ':' + p(m) : m) + ':' + p(s % 60); };

export function note(g, i) {
  const k = kind(g, i); if (!k) return '';
  const sp = spent(g), { t, left } = sp[i], hb = Math.round(g.an.notes[i].hb), pick = a => a[(i >> 1) % a.length];
  if (k === 'fast') return pick([
    $t`Ты сходил ${quick(t)}, хотя на часах было ${face(left)}. Перед ходом проверь, что соперник сможет взять.`,
    $t`Спешить было некуда: ход сделан ${quick(t)}, а в запасе оставалось ${face(left)}.`,
    $t`В спешке легко не заметить ответ соперника. Ход сделан ${quick(t)}, а на часах было ${face(left)}.`,
  ]);
  if (k === 'long') return pick([
    $t`Ты потратил ${secs(t)} и всё равно ошибся. Если вариант не досчитывается, бери ход понадёжнее.`,
    $t`Долгое раздумье не помогло, а стоило ${secs(t)}. Выбери два-три хода и посчитай каждый по одному разу.`,
  ]);
  if (k === 'only') return pick([
    $t`Другого хода не было, а ты потратил ${secs(t)}. Такой ход делай сразу, а думай, пока ходит соперник.`,
    $t`На единственный ход ты потратил ${secs(t)}. Это время пригодилось бы позже.`,
  ]);
  if (k === 'easy') return pick([
    $t`Ты потратил ${secs(t)}, а этот ход на твоём уровне находят ${hb}%. Такие ходы делай быстрее.`,
    $t`Ход верный, но ты думал над ним ${secs(t)}. Его находят ${hb}% игроков твоего уровня, береги время для сложных мест.`,
  ]);
  // Времени почти нет: показываем, куда оно ушло.
  const l = limits(parseTc(g.tc)); let top = -1;
  for (let j = i - 2; j >= 0; j -= 2) if (sp[j] && sp[j].t >= l.long && (top < 0 || sp[j].t > sp[top].t)) top = j;
  const no = +g.start.split(' ')[5] + ((top + (g.start.split(' ')[1] === 'b' ? 1 : 0)) >> 1);
  return pick([
    $t`На часах было всего ${face(left)}, тут трудно не ошибиться.`,
    $t`Времени почти не оставалось: на часах было ${face(left)}.`,
  ]) + (top < 0 ? $t(' Старайся тратить меньше на простые ходы в начале.') : $t` Раньше, на ${no}-м ходу, ты потратил ${secs(sp[top].t)}.`);
}
// Для подсказки над графиком: ", 12 с".
export function took(g, i) {
  const s = spent(g)?.[i]; if (!s) return '';
  const t = s.t < 9.95 ? +s.t.toFixed(1) : Math.round(s.t);
  return ', ' + (t < 60 ? t + $t(' с') : secs(t));
}

// ---------- полоса под графиком шансов ----------
// Столбик полухода стоит под своей точкой графика: белые растут вверх, чёрные вниз.
export function bars(g) {
  const sp = spent(g); if (!sp) return '';
  const n = g.moves.length, w = Math.min(2, 150 / n), l = limits(parseTc(g.tc)), mx = Math.sqrt(Math.max(l.long, ...sp.map(s => s?.t ?? 0)));
  const by = {}, back = {};
  sp.forEach((s, i) => {
    if (!s) return;
    const c = sideOf(g, i), k = kind(g, i), x = (100 * (i + 1) / n - w / 2).toFixed(2), W = w.toFixed(2);
    const h = Math.max(k ? 9 : 3, 46 * Math.sqrt(s.t) / mx).toFixed(1), key = k ? (C.isSerious(g.an.notes[i].cls) ? g.an.notes[i].cls : 'inaccuracy') : c === g.hero || !g.hero ? 'me' : 'op';
    by[key] = (by[key] || '') + `M${x} 50h${W}v${c === 'w' ? -h : h}h-${W}z`;
    if (k) back[key] = (back[key] || '') + `M${x} 50h${W}v${c === 'w' ? -50 : 50}h-${W}z`;
  });
  const col = k => k === 'me' ? 'var(--ink)' : k === 'op' ? 'var(--mut)' : C.CLS[k].c;
  return $t`<div class="tbar" role="img" aria-label="Время на каждый ход: белые сверху, чёрные снизу" title="Время на каждый ход: белые сверху, чёрные снизу"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${Object.entries(back).map(([k, d]) => `<path style="fill:${col(k)};opacity:.45" d="${d}"/>`).join('')}${Object.entries(by).map(([k, d]) => `<path style="fill:${col(k)}${k === 'op' ? ';opacity:.6' : ''}" d="${d}"/>`).join('')}</svg></div>`;
}

// ---------- прогресс ----------
const MIN = 15; // меньше ходов в столбике — вывода не делаем
const PTS = { '1-0': { w: 1, b: 0 }, '0-1': { w: 0, b: 1 }, '1/2-1/2': { w: .5, b: .5 } };
export function summary(games) {
  const gs = games.filter(g => g.an && g.hero && spent(g)); if (gs.length < 3) return null;
  const r = { games: gs.length, serious: 0, fast: 0, low: 0, long: 0, easy: 0, wasted: 0, short: 0, in: { n: 0, s: 0 }, out: { n: 0, s: 0 }, b: [0, 1, 2, 3].map(() => ({ n: 0, loss: 0, bad: 0 })) }, tcs = {};
  for (const g of gs) {
    const l = limits(parseTc(g.tc)), sp = spent(g); let short = false;
    tcs[g.tc] = (tcs[g.tc] || 0) + 1;
    sp.forEach((s, i) => {
      if (!s || sideOf(g, i) !== g.hero) return;
      const n = g.an.notes[i], bad = C.isSerious(n.cls), k = kind(g, i), low = s.left < l.low, w = C.winFor(g.an.ev[i], g.hero);
      if (low) short = true;
      if (bad) { r.serious++; if (k === 'fast') r.fast++; if (k === 'low') r.low++; if (k === 'long') r.long++; }
      if (k === 'easy' || k === 'only') { r.easy++; r.wasted += s.t; }
      // Теория, единственные ходы и решённые позиции ничего не говорят о том, помогает ли думать.
      if (low || n.cls === 'book' || n.cls === 'forced' || w < 5 || w > 95) return;
      const b = r.b[s.t <= l.fast ? 0 : s.t <= l.move ? 1 : s.t < l.long ? 2 : 3];
      b.n++; b.loss += n.loss; if (bad) b.bad++;
    });
    if (short) r.short++;
    const p = PTS[g.result]?.[g.hero]; if (p != null) { const o = short ? r.in : r.out; o.n++; o.s += p; }
  }
  for (const b of r.b) b.avg = b.n ? b.loss / b.n : null;
  r.tc = Object.entries(tcs).sort((a, b) => b[1] - a[1])[0][0]; r.mixed = Object.keys(tcs).length > 1; r.advice = advise(r);
  return r;
}
const pc = o => Math.round(100 * o.s / o.n);
function advise(r) {
  const [f, , m, l] = r.b, enough = b => b.n >= MIN, one = x => x.toFixed(1);
  const all = r.b.reduce((a, b) => ({ n: a.n + b.n, bad: a.bad + b.bad }), { n: 0, bad: 0 }), lim = limits(parseTc(r.tc)), out = [];
  if (r.serious >= 10 && r.fast >= 5 && r.fast / r.serious >= .25 && enough(f) && f.bad / f.n >= all.bad / all.n)
    out.push([r.fast, $t`Больше всего вредит спешка: ${Math.round(100 * r.fast / r.serious)}% серьёзных ошибок сделаны почти сразу, хотя время было. Перед каждым ходом потрать ${secs(Math.max(2, lim.fast))} на проверку, что соперник сможет взять и где он даст шах.`]);
  if (r.in.n >= 3 && r.out.n >= 3 && r.short / r.games >= .25 && pc(r.out) - pc(r.in) >= 15)
    out.push([r.low, $t`Без времени партии уходят: ${pc(r.in)}% очков против ${pc(r.out)}% в остальных. ${r.easy >= 5 ? $t`На ${plural(r.easy, $t('очевидный ход'), $t('очевидных хода'), $t('очевидных ходов'))} ты потратил ${secs(r.wasted)}, начни экономить с них.` : $t`Если за ${secs(lim.long)} решения нет, делай самый надёжный ход из найденных.`}`]);
  if (out.length) return out.sort((a, b) => b[0] - a[0])[0][1];
  if (enough(l) && enough(m) && l.avg >= m.avg * 1.25 && l.avg - m.avg >= 1)
    return $t`Долгие раздумья не окупаются: после них ты теряешь ${one(l.avg)}% шансов за ход, а когда думаешь меньше, ${one(m.avg)}%. Если за ${secs(lim.long)} решения нет, делай самый надёжный ход из найденных.`;
  if (r.easy >= 5) return $t`Ты долго думал над очевидными ходами: ${isEn ? r.easy + ' times' : isUk ? plural(r.easy, 'раз', 'рази', 'разів') : plural(r.easy, 'раз', 'раза', 'раз')}, всего ${secs(r.wasted)}. Делай их быстрее, время пригодится в сложных местах.`;
  return all.n >= 60 && r.serious >= 10 ? $t('Заметных проблем со временем нет: спешка и нехватка времени ошибок почти не добавляют.') : $t('Для вывода данных пока мало. Разбери ещё несколько партий.');
}
const tcName = tc => { const { base, inc } = parseTc(tc); return (base < 60 ? base + $t(' с') : +(base / 60).toFixed(1)) + '+' + inc; };
export function section(games) {
  const r = summary(games); if (!r) return '';
  const l = limits(parseTc(r.tc)), move = Math.max(l.fast + 1, Math.round(l.move)), ok = r.b.filter(b => b.n >= MIN), mx = Math.max(1, ...ok.map(b => b.avg)), worst = ok.length > 1 ? ok.reduce((a, b) => b.avg > a.avg ? b : a) : null;
  const name = [$t('Сразу'), $t('Быстро'), $t('Не спеша'), $t('Долго')], range = [$t`до ${l.fast} с`, $t`до ${move} с`, $t`до ${l.long} с`, $t`от ${l.long} с`];
  const share = r.serious ? Math.round(100 * r.fast / r.serious) : 0;
  return $t`<section class="tm"><h2>Время</h2><p class="adv">${r.advice}</p>
  <div class="tmg"><div><b>${share}%</b><h3>Ошибок в спешке</h3><p class="mut">${!r.serious ? $t('Серьёзных ошибок в этих партиях нет.') : !r.fast ? $t('Ни одна серьёзная ошибка не сделана в спешке.') : $t`${r.fast} из ${r.serious} серьёзных ошибок ты сделал почти сразу, хотя времени хватало.`}</p></div>
  <div><b>${r.short}<small>/${r.games}</small></b><h3>Почти без времени</h3><p class="mut">${!r.short ? $t('Ни в одной партии время не подходило к концу.') : r.in.n >= 3 && r.out.n >= 3 ? $t`В таких партиях ты набрал ${pc(r.in)}% очков, в остальных ${pc(r.out)}%.` : $t('Столько партий ты доигрывал на последних секундах. Сравнивать результаты пока рано.')}</p></div>
  <div><h3>Сколько % шансов теряешь за ход</h3><div class="ph">${r.b.map((b, i) => `<div class="${b === worst ? 'worst' : ''}"><div class="col"><i style="height:${b.n >= MIN ? Math.max(3, 100 * b.avg / mx) : 0}%"></i></div><b>${b.n >= MIN ? b.avg.toFixed(1) : '–'}</b><span>${name[i]}</span><small class="mut">${range[i]}<br>${b.n >= MIN || !b.n ? plural(b.n, $t('ход'), $t('хода'), $t('ходов')) : $t('мало: ') + plural(b.n, $t('ход'), $t('хода'), $t('ходов'))}</small></div>`).join('')}</div>
  <p class="mut">${r.mixed ? $t`Секунды указаны для ${tcName(r.tc)}, в других контролях границы свои. ` : ''}Теория, единственные ходы и концовки на последних секундах не считаются.</p></div></div></section>`;
}
