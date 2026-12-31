#!/bin/bash
# Запуск собранного ChessCoach.app в CI: окно открывается, интерфейс грузится, через мост страницы
# проверяются Stockfish, Maia, сохранение и chess.com (mac/ChessCoach/SelfTest.swift).
#   mac/selftest.sh путь/к/ChessCoach.app папка_для_результата
set -euo pipefail
app=$1; dir=$2
mkdir -p "$dir"
res=$dir/selftest.json
data=$(mktemp -d)
rm -f "$res"
CC_SELFTEST=$res CC_DATA_DIR=$data "$app/Contents/MacOS/ChessCoach" &
pid=$!
for _ in $(seq 1 420); do
  if [ -f "$res" ] || ! kill -0 $pid 2>/dev/null; then break; fi
  sleep 1
done
kill $pid 2>/dev/null || true
[ -f "$res" ] || { echo "приложение не записало результат"; ls -la "$data"; cat "$data/last-error.log" 2>/dev/null || true; exit 1; }
cat "$res"; echo
# Снимок окна уменьшенным JPEG прямо в журнал: так его видно и без скачивания артефактов.
if [ -n "${CI:-}" ] && [ -f "$res.png" ]; then
  sips -s format jpeg -s formatOptions 70 -Z 1100 "$res.png" --out "$dir/shot.jpg" >/dev/null
  echo "SHOT_BEGIN"; base64 -i "$dir/shot.jpg" | tr -d '\n'; echo; echo "SHOT_END"
fi
python3 - "$res" "${REQUIRE_MAIA:-1}" <<'PY'
import json, sys
r = json.load(open(sys.argv[1])); need_maia = sys.argv[2] == '1'
if 'error' in r: sys.exit('ошибка: ' + r['error'])
ui, st = r['ui'], r['steps']
bad = []
if not ui['mac'] or ui['winApp'] or ui['wctl']: bad.append('мост или шапка: %r' % ui)
if not ui['header'] or ui['nav'] < 3: bad.append('интерфейс не нарисован: %r' % ui)
req = ['stockfish', 'save', 'bad-nick'] + (['maia-cpu'] if need_maia else [])
for k in req:
    if not st.get(k, {}).get('ok'): bad.append('%s: %r' % (k, st.get(k)))
if 'bestmove' not in st['stockfish'].get('best', ''): bad.append('stockfish без bestmove')
if ' 0 ' not in st['bad-nick'].get('reply', ''): bad.append('неверный ник прошёл: %r' % st['bad-nick'])
for k in ['maia-gpu', 'chesscom', 'review']:
    print('%s (необязательно): %r' % (k, st.get(k)))
if bad: sys.exit('\n'.join(bad))
print('selftest: всё в порядке')
PY
