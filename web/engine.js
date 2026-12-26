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
    this.q = []; this.cur = null; this.ready = false; this.mpv = 0; this.elo = 0; this.fails = 0; this.onError = onError;
    host.on('uci', l => this.#line(l));
    host.on('exit', () => this.#died('процесс движка завершился'));
    host.on('enginefail', m => this.#died(m));
  }
  start(cores) { this.cores = cores; host.send('engine'); host.send('uci uci'); }
  #died(msg) {
    this.ready = false; this.mpv = 0; this.elo = 0;
    if (this.cur) { this.q.unshift(this.cur); this.cur = null; }
    if (++this.fails > 3) { this.onError(msg); return; }
    setTimeout(() => this.start(this.cores), 300);
  }
  // pos — хвост команды position. Живой анализ (live) идёт вперёд очереди и вытесняет предыдущий живой.
  search({ pos, turn, movetime, depth, multipv = 3, elo = 0, live = false, newGame = false, onInfo }) {
    const job = { pos, turn, movetime, depth, multipv, elo, live, newGame, onInfo, lines: [] };
    const promise = new Promise(r => { job.done = r; });
    if (live) { this.cancelLive(); this.q.unshift(job); } else this.q.push(job);
    this.#pump();
    return { promise, cancel: () => this.#cancel(job) };
  }
  cancelLive() {
    for (const j of this.q.filter(j => j.live)) this.#cancel(j);
    if (this.cur?.live) this.#cancel(this.cur);
  }
  #cancel(job) {
    if (job.dead) return;
    job.dead = true;
    if (this.cur === job) host.send('uci stop');
    else this.q = this.q.filter(j => j !== job);
    job.done(null);
  }
  #pump() {
    if (!this.ready || this.cur || !this.q.length) return;
    const j = this.cur = this.q.shift();
    if (j.newGame) host.send('uci ucinewgame');
    const wantElo = j.elo || 0;
    if (wantElo !== this.elo) {
      this.elo = wantElo;
      for (const c of engineStrengthCommands(wantElo)) host.send('uci ' + c);
    }
    if (j.multipv !== this.mpv) { this.mpv = j.multipv; host.send('uci setoption name MultiPV value ' + j.multipv); }
    host.send('uci position ' + j.pos);
    host.send('uci go' + (j.depth ? ' depth ' + j.depth : '') + (j.movetime ? ' movetime ' + j.movetime : ''));
  }
  #line(l) {
    if (l === 'uciok') {
      host.send(`uci setoption name Threads value ${Math.max(1, this.cores - 2)}`);
      host.send('uci setoption name Hash value 512');
      host.send('uci isready');
    } else if (l === 'readyok') { this.ready = true; this.#pump(); }
    else if (l.startsWith('info ')) {
      const j = this.cur, m = j && !j.dead && INFO.exec(l);
      if (!m) return;
      const s = j.turn === 'w' ? 1 : -1, v = +m[4] * s;
      j.lines[m[2] - 1] = { ...(m[3] === 'cp' ? { cp: v } : { mate: v }), depth: +m[1], pv: m[5].trim().split(' ') };
      j.onInfo?.(j.lines.filter(Boolean));
    } else if (l.startsWith('bestmove')) {
      const j = this.cur; this.cur = null; this.fails = 0;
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
