#!/bin/bash
# npm run paket-firefox – baut die Firefox-Fassung (MV3), prüft sie mit web-ext lint und legt
# Erweiterungs-ZIP + Quellcode-ZIP in ../Firefox/ (Einreichung bei addons.mozilla.org).
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"; cd "$DIR"
VERSION="$(node -p "require('./package.json').version")"
npx wxt zip -b firefox
npx web-ext lint --source-dir=Erweiterung/firefox-mv3 || true
ZIEL="$DIR/../Firefox"; mkdir -p "$ZIEL"
cp "Erweiterung/zumapps-pruefer-$VERSION-firefox.zip" "$ZIEL/"
cp "Erweiterung/zumapps-pruefer-$VERSION-sources.zip" "$ZIEL/zumapps-pruefer-$VERSION-quellcode.zip"
echo "Fertig: $ZIEL"; ls -la "$ZIEL"
