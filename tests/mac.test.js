// Приложение для macOS (mac/): оболочка на Swift говорит со страницей теми же командами, что host/Program.cs,
// и сама отдаёт файлы web/. Здесь проверяется, что она ничего из этого не забыла.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = p => readFileSync(join(root, p), 'utf8');
const files = (dir, out = []) => { for (const f of readdirSync(dir)) { const p = join(dir, f); statSync(p).isDirectory() ? files(p, out) : out.push(p); } return out; };

describe('mac: app shell', () => {
  const host = read('mac/ChessCoach/Host.swift');
  const handler = read('mac/ChessCoach/SchemeHandler.swift');
  const win = read('mac/ChessCoach/MainWindowController.swift');

  it('handles every command the Windows host handles, except auto-update', () => {
    const cs = read('host/Program.cs');
    const win32 = new Set([...cs.matchAll(/cmd == "([a-z]+)"/g)].map(m => m[1]).filter(c => !c.startsWith('upd')));
    const mac = new Set([...host.matchAll(/case "([a-z]+)"/g)].map(m => m[1]));
    const missing = [...win32].filter(c => !mac.has(c));
    assert.deepEqual(missing, [], 'нет команд: ' + missing.join(', '));
  });

  it('answers with the same messages the page listens for', () => {
    for (const m of ['env ', 'data ', 'gamean ', 'gamesaved ', 'saved', 'savefail ', 'maiaexit', 'enginefail ', 'enginefailw ', '"exit"', 'exitw ', 'uciw ', 'maiauci ', 'cc ', 'li ', 'ai '])
      assert.ok(host.includes(m), m);
  });

  it('knows the type of every file extension it bundles from web/', () => {
    const mime = new Set([...handler.matchAll(/"([a-z0-9]+)":\s*"[^"]+"/g)].map(m => m[1]));
    const exts = new Set(files(join(root, 'web')).map(f => extname(f).slice(1).toLowerCase()).filter(Boolean));
    const missing = [...exts].filter(e => !mime.has(e));
    assert.deepEqual(missing, [], 'нет типа для: ' + missing.join(', '));
  });

  it('keeps requests inside the web folder', () => assert.match(handler, /hasPrefix\(root\.path \+ "\/"\)/));

  it('gives the page the WebView2 bridge with the mac flag', () => {
    assert.match(win, /window\.chrome = Object\.assign\(window\.chrome \|\| \{\}, \{ webview: wv \}\)/);
    assert.match(win, /mac: true/);
    assert.match(win, /injectionTime: \.atDocumentStart/);
    assert.match(win, /messageHandlers\.host\.postMessage/);
  });

  it('opens the same two links from the about dialog as Windows', () => {
    assert.ok(host.includes('arg == "https://github.com/makquella/chesscoach" || arg == "https://stockfishchess.org"'));
  });

  it('validates nick and game ids like the Windows host', () => {
    assert.ok(host.includes('^[A-Za-z0-9_-]{1,40}/games/(archives|\\\\d{4}/\\\\d{2})\\\\z'));
    assert.ok(host.includes('^[A-Za-z0-9_-]{1,100}\\\\z'));
  });

  it('bundles the same web files as the Windows exe (no WASM engine or browser Maia)', () => {
    const sh = read('mac/build.sh');
    assert.match(sh, /--exclude '\/sf\/' --exclude '\/maia\/' --exclude '_headers'/);
    assert.match(sh, /vendor\/licenses/);
    assert.match(sh, /codesign --force --sign -/);
    assert.match(sh, /mac\/dmg\.sh/);
  });

  it('packs a dmg with the app and an Applications shortcut to drag it to', () => {
    const sh = read('mac/dmg.sh');
    assert.match(sh, /ln -s \/Applications/);
    assert.match(sh, /item "ChessCoach\.app"/);
    assert.match(sh, /-format UDZO/);
  });
});

describe('mac: page side', () => {
  it('hides the Windows title bar, splash and updater on Mac', () => {
    assert.match(read('web/theme.js'), /window\.chrome\?\.webview && !window\.chrome\.webview\.mac/);
    const app = read('web/app.js');
    assert.match(app, /Titlebar\.init\(\{ host, isBrowser: BROWSER \|\| MAC \}\)/);
    assert.match(app, /Updater\.init\(\{ host, flushSave, isBrowser: BROWSER \|\| MAC \}\)/);
  });
});
