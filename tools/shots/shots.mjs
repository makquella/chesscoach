// Скриншоты и кадры для README: настоящий ChessCoach.exe с демо-базой (tools/shots/demo-db.mjs), снятый через DevTools WebView2.
// Только Windows, из обычного терминала. Твоя папка ChessCoach не трогается.
//   ./build.ps1; node tools/shots/shots.mjs --out shots
// В папке --out: *.png (1440×900, вдвое плотнее экрана) и кадры гифок в film-*/ с временем кадра в имени.
// Мокапы и гифки из них собирает tools/shots/compose.py.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeDemoDb } from './demo-db.mjs';
import * as C from '../../web/core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const EXE = path.resolve(opt('exe', path.join(ROOT, 'dist', 'ChessCoach.exe'))), OUT = path.resolve(opt('out', 'shots')), PORT = 9334;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = 1440, H = 900;

async function attach(proc) {
  let last = '';
  for (const end = Date.now() + 90000; Date.now() < end;) {
    if (proc.exitCode != null) throw new Error('ChessCoach.exe закрылся сразу, код ' + proc.exitCode);
    try {
      const t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page' && t.url.startsWith('https://chesscoach.invalid/'));
      last = 'страницы: ' + JSON.stringify((await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).map(t => t.type + ' ' + t.url));
      if (t) {
        const ws = new WebSocket(t.webSocketDebuggerUrl), wait = new Map(), on = {}; let id = 0;
        await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
        ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else on[m.method]?.(m.params); };
        const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
        const run = async expression => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (m.result?.exceptionDetails) throw new Error(expression.slice(0, 80) + ': ' + (m.result.exceptionDetails.exception?.description || m.result.exceptionDetails.text)); return m.result?.result?.value; };
        return { send, run, on, close: () => ws.close() };
      }
    } catch (e) { last = e.message; /* порт ещё не открыт */ }
    await sleep(50);
  }
  throw new Error('не дождался окна: ' + last);
}

async function open(theme) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-shots-'));
  const pairs = makeDemoDb(dir, theme);
  const proc = spawn(EXE, ['--data', dir], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --force-prefers-no-reduced-motion` }, stdio: 'ignore' });
  const p = await attach(proc);
  p.pairs = pairs; p.proc = proc;
  await p.send('Page.enable');
  await size(p, W, H, 2);
  for (let i = 0; i < 600 && !(await p.run('!!window.ready')); i++) await sleep(100);
  await sleep(3500); // заставка ушла, план посчитан
  return p;
}
const size = (p, width, height, deviceScaleFactor, mobile = false) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile });
async function close(p) {
  await p.run(`chrome.webview.postMessage('winclose'); 1`).catch(() => {});
  p.close();
  for (let i = 0; i < 200 && p.proc.exitCode == null; i++) await sleep(50);
  if (p.proc.exitCode == null) p.proc.kill();
  await sleep(1000);
}
async function shot(p, name) {
  await sleep(900);
  // Всплывающие подсказки (например, что Maia считает на процессоре) на снимке не нужны.
  await p.run(`document.getElementById('toast')?.classList.remove('on'); document.getElementById('toast').style.display = 'none'; 1`);
  const m = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(m.result.data, 'base64'));
  console.log('снято', name);
}
const nav = (p, v) => p.run(`document.querySelector('#nav [data-v=${v}]').click(); 1`);
const key = (p, k) => p.run(`dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true })); 1`);

// Партия для экрана разбора: бриллиант героя в середине партии, на доске побольше фигур, герой за белых.
function pick(pairs) {
  let best = null;
  for (const { g, an } of pairs) {
    const mv = C.replay(g);
    an.notes.forEach((n, i) => {
      if (n.cls !== 'brilliant' || (i % 2 === 0) !== (g.hero === 'w')) return;
      const pieces = mv[i].after.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
      const sc = pieces + (g.hero === 'w' ? 5 : 0);
      if (!best || sc > best.sc) best = { g, an, sc, at: i };
    });
  }
  return best;
}
async function openReview(p, g, at) {
  await nav(p, 'library'); await sleep(700);
  await p.run(`document.querySelector('[data-id="${g.id}"]').click(); 1`); await sleep(1200);
  await key(p, 'Home');
  for (let i = 0; i <= at; i++) await key(p, 'ArrowRight');
}
// Кадры экрана для гифки: время кадра в имени файла.
async function film(p, name, act) {
  const dir = path.join(OUT, 'film-' + name); fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  p.on['Page.screencastFrame'] = f => {
    fs.writeFileSync(path.join(dir, String(Date.now() - t0).padStart(7, '0') + '.jpg'), Buffer.from(f.data, 'base64'));
    p.send('Page.screencastFrameAck', { sessionId: f.sessionId });
  };
  await p.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
  await act();
  await p.send('Page.stopScreencast');
  p.on['Page.screencastFrame'] = null;
  console.log('кадры', name, fs.readdirSync(dir).length);
}

if (process.platform !== 'win32') { console.error('Скриншоты снимаются только на Windows: нужен ChessCoach.exe.'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

let p = await open('white');
const best = pick(p.pairs);
console.log('разбор:', best.g.white, '–', best.g.black, 'ход', best.at, best.an.notes[best.at]?.cls);
await nav(p, 'today'); await shot(p, 'today');
for (const v of ['library', 'openings', 'endings', 'progress', 'train', 'play']) { await nav(p, v); await shot(p, v); }
await openReview(p, best.g, best.at); await shot(p, 'review');

// Гифка разбора: листаем партию к ключевому моменту.
await size(p, 1280, 800, 1);
await openReview(p, best.g, Math.max(0, best.at - 9));
await sleep(800);
await film(p, 'review', async () => {
  await sleep(700);
  for (let i = 0; i < 10; i++) { await key(p, 'ArrowRight'); await sleep(i === 9 ? 2600 : 700); }
});
// Гифка: обход экранов.
await film(p, 'tour', async () => {
  for (const v of ['today', 'review', 'openings', 'progress', 'endings']) { await nav(p, v); await sleep(1900); }
});
// Вид на телефоне: та же вёрстка, что на сайте и в приложении для iPhone, без шапки окна Windows.
await size(p, 390, 844, 3, true);
await p.run(`document.documentElement.classList.remove('win-app', 'win-max'); document.getElementById('wctl')?.remove(); 1`);
await nav(p, 'today'); await shot(p, 'phone-today');
await openReview(p, best.g, best.at); await shot(p, 'phone-review');
await close(p);

p = await open('black');
await nav(p, 'today'); await shot(p, 'dark-today');
await openReview(p, best.g, best.at); await shot(p, 'dark-review');
await nav(p, 'progress'); await shot(p, 'dark-progress');
await close(p);
console.log('готово:', OUT);
