#!/usr/bin/env bash
# Baut alle Pakete der LSV07 Kasse unter Linux:
#   Linux:   AppImage + .deb
#   Windows: Installer (.exe, ohne Admin-Rechte) — makensis unter Linux, kein Wine
#   macOS:   Intel + Apple Silicon als ZIP, ad hoc signiert (rcodesign)
# Voraussetzung: npm ci; für Mac-Signatur RCODESIGN=/pfad/zu/rcodesign
set -euo pipefail
cd "$(dirname "$0")"
V=$(node -p "require('./package.json').version")
rm -rf dist
npx electron-builder --linux --x64
npx electron-builder --win --x64
M=$(ls -d "$HOME"/.cache/electron-builder/nsis/nsis-3* | head -1)
chmod +x "$M/linux/makensis"
(cd build && NSISDIR="$M" NSISCONFDIR="$M" "$M/linux/makensis" -V2 -DVERSION="$V" installer.nsi)
# Manche Browser/Mailprogramme sperren .exe-Downloads: Installer zusätzlich als ZIP,
# dazu eine Fassung ohne Installation (entpacken, lsv07-kasse.exe starten).
(cd dist && zip -qj "LSV07-Kasse-Setup-$V-Windows.zip" "LSV07-Kasse-Setup-$V.exe")
(cd dist && rm -rf "LSV07-Kasse-$V-Windows-ohne-Installation" && cp -r win-unpacked "LSV07-Kasse-$V-Windows-ohne-Installation" \
  && zip -qry "LSV07-Kasse-$V-Windows-ohne-Installation.zip" "LSV07-Kasse-$V-Windows-ohne-Installation" && rm -rf "LSV07-Kasse-$V-Windows-ohne-Installation")
npx electron-builder --mac --x64 --arm64
for d in mac:x64 mac-arm64:arm64; do
  ordner=${d%%:*}; arch=${d##*:}
  if [ -n "${RCODESIGN:-}" ]; then "$RCODESIGN" sign "dist/$ordner/LSV07 Kasse.app" >/dev/null
  else echo "WARNUNG: ohne RCODESIGN – Mac-Paket ($arch) ist unsigniert und startet auf Apple Silicon nicht."; fi
  (cd "dist/$ordner" && zip -qry --symlinks "../LSV07-Kasse-$V-mac-$arch.zip" "LSV07 Kasse.app")
done
(cd dist && sha256sum LSV07-Kasse-* > SHA256SUMMEN.txt && cat SHA256SUMMEN.txt)
