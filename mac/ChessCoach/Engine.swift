import Foundation

// Процесс движка (Stockfish или Lc0) с чтением ответов в своём потоке, как RegisterEngine в Program.cs.
final class Engine {
    private let proc = Process()
    private let input = Pipe(), output = Pipe(), errors = Pipe()
    private var errLines: [String] = []
    private let errLock = NSLock()
    private let errDone = DispatchSemaphore(value: 0)

    init(exe: URL, args: [String]) throws {
        proc.executableURL = exe
        proc.arguments = args
        proc.currentDirectoryURL = exe.deletingLastPathComponent()
        proc.standardInput = input
        proc.standardOutput = output
        proc.standardError = errors
        try proc.run()
    }

    // Отбор строк тот же, что в Program.cs: в Stockfish только info с pv и без lowerbound/upperbound,
    // у Lc0 — всё, кроме currmove. Пул (buffer) копит info по multipv и отдаёт их пачкой вместе с bestmove.
    static func forwardUci(_ line: String) -> Bool {
        if !line.hasPrefix("info ") { return true }
        return line.contains(" pv ") && !line.contains(" lowerbound ") && !line.contains(" upperbound ")
    }

    static func multiPv(_ line: String) -> Int {
        guard let r = line.range(of: "\\bmultipv (\\d+)\\b", options: .regularExpression) else { return 1 }
        return Int(line[r].split(separator: " ").last ?? "1") ?? 1
    }

    func start(prefix: String, exit: String, filterUci: Bool, buffer: Bool, lines: @escaping ([String]) -> Void, ended: @escaping (String, String) -> Void) {
        let errFd = errors.fileHandleForReading.fileDescriptor
        Thread.detachNewThread { [self] in
            Engine.readLines(errFd) { batch in
                self.errLock.lock()
                for l in batch where !l.trimmingCharacters(in: .whitespaces).isEmpty {
                    if self.errLines.count >= 15 { self.errLines.removeFirst() }
                    self.errLines.append(l)
                }
                self.errLock.unlock()
            }
            self.errDone.signal()
        }
        let outFd = output.fileHandleForReading.fileDescriptor
        Thread.detachNewThread { [self] in
            var latest: [Int: String] = [:]
            Engine.readLines(outFd) { batch in
                var out: [String] = []
                for line in batch {
                    let pass = filterUci ? Engine.forwardUci(line) : !line.contains(" currmove ")
                    if !pass { continue }
                    if buffer {
                        if line.hasPrefix("info ") { latest[Engine.multiPv(line)] = prefix + line; continue }
                        if line.hasPrefix("bestmove") {
                            for k in latest.keys.sorted() { out.append(latest[k]!) }
                            latest.removeAll()
                            out.append(prefix + line)
                            continue
                        }
                    }
                    out.append(prefix + line)
                }
                if !out.isEmpty { lines(out) }
            }
            _ = self.errDone.wait(timeout: .now() + 0.2)
            self.errLock.lock(); let errs = self.errLines; self.errLock.unlock()
            let last = errs.last ?? ""
            ended(last.isEmpty ? exit : exit + " " + last, errs.joined(separator: "\n"))
        }
    }

    // Читает строки из канала до его закрытия; каждый прочитанный кусок отдаётся одной пачкой строк.
    private static func readLines(_ fd: Int32, _ each: ([String]) -> Void) {
        var buf = [UInt8](repeating: 0, count: 65536)
        var acc = [UInt8]()
        while true {
            let n = read(fd, &buf, buf.count)
            if n < 0 { if errno == EINTR { continue }; break }
            if n == 0 { break }
            acc.append(contentsOf: buf[0..<n])
            var batch: [String] = []
            var start = 0
            for i in 0..<acc.count where acc[i] == 10 {
                var end = i
                if end > start && acc[end - 1] == 13 { end -= 1 }
                batch.append(String(decoding: acc[start..<end], as: UTF8.self))
                start = i + 1
            }
            if start > 0 { acc.removeFirst(start) }
            if !batch.isEmpty { each(batch) }
        }
        if !acc.isEmpty { each([String(decoding: acc, as: UTF8.self)]) }
    }

    func write(_ line: String) {
        guard proc.isRunning else { return }
        try? input.fileHandleForWriting.write(contentsOf: Data((line + "\n").utf8))
    }

    // Просит движок выйти и закрывает его stdin (Stockfish и Lc0 при этом завершаются сами).
    func quit() {
        write("quit")
        try? input.fileHandleForWriting.close()
    }

    func waitOrTerminate(seconds: Double) {
        let until = Date().addingTimeInterval(seconds)
        while proc.isRunning && Date() < until { usleep(10_000) }
        if proc.isRunning { proc.terminate() }
    }

    func kill() { quit(); waitOrTerminate(seconds: 0.5) }
}
