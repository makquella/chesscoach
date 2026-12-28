// Плавность заставки ChessCoach.exe: запись производительности WebView2 во время запуска и разбор,
// где кадры не успели нарисоваться и что в это время делал главный поток.
// Только Windows. Нужен ChessCoach.exe и порт отладки (WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS или политика WebView2).
//   ./build.ps1; node tools/bench/splash-trace.mjs --runs 3 [--json файл]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeDb } from './startup-db.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const EXE = path.resolve(opt('exe', path.join(ROOT, 'dist', 'ChessCoach.exe'))), RUNS = +opt('runs', 3), PORT = +opt('port', 9334);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CATS = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'blink.user_timing', 'toplevel', 'v8.execute', 'cc', 'viz', 'gpu', 'benchmark', 'blink.animations', 'devtools.timeline.async'].join(',');

async function attach(proc) {
  for (const end = Date.now() + 90000; Date.now() < end;) {
    if (proc.exitCode != null) throw new Error('ChessCoach.exe закрылся сразу, код ' + proc.exitCode);
    try {
      const t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page' && t.url.startsWith('https://chesscoach.invalid/'));
      if (t) {
        const ws = new WebSocket(t.webSocketDebuggerUrl), wait = new Map(), on = {}; let id = 0;
        await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
        ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else on[m.method]?.(m.params); };
        const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
        return { send, on, close: () => ws.close() };
      }
    } catch { /* порт ещё не открыт */ }
    await sleep(30);
  }
  throw new Error('не дождался окна');
}

// Запуск exe, перезагрузка страницы с записью: так в запись попадает весь путь от пустой страницы до готового интерфейса.
async function record(dir) {
  const proc = spawn(EXE, ['--data', dir], { stdio: 'ignore' });
  const p = await attach(proc);
  await sleep(6000); // первый запуск: движок распакован, кэш WebView2 прогрет
  const events = [];
  p.on['Tracing.dataCollected'] = m => events.push(...m.value);
  const done = new Promise(r => { p.on['Tracing.tracingComplete'] = r; });
  await p.send('Tracing.start', { traceConfig: { includedCategories: CATS.split(','), recordMode: 'recordContinuously' }, transferMode: 'ReportEvents' });
  await p.send('Page.reload', { ignoreCache: false });
  await sleep(7000);
  await p.send('Tracing.end');
  await done;
  p.close(); proc.kill();
  for (let i = 0; i < 100 && proc.exitCode == null; i++) await sleep(50);
  await sleep(1500);
  return events;
}

function analyse(ev) {
  const mark = n => ev.find(e => e.name === n && (e.cat || '').includes('user_timing'))?.ts;
  const shown = mark('splash-shown'), leave = mark('splash-leave'), gone = mark('splash-gone');
  if (!shown || !gone) return { error: 'нет отметок заставки', marks: [...new Set(ev.filter(e => (e.cat || '').includes('user_timing')).map(e => e.name))] };
  const ms = t => +((t - shown) / 1000).toFixed(0);
  // Кадры, которые показал экран: DrawFrame потока композитора (у разных версий есть одно из двух событий).
  const draws = ev.filter(e => (e.name === 'DrawFrame' || e.name === 'Graphics.Pipeline.SubmitCompositorFrame' || e.name === 'Display::DrawAndSwap') && e.ts >= shown && e.ts <= gone).map(e => e.ts).sort((a, b) => a - b);
  const kind = ['DrawFrame', 'Display::DrawAndSwap', 'Graphics.Pipeline.SubmitCompositorFrame'].find(n => ev.some(e => e.name === n));
  const gaps = [];
  for (let i = 1; i < draws.length; i++) if (draws[i] - draws[i - 1] > 34000) gaps.push({ at: ms(draws[i - 1]), ms: Math.round((draws[i] - draws[i - 1]) / 1000) });
  // Долгие задачи главного потока страницы и из чего они состоят.
  const main = ev.find(e => e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
  const onMain = e => !main || (e.pid === main.pid && e.tid === main.tid);
  const tasks = ev.filter(e => e.ph === 'X' && (e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask') && onMain(e) && e.dur > 30000 && e.ts >= shown - 200000 && e.ts <= gone);
  const inside = t => ev.filter(e => e.ph === 'X' && onMain(e) && e.ts >= t.ts && e.ts + (e.dur || 0) <= t.ts + t.dur && e !== t);
  const what = t => {
    // Самые долгие вложенные события, без самой задачи; у вызова функции — её имя и файл.
    const by = new Map();
    for (const e of inside(t)) {
      if (e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask') continue;
      const d = e.args?.data || e.args?.beginData || {}, where = d.functionName || d.url ? ` ${d.functionName || ''} ${(d.url || '').split('/').pop()}:${d.lineNumber ?? ''}` : d.type ? ' ' + d.type : '';
      const k = e.name + where;
      by.set(k, Math.max(by.get(k) || 0, e.dur));
    }
    return [...by].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, d]) => `${k} ${Math.round(d / 1000)} мс`);
  };
  // Что делали все потоки во время паузы между кадрами.
  const names = new Map(ev.filter(e => e.name === 'thread_name').map(e => [e.pid + ':' + e.tid, e.args?.name]));
  const during = (a, b) => {
    const by = new Map();
    for (const e of ev) {
      if (e.ph !== 'X' || !(e.dur > 8000) || e.ts + e.dur < a || e.ts > b) continue;
      const k = `${names.get(e.pid + ':' + e.tid) || e.tid} · ${e.name}`;
      by.set(k, Math.max(by.get(k) || 0, Math.min(e.ts + e.dur, b) - Math.max(e.ts, a)));
    }
    return [...by].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, d]) => `${k} ${Math.round(d / 1000)} мс`);
  };
  for (const g of gaps) g.busy = during(shown + g.at * 1000, shown + (g.at + g.ms) * 1000);
  // Анимации, которые браузер не смог отдать потоку композитора: они идут на главном потоке и встают вместе с ним.
  const failed = new Map();
  for (const e of ev) if (e.name === 'Animation' && e.args?.data?.compositeFailed) {
    const d = e.args.data, k = `${d.name || 'без имени'}: причина ${d.compositeFailed}${d.unsupportedProperties?.length ? ', свойства ' + d.unsupportedProperties.join(' ') : ''}`;
    failed.set(k, (failed.get(k) || 0) + 1);
  }
  const marks = ev.filter(e => (e.cat || '').includes('user_timing') && e.ts >= shown - 1e6 && e.ts <= gone).map(e => `${e.name} ${ms(e.ts)}`);
  return {
    frames: kind, drawn: draws.length, splashMs: ms(gone), leaveAt: leave && ms(leave),
    failed: [...failed].map(([k, n]) => `${k} ×${n}`), marks: [...new Set(marks)].filter(m => /splash|ui-ready/.test(m)), gaps, worstGap: Math.max(0, ...gaps.map(g => g.ms)),
    long: tasks.filter((t, i) => tasks.findIndex(x => x.ts === t.ts) === i).sort((a, b) => b.dur - a.dur).slice(0, 8).map(t => ({ at: ms(t.ts), ms: Math.round(t.dur / 1000), what: what(t) })),
  };
}

if (process.platform !== 'win32') { console.error('Замер работает только на Windows: ему нужен ChessCoach.exe.'); process.exit(1); }
const all = [];
for (let r = 0; r < RUNS; r++) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-trace-'));
  makeDb(dir, 281, 'white');
  const res = analyse(await record(dir));
  all.push(res);
  console.log(`\n=== запуск ${r + 1}: кадров ${res.drawn} (${res.frames}), заставка ${res.splashMs} мс, начала уходить на ${res.leaveAt} мс, худшая пауза между кадрами ${res.worstGap} мс`);
  if (res.error) console.log(res);
  console.log('  отметки: ' + (res.marks || []).join(', '));
  console.log('  не на композиторе: ' + ((res.failed || []).join('; ') || 'все анимации на композиторе'));
  for (const g of res.gaps || []) console.log(`  пауза ${g.ms} мс после ${g.at} мс, в это время:\n    ${g.busy.join('\n    ')}`);
  for (const t of res.long || []) console.log(`  долгая задача ${t.ms} мс на ${t.at} мс:\n    ${t.what.join('\n    ')}`);
}
const j = opt('json'); if (j) fs.writeFileSync(j, JSON.stringify(all, null, 1));
