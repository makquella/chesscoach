// Заставка при запуске (только Windows): конь обходит доску 8×8 и по клетке собирает логотип, а когда интерфейс готов,
// логотип улетает на своё место в шапке. Подключает её theme.js, сайт и iPhone этот файл не загружают.
// Движение идёт только через transform и opacity: его ведёт видеопроцесс, и расчёты в основном потоке его не останавливают.
import { $t } from './i18n.js';

export const MIN_MS = 1000; // меньше этого заставку не показываем: иначе она мелькнёт
const FLY = 460, FADE = 240;
const IN_OUT = 'cubic-bezier(.77,0,.175,1)', OUT = 'cubic-bezier(.23,1,.32,1)';

// Замкнутый обход доски конём с поля b1: номер клетки = ряд сверху × 8 + вертикаль. После последней снова идёт первая.
export const TOUR = [57, 40, 25, 8, 2, 12, 6, 23, 13, 7, 22, 39, 54, 60, 50, 56, 41, 24, 9, 3, 18, 1, 16, 33, 48, 58, 43, 49, 32, 26, 11, 5,
  15, 30, 47, 62, 52, 37, 31, 14, 20, 35, 45, 28, 38, 55, 61, 51, 34, 17, 0, 10, 4, 21, 27, 44, 29, 19, 36, 46, 63, 53, 59, 42];

// Силуэт из pieces/bN.svg прямо в разметке: картинка догружалась бы отдельно и появилась бы позже клеток.
const KNIGHT = ['M6.5422 294.1782c1.0776 0 1.1247.8573 1.1247 1.4946H2.0688c0-.649.0465-1.4946 1.1241-1.4946z',
  'M6.4242 293.7612H3.3096c.0424-1.2235 1.357-1.8739 1.4169-2.4641.0598-.5903-.208-.7423-.208-.7423s-.1836.7095-.4175.8545c-.234.145-.7784.2813-.7784.2813s-.382.3571-.6072.3323c-.2252-.025-.4179-.5822-.4179-.5822l.7646-1.261.3874-.894.3656-.413.1566-.6066.4401.5334c2.4231 0 2.9485 3.2354 2.0124 4.9617'];
const PATHS = KNIGHT.map(d => `<path d="${d}"/>`).join('');
// Логотип в шапке — квадрат 56 px, фигура в нём 39,2 px с маской 118%. В единицах рисунка (10×10) весь квадрат такой:
const SIDE = 10 * 56 / (56 * .7 * 1.18), FROM = 5 - SIDE / 2, CELL = SIDE / 8;
const knight = (x, y, s) => `<svg viewBox="${[x, y, s, s].map(n => n.toFixed(4)).join(' ')}" aria-hidden="true"><g transform="matrix(1.07361 0 0 1 -.233 -286.97)">${PATHS}</g></svg>`;

// Клетки в порядке обхода: каждая прилетает ходом коня с предыдущей. Чистая функция, проверяется в тестах.
export function cells() {
  return TOUR.map((sq, n) => {
    const was = TOUR[(n + 63) % 64], x = sq % 8, y = sq >> 3;
    return { sq, n, x, y, dx: was % 8 - x, dy: (was >> 3) - y };
  });
}
// Сколько ещё держать готовую заставку, чтобы она пробыла на экране не меньше MIN_MS.
export const holdFor = (shownAt, now) => Math.max(0, Math.min(MIN_MS, MIN_MS - (now - shownAt)));

let box = null, shownAt = 0, done = null;
const root = typeof document === 'undefined' ? null : document.documentElement;

function show() {
  const by = cells().sort((a, b) => a.sq - b.sq);
  box = document.createElement('div');
  box.id = 'splash';
  box.innerHTML = $t`<div class="spl-bg"></div><div class="spl-in"><div class="spl-t"><div class="spl-b"></div>
    <div class="spl-c">${by.map(c => `<i style="--n:${c.n};--x:${c.dx * 100}%;--y:${c.dy * 100}%"><span>${knight(FROM + c.x * CELL, FROM + c.y * CELL, CELL)}</span></i>`).join('')}</div>
    <div class="spl-w">${knight(FROM, FROM, SIDE)}</div></div>
    <b>Chess Coach</b><p id="spl-note" role="status">Загружаю партии</p></div>`;
  document.body.append(box);
  root.classList.add('boot');
  for (const el of covered()) el.inert = true;
  shownAt = performance.now();
  // Точнее время первого кадра знает сам браузер; в свёрнутом окне кадров нет, тогда остаётся время вставки.
  requestAnimationFrame(() => requestAnimationFrame(() => { shownAt = performance.now(); performance.mark('splash-shown'); }));
  // Кнопки окна нужны сразу: свернуть и закрыть программу можно и пока она загружается.
  Promise.all([import('./engine.js'), import('./titlebar.js')]).then(([e, t]) => t.init({ host: e.host, isBrowser: false })).catch(e => console.error(e));
  // Если модуль программы упал с ошибкой, заставка не должна закрывать окно навсегда.
  window.addEventListener('error', finish);
}
const covered = () => document.querySelectorAll('#nav,#gear,#theme,#main');

export function note(text) { const el = document.getElementById('spl-note'); if (el && el.textContent !== text) el.textContent = text; }

// Интерфейс готов: дожидаемся минимума и плавно убираем заставку. Нажимать можно сразу, как началось исчезновение.
export function finish() {
  return done ||= (async () => {
    window.removeEventListener('error', finish);
    if (!box) return;
    await new Promise(r => setTimeout(r, holdFor(shownAt, performance.now())));
    performance.mark('splash-leave');
    for (const el of covered()) el.inert = false;
    root.classList.add('boot-out');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tile = box.querySelector('.spl-t'), whole = box.querySelector('.spl-w'), home = document.querySelector('.logo .fg');
    const a = tile.getBoundingClientRect(), b = home?.getBoundingClientRect(), fly = !calm && b?.width > 0;
    // Своя CSS-анимация появления у текста уже кончилась, но рядом с ней новую браузер не отдаёт видеокарте: снимаем.
    const out = (sel, ms) => box.querySelectorAll(sel).forEach(el => { el.style.animation = 'none'; el.animate({ opacity: 0 }, { duration: ms, easing: OUT, fill: 'forwards' }); });
    out('.spl-bg', FADE); out('b,p,.spl-b', 120);
    if (fly) {
      // Конь мог быть посреди обхода: целый логотип закрывает клетки и дальше летит он один.
      whole.animate({ opacity: 1 }, { duration: 80, fill: 'forwards' });
      const k = b.width / (a.width * .7), x = b.left + b.width / 2 - a.left - a.width / 2, y = b.top + b.height / 2 - a.top - a.height / 2;
      tile.animate({ transform: ['none', `translate(${x}px,${y}px) scale(${k})`] }, { duration: FLY, easing: IN_OUT, fill: 'forwards' });
    } else out('.spl-t', FADE);
    // Не ждём события анимации: в свёрнутом окне оно не приходит.
    await new Promise(r => setTimeout(r, fly ? FLY : FADE));
    root.classList.remove('boot', 'boot-out');
    box.remove(); box = null;
    performance.mark('splash-gone');
  })();
}

if (root?.classList.contains('win-app')) show();
