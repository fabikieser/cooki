# Firefox Add-ons (addons.mozilla.org, Desktop und Android)

## Name
CooKI für Monsieur Cuisine Smart

## Zusammenfassung
Füllt dein CooKI-Rezept ins Formular „Rezept erstellen“ auf monsieur-cuisine.com. Unabhängig, speichert nie selbst.

## Beschreibung
CooKI bringt dein Rezept ohne Abtippen zu Monsieur Cuisine, am PC und auf dem Android-Handy.

1. Rezept in CooKI (cooki.kieserit.io) erstellen und kopieren.
2. Bei monsieur-cuisine.com anmelden und „Rezept erstellen“ öffnen.
3. In der CooKI-Leiste unten auf „Ausfüllen“ tippen, prüfen, „Weiter“.
4. Du prüfst alles und speicherst selbst.

Die Erweiterung klickt nie auf Speichern oder Veröffentlichen, sammelt keine Daten und braucht kein Passwort von dir.

CooKI ist ein unabhängiges Werkzeug von KIeserIT, ohne Verbindung zu Lidl, SilverCrest oder Monsieur Cuisine und
von ihnen weder unterstützt noch geprüft. Die Markennamen gehören ihren Inhabern.

## Kategorie
Desktop: „Sonstiges“ (Other). Android: die nächstliegende angebotene Kategorie, sonst „Sonstiges“.

## Einzelzweck
Ein selbst kopiertes CooKI-Rezept in das Formular „Rezept erstellen“ auf monsieur-cuisine.com eintragen.

## Begründung je Berechtigung
- **clipboardRead:** liest das kopierte Rezept, erst nach Klick auf „Ausfüllen“.
- **Zugriff auf monsieur-cuisine.com:** zeigt die Leiste und füllt das Formular. Keine anderen Seiten.

## Datenschutz
- Sammelt nichts (`data_collection_permissions: none` steht im Manifest).
- Datenschutz-Link: https://cooki.kieserit.io/datenschutz.html

## Benötigte Bilder
- Symbol 128 × 128 PNG (`extension/icons/128.png`)
- Bildschirmfotos, empfohlen 1280 × 800; für Android zusätzlich ein Hochformat-Foto

## Hinweis für die Prüfung
Kein Build-Schritt, keine Bibliotheken, kein Minifizieren: das Paket ist der Quelltext. `content.js` wird zusätzlich als
Lesezeichen-Skript von cooki.kieserit.io angeboten; die Erweiterung selbst lädt keinen Code nach.
Für das Formular ist ein kostenloses Monsieur-Cuisine-Konto nötig.

## Einreichen (Fabian)
1. https://addons.mozilla.org/developers/ öffnen, Mozilla-Konto mit Bestätigung in zwei Schritten (kostenlos).
2. Paket bauen: `cd extension && zip -r ../cooki-1.0.0.zip manifest.json content.js popup.html icons`
   (vorab prüfen: `npx web-ext lint -s extension`)
3. „Neues Add-on einreichen“, „Auf dieser Website“, ZIP hochladen, Firefox und Firefox für Android ankreuzen.
4. Texte und Bilder eintragen, Lizenz wählen, Hinweis für die Prüfung einfügen, absenden.
