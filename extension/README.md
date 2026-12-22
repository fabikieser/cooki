# CooKI für Monsieur Cuisine Smart

Eine kleine Leiste auf monsieur-cuisine.com, die dein CooKI-Rezept in das vierseitige Formular „Rezept erstellen“
füllt. Gespeichert und veröffentlicht wird nie automatisch. Unabhängiges Werkzeug, nicht von Lidl oder SilverCrest.

## Zwei Startwege, eine Datei (`content.js`)

| Wo | Wie |
|---|---|
| Chrome, Edge, Firefox (auch Firefox für Android) | als Erweiterung, die Leiste erscheint von selbst |
| Jedes andere Smartphone | Lesezeichen lädt `https://cooki.kieserit.io/ausfuellen.js` (dieselbe Datei) als Seitenskript |

Weil die Datei auch als Seitenskript läuft, darf sie keine `chrome.*`-Aufrufe enthalten.

## Benutzung
1. In CooKI dein Rezept kopieren.
2. Auf monsieur-cuisine.com anmelden und „Rezept erstellen“ öffnen.
3. „Ausfüllen“, kurz prüfen, „Weiter“, auf allen vier Seiten. Am Ende speicherst du selbst.

Kommt die Leiste nicht an die Zwischenablage, gibt es ein Feld zum Einfügen.

## Zum Entwickeln laden
- **Chrome/Edge:** `chrome://extensions` (bzw. `edge://extensions`), Entwicklermodus an, „Entpackte Erweiterung laden“, Ordner `extension/`.
- **Firefox:** `about:debugging#/runtime/this-firefox`, „Temporäres Add-on laden“, `manifest.json` wählen.
- **Firefox für Android:** `npx web-ext run -t firefox-android --adb-device <id> -s extension` (USB-Debugging an).

Test (erfundene Seite, kein Netz): `PLAYWRIGHT=/pfad/zu/playwright/index.mjs node tests/test_erweiterung.mjs`

## Wenn Lidl die Seite ändert
Auf der betroffenen Seite bei gedrückter Umschalttaste auf den Schriftzug **CooKI** in der Leiste klicken. Das kopiert
eine Liste aller sichtbaren Felder und Knöpfe. Damit die Selektoren in `content.js` (`fuelle…`-Funktionen) anpassen.
