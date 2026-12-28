// Учебная база для замера запуска: N разобранных партий, похожих по объёму на настоящую.
// Берём 20 партий стенда с эталонными оценками и делаем из них варианты с другим id, датой и обрезанным концом.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from '../../web/core.js';
import { nearest, adjustRating } from '../../web/maia.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const pad = n => String(n).padStart(2, '0');
export const dayKey = d => `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;

// В эталоне лежит только лучший ход, а разбору нужны строки движка: даём три, как в программе.
export const evOf = r => r.ev.map(({ best, ...e }) => ({ ...e, ...(best && { lines: Array.from({ length: 3 }, (_, k) => ({ ...(e.mate != null ? { mate: e.mate } : { cp: (e.cp ?? 0) - 40 * k }), depth: 18, pv: [best] })) }) }));

// Пишет data.json и games/*.json в папку dir. Ников нет, поэтому программа не ходит в сеть.
export function makeDb(dir, n = 281, theme = 'white') {
  const book = JSON.parse(fs.readFileSync(path.join(DIR, '../../web/book.json'), 'utf8'));
  const ref = JSON.parse(fs.readFileSync(path.join(DIR, 'ref.json'), 'utf8')).games;
  const src = C.splitPgn(fs.readFileSync(path.join(DIR, 'games.pgn'), 'utf8')).map(p => C.parseGame(p));
  // Разбор считаем один раз на партию: у вариантов ходы те же, только короче.
  const full = src.map(s => C.finish(s, evOf(ref.find(r => r.id === s.id)), book));
  const games = [];
  fs.mkdirSync(path.join(dir, 'games'), { recursive: true });
  const now = Date.now();
  for (let i = 0; i < n; i++) {
    const k = i % src.length, s = src[k], cut = Math.max(16, s.moves.length - Math.floor(i / src.length));
    const g = { ...s, id: `start${i}`, moves: s.moves.slice(0, cut), clocks: s.clocks?.slice(0, cut) ?? null, hero: i % 2 ? 'w' : 'b', ts: now - i * 36e5, added: now - i * 36e5, url: `https://www.chess.com/game/live/${i}` };
    const an = { ...full[k], ev: full[k].ev.slice(0, cut + 1), notes: full[k].notes.slice(0, cut), preset: 'normal' };
    const lv = r => nearest(adjustRating(+r || 1500, true));
    an.mz = { w: lv(g.we || g.be), b: lv(g.be || g.we) }; // Maia уже посчитана: фоновой работы после запуска нет
    fs.writeFileSync(path.join(dir, 'games', g.id + '.json'), JSON.stringify(an));
    games.push({ ...g, an: undefined });
  }
  const db = { games, nicks: [], ccNick: '', liNick: '', theme, auto: false, srs: {}, days: {}, plan: null };
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(db));
  fs.writeFileSync(path.join(dir, 'theme.txt'), theme);
}

// Каким будет день: 'new' — плана ещё нет, 'usual' — план на сегодня уже посчитан при прошлом запуске.
export function setDay(dir, kind) {
  const f = path.join(dir, 'data.json'), db = JSON.parse(fs.readFileSync(f, 'utf8')), d = new Date();
  if (kind === 'new') { if (db.plan) { d.setDate(d.getDate() - 1); db.plan.d = dayKey(d); } }
  else if (db.plan) db.plan.d = dayKey(d);
  else throw new Error('сначала нужен запуск, в котором план посчитан');
  fs.writeFileSync(f, JSON.stringify(db));
}
