// «Разобрать все»: для нового устройства или нового ника. Берёт последние партии (новые первыми), из них неразобранные
// из месяцев chess.com и Lichess и из уже сохранённых, ставит их в фоновую очередь разбора и считает прогресс.
import { $t } from './i18n.js';

export const MIN_MOVES = 10;   // короче — не разбираем, как и автоматический разбор новых партий
export const CHOICES = [[50, $t('Последние 50')], [200, $t('Последние 200')], [Infinity, $t('Все')]];

// «Последние 50» — это 50 последних партий, а не 50 последних неразобранных: уже разобранные и стоящие
// в очереди входят в счёт, но в ответ не попадают. Так кнопка не уходит разбирать партии старше выбранных.
// parse(x) → партия или null; busy(id) → уже в очереди или разбирается.
// tally считает, сколько партий просмотрено (n), из них уже разобрано (done) или уже в очереди (queued).
export function pick(items, { parse, busy, limit = Infinity, seen = new Set(), tally = { n: 0, done: 0, queued: 0 } }) {
  const out = [];
  for (const x of items) {
    if (tally.n >= limit) break;
    const g = parse(x);
    if (!g || seen.has(g.id) || (g.moves?.length || 0) < MIN_MOVES) continue;
    seen.add(g.id); tally.n++;
    if (g.an) tally.done++;
    else if (busy(g.id)) tally.queued++;
    else out.push({ x, g });
  }
  return out;
}

// Проходит месяцы от новых к старым, догружая каждый (load), пока не наберёт limit партий.
// itemsOf(m) → партии месяца, новые первыми. stopped() → пользователь передумал.
export async function collect({ months, load, itemsOf, parse, busy, limit = Infinity, stopped = () => false, onMonth, tally = { n: 0, done: 0, queued: 0 } }) {
  const seen = new Set(), out = [];
  for (const m of [...months].sort().reverse()) {
    if (tally.n >= limit || stopped()) break;
    await load(m);
    if (stopped()) break;
    out.push(...pick(itemsOf(m), { parse, busy, limit, seen, tally }));
    onMonth?.(m, tally.n);
  }
  return out;
}

// Партии месяца из кэша календаря: { день: [партии] } → один список, новые первыми.
export const flatMonth = days => Object.values(days || {}).flat().sort((a, b) => b.t - a.t);

// Прогресс «разобрать все»: сколько из поставленных уже готово.
export function progress(run, queue, running) {
  if (!run) return null;
  const left = run.ids.filter(id => queue.includes(id) || running === id).length;
  const done = run.ids.length - left;
  return { done, total: run.ids.length, pct: run.ids.length ? Math.round(100 * done / run.ids.length) : 100, over: left === 0 };
}
