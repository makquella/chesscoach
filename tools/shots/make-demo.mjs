// Демо-партии для скриншотов README: Stockfish играет сам с собой «по-человечески» (иногда второй или третий ход, иногда зевок).
// Ники выдуманные, чужих партий здесь нет. Запуск один раз: CC_SF=путь/к/stockfish node tools/shots/make-demo.mjs
// Потом эталонные оценки: CC_SF=... node tools/bench/build-ref.mjs --pgn tools/shots/demo.pgn --out tools/shots/demo-ref.json --depth 16
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Chess } from '../../web/lib/chess.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const N = +(process.argv[2] || 36);
const RIVALS = ['rook_lift', 'fianchetto42', 'zugzwang_k', 'pawn_storm', 'quiet_bishop', 'endgame_owl', 'gambit_fox', 'open_file', 'castle_late', 'hanging_knight'];
let seed = 20261228;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

const sf = spawn(process.env.CC_SF || 'stockfish', [], { stdio: ['pipe', 'pipe', 'ignore'] });
let buf = '', wait = null, lines = [];
sf.stdout.on('data', c => {
  buf += c; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    const m = /multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/.exec(l);
    if (m) lines[+m[1] - 1] = { k: m[2], v: +m[3], mv: m[4] };
    if ((l.startsWith('bestmove') || l === 'readyok' || l === 'uciok') && wait) { const w = wait; wait = null; w(l); }
  }
});
const cmd = (s, until) => new Promise(r => { wait = r; sf.stdin.write(s + '\n'); if (!until) { wait = null; r(); } });
await cmd('uci', true); await cmd('setoption name MultiPV value 4'); await cmd('setoption name Threads value 4'); await cmd('isready', true);

const pad = n => String(n).padStart(2, '0');
const fmt = s => `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(Math.floor(s % 60))}${s % 1 ? '.' + Math.round((s % 1) * 10) : ''}`;
let out = '';
for (let gi = 0; gi < N; gi++) {
  const ch = new Chess(), heroW = gi % 2 === 0, rival = RIVALS[gi % RIVALS.length];
  const clk = { w: 600, b: 600 }, clocks = [];
  let result = '*', term = '';
  await cmd('ucinewgame');
  while (!ch.isGameOver() && ch.history().length < 140) {
    lines = [];
    await cmd(`position startpos moves ${ch.history({ verbose: true }).map(m => m.lan).join(' ')}`);
    await cmd('go depth 9', true);
    const ok = lines.filter(Boolean), side = ch.turn();
    const top = ok[0];
    // Явный перевес и долгая партия: проигравший сдаётся.
    if (top && ch.history().length > 30 && ((top.k === 'cp' && top.v < -700) || (top.k === 'mate' && top.v < 0))) { result = side === 'w' ? '0-1' : '1-0'; term = 'resign'; break; }
    const r = rnd(), n = ch.history().length;
    let mv = top.mv;
    if (n > 8 && r < .05) { const ms = ch.moves({ verbose: true }); mv = ms[Math.floor(rnd() * ms.length)].lan; } // зевок
    else if (r < .35 && ok.length > 1) mv = ok[1 + Math.floor(rnd() * (ok.length - 1))].mv;
    ch.move({ from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] });
    const think = n < 12 ? 1 + rnd() * 4 : 3 + rnd() * (rnd() < .1 ? 60 : 18);
    clk[side] = Math.max(0.5, clk[side] - think); clocks.push(Math.round(clk[side] * 10) / 10);
  }
  if (result === '*') {
    if (ch.isCheckmate()) { result = ch.turn() === 'w' ? '0-1' : '1-0'; term = 'mate'; }
    else if (ch.isGameOver() || ch.history().length >= 140) { result = '1/2-1/2'; term = 'draw'; }
  }
  const d = new Date(Date.UTC(2026, 11, 28) - gi * 0.7 * 864e5), day = `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
  const hr = 1380 + Math.round(rnd() * 120), rr = hr - 80 + Math.round(rnd() * 160);
  const [W, B, WE, BE] = heroW ? ['demo_player', rival, hr, rr] : [rival, 'demo_player', rr, hr];
  const hist = ch.history();
  let mvtxt = '';
  hist.forEach((s, i) => { mvtxt += (i % 2 === 0 ? `${i / 2 + 1}. ` : `${(i - 1) / 2 + 1}... `) + `${s} {[%clk ${fmt(clocks[i])}]} `; });
  out += `[Event "Demo"]\n[Site "ChessCoach demo"]\n[Date "${day}"]\n[Round "${gi + 1}"]\n[White "${W}"]\n[Black "${B}"]\n[Result "${result}"]\n[WhiteElo "${WE}"]\n[BlackElo "${BE}"]\n[TimeControl "600"]\n[UTCDate "${day}"]\n[UTCTime "${pad(10 + gi % 12)}:${pad(gi * 7 % 60)}:00"]\n\n${mvtxt}${result}\n\n`;
  process.stdout.write(`${gi + 1}/${N} ${result} ${hist.length} ${term}\n`);
}
fs.writeFileSync(path.join(DIR, 'demo.pgn'), out);
sf.stdin.write('quit\n');
