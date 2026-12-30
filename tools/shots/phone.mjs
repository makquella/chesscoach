// Снимки для мокапа iPhone: веб-версия в настоящем WebKit (движок Safari) на ширине iPhone, с демо-базой.
// Отступы под вырез и полоску «Домой» подставляются такими же, как на iPhone 15 (59 и 34 px).
// Заодно проверяет, что ни один экран не вылезает за край по ширине.
//   npm i playwright && npx playwright install webkit
//   node tools/shots/phone.mjs --out shots [--lang en]
import './lang.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';
import { makeDemoDb } from './demo-db.mjs';
import * as C from '../../web/core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), WEB = path.join(ROOT, 'web');
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const OUT = path.resolve(opt('out', 'shots')), PORT = 8765, LANG = opt('lang', 'ru');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = 393, H = 852, TOP = 59, BOTTOM = 34;
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.onnx': 'application/octet-stream' };
let seed = null;
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (u === '/__seed') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify(seed)); }
  if (u === '/__seed.html') {
    r.writeHead(200, { 'content-type': 'text/html' });
    return r.end(`<script>(async () => { const s = await (await fetch('/__seed')).json();
      const d = await new Promise((ok, bad) => { const q = indexedDB.open('chesscoach', 2); q.onupgradeneeded = () => { q.result.createObjectStore('kv'); q.result.createObjectStore('games'); }; q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); });
      await new Promise((ok, bad) => { const t = d.transaction(['kv', 'games'], 'readwrite'); t.objectStore('kv').put(s.db, 'db'); for (const [k, v] of s.games) t.objectStore('games').put(v, k); t.oncomplete = ok; t.onerror = () => bad(t.error); });
      document.title = 'seeded'; })();</script>`);
  }
  const f = path.join(WEB, path.normalize(u === '/' ? '/index.html' : u));
  if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
}).listen(PORT, '127.0.0.1');

// Демо-база в том же виде, в каком её хранит веб-версия: метаданные строкой, разборы отдельно.
function makeSeed(theme) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-phone-'));
  const pairs = makeDemoDb(dir, theme);
  const games = fs.readdirSync(path.join(dir, 'games')).map(f => [f.replace(/\.json$/, ''), fs.readFileSync(path.join(dir, 'games', f), 'utf8')]);
  return { pairs, seed: { db: fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), games } };
}
function pick(pairs) {
  let best = null;
  for (const { g, an } of pairs) {
    const mv = C.replay(g);
    an.notes.forEach((n, i) => {
      if (n.cls !== 'brilliant' || (i % 2 === 0) !== (g.hero === 'w')) return;
      const sc = mv[i].after.split(' ')[0].replace(/[^a-zA-Z]/g, '').length + (g.hero === 'w' ? 5 : 0);
      if (!best || sc > best.sc) best = { g, sc, at: i };
    });
  }
  return best;
}

const browser = await webkit.launch();
const problems = [];
async function session(theme) {
  const { pairs, seed: s } = makeSeed(theme); seed = s;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: theme === 'black' ? 'dark' : 'light', serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('ошибка на странице:', e.message));
  await p.goto(`http://127.0.0.1:${PORT}/__seed.html`); await p.waitForFunction(() => document.title === 'seeded');
  await p.addInitScript(l => { try { localStorage.setItem('cc-lang', l); } catch { /* нет хранилища */ } }, LANG);
  // Отступы iPhone: страница ставит их через env(safe-area-inset-*), а вне iPhone они нулевые.
  await p.addInitScript(([t, b]) => addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style');
    st.textContent = `body{padding-top:${t}px!important}nav{padding-bottom:${b}px!important}main{padding-bottom:${58 + b}px!important}dialog{padding-bottom:${18 + b}px!important}#toast{display:none!important}`;
    document.head.append(st);
  }), [TOP, BOTTOM]);
  await p.goto(`http://127.0.0.1:${PORT}/index.html`);
  await p.waitForFunction(() => window.ready === true, null, { timeout: 60000 });
  await sleep(2500);
  return { p, ctx, best: pick(pairs) };
}
const nav = (p, v) => p.evaluate(v => document.querySelector(`#nav [data-v=${v}]`).click(), v);
async function check(p, name) {
  const bad = await p.evaluate(() => {
    const w = innerWidth, out = [];
    if (document.documentElement.scrollWidth > w + 1) out.push('страница шире экрана: ' + document.documentElement.scrollWidth);
    for (const e of document.querySelectorAll('main *, header *')) {
      const r = e.getBoundingClientRect();
      if (r.width && r.right > w + 1 && !e.closest('[style*="overflow"], .tbl, table, nav') && getComputedStyle(e.parentElement).overflowX === 'visible') out.push(`${e.tagName.toLowerCase()}.${[...e.classList].join('.')} до ${Math.round(r.right)}`);
      if (out.length > 6) break;
    }
    return out;
  });
  if (bad.length) { problems.push(name + ': ' + bad.join('; ')); console.log('вылезает', name, bad); }
}
async function shot(p, name) {
  await sleep(900); await check(p, name);
  await p.screenshot({ path: path.join(OUT, name + '.png') });
  console.log('снято', name);
}
async function openReview(p, g, at) {
  await nav(p, 'library'); await sleep(600);
  await p.evaluate(id => document.querySelector(`[data-id="${id}"]`).click(), g.id); await sleep(1200);
  await p.keyboard.press('Home');
  for (let i = 0; i <= at; i++) await p.keyboard.press('ArrowRight');
}

let { p, ctx, best } = await session('white');
for (const v of ['today', 'library', 'train', 'openings', 'endings', 'progress', 'play']) { await nav(p, v); await shot(p, 'phone-' + v); }
await openReview(p, best.g, best.at); await shot(p, 'phone-review');
await p.evaluate(() => document.querySelector('#more').click()); await shot(p, 'phone-more');
await ctx.close();
({ p, ctx, best } = await session('black'));
await nav(p, 'today'); await shot(p, 'phone-dark-today');
await openReview(p, best.g, best.at); await shot(p, 'phone-dark-review');
await ctx.close();
await browser.close(); server.close();
console.log(problems.length ? 'Экраны, которые вылезают за край:\n' + problems.join('\n') : 'Ни один экран не вылезает за край.');
