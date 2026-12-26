// Офлайн для веб-версии: оболочка и движок кладутся в кэш сразу, остальное — при первом запросе.
// VER меняй, чтобы сбросить кэш целиком.
const VER = 'cc-15', CORE = ['./', 'style.css', 'lib/cg.css', 'theme.js', 'app.js', 'engine.js', 'webhost.js', 'manifest.webmanifest',
  'sf/stockfish-19-lite-single.js', 'sf/stockfish-19-lite.js', 'icons/icon-192.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(VER).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  // onnxruntime-web для Maia грузится с jsDelivr под точной версией: такие файлы не меняются,
  // поэтому держим их в кэше, и Maia в браузере работает без сети после первого запуска.
  const cdn = u.origin === 'https://cdn.jsdelivr.net' && u.pathname.startsWith('/npm/onnxruntime-web@');
  if (r.method !== 'GET' || (u.origin !== location.origin && !cdn)) return;
  // Код и разметка — сначала из сети, чтобы новая версия была видна сразу; без сети — из кэша.
  // Тяжёлое и неизменное (движок, задачи, шрифты, звуки) — сразу из кэша.
  const heavy = cdn || /\/(sf|maia|fonts|sound|pieces|icons)\/|tactics\.txt$|book\.json$/.test(u.pathname);
  e.respondWith(caches.open(VER).then(async c => {
    let hit = await c.match(r, { ignoreSearch: true });
    // Safari не принимает от воркера ответ, который пришёл через редирект (Pages переводит /index.html на /):
    // пересобираем такой ответ заново, без пометки о редиректе.
    if (hit && cdn && !hit.redirected) return hit; // файл с точной версией: в сеть не ходим
    const net = fetch(r).then(async res => {
      if (res.redirected) res = new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
      if (res.ok) c.put(r, res.clone());
      return res;
    });
    if (hit?.redirected) { await c.delete(r, { ignoreSearch: true }); hit = null; }
    if (hit && heavy) { e.waitUntil(net.catch(() => {})); return hit; }
    try { return await net; } catch (err) { if (hit) return hit; throw err; }
  }));
});
