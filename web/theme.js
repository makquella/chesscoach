// Тема известна оболочке до загрузки страницы — ставим её сразу, чтобы не мигало.
const q = location.search.slice(1).split('&');
document.documentElement.dataset.theme = q[0] === 'black' ? 'black' : 'white';
// Свою шапку с кнопками окна и заставку рисует только программа для Windows; на Mac окно системное (webview.mac).
if (window.chrome?.webview && !window.chrome.webview.mac) {
  document.documentElement.classList.add('win-app');
  if (q.includes('max')) document.documentElement.classList.add('win-max');
  // Заставка: blocking=render держит первый кадр, пока она не встанет на место, иначе сначала мелькнул бы пустой интерфейс.
  document.write('<link rel="stylesheet" href="splash.css" blocking="render"><script type="module" src="splash.js" blocking="render"></script>');
}
