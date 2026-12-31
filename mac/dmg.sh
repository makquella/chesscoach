#!/bin/bash
# Упаковка ChessCoach.app в ChessCoach.dmg: окно с приложением, стрелкой и ярлыком «Программы», куда его перетащить.
#   mac/dmg.sh путь/к/ChessCoach.app путь/к/ChessCoach.dmg
# Раскладку окна задаёт Finder (AppleScript). Если Finder недоступен, образ всё равно собирается, просто без фона.
# Образ не подписан платным сертификатом Apple, поэтому разрешение при первом запуске нужно и с dmg (README).
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
app=$1; dmg=$2
vol="Chess Coach"
work=$(mktemp -d)
stage=$work/stage
mkdir -p "$stage/.background"
cp -R "$app" "$stage/"
ln -s /Applications "$stage/Applications"
tiffutil -cathidpicheck "$root/mac/dmg-background.png" "$root/mac/dmg-background@2x.png" -out "$stage/.background/bg.tiff" >/dev/null

# Том с таким именем мог остаться смонтированным от прошлой сборки.
[ -d "/Volumes/$vol" ] && hdiutil detach "/Volumes/$vol" -force >/dev/null 2>&1 || true

hdiutil create -volname "$vol" -srcfolder "$stage" -fs HFS+ -format UDRW -ov "$work/rw.dmg" >/dev/null
dev=$(hdiutil attach -readwrite -noverify -noautoopen "$work/rw.dmg" | awk '/Apple_HFS/ {print $1}')
mnt="/Volumes/$vol"

# Значок тома.
cp "$app/Contents/Resources/AppIcon.icns" "$mnt/.VolumeIcon.icns"
SetFile -a C "$mnt" 2>/dev/null || true

layout() {
  perl -e 'alarm shift; exec @ARGV' 120 osascript <<OSA
tell application "Finder"
  tell disk "$vol"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set the bounds of container window to {200, 120, 860, 548}
    set opts to the icon view options of container window
    set arrangement of opts to not arranged
    set icon size of opts to 112
    set text size of opts to 13
    set background picture of opts to file ".background:bg.tiff"
    set position of item "ChessCoach.app" of container window to {165, 190}
    set position of item "Applications" of container window to {495, 190}
    update without registering applications
    delay 2
    close
  end tell
end tell
OSA
}
if layout; then echo "раскладка окна dmg: готово"; else echo "раскладка окна dmg: Finder не ответил, образ без фона"; fi
chflags hidden "$mnt/.background" 2>/dev/null || true
sync

for i in 1 2 3 4 5; do hdiutil detach "$dev" >/dev/null 2>&1 && break; sleep 2; [ "$i" = 5 ] && hdiutil detach "$dev" -force >/dev/null; done
rm -f "$dmg"
hdiutil convert "$work/rw.dmg" -format UDZO -imagekey zlib-level=9 -o "$dmg" >/dev/null
hdiutil verify "$dmg" >/dev/null
rm -rf "$work"
du -sh "$dmg"
