// Тема известна оболочке до загрузки страницы — ставим её сразу, чтобы не мигало.
document.documentElement.dataset.theme = location.search === '?black' ? 'black' : 'white';
