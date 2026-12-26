// «Разобрать все»: для нового устройства или нового ника. Собирает ещё не разобранные партии (новые первыми)
// из месяцев chess.com и Lichess и из уже сохранённых, ставит их в фоновую очередь разбора и считает прогресс.

export const MIN_MOVES = 10;   // короче — не разбираем, как и автоматический разбор новых партий
export const CHOICES = [[50, 'Последние 50'], [200, 'Последние 200'], [Infinity, 'Все']];

// Из партий (новые первыми) берёт не больше limit тех, что ещё не разобраны и не стоят в очереди.
// parse(x) → партия или null; busy(id) → уже в очереди или разбирается.
export function pick(items, { parse, busy, limit = Infinity, seen = new Set() }) {
  const out = [];
  for (const x of items) {
    if (out.length >= limit) break;
    const g = parse(x);
    if (!g || g.an || seen.has(g.id) || busy(g.id) || (g.moves?.length || 0) < MIN_MOVES) continue;
    seen.add(g.id); out.push({ x, g });
  }
  return out;
}

// Проходит месяцы от новых к старым, догружая каждый (load), пока не наберёт limit партий.
// itemsOf(m) → партии месяца, новые первыми. stopped() → пользователь передумал.
export async function collect({ months, load, itemsOf, parse, busy, limit = Infinity, stopped = () => false, onMonth }) {
  const seen = new Set(), out = [];
  for (const m of [...months].sort().reverse()) {
    if (out.length >= limit || stopped()) break;
    await load(m);
    if (stopped()) break;
    out.push(...pick(itemsOf(m), { parse, busy, limit: limit - out.length, seen }));
    onMonth?.(m, out.length);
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
