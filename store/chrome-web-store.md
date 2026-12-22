# Chrome Web Store (auch Grundlage für Edge Add-ons)

## Name
CooKI für Monsieur Cuisine Smart

## Kurzbeschreibung (höchstens 132 Zeichen)
Füllt dein CooKI-Rezept ins Formular „Rezept erstellen“ auf monsieur-cuisine.com. Unabhängig, speichert nie selbst.

## Lange Beschreibung
CooKI bringt dein Rezept ohne Abtippen zu Monsieur Cuisine.

So geht es:
1. Rezept in CooKI (cooki.kieserit.io) erstellen und kopieren.
2. Bei monsieur-cuisine.com anmelden und „Rezept erstellen“ öffnen.
3. In der CooKI-Leiste unten auf „Ausfüllen“ tippen, prüfen, „Weiter“. Titel, Beschreibung, Zeiten, Zutaten und Schritte samt Geräteeinstellungen werden eingetragen.
4. Du prüfst alles und speicherst selbst.

Die Erweiterung klickt nie auf Speichern oder Veröffentlichen. Sie sammelt keine Daten und sendet nichts an uns.
Sie braucht kein Passwort von dir.

Wichtig: CooKI ist ein unabhängiges Werkzeug von KIeserIT. Es steht in keiner Verbindung zu Lidl, SilverCrest oder
Monsieur Cuisine und wird von ihnen weder unterstützt noch geprüft. Die Markennamen gehören ihren Inhabern und
dienen nur zur Beschreibung, womit die Erweiterung funktioniert. Ändert die Website ihr Formular, kann das Ausfüllen
bis zum nächsten Update teilweise ausfallen.

## Kategorie
Lifestyle > Haushalt (Household). Sprache: Deutsch.

## Einzelzweck
Die Erweiterung hat genau einen Zweck: ein CooKI-Rezept, das die Person selbst kopiert hat, in das Formular
„Rezept erstellen“ auf monsieur-cuisine.com einzutragen.

## Begründung je Berechtigung
- **clipboardRead:** Nach einem Klick auf „Ausfüllen“ wird das kopierte Rezept aus der Zwischenablage gelesen. Ohne Klick wird nichts gelesen.
- **Inhaltsskript auf monsieur-cuisine.com (www und ohne www):** zeigt dort die Leiste und füllt die Formularfelder. Auf anderen Seiten läuft nichts.
- **Remote-Code:** keiner. Der gesamte Code liegt im Paket.

## Datenschutzangaben
- Erhobene Daten: keine (alle Häkchen leer lassen).
- Kein Verkauf, keine Weitergabe, keine Nutzung für andere Zwecke, keine Bonitätsprüfung (alle drei Zusicherungen ankreuzen).
- Das zuletzt benutzte Rezept bleibt nur im Sitzungsspeicher des Browser-Tabs.
- Datenschutz-Link: https://cooki.kieserit.io/datenschutz.html

## Benötigte Bilder
- Symbol 128 × 128 PNG (`extension/icons/128.png`)
- 1 bis 5 Bildschirmfotos, 1280 × 800 (oder 640 × 400)
- Kleine Werbekachel 440 × 280
- Optional: große Kachel 1400 × 560
- Keine Logos oder Produktfotos von Lidl oder SilverCrest verwenden.

## Einreichen (Fabian)
1. https://chrome.google.com/webstore/devconsole öffnen, einmalig 5 US-Dollar Gebühr zahlen, Bestätigung in zwei Schritten aktivieren, Kontakt-Mail bestätigen.
2. Prüfen, dass https://cooki.kieserit.io/datenschutz.html erreichbar ist und die Erweiterung nennt.
3. Paket bauen: `cd extension && zip -r ../cooki-1.0.0.zip manifest.json content.js popup.html icons`
4. „Neues Element“, ZIP hochladen, Texte und Bilder von oben eintragen, Datenschutz-Reiter ausfüllen.
5. Sichtbarkeit „Öffentlich“, zur Prüfung einreichen. Testhinweis: „Für das Formular ist ein kostenloses Monsieur-Cuisine-Konto nötig.“ und ein Beispielrezept beilegen.
6. Edge: https://partner.microsoft.com/dashboard/microsoftedge (kostenlos), dasselbe ZIP.
