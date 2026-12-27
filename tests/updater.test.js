import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { statusText, bannerModel } from '../web/updater.js';

describe('updater: statusText', () => {
  it('возвращает понятный текст для всех статусов', () => {
    assert.equal(statusText(null), '');
    assert.match(statusText({ status: 'dev' }), /без тега/);
    assert.match(statusText({ status: 'checking' }), /Проверяю/);
    assert.match(statusText({ status: 'uptodate' }), /последняя версия/);
    assert.match(statusText({ status: 'available', latest: 'v1.0.30' }), /v1\.0\.30/);
    assert.match(statusText({ status: 'downloading', latest: 'v1.0.30', progress: 42 }), /42%/);
    assert.match(statusText({ status: 'ready', latest: 'v1.0.30' }), /применится/);
    assert.match(statusText({ status: 'readonly', latest: 'v1.0.30' }), /защищена от записи/);
    assert.equal(statusText({ status: 'error', error: 'Нет соединения' }), 'Нет соединения');
    assert.match(statusText({ status: 'idle', mode: 'off' }), /выключена/);
    assert.match(statusText({ status: 'idle', mode: 'auto', lastCheck: '2026-12-27T12:00:00Z' }), /Последняя проверка/);
  });
});

describe('updater: bannerModel', () => {
  it('показывает плашку для ready, available и readonly', () => {
    const r = bannerModel({ status: 'ready', latest: 'v1.0.30' });
    assert.equal(r.primaryAction, 'restart');
    assert.equal(r.primaryLabel, 'Перезапустить сейчас');
    assert.equal(bannerModel({ status: 'ready', latest: 'v1.0.30' }, r.key), null);

    const a = bannerModel({ status: 'available', latest: 'v1.0.30' });
    assert.equal(a.primaryAction, 'install');
    assert.equal(bannerModel({ status: 'available', latest: 'v1.0.30' }, a.key), null);
    // Скрытие available не должно скрывать ready для той же версии
    assert.ok(bannerModel({ status: 'ready', latest: 'v1.0.30' }, a.key));

    const ro = bannerModel({ status: 'readonly', latest: 'v1.0.30' });
    assert.equal(ro.primaryAction, 'open');
  });

  it('не показывает плашку при тихой auto-загрузке, ошибке, dev и uptodate', () => {
    assert.equal(bannerModel({ status: 'downloading', latest: 'v1.0.30', progress: 50, manual: false }), null);
    const md = bannerModel({ status: 'downloading', latest: 'v1.0.30', progress: 50, manual: true });
    assert.ok(md);
    assert.match(md.text, /50%/);
    assert.equal(bannerModel({ status: 'error', error: 'fail' }), null);
    assert.equal(bannerModel({ status: 'dev' }), null);
    assert.equal(bannerModel({ status: 'uptodate' }), null);
    assert.equal(bannerModel({ status: 'idle' }), null);
  });
});
