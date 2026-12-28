// Замер запуска ChessCoach.exe: когда появилась заставка и когда готов интерфейс, в обычный и в новый день.
// Только Windows, из обычного (не администраторского) терминала: с правами администратора WebView2 не открывает отладочный порт.
// Работает на копии данных: твоя папка ChessCoach не меняется.
//
//   node tools/bench/startup.mjs                              копия данных из %USERPROFILE%\ChessCoach
//   node tools/bench/startup.mjs --data D:\copy               другая папка с data.json и games
//   node tools/bench/startup.mjs --synthetic 281              учебная база из 281 партии (startup-db.mjs)
//   ещё: --exe путь (по умолчанию dist\ChessCoach.exe), --runs 5, --json файл, --film папка (кадры запуска), --motion (заставка с движением, даже если анимации Windows выключены)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeDb, setDay } from './startup-db.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const EXE = path.resolve(opt('exe', path.join(ROOT, 'dist', 'ChessCoach.exe'))), RUNS = +opt('runs', 5), PORT = +opt('port', 9333);
// Там, где анимации Windows выключены (серверы, CI), заставка неподвижна. --motion показывает её такой, как у большинства.
const ARGS = `--remote-debugging-port=${PORT}` + (process.argv.includes('--motion') ? ' --force-prefers-no-reduced-motion' : '');
const FILM = opt('film'), THEME = opt('theme', 'white'), LIMIT = 600000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Простейший клиент DevTools: страница exe отдаёт себя через отладочный порт WebView2.
async function attach(proc) {
  for (const end = Date.now() + 60000; Date.now() < end;) {
    if (proc.exitCode != null) throw new Error('ChessCoach.exe закрылся сразу, код ' + proc.exitCode);
    try {
      const t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page' && t.url.startsWith('https://chesscoach.invalid/'));
      if (t) {
        const ws = new WebSocket(t.webSocketDebuggerUrl), wait = new Map(), on = {}; let id = 0;
        await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
        ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else on[m.method]?.(m.params); };
        const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
        const run = async expression => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description); return m.result?.result?.value; };
        return { send, run, on, close: () => ws.close() };
      }
    } catch { /* порт ещё не открыт */ }
    await sleep(15);
  }
  throw new Error('не дождался окна');
}

async function launch(dir, film) {
  const t0 = Date.now();
  const proc = spawn(EXE, ['--data', dir], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: ARGS }, stdio: 'ignore' });
  const page = await attach(proc);
  if (film) {
    fs.mkdirSync(film, { recursive: true });
    page.on['Page.screencastFrame'] = p => {
      fs.writeFileSync(path.join(film, String(Math.round(p.metadata.timestamp * 1000 - t0)).padStart(6, '0') + '.jpg'), Buffer.from(p.data, 'base64'));
      page.send('Page.screencastFrameAck', { sessionId: p.sessionId });
    };
    await page.send('Page.startScreencast', { format: 'jpeg', quality: 90 });
  }
  let ready;
  while (!(ready = await page.run('window.ready ? Date.now() : 0'))) { if (Date.now() - t0 > LIMIT) throw new Error('интерфейс так и не готов'); await sleep(10); }
  await sleep(film ? 1800 : 1300); // заставка успевает исчезнуть, а план — сохраниться
  // Долгие задачи главного потока: пока идёт такая задача, окно не отвечает. Браузер хранит их сам, забираем в конце.
  await page.run(`new Promise(ok => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push(e.duration); }).observe({ type: 'longtask', buffered: true }); setTimeout(ok, 100); })`);
  const r = await page.run(`(() => { const m = n => performance.getEntriesByName(n)[0]?.startTime, o = performance.timeOrigin; return {
    paint: o + m('first-paint'), ready: m('ui-ready') ? o + m('ui-ready') : ${ready}, leave: m('splash-leave') && o + m('splash-leave'), gone: m('splash-gone') && o + m('splash-gone'),
    long: Math.max(0, ...__lt) }; })()`);
  await page.run(`chrome.webview.postMessage('winclose'); 1`).catch(() => {});
  page.close();
  for (let i = 0; i < 200 && proc.exitCode == null; i++) await sleep(50);
  if (proc.exitCode == null) proc.kill();
  await sleep(700); // процессы WebView2 отпускают папку и порт
  const at = x => x ? Math.round(x - t0) : null;
  return { paint: at(r.paint), ready: at(r.ready), leave: at(r.leave), gone: at(r.gone), long: Math.round(r.long) };
}

if (process.platform !== 'win32') { console.error('Замер работает только на Windows: ему нужен ChessCoach.exe.'); process.exit(1); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-startup-'));
try {
  const fake = opt('synthetic');
  if (fake) makeDb(dir, +fake, THEME);
  else {
    const src = opt('data', path.join(os.homedir(), 'ChessCoach'));
    for (const f of ['data.json', 'theme.txt', 'games']) if (fs.existsSync(path.join(src, f))) fs.cpSync(path.join(src, f), path.join(dir, f), { recursive: true });
  }
  console.log(`${EXE}\nпартий: ${JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')).games.length}, запусков на каждый день: ${RUNS}`);
  await launch(dir); // первый запуск распаковывает движки и создаёт профиль WebView2, его не считаем
  const res = {};
  for (const [kind, name] of [['usual', 'обычный день'], ['new', 'новый день']]) {
    res[kind] = [];
    for (let i = 0; i < RUNS; i++) { setDay(dir, kind); res[kind].push(await launch(dir, FILM && i === 0 && path.join(FILM, kind))); }
    const mid = k => res[kind].map(r => r[k]).sort((a, b) => a - b)[RUNS >> 1];
    console.log(`${name}: первый кадр ${mid('paint')} мс, интерфейс готов ${mid('ready')} мс, заставка исчезла ${mid('gone') ?? '–'} мс, самая долгая задача ${mid('long')} мс (медианы)`);
  }
  if (opt('json')) { fs.mkdirSync(path.dirname(path.resolve(opt('json'))), { recursive: true }); fs.writeFileSync(opt('json'), JSON.stringify(res, null, 1)); }
} finally {
  for (let i = 0; i < 10; i++) try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch { await sleep(500); }
}
