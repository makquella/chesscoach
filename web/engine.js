// Связь с оболочкой и очередь запросов к Stockfish (UCI). Вне WebView2 оболочку заменяет webhost.js.
import { $t } from './i18n.js';
const wv = typeof window === 'undefined'
  ? { postMessage() {}, addEventListener() {} }
  : (window.chrome?.webview || (await import('./webhost.js')).default);
const handlers = {};
wv.addEventListener('message', e => {
  const s = e.data, i = s.indexOf(' ');
  const k = i < 0 ? s : s.slice(0, i);
  handlers[k]?.(i < 0 ? '' : s.slice(i + 1));
});
export const host = { on: (k, f) => { handlers[k] = f; }, send: s => wv.postMessage(s) };

const INFO = /\bdepth (\d+) .*?\bmultipv (\d+) score (cp|mate) (-?\d+) (?!lowerbound|upperbound).*?\bpv (.+)$/;

// Команды ограничения силы Stockfish 19 (UCI_Elo поддерживает 1320–3190, ниже — Skill Level 0–20).
export function engineStrengthCommands(elo) {
  if (!elo || elo <= 0) return ['setoption name UCI_LimitStrength value false', 'setoption name Skill Level value 20'];
  if (elo >= 1320) return ['setoption name Skill Level value 20', 'setoption name UCI_LimitStrength value true', `setoption name UCI_Elo value ${Math.min(3190, Math.round(elo))}`];
  const skill = Math.max(0, Math.round((elo - 900) / 80));
  return ['setoption name UCI_LimitStrength value false', `setoption name Skill Level value ${skill}`];
}

// Движок: основной процесс на все потоки для живых запросов (игра, тренажёры, оценка на доске) и, в программе
// для Windows, пул однопоточных процессов для разбора партий (batch). Разбор делится на непрерывные куски партии
// (lane): каждый кусок считает один процесс подряд с конца, чтобы найденное в поздних позициях оставалось в хеше.
// Позиции считаются до глубины с потолком по числу узлов (nodes), поэтому результат одинаков от запуска к запуску.
export class Engine {
  constructor(onError) {
    this.q = []; this.bq = []; this.main = null; this.workers = []; this.gameGen = 0; this.onError = onError;
    this.idleMs = 150000; this.idleTimer = null;
    host.on('uci', l => this.#line(this.main, l));
    host.on('exit', () => this.#died(this.main, $t('процесс движка завершился')));
    host.on('enginefail', m => this.#died(this.main, m));
    const idOf = s => { const i = s.indexOf(' '); return [this.workers[+(i < 0 ? s : s.slice(0, i))], i < 0 ? '' : s.slice(i + 1)]; };
    host.on('uciw', s => { const [w, l] = idOf(s); if (l) this.#line(w, l); });
    host.on('exitw', s => { const [w, m] = idOf(s); this.#died(w, m || $t('процесс движка завершился')); });
    host.on('enginefailw', s => { const [w, m] = idOf(s); this.#died(w, m || $t('ошибка запуска движка')); });
  }
  // Сколько позиций разбора считается одновременно.
  get pool() { return this.workers.filter(w => !w.off).length || 1; }
  start(cores, pool = 1) {
    this.cores = cores;
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    const n = pool > 1 ? Math.min(8, Math.floor(pool)) : 0;
    const mk = (id, main) => ({ id, main, spawned: main, ready: false, cur: null, mpv: 0, elo: 0, gameGen: -1, fails: 0, off: false });
    this.main = mk(-1, true);
    this.workers = Array.from({ length: n }, (_, id) => mk(id, false));
    // Основной движок запускается сразу; пул — лениво, только при старте разбора (экономит ~2 ГБ RAM в простое).
    this.#spawn(this.main);
  }
  #spawn(w) {
    w.spawned = true;
    if (w.main) { host.send('engine'); host.send('uci uci'); } else { host.send('enginew ' + w.id); host.send('uciw ' + w.id + ' uci'); }
  }
  #clearIdle() { if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; } }
  #scheduleIdle() {
    if (this.idleTimer || this.bq.length || !this.workers.some(w => w.spawned && !w.off)) return;
    if (this.workers.some(w => w.cur)) return;
    this.idleTimer = setTimeout(() => { this.idleTimer = null; this.sleepPool(); }, this.idleMs);
  }
  // Усыпляет процессы пула после простоя; при следующем разборе они снова поднимутся сами.
  sleepPool() {
    this.#clearIdle();
    if (this.bq.length || this.workers.some(w => w.cur)) return;
    for (const w of this.workers) {
      if (!w.spawned) continue;
      host.send('stopw ' + w.id);
      w.spawned = false; w.ready = false; w.mpv = 0; w.elo = 0; w.gameGen = -1; w.fails = 0;
    }
  }
  #send(w, cmd) { host.send(w.main ? 'uci ' + cmd : `uciw ${w.id} ${cmd}`); }
  newGame() { this.gameGen++; }
  #died(w, msg) {
    if (!w || (!w.main && !w.spawned)) return;
    w.ready = false; w.mpv = 0; w.elo = 0; w.gameGen = -1;
    if (w.cur) { const j = w.cur; w.cur = null; if (!j.dead) this.#queue(j).unshift(j); }
    if (++w.fails > 3) {
      if (w.main) { this.onError(msg); return; }
      // Процесс пула не поднимается: разбор продолжит основной движок.
      w.off = true; w.spawned = false;
      if (this.workers.every(x => x.off)) { this.q.push(...this.bq); this.bq = []; }
      this.#pump();
      return;
    }
    this.#pump();
    setTimeout(() => { if ((this.main === w || this.workers[w.id] === w) && w.spawned) this.#spawn(w); }, 300);
  }
  #queue(j) { return j.batch && this.workers.some(w => !w.off) ? this.bq : this.q; }
  // pos — хвост команды position. Живой анализ (live) идёт вперёд очереди и вытесняет предыдущий живой.
  // batch — позиция разбора партии; lane — номер куска (позиции одного куска идут в один процесс);
  // fresh — начать кусок с чистого хеша.
  search({ pos, turn, movetime, depth, nodes, multipv = 3, elo = 0, live = false, newGame = false, batch = false, lane = null, fresh = false, onInfo }) {
    if (newGame) this.gameGen++;
    const job = { pos, turn, movetime, depth, nodes, multipv, elo, live, batch, lane, fresh, onInfo, lines: [] };
    const promise = new Promise(r => { job.done = r; });
    const q = this.#queue(job);
    if (batch && q === this.bq) this.#clearIdle();
    if (live) { this.cancelLive(); q.unshift(job); } else q.push(job);
    this.#pump();
    return { promise, cancel: () => this.#cancel(job) };
  }
  cancelLive() {
    for (const j of this.q.filter(j => j.live)) this.#cancel(j);
    if (this.main?.cur?.live) this.#cancel(this.main.cur);
  }
  #cancel(job) {
    if (job.dead) return;
    job.dead = true;
    const w = [this.main, ...this.workers].find(x => x?.cur === job);
    if (w) this.#send(w, 'stop');
    else { this.q = this.q.filter(j => j !== job); this.bq = this.bq.filter(j => j !== job); }
    job.done(null);
  }
  #pump() {
    const alive = this.workers.filter(w => !w.off);
    if (this.bq.length && alive.length) {
      this.#clearIdle();
      for (const w of alive) if (!w.spawned) this.#spawn(w);
    }
    for (const w of [this.main, ...this.workers]) {
      if (!w || !w.ready || w.cur || w.off) continue;
      const q = w.main ? this.q : this.bq;
      // Позиция куска идёт только в «свой» процесс; без куска — в любой свободный.
      const k = w.main ? (q.length ? 0 : -1) : q.findIndex(j => j.lane == null || alive[j.lane % alive.length] === w);
      if (k < 0) continue;
      const j = w.cur = q.splice(k, 1)[0];
      if (!w.main) { if (j.fresh) this.#send(w, 'ucinewgame'); }
      else if (w.gameGen !== this.gameGen) { w.gameGen = this.gameGen; this.#send(w, 'ucinewgame'); }
      const wantElo = j.elo || 0;
      if (wantElo !== w.elo) {
        w.elo = wantElo;
        for (const c of engineStrengthCommands(wantElo)) this.#send(w, c);
      }
      if (j.multipv !== w.mpv) { w.mpv = j.multipv; this.#send(w, 'setoption name MultiPV value ' + j.multipv); }
      this.#send(w, 'position ' + j.pos);
      // Пул: глубина и потолок по узлам (одинаково на любом процессоре). Основной: глубина и потолок по времени.
      const lim = !w.main && j.nodes ? ' nodes ' + j.nodes : j.movetime ? ' movetime ' + j.movetime : '';
      this.#send(w, 'go' + (j.depth ? ' depth ' + j.depth : '') + lim);
    }
    if (!this.bq.length && !this.workers.some(w => w.cur)) this.#scheduleIdle();
  }
  #line(w, l) {
    if (!w) return;
    if (l === 'uciok') {
      const pooled = this.workers.length > 0;
      if (w.main) {
        this.#send(w, `setoption name Threads value ${Math.max(1, this.cores - 2)}`);
        this.#send(w, `setoption name Hash value ${pooled ? 256 : 512}`);
      } else {
        this.#send(w, 'setoption name Threads value 1');
        this.#send(w, 'setoption name Hash value 32');
      }
      this.#send(w, 'isready');
    } else if (l === 'readyok') { w.ready = true; this.#pump(); }
    else if (l.startsWith('info ')) {
      const j = w.cur, m = j && !j.dead && INFO.exec(l);
      if (!m) return;
      const s = j.turn === 'w' ? 1 : -1, v = +m[4] * s;
      j.lines[m[2] - 1] = { ...(m[3] === 'cp' ? { cp: v } : { mate: v }), depth: +m[1], pv: m[5].trim().split(' ') };
      j.onInfo?.(j.lines.filter(Boolean));
    } else if (l.startsWith('bestmove')) {
      const j = w.cur; w.cur = null; w.fails = 0;
      if (j && !j.dead) {
        // При остановке по времени запасная строка может остаться с прошлой глубины и обогнать предыдущую: такую не берём.
        const val = l => (l.mate != null ? (l.mate > 0 ? 1e5 : -1e5) - l.mate : l.cp) * (j.turn === "w" ? 1 : -1), ok = [];
        for (const l of j.lines.filter(Boolean)) if (!ok.length || val(l) <= val(ok.at(-1))) ok.push(l);
        // Ход, который движок действительно выбрал. При ограничении силы (UCI_Elo, Skill Level) ослаблен
        // только он, а строки info остаются полной силы.
        ok.best = /^bestmove (\S+)/.exec(l)?.[1];
        j.done(ok);
      }
      this.#pump();
    }
  }
}
