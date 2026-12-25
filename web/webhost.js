// Оболочка для обычного браузера (Safari на iPhone, Chrome): те же сообщения, что у WebView2 в host/Program.cs.
// Данные — в IndexedDB, Stockfish — WASM в воркере, chess.com и Lichess — напрямую (их API разрешают CORS).
export const NO_MAIA = 'Maia работает только в программе для Windows';
const SF = 'sf/stockfish-19-lite-single.js';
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

// Stockfish 19 lite, однопоточный: работает без COOP/COEP, значит и на iOS. Threads не нужен, Hash урезаем под память телефона.
let sf = null;
function engine() {
  sf?.terminate();
  sf = new Worker(SF);
  sf.onmessage = e => { for (const l of String(e.data).split('\n')) if (l) reply('uci ' + l); };
  sf.onerror = e => { e.preventDefault?.(); sf?.terminate(); sf = null; reply('enginefail ' + (e.message || 'Stockfish не запустился')); };
}
function uci(c) {
  if (!sf || /^setoption name Threads /.test(c)) return;
  sf.postMessage(c.replace(/^(setoption name Hash value )\d+/, '$164'));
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
  setTimeout(() => navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw:', e)), 3000);

export default { postMessage: send, addEventListener: (type, f) => { if (type === 'message') subs.push(f); } };
