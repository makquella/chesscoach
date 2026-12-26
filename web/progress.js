// Экран «Прогресс»: точность по партиям, частые ошибки, редкие находки, время, фазы и дебюты.
import * as C from './core.js';
import * as Tm from './time.js';
import * as Fusion from './fusion.js';

let D = null;
export function init(deps) { D = deps; }

export function renderProgress() {
  const { main, db, go, score, plural, typical, slip, share, rich, esc, cs, hover, openGame, renderMist, DAY } = D;
  const gs = db().games.filter(g => g.an && g.hero && g.an.acc[g.hero] != null).sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || a.added - b.added);
  if (!gs.length) { main.innerHTML = '<div class="blank"><h1>Сначала разбери партию</h1><p class="mut">После первой своей партии здесь появятся точность, частые ошибки и советы.</p><button class="btn pri" id="tolib">К партиям</button></div>'; main.querySelector('#tolib').onclick = () => go('library'); return; }
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0, acc = gs.map(g => g.an.acc[g.hero]);
  const th = {}, ph = [[], [], []], ops = {}, gems = []; let brill = 0, blun = 0, typ = 0, slips = 0, known = false;
  for (const g of gs) {
    const mv = C.replay(g);
    g.an.notes.forEach((n, i) => {
      if (mv[i].color !== g.hero) return;
      if (n.cls === 'brilliant') brill++; if (n.cls === 'blunder') blun++;
      if (n.theme && C.isSerious(n.cls)) th[n.theme] = (th[n.theme] || 0) + 1;
      ph[n.ph].push(n.loss);
      if (n.hp == null) return;
      known = true;
      if (C.isSerious(n.cls)) { if (typical(n)) typ++; else if (slip(n)) slips++; }
      const w = C.winFor(g.an.ev[i], g.hero);
      if (['brilliant', 'great', 'best'].includes(n.cls) && n.hp < 12 && w > 12 && w < 97) gems.push({ g, i, n, m: mv[i] });
    });
    const o = (g.an.opening?.[1] || 'Без названия').split(':')[0], k = o + '|' + g.hero, r = ops[k] ||= { o, h: g.hero, n: 0, s: 0, f: 0, a: [] };
    r.n++; r.a.push(g.an.acc[g.hero]); if (g.result !== '*') { r.f++; r.s += { d: .5, 1: 1, 0: 0 }[score(g)]; }
  }
  const last = acc.slice(-10), before = acc.slice(-20, -10), d = before.length >= 5 ? avg(last) - avg(before) : null;
  const top = Object.entries(th).sort((a, b) => b[1] - a[1]), mx = top[0]?.[1] || 1;
  const phn = ['Дебют', 'Миттельшпиль', 'Эндшпиль'], pl = ph.map(avg), pm = Math.max(...pl) || 1, worst = pl.reduce((b, x, i) => ph[i].length >= 10 && x > (b < 0 ? 0 : pl[b]) ? i : b, -1);
  const X = i => acc.length === 1 ? 50 : 100 * i / (acc.length - 1), lo = Math.max(0, Math.floor((Math.min(...acc) - 5) / 10) * 10), Y = v => 100 * (100 - v) / (100 - lo), step = lo >= 60 ? 10 : 20;
  const ticks = []; for (let v = 100; v >= lo; v -= step) ticks.push(v);
  const $ = s => main.querySelector(s);
  const tvc = Fusion.timeVsComplexitySummary(gs);
  const tvcHtml = tvc ? `<p class="mut" style="padding:0 0 12px"><b>Сложность × время:</b> ${tvc.rushedCritical ? `спешка в ${tvc.rushedCritical} из ${tvc.criticalTotal} критических точек` : ''}${tvc.rushedCritical && tvc.overthoughtEasy ? ', ' : ''}${tvc.overthoughtEasy ? `лишние раздумья в ${tvc.overthoughtEasy} простых позициях` : ''}.</p>` : '';
  main.innerHTML = `<div class="pg"><section class="top"><div><span>Средняя точность, ${last.length > 1 ? 'последние ' : ''}${plural(last.length, 'партия', 'партии', 'партий')}</span><div class="huge">${avg(last).toFixed(1)}</div>${d == null ? '' : `<span>${d >= 0 ? 'Выросла' : 'Упала'} на ${Math.abs(d).toFixed(1)}: до этого было ${avg(before).toFixed(1)}</span>`}
  <dl><div><dt>Разобрано партий</dt><dd>${gs.length}</dd></div><div><dt>Зевков за партию</dt><dd>${(blun / gs.length).toFixed(1)}</dd></div><div><dt>Бриллиантов</dt><dd>${brill}</dd></div></dl></div>
  <div><h2>Точность по партиям</h2><div class="chart" id="ch">${ticks.map(v => `<div class="gl" style="top:${Y(v)}%"><span class="num">${v}</span></div>`).join('')}<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline fill="none" style="stroke:var(--ink)" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${acc.map((v, i) => X(i) + ',' + Y(v)).join(' ')}"/></svg>${acc.length <= 60 ? acc.map((v, i) => `<span class="pt" style="left:${X(i)}%;top:${Y(v)}%"></span>`).join('') : ''}<span class="hov"></span></div></div></section>
  <section><div class="hd"><h2>Над чем работать</h2><span class="sp"></span>${top.length ? '<button class="btn pri" id="tt">Тренировать мои ошибки</button>' : ''}</div>${top.map(([k, n], i) => `<div class="wk"><span class="c">${n}</span><h3>${C.THEMES[k].name}</h3><p class="mut">${i < 3 ? C.tip(k, Math.floor(Date.now() / DAY) + i) : ''}</p><div class="ln2"><i style="width:${100 * n / mx}%"></i></div></div>`).join('') || '<p>Серьёзных ошибок в разобранных партиях нет.</p>'}</section>
  ${known ? `<section class="duo"><div><b>${typ}</b><h3>${typ === 1 ? 'Типичная ошибка' : 'Типичных ошибок'}</h3><p class="mut">Так же часто ошибаются игроки твоего уровня. Исправишь их и обгонишь остальных: с них начинается тренировка.</p></div><div><b>${slips}</b><h3>${slips === 1 ? 'Случайный промах' : 'Случайных промахов'}</h3><p class="mut">На твоём уровне так почти не играют. Чаще всего это спешка, помогает проверка перед ходом.</p></div></section>` : ''}
  ${gems.length ? `<section><h2>Твои редкие находки</h2><p class="mut" style="margin-top:6px">Сильные ходы, которые мало кто нашёл бы на твоём уровне.</p><div class="gems">${gems.sort((a, b) => a.n.hp - b.n.hp).slice(0, 3).map((x, k) => `<button data-g="${k}"><span class="gm">${rich(C.fig(x.m.san))}</span><span>Нашли бы ${share(x.n.hp)}</span><span class="mut">${esc(x.g.white)} – ${esc(x.g.black)}</span></button>`).join('')}</div></section>` : ''}
  ${Tm.section(gs)}${tvcHtml ? `<section style="padding-top:0;border-top:0">${tvcHtml}</section>` : ''}<section><div class="hd"><h2>Где теряешь больше</h2><span class="sp"></span>${worst === 0 ? '<button class="btn" id="tosch" data-to="openings">Подтянуть дебюты</button>' : worst === 2 ? '<button class="btn" id="tosch" data-to="endings">Подтянуть эндшпили</button>' : ''}</div><p class="mut" style="margin-top:6px">Сколько процентов шансов на победу в среднем уходит за один ход.</p><div class="ph">${phn.map((n, i) => `<div class="${i === worst ? 'worst' : ''}"><div class="col"><i style="height:${ph[i].length ? Math.max(3, 100 * pl[i] / pm) : 0}%"></i></div><b>${ph[i].length ? pl[i].toFixed(1) : '–'}</b>${n}</div>`).join('')}</div></section>
  <section style="border:0"><h2>Дебюты</h2><table><thead><tr><th>Дебют</th><th>Цвет</th><th class="r">Партий</th><th class="r">Очки</th><th class="r">Точность</th></tr></thead><tbody>${Object.values(ops).sort((a, b) => b.n - a.n).slice(0, 15).map(r => `<tr><td><b>${esc(r.o)}</b></td><td>${cs(r.h)} ${r.h === 'w' ? 'белые' : 'чёрные'}</td><td class="r num">${r.n}</td><td class="r num">${r.f ? Math.round(100 * r.s / r.f) + '%' : '–'}</td><td class="r num">${avg(r.a).toFixed(1)}</td></tr>`).join('')}</tbody></table></section></div>`;
  hover($('#ch'), acc.length - 1, i => `${gs[i].white} – ${gs[i].black}: ${acc[i]}`, i => openGame(gs[i]));
  if ($('#tt')) $('#tt').onclick = () => { go('train'); renderMist(); };
  if ($('#tosch')) $('#tosch').onclick = e => go(e.currentTarget.dataset.to);
  main.querySelectorAll('[data-g]').forEach(b => b.onclick = () => openGame(gems[b.dataset.g].g, gems[b.dataset.g].i + 1));
}
