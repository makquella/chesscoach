// Проверка кнопки «Обновить» в веб-версии на ширине iPhone (WebKit): chess.com подменён,
// после первой загрузки «сыграна» новая партия. Кнопка должна забрать только её и поставить в разбор.
//   npm i playwright && npx playwright install webkit
//   node tools/shots/sync.mjs --out shots
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';
import * as C from '../../web/core.js';
import { HERO } from './demo-db.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), WEB = path.join(ROOT, 'web');
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const OUT = path.resolve(opt('out', 'shots')), PORT = 8766;
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.onnx': 'application/octet-stream' };
const DB = JSON.stringify({ games: [], nicks: [HERO], ccNick: HERO, liNick: '', theme: 'white', auto: false, srs: {}, days: {}, plan: null, sound: false });
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (u === '/__seed.html') {
    r.writeHead(200, { 'content-type': 'text/html' });
    return r.end(`<script>(async () => { const d = await new Promise((ok, bad) => { const q = indexedDB.open('chesscoach', 2); q.onupgradeneeded = () => { q.result.createObjectStore('kv'); q.result.createObjectStore('games'); }; q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); });
      await new Promise((ok, bad) => { const t = d.transaction(['kv'], 'readwrite'); t.objectStore('kv').put(${JSON.stringify(DB)}, 'db'); t.oncomplete = ok; t.onerror = () => bad(t.error); });
      document.title = 'seeded'; })();</script>`);
  }
  const f = path.join(WEB, path.normalize(u === '/' ? '/index.html' : u));
  if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
}).listen(PORT, '127.0.0.1');

// Партии игрока из демо-набора в том виде, в каком их отдаёт chess.com.
const now = Date.now(), d = new Date(now), month = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const pgns = C.splitPgn(fs.readFileSync(path.join(ROOT, 'tools/shots/demo.pgn'), 'utf8')).filter(p => p.includes(`"${HERO}"`)).slice(0, 4);
const asCc = (pgn, i, ago) => {
  const g = C.parseGame(pgn), win = g.result === '1-0' ? 'w' : g.result === '0-1' ? 'b' : null;
  const side = (s, name) => ({ username: name, rating: 1500, result: win === s ? 'win' : win ? 'resigned' : 'agreed' });
  return { url: `https://www.chess.com/game/live/90000${i}`, pgn: pgn.replace(/\[Site "[^"]*"\]/, `[Site "Chess.com"]\n[Link "https://www.chess.com/game/live/90000${i}"]`), time_control: '600', end_time: Math.floor((now - ago) / 1000), rated: true, time_class: 'rapid', rules: 'chess', white: side('w', g.white), black: side('b', g.black) };
};
const old = pgns.slice(1).map((p, i) => asCc(p, i + 1, (i + 2) * 5 * 60e3)), fresh = asCc(pgns[0], 0, 60e3);
let games = old, calls = 0;

const browser = await webkit.launch(), problems = [];
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
await ctx.route('https://api.chess.com/**', route => {
  const u = new URL(route.request().url()).pathname, h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (u.endsWith('/games/archives')) return route.fulfill({ headers: h, body: JSON.stringify({ archives: [`https://api.chess.com/pub/player/${HERO}/games/${month}`] }) });
  if (u.endsWith('/games/' + month)) { calls++; return route.fulfill({ headers: h, body: JSON.stringify({ games: [...games].reverse() }) }); }
  return route.fulfill({ status: 404, headers: h, body: '{}' });
});
const p = await ctx.newPage();
await p.addInitScript(() => { try { localStorage.setItem('cc-lang', 'ru'); } catch { /* нет хранилища */ } });
p.on('pageerror', e => { problems.push('ошибка на странице: ' + e.message); console.log('ошибка на странице:', e.message); });
await p.goto(`http://127.0.0.1:${PORT}/__seed.html`); await p.waitForFunction(() => document.title === 'seeded');
await p.goto(`http://127.0.0.1:${PORT}/index.html`);
await p.waitForFunction(() => window.ready === true, null, { timeout: 60000 });
const nav = v => p.evaluate(v => document.querySelector(`#nav [data-v=${v}]`).click(), v);
const toast = async () => { await p.waitForFunction(() => document.querySelector('#toast.on')?.textContent, null, { timeout: 30000 }); const t = await p.evaluate(() => document.querySelector('#toast').textContent); await p.evaluate(() => document.querySelector('#toast').classList.remove('on')); return t; };
const expect = (ok, what) => { console.log(ok ? 'да ' : 'НЕТ', what); if (!ok) problems.push(what); };

await nav('library'); await p.waitForSelector('#list [data-sync]'); await sleep(800);
const rows0 = await p.locator('#list .rw').count();
expect(rows0 === old.length, `в списке дня ${old.length} старые партии (${rows0})`);
await p.screenshot({ path: path.join(OUT, 'sync-before.png') });

games = [...old, fresh];
await p.locator('#list [data-sync]').click();
const t1 = await toast();
expect(/Нашёл 1 новую партию/.test(t1), `после партии: «${t1}»`);
const rows1 = await p.locator('#list .rw').count();
expect(rows1 === old.length + 1, `в списке дня ${old.length + 1} партии (${rows1})`);
const queued = await p.evaluate(() => document.querySelector('#list')?.textContent || '');
expect(/Остановить/.test(queued), 'новая партия разбирается');
await sleep(1500); await p.screenshot({ path: path.join(OUT, 'sync-after.png') });

await nav('today'); await p.waitForSelector('.frs [data-sync]'); await sleep(800);
await p.screenshot({ path: path.join(OUT, 'sync-today.png') });
const before = calls;
await p.locator('.frs [data-sync]').click();
const t2 = await toast();
expect(/^Новых партий пока нет/.test(t2), `второй раз: «${t2}»`);
expect(calls > before, 'второе нажатие снова спросило chess.com');

await browser.close(); server.close();
if (problems.length) { console.log('Не прошло:\n' + problems.join('\n')); process.exit(1); }
console.log('Кнопка «Обновить» работает.');
