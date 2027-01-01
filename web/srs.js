// Повторение своих ошибок: что показать следующим и когда позиция вернётся.
// Раньше новые ошибки всегда шли раньше повторов. Кто играет каждый день, повторов почти не видел: новые
// приходят быстрее, чем решаются. Теперь на две позиции к повторению приходится одна новая, а нерешённая
// возвращается на следующий день: через десять минут её помнит рука, а не голова.
// Правила выбраны симуляцией, см. tools/bench/trainer-sim.mjs.
export const DAY = 864e5;
export const INTERVAL = [0, 1, 3, 7, 16, 35]; // дней до следующего повторения после box чистых решений подряд
export const MIX = 3; // каждая третья позиция дня новая

// Полночь по местному времени через days дней: кто сегодня занимался вечером, завтра утром уже увидит повтор.
export function dueIn(days, now = Date.now()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days);
  return d.getTime();
}
// Новое состояние позиции после попытки. clean — решена сразу, без подсказок.
export function review(s, clean, now = Date.now()) {
  const box = clean ? Math.min(INTERVAL.length - 1, (s?.box || 0) + 1) : 0, days = clean ? INTERVAL[box] : 1;
  return { box, due: dueIn(days, now) };
}
// Насколько повтор просрочен в долях своего шага: день просрочки важнее для шага в 1 день, чем для 35.
const late = (s, now) => (now - s.due) / DAY / Math.max(1, INTERVAL[s.box] || 1);

// Очередь на сейчас. items — [{ key, … }], srs — { key: { box, due } }, done — сколько уже решено сегодня,
// fresh — сравнение новых между собой. Сначала нерешённые в прошлый раз, потом самые просроченные.
export function queue(items, srs, { now = Date.now(), done = 0, fresh = () => 0 } = {}) {
  const old = [], nw = [];
  for (const p of items) { const s = srs[p.key]; if (!s) nw.push(p); else if (s.due <= now) old.push(p); }
  const at = new Map(old.map(p => [p, srs[p.key]]));
  old.sort((a, b) => !!at.get(a).box - !!at.get(b).box || late(at.get(b), now) - late(at.get(a), now));
  nw.sort(fresh);
  const out = [];
  for (let i = 0, j = 0, k = done; i < old.length || j < nw.length; k++) {
    const wantNew = k % MIX === MIX - 1;
    out.push(j < nw.length && (wantNew || i >= old.length) ? nw[j++] : old[i++]);
  }
  return out;
}
