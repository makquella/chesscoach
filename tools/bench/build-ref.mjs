// Однократный расчёт эталона на глубине 24 для 20 партий из tools/bench/games.pgn → tools/bench/ref.json.
// Запуск: node tools/bench/build-ref.mjs
// Другие партии: --pgn файл --out файл --depth N, другой движок: CC_SF=путь (так считаются демо-партии tools/shots).
// Поддерживает докачку: уже посчитанные партии пропускаются, файл обновляется после каждой партии.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Chess } from '../../web/lib/chess.js';
import * as C from '../../web/core.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..', '..');
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const SF_EXE = process.env.CC_SF || path.join(ROOT, 'vendor', 'stockfish.exe');
const GAMES_PGN = path.resolve(opt('pgn', path.join(DIR, 'games.pgn')));
const REF_JSON = path.resolve(opt('out', path.join(DIR, 'ref.json')));
const BOOK_JSON = path.join(ROOT, 'web', 'book.json');

const DEPTH = +opt('depth', 24);
const NO_NODE_CAP = process.argv.includes('--no-node-cap');
const NODES_CAP = NO_NODE_CAP ? 0 : 5000000;
const INFO_RE = /\bdepth (\d+) .*?\bmultipv (\d+) score (cp|mate) (-?\d+) (?!lowerbound|upperbound).*?\bpv (.+)$/;
const POOL = Math.min(6, Math.max(1, Math.floor(os.cpus().length / 2)));

function createWorker() {
  const proc = spawn(SF_EXE, [], { stdio: ['pipe', 'pipe', 'ignore'] });
  let cur = null, readyRes = null, buf = '';
  const send = s => proc.stdin.write(s + '\n');

  proc.stdout.on('data', chunk => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line === 'uciok') {
        send('setoption name Threads value 1');
        send('setoption name Hash value 64');
        send('isready');
      } else if (line === 'readyok') {
        if (readyRes) { readyRes(); readyRes = null; }
      } else if (line.startsWith('info ') && cur) {
        const m = INFO_RE.exec(line);
        if (!m) continue;
        const s = cur.turn === 'w' ? 1 : -1;
        const v = +m[4] * s;
        cur.lines[+m[2] - 1] = {
          ...(m[3] === 'cp' ? { cp: v } : { mate: v }),
          depth: +m[1],
          pv: m[5].trim().split(/\s+/),
        };
      } else if (line.startsWith('bestmove') && cur) {
        const done = cur.done;
        const lines = cur.lines.filter(Boolean);
        cur = null;
        done(lines);
      }
    }
  });

  const ready = new Promise(r => { readyRes = r; });
  send('uci');

  return {
    ready,
    newGame: () => send('ucinewgame'),
    setMultiPV: mpv => send('setoption name MultiPV value ' + mpv),
    search: (pos, turn, depth, nodesCap) => new Promise(done => {
      cur = { turn, lines: [], done };
      send('position ' + pos);
      send('go depth ' + depth + (nodesCap ? ' nodes ' + nodesCap : ''));
    }),
    quit: () => { try { send('quit'); } catch { /* ignore */ } },
  };
}

async function analyseGameRef(w, g, book) {
  const mvs = C.replay(g);
  const n = mvs.length;
  const ch = new Chess(g.start);
  let bookEnd = 0;
  while (bookEnd < n && book[C.epd(mvs[bookEnd].after)] !== undefined) bookEnd++;
  for (const u of g.moves) ch.move(C.uciMove(u));

  w.newGame();
  let curMpv = 0;
  const ev = new Array(n + 1);
  let donePos = 0, depthSum = 0, depthCnt = 0;
  for (let i = n; i >= 0; i--) {
    const t = C.terminal(ch);
    if (t && (i === n || (ch.isGameOver() && !ch.isThreefoldRepetition()))) {
      ev[i] = t;
    } else {
      const only = ch.moves().length === 1;
      const inBook = i < bookEnd - 1;
      const next = ev[i + 1];
      if (only && i < n && next?.cp != null) {
        ev[i] = { cp: next.cp, lines: [{ cp: next.cp, depth: next.lines?.[0]?.depth || DEPTH, pv: [mvs[i].lan, ...(next.lines?.[0]?.pv || [])] }], only: true };
      } else {
        const mpv = (only || inBook) ? 1 : 2;
        const d = (only || inBook) ? 12 : DEPTH;
        const nc = (only || inBook) ? 200000 : NODES_CAP;
        if (mpv !== curMpv) { w.setMultiPV(mpv); curMpv = mpv; }
        const pos = `fen ${g.start}` + (i ? ' moves ' + g.moves.slice(0, i).join(' ') : '');
        const lines = await w.search(pos, ch.turn(), d, nc);
        if (!lines.length) throw new Error(`empty search at ${g.id}:${i}`);
        if (!only && !inBook && lines[0].depth) { depthSum += lines[0].depth; depthCnt++; }
        const { pv: _p, depth: _d, ...score } = lines[0];
        ev[i] = { ...score, lines, only };
      }
    }
    donePos++;
    if (donePos % 15 === 0) process.stdout.write(`  .${g.white.slice(0, 6)}:${donePos}/${n + 1}\n`);
    ch.undo();
  }
  const an = C.finish(g, ev, book);
  return {
    id: g.id,
    white: g.white,
    black: g.black,
    plies: n,
    meanDepth: depthCnt ? +(depthSum / depthCnt).toFixed(2) : DEPTH,
    acc: an.acc,
    notes: an.notes.map(x => ({ cls: x.cls, loss: x.loss })),
    ev: an.ev.map(e => ({
      ...(e.wp != null ? { wp: e.wp } : e.mate != null ? { mate: e.mate } : { cp: e.cp }),
      ...(e.lines?.[0]?.pv?.[0] ? { best: e.lines[0].pv[0] } : {}),
    })),
  };
}

const book = JSON.parse(fs.readFileSync(BOOK_JSON, 'utf8'));
const games = C.splitPgn(fs.readFileSync(GAMES_PGN, 'utf8')).map(C.parseGame);
const ref = fs.existsSync(REF_JSON)
  ? JSON.parse(fs.readFileSync(REF_JSON, 'utf8'))
  : { meta: { depth: DEPTH, nodesCap: NODES_CAP, multipv: 2, games: games.length, generatedAt: null }, games: [] };
const doneMap = new Map(ref.games.map(g => [g.id, g]));
const todo = games.filter(g => !doneMap.has(g.id));

console.log(`ref: ${doneMap.size}/${games.length} done, ${todo.length} todo, pool=${POOL}, depth=${DEPTH}, nodesCap=${NODES_CAP || 'none'}, mpv=2`);
if (todo.length) {
  const tAll = Date.now();
  const workers = Array.from({ length: Math.min(POOL, todo.length) }, createWorker);
  await Promise.all(workers.map(w => w.ready));
  let idx = 0;
  await Promise.all(workers.map(async w => {
    while (idx < todo.length) {
      const g = todo[idx++];
      const t0 = Date.now();
      const res = await analyseGameRef(w, g, book);
      doneMap.set(g.id, res);
      ref.games = games.filter(x => doneMap.has(x.id)).map(x => doneMap.get(x.id));
      const avgD = ref.games.reduce((s, x) => s + (x.meanDepth || DEPTH), 0) / ref.games.length;
      ref.meta = { depth: DEPTH, nodesCap: NODES_CAP, multipv: 2, meanDepth: +avgD.toFixed(2), games: ref.games.length, generatedAt: new Date().toISOString() };
      fs.writeFileSync(REF_JSON, JSON.stringify(ref), 'utf8');
      console.log(`  [${ref.games.length}/${games.length}] ${g.white} vs ${g.black} (${g.moves.length} plies, avgD=${res.meanDepth}) — ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
  }));
  workers.forEach(w => w.quit());
  console.log(`Done in ${((Date.now() - tAll) / 1000).toFixed(1)}s → ${REF_JSON}`);
}
