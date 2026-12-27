// Стенд замеров десктопной версии ChessCoach (Windows).
// Меряет:
//   1. Время разбора 1 партии и пачки из 10 (normal и fast).
//   2. Совпадение классов ходов с эталоном depth 24 (tools/bench/ref.json) и найденные mistake/blunder/miss.
//   3. Время Maia (lc0.exe) на партию.
//   4. RAM ChessCoach.exe в простое, время старта после обновления и число зомби-процессов после Force-kill.
// Запуск:
//   node tools/bench/bench.mjs [--presets normal,fast] [--games 20] [--runs 2] [--mpv 2] [--no-steal] [--pool N]
//                              [--skip-exe] [--skip-maia] [--json out.json]
// Пути к движкам можно задать через CC_SF и CC_LC0 (например, чтобы гонять стенд не на Windows).
// Разбор идёт тем же кодом, что в программе (web/analysis.js), поэтому стенд не расходится с ней.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Chess } from '../../web/lib/chess.js';
import * as C from '../../web/core.js';
import { PRESETS, planWork, fillOnly, refineTargets, runLanes } from '../../web/analysis.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..', '..');
const SF_EXE = process.env.CC_SF || path.join(ROOT, 'vendor', 'stockfish.exe');
const LC0_EXE = process.env.CC_LC0 || path.join(ROOT, 'vendor', 'lc0', 'lc0.exe');
const MAIA_DIR = path.join(ROOT, 'vendor', 'maia');
const DIST_EXE = path.join(ROOT, 'dist', 'ChessCoach.exe');
const GAMES_PGN = path.join(DIR, 'games.pgn');
const REF_JSON = path.join(DIR, 'ref.json');
const BOOK_JSON = path.join(ROOT, 'web', 'book.json');

const ARGS = process.argv.slice(2);
const opt = (name, def) => ARGS.includes(name) ? ARGS[ARGS.indexOf(name) + 1] : def;
// По умолчанию — настройки пресета, как в программе; --mpv и --no-steal/--steal их переопределяют.
const STEAL = ARGS.includes('--no-steal') ? false : ARGS.includes('--steal') ? true : null;
const MPV = ARGS.includes('--mpv') ? +opt('--mpv') : null;
// --no-refine: без пересчёта ключевых моментов (для A/B).
const NO_REFINE = ARGS.includes('--no-refine');
// --refine depth,nodes,limit: другие настройки пересчёта ключевых моментов для пресетов с wide (A/B).
const REFINE_OPT = ARGS.includes('--refine') ? (([depth, nodes, limit]) => ({ depth: +depth, nodes: +nodes, limit: +limit }))(opt('--refine').split(',')) : null;
const RUNS = Math.max(1, +opt('--runs', 2));
const GAMES = +opt('--games', 0);
const PRESET_LIST = opt('--presets', 'normal,fast').split(',');
const SKIP_EXE = ARGS.includes('--skip-exe') || process.platform !== 'win32';
const SKIP_MAIA = ARGS.includes('--skip-maia') || !fs.existsSync(LC0_EXE) || (process.platform !== 'win32' && !process.env.CC_LC0);
const JSON_OUT = opt('--json', null);
const SERIOUS = new Set(['mistake', 'blunder', 'miss']);

// Имитируем хост WebView2 в Node, чтобы гонять настоящий web/engine.js и web/maia.js.
const subs = [];
const hostProcs = new Map();
const poolCount = +opt('--pool', Math.min(8, Math.max(1, os.cpus().length - 2)));
const emit = s => { for (const f of subs) f({ data: s }); };

function shouldForwardUci(line) {
  if (!line.startsWith('info ')) return true;
  if (!line.includes(' pv ')) return false;
  if (line.includes(' lowerbound ') || line.includes(' upperbound ')) return false;
  return true;
}

function startProc(tag, exe, args, prefix, exitTag, filterUci) {
  stopProc(tag);
  const p = spawn(exe, args, { cwd: path.dirname(exe), stdio: ['pipe', 'pipe', 'ignore'] });
  hostProcs.set(tag, p);
  let buf = '';
  p.stdout.on('data', chunk => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, '');
      buf = buf.slice(nl + 1);
      if (filterUci ? shouldForwardUci(line) : !line.includes(' currmove ')) {
        emit(prefix + line);
      }
    }
  });
  p.on('exit', () => {
    if (hostProcs.get(tag) === p) { hostProcs.delete(tag); emit(exitTag); }
  });
}

function stopProc(tag) {
  const p = hostProcs.get(tag);
  if (!p) return;
  hostProcs.delete(tag);
  try { p.stdin.write('quit\n'); p.stdin.end(); } catch { /* ignore */ }
  setTimeout(() => { try { if (!p.killed) p.kill(); } catch { /* ignore */ } }, 150).unref?.();
}

function writeProc(tag, line) {
  const p = hostProcs.get(tag);
  if (!p || p.killed) return;
  try { p.stdin.write(line + '\n'); } catch { /* ignore */ }
}

const wv = {
  addEventListener: (t, f) => { if (t === 'message') subs.push(f); },
  postMessage: m => {
    const sp = m.indexOf(' ');
    const cmd = sp < 0 ? m : m.slice(0, sp);
    const arg = sp < 0 ? '' : m.slice(sp + 1);
    if (cmd === 'engine') startProc('sf', SF_EXE, [], 'uci ', 'exit', true);
    else if (cmd === 'uci') writeProc('sf', arg);
    else if (cmd === 'enginew') startProc('sf' + arg.trim(), SF_EXE, [], 'uciw ' + arg.trim() + ' ', 'exitw ' + arg.trim(), true);
    else if (cmd === 'uciw') { const j = arg.indexOf(' '); writeProc('sf' + arg.slice(0, j), arg.slice(j + 1)); }
    else if (cmd === 'stopw') stopProc('sf' + arg.trim());
    else if (cmd === 'maia') {
      const [bk, lv] = arg.split(' ');
      const weights = path.join(MAIA_DIR, `maia-${lv}.pb.gz`);
      startProc('maia', LC0_EXE, [
        '--backend=' + (bk === 'gpu' ? 'onnx-dml' : 'onnx-cpu'),
        '--verbose-move-stats',
        '--policy-softmax-temp=1.0',
        `--weights=${weights}`,
      ], 'maiauci ', 'maiaexit', false);
    } else if (cmd === 'maianet') writeProc('maia', 'setoption name WeightsFile value ' + path.join(MAIA_DIR, `maia-${arg.trim()}.pb.gz`));
    else if (cmd === 'maiauci') writeProc('maia', arg);
  },
};

globalThis.window = { chrome: { webview: wv } };
const { Engine } = await import('../../web/engine.js');
const M = await import('../../web/maia.js');

const book = JSON.parse(fs.readFileSync(BOOK_JSON, 'utf8'));
const allGames = C.splitPgn(fs.readFileSync(GAMES_PGN, 'utf8')).map(C.parseGame);
const ref = JSON.parse(fs.readFileSync(REF_JSON, 'utf8'));
const refMap = new Map(ref.games.map(g => [g.id, g]));

async function analyseOne(engine, g, presetKey) {
  const pr = PRESETS[presetKey];
  const mpv = MPV ?? pr.mpv;
  const { mvs, ev, work, only } = planWork(g, book, pr, { mpv });
  engine.newGame();
  const runItem = async (item, lane = null, fresh = true) => {
    const res = await engine.search({
      pos: item.pos, turn: item.turn, depth: item.depth, movetime: item.mt,
      nodes: item.nodes, multipv: item.mpv, batch: true, lane, fresh,
    }).promise;
    if (!res?.length) throw new Error('empty engine result');
    const { pv: _p, depth: _d, ...score } = res[0];
    ev[item.i] = { ...score, lines: res, only: item.only };
  };
  await runLanes(work, engine.pool, runItem, { steal: STEAL ?? pr.steal });
  const rest = fillOnly(g, pr, mvs, ev, only);
  if (engine.pool > 1) await Promise.all(rest.map(item => runItem(item)));
  else for (const item of rest) await runItem(item);

  // Как в web/app.js: после основного прохода ключевые моменты пересчитываются глубже (refine пресета).
  const rf = NO_REFINE ? null : pr.refine && REFINE_OPT && pr.refine.wide ? { ...pr.refine, ...REFINE_OPT } : pr.refine;
  if (rf) {
    const todo = refineTargets(C.finish(g, ev, book).notes, ev, rf);
    const runRef = async i => {
      const pos = `fen ${g.start}` + (i ? ' moves ' + g.moves.slice(0, i).join(' ') : '');
      const turn = i ? mvs[i - 1].after.split(' ')[1] : g.start.split(' ')[1];
      const res = await engine.search({
        pos, turn, depth: rf.depth, movetime: rf.ms, nodes: rf.nodes, multipv: mpv, batch: true, fresh: true,
      }).promise;
      if (res?.length) {
        const b = res[0];
        ev[i] = { ...(b.mate != null ? { mate: b.mate } : { cp: b.cp }), lines: res, only: ev[i].only };
      }
    };
    if (engine.pool > 1) await Promise.all(todo.map(runRef));
    else for (const i of todo) await runRef(i);
  }

  return C.finish(g, ev, book);
}

function compareQuality(results) {
  let totalMoves = 0, exact = 0, refSer = 0, predSer = 0, tp = 0, accDiffSum = 0, accCnt = 0;
  for (const { id, an } of results) {
    const rg = refMap.get(id);
    if (!rg) continue;
    for (let i = 0; i < rg.notes.length; i++) {
      const rc = rg.notes[i].cls, pc = an.notes[i].cls;
      totalMoves++;
      if (rc === pc) exact++;
      const rs = SERIOUS.has(rc), ps = SERIOUS.has(pc);
      if (rs) refSer++;
      if (ps) predSer++;
      if (rs && ps) tp++;
    }
    for (const c of ['w', 'b']) {
      if (rg.acc[c] != null && an.acc[c] != null) {
        accDiffSum += Math.abs(rg.acc[c] - an.acc[c]);
        accCnt++;
      }
    }
  }
  const recall = refSer ? tp / refSer : 1;
  const prec = predSer ? tp / predSer : 1;
  const f1 = (recall + prec) ? 2 * recall * prec / (recall + prec) : 0;
  return {
    totalMoves,
    exactPct: +(100 * exact / Math.max(1, totalMoves)).toFixed(1),
    refSer, predSer, tp,
    recallPct: +(100 * recall).toFixed(1),
    precPct: +(100 * prec).toFixed(1),
    f1Pct: +(100 * f1).toFixed(1),
    accMae: +(accDiffSum / Math.max(1, accCnt)).toFixed(2),
  };
}

function runExeMetrics() {
  if (!fs.existsSync(DIST_EXE)) {
    console.log('dist/ChessCoach.exe not found, building...');
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'build.ps1')], { stdio: 'inherit' });
  }
  const ps = `
$ErrorActionPreference = 'Stop'
$exe = '${DIST_EXE.replace(/'/g, "''")}'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('cc-bench-' + [guid]::NewGuid().ToString('N').Substring(0,8))
New-Item -ItemType Directory -Force (Join-Path $tmp 'games') | Out-Null
# Создаём 50 синтетических файлов games/*.json для замера hello-загрузки
$dummy = '{"ev":[{"cp":20}],"notes":[{"cls":"good","loss":0}],"acc":{"w":80,"b":80},"v":4}'
for ($i = 0; $i -lt 50; $i++) { [IO.File]::WriteAllText((Join-Path $tmp "games\\g$i.json"), $dummy) }
$meta = '{"games":[],"nicks":[],"preset":"normal","srs":{}}'
[IO.File]::WriteAllText((Join-Path $tmp 'data.json'), $meta)

$sw = [Diagnostics.Stopwatch]::StartNew()
$proc = Start-Process -FilePath $exe -ArgumentList "--data \`"$tmp\`"" -PassThru
$winMs = -1
$webviewMs = -1
$wvDir = Join-Path $tmp 'webview'
while ($sw.ElapsedMilliseconds -lt 25000) {
  $proc.Refresh()
  if ($proc.HasExited) { break }
  if ($winMs -lt 0 -and $proc.MainWindowHandle -ne [IntPtr]::Zero) { $winMs = $sw.ElapsedMilliseconds }
  if ($webviewMs -lt 0 -and (Test-Path $wvDir)) { $webviewMs = $sw.ElapsedMilliseconds }
  if ($winMs -ge 0 -and $webviewMs -ge 0) { break }
  Start-Sleep -Milliseconds 30
}
Start-Sleep -Seconds 6

$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, WorkingSetSize, ExecutablePath
$byParent = @{}
foreach ($p in $all) {
  $k = [int]$p.ParentProcessId
  if (-not $byParent.ContainsKey($k)) { $byParent[$k] = @() }
  $byParent[$k] += $p
}
$tree = @()
$queue = [Collections.Queue]::new()
$queue.Enqueue([int]$proc.Id)
$seen = [Collections.Generic.HashSet[int]]::new()
while ($queue.Count -gt 0) {
  $id = [int]$queue.Dequeue()
  if (-not $seen.Add($id)) { continue }
  $row = $all | Where-Object { [int]$_.ProcessId -eq $id }
  if ($row) { $tree += $row }
  if ($byParent.ContainsKey($id)) {
    foreach ($ch in $byParent[$id]) { $queue.Enqueue([int]$ch.ProcessId) }
  }
}
$totalRam = ($tree | Measure-Object -Property WorkingSetSize -Sum).Sum
$sfCount = @($tree | Where-Object { $_.Name -like 'stockfish*' }).Count
$lc0Count = @($tree | Where-Object { $_.Name -like 'lc0*' }).Count
$wvRam = ($tree | Where-Object { $_.Name -like 'msedgewebview2*' } | Measure-Object -Property WorkingSetSize -Sum).Sum
$hostRam = ($tree | Where-Object { [int]$_.ProcessId -eq [int]$proc.Id } | Measure-Object -Property WorkingSetSize -Sum).Sum

Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 1500
$binDir = (Join-Path $tmp 'bin').ToLowerInvariant()
$orphans = Get-CimInstance Win32_Process | Where-Object {
  ($_.Name -like 'stockfish*' -or $_.Name -like 'lc0*') -and $_.ExecutablePath -and $_.ExecutablePath.ToLowerInvariant().StartsWith($binDir)
}
$orphanCount = @($orphans).Count
foreach ($o in $orphans) { Stop-Process -Id $o.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 400
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue

@{
  windowMs = $winMs
  webviewMs = $webviewMs
  idleRamMb = [math]::Round($totalRam / 1MB, 1)
  hostRamMb = [math]::Round($hostRam / 1MB, 1)
  webviewRamMb = [math]::Round($wvRam / 1MB, 1)
  sfProcsIdle = $sfCount
  lc0ProcsIdle = $lc0Count
  orphansAfterKill = $orphanCount
} | ConvertTo-Json -Compress
`;
  const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { encoding: 'utf8' }).trim();
  return JSON.parse(out.split(/\r?\n/).at(-1));
}

async function runMaiaBench(gamesWithAn) {
  M.maia.use('gpu');
  M.maia.clearCache?.();
  const hasSkip = typeof M.skipMaia === 'function';
  const useCache = typeof M.maia.clearCache === 'function';
  let calls = 0, skipped = 0;

  const runFor = async g => {
    const mvs = C.replay(g);
    const lv = {
      w: M.nearest(M.adjustRating(+g.we || 1500, true)),
      b: M.nearest(M.adjustRating(+g.be || 1500, true)),
    };
    const t0 = Date.now();
    // Сначала все ходы белых, потом чёрных — как human() в web/app.js: сеть Maia меняется дважды за партию, а не на каждом ходу.
    for (const c of ['w', 'b']) for (let i = 0; i < mvs.length; i++) {
      if (mvs[i].color !== c) continue;
      if (hasSkip && M.skipMaia(g.an.notes[i])) { skipped++; continue; }
      const pos = `fen ${g.start}` + (i ? ' moves ' + g.moves.slice(0, i).join(' ') : '');
      const res = await M.maia.policy(lv[c], pos, C.epd(mvs[i].before));
      if (!res) return null;
      calls++;
    }
    return Date.now() - t0;
  };

  // Прогрев lc0.exe на 1 позиции, чтобы не мешать время запуска процессу с временем партии.
  const warm = await M.maia.policy(1500, 'startpos', C.epd('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'));
  if (!warm) return { error: M.maia.dead || 'Maia недоступна' };
  const s0 = M.maia.stats ? { ...M.maia.stats } : null;
  calls = 0; skipped = 0;

  const tBatch = Date.now();
  const times = [];
  for (const g of gamesWithAn.slice(0, 5)) {
    const dt = await runFor(g);
    if (dt == null) return { error: M.maia.dead || 'Maia завершилась' };
    times.push(dt);
  }
  const totalMs = Date.now() - tBatch;
  const s1 = M.maia.stats ? { ...M.maia.stats } : null;
  const hits = (useCache && s0 && s1) ? s1.hits - s0.hits : 0;
  return {
    games: times.length,
    avgGameSec: +(totalMs / times.length / 1000).toFixed(2),
    firstGameSec: +(times[0] / 1000).toFixed(2),
    totalSec: +(totalMs / 1000).toFixed(2),
    calls,
    skipped,
    cacheHits: hits,
    backend: M.maia.backend,
  };
}

// ---------- запуск ----------
const batch = GAMES ? allGames.slice(0, GAMES) : allGames;
const singleGame = batch[0];
const engine = new Engine(err => console.error('engine err:', err));
engine.start(os.cpus().length, poolCount);
// Первый разбор поднимает пул; прогрев на короткой позиции, чтобы старт процессов не попал в замер.
await engine.search({ pos: 'startpos', turn: 'w', depth: 8, nodes: 20000, multipv: 1, batch: true }).promise;

console.log(`ChessCoach Desktop Bench | CPU: ${os.cpus()[0]?.model.trim()} (${os.cpus().length} логических) | pool=${engine.pool} | MultiPV=${MPV ?? 'по пресету'} | steal=${STEAL ?? 'по пресету'} | партий=${batch.length} | прогонов=${RUNS}`);
const results = {
  cpu: os.cpus()[0]?.model.trim(),
  logicalCores: os.cpus().length,
  pool: engine.pool,
  multipv: MPV,
  steal: STEAL,
  games: batch.length,
  runs: RUNS,
  single: {},
  batch: {},
  quality: {},
  maia: null,
  exe: null,
};

const sampleAn = [];
const plies = batch.reduce((s, g) => s + g.moves.length, 0);
for (let r = 0; r < RUNS; r++) {
  // Порядок пресетов чередуется от прогона к прогону: нагрев процессора не должен вредить одному из них.
  for (const preset of r % 2 ? [...PRESET_LIST].reverse() : PRESET_LIST) {
    const t1 = Date.now();
    await analyseOne(engine, singleGame, preset);
    (results.single[preset] ??= []).push(+((Date.now() - t1) / 1000).toFixed(2));

    const t = Date.now();
    const ans = [];
    for (const g of batch) {
      const an = await analyseOne(engine, g, preset);
      ans.push({ id: g.id, an });
      if (r === 0 && preset === 'normal' && sampleAn.length < 5) sampleAn.push({ ...g, an });
    }
    (results.batch[preset] ??= []).push(+((Date.now() - t) / 1000).toFixed(2));
    (results.quality[preset] ??= []).push(compareQuality(ans));
    console.log(`  прогон ${r + 1}, ${preset}: ${results.batch[preset].at(-1)} с, совпадение ${results.quality[preset].at(-1).exactPct}%`);
  }
}
const mean = a => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);

// Гасим Stockfish до запуска Maia и замеров exe.
stopProc('sf');
for (let i = 0; i < poolCount; i++) stopProc('sf' + i);
await new Promise(r => setTimeout(r, 400));

if (!SKIP_MAIA) {
  results.maia = await runMaiaBench(sampleAn);
  stopProc('maia');
  await new Promise(r => setTimeout(r, 300));
}

if (!SKIP_EXE) {
  results.exe = runExeMetrics();
}

// Печатаем Markdown-таблицы
console.log(`\n### Скорость и качество Stockfish (${batch.length} партий, ${plies} полуходов, против эталона depth 24)\n`);
console.log('| Пресет | 1 партия, с | Все партии, с (по прогонам) | Среднее, с/партию | Совпадение классов | Serious Recall | Serious Prec | Serious F1 | Найдено / Эталон | MAE точности |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const p of PRESET_LIST) {
  const s = results.single[p], b = results.batch[p], q = results.quality[p][0];
  const same = results.quality[p].every(x => x.exactPct === q.exactPct && x.tp === q.tp) ? '' : ' (прогоны разошлись)';
  console.log(`| \`${p}\` | ${mean(s)} | ${b.join(' / ')} | ${(mean(b) / batch.length).toFixed(2)} | ${q.exactPct}%${same} | ${q.recallPct}% | ${q.precPct}% | ${q.f1Pct}% | ${q.tp}/${q.refSer} (предск. ${q.predSer}) | ${q.accMae} |`);
}

if (results.maia) {
  console.log('\n### Maia (`lc0.exe`)\n');
  if (results.maia.error) console.log(`Ошибка: ${results.maia.error}`);
  else {
    const m = results.maia;
    console.log('| Бэкенд | Партий | 1 партия, с | Среднее, с/партию | Всего (5 п.), с | Вызовов | Пропущено book/forced | Кэш-хиты |');
    console.log('|---|---:|---:|---:|---:|---:|---:|---:|');
    console.log(`| \`${m.backend}\` | ${m.games} | ${m.firstGameSec} | ${m.avgGameSec} | ${m.totalSec} | ${m.calls} | ${m.skipped} | ${m.cacheHits} |`);
  }
}

if (results.exe) {
  const e = results.exe;
  console.log('\n### `ChessCoach.exe` (после обновления, свежая папка + 50 `games/*.json`)\n');
  console.log('| До окна, мс | До WebView2 (распаковка), мс | RAM всего (простой), МБ | Хост, МБ | WebView2, МБ | SF в простое | Lc0 в простое | Зомби после Force-kill |');
  console.log('|---:|---:|---:|---:|---:|---:|---:|---:|');
  console.log(`| ${e.windowMs} | ${e.webviewMs} | ${e.idleRamMb} | ${e.hostRamMb} | ${e.webviewRamMb} | ${e.sfProcsIdle} | ${e.lc0ProcsIdle} | ${e.orphansAfterKill} |`);
}

if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(results, null, 2), 'utf8');
process.exit(0);
