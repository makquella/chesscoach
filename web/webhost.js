// Оболочка для обычного браузера (Safari на iPhone, Chrome): те же сообщения, что у WebView2 в host/Program.cs.
// Данные — в IndexedDB, Stockfish — WASM в воркере, chess.com и Lichess — напрямую (их API разрешают CORS).
import { $t } from './i18n.js';
export const NO_MAIA = $t('Maia работает только в программе для Windows');
// Многопоточный Stockfish нужен SharedArrayBuffer, а он есть только при COOP/COEP (web/_headers). Иначе — однопоточный.
const SF1 = 'sf/stockfish-19-lite-single.js', SFN = 'sf/stockfish-19-lite.js';
const CORES = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
// Safari (iPhone, iPad, Mac): многопоточная сборка там работает в разы медленнее однопоточной, поэтому не берём её.
const UA = navigator.userAgent, APPLE = /iP(hone|ad|od)/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || (/Safari\//.test(UA) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/.test(UA));
let multi = !APPLE && self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined' && CORES > 1;
const subs = [];
const reply = s => setTimeout(() => { for (const f of subs) f({ data: s }); });

// IndexedDB v2: 'kv' — метаданные базы, 'games' — разборы партий по отдельности.
const SAFE_GAME_ID = /^[A-Za-z0-9_-]{1,100}$/;
let conn;
const open = () => conn ||= new Promise((ok, bad) => {
  const r = indexedDB.open('chesscoach', 2);
  r.onupgradeneeded = () => {
    const d = r.result;
    if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
    if (!d.objectStoreNames.contains('games')) d.createObjectStore('games');
  };
  r.onsuccess = () => ok(r.result); r.onerror = () => { conn = null; bad(r.error); };
});
const idb = async (storeName, mode, f) => {
  const t = (await open()).transaction(storeName, mode), q = f(t.objectStore(storeName));
  return new Promise((ok, bad) => { t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => bad(t.error); });
};
const LS = 'chesscoach-db';
async function load() {
  try { const v = await idb('kv', 'readonly', s => s.get('db')); if (v) return v; } catch { /* приватный режим: ниже localStorage */ }
  return localStorage.getItem(LS) || '{}';
}
async function loadGames() {
  try {
    const d = await open();
    const tx = d.transaction('games', 'readonly'), st = tx.objectStore('games');
    const out = [];
    await new Promise((ok, bad) => {
      const req = st.openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (cur) { out.push([String(cur.key), cur.value]); cur.continue(); } else ok();
      };
      req.onerror = () => bad(req.error);
    });
    return out;
  } catch { return []; }
}
async function storeGame(id, json) {
  if (!SAFE_GAME_ID.test(id)) return;
  try { await idb('games', 'readwrite', st => st.put(json, id)); reply('gamesaved ' + id); } catch (e) { reply('savefail ' + (e?.message || e)); }
}
async function deleteGame(id) {
  if (!SAFE_GAME_ID.test(id)) return;
  try { await idb('games', 'readwrite', st => st.delete(id)); } catch { /* игнорируем */ }
}
async function store(s) {
  try { await idb('kv', 'readwrite', st => st.put(s, 'db')); reply('saved'); return; } catch { /* пробуем localStorage */ }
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
    multi = false; w.terminate(); sf = null; reply('enginefail ' + (e.message || $t('Stockfish не запустился')));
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
    if (!ok) throw new Error($t('неверный запрос'));
    // no-cache: браузер переспрашивает сервер, иначе только что сыгранная партия может не прийти из его кэша.
    const res = await fetch(url, { headers, cache: 'no-cache' });
    r = res.status + ' ' + (res.ok ? await res.text() : '');
  } catch (e) { r = '0 ' + (e?.message || e); }
  reply(`${tag} ${id} ${r}`);
}

function isAllowedAiUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch { return false; }
}
async function postAi(arg) {
  const i1 = arg.indexOf(' '), i2 = arg.indexOf(' ', i1 + 1), i3 = arg.indexOf(' ', i2 + 1);
  if (i1 <= 0 || i2 <= i1 || i3 <= i2) return;
  const id = arg.slice(0, i1), url = arg.slice(i1 + 1, i2), authB64 = arg.slice(i2 + 1, i3), body = arg.slice(i3 + 1);
  let r;
  try {
    if (!isAllowedAiUrl(url)) throw new Error($t('разрешены только https:// или http://localhost'));
    const headers = { 'Content-Type': 'application/json' };
    if (authB64 !== '-') {
      const bytes = Uint8Array.from(atob(authB64), c => c.charCodeAt(0));
      headers.Authorization = new TextDecoder().decode(bytes);
    }
    const res = await fetch(url, { method: 'POST', headers, body });
    r = res.status + ' ' + await res.text();
  } catch (e) { r = '0 ' + (e?.message || e); }
  reply(`ai ${id} ${r}`);
}

function send(m) {
  const i = m.indexOf(' '), cmd = i < 0 ? m : m.slice(0, i), arg = i < 0 ? '' : m.slice(i + 1);
  if (cmd === 'hello') {
    navigator.storage?.persist?.().catch(() => {});
    reply('env ' + (navigator.hardwareConcurrency || 2));
    Promise.all([loadGames(), load()]).then(([games, s]) => {
      for (const [id, json] of games) reply(`gamean ${id} ${json}`);
      reply('data ' + s);
    });
  } else if (cmd === 'save') store(arg);
  else if (cmd === 'savegame') { const j = arg.indexOf(' '); if (j > 0) storeGame(arg.slice(0, j), arg.slice(j + 1)); }
  else if (cmd === 'delgame') deleteGame(arg.trim());
  else if (cmd === 'ai') postAi(arg);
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
