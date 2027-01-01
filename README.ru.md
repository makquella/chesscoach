<p align="center"><a href="README.md">English</a> · <b>Русский</b> · <a href="README.uk.md">Українська</a></p>

<p align="center">
  <img src="docs/media/hero.png" alt="Chess Coach: разбор партии на компьютере и план тренировки на телефоне" width="100%">
</p>

<h1 align="center">Chess Coach</h1>

<p align="center">
  <b>Личный шахматный тренер, который живёт на твоём компьютере.</b><br>
  Разбирает твои партии с chess.com и Lichess движком Stockfish 19, объясняет ошибки словами<br>
  и каждый день собирает из них тренировку на 10–15 минут.
</p>

<p align="center">
  <a href="https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.exe"><img alt="Скачать ChessCoach.exe для Windows" src="https://img.shields.io/badge/%D0%A1%D0%BA%D0%B0%D1%87%D0%B0%D1%82%D1%8C-ChessCoach.exe-0d0d0e?style=for-the-badge&logo=windows&logoColor=white"></a>
  <a href="https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.dmg"><img alt="Скачать Chess Coach для macOS" src="https://img.shields.io/badge/%D0%A1%D0%BA%D0%B0%D1%87%D0%B0%D1%82%D1%8C-macOS-0d0d0e?style=for-the-badge&logo=apple&logoColor=white"></a>
  <a href="https://chesscoach-31r.pages.dev/"><img alt="Открыть в браузере" src="https://img.shields.io/badge/%D0%9E%D1%82%D0%BA%D1%80%D1%8B%D1%82%D1%8C-%D0%B2%20%D0%B1%D1%80%D0%B0%D1%83%D0%B7%D0%B5%D1%80%D0%B5-1fd3bd?style=for-the-badge&logo=googlechrome&logoColor=white"></a>
  <a href="docs/ios-install.md"><img alt="Поставить на iPhone" src="https://img.shields.io/badge/iPhone-%D1%83%D1%81%D1%82%D0%B0%D0%BD%D0%BE%D0%B2%D0%BA%D0%B0-ffffff?style=for-the-badge&logo=apple&logoColor=black"></a>
</p>

<p align="center">
  <a href="https://github.com/makquella/chesscoach/releases/latest"><img alt="Последняя версия" src="https://img.shields.io/github/v/release/makquella/chesscoach?label=%D0%B2%D0%B5%D1%80%D1%81%D0%B8%D1%8F&color=0d0d0e"></a>
  <a href="https://github.com/makquella/chesscoach/actions/workflows/test.yml"><img alt="Тесты" src="https://github.com/makquella/chesscoach/actions/workflows/test.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Лицензия GPL v3" src="https://img.shields.io/badge/%D0%BB%D0%B8%D1%86%D0%B5%D0%BD%D0%B7%D0%B8%D1%8F-GPL%20v3-0d0d0e"></a>
  <img alt="Windows 10 и 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0d0d0e?logo=windows">
  <img alt="macOS 12 и новее" src="https://img.shields.io/badge/macOS-12%2B-0d0d0e?logo=apple">
</p>

---

<p align="center">
  <img src="docs/media/review.gif" alt="Разбор партии: ход за ходом до бриллиантовой жертвы" width="100%">
</p>

## Почему Chess Coach

Обычный разбор говорит, где ты ошибся. Chess Coach объясняет, **почему**, и не даёт забыть: ошибка из партии через день возвращается к тебе задачей.

| | Chess Coach | Разбор партии на chess.com |
|---|---|---|
| Сколько партий можно разобрать | **Все**, сколько угодно | Бесплатно 1 полный разбор в день, без ограничений на тарифах Platinum и Diamond [¹](#источники) |
| Цена | **Бесплатно**, открытый код | Безлимит только по подписке |
| Где считается | **На твоём компьютере**, Stockfish 19 работает и без интернета | На серверах chess.com |
| Где хранятся партии | В папке на твоём диске, без аккаунта | В аккаунте chess.com |

**А Lichess?** Lichess и так бесплатно разбирает любую партию Stockfish и даёт переиграть ошибки из неё. Chess Coach работает сразу со всеми свежими партиями (с Lichess за последние два месяца): собирает ошибки с chess.com и Lichess в одно место, возвращает их задачами на следующий день и строит план на день по темам, где ты теряешь больше всего очков.

## Что внутри

<table>
  <tr>
    <td width="50%"><img src="docs/media/today.png" alt="Экран «Сегодня»"></td>
    <td width="50%"><img src="docs/media/review.png" alt="Разбор партии"></td>
  </tr>
  <tr>
    <td><b>Сегодня.</b> План на 10–15 минут из твоих же партий: тактика на темы, где ты теряешь больше всего, свои ошибки, вариант дебюта и концовка.</td>
    <td><b>Разбор.</b> Классы ходов от бриллиантов до зевков, график перевеса, текст тренера про вилки, связки и снятую защиту, а нейросеть Maia показывает, какая доля игроков твоего уровня нашла бы этот ход.</td>
  </tr>
  <tr>
    <td><img src="docs/media/openings.png" alt="Дебюты"></td>
    <td><img src="docs/media/train.png" alt="Тактика"></td>
  </tr>
  <tr>
    <td><b>Дебюты.</b> 15 дебютов с повторением по дням и твой собственный репертуар: где именно в дебюте уходят очки.</td>
    <td><b>Тактика.</b> 13 659 задач из открытой базы Lichess по 18 темам, подобранных под твой рейтинг и твои слабые места.</td>
  </tr>
  <tr>
    <td><img src="docs/media/endings.png" alt="Эндшпили"></td>
    <td><img src="docs/media/progress.png" alt="Прогресс"></td>
  </tr>
  <tr>
    <td><b>Эндшпили.</b> 26 учебных концовок, сверенных с таблицами Syzygy, и позиции из твоих партий, где ты не дожал перевес.</td>
    <td><b>Прогресс.</b> Точность по партиям, над чем работать в первую очередь, цель на неделю, разбор времени по часам и «Польза в цифрах»: как изменились точность, зевки и рейтинг с первых разобранных партий.</td>
  </tr>
  <tr>
    <td><img src="docs/media/play.png" alt="Игра против Maia"></td>
    <td><img src="docs/media/library.png" alt="Список партий"></td>
  </tr>
  <tr>
    <td><b>Игра против Maia.</b> Соперник уровня 1100–1900, который ошибается как живой человек, с часами и подготовкой к конкретному сопернику.</td>
    <td><b>Партии.</b> Новые партии с chess.com и Lichess забираются и разбираются сами, в фоне, в том числе с нескольких аккаунтов в одном календаре. Кнопка «Разобрать все» для нового компьютера.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/tour.gif" alt="Экраны программы по очереди" width="100%">
</p>

### Светлая и тёмная тема

<p align="center"><img src="docs/media/themes.png" alt="Одна и та же программа в светлой и тёмной теме" width="100%"></p>

### На телефоне

Тот же тренер работает [в браузере](https://chesscoach-31r.pages.dev/) и [приложением на iPhone](docs/ios-install.md): Stockfish считает прямо на телефоне, а главные разделы под рукой во вкладках внизу экрана, как в обычных приложениях iPhone.

<p align="center"><img src="docs/media/phone.png" alt="«Сегодня», разбор и меню «Ещё» на iPhone" width="100%"></p>

## Установка

Хочешь сначала посмотреть? [Открой версию в браузере](https://chesscoach-31r.pages.dev/): ничего ставить не нужно, Stockfish считает прямо во вкладке.

### Windows

1. Скачай [ChessCoach.exe](https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.exe). Это один файл, установка не нужна.
2. Запусти его и впиши ник на chess.com или Lichess. Пароль не нужен: партии там открыты всем.
3. Подожди, пока разберутся последние партии, и открой «Сегодня».

Нужен Windows 10 или 11. Новые версии программа ставит сама.

> [!NOTE]
> Файл пока не подписан, поэтому при первом запуске Windows может показать окно «Система Windows защитила ваш компьютер». Нажми «Подробнее», потом «Выполнить в любом случае». Каждый релиз собирается из этого репозитория в [GitHub Actions](https://github.com/makquella/chesscoach/actions/workflows/release.yml), а его SHA-256 виден на странице релиза.

### macOS

1. Скачай [ChessCoach.dmg](https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.dmg), открой его и перетащи ChessCoach в «Программы».
2. Первый запуск нужно разрешить: программа не подписана платным сертификатом Apple (как это сделать, ниже). Дальше она открывается как обычно.
3. Впиши ник на chess.com или Lichess, как и в Windows.

Нужен macOS 12 или новее. Это та же программа, что для Windows: родной Stockfish 19 на всех ядрах, Maia через Lc0 на видеокарте (Metal) или процессоре, те же данные и настройки. Maia работает на Mac с Apple Silicon (M1 и новее), на Mac с Intel играет Stockfish. Сама программа пока не обновляется: новый dmg скачиваешь из Releases и заменяешь приложение, данные остаются.

> [!NOTE]
> **Первый запуск.** На macOS 15 и новее: открой ChessCoach, в окне «Не удалось проверить…» нажми «Готово», потом «Системные настройки → Конфиденциальность и безопасность», прокрути вниз и нажми «Всё равно открыть» рядом с ChessCoach. На macOS 12–14: правый клик по ChessCoach в «Программах» → «Открыть» → ещё раз «Открыть».
> Или один раз выполни в Терминале: `xattr -dr com.apple.quarantine /Applications/ChessCoach.app`

## Обратная связь

Chess Coach делает один разработчик, поэтому важен каждый отзыв. Если что-то сломалось, ход объяснён неправильно или не хватает функции, [открой issue](https://github.com/makquella/chesscoach/issues/new). Скриншот и ник на chess.com или Lichess (если не против им поделиться) сильно помогают воспроизвести.

## Приватность

Партии, разборы и прогресс лежат на твоём компьютере: в папке `%USERPROFILE%\ChessCoach` в Windows и в `~/Library/Application Support/ChessCoach` на Mac. В интернет программа ходит только за партиями по нику, к api.chess.com и lichess.org, и только читает. Если в настройках включить ИИ-тренера (по умолчанию он выключен), вопрос вместе с позицией уходит на адрес, который ты сам там укажешь: OpenAI API или свой Ollama.

«Польза в цифрах» на экране «Прогресс» считается только на устройстве и никуда не отправляется. Кнопка «Скопировать сводку» кладёт в буфер обмена обезличенный текст: сколько партий разобрано, как изменились точность и зевки, на сколько вырос рейтинг. Ников, соперников, партий, дат и самого рейтинга в нём нет, делиться им или нет, решаешь ты.

## Лицензия

Chess Coach распространяется под [GNU GPL v3](LICENSE): код можно читать, менять и раздавать, если вместе с программой отдаёшь её исходный код.

Внутри работают чужие открытые проекты, спасибо им:

- [Stockfish](https://stockfishchess.org) 19, лучший шахматный движок, GPL v3.
- [Lc0](https://lczero.org) и нейросети [Maia](https://www.maiachess.com) от CSSLab, GPL v3.
- Доска [chessground](https://github.com/lichess-org/chessground) и фигуры mpchess (Maxime Chupin), GPL v3; правила [chess.js](https://github.com/jhlywa/chess.js), BSD-2.
- Задачи и дебюты из открытых баз Lichess, CC0; ONNX Runtime и mimalloc, MIT; шрифты Unbounded и Golos Text, OFL; звуки доски 344 Audio из набора Sonniss GDC 2023.

Тексты всех лицензий лежат в [vendor/licenses](vendor/licenses) и в программе: «Настройки» → «О программе и лицензии».

<details>
<summary><b>Для разработчиков</b></summary>

- Как устроена разработка, проверки и выпуск: [docs/development.md](docs/development.md).
- `ChessCoach.exe` собирается сам после каждого слияния в `main` и выкладывается в [Releases](https://github.com/makquella/chesscoach/releases/latest). Веб-версия собирается из `main` на Cloudflare Pages.
- `build.ps1` — сборка встроенным в Windows компилятором C#.
- `mac/` — приложение для macOS: окно на Swift с WKWebView, которое говорит с `web/` теми же сообщениями, что `host/Program.cs`. `mac/build.sh` собирает `ChessCoach.app` (Stockfish 19 universal, Lc0 из `mac/lc0.sh`, подпись ad-hoc), `mac/selftest.sh` запускает его в GitHub Actions и через мост страницы проверяет Stockfish, Maia и сохранение.
- `host/` — окно и запуск движка, `web/` — интерфейс, `web/core.js` — правила оценки ходов.
- `web/explain.js` — тренер: ищет вилки, связки, снятую защиту и другие причины ошибок и пишет о них текст.
- `web/maia.js` — нейросети Maia (уровни 1100–1900) через Lc0 и сила соперника 600–1900. Видеокарта или процессор выбирается в настройках.
- `web/tactics.js` и `web/tactics.txt` — задачи на тактику из открытой базы Lichess (CC0).
- `web/time.js` — разбор времени по часам из партий chess.com.
- `web/lichess.js` — партии с Lichess за последние два месяца.
- `web/sound.js` и `web/sound/` — звуки доски.
- `web/openings.js` — дебюты для тренировки, ходы ученика проверены Stockfish. `web/endgames.js` — учебные эндшпили.
- `tools/book.js` — как получен `web/book.json` из `vendor/openings.tsv`.
- `tools/bench/` — замеры скорости и качества разбора и запуска.
- `tools/shots/` — откуда картинки в этом README: демо-партии с выдуманными никами, съёмка настоящего exe в GitHub Actions (workflow «Скриншоты») и сборка мокапов.
- Темы «Белые» и «Чёрные»: цвет в интерфейсе только у оценки хода, токены в начале `web/style.css`.

</details>

## Источники

¹ [Premium plans on Chess.com](https://support.chess.com/en/articles/8562418): у бесплатного аккаунта «1 full game review analysis per day», безлимит на Platinum и Diamond. Проверено 28 декабря 2026.
