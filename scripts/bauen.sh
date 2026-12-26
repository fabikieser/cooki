#!/usr/bin/env bash
# Baut die statische Seite nach dist/. Es wird nichts ausgeliefert.
set -euo pipefail
cd "$(dirname "$0")/.."

version=$(git describe --tags --always --dirty 2>/dev/null || date +%Y%m%d%H%M%S)

rm -rf dist
mkdir -p dist
cp -R static dist/static
# Seiten und Service Worker liegen an der Wurzel (nur so gilt der Worker für die ganze Seite)
for datei in index.html datenschutz.html erweiterung.html sw.js; do
  mv "dist/static/$datei" "dist/$datei"
done
# Startseite der installierten App. Eigene Adresse, damit alle anderen Seiten im Browser aufgehen (Manifest: scope)
cp dist/index.html dist/app.html
sed "s|__VERSION__|$version|" static/sw.js > dist/sw.js
find dist -name .DS_Store -delete

cp extension/content.js dist/ausfuellen.js
(cd extension && zip -qrX ../dist/cooki-erweiterung.zip . -x README.md '*.DS_Store')

node scripts/neuigkeiten.mjs > dist/neuigkeiten.json

printf 'User-agent: *\nAllow: /\n' > dist/robots.txt
cat > dist/llms.txt <<'TXT'
# CooKI

> Kostenlose, werbefreie Rezept-App von KIeserIT: Die eigene KI (Gemini, ChatGPT oder Claude) schreibt das Rezept, CooKI prüft es, speichert es im Browser und führt beim Kochen.

- Für Monsieur Cuisine Smart, Connect und Compact, andere Küchenmaschinen oder Herd und Backofen.
- Kein Konto, keine Cookies, kein Tracking. Rezepte bleiben im Browser des Nutzers.
- Rezepte lassen sich per Link oder QR-Code teilen, sichern, drucken und auf andere Portionen umrechnen.
- Unabhängiges Projekt, keine App von Lidl oder SilverCrest.

## Seiten

- [App](https://cooki.kieserit.io/): Rezept erstellen und kochen
- [Übertragen an Monsieur Cuisine](https://cooki.kieserit.io/erweiterung.html): Einrichtung für Android, iPhone und Computer
- [Datenschutz](https://cooki.kieserit.io/datenschutz.html)
- [Quellcode](https://github.com/fabikieser/cooki)
TXT

echo "dist/ gebaut ($version)"
