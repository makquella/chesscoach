// Демо-база для скриншотов: партии из demo.pgn с готовым разбором из demo-ref.json, как у игрока demo_player.
// Ников chess.com и Lichess нет, поэтому программа не ходит в сеть.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from '../../web/core.js';
import { nearest, adjustRating } from '../../web/maia.js';
import { evOf } from '../bench/startup-db.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
export const HERO = 'demo_player';

export function makeDemoDb(dir, theme = 'white') {
  const book = JSON.parse(fs.readFileSync(path.join(DIR, '../../web/book.json'), 'utf8'));
  const ref = JSON.parse(fs.readFileSync(path.join(DIR, 'demo-ref.json'), 'utf8')).games;
  const src = C.splitPgn(fs.readFileSync(path.join(DIR, 'demo.pgn'), 'utf8')).map(p => C.parseGame(p));
  fs.mkdirSync(path.join(dir, 'games'), { recursive: true });
  const now = Date.now(), games = [], pairs = [];
  src.forEach((s, i) => {
    const r = ref.find(x => x.id === s.id);
    if (!r) throw new Error('нет разбора для партии ' + s.id);
    // Даты сдвигаем к сегодняшнему дню: партии будто сыграны за последние недели.
    const ts = now - i * 0.7 * 864e5 - 3600e3;
    const g = { ...s, hero: s.white === HERO ? 'w' : 'b', ts, added: ts, date: dayKey(new Date(ts)), fresh: i < 2 };
    const an = { ...C.finish(s, evOf(r), book), preset: 'normal', lang: globalThis.CC_LANG || 'ru' };
    const lv = x => nearest(adjustRating(+x || 1500, true));
    an.mz = { w: lv(g.we || g.be), b: lv(g.be || g.we) };
    fs.writeFileSync(path.join(dir, 'games', g.id + '.json'), JSON.stringify(an));
    games.push(g); pairs.push({ g, an });
  });
  // Тренировки почти каждый день последних двух недель: на экране «Сегодня» видна серия.
  const days = {};
  for (let i = 1; i <= 14; i++) if (![10, 13].includes(i)) days[dayKey(new Date(now - i * 864e5))] = { t: 2 + i % 3, m: 1 };
  const db = { games, nicks: [HERO], ccNick: '', liNick: '', theme, auto: false, srs: {}, days, plan: null, sound: false };
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(db));
  fs.writeFileSync(path.join(dir, 'theme.txt'), theme);
  return pairs;
}
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
