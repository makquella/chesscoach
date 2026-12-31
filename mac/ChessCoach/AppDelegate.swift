import AppKit

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var controller: MainWindowController?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.mainMenu = makeMenu()
        let c = MainWindowController()
        controller = c
        c.showWindow(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { controller?.showWindow(nil) }
        return true
    }

    // Перед выходом дописываем сохранения и закрываем движки.
    func applicationWillTerminate(_ notification: Notification) { controller?.host.shutdown() }

    // Меню: без пунктов «Правка» в полях ввода не работают ⌘C, ⌘V и ⌘A.
    private func makeMenu() -> NSMenu {
        let t: (String, String, String) -> String = Lang.t
        let main = NSMenu()
        let appItem = NSMenuItem(); main.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: t("О программе Chess Coach", "About Chess Coach", "Про Chess Coach"), action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: t("Скрыть Chess Coach", "Hide Chess Coach", "Сховати Chess Coach"), action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let others = appMenu.addItem(withTitle: t("Скрыть остальные", "Hide Others", "Сховати інші"), action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        others.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(withTitle: t("Показать все", "Show All", "Показати всі"), action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: t("Завершить Chess Coach", "Quit Chess Coach", "Завершити Chess Coach"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let editItem = NSMenuItem(); main.addItem(editItem)
        let edit = NSMenu(title: t("Правка", "Edit", "Редагування"))
        edit.addItem(withTitle: t("Отменить", "Undo", "Скасувати"), action: Selector(("undo:")), keyEquivalent: "z")
        let redo = edit.addItem(withTitle: t("Повторить", "Redo", "Повторити"), action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        edit.addItem(.separator())
        edit.addItem(withTitle: t("Вырезать", "Cut", "Вирізати"), action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: t("Копировать", "Copy", "Копіювати"), action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: t("Вставить", "Paste", "Вставити"), action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: t("Выбрать все", "Select All", "Вибрати все"), action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit

        let viewItem = NSMenuItem(); main.addItem(viewItem)
        let view = NSMenu(title: t("Вид", "View", "Вигляд"))
        let fs = view.addItem(withTitle: t("Полноэкранный режим", "Enter Full Screen", "Повноекранний режим"), action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fs.keyEquivalentModifierMask = [.command, .control]
        viewItem.submenu = view

        let winItem = NSMenuItem(); main.addItem(winItem)
        let win = NSMenu(title: t("Окно", "Window", "Вікно"))
        win.addItem(withTitle: t("Свернуть", "Minimize", "Згорнути"), action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: t("Изменить масштаб", "Zoom", "Змінити масштаб"), action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        win.addItem(withTitle: t("Закрыть", "Close", "Закрити"), action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        winItem.submenu = win
        NSApp.windowsMenu = win
        return main
    }
}

// Язык надписей самой оболочки: тот, что выбран в интерфейсе (lang.txt), иначе язык системы, как в web/i18n.js.
enum Lang {
    static var code: String = {
        if let s = try? String(contentsOf: Paths.data.appendingPathComponent("lang.txt"), encoding: .utf8) {
            let l = s.trimmingCharacters(in: .whitespacesAndNewlines)
            if ["ru", "en", "uk"].contains(l) { return l }
        }
        let sys = String((Locale.preferredLanguages.first ?? "en").prefix(2))
        return sys == "uk" ? "uk" : ["ru", "be", "kk"].contains(sys) ? "ru" : "en"
    }()
    static var en: Bool { code == "en" }
    static func t(_ ru: String, _ en: String, _ uk: String) -> String { code == "en" ? en : code == "uk" ? uk : ru }
}

enum Paths {
    // ~/Library/Application Support/ChessCoach (для проверки в CI папку можно подменить CC_DATA_DIR).
    static let data: URL = {
        let u: URL
        if let d = ProcessInfo.processInfo.environment["CC_DATA_DIR"], !d.isEmpty { u = URL(fileURLWithPath: d, isDirectory: true) }
        else { u = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("ChessCoach", isDirectory: true) }
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
        return u
    }()
    static let resources = Bundle.main.resourceURL!
    static let web = resources.appendingPathComponent("web", isDirectory: true)
    // Исполняемые движки лежат рядом с самим приложением в Contents/MacOS.
    static let bin = Bundle.main.executableURL!.deletingLastPathComponent()
}
