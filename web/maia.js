// Maia: сети, обученные играть как люди с рейтингом 1100–1900. Запускаются движком Lc0 на один узел:
// ответ — вероятность каждого хода, то есть доля игроков этого уровня, которые бы так сыграли.
import { host } from './engine.js';
import { Chess } from './lib/chess.js';
import { webPolicy } from './maia-web.js';

export const LEVELS = [1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900];
export const nearest = r => Math.min(1900, Math.max(1100, Math.round(r / 100) * 100));
// Maia училась на партиях Lichess, где рейтинг обычно выше, чем на chess.com.
export function adjustRating(elo, isChessCom) {
  const r = +elo;
  if (!r || !isChessCom) return r;
  let bias = 0;
  if (r <= 1300) bias = 250;
  else if (r < 1800) bias = 250 - 150 * (r - 1300) / 500;
  else if (r < 2000) bias = 100 - 100 * (r - 1800) / 200;
  return Math.round(r + bias);
}
export const BROWSER = typeof window === 'undefined' || !window.chrome?.webview;
const WEB = BROWSER ? 'Maia в браузере недоступна (нужна сеть для первого запуска ONNX)' : '';
const MOVE = /^info string ([a-h][1-8][a-h][1-8][qrbn]?)\s.*?\(P:\s*([\d.]+)%\)/;

// Рокировку Lc0 пишет как «король бьёт свою ладью» (e1h1). Переводим в обычную запись, если на поле и правда король.
const CASTLE = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };
function castles(p, pos) {
  if (!p.some(x => CASTLE[x[0]])) return p;
  const [head, tail = ''] = pos.split(' moves '), ch = head === 'startpos' ? new Chess() : new Chess(head.replace(/^fen /, ''));
  for (const u of tail.split(' ').filter(Boolean)) ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  return p.map(([u, v]) => [CASTLE[u] && ch.get(u.slice(0, 2))?.type === 'k' ? CASTLE[u] : u, v]);
}

class Maia {
  constructor() {
    this.q = []; this.cur = null; this.up = false; this.level = 0; this.backend = 'gpu'; this.dead = '';
    host.on('maiauci', l => this.#line(l));
    host.on('maiaexit', m => this.#fail(m || 'процесс завершился'));
  }
  // Смена устройства: перезапуск при следующем запросе.
  use(backend) { if (backend !== this.want) { this.want = this.backend = backend; this.dead = ''; this.up = false; this.level = 0; } }
  // Возвращает [[ход, процент], …] по убыванию или null, если Maia недоступна.
  policy(level, pos) {
    if (this.dead) return Promise.resolve(null);
    if (BROWSER) {
      return webPolicy(level, pos).then(r => {
        if (!r) { this.dead = WEB; return null; }
        return r;
      });
    }
    return new Promise(done => { this.q.push({ level, pos, done, p: [] }); this.#pump(); });
  }
  #pump() {
    if (this.cur || !this.q.length) return;
    const j = this.cur = this.q.shift(); j.p = [];
    if (!this.up) { host.send(`maia ${this.backend} ${j.level}`); this.up = true; this.level = j.level; }
    else if (this.level !== j.level) { host.send('maianet ' + j.level); this.level = j.level; }
    host.send('maiauci position ' + j.pos); host.send('maiauci go nodes 1');
    clearTimeout(this.timer); this.timer = setTimeout(() => this.#fail('нет ответа'), 25e3);
  }
  #line(l) {
    const j = this.cur; if (!j) return;
    const m = MOVE.exec(l);
    if (m) j.p.push([m[1], +m[2]]);
    else if (l.startsWith('bestmove')) { clearTimeout(this.timer); this.cur = null; j.done(castles(j.p, j.pos).sort((a, b) => b[1] - a[1])); this.#pump(); }
  }
  #fail(why) {
    clearTimeout(this.timer); this.up = false; this.level = 0;
    const j = this.cur; this.cur = null; if (j) this.q.unshift(j);
    if (this.backend === 'gpu') { this.backend = 'cpu'; this.onFallback?.(why); return this.#pump(); }
    if (j && !j.again) { j.again = true; return this.#pump(); }
    this.dead = why; for (const x of this.q.splice(0)) x.done(null);
  }
}
export const maia = new Maia();
