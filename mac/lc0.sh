#!/bin/bash
# Сборка Lc0 для Apple Silicon: бэкенды Metal (видеокарта) и BLAS через Accelerate (процессор).
# На нём работают сети Maia. Нужны Xcode, meson и ninja.   mac/lc0.sh путь/к/lc0
set -euo pipefail
LC0_TAG=${LC0_TAG:-v0.32.0}
out=$1
work=$(mktemp -d)
git clone --depth 1 --branch "$LC0_TAG" --recurse-submodules https://github.com/LeelaChessZero/lc0 "$work/lc0"
cd "$work/lc0"
./build.sh -Dgtest=false
cp build/release/lc0 "$out"
otool -L "$out"
# Брать можно только системные библиотеки: в приложении больше ничего нет.
if otool -L "$out" | tail -n +2 | grep -vE '^[[:space:]]+(/usr/lib/|/System/Library/)'; then echo "Lc0 зависит от несистемных библиотек"; exit 1; fi
"$out" --help | head -40 || true
