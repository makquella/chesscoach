import AppKit
import WebKit

// Окно с интерфейсом. Шапку с кнопками окна рисует система: веб-страница узнаёт Mac по window.chrome.webview.mac
// и не показывает свою (как в программе для Windows).
final class MainWindowController: NSWindowController, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    let host = Host()
    private var webView: WKWebView!

    // Тот же мост, что даёт WebView2: window.chrome.webview.postMessage и addEventListener('message').
    // Оболочка присылает сообщения пачками через window.__ccRecv([...]).
    static let bridge = """
    (() => {
      const subs = [];
      const wv = {
        mac: true,
        postMessage(s) { window.webkit.messageHandlers.host.postMessage(String(s)); },
        addEventListener(t, f) { if (t === 'message' && typeof f === 'function') subs.push(f); },
        removeEventListener(t, f) { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); }
      };
      window.chrome = Object.assign(window.chrome || {}, { webview: wv });
      window.__ccRecv = a => { for (const s of a) for (const f of subs.slice()) { try { f({ data: s }); } catch (e) { console.error(e); } } };
    })();
    """

    init() {
        let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = NSSize(width: min(1360, screen.width), height: min(860, screen.height))
        let win = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        win.title = "Chess Coach"
        win.titlebarAppearsTransparent = true
        win.minSize = NSSize(width: min(940, screen.width), height: min(620, screen.height))
        win.center()
        win.setFrameAutosaveName("ChessCoachMain")
        win.tabbingMode = .disallowed
        win.collectionBehavior.insert(.fullScreenPrimary)
        super.init(window: win)
        win.delegate = self

        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(SchemeHandler(), forURLScheme: SchemeHandler.scheme)
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.websiteDataStore = .default()
        let uc = cfg.userContentController
        uc.addUserScript(WKUserScript(source: Self.bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        uc.add(WeakHandler(host), name: "host")

        webView = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: cfg)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = false
        webView.allowsMagnification = false
        webView.setValue(false, forKey: "drawsBackground")
        webView.autoresizingMask = [.width, .height]
        // Инспектор Safari для отладки: defaults write com.makquella.chesscoach.mac Inspectable -bool YES
        if #available(macOS 13.3, *) { webView.isInspectable = UserDefaults.standard.bool(forKey: "Inspectable") }
        win.contentView = webView
        host.attach(webView: webView, window: win)
        host.applyTheme()
        let q = (host.dark ? "black" : "white")
        webView.load(URLRequest(url: URL(string: "\(SchemeHandler.scheme)://\(SchemeHandler.host)/index.html?\(q)")!))
        if let out = ProcessInfo.processInfo.environment["CC_SELFTEST"], !out.isEmpty { SelfTest(webView: webView, out: out).start() }
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    // Внешние ссылки (chess.com, Lichess, GitHub) открываются в браузере, своё — внутри окна.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        let s = url.scheme ?? ""
        if s == SchemeHandler.scheme || s == "blob" || s == "data" || s == "about" {
            decisionHandler(.allow)
        } else if ["http", "https", "mailto"].contains(s) {
            if action.targetFrame?.isMainFrame ?? true { NSWorkspace.shared.open(url); decisionHandler(.cancel) }
            else { decisionHandler(.allow) }
        } else {
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    // Ссылки с target=_blank.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, ["http", "https"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url) }
        return nil
    }

    // Процесс страницы упал: открываем её заново, данные в файлах.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { host.pageReset(); webView.reload() }

    // alert(), confirm() и prompt() со страницы.
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK")
        a.beginSheetModal(for: window!) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message
        a.addButton(withTitle: "OK"); a.addButton(withTitle: Lang.t("Отмена", "Cancel", "Скасувати"))
        a.beginSheetModal(for: window!) { r in completionHandler(r == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = NSAlert(); a.messageText = prompt
        let f = NSTextField(frame: NSRect(x: 0, y: 0, width: 300, height: 24)); f.stringValue = defaultText ?? ""
        a.accessoryView = f
        a.addButton(withTitle: "OK"); a.addButton(withTitle: Lang.t("Отмена", "Cancel", "Скасувати"))
        a.beginSheetModal(for: window!) { r in completionHandler(r == .alertFirstButtonReturn ? f.stringValue : nil) }
    }

    // «Загрузить из файла» (резервная копия, PGN).
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = parameters.allowsMultipleSelection
        p.canChooseDirectories = false
        p.canChooseFiles = true
        p.beginSheetModal(for: window!) { r in completionHandler(r == .OK ? p.urls : nil) }
    }

    // «Сохранить в файл»: страница скачивает файл, а куда положить, спрашиваем окном сохранения.
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let p = NSSavePanel()
        p.nameFieldStringValue = suggestedFilename.isEmpty ? "chesscoach.json" : suggestedFilename
        p.canCreateDirectories = true
        p.beginSheetModal(for: window!) { r in
            guard r == .OK, let url = p.url else { completionHandler(nil); return }
            // WKDownload не перезаписывает файл сам: если пользователь согласился заменить, убираем старый.
            try? FileManager.default.removeItem(at: url)
            completionHandler(url)
        }
    }

    func downloadDidFinish(_ download: WKDownload) {}
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {}

    func windowWillClose(_ notification: Notification) { host.shutdown() }
}

// WKUserContentController держит обработчик сильной ссылкой: прокладка, чтобы не было цикла.
final class WeakHandler: NSObject, WKScriptMessageHandler {
    private weak var target: Host?
    init(_ t: Host) { target = t }
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let s = message.body as? String else { return }
        target?.onMessage(s)
    }
}
