// Оболочка для обычного браузера (Safari на iPhone, Chrome): те же сообщения, что у WebView2 в host/Program.cs.
// Данные — в IndexedDB, Stockfish — WASM в воркере, chess.com и Lichess — напрямую (их API разрешают CORS).
export const NO_MAIA = 'Maia работает только в программе для Windows';
// Многопоточный Stockfish нужен SharedArrayBuffer, а он есть только при COOP/COEP (web/_headers). Иначе — однопоточный.
const SF1 = 'sf/stockfish-19-lite-single.js', SFN = 'sf/stockfish-19-lite.js';
const CORES = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
// Safari (iPhone, iPad, Mac): многопоточная сборка там работает в разы медленнее однопоточной, поэтому не берём её.
const UA = navigator.userAgent, APPLE = /iP(hone|ad|od)/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || (/Safari\//.test(UA) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/.test(UA));
let multi = !APPLE && self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined' && CORES > 1;
const subs = [];
const reply = s => setTimeout(() => { for (const f of subs) f({ data: s }); });

// IndexedDB: одно хранилище ключ-значение, весь db — одна строка JSON.
let conn;
const open = () => conn ||= new Promise((ok, bad) => {
  const r = indexedDB.open('chesscoach', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => { conn = null; bad(r.error); };
});
const idb = async (mode, f) => {
  const t = (await open()).transaction('kv', mode), q = f(t.objectStore('kv'));
  return new Promise((ok, bad) => { t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => bad(t.error); });
};
const LS = 'chesscoach-db';
async function load() {
  try { const v = await idb('readonly', s => s.get('db')); if (v) return v; } catch { /* приватный режим: ниже localStorage */ }
  return localStorage.getItem(LS) || '{}';
}
async function store(s) {
  try { await idb('readwrite', st => st.put(s, 'db')); reply('saved'); return; } catch { /* пробуем localStorage */ }
  try { localStorage.setItem(LS, s); reply('saved'); } catch (e) { reply('savefail ' + (e?.message || e)); }
}

// Stockfish 19 lite в воркере. Hash урезаем под память телефона. Если многопоточный не запустился
// (ошибка или нет uciok за 10 с), тихо переходим на однопоточный и повторяем uci.
let sf = null, wait = 0;
function engine() {
  sf?.terminate(); clearTimeout(wait); wait = 0;
  const w = sf = new Worker(multi ? SFN : SF1), mt = multi;
  const drop = () => { multi = false; w.terminate(); if (sf === w) { engine(); sf.postMessage('uci'); } };
  if (mt) wait = setTimeout(drop, 10000);
  w.onmessage = e => { for (const l of String(e.data).split('\n')) if (l) { if (l === 'uciok') { clearTimeout(wait); wait = 0; } reply('uci ' + l); } };
  w.onerror = e => {
    e.preventDefault?.(); if (sf !== w) return;
    if (mt && wait) { clearTimeout(wait); wait = 0; return drop(); }
    multi = false; w.terminate(); sf = null; reply('enginefail ' + (e.message || 'Stockfish не запустился'));
  };
}
function uci(c) {
  if (!sf) return;
  if (/^setoption name Threads /.test(c)) { if (multi) sf.postMessage('setoption name Threads value ' + CORES); return; }
  sf.postMessage(c.replace(/^(setoption name Hash value )\d+/, '$1' + (APPLE ? 16 : 64)));
}

async function get(tag, id, url, ok, headers) {
  let r;
  try {
    if (!ok) throw new Error('неверный запрос');
    const res = await fetch(url, { headers });
    r = res.status + ' ' + (res.ok ? await res.text() : '');
  } catch (e) { r = '0 ' + (e?.message || e); }
  reply(`${tag} ${id} ${r}`);
}

function send(m) {
  const i = m.indexOf(' '), cmd = i < 0 ? m : m.slice(0, i), arg = i < 0 ? '' : m.slice(i + 1);
  if (cmd === 'hello') {
    navigator.storage?.persist?.().catch(() => {});
    reply('env ' + (navigator.hardwareConcurrency || 2));
    load().then(s => reply('data ' + s));
  } else if (cmd === 'save') store(arg);
  else if (cmd === 'engine') engine();
  else if (cmd === 'uci') uci(arg);
  else if (cmd === 'cc' || cmd === 'li') {
    const j = arg.indexOf(' '), id = arg.slice(0, j), path = arg.slice(j + 1);
    if (cmd === 'cc') get('cc', id, 'https://api.chess.com/pub/player/' + path.toLowerCase(), /^[A-Za-z0-9_-]{1,40}\/games\/(archives|\d{4}\/\d{2})$/.test(path));
    else get('li', id, 'https://lichess.org/api/games/user/' + path, /^[A-Za-z0-9_-]{2,30}(\?[\w=,&]{0,300})?$/.test(path), { Accept: 'application/x-ndjson' });
  } else if (cmd === 'maia') reply('maiaexit ' + NO_MAIA);
  // theme, maianet, maiauci: в браузере не нужны.
}

// Офлайн и «На экран Домой»: сервис-воркер только по https или на localhost.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)))
  setTimeout(() => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(e => console.warn('sw:', e)), 3000);

export default { postMessage: send, addEventListener: (type, f) => { if (type === 'message') subs.push(f); } };
