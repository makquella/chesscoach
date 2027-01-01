// Симуляция тренировок: очередь «Свои ошибки» (web/srs.js) и рейтинг задач (web/tactics.js) на выдуманных учениках.
// node tools/bench/trainer-sim.mjs                     — как сейчас
// node tools/bench/trainer-sim.mjs --old <папка web>   — рядом версия из другой папки (например, git worktree с main)
// Память ученика в первой части — FSRS-6 с параметрами по умолчанию; очередь про неё не знает.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const WEB = path.resolve(import.meta.dirname, '../../web'), at = process.argv.indexOf('--old'), OLD = at > 0 ? path.resolve(process.argv[at + 1]) : '';
const from = (dir, f) => import(pathToFileURL(path.join(dir, f)).href);
const Srs = await from(WEB, 'srs.js'), { adjustRating, nearest } = await from(WEB, 'maia.js');
const DAY = Srs.DAY, T0 = new Date(2027, 0, 1, 19).getTime();

let seed = 1;
const rng = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());
Math.random = rng;

// ---------- свои ошибки ----------
const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
const dec = -W[20], fac = 0.9 ** (1 / dec) - 1, recall = (t, S) => (1 + fac * t / S) ** dec, cl = (x, a, b) => Math.min(b, Math.max(a, x)), D0 = g => cl(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
function remember(c, ok, t) {
  const g = ok ? 3 : 1;
  if (c.S == null) { c.S = W[g - 1]; c.D = D0(g); } else {
    const r = recall(t - c.last, c.S);
    if (t - c.last < .5) c.S *= Math.exp(W[17] * (g - 3 + W[18])) * c.S ** -W[19];
    else c.S = ok ? c.S * (1 + Math.exp(W[8]) * (11 - c.D) * c.S ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1)) : Math.min(c.S, W[11] * c.D ** -W[12] * ((c.S + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r)));
    c.D = cl(W[7] * D0(4) + (1 - W[7]) * (c.D - W[6] * (g - 3) * (10 - c.D) / 9), 1, 10);
  }
  c.last = t;
}
const fresh = (a, b) => b.worth - a.worth || b.loss - a.loss;
const MODES = {
  // Порядок и сроки до web/srs.js: новые всегда раньше повторов, нерешённая через 10 минут.
  'было ': { queue: (items, srs, { now }) => items.filter(p => (srs[p.key]?.due ?? 0) <= now).sort((a, b) => (srs[a.key]?.due ?? 1) - (srs[b.key]?.due ?? 1) || fresh(a, b)), review: (s, ok, now) => { const box = ok ? Math.min(5, (s?.box || 0) + 1) : 0; return { box, due: now + (ok ? Srs.INTERVAL[box] * DAY : 6e5) }; } },
  'стало': { queue: (items, srs, o) => Srs.queue(items, srs, { ...o, fresh }), review: Srs.review },
};
console.log('Свои ошибки: 90 дней, 60 учеников, в начале 60 ошибок. Вернулось — доля нерешённых, которые показали снова; прочно — сколько позиций ученик помнит с шансом ≥ 80% через месяц.');
for (const perDay of [3, 6]) for (const inflow of [.5, 2, 5]) for (const [name, M] of Object.entries(MODES)) {
  let failed = 0, back = 0, solid = 0, N = 60;
  for (let u = 0; u < N; u++) {
    seed = u + 1; const items = [], srs = {}, add = n => { for (let i = 0; i < n; i++) items.push({ key: 'k' + items.length, loss: 10 + 80 * rng(), worth: Math.floor(rng() * 4) }); };
    add(60);
    for (let d = 0; d < 90; d++) {
      add(rng() < inflow % 1 ? Math.ceil(inflow) : Math.floor(inflow));
      for (let q = 0; q < perDay; q++) {
        const now = T0 + d * DAY + q * 36e4, c = M.queue(items, srs, { now, done: q })[0]; if (!c) break;
        const t = (now - T0) / DAY, ok = rng() < (c.S == null ? .55 : recall(t - c.last, c.S));
        if (c.bad) back++; c.bad = !ok; if (!ok && d < 87) failed++;
        remember(c, ok, t); srs[c.key] = M.review(srs[c.key], ok, now);
      }
    }
    solid += items.filter(c => c.S != null && recall(30, c.S) >= .8).length;
  }
  console.log(`в день ${perDay}, новых ${String(inflow).padEnd(3)} ${name}: вернулось ${String(Math.min(100, Math.round(100 * back / failed))).padStart(3)}%, прочно ${(solid / N).toFixed(0)}`);
}

// ---------- рейтинг задач ----------
const txt = fs.readFileSync(path.join(WEB, 'tactics.txt'), 'utf8'); globalThis.fetch = async () => ({ text: async () => txt });
const Now = await from(WEB, 'tactics.js'), Was = OLD ? await from(OLD, 'tactics.js') : null; await Now.load(); await Was?.load();
// Насколько рейтинг задач выше игрового у настоящих игроков chess.com (медиана, chessanalysis.co), вокруг неё разброс 210.
const REAL = [[100, 863], [600, 1363], [800, 1569], [1000, 1708], [1200, 1818], [1400, 1920], [1500, 2016], [1800, 2176], [2000, 2246], [2300, 2400]];
const median = r => { const i = Math.max(1, REAL.findIndex(x => r <= x[0])), [a, b] = REAL[i - 1], [c, d] = REAL[i]; return b + (d - b) * (r - a) / (c - a); };
const KINDS = Object.keys(Now.KINDS), chance = (s, p) => 1 / (1 + 10 ** ((p - s) / 400));
const SETS = { ...(Was && { 'было ': [Was, cc => Was.fresh(nearest(cc))] }), 'стало': [Now, cc => Now.fresh(Now.startRating(adjustRating(cc, true)))] };
console.log('\nЗадачи: 60 учеников, 200 задач, сила по темам разная (±120). Рейтинг chess.com в партиях слева.');
for (const cc of [250, 600, 1000, 1400, 1800]) for (const [name, [M, start]] of Object.entries(SETS)) {
  seed = 42 + cc; const marks = [10, 50, 200], err = {}; let easy = 0, hard = 0, N = 60;
  for (const m of marks) err[m] = 0;
  for (let u = 0; u < N; u++) {
    const base = median(cc) + gauss() * 210, off = Object.fromEntries(KINDS.map(k => [k, gauss() * 120])), st = start(cc); let t = T0;
    for (let i = 1; i <= 200; i++) {
      const p = M.pick(st, {}), ks = [...p.k], pr = chance(base + ks.reduce((s, k) => s + off[k], 0) / Math.max(1, ks.length), p.r);
      M.rate(st, p, rng() < pr, t); if (i % 5 === 0) t += DAY;
      if (i <= 30) { if (pr > .9) easy++; if (pr < .35) hard++; }
      if (err[i] != null) err[i] += Math.abs(st.r - cl(base, 400, 2800));
    }
  }
  console.log(`${String(cc).padStart(4)} ${name}: ошибка рейтинга после ${marks.map(m => `${m}: ${(err[m] / N).toFixed(0)}`).join(', ')}; из первых 30 слишком лёгких ${(100 * easy / 30 / N).toFixed(0)}%, слишком трудных ${(100 * hard / 30 / N).toFixed(0)}%`);
}
