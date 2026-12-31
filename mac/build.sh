#!/bin/bash
# Сборка ChessCoach.app для macOS (нужен Xcode или Command Line Tools: swiftc, lipo, codesign, iconutil).
#   mac/build.sh [папка] [версия]
# LC0=путь к собранному Lc0 (mac/lc0.sh) добавляет Maia; без него приложение работает, но играет только Stockfish.
# На выходе папка/ChessCoach.app и папка/ChessCoach-mac.zip. Подпись ad-hoc: без неё Apple Silicon не запустит программу,
# а платной подписи Apple нет, поэтому при первом запуске macOS спросит разрешение (README, раздел про macOS).
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
out=${1:-$root/dist/mac}
ver=${2:-${TAG:-dev}}
num=$(echo "$ver" | sed -E 's/^v//; s/[^0-9.].*$//'); [ -n "$num" ] || num=1.0.0

# Stockfish 19, официальная сборка для macOS (сама выбирает лучший набор инструкций процессора, arm64 и x86_64).
SF_URL=https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-macos-universal.tar.gz
SF_SHA256=${SF_SHA256:-a1f0e3bcc5a6927a11fe6fc8e54a779754645f3c2bae2cf13420fd1957adaa77}

obj=$root/obj/mac
rm -rf "$obj"; mkdir -p "$obj" "$out"
app=$out/ChessCoach.app
rm -rf "$app" "$out/ChessCoach-mac.zip"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"

echo "== оболочка (arm64 + x86_64)"
sdk=$(xcrun --sdk macosx --show-sdk-path)
for arch in arm64 x86_64; do
  xcrun swiftc -O -sdk "$sdk" -target "$arch-apple-macos12.0" "$root"/mac/ChessCoach/*.swift -o "$obj/ChessCoach-$arch"
done
lipo -create "$obj/ChessCoach-arm64" "$obj/ChessCoach-x86_64" -output "$app/Contents/MacOS/ChessCoach"

echo "== Stockfish"
curl -fsSL --retry 3 -o "$obj/sf.tar.gz" "$SF_URL"
sha=$(shasum -a 256 "$obj/sf.tar.gz" | cut -d' ' -f1)
echo "stockfish-macos-universal.tar.gz sha256 $sha"
if [ -n "$SF_SHA256" ] && [ "$sha" != "$SF_SHA256" ]; then echo "контрольная сумма Stockfish не совпала"; exit 1; fi
mkdir -p "$obj/sf" && tar -xzf "$obj/sf.tar.gz" -C "$obj/sf"
sf=$(find "$obj/sf" -type f -name 'stockfish*' ! -name '*.*' | head -1)
[ -n "$sf" ] || { echo "в архиве Stockfish нет программы:"; find "$obj/sf" -type f | head -20; exit 1; }
cp "$sf" "$app/Contents/MacOS/stockfish"
chmod 755 "$app/Contents/MacOS/stockfish"
lipo -info "$app/Contents/MacOS/stockfish"

if [ -n "${LC0:-}" ]; then
  echo "== Lc0 и сети Maia"
  cp "$LC0" "$app/Contents/MacOS/lc0"
  chmod 755 "$app/Contents/MacOS/lc0"
  lipo -info "$app/Contents/MacOS/lc0"
  mkdir -p "$app/Contents/Resources/maia"
  cp "$root"/vendor/maia/*.pb.gz "$app/Contents/Resources/maia/"
else
  echo "== без Lc0: Maia не будет"
fi

echo "== интерфейс"
# web/sf (Stockfish WASM), web/maia (ONNX для браузера) и _headers нужны только веб-версии, как и в build.ps1.
rsync -a --exclude '/sf/' --exclude '/maia/' --exclude '_headers' "$root/web/" "$app/Contents/Resources/web/"
mkdir -p "$app/Contents/Resources/web/licenses"
cp "$root"/vendor/licenses/* "$app/Contents/Resources/web/licenses/"
cp "$root/LICENSE" "$app/Contents/Resources/LICENSE"

echo "== значок"
set_dir=$obj/AppIcon.iconset; mkdir -p "$set_dir"
for s in 16 32 128 256 512; do
  sips -z $s $s "$root/mac/AppIcon.png" --out "$set_dir/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$root/mac/AppIcon.png" --out "$set_dir/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$set_dir" -o "$app/Contents/Resources/AppIcon.icns"

cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>ru</string>
  <key>CFBundleLocalizations</key><array><string>ru</string><string>en</string></array>
  <key>CFBundleExecutable</key><string>ChessCoach</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleIdentifier</key><string>com.makquella.chesscoach.mac</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>Chess Coach</string>
  <key>CFBundleDisplayName</key><string>Chess Coach</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$num</string>
  <key>CFBundleVersion</key><string>${GITHUB_RUN_NUMBER:-1}</string>
  <key>CFBundleGetInfoString</key><string>$ver</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.board-games</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSSupportsAutomaticGraphicsSwitching</key><true/>
  <key>NSHumanReadableCopyright</key><string>GNU GPL v3. Stockfish, Lc0, Maia: GPL v3.</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST
plutil -lint "$app/Contents/Info.plist"

echo "== подпись ad-hoc"
for b in stockfish lc0; do
  [ -f "$app/Contents/MacOS/$b" ] && codesign --force --sign - "$app/Contents/MacOS/$b"
done
codesign --force --sign - "$app"
codesign --verify --deep --strict --verbose=2 "$app"

ditto -c -k --sequesterRsrc --keepParent "$app" "$out/ChessCoach-mac.zip"
du -sh "$app" "$out/ChessCoach-mac.zip"
