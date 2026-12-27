// Тема известна оболочке до загрузки страницы — ставим её сразу, чтобы не мигало.
const q = location.search.slice(1).split('&');
document.documentElement.dataset.theme = q[0] === 'black' ? 'black' : 'white';
if (window.chrome?.webview) {
  document.documentElement.classList.add('win-app');
  if (q.includes('max')) document.documentElement.classList.add('win-max');
}
