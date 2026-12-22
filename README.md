<img src="static/cooki-logo-512.jpg" alt="CooKI, ein freundlicher Kochroboter" width="160">

# CooKI

**Deine KI schreibt das Rezept, CooKI prüft es und kocht mit dir.** Kostenlos, ohne Konto, ohne Werbung.

➡️ **[cooki.kieserit.io](https://cooki.kieserit.io/)** · läuft auf jedem Smartphone und am Computer

CooKI ist ein Weihnachtsgeschenk 2026 von [KIeserIT](https://kieserit.io/) für alle Mamas, Papas und alle, die kochen.

## Was es kann

- Rezepte aus einem Wunsch, aus Resten im Kühlschrank, aus einem vorhandenen Rezept oder vom Foto
- für den **Monsieur Cuisine Smart**, andere Küchenmaschinen oder einfach **Herd und Backofen**
- nutzt deinen eigenen Chat bei Gemini, ChatGPT oder Claude, du brauchst keinen Schlüssel
- prüft Temperaturen, Stufen und Zeiten, bevor du kochst
- Kochmodus mit großer Schrift und Timer, Umrechnen auf andere Portionen
- Teilen per Link oder QR-Code, Sicherung als Datei, offline nutzbar
- füllt auf monsieur-cuisine.com das Rezeptformular für dich aus, am Handy per Lesezeichen, am Computer auch als Erweiterung

## Datenschutz

Es gibt keinen CooKI-Server, der etwas speichert. Rezepte und Einstellungen liegen nur im Browser. Beim Teilen steckt das
Rezept hinter dem `#` im Link, und diesen Teil schickt der Browser nicht an den Server.

## Mitmachen

Ideen, Fehler und Verbesserungen sind willkommen, siehe [CONTRIBUTING.md](CONTRIBUTING.md). Besonders gesucht: Profile für
weitere Küchenmaschinen und Übersetzungen.

```sh
npm test                 # Kernlogik (Node ab 22, keine Abhängigkeiten)
npm start                # baut dist/ und startet http://localhost:8091
npm install --no-save playwright && npx playwright install chromium
npm run test:browser     # Oberfläche und Ausfüllhilfe im Browser
```

| Ordner | Inhalt |
|---|---|
| `static/core.js` | Geräteprofile, Auftrag an die KI, Prüfung, Umrechnen, Teilen |
| `static/app.js`, `index.html`, `style.css` | Oberfläche, reines JavaScript ohne Framework |
| `extension/` | Ausfüllhilfe für monsieur-cuisine.com (Erweiterung und Lesezeichen) |
| `video/` | Bühne und Skript für das Video zum Lesezeichen |
| `deploy/` | Skript und Webserver-Beispiel für eine eigene Instanz |

## Hinweise

CooKI ist ein unabhängiges Projekt und keine App von Lidl oder SilverCrest. „Monsieur Cuisine“ ist eine Marke der jeweiligen
Inhaber. KI kann sich irren: Prüfe bei Allergien jede Zutat selbst und gare Fleisch vollständig durch.

Lizenz: [MIT](LICENSE). Name und Logo „CooKI“ und „KIeserIT“ gehören nicht zur Lizenz. Enthält
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) von Kazuhiko Arase (MIT).

---

**English:** CooKI is a free, private recipe web app (German UI). Your own AI chat writes the recipe, CooKI validates it for your
appliance and guides you through cooking. No account, no tracking, no server-side storage. Contributions welcome.
