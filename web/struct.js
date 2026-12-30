// «Планы по структурам»: какие пешечные структуры получаются из твоих дебютов, как ты в них набираешь очки
// и что в них делать. Структура определяется после дебюта, когда пешки встали и держатся несколько ходов.
import * as C from './core.js';
import { $t } from './i18n.js';

export const FROM = 14, TO = 40, HOLD = 4, MIN_GAMES = 2;

// Планы: own — для стороны, у которой эта структура (пешка, цепь, пространство), vs — для соперника.
export const STRUCTS = {
  french: { name: $t('Французская цепь'), own: [$t('Играй на королевском фланге: пешка e5 отнимает у соперника поле f6 и мешает защите короля.'), $t('Держи основание цепи d4: подрыв c5 — главная контригра соперника.'), $t('Не давай разменять плохого белопольного слона соперника: он заперт своими пешками.')], vs: [$t('Подрывай цепь у основания: c5, затем f6.'), $t('Дави на d4: конь c6, ферзь b6, конь f5.'), $t('Разменяй своего запертого белопольного слона, например через b6 или a6.')] },
  kid: { name: $t('Закрытый центр d5 против e5'), own: [$t('Играй на ферзевом фланге: c5, b4 и вскрытие линии c.'), $t('Не открывай королевский фланг сам: соперник туда и целится.'), $t('Готовь ответ на подрыв f5: держи поле e4 под контролем.')], vs: [$t('Атакуй короля пешками: f5, f4, g5.'), $t('Не спеши с разменами: пешечный штурм сильнее.'), $t('Береги коня f6 и слона g7, они нужны для атаки.')] },
  benoni: { name: $t('Бенони: пешка d5 против c5 и d6'), own: [$t('Готовь прорыв e4–e5: пешка d5 делает его опасным.'), $t('Не пускай b5: держи пешку на a4.'), $t('Ставь коня на c4, он давит на d6.')], vs: [$t('Твой перевес на ферзевом фланге: a6 и b5.'), $t('Дави по линии e и по длинной диагонали слоном g7.'), $t('Блокируй поле e5 фигурой.')] },
  hedgehog: { name: $t('Ёж'), own: [$t('Терпи и жди момента для подрывов b5 и d5.'), $t('Фигуры держи за пешками: ферзь c7, ладьи c8 и d8.'), $t('Не меняй фигуры впустую: без них контрудар не получится.')], vs: [$t('Пространство твоё: мешай подрывам b5 и d5.'), $t('Готовь наступление f4–f5 или g4–g5.'), $t('Не торопись: ежа лучше давить медленно.')] },
  maroczy: { name: $t('Бинд Мароци'), own: [$t('Держи пространство: не пускай подрывы b5 и d5.'), $t('Цель после разменов — конь на d5.'), $t('Расширяйся спокойно: f3, Be3, Qd2, Rc1.')], vs: [$t('Подрывы b5 и d5 — твоя главная надежда, готовь их заранее.'), $t('Размены фигур облегчают тесноту.'), $t('Слон g7 давит по длинной диагонали на c3 и b2.')] },
  carlsbad: { name: $t('Карлсбад'), own: [$t('Меньшинственная атака: b4–b5, чтобы оставить сопернику слабую пешку на c6.'), $t('Ладьи на полуоткрытую линию c, конь на e5.'), $t('Не спеши с e4: сначала ослабь ферзевый фланг.')], vs: [$t('Ищи игру на королевском фланге: конь на e4, подрыв f5–f4.'), $t('Встречай b5 ходом b6 или a6 вовремя.'), $t('Перегруппируй коня на d6 или e4.')] },
  stonewall: { name: $t('Стонуолл'), own: [$t('Атакуй конём с e5 (или e4) и пешкой f.'), $t('Укрепи дыру перед центром: поле e4 у белых, e5 у чёрных.'), $t('Плохого чернопольного слона выгодно разменять.')], vs: [$t('Займи дыру в центре конём.'), $t('Разменяй слона, который защищает слабые поля.'), $t('Подрыв c-пешкой вскрывает центр.')] },
  iqp: { name: $t('Изолированная пешка d'), own: [$t('Атакуй, пока много фигур: изолятор даёт простор и форпосты рядом с собой (у белых e5 и c5, у чёрных e4 и c4).'), $t('Готовь прорыв изолятором вперёд в нужный момент (d4–d5 у белых, d5–d4 у чёрных).'), $t('Избегай разменов: в эндшпиле изолятор слабеет.')], vs: [$t('Блокируй пешку фигурой, лучше конём на поле перед ней.'), $t('Меняй фигуры: каждый размен приближает выигранный эндшпиль.'), $t('Дави на пешку ладьями по линии d.')] },
  sicilian: { name: $t('Открытая сицилианская'), own: [$t('Атакуй короля: f4, g4–g5 или f5.'), $t('Следи за полем d5: оно ключевое для обеих сторон.'), $t('Развитие и темп важнее пешки.')], vs: [$t('Контригра по линии c: ладья c8, жертва на c3.'), $t('Подрыв d5 освобождает игру.'), $t('Лишняя центральная пешка сыграет в эндшпиле.')] },
  open: { name: $t('Открытый центр'), own: [$t('Решает активность фигур: ставь ладьи на открытые линии d и e.'), $t('Слоновая пара сильнее в открытой позиции.'), $t('Не оставляй короля в центре.')], vs: [$t('Решает активность фигур: ставь ладьи на открытые линии d и e.'), $t('Слоновая пара сильнее в открытой позиции.'), $t('Не оставляй короля в центре.')] },
};

// Пешки по цветам: { w: Set('e4', ...), b: Set(...) }.
export function pawns(fen) {
  const out = { w: new Set(), b: new Set() };
  String(fen).split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const c of row) { if (/\d/.test(c)) { f += +c; continue; } if (c === 'P' || c === 'p') out[c === 'P' ? 'w' : 'b'].add('abcdefgh'[f] + (8 - r)); f++; }
  });
  return out;
}

// Пешечная структура позиции: { key, owner } или null. owner — сторона, у которой «своя» часть структуры.
export function classify(fen) {
  const P = pawns(fen);
  const at = (s, f, rel) => P[s].has(f + (s === 'w' ? rel : 9 - rel)), file = (s, f) => [...P[s]].some(q => q[0] === f);
  const tests = [
    ['french', (s, o) => at(s, 'e', 5) && at(s, 'd', 4) && at(o, 'e', 3) && at(o, 'd', 4)],
    ['kid', (s, o) => at(s, 'd', 5) && at(s, 'e', 4) && at(o, 'd', 3) && at(o, 'e', 4)],
    ['benoni', (s, o) => at(s, 'd', 5) && at(o, 'c', 4) && at(o, 'd', 3) && !file(o, 'e')],
    ['hedgehog', (s, o) => ['a', 'b', 'd', 'e'].every(f => at(s, f, 3)) && !file(s, 'c') && at(o, 'c', 4) && at(o, 'e', 4) && !file(o, 'd')],
    ['maroczy', (s, o) => at(s, 'c', 4) && at(s, 'e', 4) && !file(s, 'd') && !file(o, 'c') && at(o, 'd', 3)],
    ['carlsbad', (s, o) => at(s, 'd', 4) && !file(s, 'c') && file(s, 'e') && at(o, 'd', 4) && at(o, 'c', 3) && !file(o, 'e')],
    ['stonewall', (s) => at(s, 'd', 4) && at(s, 'e', 3) && at(s, 'f', 4)],
    ['iqp', (s) => file(s, 'd') && !file(s, 'c') && !file(s, 'e')],
    ['sicilian', (s, o) => at(s, 'e', 4) && !file(s, 'd') && !file(o, 'c') && (file(o, 'd') || file(o, 'e'))],
  ];
  for (const [key, t] of tests) for (const s of ['w', 'b']) if (t(s, s === 'w' ? 'b' : 'w')) return { key, owner: s };
  if (!['d', 'e'].some(f => file('w', f) || file('b', f))) return { key: 'open', owner: null };
  return null;
}

// Структура партии: первая, что держится HOLD полуходов после дебюта.
export function ofGame(g) {
  if (!g?.moves?.length) return null;
  const mvs = C.replay(g);
  for (let i = FROM; i < Math.min(TO, mvs.length - HOLD); i++) {
    const a = classify(mvs[i].after), b = a && classify(mvs[i + HOLD].after);
    if (a && b && a.key === b.key && a.owner === b.owner) return { ...a, ply: i + 1, fen: mvs[i].after };
  }
  return null;
}

const points = g => g.result === '1/2-1/2' ? .5 : g.result === '*' || !g.result ? null : (g.result === '1-0') === (g.hero === 'w') ? 1 : 0;

// Сводка по своим партиям: структуры, сколько партий, процент очков и роль (своя часть структуры или соперника).
export function summary(games) {
  const by = new Map();
  for (const g of games || []) {
    if (!g.hero) continue;
    const s = ofGame(g); if (!s) continue;
    const role = s.owner == null || s.owner === g.hero ? 'own' : 'vs', k = s.key + ':' + role;
    const e = by.get(k) || by.set(k, { key: s.key, role, n: 0, f: 0, pts: 0, games: [] }).get(k);
    e.n++; const p = points(g); if (p != null) { e.f++; e.pts += p; }
    e.games.push({ id: g.id, fen: s.fen, side: g.hero, ts: g.ts || g.added || 0 });
  }
  return [...by.values()].filter(e => e.n >= MIN_GAMES).map(e => ({ ...e, pct: e.f ? Math.round(100 * e.pts / e.f) : null, games: e.games.sort((a, b) => b.ts - a.ts) }))
    .sort((a, b) => b.n - a.n);
}

export const plans = e => STRUCTS[e.key][e.role];

// ---------- экран: блок в «Дебютах» ----------
let D, list = [];
export function init(deps) { D = deps; }

export function section() {
  list = summary(D.db().games);
  const { esc, plural } = D;
  if (!list.length) return $t`<section class="sts"><h2>Планы по твоим структурам</h2><p class="mut">Когда сыграешь несколько партий с похожей пешечной структурой, здесь появятся планы для неё и позиции для тренировки.</p></section>`;
  const card = (e, i) => $t`<div class="stc"><span class="mini" data-stm="${i}"></span><div><b>${esc(STRUCTS[e.key].name)}</b>
    <small>${plural(e.n, $t('партия'), $t('партии'), $t('партий'))}${e.pct != null ? $t`, ${e.pct}% очков` : ''}${e.key !== 'open' ? (e.role === 'own' ? $t('. Структура твоя') : $t('. Структура у соперника')) : ''}</small>
    <ol>${plans(e).map(p => `<li>${esc(p)}</li>`).join('')}</ol><button class="btn" data-sts="${i}">Сыграть позицию</button></div></div>`;
  return $t`<section class="sts"><h2>Планы по твоим структурам</h2><p class="mut">Пешечные структуры, которые получаются из твоих дебютов. Худшая по очкам — первой, если в ней хотя бы 3 партии.</p>${order(list).map(e => card(e, list.indexOf(e))).join('')}</section>`;
}

// Слабая структура (меньше 50% при 3+ партиях) поднимается наверх: её и стоит отрабатывать.
export const order = l => [...l].sort((a, b) => weak(b) - weak(a) || b.n - a.n);
const weak = e => e.f >= 3 && e.pct != null && e.pct < 50 ? 1 : 0;

export function bind(root) {
  root.querySelectorAll('[data-stm]').forEach(el => { const g = list[+el.dataset.stm].games[0]; D.mini(el, g.fen, g.side); });
  root.querySelectorAll('[data-sts]').forEach(b => b.onclick = () => { const g = list[+b.dataset.sts].games[0]; D.sparring(g.fen, g.side); });
}
