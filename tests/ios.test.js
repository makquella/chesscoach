// Приложение для iPhone: оболочка WKWebView отдаёт файлы web/ сама, поэтому каждое их расширение
// должно быть в её таблице типов, иначе модуль, wasm или звук не загрузится.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = p => readFileSync(join(root, p), 'utf8');
const files = (dir, out = []) => { for (const f of readdirSync(dir)) { const p = join(dir, f); statSync(p).isDirectory() ? files(p, out) : out.push(p); } return out; };

describe('ios: app shell', () => {
  const handler = read('ios/ChessCoach/BundleSchemeHandler.swift');
  const mime = new Set([...handler.matchAll(/"([a-z0-9]+)":\s*"[^"]+"/g)].map(m => m[1]));

  it('knows the type of every file extension in web/', () => {
    const exts = new Set(files(join(root, 'web')).map(f => extname(f).slice(1).toLowerCase()).filter(Boolean));
    const missing = [...exts].filter(e => !mime.has(e));
    assert.deepEqual(missing, [], 'нет типа для: ' + missing.join(', '));
  });

  it('serves wasm and modules with the types browsers require', () => {
    assert.match(handler, /"wasm":\s*"application\/wasm"/);
    assert.match(handler, /"js":\s*"text\/javascript/);
  });

  it('keeps requests inside the web folder', () => assert.match(handler, /hasPrefix\(root\.path \+ "\/"\)/));

  it('bundles web/ and the Swift sources in the Xcode project', () => {
    const spec = read('ios/project.yml');
    assert.match(spec, /path: \.\.\/web\r?\n\s+name: web\r?\n\s+type: folder/);
    for (const f of ['AppDelegate.swift', 'WebViewController.swift', 'BundleSchemeHandler.swift']) assert.ok(existsSync(join(root, 'ios/ChessCoach', f)), f);
  });

  it('loads the page from the bundled scheme, not from the internet', () => {
    const vc = read('ios/ChessCoach/WebViewController.swift');
    assert.match(vc, /setURLSchemeHandler\(BundleSchemeHandler\(\)/);
    assert.match(vc, /\/index\.html/);
  });

  it('has a 1024×1024 app icon', () => {
    const png = readFileSync(join(root, 'ios/ChessCoach/Assets.xcassets/AppIcon.appiconset/icon-1024.png'));
    assert.equal(png.readUInt32BE(16), 1024); assert.equal(png.readUInt32BE(20), 1024);
  });

  it('build checks files that really exist in web/', () => {
    const wf = read('.github/workflows/ios.yml');
    for (const m of wf.matchAll(/\$app\/web\/([\w./-]+)/g)) assert.ok(existsSync(join(root, 'web', m[1])), m[1]);
  });
});
