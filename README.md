<p align="center"><b>English</b> · <a href="README.ru.md">Русский</a> · <a href="README.uk.md">Українська</a></p>

<p align="center">
  <img src="docs/media/en/hero.png" alt="Chess Coach: game review on a computer and a training plan on a phone" width="100%">
</p>

<h1 align="center">Chess Coach</h1>

<p align="center">
  <b>A personal chess coach that lives on your computer.</b><br>
  It reviews your chess.com and Lichess games with Stockfish 19, explains your mistakes in plain words<br>
  and turns them into a 10–15 minute training session every day.
</p>

<p align="center">
  <a href="https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.exe"><img alt="Download ChessCoach.exe for Windows" src="https://img.shields.io/badge/Download-ChessCoach.exe-0d0d0e?style=for-the-badge&logo=windows&logoColor=white"></a>
  <a href="https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.dmg"><img alt="Download Chess Coach for macOS" src="https://img.shields.io/badge/Download-macOS-0d0d0e?style=for-the-badge&logo=apple&logoColor=white"></a>
  <a href="https://chesscoach-31r.pages.dev/"><img alt="Open in the browser" src="https://img.shields.io/badge/Open-in%20the%20browser-1fd3bd?style=for-the-badge&logo=googlechrome&logoColor=white"></a>
  <a href="docs/ios-install.md"><img alt="Install on iPhone" src="https://img.shields.io/badge/iPhone-install-ffffff?style=for-the-badge&logo=apple&logoColor=black"></a>
</p>

<p align="center">
  <a href="https://github.com/makquella/chesscoach/releases/latest"><img alt="Latest version" src="https://img.shields.io/github/v/release/makquella/chesscoach?label=version&color=0d0d0e"></a>
  <a href="https://github.com/makquella/chesscoach/actions/workflows/test.yml"><img alt="Tests" src="https://github.com/makquella/chesscoach/actions/workflows/test.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License GPL v3" src="https://img.shields.io/badge/license-GPL%20v3-0d0d0e"></a>
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0d0d0e?logo=windows">
  <img alt="macOS 12 and newer" src="https://img.shields.io/badge/macOS-12%2B-0d0d0e?logo=apple">
</p>

---

<p align="center">
  <img src="docs/media/en/review.gif" alt="Game review: move by move up to a brilliant sacrifice" width="100%">
</p>

## Why Chess Coach

A regular game review tells you where you went wrong. Chess Coach explains **why**, and doesn't let you forget: a mistake from your game comes back to you as a puzzle a day later.

| | Chess Coach | Game Review on chess.com |
|---|---|---|
| How many games you can review | **All of them**, as many as you like | 1 full Game Review per day for free, unlimited on Platinum and Diamond [¹](#sources) |
| Price | **Free**, open source | Unlimited only with a subscription |
| Where the analysis runs | **On your computer**, Stockfish 19 works offline too | On chess.com servers |
| Where your games are kept | In a folder on your disk, no account | In your chess.com account |

**And Lichess?** Lichess already gives free Stockfish analysis of any game and lets you replay the mistakes from that game. Chess Coach works across all your recent games at once (for Lichess, the last two months): it gathers mistakes from chess.com and Lichess in one place, brings them back as puzzles a day later and builds the daily plan from the themes where you lose the most points.

## What's inside

<table>
  <tr>
    <td width="50%"><img src="docs/media/en/today.png" alt="The Today screen"></td>
    <td width="50%"><img src="docs/media/en/review.png" alt="Game review"></td>
  </tr>
  <tr>
    <td><b>Today.</b> A 10–15 minute plan built from your own games: tactics on the themes where you lose the most, your own mistakes, an opening line and an endgame.</td>
    <td><b>Review.</b> Move classifications from Brilliant to Blunder, an evaluation graph, coach explanations of forks, pins and removed defenders, and the Maia neural network shows what share of players at your level would find the move.</td>
  </tr>
  <tr>
    <td><img src="docs/media/en/openings.png" alt="Openings"></td>
    <td><img src="docs/media/en/train.png" alt="Tactics"></td>
  </tr>
  <tr>
    <td><b>Openings.</b> 15 openings with spaced repetition and your own repertoire: exactly where in the opening you lose points.</td>
    <td><b>Tactics.</b> 13,659 puzzles from the open Lichess database across 18 themes, matched to your rating and your weak spots.</td>
  </tr>
  <tr>
    <td><img src="docs/media/en/endings.png" alt="Endgames"></td>
    <td><img src="docs/media/en/progress.png" alt="Progress"></td>
  </tr>
  <tr>
    <td><b>Endgames.</b> 26 practice endgames checked against Syzygy tablebases, plus positions from your games where you didn't convert the advantage.</td>
    <td><b>Progress.</b> Accuracy by game, what to work on first, a weekly goal, a breakdown of your clock usage and “Impact in numbers”: how your accuracy, blunders and rating have changed since your first analyzed games.</td>
  </tr>
  <tr>
    <td><img src="docs/media/en/play.png" alt="Playing against Maia"></td>
    <td><img src="docs/media/en/library.png" alt="Game list"></td>
  </tr>
  <tr>
    <td><b>Play against Maia.</b> An opponent rated 1100–1900 that makes mistakes like a real person, with a clock and prep for a specific opponent.</td>
    <td><b>Games.</b> New games from chess.com and Lichess are fetched and analyzed on their own in the background, including from several accounts in one calendar. “Refresh” picks up the game you just played, and “Analyze all” is there for a new computer.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/en/tour.gif" alt="The app's screens one after another" width="100%">
</p>

### Light and dark theme

<p align="center"><img src="docs/media/en/themes.png" alt="The same app in the light and dark theme" width="100%"></p>

### On your phone

The same coach works [in the browser](https://chesscoach-31r.pages.dev/) and [as an iPhone app](docs/ios-install.md): Stockfish runs right on the phone, and the main sections sit in tabs at the bottom of the screen, like in any iPhone app.

<p align="center"><img src="docs/media/en/phone.png" alt="Today, game review and the More menu on iPhone" width="100%"></p>

## Installation

Want to look first? [Open the browser version](https://chesscoach-31r.pages.dev/): nothing to install, Stockfish runs right in the tab.

### Windows

1. Download [ChessCoach.exe](https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.exe). It's a single file, no installation needed.
2. Run it and enter your chess.com or Lichess username. No password needed: games there are public.
3. Wait for your latest games to be analyzed, and open “Today”.

Requires Windows 10 or 11. The app installs new versions on its own. The interface is in English, Ukrainian or Russian: Ukrainian if your system is set to Ukrainian, Russian if it is set to Russian, Belarusian or Kazakh; you can switch the language in Settings.

> [!NOTE]
> The file isn't signed yet, so on the first launch Windows may show “Windows protected your PC”. Click “More info”, then “Run anyway”. Every release is built from this repository in [GitHub Actions](https://github.com/makquella/chesscoach/actions/workflows/release.yml), and its SHA-256 is shown on the release page.

### macOS

1. Download [ChessCoach.dmg](https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.dmg), open it and drag ChessCoach to Applications.
2. The first launch needs your permission, because the app isn't signed with a paid Apple certificate (see below). After that it opens like any other app.
3. Enter your chess.com or Lichess username, just like on Windows.

Requires macOS 12 or newer. It's the same app as on Windows: native Stockfish 19 on all cores, Maia through Lc0 on the GPU (Metal) or CPU, and the same data and settings. Maia needs a Mac with Apple Silicon (M1 or newer); on Intel Macs you play against Stockfish. New versions don't install themselves yet: download the new dmg from Releases and replace the app, your data stays.

> [!NOTE]
> **First launch.** On macOS 15 and newer: open ChessCoach, click “Done” in the “Apple could not verify…” window, then go to System Settings → Privacy & Security, scroll down and click “Open Anyway” next to ChessCoach. On macOS 12–14: right-click ChessCoach in Applications, choose “Open”, then “Open” again.
> Or run this once in Terminal: `xattr -dr com.apple.quarantine /Applications/ChessCoach.app`

## Feedback

Chess Coach is made by one developer, so every report helps. If something breaks, a move is explained wrong or you miss a feature, [open an issue](https://github.com/makquella/chesscoach/issues/new). A screenshot and your chess.com or Lichess username (if you're fine sharing it) make it much easier to reproduce.

## Privacy

Your games, analyses and progress are kept on your computer: in the `%USERPROFILE%\ChessCoach` folder on Windows and in `~/Library/Application Support/ChessCoach` on a Mac. The app only goes online to fetch games by username from api.chess.com and lichess.org, and it only reads. If you turn on the AI coach in Settings (it's off by default), your question and the position are sent to the address you enter there: the OpenAI API or your own Ollama.

“Impact in numbers” on the Progress screen is computed only on your device and is never sent anywhere. The “Copy summary” button puts an anonymous text on your clipboard: how many games were analyzed, how accuracy and blunders changed, and how much your rating moved. It contains no usernames, opponents, games, dates or the rating itself, and whether to share it is up to you.

## License

Chess Coach is distributed under the [GNU GPL v3](LICENSE): you can read, change and share the code, as long as you share the source code along with the app.

It's built on other open projects, thank you to them:

- [Stockfish](https://stockfishchess.org) 19, the strongest chess engine, GPL v3.
- [Lc0](https://lczero.org) and the [Maia](https://www.maiachess.com) neural networks by CSSLab, GPL v3.
- The [chessground](https://github.com/lichess-org/chessground) board and mpchess pieces (Maxime Chupin), GPL v3; [chess.js](https://github.com/jhlywa/chess.js) rules, BSD-2.
- Puzzles and openings from the open Lichess databases, CC0; ONNX Runtime and mimalloc, MIT; Unbounded and Golos Text fonts, OFL; board sounds by 344 Audio from the Sonniss GDC 2023 bundle.

All license texts are in [vendor/licenses](vendor/licenses) and in the app: Settings → About and license.

<details>
<summary><b>For developers</b></summary>

- How development, checks and releases work: [docs/development.md](docs/development.md) (in Russian).
- `ChessCoach.exe` builds itself after every merge to `main` and is published in [Releases](https://github.com/makquella/chesscoach/releases/latest). The web version is built from `main` on Cloudflare Pages.
- `build.ps1` builds the app with the C# compiler that ships with Windows.
- `mac/` is the macOS app: a Swift window with WKWebView that speaks the same messages to `web/` as `host/Program.cs`. `mac/build.sh` builds `ChessCoach.app` (Stockfish 19 universal, Lc0 from `mac/lc0.sh`, ad-hoc signature), and `mac/selftest.sh` launches it in GitHub Actions and checks Stockfish, Maia and saving through the page bridge.
- `host/` is the window and the engine launcher, `web/` is the interface, `web/core.js` holds the move evaluation rules.
- `web/explain.js` is the coach: it finds forks, pins, removed defenders and other causes of mistakes and writes about them.
- `web/i18n.js` and `web/i18n/en.js` are the English translation. Strings in the code are written in Russian and wrapped in `$t`; `node tools/i18n/keys.mjs` lists the ones still missing a translation.
- `web/maia.js` runs the Maia networks (levels 1100–1900) through Lc0 and sets the opponent's strength, 600–1900. GPU or CPU is chosen in Settings.
- `web/tactics.js` and `web/tactics.txt` are tactics puzzles from the open Lichess database (CC0).
- `web/time.js` analyzes clock usage from chess.com games.
- `web/lichess.js` fetches Lichess games from the last two months.
- `web/openings.js` holds the training openings, with the student's moves checked by Stockfish. `web/endgames.js` holds the practice endgames.
- `tools/shots/` is where the pictures in this README come from: demo games with made-up usernames, screenshots of the real exe in GitHub Actions (the “Скриншоты” workflow, `--lang en` for English) and mockup assembly.

</details>

## Sources

¹ [Premium plans on Chess.com](https://support.chess.com/en/articles/8562418): a free account gets “1 full game review analysis per day”, unlimited on Platinum and Diamond. Checked on December 28, 2026.
