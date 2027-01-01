// Экран «Прогресс»: точность по партиям, частые ошибки, редкие находки, время, фазы и дебюты.
import * as C from './core.js';
import * as Tm from './time.js';
import * as Fusion from './fusion.js';
import * as Insights from './insights.js';
import * as Risk from './risk.js';
import * as Proof from './proof.js';
import * as Impact from './impact.js';
import { $t, LOC } from './i18n.js';

let D = null;
export function init(deps) { D = deps; }

function radarSvg(axes) {
  const cx = 110, cy = 100, r = 72, n = axes.length;
  const pt = (i, k) => { const a = -Math.PI / 2 + 2 * Math.PI * i / n; return [cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k]; };
  const poly = k => axes.map((_, i) => pt(i, k).map(v => v.toFixed(1)).join(',')).join(' ');
  const data = axes.map((x, i) => pt(i, Math.max(0.1, x.val / 100)).map(v => v.toFixed(1)).join(',')).join(' ');
  const lines = axes.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-width="1"/>`; }).join('');
  const labels = axes.map((x, i) => { const [lx, ly] = pt(i, 1.24); return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="var(--ink)" font-size="10.5" font-weight="700">${x.name} ${x.val}</text>`; }).join('');
  return $t`<svg class="radar" viewBox="0 0 220 200" role="img" aria-label="Радар навыков по шести осям">${[0.33, 0.66, 1].map(k => `<polygon points="${poly(k)}" fill="none" stroke="var(--line)" stroke-width="1"/>`).join('')}${lines}<polygon points="${data}" fill="var(--ink)" fill-opacity=".14" stroke="var(--ink)" stroke-width="2.2"/>${labels}</svg>`;
}

// «Карта риска зевков»: ситуации, где ты ошибаешься заметно чаще своей нормы.
function riskSection(gs, esc) {
  const p = Risk.profile(gs), pct = x => (100 * x).toFixed(1).replace('.', ',') + '%';
  if (!p) return $t`<section class="risk"><h2>Карта риска зевков</h2><p class="mut" style="margin-top:6px">Появится, когда в разобранных партиях наберётся хотя бы 60 твоих ходов с ошибками.</p></section>`;
  const mx = Math.max(...p.rows.map(r => r.rr), 1.5);
  const row = r => $t`<div class="rk ${r.rr >= Risk.MIN_RR ? 'hot' : ''}"><span>${esc(r.label[0].toUpperCase() + r.label.slice(1))}</span><i style="width:${Math.round(100 * r.rr / mx)}%"></i><b class="num">${Risk.times(r.rr)}</b><span class="mut num">${r.bad} из ${r.n}</span></div>`;
  const safe = p.rows.at(-1);
  return $t`<section class="risk"><h2>Карта риска зевков</h2><p class="mut" style="margin-top:6px">Обычно серьёзная ошибка случается в ${pct(p.base)} твоих ходов. Ниже — во сколько раз чаще или реже в разных ситуациях.</p>
  ${p.risky.length ? '' : $t('<p>Особо опасных ситуаций нет: ошибки распределены ровно.</p>')}<div class="rks">${p.rows.map(row).join('')}</div>
  ${safe && safe.rr < 1 ? $t`<p class="mut">Спокойнее всего ты играешь ${esc(safe.label)}.</p>` : ''}${p.risky.length ? $t('<p class="mut">В партии с тренером на плече он предупредит, когда ты попадёшь в такую ситуацию.</p>') : ''}</section>`;
}

// «Работает ли тренировка»: по каждой тренированной теме — ошибки в партиях до и после.
function proofSection(games, tlog, esc) {
  const rows = Proof.all(games, tlog);
  const day = t => new Date(t).toLocaleDateString(LOC, { day: 'numeric', month: 'long' });
  const body = rows.length ? rows.map(r => { const t = Proof.text(r); return $t`<div class="pf ${r.verdict}"><div class="pfh"><b>${esc(r.name)}</b><span class="mut">${r.total} упр. с ${day(r.since)}</span></div><p>${esc(t.verdict)}</p>${t.nums ? `<p class="mut num">${esc(t.nums)}</p>` : ''}</div>`; }).join('')
    : $t`<p class="mut">Реши ${Proof.MIN_TRAIN} задач или своих ошибок по одной теме и сыграй ещё ${Proof.MIN_AFTER} партии: здесь появится, стало ли таких ошибок в партиях меньше.</p>`;
  return $t`<section class="proof"><h2>Работает ли тренировка</h2><p class="mut" style="margin-top:6px">Сравниваю, как часто ты ошибался на теме в своих партиях до тренировки и после неё.</p>${body}</section>`;
}

export function renderProgress() {
  const { main, db, tac, go, score, plural, typical, slip, share, rich, esc, cs, hover, openGame, renderMist, DAY } = D;
  const gs = db().games.filter(g => g.an && g.hero && g.an.acc[g.hero] != null).sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || a.added - b.added);
  if (!gs.length) { main.innerHTML = $t('<div class="blank"><h1>Сначала разбери партию</h1><p class="mut">После первой своей партии здесь появятся точность, частые ошибки и советы.</p><button class="btn pri" id="tolib">К партиям</button></div>'); main.querySelector('#tolib').onclick = () => go('library'); return; }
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
    const o = (g.an.opening?.[1] || $t('Без названия')).split(':')[0], k = o + '|' + g.hero, r = ops[k] ||= { o, h: g.hero, n: 0, s: 0, f: 0, a: [] };
    r.n++; r.a.push(g.an.acc[g.hero]); if (g.result !== '*') { r.f++; r.s += { d: .5, 1: 1, 0: 0 }[score(g)]; }
  }
  const last = acc.slice(-10), before = acc.slice(-20, -10), d = before.length >= 5 ? avg(last) - avg(before) : null;
  const top = Object.entries(th).sort((a, b) => b[1] - a[1]), mx = top[0]?.[1] || 1;
  const phn = [$t('Дебют'), $t('Миттельшпиль'), $t('Эндшпиль')], pl = ph.map(avg), pm = Math.max(...pl) || 1, worst = pl.reduce((b, x, i) => ph[i].length >= 10 && x > (b < 0 ? 0 : pl[b]) ? i : b, -1);
  const X = i => acc.length === 1 ? 50 : 100 * i / (acc.length - 1), lo = Math.max(0, Math.floor((Math.min(...acc) - 5) / 10) * 10), Y = v => 100 * (100 - v) / (100 - lo), step = lo >= 60 ? 10 : 20;
  const ticks = []; for (let v = 100; v >= lo; v -= step) ticks.push(v);
  const $ = s => main.querySelector(s);
  const tvc = Fusion.timeVsComplexitySummary(gs);
  const tvcHtml = tvc ? $t`<p class="mut" style="padding:0 0 12px"><b>Сложность × время:</b> ${tvc.rushedCritical ? $t`спешка в ${tvc.rushedCritical} из ${tvc.criticalTotal} критических точек` : ''}${tvc.rushedCritical && tvc.overthoughtEasy ? ', ' : ''}${tvc.overthoughtEasy ? $t`лишние раздумья в ${tvc.overthoughtEasy} простых позициях` : ''}.</p>` : '';
  const radar = Insights.skillRadar(gs, tac ? tac() : null);
  const tilt = Insights.tiltStats(gs);
  const proofHtml = proofSection(db().games, db().tlog, esc);
  const radarHtml = $t`<section class="radar-sec"><div><h2>Профиль силы</h2><p class="mut" style="margin-top:6px">${radar.strongest === radar.weakest ? $t`Пока хватает данных только для одной оси: <b>${esc(radar.weakest.name)}</b> (${radar.weakest.val}). Остальные заполнятся по мере партий и задач.` : $t`Сильнее всего: <b>${esc(radar.strongest.name)}</b> (${radar.strongest.val}). Главная точка роста: <b>${esc(radar.weakest.name)}</b> (${radar.weakest.val}).`}</p></div>${radarSvg(radar.axes)}</section>`;
  const tiltHtml = tilt ? $t`<section class="tilt"><h2>Анти-тильт</h2><p class="adv">${esc(tilt.advice)}</p><div class="tmg">${tilt.afterWin ? $t`<div><b>${tilt.afterWin.acc}</b><h3>После победы</h3><p class="mut">${tilt.afterWin.n} парт.${tilt.afterWin.pts != null ? $t`, ${tilt.afterWin.pts}% очков` : ''}</p></div>` : ''}${tilt.afterLoss ? $t`<div><b>${tilt.afterLoss.acc}</b><h3>Сразу после поражения</h3><p class="mut">${tilt.afterLoss.n} парт.${tilt.afterLoss.pts != null ? $t`, ${tilt.afterLoss.pts}% очков` : ''}</p></div>` : ''}${tilt.streak2 ? $t`<div><b>${tilt.streak2.acc}</b><h3>После 2+ поражений</h3><p class="mut">${tilt.streak2.n} парт.${tilt.streak2.pts != null ? $t`, ${tilt.streak2.pts}% очков` : ''}</p></div>` : ''}</div></section>` : '';
  main.innerHTML = $t`<div class="pg"><section class="top"><div><span>Средняя точность, ${last.length > 1 ? $t('последние ') : ''}${plural(last.length, $t('партия'), $t('партии'), $t('партий'))}</span><div class="huge">${avg(last).toFixed(1)}</div>${d == null ? '' : $t`<span>${d >= 0 ? $t('Выросла') : $t('Упала')} на ${Math.abs(d).toFixed(1)}: до этого было ${avg(before).toFixed(1)}</span>`}
  <dl><div><dt>Разобрано партий</dt><dd>${gs.length}</dd></div><div><dt>Зевков за партию</dt><dd>${(blun / gs.length).toFixed(1)}</dd></div><div><dt>Бриллиантов</dt><dd>${brill}</dd></div></dl></div>
  <div><h2>Точность по партиям</h2><div class="chart" id="ch">${ticks.map(v => `<div class="gl" style="top:${Y(v)}%"><span class="num">${v}</span></div>`).join('')}<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline fill="none" style="stroke:var(--ink)" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${acc.map((v, i) => X(i) + ',' + Y(v)).join(' ')}"/></svg>${acc.length <= 60 ? acc.map((v, i) => `<span class="pt" style="left:${X(i)}%;top:${Y(v)}%"></span>`).join('') : ''}<span class="hov"></span></div></div></section>
  <section><div class="hd"><h2>Над чем работать</h2><span class="sp"></span>${top.length ? $t('<button class="btn pri" id="tt">Тренировать мои ошибки</button>') : ''}</div>${top.map(([k, n], i) => `<div class="wk"><span class="c">${n}</span><h3>${C.THEMES[k].name}</h3><p class="mut">${i < 3 ? C.tip(k, Math.floor(Date.now() / DAY) + i) : ''}</p><div class="ln2"><i style="width:${100 * n / mx}%"></i></div></div>`).join('') || $t('<p>Серьёзных ошибок в разобранных партиях нет.</p>')}</section>
  ${known ? $t`<section class="duo"><div><b>${typ}</b><h3>${typ === 1 ? $t('Типичная ошибка') : $t('Типичных ошибок')}</h3><p class="mut">Так же часто ошибаются игроки твоего уровня. Исправишь их и обгонишь остальных: с них начинается тренировка.</p></div><div><b>${slips}</b><h3>${slips === 1 ? $t('Случайный промах') : $t('Случайных промахов')}</h3><p class="mut">На твоём уровне так почти не играют. Чаще всего это спешка, помогает проверка перед ходом.</p></div></section>` : ''}
  ${gems.length ? $t`<section><h2>Твои редкие находки</h2><p class="mut" style="margin-top:6px">Сильные ходы, которые мало кто нашёл бы на твоём уровне.</p><div class="gems">${gems.sort((a, b) => a.n.hp - b.n.hp).slice(0, 3).map((x, k) => $t`<button data-g="${k}"><span class="gm">${rich(C.fig(x.m.san))}</span><span>Нашли бы ${share(x.n.hp)}</span><span class="mut">${esc(x.g.white)} – ${esc(x.g.black)}</span></button>`).join('')}</div></section>` : ''}
  ${radarHtml}${proofHtml}${riskSection(gs, esc)}${tiltHtml}${Tm.section(gs)}${tvcHtml ? `<section style="padding-top:0;border-top:0">${tvcHtml}</section>` : ''}<section><div class="hd"><h2>Где теряешь больше</h2><span class="sp"></span>${worst === 0 ? $t('<button class="btn" id="tosch" data-to="openings">Подтянуть дебюты</button>') : worst === 2 ? $t('<button class="btn" id="tosch" data-to="endings">Подтянуть эндшпили</button>') : ''}</div><p class="mut" style="margin-top:6px">Сколько процентов шансов на победу в среднем уходит за один ход.</p><div class="ph">${phn.map((n, i) => `<div class="${i === worst ? 'worst' : ''}"><div class="col"><i style="height:${ph[i].length ? Math.max(3, 100 * pl[i] / pm) : 0}%"></i></div><b>${ph[i].length ? pl[i].toFixed(1) : '–'}</b>${n}</div>`).join('')}</div></section>
  <section style="border:0"><h2>Дебюты</h2><table><thead><tr><th>Дебют</th><th>Цвет</th><th class="r">Партий</th><th class="r">Очки</th><th class="r">Точность</th></tr></thead><tbody>${Object.values(ops).sort((a, b) => b.n - a.n).slice(0, 15).map(r => `<tr><td><b>${esc(r.o)}</b></td><td>${cs(r.h)} ${r.h === 'w' ? $t('белые') : $t('чёрные')}</td><td class="r num">${r.n}</td><td class="r num">${r.f ? Math.round(100 * r.s / r.f) + '%' : '–'}</td><td class="r num">${avg(r.a).toFixed(1)}</td></tr>`).join('')}</tbody></table></section></div>`;
  const imp = Impact.summary(db().games, { tlog: db().tlog });
  $('.top').insertAdjacentHTML('afterend', Impact.section(imp));
  $('#impcp').onclick = () => navigator.clipboard.writeText(Impact.text(imp)).then(() => D.toast($t('Сводка скопирована')), () => D.toast($t('Не удалось скопировать сводку')));
  hover($('#ch'), acc.length - 1, i => `${gs[i].white} – ${gs[i].black}: ${acc[i]}`, i => openGame(gs[i]));
  if ($('#tt')) $('#tt').onclick = () => { go('train'); renderMist(); };
  if ($('#tosch')) $('#tosch').onclick = e => go(e.currentTarget.dataset.to);
  main.querySelectorAll('[data-g]').forEach(b => b.onclick = () => openGame(gems[b.dataset.g].g, gems[b.dataset.g].i + 1));
}
