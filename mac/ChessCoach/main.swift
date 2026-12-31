import AppKit

// Точка входа ChessCoach для macOS: одно окно с тем же веб-интерфейсом, что в ChessCoach.exe.
// Разговор со страницей тот же, что у host/Program.cs (см. Host.swift), поэтому web/ работает как в программе для Windows:
// родной Stockfish, Maia через Lc0, данные в файлах.

// Движок может завершиться, пока мы пишем ему в stdin: без этого запись в закрытый канал убила бы приложение.
signal(SIGPIPE, SIG_IGN)

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
