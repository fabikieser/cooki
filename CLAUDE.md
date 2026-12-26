# Projekt: CooKI

Kostenlose, quelloffene Rezept-App unter https://cooki.kieserit.io. Die eigene KI des Nutzers schreibt das Rezept, CooKI prüft es und führt beim Kochen. **Dieses Repo ist öffentlich:** keine privaten Angaben, Zugangsdaten oder echten Kundendaten, auch nicht in Commits.

## Grundsätze
- Reines JavaScript ohne Framework und ohne Abhängigkeiten im ausgelieferten Code. Kein Server speichert etwas, alles bleibt im Browser.
- Fremde Daten (KI-Antwort, geteilter Link, Sicherung) laufen immer durch `validateRecipe` und kommen nur per `textContent` in die Seite. Die strenge CSP steht in `deploy/Caddyfile.beispiel`.
- Texte für Menschen ohne Technikwissen, Tippziele mindestens 48 px.
- Alte gespeicherte Rezepte (`cooki_rezepte_v1`) müssen lesbar bleiben, defekte Einträge nie überschreiben.
- Unabhängiges Projekt, keine App von Lidl oder SilverCrest; Hinweis in Fußzeile und README behalten.

## Ausfüllhilfe (`extension/content.js`)
- Läuft als Erweiterung und als Lesezeichen (`/ausfuellen.js`), weil Chrome am Handy keine Erweiterungen kann. Beide nutzen dieselbe Datei.
- Zwei Manifeste (26.12.2026): `manifest.webmanifest` (`display: "browser"`, Standard und Android) und `app.webmanifest` (`standalone`, setzt `app.js` überall außer auf Android). Bei der App sind `scope` und `start_url` `/app.html` (Kopie von `index.html`, entsteht beim Bauen), damit die Einrichtungsseite außerhalb liegt.
- Android nie wieder als App: Chrome lässt keine Seite aus dem App-Fenster in den echten Browser springen, `intent://` mit und ohne `package` bleibt drin (`isNavigationToSelf` in Chromiums `ExternalNavigationHandler`). Der Umweg über ⋮ → „In Chrome öffnen“ war Fabi zu unbequem. iPhone ab iOS 17 springt über `x-safari-https://` (nicht von Apple dokumentiert).
- Die Zielseite nutzt Vuetify 2. Einheiten sind Auswahllisten (`waehleAusListe`), keine Textfelder; ohne „Portionen“ bleibt das Rezept unvollständig.
- „Manuelles Kochen“ hat kein Anweisungsfeld: `mitAnweisung` rettet den Text in den Titel oder einen Schritt davor.
- Connect (`mcconnect`): Schritte haben dort keinen Titel, Kneten heißt „Einfaches Kneten“ (45–120 s speicherbar), bei Hitze oder Linkslauf höchstens Stufe 3.
- Compact (`mccompact`, SMCC 1100): Schritt-Dialog mit Titel wie beim Smart, Programmliste wie beim Connect. Grenzen aus Anleitung und Formular (23.12.2026): 1,5 Liter, Kneten 45–90 s und nur einmal, über 10 Min. höchstens Stufe 6. Klickwege am echten Formular geprüft (23.12.2026), am Gerät noch nicht.
- Nach Änderungen auf der echten Seite in Handy- und Computerbreite prüfen, dabei nichts speichern oder veröffentlichen.

## Befehle
- `npm test` (Kernlogik), `npm run test:browser` (Oberfläche und Ausfüllhilfe, braucht Playwright; Pfad notfalls per `PLAYWRIGHT=…/index.mjs`)
- `npm start` (baut `dist/`, http://localhost:8091)
- `DEPLOY_HOST=… ./deploy/deploy.sh` (nur nach Freigabe)
