<div align="center">

<img src="static/cooki-logo-512.jpg" alt="CooKI, ein freundlicher Kochroboter" width="160">

# CooKI

**Deine KI schreibt das Rezept, CooKI prüft es und kocht mit dir.**<br>
Kostenlos, ohne Konto, ohne Werbung.

**[➡️ CooKI öffnen: cooki.kieserit.io](https://cooki.kieserit.io/)**

[![Tests](https://github.com/fabikieser/cooki/actions/workflows/tests.yml/badge.svg)](https://github.com/fabikieser/cooki/actions/workflows/tests.yml)
[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-ff6b2c.svg)](LICENSE)

<img src="docs/bilder/start.jpg" alt="Startseite: Wunsch eingeben und KI auswählen" width="31%">
<img src="docs/bilder/rezept.jpg" alt="Fertiges Rezept mit Zutaten und Knöpfen" width="31%">
<img src="docs/bilder/kochmodus.jpg" alt="Kochmodus mit großer Schrift und Timer" width="31%">

</div>

Ich habe CooKI für meine Frau gebaut. Jetzt ist es ein Weihnachtsgeschenk 2026 von [KIeserIT](https://kieserit.io/) an alle,
die mit dem Monsieur Cuisine, einer anderen Küchenmaschine oder einfach am Herd kochen.

[Was es kann](#was-es-kann) · [So benutzt du es](#so-benutzt-du-es) · [Datenschutz](#datenschutz) ·
[Für Entwickler](#für-entwickler) · [Mitmachen](#mitmachen) · [English](#english)

## Was es kann

- **Rezepte nach Wunsch:** aus einer Idee, aus Resten im Kühlschrank, aus einem vorhandenen Rezept oder vom Foto.
- **Passend zum Gerät:** Monsieur Cuisine Smart, Monsieur Cuisine Connect und Compact (beide Beta), andere Küchenmaschinen oder Herd und Backofen.
- **Geräte wechseln:** „Für mein Gerät anpassen“ lässt deine KI ein geteiltes Rezept umschreiben, zum Beispiel vom Smart für Connect oder Compact.
- **Mit deiner KI:** Du nutzt deinen eigenen Chat bei Gemini, ChatGPT oder Claude. Einen Schlüssel brauchst du nicht.
- **Geprüft:** CooKI kontrolliert Temperaturen, Stufen und Zeiten, bevor du kochst.
- **Kochmodus:** große Schrift, Timer je Schritt, der Bildschirm bleibt an.
- **Als App:** lässt sich auf iPhone und Computer installieren, auf Android öffnet das Symbol auf dem Startbildschirm direkt den Browser.
- **Praktisch:** auf andere Portionen umrechnen, per Link oder QR-Code teilen, als Datei sichern, drucken, offline öffnen.
- **Ohne Abtippen:** füllt auf monsieur-cuisine.com das Formular „Rezept erstellen“ für dich aus.

## So benutzt du es

1. [CooKI öffnen](https://cooki.kieserit.io/), Gerät wählen und schreiben, worauf du Lust hast.
2. Auf „Rezept mit Gemini erstellen“ (oder ChatGPT, Claude) tippen. CooKI kopiert dabei den fertigen Auftrag, du fügst ihn im Chat ein und schickst ihn ab.
3. Die Antwort der KI kopieren und in CooKI einfügen. Das Rezept wird geprüft und gespeichert.
4. „Jetzt kochen“ antippen oder das Rezept an den Monsieur Cuisine übertragen.

### An den Monsieur Cuisine Smart, Connect oder Compact übertragen

| Gerät | Weg |
|---|---|
| Android und iPhone | einmal ein Lesezeichen einrichten und es danach auf der Seite aufrufen |
| Computer | die Erweiterung aus diesem Repo oder dasselbe Lesezeichen |

Die [Anleitung](https://cooki.kieserit.io/erweiterung.html) zeigt jeden Schritt, für Android auch als Video. Gespeichert wird bei
Monsieur Cuisine nie automatisch, das machst du am Ende selbst.

> **Stand der Tests:** Das Ausfüllen ist mit Chrome auf Android und am Computer auf der echten Seite geprüft. Vom iPhone fehlt
> noch eine Rückmeldung. Hast du es ausprobiert? Schreib gern ein [Issue](https://github.com/fabikieser/cooki/issues).

## Datenschutz

- Es gibt kein Konto, keine Cookies, kein Tracking und keinen CooKI-Server, der Rezepte speichert.
- Rezepte und Einstellungen liegen nur in deinem Browser. Sichere sie ab und zu als Datei: Wer die Browserdaten löscht, löscht
  auch die Rezepte.
- Beim Teilen steckt das Rezept hinter dem `#` im Link. Diesen Teil schickt der Browser nicht an den Server.
- Was du deiner KI schreibst, verarbeitet deren Anbieter nach seinen eigenen Regeln.

## Für Entwickler

Reines JavaScript ohne Framework, im ausgelieferten Code steckt als einzige fremde Bibliothek ein QR-Code-Generator. Du brauchst
Node ab Version 22 und Python 3 für den kleinen Testserver.

```sh
git clone https://github.com/fabikieser/cooki.git
cd cooki
npm start                # baut dist/ und startet http://localhost:8091
npm test                 # Kernlogik

npm install --no-save playwright && npx playwright install chromium
npm run test:browser     # Oberfläche und Ausfüllhilfe im Browser
```

### So hängt alles zusammen

```mermaid
flowchart TD
  A[Wunsch] -->|buildPrompt| B["Chat bei Gemini,<br>ChatGPT oder Claude"]
  B -->|Antwort einfügen| C{validateRecipe}
  L[Geteilter Link] --> C
  D[Sicherungsdatei] --> C
  C -->|gültig| E[Rezept im Browser]
  C -->|ungültig| F["Verständliche<br>Fehlermeldung"]
  E --> G[Kochmodus]
  E --> H["Link, QR-Code, Datei"]
  E -->|Zwischenablage| I["Ausfüllhilfe auf<br>monsieur-cuisine.com"]
```

Jedes Rezept läuft durch `validateRecipe`, egal woher es kommt. Fremder Text wird nur als Text angezeigt, nie als HTML, und eine
strenge Content-Security-Policy sichert das zusätzlich ab.

| Ordner | Inhalt |
|---|---|
| `static/core.js` | Geräteprofile, Auftrag an die KI, Prüfung, Umrechnen, Teilen, Sicherung |
| `static/app.js`, `index.html`, `style.css` | Oberfläche |
| `static/sw.js` | Offline-Modus |
| `extension/` | Ausfüllhilfe, läuft als Erweiterung und als Lesezeichen ([mehr dazu](extension/README.md)) |
| `tests/` | Tests für Kernlogik, Oberfläche und Ausfüllhilfe |
| `scripts/`, `deploy/` | Bauen und Ausspielen, Beispiel für den Webserver Caddy |
| `store/` | Texte für die Erweiterungs-Stores |
| `video/` | Bühne und Skripte für die Videos zum Lesezeichen und zum [ganzen Ablauf](https://kieserit.io/projekte/cooki/#video) |

### Eigene Instanz

CooKI besteht nur aus statischen Dateien. `npm run bauen` legt sie in `dist/` ab, jeder Webserver mit HTTPS kann sie ausliefern.
Die passenden Kopfzeilen stehen in [`deploy/Caddyfile.beispiel`](deploy/Caddyfile.beispiel). Das Lesezeichen lädt die
Ausfüllhilfe von `cooki.kieserit.io`, diese Adresse änderst du dafür in `static/erweiterung.html`.

## Mitmachen

Ideen, Fehler und Verbesserungen sind willkommen, auch ohne Programmierkenntnisse. Schreib einfach ein
[Issue](https://github.com/fabikieser/cooki/issues). Besonders gesucht:

- Profile für weitere Küchenmaschinen
- Rückmeldungen vom iPhone
- Übersetzungen

Wie es geht, steht in [CONTRIBUTING.md](CONTRIBUTING.md), was sich geändert hat, im [CHANGELOG](CHANGELOG.md).

## Unterstützen

CooKI ist und bleibt kostenlos. Wer mag, kann das Projekt mit einem [freiwilligen Trinkgeld](https://buy.stripe.com/8x29ATeuh3dp05b9dS6oo02) unterstützen.

## Hinweise

CooKI ist ein unabhängiges Projekt und keine App von Lidl oder SilverCrest. „Monsieur Cuisine“ ist eine Marke der jeweiligen
Inhaber. KI kann sich irren: Prüfe bei Allergien jede Zutat selbst und gare Fleisch vollständig durch.

Lizenz: [MIT](LICENSE). Name und Logo „CooKI“ und „KIeserIT“ gehören nicht zur Lizenz. Enthält
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) von Kazuhiko Arase (MIT).

## English

CooKI is a free, private recipe web app with a German user interface. Your own AI chat (Gemini, ChatGPT or Claude) writes the
recipe, CooKI validates it for your appliance and guides you through cooking. No account, no tracking, no server-side storage.
Plain JavaScript, no framework, MIT licensed. Contributions welcome, in English too.
