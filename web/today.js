// Экран «Сегодня»: план на 10–15 минут, серия дней и свежие разобранные партии.
import { DEFAULT_POSITION } from './lib/chess.js';
import * as C from './core.js';
import * as T from './tactics.js';
import { ENDGAMES } from './endgames.js';
import { dayKey } from './chesscom.js';
import * as Insights from './insights.js';
import { $t, isEn, pluralWord, LOC } from './i18n.js';

let D = null;
let flow = null; // какой пункт плана сейчас идёт
export function init(deps) { D = deps; }

export const today = () => dayKey(new Date());
export const did = k => D.db().days[today()]?.[k] || 0;
export const need = k => k === 't' ? 5 : k === 'm' ? Math.min(3, did('m') + D.duePuzzles().length) : k === 's' ? D.shadow.plan()?.rounds || 0 : 1;
export const planned = k => flow === k && did(k) >= need(k);
export function clearFlow() { flow = null; }
export function mark(k) { const d = D.db().days[today()] ||= {}; d[k] = (d[k] || 0) + 1; D.save(); }

// Вариант дебюта и эндшпиль выбираются утром и до вечера не меняются.
const isReady = (P, endings) => P?.d === today() && endings.some(e => e.id === P.e);
const begun = () => D.courses.find(c => c.lines.some((l, k) => D.opState(c, k) !== 'new') && D.nextLine(c) != null);
// weakest — откуда взять самый слабый дебют: по умолчанию считаем на месте.
export function plan(weakest = D.weakest) {
  const db = D.db(), P = db.plan, endings = D.endings();
  if (isReady(P, endings)) return P;
  const due = D.dueLines()[0], COURSES = D.courses;
  const c = due?.c || begun() || weakest() || COURSES[0];
  const e = D.dueEndings()[0] || endings.find(p => D.srsState(D.egKey(p)) === 'new') || ENDGAMES[0];
  db.plan = { d: today(), o: P?.d === today() ? P.o : [c.id, due ? due.k : D.nextLine(c) ?? 0], e: e.id }; D.save();
  return db.plan;
}

// При запуске программы: то же самое, но долгий перебор партий идёт кусками. weakestSoon возвращает промис.
export async function preparePlan(weakestSoon) {
  if (isReady(D.db().plan, D.endings())) return;
  const c = D.dueLines().length || begun() ? null : await weakestSoon();
  plan(() => c);
}
// Партии, позиции из которых рисует первый экран.
export function firstGames() {
  const gs = D.db().games.filter(g => g.an && g.hero), e = D.endings().find(e => e.id === D.db().plan?.e);
  return [...Insights.recentGames(gs), ...gs.filter(g => g.fresh).slice(0, 4), D.duePuzzles()[0]?.g, e?.g].filter(Boolean);
}

const trained = d => Object.values(D.db().days[d] || {}).some(n => n > 0);
const dayAgo = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return dayKey(d); };
export function streak() { let n = 0, i = trained(today()) ? 0 : 1; while (trained(dayAgo(i))) { n++; i++; } return n; }

// Самый дорогой ход игрока в партии.
export function turning(g) {
  const black = g.start.split(' ')[1] === 'b'; let b = -1;
  g.an.notes.forEach((n, i) => { if (((i % 2 === 0) !== black ? 'w' : 'b') === g.hero && C.isSerious(n.cls) && (b < 0 || n.loss > g.an.notes[b].loss)) b = i; });
  return b;
}

export function renderToday() {
  const { main, db, courses: COURSES, endings, goalText, egFen, lineMv, needed, duePuzzles, tac, example, mini, plural, esc, rich, scoreBox, score, openGame, go, running, autoIds, FOE } = D;
  const P = plan(), c = COURSES.find(c => c.id === P.o[0]) || COURSES[0], k = c.lines[P.o[1]] ? P.o[1] : 0, e = endings().find(e => e.id === P.e), top = needed()[0], mist = duePuzzles()[0];
  const sp = D.shadow.plan();
  const items = [
    sp && { k: 's', name: $t('Дуэль с тенью'), sub: sp.sub, min: 4, draw: el => sp.fen ? mini(el, sp.fen, sp.side) : mini(el, DEFAULT_POSITION) },
    { k: 't', name: $t('Задачи на тактику'), sub: top ? $t`Чаще других будет тема «${T.KINDS[top].name.toLowerCase()}»: на ней ты теряешь больше всего.` : $t`Под твой рейтинг в задачах, сейчас это ${tac().r}.`, min: 5, draw: el => example(el, top || 'f') },
    { k: 'm', name: $t('Свои ошибки'), sub: $t('Позиции из твоих партий, где был ход лучше.'), min: need('m'), draw: el => mini(el, mist ? C.replay(mist.g)[mist.i].before : DEFAULT_POSITION, mist?.g.hero) },
    { k: 'o', name: c.name, sub: $t`Дебют за ${c.side === 'w' ? $t('белых') : $t('чёрных')}: ${isEn ? c.lines[k].name : c.lines[k].name.toLowerCase()}.`, min: 2, draw: el => mini(el, lineMv(c.lines[k]).at(-1).after, c.side) },
    { k: 'e', name: e.own ? $t('Концовка из твоей партии') : e.name, sub: e.own ? e.name + '. ' + goalText(e) + $t(' в этот раз.') : $t`Эндшпиль: ${goalText(e).toLowerCase()} против Stockfish.`, min: 3, draw: el => mini(el, egFen(e), egFen(e).split(' ')[1]) },
  ].filter(x => x && need(x.k));
  const left = items.filter(x => did(x.k) < need(x.k)), next = left[0], any = items.some(x => did(x.k)), min = left.reduce((s, x) => s + Math.ceil(x.min * (1 - did(x.k) / need(x.k))), 0);
  const fresh = db().games.filter(g => g.fresh && g.an && g.hero).slice(0, 4), wait = db().games.filter(g => g.fresh && !g.an).length, days = streak(), wd = (new Date().getDay() + 6) % 7;
  const run = running();
  const cells = Array.from({ length: 14 }, (_, i) => { const n = 7 + wd - i, d = dayAgo(n); return n < 0 ? `<i class="${i % 2 ? 'k' : ''} no"></i>` : `<i class="${i % 2 ? 'k' : ''} ${trained(d) ? 'on' : ''}" title="${d.split('.').reverse().join('.')}${trained(d) ? $t(', тренировался') : ''}"></i>`; }).join('');
  const wg = Insights.weeklyGoal(db().games, tac());
  const wgHtml = D.shadow.aside() + $t`<div class="wgoal"><h2>Цель недели</h2><b>${esc(wg.title)}</b><p class="mut">${esc(wg.detail)}</p><div class="wgbar"><i style="width:${wg.pct}%"></i></div><div class="row"><span class="num">${esc(wg.current)} → ${esc(wg.target)}</span><span class="sp"></span><button class="lnk" id="wg-go">Открыть</button></div></div>`;
  main.innerHTML = $t`<div class="tdy"><div class="tdl"><div class="oph"><div><h1>Сегодня</h1><p>${!next ? $t('План выполнен. Теперь самое время сыграть партию.') : $t`${new Date().toLocaleString(LOC, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, x => x.toUpperCase())}. ${any ? $t('Осталось') : $t('Это займёт')} примерно ${plural(min, $t('минуту'), $t('минуты'), $t('минут'))}.`}</p></div><button class="btn pri" id="st">${!next ? $t('Сыграть с ') + FOE : any ? $t('Продолжить') : $t('Начать')}</button></div>
  ${items.map(x => { const n = need(x.k), d = Math.min(n, did(x.k)); return $t`<button class="oprow tdr ${x === next ? 'now' : d >= n ? 'fin' : ''}" data-p="${x.k}"><span class="mini"></span><span class="ot"><b>${esc(x.name)}</b><span class="mv1">${rich(C.fig(x.sub))}</span><span class="sq" role="img" aria-label="Сделано ${d} из ${n}">${Array.from({ length: n }, (_, i) => `<i class="${i < d ? 'known' : ''}"></i>`).join('')}</span></span><span class="tm">${d >= n ? $t('Готово') : x.min + $t(' мин')}</span></button>`; }).join('')}</div>
  <aside><div class="stk">${days ? `<b class="huge">${days}</b>` : ''}<h3>${!days ? $t('Первая тренировка начнёт серию дней') : pluralWord(days, $t('день подряд'), $t('дня подряд'), $t('дней подряд'))}</h3><div class="wks" role="img" aria-label="Тренировки за две недели">${[$t('пн'), $t('вт'), $t('ср'), $t('чт'), $t('пт'), $t('сб'), $t('вс')].map(d => `<span>${d}</span>`).join('')}${cells}</div></div>
  ${wgHtml}
  ${fresh.length || wait || D.canSync() ? $t`<div class="frs"><div class="frh"><h2>Новые партии</h2>${D.syncBtn()}</div>${!fresh.length && !wait ? $t('<p class="mut">Сыграл партию? Нажми «Обновить», и я сразу её разберу.</p>') : ''}${wait ? `<p class="mut">${run && autoIds.has(run.id) ? $t('Разбираю') : $t('Ждут разбора')}: ${plural(wait, $t('партия'), $t('партии'), $t('партий'))}.</p>` : ''}${fresh.map((g, i) => { const b = turning(g), m = b >= 0 && C.replay(g)[b]; return `<button data-f="${i}">${scoreBox(score(g))}<span><b>${esc(g.hero === 'w' ? g.black : g.white)}</b><span>${m ? $t`Решил ход ${rich(C.numbered(m.before, [m.san]))}: минус ${Math.round(g.an.notes[b].loss)}% шансов` : $t('Без серьёзных ошибок')}</span></span><em>${g.an.acc[g.hero] ?? '–'}</em></button>`; }).join('')}</div>` : ''}</aside></div>`;
  main.querySelectorAll('.tdr').forEach(b => { const x = items.find(x => x.k === b.dataset.p); x.draw(b.firstChild); b.onclick = () => startPlan(x.k); });
  D.bindSync(main);
  main.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const g = fresh[b.dataset.f], i = turning(g); openGame(g, i + 1); });
  if (main.querySelector('#wg-go')) main.querySelector('#wg-go').onclick = () => go(wg.view);
  main.querySelector('#st').onclick = () => next ? startPlan(next.k) : go('play');
}

export function startPlan(k) {
  const P = plan(), COURSES = D.courses;
  D.go({ t: 'train', m: 'train', s: 'train', o: 'openings', e: 'endings' }[k]); flow = k;
  if (k === 't') D.startTac();
  else if (k === 'm') D.renderMist();
  else if (k === 's') D.shadow.start();
  else if (k === 'o') { const c = COURSES.find(c => c.id === P.o[0]) || COURSES[0], i = c.lines[P.o[1]] ? P.o[1] : 0; D.startLine(c, i, D.opState(c, i) !== 'new'); }
  else D.startEnding(D.endings().find(e => e.id === P.e));
}
