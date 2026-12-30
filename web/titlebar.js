// Кнопки управления окном и синхронизация состояния шапки (только Windows / WebView2).
// В браузере и на iPhone модуль неактивен.
import { $t } from './i18n.js';

const SVG_MIN = '<svg viewBox="0 0 11 11" aria-hidden="true"><path d="M1 5.5h9"/></svg>';
const SVG_MAX = '<svg viewBox="0 0 11 11" aria-hidden="true"><rect x="1.25" y="1.25" width="8.5" height="8.5"/></svg>';
const SVG_RESTORE = '<svg viewBox="0 0 11 11" aria-hidden="true"><path d="M3.25 3.25V1.25h6.5v6.5h-2"/><rect x="1.25" y="3.25" width="6.5" height="6.5"/></svg>';
const SVG_CLOSE = '<svg viewBox="0 0 11 11" aria-hidden="true"><path d="M1.25 1.25l8.5 8.5M9.75 1.25l-8.5 8.5"/></svg>';

export function parseWinState(arg) {
  const parts = String(arg ?? '').trim().split(/\s+/);
  const max = parts[0] === 'max';
  const rawPad = Number(parts[1]);
  const topPad = Number.isFinite(rawPad) && rawPad >= 0 ? Math.min(24, rawPad) : (max ? 0 : 5);
  return { max, topPad };
}

export function maxButtonMeta(isMax) {
  return isMax
    ? { label: $t('Восстановить'), icon: SVG_RESTORE }
    : { label: $t('Развернуть'), icon: SVG_MAX };
}

export function init({ host, isBrowser }) {
  if (isBrowser || typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.add('win-app');

  const header = document.querySelector('header');
  if (!header || document.getElementById('wctl')) return;

  const box = document.createElement('div');
  box.id = 'wctl';
  box.className = 'wctl';
  box.innerHTML =
    $t`<button id="wmin" type="button" aria-label="Свернуть" title="Свернуть">${SVG_MIN}</button>` +
    $t`<button id="wmax" type="button" aria-label="Развернуть" title="Развернуть">${SVG_MAX}</button>` +
    $t`<button id="wcls" type="button" aria-label="Закрыть" title="Закрыть">${SVG_CLOSE}</button>`;

  const jobbar = document.getElementById('jobbar');
  if (jobbar) header.insertBefore(box, jobbar);
  else header.append(box);

  const bMin = box.querySelector('#wmin');
  const bMax = box.querySelector('#wmax');
  const bCls = box.querySelector('#wcls');

  const syncMax = isMax => {
    const meta = maxButtonMeta(isMax);
    bMax.setAttribute('aria-label', meta.label);
    bMax.title = meta.label;
    bMax.innerHTML = meta.icon;
  };
  syncMax(root.classList.contains('win-max'));

  bMin.onclick = () => host.send('winmin');
  bMax.onclick = () => host.send('winmax');
  bCls.onclick = () => host.send('winclose');

  host.on('winstate', arg => {
    const st = parseWinState(arg);
    root.classList.toggle('win-max', st.max);
    root.style.setProperty('--top-pad', `${st.topPad}px`);
    syncMax(st.max);
  });
}
