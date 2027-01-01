import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

// Подменяем оболочку WebView2: chess.com и Lichess отвечают из памяти. Делается до загрузки модулей.
const calls = [], listeners = [];
const NOW = Date.now(), mo = t => { const d = new Date(t); return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
const ccGame = (n, t) => ({ rules: 'chess', pgn: '1. e4 e5 *', url: 'https://www.chess.com/game/live/' + n, end_time: Math.floor(t / 1000), time_control: '180', time_class: 'blitz', white: { username: 'AltNick', rating: 1100, result: 'win' }, black: { username: 'foe' + n, rating: 1000, result: 'checkmated' } });
const liGame = (id, t) => JSON.stringify({ id, variant: 'standard', speed: 'rapid', status: 'mate', createdAt: t - 6e5, lastMoveAt: t, players: { white: { user: { id: 'other', name: 'Other' }, rating: 1500 }, black: { user: { id: 'second', name: 'Second' }, rating: 1450 } }, winner: 'black', clock: { initial: 600, increment: 0 }, pgn: '1. e4 e5 *' });
const answer = (cmd, id, path) => {
  if (cmd === 'cc' && path === 'AltNick/games/archives') return [200, JSON.stringify({ archives: ['x/2020/01', 'x/' + mo(NOW - 40 * 864e5), 'x/' + mo(NOW)] })];
  if (cmd === 'cc' && path.startsWith('AltNick/games/')) { const m = path.slice(14); return [200, JSON.stringify({ games: m === mo(NOW) ? [ccGame(1, NOW - 864e5)] : [ccGame(2, NOW - 40 * 864e5), { rules: 'chess960', pgn: 'x' }] })]; }
  if (cmd === 'cc') return [404, ''];
  if (cmd === 'li' && path.startsWith('Second?')) return [200, [liGame('aaaa1111', NOW - 2 * 864e5), liGame('bbbb2222', NOW - 3 * 864e5)].join('\n')];
  return [404, ''];
};
globalThis.window = { chrome: { webview: {
  addEventListener: (k, f) => listeners.push(f),
  postMessage: s => {
    const [cmd, id, ...rest] = s.split(' '), path = rest.join(' ');
    if (!['cc', 'li'].includes(cmd)) return;
    calls.push(cmd + ' ' + path);
    const [code, body] = answer(cmd, id, path);
    setTimeout(() => listeners.forEach(f => f({ data: `${cmd} ${id} ${code} ${body}` })), 1);
  },
} } };

let A, CC;
before(async () => { A = await import('../web/accounts.js'); CC = await import('../web/chesscom.js'); });

describe('accounts: ещё аккаунты', () => {
  it('чистит список: без мусора, повторов и не больше пяти', () => {
    const l = A.clean([{ site: 'cc', nick: 'A' }, { site: 'cc', nick: 'a' }, { site: 'li', nick: 'aa' }, { site: 'li', nick: 'a' }, { site: 'xx', nick: 'b' }, { site: 'li', nick: 'bad nick' }, null, { site: 'li', nick: 'x' },
      { site: 'cc', nick: 'c1' }, { site: 'cc', nick: 'c2' }, { site: 'cc', nick: 'c3' }, { site: 'cc', nick: 'c4' }]);
    assert.deepEqual(l, [{ site: 'cc', nick: 'A' }, { site: 'li', nick: 'aa' }, { site: 'cc', nick: 'c1' }, { site: 'cc', nick: 'c2' }, { site: 'cc', nick: 'c3' }]);
    assert.deepEqual(A.clean(undefined), []);
    assert.equal(A.listKey([{ site: 'li', nick: 'Bb' }, { site: 'cc', nick: 'a' }]), 'cc:a,li:bb');
  });

  it('проверяет ник перед добавлением', () => {
    const p = { ccNick: 'Main', liNick: '' };
    assert.equal(A.check([], p, 'cc', 'Alt'), '');
    assert.match(A.check([], p, 'cc', 'main'), /основной/);
    assert.match(A.check([{ site: 'li', nick: 'Alt' }], p, 'li', 'alt'), /уже добавлен/);
    assert.match(A.check([], p, 'li', 'a'), /от 2 до 30/);
    assert.match(A.check([], p, 'cc', 'bad nick'), /латинские/);
    assert.match(A.check([], p, 'cc', ''), /Впиши/);
    assert.match(A.check(Array.from({ length: 5 }, (_, i) => ({ site: 'cc', nick: 'n' + i })), p, 'li', 'more'), /не больше 5/);
  });

  it('партии дополнительных аккаунтов ложатся в общий календарь', async () => {
    let changes = 0;
    await A.moreConnect([{ site: 'cc', nick: 'AltNick' }, { site: 'li', nick: 'Second' }, { site: 'li', nick: 'nobody' }], () => changes++);
    assert.ok(changes > 0);
    assert.equal(A.loadedKey(), 'cc:altnick,li:nobody,li:second');
    assert.equal(A.state['+li:nobody'].error, 'На Lichess нет игрока с таким ником.');
    assert.equal(A.state['+cc:altnick'].error, '');
    // chess.com: только два последних месяца с партиями, и по одному запросу за раз
    assert.ok(!calls.some(c => c.includes('2020/01')));
    const items = Object.values(CC.cc.cache).flatMap(d => Object.values(d).flat());
    const all = Object.entries(CC.extra).filter(([k]) => k.startsWith('+')).flatMap(([, b]) => Object.values(b).flatMap(d => Object.values(d).flat()));
    assert.equal(all.length, 4);
    const c1 = all.find(x => x.url.endsWith('/1'));
    assert.equal(c1.acc, 'AltNick'); assert.equal(c1.src, 'cc'); assert.equal(c1.side, 'w'); assert.equal(c1.res, 'Победа');
    const l1 = all.find(x => x.url.endsWith('aaaa1111'));
    assert.equal(l1.acc, 'Second'); assert.equal(l1.side, 'b'); assert.equal(l1.res, 'Победа');
    assert.ok(CC.cc.months.includes(mo(c1.t)) && CC.cc.months.includes(mo(l1.t)));
    assert.ok(items.length >= 1); // открытый месяц собран из дополнительных аккаунтов
  });

  it('обновление не дублирует партии, а пустой список убирает их из календаря', async () => {
    await A.moreConnect([{ site: 'cc', nick: 'AltNick' }, { site: 'li', nick: 'Second' }], () => {});
    const count = () => Object.entries(CC.extra).filter(([k]) => k.startsWith('+')).flatMap(([, b]) => Object.values(b).flatMap(d => Object.values(d).flat())).length;
    assert.equal(count(), 4);
    await A.moreRefresh(() => {});
    assert.equal(count(), 4);
    await A.moreConnect([], () => {});
    assert.equal(count(), 0);
    assert.equal(A.loadedKey(), '');
  });
});
