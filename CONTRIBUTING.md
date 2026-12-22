# Mitmachen bei CooKI

Schön, dass du helfen willst! Fehler und Ideen am liebsten als Issue, Änderungen als Pull Request.

- **Einfach bleiben:** CooKI ist für Menschen ohne Technikwissen. Kurze Texte, große Tippziele, keine Fachwörter.
- **Keine Daten sammeln:** kein Tracking, keine Konten, keine fremden Skripte.
- **Keine Abhängigkeiten** im ausgelieferten Code, solange es ohne geht.
- **Fremden Rezepten misstrauen:** Geteilte Rezepte laufen immer durch `validateRecipe` und werden nur als Text angezeigt.
- Kommentare und Texte sind deutsch. Zu neuer Logik gehört ein Test, `npm test` und `npm run test:browser` müssen grün sein.

## Neue Küchenmaschine ergänzen

In `static/core.js` einen Eintrag in `GERAETE` anlegen (Name, höchste Temperatur, Behältergröße), in `static/index.html` die
Auswahl ergänzen und einen Test in `tests/test_cooki_core.mjs` schreiben. Bitte nur Werte aus der Bedienungsanleitung.

## Sicherheitslücken

Bitte nicht öffentlich melden, sondern an kontakt@kieserit.io.
