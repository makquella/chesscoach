<p align="center"><a href="README.md">English</a> · <a href="README.ru.md">Русский</a> · <b>Українська</b></p>

<p align="center">
  <img src="docs/media/hero.png" alt="Chess Coach: розбір партії на комп’ютері та план тренування на телефоні" width="100%">
</p>

<h1 align="center">Chess Coach</h1>

<p align="center">
  <b>Особистий шаховий тренер, який живе на твоєму комп’ютері.</b><br>
  Розбирає твої партії з chess.com і Lichess рушієм Stockfish 19, пояснює помилки словами<br>
  і щодня збирає з них тренування на 10–15 хвилин.
</p>

<p align="center">
  <a href="https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.exe"><img alt="Завантажити ChessCoach.exe для Windows" src="https://img.shields.io/badge/%D0%97%D0%B0%D0%B2%D0%B0%D0%BD%D1%82%D0%B0%D0%B6%D0%B8%D1%82%D0%B8-ChessCoach.exe-0d0d0e?style=for-the-badge&logo=windows&logoColor=white"></a>
  <a href="https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.dmg"><img alt="Завантажити Chess Coach для macOS" src="https://img.shields.io/badge/%D0%97%D0%B0%D0%B2%D0%B0%D0%BD%D1%82%D0%B0%D0%B6%D0%B8%D1%82%D0%B8-macOS-0d0d0e?style=for-the-badge&logo=apple&logoColor=white"></a>
  <a href="https://chesscoach-31r.pages.dev/"><img alt="Відкрити в браузері" src="https://img.shields.io/badge/%D0%92%D1%96%D0%B4%D0%BA%D1%80%D0%B8%D1%82%D0%B8-%D0%B2%20%D0%B1%D1%80%D0%B0%D1%83%D0%B7%D0%B5%D1%80%D1%96-1fd3bd?style=for-the-badge&logo=googlechrome&logoColor=white"></a>
  <a href="docs/ios-install.md"><img alt="Встановити на iPhone" src="https://img.shields.io/badge/iPhone-%D0%B2%D1%81%D1%82%D0%B0%D0%BD%D0%BE%D0%B2%D0%BB%D0%B5%D0%BD%D0%BD%D1%8F-ffffff?style=for-the-badge&logo=apple&logoColor=black"></a>
</p>

<p align="center">
  <a href="https://github.com/makquella/chesscoach/releases/latest"><img alt="Остання версія" src="https://img.shields.io/github/v/release/makquella/chesscoach?label=%D0%B2%D0%B5%D1%80%D1%81%D1%96%D1%8F&color=0d0d0e"></a>
  <a href="https://github.com/makquella/chesscoach/actions/workflows/test.yml"><img alt="Тести" src="https://github.com/makquella/chesscoach/actions/workflows/test.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Ліцензія GPL v3" src="https://img.shields.io/badge/%D0%BB%D1%96%D1%86%D0%B5%D0%BD%D0%B7%D1%96%D1%8F-GPL%20v3-0d0d0e"></a>
  <img alt="Windows 10 і 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0d0d0e?logo=windows">
  <img alt="macOS 12 і новіші" src="https://img.shields.io/badge/macOS-12%2B-0d0d0e?logo=apple">
</p>

---

<p align="center">
  <img src="docs/media/review.gif" alt="Розбір партії: хід за ходом до блискучої жертви" width="100%">
</p>

## Чому Chess Coach

Звичайний розбір каже, де ти помилився. Chess Coach пояснює, **чому**, і не дає забути: помилка з партії через день повертається до тебе задачею.

| | Chess Coach | Розбір партії на chess.com |
|---|---|---|
| Скільки партій можна розібрати | **Усі**, скільки завгодно | Безкоштовно 1 повний розбір на день, без обмежень на тарифах Platinum і Diamond [¹](#джерела) |
| Ціна | **Безкоштовно**, відкритий код | Безліміт лише за передплатою |
| Де рахується | **На твоєму комп’ютері**, Stockfish 19 працює й без інтернету | На серверах chess.com |
| Де зберігаються партії | У теці на твоєму диску, без акаунта | В акаунті chess.com |

**А Lichess?** Lichess і так безкоштовно розбирає будь-яку партію Stockfish і дає переграти помилки з неї. Chess Coach працює одразу з усіма свіжими партіями (з Lichess за останні два місяці): збирає помилки з chess.com і Lichess в одне місце, повертає їх задачами наступного дня та будує план на день за темами, де ти втрачаєш найбільше очок.

## Що всередині

<table>
  <tr>
    <td width="50%"><img src="docs/media/today.png" alt="Екран «Сьогодні»"></td>
    <td width="50%"><img src="docs/media/review.png" alt="Розбір партії"></td>
  </tr>
  <tr>
    <td><b>Сьогодні.</b> План на 10–15 хвилин із твоїх же партій: тактика на теми, де ти втрачаєш найбільше, твої помилки, варіант дебюту та закінчення.</td>
    <td><b>Розбір.</b> Класи ходів від блискучих до грубих помилок, графік переваги, текст тренера про вилки, зв’язки та зняття захисту, а нейромережа Maia показує, яка частка гравців твого рівня знайшла б цей хід.</td>
  </tr>
  <tr>
    <td><img src="docs/media/openings.png" alt="Дебюти"></td>
    <td><img src="docs/media/train.png" alt="Тактика"></td>
  </tr>
  <tr>
    <td><b>Дебюти.</b> 15 дебютів із повторенням за днями та твій власний репертуар: де саме в дебюті зникають очки.</td>
    <td><b>Тактика.</b> 13 659 задач із відкритої бази Lichess за 18 темами, дібраних під твій рейтинг і твої слабкі місця.</td>
  </tr>
  <tr>
    <td><img src="docs/media/endings.png" alt="Ендшпілі"></td>
    <td><img src="docs/media/progress.png" alt="Прогрес"></td>
  </tr>
  <tr>
    <td><b>Ендшпілі.</b> 26 навчальних закінчень, звірених із таблицями Syzygy, і позиції з твоїх партій, де ти не реалізував перевагу.</td>
    <td><b>Прогрес.</b> Точність за партіями, над чим працювати насамперед, ціль на тиждень, розбір часу за годинником і «Користь у цифрах»: як змінилися точність, грубі помилки й рейтинг від перших розібраних партій.</td>
  </tr>
  <tr>
    <td><img src="docs/media/play.png" alt="Гра проти Maia"></td>
    <td><img src="docs/media/library.png" alt="Список партій"></td>
  </tr>
  <tr>
    <td><b>Гра проти Maia.</b> Суперник рівня 1100–1900, який помиляється як жива людина, з годинником і підготовкою до конкретного суперника.</td>
    <td><b>Партії.</b> Нові партії з chess.com і Lichess завантажуються та розбираються самі, у фоні, зокрема з кількох акаунтів в одному календарі. Кнопка «Розібрати всі» для нового комп’ютера.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/tour.gif" alt="Екрани програми по черзі" width="100%">
</p>

### Світла й темна тема

<p align="center"><img src="docs/media/themes.png" alt="Та сама програма у світлій і темній темі" width="100%"></p>

### На телефоні

Той самий тренер працює [у браузері](https://chesscoach-31r.pages.dev/) і [застосунком на iPhone](docs/ios-install.md): Stockfish рахує просто на телефоні, а головні розділи під рукою у вкладках унизу екрана, як у звичайних застосунках iPhone.

<p align="center"><img src="docs/media/phone.png" alt="«Сьогодні», розбір і меню «Ще» на iPhone" width="100%"></p>

## Встановлення

Хочеш спершу подивитися? [Відкрий версію в браузері](https://chesscoach-31r.pages.dev/): нічого встановлювати не треба, Stockfish рахує просто у вкладці.

### Windows

1. Завантаж [ChessCoach.exe](https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.exe). Це один файл, встановлення не потрібне.
2. Запусти його та впиши нік на chess.com або Lichess. Пароль не потрібен: партії там відкриті для всіх.
3. Зачекай, поки розберуться останні партії, і відкрий «Сьогодні».

Потрібна Windows 10 або 11. Нові версії програма встановлює сама. Інтерфейс українською, англійською та російською: на українській системі українська вмикається автоматично, а змінити мову можна в налаштуваннях.

> [!NOTE]
> Файл поки не підписаний, тому під час першого запуску Windows може показати вікно «Windows захистила ваш комп’ютер». Натисни «Докладніше», а потім «Усе одно запустити». Кожен реліз збирається з цього репозиторію в [GitHub Actions](https://github.com/makquella/chesscoach/actions/workflows/release.yml), а його SHA-256 видно на сторінці релізу.

### macOS

1. Завантаж [ChessCoach.dmg](https://github.com/makquella/chesscoach/releases/latest/download/ChessCoach.dmg), відкрий його та перетягни ChessCoach у «Програми».
2. Перший запуск треба дозволити: програма не підписана платним сертифікатом Apple (як це зробити, нижче). Далі вона відкривається як зазвичай.
3. Впиши нік на chess.com або Lichess, як і у Windows.

Потрібна macOS 12 або новіша. Це та сама програма, що й для Windows: рідний Stockfish 19 на всіх ядрах, Maia через Lc0 на відеокарті (Metal) або процесорі, ті самі дані й налаштування. Maia працює на Mac з Apple Silicon (M1 і новіші), на Mac з Intel грає Stockfish. Сама програма поки не оновлюється: новий dmg завантажуєш із Releases і замінюєш застосунок, дані залишаються.

> [!NOTE]
> **Перший запуск.** На macOS 15 і новіших: відкрий ChessCoach, у вікні «Не вдалося перевірити…» натисни «Готово», потім «Системні параметри → Приватність і безпека», прокрути вниз і натисни «Усе одно відкрити» поруч із ChessCoach. На macOS 12–14: правий клік по ChessCoach у «Програмах» → «Відкрити» → ще раз «Відкрити».
> Або один раз виконай у Терміналі: `xattr -dr com.apple.quarantine /Applications/ChessCoach.app`

## Зворотний зв’язок

Chess Coach робить один розробник, тому важливий кожен відгук. Якщо щось зламалося, хід пояснено неправильно або бракує функції, [відкрий issue](https://github.com/makquella/chesscoach/issues/new). Скриншот і нік на chess.com або Lichess (якщо не проти ним поділитися) дуже допомагають відтворити проблему.

## Приватність

Партії, розбори та прогрес зберігаються на твоєму комп’ютері: у теці `%USERPROFILE%\ChessCoach` у Windows і в `~/Library/Application Support/ChessCoach` на Mac. В інтернет програма звертається лише по партії за ніком, до api.chess.com і lichess.org, і лише читає. Якщо в налаштуваннях увімкнути ШІ-тренера (за замовчуванням він вимкнений), запитання разом із позицією надсилається на адресу, яку ти сам там укажеш: OpenAI API або власний Ollama.

«Користь у цифрах» на екрані «Прогрес» рахується лише на пристрої й нікуди не надсилається. Кнопка «Скопіювати зведення» кладе в буфер обміну знеособлений текст: скільки партій розібрано, як змінилися точність і грубі помилки, на скільки виріс рейтинг. Ніків, суперників, партій, дат і самого рейтингу в ньому немає, ділитися ним чи ні, вирішуєш ти.

## Ліцензія

Chess Coach поширюється під [GNU GPL v3](LICENSE): код можна читати, змінювати й поширювати, якщо разом із програмою передаєш її вихідний код.

Усередині працюють чужі відкриті проєкти, дякуємо їм:

- [Stockfish](https://stockfishchess.org) 19, найкращий шаховий рушій, GPL v3.
- [Lc0](https://lczero.org) і нейромережі [Maia](https://www.maiachess.com) від CSSLab, GPL v3.
- Дошка [chessground](https://github.com/lichess-org/chessground) і фігури mpchess (Maxime Chupin), GPL v3; правила [chess.js](https://github.com/jhlywa/chess.js), BSD-2.
- Задачі та дебюти з відкритих баз Lichess, CC0; ONNX Runtime і mimalloc, MIT; шрифти Unbounded і Golos Text, OFL; звуки дошки 344 Audio з набору Sonniss GDC 2023.

Тексти всіх ліцензій лежать у [vendor/licenses](vendor/licenses) і в програмі: «Налаштування» → «Про програму та ліцензії».

<details>
<summary><b>Для розробників</b></summary>

- Як влаштовано розробку, перевірки та випуск: [docs/development.md](docs/development.md).
- `ChessCoach.exe` збирається сам після кожного злиття в `main` і викладається в [Releases](https://github.com/makquella/chesscoach/releases/latest). Вебверсія збирається з `main` на Cloudflare Pages.
- `build.ps1` — збирання вбудованим у Windows компілятором C#.
- `mac/` — застосунок для macOS: вікно на Swift із WKWebView, яке спілкується з `web/` тими самими повідомленнями, що й `host/Program.cs`. `mac/build.sh` збирає `ChessCoach.app` (Stockfish 19 universal, Lc0 з `mac/lc0.sh`, підпис ad-hoc), `mac/selftest.sh` запускає його в GitHub Actions і через міст сторінки перевіряє Stockfish, Maia та збереження.
- `host/` — вікно та запуск рушія, `web/` — інтерфейс, `web/core.js` — правила оцінювання ходів.
- `web/explain.js` — тренер: шукає вилки, зв’язки, зняття захисту та інші причини помилок і пише про них текст.
- `web/maia.js` — нейромережі Maia (рівні 1100–1900) через Lc0 і сила суперника 600–1900. Відеокарту чи процесор вибирають у налаштуваннях.
- `web/tactics.js` і `web/tactics.txt` — задачі на тактику з відкритої бази Lichess (CC0).
- `web/time.js` — розбір часу за годинником із партій chess.com.
- `web/lichess.js` — партії з Lichess за останні два місяці.
- `web/sound.js` і `web/sound/` — звуки дошки.
- `web/openings.js` — дебюти для тренування, ходи учня перевірені Stockfish. `web/endgames.js` — навчальні ендшпілі.
- `tools/book.js` — як отримано `web/book.json` з `vendor/openings.tsv`.
- `tools/bench/` — заміри швидкості та якості розбору й запуску.
- `tools/shots/` — звідки картинки в цьому README: демопартії з вигаданими ніками, знімання справжнього exe в GitHub Actions (workflow «Скриншоты») і збирання мокапів.
- Теми «Білі» та «Чорні»: колір в інтерфейсі лише в оцінки ходу, токени на початку `web/style.css`.

</details>

## Джерела

¹ [Premium plans on Chess.com](https://support.chess.com/en/articles/8562418): у безкоштовного акаунта «1 full game review analysis per day», безліміт на Platinum і Diamond. Перевірено 28 грудня 2026.
