// Кнопка «Обновить»: какие партии пришли с прошлого раза.
// Время самой новой партии во всех загруженных месяцах календаря.
import { $t } from './i18n.js';
export function newestT(cache) {
  let t = 0;
  for (const days of Object.values(cache || {})) for (const l of Object.values(days || {})) for (const x of l) if (+x.t > t) t = +x.t;
  return t;
}
// Партии месяца новее since, свежие первыми, не больше limit.
export const fresh = (days, since, limit = 10) => Object.values(days || {}).flat().filter(x => +x.t > since).sort((a, b) => b.t - a.t).slice(0, limit);
// Что сказать после обновления. n: сколько поставил в разбор, done: уже были разобраны, short: слишком короткие.
export function report({ n = 0, done = 0, short = 0, cc = true } = {}, plural) {
  if (n) return $t`Нашёл ${plural(n, $t('новую партию'), $t('новые партии'), $t('новых партий'))}, ${n === 1 ? $t('разбираю её') : $t('разбираю их')}.`;
  if (done) return $t`Новые партии уже разобраны: ${done}.`;
  if (short) return short === 1 ? $t('Новая партия слишком короткая для разбора.') : $t('Новые партии слишком короткие для разбора.');
  return $t('Новых партий пока нет.') + (cc ? $t(' chess.com иногда показывает партию через пару минут после конца.') : '');
}
