import AppKit
import WebKit

struct HostError: LocalizedError {
    let msg: String
    init(_ m: String) { msg = m }
    var errorDescription: String? { msg }
}

// Оболочка на стороне Mac: те же текстовые команды, что разбирает host/Program.cs (OnMessage), и те же ответы.
// tests/mac.test.js проверяет, что здесь есть каждая команда из Program.cs, кроме автообновления.
final class Host {
    private weak var webView: WKWebView?
    private weak var window: NSWindow?
    private var outbox: [String] = []
    private var flushScheduled = false
    private var engines: [String: Engine] = [:]
    private(set) var dark = false
    private var mode = "auto"
    private var down = false
    private let themeFile = Paths.data.appendingPathComponent("theme.txt")
    private let gamesDir = Paths.data.appendingPathComponent("games", isDirectory: true)
    private let saver: Saver

    init() {
        if let s = try? String(contentsOf: themeFile, encoding: .utf8) { mode = s.trimmingCharacters(in: .whitespacesAndNewlines) }
        dark = mode == "black" || (mode != "white" && Host.systemDark())
        saver = Saver(dataFile: Paths.data.appendingPathComponent("data.json"), gamesDir: gamesDir)
        saver.reply = { [weak self] s in DispatchQueue.main.async { self?.send(s) } }
    }

    func attach(webView: WKWebView, window: NSWindow) { self.webView = webView; self.window = window }

    static func systemDark() -> Bool { UserDefaults.standard.string(forKey: "AppleInterfaceStyle") == "Dark" }

    func applyTheme() {
        let c = dark ? NSColor(srgbRed: 13 / 255, green: 13 / 255, blue: 14 / 255, alpha: 1) : NSColor(srgbRed: 251 / 255, green: 251 / 255, blue: 250 / 255, alpha: 1)
        window?.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        window?.backgroundColor = c
        webView?.underPageBackgroundColor = c
    }

    // MARK: сообщения странице

    // Сообщения копятся и уходят одной пачкой за проход цикла событий: строк от движка бывают сотни в секунду.
    func send(_ s: String) {
        if down { return }
        outbox.append(s)
        if !flushScheduled { flushScheduled = true; DispatchQueue.main.async { self.flush() } }
    }

    private func flush() {
        flushScheduled = false
        guard !outbox.isEmpty else { return }
        let batch = outbox; outbox = []
        deliver(batch, done: nil)
    }

    private func deliver(_ batch: [String], done: (() -> Void)?) {
        guard let wv = webView, let json = try? JSONSerialization.data(withJSONObject: batch), let js = String(data: json, encoding: .utf8) else { done?(); return }
        wv.evaluateJavaScript("window.__ccRecv && window.__ccRecv(" + js + ")") { _, _ in done?() }
    }

    // Партии при запуске уходят кусками, и следующий кусок ждёт, пока страница разберёт предыдущий.
    private func postAndWait(_ msgs: [String]) -> Bool {
        let sem = DispatchSemaphore(value: 0)
        var ok = false
        DispatchQueue.main.async {
            if self.down { sem.signal(); return }
            if !self.outbox.isEmpty { self.flush() }
            self.deliver(msgs) { ok = true; sem.signal() }
        }
        return sem.wait(timeout: .now() + 60) == .success && ok
    }

    // MARK: команды страницы

    func onMessage(_ m: String) {
        let sp = m.firstIndex(of: " ")
        let cmd = sp.map { String(m[..<$0]) } ?? m
        let arg = sp.map { String(m[m.index(after: $0)...]) } ?? ""
        do {
            switch cmd {
            case "hello":
                pageReset()
                let cores = ProcessInfo.processInfo.activeProcessorCount
                send("env \(cores) \(min(8, max(1, cores - 2)))")
                DispatchQueue.global(qos: .userInitiated).async { self.loadAndSendInitialData() }
            case "openlink":
                // Только две ссылки из окна «О программе»: исходный код ChessCoach и сайт Stockfish.
                if arg == "https://github.com/makquella/chesscoach" || arg == "https://stockfishchess.org", let u = URL(string: arg) { NSWorkspace.shared.open(u) }
            case "engine": try startEngine("sf", exe: Paths.bin.appendingPathComponent("stockfish"), args: [], prefix: "uci ", exit: "exit", filterUci: true, buffer: false)
            case "uci": write("sf", arg)
            case "enginew":
                let id = arg.trimmingCharacters(in: .whitespaces)
                guard Host.validWorker(id) else { throw HostError(Lang.t("неверный номер процесса движка", "invalid engine process number", "неправильний номер процесу рушія")) }
                try startEngine("sf" + id, exe: Paths.bin.appendingPathComponent("stockfish"), args: [], prefix: "uciw \(id) ", exit: "exitw \(id)", filterUci: true, buffer: true)
            case "uciw":
                guard let i = arg.firstIndex(of: " ") else { break }
                let id = String(arg[..<i])
                if Host.validWorker(id) { write("sf" + id, String(arg[arg.index(after: i)...])) }
            case "stopw":
                let id = arg.trimmingCharacters(in: .whitespaces)
                if Host.validWorker(id) { stopEngine("sf" + id) }
            case "maia": try startMaia(arg)
            case "maianet": write("maia", "setoption name WeightsFile value " + (try net(arg)).path)
            case "maiauci": write("maia", arg)
            case "winmin": window?.miniaturize(nil)
            case "winmax": window?.zoom(nil)
            case "winclose": window?.performClose(nil)
            case "theme": setTheme(arg)
            case "lang": try? arg.trimmingCharacters(in: .whitespaces).write(to: Paths.data.appendingPathComponent("lang.txt"), atomically: true, encoding: .utf8)
            case "cc": fetchChessCom(arg)
            case "li": fetchLichess(arg)
            case "ai": fetchAi(arg)
            case "save": saver.save(arg)
            case "savegame":
                guard let i = arg.firstIndex(of: " ") else { break }
                let id = String(arg[..<i]), json = String(arg[arg.index(after: i)...])
                if Host.safeId(id) && Host.looksComplete(json) { saver.saveGame(id, json) }
            case "delgame":
                let id = arg.trimmingCharacters(in: .whitespaces)
                if Host.safeId(id) { saver.deleteGame(id) }
            default: break // updmode, updcheck и прочее автообновление: на Mac его нет, обновление — новым архивом из релиза.
            }
        } catch {
            let msg = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            let pref = ["save", "savegame", "delgame"].contains(cmd) ? "savefail "
                : cmd.hasPrefix("maia") ? "maiaexit "
                : cmd == "enginew" ? "enginefailw " + arg.trimmingCharacters(in: .whitespaces) + " "
                : "enginefail "
            send(pref + msg)
        }
    }

    private func setTheme(_ arg: String) {
        let p = arg.split(separator: " ").map(String.init)
        guard p.count == 2 else { return }
        dark = p[1] == "black"
        if p[0] != mode || !FileManager.default.fileExists(atPath: themeFile.path) {
            mode = p[0]
            try? mode.write(to: themeFile, atomically: true, encoding: .utf8)
        }
        applyTheme()
    }

    static func validWorker(_ id: String) -> Bool { if let n = Int(id) { return n >= 0 && n < 8 } else { return false } }
    static func safeId(_ id: String) -> Bool { id.range(of: "^[A-Za-z0-9_-]{1,100}\\z", options: .regularExpression) != nil }
    static func looksComplete(_ s: String) -> Bool { let t = s.trimmingCharacters(in: .whitespacesAndNewlines); return t.hasPrefix("{") && t.hasSuffix("}") }

    // MARK: движки

    private func net(_ level: String) throws -> URL {
        guard level.range(of: "^1[1-9]00\\z", options: .regularExpression) != nil else { throw HostError(Lang.t("нет такого уровня Maia", "no such Maia level", "немає такого рівня Maia")) }
        return Paths.resources.appendingPathComponent("maia/maia-\(level).pb.gz")
    }

    // arg: "gpu 1500" или "cpu 1500". На Mac видеокарта — бэкенд Metal, процессор — BLAS (Accelerate).
    // Температура 1.0: вероятности ходов ровно те, на которых сеть обучена.
    private func startMaia(_ arg: String) throws {
        let p = arg.split(separator: " ").map(String.init)
        guard p.count == 2 else { throw HostError(Lang.t("неверный запрос", "invalid request", "неправильний запит")) }
        let lc0 = Paths.bin.appendingPathComponent("lc0")
        // Lc0 собран только для Apple Silicon: на Mac с Intel сразу говорим понятными словами, а не «Bad CPU type».
        #if arch(x86_64)
        let native = false
        #else
        let native = true
        #endif
        guard native, FileManager.default.isExecutableFile(atPath: lc0.path) else { throw HostError(Lang.t("Maia на Mac работает только на Apple Silicon (M1 и новее)", "On Mac, Maia needs Apple Silicon (M1 or newer)", "Maia на Mac працює лише на Apple Silicon (M1 і новіших)")) }
        try startEngine("maia", exe: lc0, args: ["--backend=" + (p[0] == "gpu" ? "metal" : "blas"), "--verbose-move-stats", "--policy-softmax-temp=1.0", "--weights=" + (try net(p[1])).path],
                        prefix: "maiauci ", exit: "maiaexit", filterUci: false, buffer: false)
    }

    private func startEngine(_ tag: String, exe: URL, args: [String], prefix: String, exit: String, filterUci: Bool, buffer: Bool) throws {
        stopEngine(tag)
        guard FileManager.default.isExecutableFile(atPath: exe.path) else { throw HostError(Lang.t("нет файла ", "missing file ", "немає файлу ") + exe.lastPathComponent) }
        let e = try Engine(exe: exe, args: args)
        engines[tag] = e
        e.start(prefix: prefix, exit: exit, filterUci: filterUci, buffer: buffer,
                lines: { [weak self, weak e] batch in
                    DispatchQueue.main.async { guard let self, let e, self.engines[tag] === e else { return }; for s in batch { self.send(s) } }
                },
                ended: { [weak self, weak e] msg, log in
                    if !log.isEmpty { Host.logError(tag, log) }
                    DispatchQueue.main.async { guard let self, let e, self.engines[tag] === e else { return }; self.send(msg) }
                })
    }

    private func write(_ tag: String, _ line: String) { engines[tag]?.write(line) }

    private func stopEngine(_ tag: String) {
        guard let e = engines.removeValue(forKey: tag) else { return }
        DispatchQueue.global(qos: .utility).async { e.kill() }
    }

    // Страница загрузилась заново или упала: движки прежней страницы никому не нужны.
    func pageReset() {
        let list = Array(engines.values); engines.removeAll()
        if !list.isEmpty { DispatchQueue.global(qos: .utility).async { for e in list { e.kill() } } }
    }

    func shutdown() {
        if down { return }
        down = true
        saver.waitIdle(seconds: 5)
        let list = Array(engines.values); engines.removeAll()
        for e in list { e.quit() }
        for e in list { e.waitOrTerminate(seconds: 0.3) }
    }

    static func logError(_ tag: String, _ text: String) {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd HH:mm:ss"
        try? (f.string(from: Date()) + " [" + tag + "]\n" + text + "\n").write(to: Paths.data.appendingPathComponent("last-error.log"), atomically: true, encoding: .utf8)
    }

    // MARK: данные

    private func loadAndSendInitialData() {
        if let files = try? FileManager.default.contentsOfDirectory(at: gamesDir, includingPropertiesForKeys: nil) {
            var chunk: [String] = [], chars = 0
            for f in files where f.pathExtension == "json" {
                let id = f.deletingPathExtension().lastPathComponent
                guard Host.safeId(id), let s = try? String(contentsOf: f, encoding: .utf8), Host.looksComplete(s) else { continue }
                let msg = "gamean \(id) \(s)"
                chunk.append(msg); chars += msg.utf16.count
                if chunk.count >= 12 || chars >= 512 * 1024 {
                    if !postAndWait(chunk) { return }
                    chunk = []; chars = 0
                }
            }
            if !chunk.isEmpty && !postAndWait(chunk) { return }
        }
        let data = saver.loadData()
        DispatchQueue.main.async { self.send("data " + data) }
    }

    // MARK: сеть: открытые API chess.com и Lichess, только чтение и только по нику игрока

    private static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        c.timeoutIntervalForRequest = 40
        c.httpAdditionalHeaders = ["User-Agent": "ChessCoach/1.0", "Cache-Control": "no-cache"]
        return URLSession(configuration: c)
    }()

    private func fetch(_ req: URLRequest, prefix: String, bodyOnError: Bool) {
        Host.session.dataTask(with: req) { data, resp, err in
            let r: String
            if let err { r = "0 " + err.localizedDescription }
            else {
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                let ok = (200..<300).contains(code)
                r = "\(code) " + (ok || bodyOnError ? String(decoding: data ?? Data(), as: UTF8.self) : "")
            }
            DispatchQueue.main.async { self.send(prefix + r) }
        }.resume()
    }

    private func split2(_ arg: String) -> (String, String)? {
        guard let i = arg.firstIndex(of: " ") else { return nil }
        return (String(arg[..<i]), String(arg[arg.index(after: i)...]))
    }

    private func fetchChessCom(_ arg: String) {
        guard let sp = split2(arg) else { return }
        let (id, path) = sp
        guard path.range(of: "^[A-Za-z0-9_-]{1,40}/games/(archives|\\d{4}/\\d{2})\\z", options: .regularExpression) != nil,
              let url = URL(string: "https://api.chess.com/pub/player/" + path.lowercased()) else {
            send("cc \(id) 0 " + Lang.t("неверный ник", "invalid username", "неправильний нік")); return
        }
        fetch(URLRequest(url: url), prefix: "cc \(id) ", bodyOnError: false)
    }

    // Lichess: выгрузка партий игрока в NDJSON. Пропускаем только ник и нужные параметры.
    private static let liParam = "^(since|until|max)=\\d{1,15}\\z|^perfType=[A-Za-z,]{1,80}\\z|^(pgnInJson|clocks|opening)=(true|false)\\z|^evals=false\\z"
    private func fetchLichess(_ arg: String) {
        guard let sp = split2(arg) else { return }
        let (id, path) = sp
        let parts = path.split(separator: "?", maxSplits: 1).map(String.init)
        let nick = parts.first ?? "", query = parts.count > 1 ? parts[1] : ""
        guard nick.range(of: "^[A-Za-z0-9_-]{2,30}\\z", options: .regularExpression) != nil else { send("li \(id) 0 " + Lang.t("неверный ник", "invalid username", "неправильний нік")); return }
        for p in query.split(separator: "&") where String(p).range(of: Host.liParam, options: .regularExpression) == nil {
            send("li \(id) 0 " + Lang.t("неверный параметр запроса", "invalid request parameter", "неправильний параметр запиту")); return
        }
        guard let url = URL(string: "https://lichess.org/api/games/user/" + nick + (query.isEmpty ? "" : "?" + query)) else { return }
        var req = URLRequest(url: url)
        req.setValue("application/x-ndjson", forHTTPHeaderField: "Accept")
        fetch(req, prefix: "li \(id) ", bodyOnError: false)
    }

    // Необязательный ИИ-тренер: разрешены только https:// и локальный http:// (localhost / 127.0.0.1).
    private func fetchAi(_ arg: String) {
        let p = arg.split(separator: " ", maxSplits: 3, omittingEmptySubsequences: false).map(String.init)
        guard let id = p.first, !id.isEmpty else { return }
        guard p.count == 4 else { send("ai \(id) 0 " + Lang.t("неверный запрос", "invalid request", "неправильний запит")); return }
        guard let url = URL(string: p[1]), let scheme = url.scheme?.lowercased(),
              scheme == "https" || (scheme == "http" && ["localhost", "127.0.0.1"].contains(url.host?.lowercased() ?? "")) else {
            send("ai \(id) 0 " + Lang.t("разрешены только https:// или http://localhost", "only https:// or http://localhost are allowed", "дозволено лише https:// або http://localhost")); return
        }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        req.httpBody = Data(p[3].utf8)
        if p[2] != "-" {
            guard let d = Data(base64Encoded: p[2]), let auth = String(data: d, encoding: .utf8), !auth.contains("\n"), !auth.contains("\r") else {
                send("ai \(id) 0 " + Lang.t("неверный заголовок Authorization", "invalid Authorization header", "неправильний заголовок Authorization")); return
            }
            req.setValue(auth, forHTTPHeaderField: "Authorization")
        }
        fetch(req, prefix: "ai \(id) ", bodyOnError: true)
    }
}

// Запись data.json и разборов партий в фоне, по одной операции за раз, как FlushSaves в Program.cs.
final class Saver {
    private let dataFile: URL, gamesDir: URL
    private let lock = NSLock()
    private var pendingJson: String?
    private var games: [String: String] = [:]
    private var deletes = Set<String>()
    private var saving = false
    private let idle = DispatchGroup()
    private let queue = DispatchQueue(label: "chesscoach.save", qos: .utility)
    var reply: (String) -> Void = { _ in }

    init(dataFile: URL, gamesDir: URL) { self.dataFile = dataFile; self.gamesDir = gamesDir }

    func loadData() -> String {
        for u in [dataFile, dataFile.appendingPathExtension("bak")] {
            if let s = try? String(contentsOf: u, encoding: .utf8), Host.looksComplete(s) { return s }
        }
        return "{}"
    }

    func save(_ json: String) { lock.lock(); pendingJson = json; ensureLocked(); lock.unlock() }
    func saveGame(_ id: String, _ json: String) { lock.lock(); deletes.remove(id); games[id] = json; ensureLocked(); lock.unlock() }
    func deleteGame(_ id: String) { lock.lock(); games.removeValue(forKey: id); deletes.insert(id); ensureLocked(); lock.unlock() }

    func waitIdle(seconds: Double) { _ = idle.wait(timeout: .now() + seconds) }

    private func ensureLocked() {
        if saving { return }
        saving = true
        idle.enter()
        queue.async { self.flush() }
    }

    private func flush() {
        while true {
            lock.lock()
            if pendingJson == nil && games.isEmpty && deletes.isEmpty { saving = false; lock.unlock(); idle.leave(); return }
            let json = pendingJson, g = games, d = deletes
            pendingJson = nil; games = [:]; deletes = []
            lock.unlock()
            do {
                if !g.isEmpty || !d.isEmpty {
                    try FileManager.default.createDirectory(at: gamesDir, withIntermediateDirectories: true)
                    for id in d { try? FileManager.default.removeItem(at: gamesDir.appendingPathComponent(id + ".json")) }
                    for (id, s) in g {
                        let path = gamesDir.appendingPathComponent(id + ".json")
                        try Saver.writeAtomic(s, to: path)
                        // Только после записи на диск страница уберёт этот разбор из data.json.
                        reply("gamesaved " + id)
                    }
                }
                if let json {
                    let tmp = dataFile.appendingPathExtension("tmp"), bak = dataFile.appendingPathExtension("bak")
                    try Data(json.utf8).write(to: tmp)
                    if FileManager.default.fileExists(atPath: dataFile.path) {
                        _ = unlink(bak.path)
                        guard rename(dataFile.path, bak.path) == 0 else { throw HostError(String(cString: strerror(errno))) }
                    }
                    guard rename(tmp.path, dataFile.path) == 0 else { throw HostError(String(cString: strerror(errno))) }
                    reply("saved")
                }
            } catch {
                let msg = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
                Host.logError("save", msg)
                reply("savefail " + msg)
            }
        }
    }

    static func writeAtomic(_ s: String, to path: URL) throws {
        let tmp = path.appendingPathExtension("tmp")
        try Data(s.utf8).write(to: tmp)
        guard rename(tmp.path, path.path) == 0 else { throw HostError(String(cString: strerror(errno))) }
    }
}
