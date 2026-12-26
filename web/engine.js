// Связь с оболочкой и очередь запросов к Stockfish (UCI). Вне WebView2 оболочку заменяет webhost.js.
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

export class Engine {
  constructor(onError) {
    this.q = []; this.workers = []; this.pool = 1; this.gameGen = 0; this.onError = onError;
    host.on('uci', l => this.#line(this.workers[0], l));
    host.on('exit', () => this.#died(this.workers[0], 'процесс движка завершился'));
    host.on('enginefail', m => this.#died(this.workers[0], m));
    host.on('uciw', s => {
      const i = s.indexOf(' ');
      if (i > 0) this.#line(this.workers[+s.slice(0, i)], s.slice(i + 1));
    });
    host.on('exitw', s => {
      const i = s.indexOf(' '), id = i < 0 ? +s : +s.slice(0, i);
      this.#died(this.workers[id], (i < 0 ? '' : s.slice(i + 1)) || 'процесс движка завершился');
    });
    host.on('enginefailw', s => {
      const i = s.indexOf(' '), id = i < 0 ? +s : +s.slice(0, i);
      this.#died(this.workers[id], i < 0 ? 'ошибка запуска движка' : s.slice(i + 1));
    });
  }
  start(cores, pool = 1) {
    this.cores = cores;
    this.pool = Math.max(1, Math.min(8, Math.floor(pool || 1)));
    this.gameGen = 0;
    this.workers = Array.from({ length: this.pool }, (_, id) => ({ id, ready: false, cur: null, mpv: 0, elo: 0, gameGen: 0, fails: 0 }));
    for (const w of this.workers) this.#spawn(w);
  }
  #spawn(w) {
    if (this.pool > 1) { host.send('enginew ' + w.id); host.send('uciw ' + w.id + ' uci'); }
    else { host.send('engine'); host.send('uci uci'); }
  }
  #send(w, cmd) {
    host.send(this.pool > 1 ? `uciw ${w.id} ${cmd}` : 'uci ' + cmd);
  }
  newGame() { this.gameGen++; }
  #died(w, msg) {
    if (!w) return;
    w.ready = false; w.mpv = 0; w.elo = 0; w.gameGen = -1;
    if (w.cur) {
      const j = w.cur; w.cur = null;
      if (!j.dead) this.q.unshift(j);
    }
    if (++w.fails > 3) {
      if (this.workers.every(x => x.fails > 3)) this.onError(msg);
      else this.#pump();
      return;
    }
    this.#pump();
    setTimeout(() => { if (this.workers[w.id] === w) this.#spawn(w); }, 300);
  }
  // pos — хвост команды position. Живой анализ (live) идёт вперёд очереди и вытесняет предыдущий живой.
  search({ pos, turn, movetime, depth, multipv = 3, elo = 0, live = false, newGame = false, onInfo }) {
    if (newGame) this.gameGen++;
    const job = { pos, turn, movetime, depth, multipv, elo, live, onInfo, lines: [] };
    const promise = new Promise(r => { job.done = r; });
    if (live) { this.cancelLive(); this.q.unshift(job); } else this.q.push(job);
    this.#pump();
    return { promise, cancel: () => this.#cancel(job) };
  }
  cancelLive() {
    for (const j of this.q.filter(j => j.live)) this.#cancel(j);
    for (const w of this.workers) if (w.cur?.live) this.#cancel(w.cur);
  }
  #cancel(job) {
    if (job.dead) return;
    job.dead = true;
    const w = this.workers.find(x => x.cur === job);
    if (w) this.#send(w, 'stop');
    else this.q = this.q.filter(j => j !== job);
    job.done(null);
  }
  #pump() {
    for (const w of this.workers) {
      if (!w.ready || w.cur || !this.q.length) continue;
      const j = w.cur = this.q.shift();
      if (w.gameGen !== this.gameGen) { w.gameGen = this.gameGen; this.#send(w, 'ucinewgame'); }
      const wantElo = j.elo || 0;
      if (wantElo !== w.elo) {
        w.elo = wantElo;
        for (const c of engineStrengthCommands(wantElo)) this.#send(w, c);
      }
      if (j.multipv !== w.mpv) { w.mpv = j.multipv; this.#send(w, 'setoption name MultiPV value ' + j.multipv); }
      this.#send(w, 'position ' + j.pos);
      this.#send(w, 'go' + (j.depth ? ' depth ' + j.depth : '') + (j.movetime ? ' movetime ' + j.movetime : ''));
    }
  }
  #line(w, l) {
    if (!w) return;
    if (l === 'uciok') {
      if (this.pool > 1) {
        this.#send(w, 'setoption name Threads value 1');
        this.#send(w, 'setoption name Hash value 64');
      } else {
        this.#send(w, `setoption name Threads value ${Math.max(1, this.cores - 2)}`);
        this.#send(w, 'setoption name Hash value 512');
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
