#!/bin/bash
# npm run paket – baut die Erweiterung (Chrome, MV3) und packt ein ZIP mit README (1-browser-wxt, Abschnitt 10).
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"; cd "$DIR"
NAME="zumapps-pruefer"; OUT="Erweiterung"
VERSION="$(node -p "require('./package.json').version")"; ZIPNAME="$NAME-$VERSION.zip"
npm run build
rm -rf "$OUT/$NAME-chrom"
mv "$OUT/chrome-mv3" "$OUT/$NAME-chrom"
cp "README.md" "$OUT/README.md"
# signierte Firefox-Fassung (von Mozilla), falls vorhanden, ins Paket legen
XPI="$(ls ../Firefox/$NAME-$VERSION-firefox.xpi 2>/dev/null | head -1)"
if [ -n "$XPI" ]; then cp "$XPI" "$OUT/$NAME-firefox.xpi"; else echo 'Hinweis: keine signierte .xpi für diese Version in ../Firefox – Paket nur mit Chrome'; fi
# zip kann nicht immer in einen gemounteten Ordner schreiben; deshalb außerhalb bauen und hineinkopieren
WORK="${TMPDIR:-/tmp}/zipwork.$$"; rm -rf "$WORK"; mkdir -p "$WORK/staging/$OUT" "$WORK/out"
(cd "$OUT" && find . \( -name '.DS_Store' -o -name '*.bak' -o -name '*.zip' -o -name 'firefox-mv3' \) -prune -o -type f -print) \
  | sed 's|^\./||' | while read -r f; do
      mkdir -p "$WORK/staging/$OUT/$(dirname "$f")"; cp "$OUT/$f" "$WORK/staging/$OUT/$f"
    done
(cd "$WORK/staging" && zip -q -r -X "$WORK/out/$ZIPNAME" "$OUT")
mkdir -p "$DIR/dist"; cp "$WORK/out/$ZIPNAME" "$DIR/dist/$ZIPNAME"; rm -rf "$WORK"
# Feste Fassung für GitHub: immer die neueste, Link ändert sich nie
cp "$DIR/dist/$ZIPNAME" "$DIR/dist/$NAME.zip"
[ -n "$XPI" ] && cp "$XPI" "$DIR/dist/$NAME-firefox.xpi" || true
echo "Fertig: $DIR/dist/$ZIPNAME"
echo "In Chrome: chrome://extensions → Entwicklermodus → „Entpackte Erweiterung laden“ → Ordner $OUT/$NAME-chrom"
