import AppKit
import WebKit

// Проверка собранного приложения в CI (mac/selftest.sh): CC_SELFTEST=файл.json запускает окно, ждёт готовности интерфейса,
// гоняет через тот же мост Stockfish, Maia на обоих бэкендах, сохранение и chess.com, снимает окно в PNG и выходит.
final class SelfTest {
    private let webView: WKWebView
    private let out: String
    private var tries = 0

    init(webView: WKWebView, out: String) { self.webView = webView; self.out = out }

    static let script = """
    const wv = window.chrome.webview, r = { ui: {}, steps: {} };
    const listen = (pred, ms, keep) => new Promise((ok, bad) => {
      const seen = [];
      const f = e => { const s = String(e.data); if (keep && keep(s)) seen.push(s); if (pred(s)) { done(); ok({ hit: s, seen }); } };
      const t = setTimeout(() => { done(); bad(new Error('timeout, seen: ' + seen.slice(-5).join(' | '))); }, ms);
      const done = () => { clearTimeout(t); wv.removeEventListener('message', f); };
      wv.addEventListener('message', f);
    });
    const step = async (name, f) => { const t0 = Date.now(); try { r.steps[name] = { ok: true, ...(await f()), ms: Date.now() - t0 }; } catch (e) { r.steps[name] = { ok: false, error: String(e && e.message || e), ms: Date.now() - t0 }; } };
    r.ui = {
      mac: !!wv.mac, winApp: document.documentElement.classList.contains('win-app'), wctl: !!document.getElementById('wctl'),
      header: !!document.querySelector('header'), nav: document.querySelectorAll('nav button').length, title: document.title,
      lang: document.documentElement.lang, text: (document.querySelector('main') || document.body).innerText.slice(0, 300)
    };
    await step('stockfish', async () => {
      let p = listen(s => s === 'uciw 7 uciok', 20000, s => s.startsWith('uciw 7 id name'));
      wv.postMessage('enginew 7'); wv.postMessage('uciw 7 uci');
      const id = (await p).seen[0] || '';
      p = listen(s => s.startsWith('uciw 7 bestmove'), 30000, s => s.startsWith('uciw 7 info'));
      wv.postMessage('uciw 7 position startpos moves e2e4'); wv.postMessage('uciw 7 go depth 16');
      const b = await p; wv.postMessage('stopw 7');
      return { id, best: b.hit, info: b.seen.slice(-1)[0] || '' };
    });
    for (const dev of ['cpu', 'gpu']) await step('maia-' + dev, async () => {
      let p = listen(s => s === 'maiauci uciok' || s.startsWith('maiaexit'), 30000, s => s.startsWith('maiauci id name'));
      wv.postMessage('maia ' + dev + ' 1500'); wv.postMessage('maiauci uci');
      const u = await p; if (u.hit.startsWith('maiaexit')) throw new Error(u.hit);
      p = listen(s => s.startsWith('maiauci bestmove') || s.startsWith('maiaexit'), 60000, s => s.includes('(P:'));
      wv.postMessage('maiauci position startpos'); wv.postMessage('maiauci go nodes 1');
      const b = await p; if (b.hit.startsWith('maiaexit')) throw new Error(b.hit);
      if (!b.seen.length) throw new Error('no (P:) lines');
      const top = b.seen.map(l => { const m = /info string (\\S+)\\s.*?\\(P:\\s*([\\d.]+)%\\)/.exec(l); return m ? [m[1], +m[2]] : null; })
        .filter(Boolean).sort((x, y) => y[1] - x[1]).slice(0, 3);
      return { id: u.seen[0] || '', best: b.hit, moves: b.seen.length, top };
    });
    await step('save', async () => {
      let p = listen(s => s === 'gamesaved selftest1' || s.startsWith('savefail'), 10000);
      wv.postMessage('savegame selftest1 {"selftest":1}');
      const g = await p; if (g.hit.startsWith('savefail')) throw new Error(g.hit);
      wv.postMessage('delgame selftest1');
      return { game: g.hit };
    });
    await step('chesscom', async () => {
      const p = listen(s => s.startsWith('cc 9999 '), 45000);
      wv.postMessage('cc 9999 hikaru/games/archives');
      const s = (await p).hit; return { status: s.split(' ')[2], bytes: s.length };
    });
    await step('bad-nick', async () => {
      const p = listen(s => s.startsWith('cc 9998 '), 5000);
      wv.postMessage('cc 9998 ../etc/games/archives');
      return { reply: (await p).hit };
    });
    // Весь путь как у пользователя: «Пример: партия Морфи» разбирается движком программы (основной процесс и пул),
    // разбор сохраняется в файл. Ждём ответа gamesaved на этот разбор.
    await step('review', async () => {
      const count = {}; const tally = e => { const k = String(e.data).split(' ')[0]; count[k] = (count[k] || 0) + 1; };
      wv.addEventListener('message', tally);
      try {
        const p = listen(s => s.startsWith('gamesaved ') && s !== 'gamesaved selftest1', 240000);
        const b = document.getElementById('sample'); if (!b) throw new Error('no sample button');
        b.click();
        const g = await p; await new Promise(ok => setTimeout(ok, 1500));
        return { saved: g.hit, messages: count, screen: (document.querySelector('main') || document.body).innerText.slice(0, 200) };
      } finally { wv.removeEventListener('message', tally); }
    });
    return JSON.stringify(r);
    """

    func start() { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.poll() } }

    private func poll() {
        tries += 1
        webView.evaluateJavaScript("!!window.ready") { v, _ in
            if (v as? Bool) == true { DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.run() } }
            else if self.tries > 120 { self.finish(["error": "interface not ready in 120 s"]) }
            else { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.poll() } }
        }
    }

    private func run() {
        webView.callAsyncJavaScript(Self.script, arguments: [:], in: nil, in: .page) { res in
            switch res {
            case .success(let v): self.snapshot(v as? String ?? "{}")
            case .failure(let e): self.finish(["error": "script: \(e)"])
            }
        }
    }

    private func snapshot(_ json: String) {
        // Снимок после проверок: на экране «Библиотека» или «Сегодня» в той теме, что выбрана.
        webView.takeSnapshot(with: nil) { img, _ in
            if let img, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) {
                try? png.write(to: URL(fileURLWithPath: self.out + ".png"))
            }
            try? json.write(toFile: self.out, atomically: true, encoding: .utf8)
            NSApp.terminate(nil)
        }
    }

    private func finish(_ d: [String: String]) {
        if let data = try? JSONSerialization.data(withJSONObject: d) { try? data.write(to: URL(fileURLWithPath: out)) }
        NSApp.terminate(nil)
    }
}
