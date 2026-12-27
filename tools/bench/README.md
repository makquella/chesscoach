# Стенд замеров ChessCoach (Windows Desktop)

Воспроизводимый набор для замера скорости, качества, памяти и старта десктопной версии (`ChessCoach.exe`).

## Состав
- `games.pgn` — 20 реальных партий (1117 полуходов, диапазон от любительского до 2900 Elo, rapid/blitz).
- `ref.json` — эталонный разбор всех 20 партий на глубине **24** (`MultiPV 2` на не-дебютных/не-вынужденных позициях — достаточно для `judge()` в `web/core.js`).
- `build-ref.mjs` — генератор эталона (однократный запуск, поддерживает докачку).
- `bench.mjs` — прогон замеров на настоящих `vendor/stockfish.exe`, `vendor/lc0/lc0.exe` и `dist/ChessCoach.exe`.

## Запуск

```powershell
# Полный замер: normal и fast, все 20 партий, два прогона, Maia и ChessCoach.exe
node tools/bench/bench.mjs

# Сохранить JSON для сравнения до/после
node tools/bench/bench.mjs --json before.json

# A/B: как было до второй фазы на всех пресетах (три варианта, без перехвата работы)
node tools/bench/bench.mjs --mpv 3 --no-steal

# Быстрая отладка: один пресет, 5 партий, один прогон, без exe и Maia
node tools/bench/bench.mjs --presets normal --games 5 --runs 1 --skip-exe --skip-maia
```

Разбор в стенде идёт тем же кодом, что в программе (`web/analysis.js`), поэтому замер не расходится с ней.
Пресеты чередуются от прогона к прогону, чтобы нагрев процессора не мешал одному из них.

Не на Windows стенд берёт движки из переменных `CC_SF` и `CC_LC0` (например, Stockfish для Linux);
замер `ChessCoach.exe` идёт только на Windows. `--pool N` задаёт число процессов пула.

## Пересчёт эталона (обычно не требуется)

```powershell
node tools/bench/build-ref.mjs
```

## Запуск программы

`startup.mjs` меряет настоящий `ChessCoach.exe`: сколько времени проходит до первого кадра (заставки) и до готового интерфейса, в обычный и в новый день, и какой была самая долгая задача главного потока (пока она идёт, окно не отвечает). Работает на копии данных во временной папке, твоя папка `ChessCoach` не меняется.

```powershell
./build.ps1
# На копии своих партий
node tools/bench/startup.mjs
# На учебной базе из 281 партии (её делает startup-db.mjs)
node tools/bench/startup.mjs --synthetic 281
```
