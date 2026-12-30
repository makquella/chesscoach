// Интерфейс автообновления только для программы на Windows (WebView2).
// В браузере и на iPhone модуль неактивен.
import { $t, LOC } from './i18n.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

let state = null;
let hostRef = null;
let flushRef = null;
let disabled = false;
let dismissedKey = '';
let rollbackSure = false;
let rollbackTimer = 0;

export function statusText(u) {
  if (!u) return '';
  if (u.status === 'dev') return $t('Локальная сборка без тега — автообновление отключено.');
  if (u.status === 'checking') return $t('Проверяю обновления…');
  if (u.status === 'uptodate') return $t('У тебя последняя версия.');
  if (u.status === 'available') return $t`Доступна версия ${u.latest}.`;
  if (u.status === 'downloading') return $t`Скачивание ${u.latest}… ${u.progress || 0}%`;
  if (u.status === 'ready') return $t`Обновление ${u.latest} скачано и применится при следующем запуске.`;
  if (u.status === 'readonly') {
    return u.latest
      ? $t`Доступна версия ${u.latest}, но папка с программой защищена от записи. Перенеси ChessCoach.exe в другую папку или скачай релиз вручную.`
      : $t('Папка с программой защищена от записи — автообновление недоступно.');
  }
  if (u.status === 'error') return u.error || $t('Не удалось проверить обновления.');
  if (u.mode === 'off') return $t('Автопроверка выключена. Можно проверить вручную.');
  if (u.lastCheck) {
    const dt = new Date(u.lastCheck);
    if (!Number.isNaN(dt.getTime())) {
      const time = dt.toLocaleString(LOC, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return $t`Последняя проверка: ${time}.`;
    }
  }
  return $t('Проверка при запуске и раз в 6 часов.');
}

export function bannerModel(u, dismissed = '') {
  if (!u) return null;
  let m = null;
  if (u.status === 'ready' && u.latest) {
    m = {
      key: `ready:${u.latest}`,
      text: $t`Обновление ${u.latest} готово к установке`,
      primaryLabel: $t('Перезапустить сейчас'),
      primaryAction: 'restart',
      dismissLabel: $t('Позже'),
    };
  } else if (u.status === 'available' && u.latest) {
    m = {
      key: `avail:${u.latest}`,
      text: $t`Доступна версия ${u.latest}`,
      primaryLabel: $t('Обновить'),
      primaryAction: 'install',
      dismissLabel: $t('Позже'),
    };
  } else if (u.status === 'readonly' && u.latest) {
    m = {
      key: `ro:${u.latest}`,
      text: $t`Доступна ${u.latest}, но папка защищена от записи`,
      primaryLabel: $t('Открыть релиз'),
      primaryAction: 'open',
      dismissLabel: $t('Скрыть'),
    };
  } else if (u.status === 'downloading' && u.manual && u.latest) {
    m = {
      key: `dl:${u.latest}`,
      text: $t`Скачивание ${u.latest}… ${u.progress || 0}%`,
      primaryLabel: '',
      primaryAction: '',
      dismissLabel: '',
    };
  }
  if (!m || m.key === dismissed) return null;
  return m;
}

function sendAction(action) {
  if (!hostRef) return;
  if (action === 'restart') {
    flushRef?.();
    hostRef.send('updrestart');
  } else if (action === 'install') {
    hostRef.send('updinstall');
  } else if (action === 'open') {
    hostRef.send('updopen');
  }
}

function renderBanner() {
  if (disabled || typeof document === 'undefined') return;
  const m = bannerModel(state, dismissedKey);
  let el = document.getElementById('updban');
  if (!m) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'updban';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  const btn = m.primaryLabel ? `<button class="btn pri" data-upda="${esc(m.primaryAction)}">${esc(m.primaryLabel)}</button>` : '';
  const dis = m.dismissLabel ? `<button class="lnk" data-updx>${esc(m.dismissLabel)}</button>` : '';
  el.innerHTML = `<span class="upd-tx">${esc(m.text)}</span>${(btn || dis) ? `<span class="upd-acts">${btn}${dis}</span>` : ''}`;
  const pb = el.querySelector('[data-upda]');
  if (pb) pb.onclick = () => sendAction(m.primaryAction);
  const db = el.querySelector('[data-updx]');
  if (db) db.onclick = () => { dismissedKey = m.key; renderBanner(); };
}

function innerHtml(u) {
  const modeOpt = (v, label) => `<button data-updm="${v}" class="${u.mode === v ? 'on' : ''}">${label}</button>`;
  const busy = u.status === 'checking' || u.status === 'downloading';
  let actionBtn = '';
  if (u.status === 'ready') actionBtn = $t`<button class="btn pri" id="updRestart">Перезапустить сейчас</button>`;
  else if (u.status === 'available') actionBtn = $t`<button class="btn pri" id="updInstall">Обновить до ${esc(u.latest)}</button>`;
  else if (u.status === 'readonly' && u.latest) actionBtn = $t`<button class="btn" id="updOpen">Открыть релиз</button>`;
  const rbLabel = rollbackSure
    ? $t('Точно откатиться?')
    : (u.prev ? $t`Откатиться к ${esc(u.prev)}` : $t('Откатиться к прошлой версии'));
  const rbBtn = (u.canRollback && u.writable)
    ? `<button id="updRollback" ${busy ? 'disabled' : ''}>${rbLabel}</button>`
    : '';
  return $t`<h3>Обновления · ${esc(u.current || 'dev')}</h3>
    <div class="opt">${modeOpt('auto', $t('Автоматически'))}${modeOpt('ask', $t('Спрашивать'))}${modeOpt('off', $t('Выключено'))}</div>
    <div class="opt upd-btns"><button id="updCheck" ${busy ? 'disabled' : ''}>Проверить сейчас</button>${actionBtn}${rbBtn}</div>
    <p class="mut" style="margin-top:6px">${esc(statusText(u))}</p>`;
}

export function section() {
  if (disabled || !state) return '';
  return `<div id="upd-box">${innerHtml(state)}</div>`;
}

export function bind(d) {
  if (disabled || !state || !d) return;
  const box = d.querySelector('#upd-box');
  if (!box) return;
  box.innerHTML = innerHtml(state);
  box.querySelectorAll('[data-updm]').forEach(b => {
    b.onclick = () => hostRef?.send('updmode ' + b.dataset.updm);
  });
  const chk = box.querySelector('#updCheck');
  if (chk) chk.onclick = () => hostRef?.send('updcheck');
  const inst = box.querySelector('#updInstall');
  if (inst) inst.onclick = () => sendAction('install');
  const rst = box.querySelector('#updRestart');
  if (rst) rst.onclick = () => sendAction('restart');
  const op = box.querySelector('#updOpen');
  if (op) op.onclick = () => sendAction('open');
  const rb = box.querySelector('#updRollback');
  if (rb) {
    rb.onclick = () => {
      if (!rollbackSure) {
        rollbackSure = true;
        bind(d);
        clearTimeout(rollbackTimer);
        rollbackTimer = setTimeout(() => { rollbackSure = false; if (d.isConnected) bind(d); }, 4000);
        return;
      }
      clearTimeout(rollbackTimer);
      rollbackSure = false;
      flushRef?.();
      hostRef?.send('updrollback');
    };
  }
}

export function init({ host, flushSave, isBrowser }) {
  disabled = !!isBrowser;
  if (disabled) return;
  hostRef = host;
  flushRef = flushSave;
  host.on('upd', raw => {
    try { state = JSON.parse(raw); } catch { return; }
    renderBanner();
    const dlg = document.getElementById('dlg');
    if (dlg?.open && dlg.querySelector('#upd-box')) bind(dlg);
  });
}
