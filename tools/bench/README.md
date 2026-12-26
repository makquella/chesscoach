# Стенд замеров ChessCoach (Windows Desktop)

Воспроизводимый набор для замера скорости, качества, памяти и старта десктопной версии (`ChessCoach.exe`).

## Состав
- `games.pgn` — 20 реальных партий (1117 полуходов, диапазон от любительского до 2900 Elo, rapid/blitz).
- `ref.json` — эталонный разбор всех 20 партий на глубине **24** (`MultiPV 2` на не-дебютных/не-вынужденных позициях — достаточно для `judge()` в `web/core.js`).
- `build-ref.mjs` — генератор эталона (однократный запуск, поддерживает докачку).
- `bench.mjs` — прогон замеров на настоящих `vendor/stockfish.exe`, `vendor/lc0/lc0.exe` и `dist/ChessCoach.exe`.

## Запуск

```powershell
# Полный замер (Stockfish + качество + Maia + ChessCoach.exe)
node tools/bench/bench.mjs

# Сохранить JSON для сравнения до/после
node tools/bench/bench.mjs --json before.json

# Опционально: A/B-проверка work stealing (чанки по 5 ходов)
node tools/bench/bench.mjs --work-stealing

# Пропустить exe или Maia при быстрой отладке
node tools/bench/bench.mjs --skip-exe --skip-maia
```

## Пересчёт эталона (обычно не требуется)

```powershell
node tools/bench/build-ref.mjs
```
