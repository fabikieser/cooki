// Klickt den ganzen Ablauf in der echten App durch und legt die Ansichten samt Tippstellen für das Ablauf-Video ab.
// Aufruf: npm run bauen, dann PLAYWRIGHT=…/index.mjs node video/ablauf-fotos.mjs   (Ergebnis: video/bilder/ablauf/, nicht im Repo)
import { mkdirSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const ordner = fileURLToPath(new URL("bilder/ablauf/", import.meta.url));
mkdirSync(ordner, { recursive: true });
// dist/ unter der echten Adresse ausliefern (ohne Netz), sonst zeigt der QR-Code im Video auf einen Testserver
const ADRESSE = "https://cooki.kieserit.io", TYPEN = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const browser = await chromium.launch();
const punkte = {};
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, hasTouch: true, colorScheme: "light", reducedMotion: "reduce", serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
  const p = await context.newPage();
  p.on("pageerror", (e) => { throw e; });
  await p.clock.install();
  await p.addInitScript(() => { window.open = () => null; });
  await context.route("**/*", (weg) => {
    const { origin, pathname } = new URL(weg.request().url()), datei = pathname === "/" ? "/index.html" : pathname;
    return origin === ADRESSE ? weg.fulfill({ path: fileURLToPath(new URL(`../dist${datei}`, import.meta.url)), contentType: TYPEN[extname(datei)] }) : weg.abort();
  });
  await p.goto(`${ADRESSE}/`);
  const foto = (name, optionen = {}) => p.screenshot({ path: `${ordner}${name}.jpg`, type: "jpeg", quality: 90, ...optionen });
  // Mitte eines Elements merken, dort setzt die Bühne den Finger hin
  const punkt = async (name, wahl) => { const b = await p.locator(wahl).boundingBox(); punkte[name] = [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; };
  const nachOben = (wahl, rand = 12) => p.evaluate(([w, r]) => window.scrollTo(0, document.querySelector(w).getBoundingClientRect().top + scrollY - r), [wahl, rand]);

  await foto("geraet"); await punkt("geraet", '[data-geraet="mcsmart"]');
  await p.click('[data-geraet="mcsmart"]');

  await nachOben("#wunsch-form");
  const wunsch = "Etwas Cremiges mit Gnocchi und Tomaten";
  for (let i = 0; i <= 8; i++) { await p.fill("#eingabe", wunsch.slice(0, Math.round((wunsch.length * i) / 8))); await foto(`wunsch${i}`); }
  const chip = (t) => `.chips label:has-text("${t}")`;
  await punkt("schnell", chip("Schnell")); await p.click(chip("Schnell")); await foto("chip1");
  await punkt("familie", chip("Familie")); await p.click(chip("Familie")); await foto("chip2");

  await nachOben('section[aria-labelledby="s1"]'); await foto("ki"); await punkt("ki", '[data-ki="gemini"]');
  await p.click('[data-ki="gemini"]'); await p.waitForSelector("#weiter[open]");
  await foto("kopiert"); await punkt("kopiert", "#btn-ki-auf");
  await p.click("#btn-ki-auf");
  await p.evaluate(() => { document.getElementById("weiter").close(); document.getElementById("meldung").hidden = true; });

  await nachOben('section[aria-labelledby="s2"]'); await foto("antwort"); await punkt("antwort", "#antwort");
  const s = (titel, anweisung, modus, dauer_sekunden, stufe, rest) => ({ titel, anweisung, modus, dauer_sekunden, stufe, ...rest });
  const z = (name, menge, einheit) => ({ name, menge, einheit });
  await p.fill("#antwort", "```json\n" + JSON.stringify({
    titel: "Cremige Tomaten-Gnocchi", kurzbeschreibung: "Feierabend-Gericht in einem Topf, ideal für die ganze Familie.",
    portionen: 4, vorbereitungszeit_min: 10, gesamtzeit_min: 25,
    zutaten: [z("Zwiebel", 1, "Stück"), z("Knoblauchzehe", 2, "Stück"), z("Olivenöl", 20, "g"), z("Passierte Tomaten", 500, "g"), z("Gnocchi", 500, "g"), z("Frischkäse", 150, "g")],
    schritte: [
      s("Zerkleinern", "Zwiebel und Knoblauch einfüllen, zerkleinern und nach unten schieben.", "zerkleinern", 5, 6),
      s("Anbraten", "Olivenöl zugeben und ohne Messbecher anschwitzen.", "anbraten", 180, 1, { temperatur_c: 120, messbecher_eingesetzt: false }),
      s("Soße kochen", "Passierte Tomaten, 200 ml Wasser, Salz und Pfeffer aufkochen.", "kochen", 300, 2, { temperatur_c: 100 }),
      s("Gnocchi garen", "Gnocchi zugeben und im Linkslauf gar ziehen.", "kochen", 480, 1, { temperatur_c: 100, linkslauf: true }),
      s("Cremig rühren", "Frischkäse unterrühren und heiß servieren.", "ruehren", 60, 2, { temperatur_c: 80, linkslauf: true }),
    ],
    tipps: ["Mit frischem Basilikum und Parmesan servieren."],
  }) + "\n```");
  await p.waitForSelector("#rezept:not([hidden])");
  await nachOben("#rezept"); await foto("rezept"); await punkt("kochen", "#btn-kochen"); await punkt("teilen", "#btn-teilen"); await punkt("uebertragen", "#btn-uebertragen");
  await p.evaluate(() => { document.getElementById("meldung").hidden = true; });
  await foto("rezept-ruhe");
  // Ganzes Rezept für die Kamerafahrt, bis zum Ende der Schritte
  const lang = await p.evaluate(() => { const a = document.getElementById("rezept").getBoundingClientRect(), e = document.getElementById("r-schritte").getBoundingClientRect(); return { x: 0, y: a.top + scrollY - 12, width: 390, height: e.bottom - a.top + 24 }; });
  await foto("rezept-lang", { fullPage: true, clip: lang }); punkte.lang = Math.round(lang.height);

  await p.click("#btn-teilen"); await p.waitForSelector("#teilen[open]"); await foto("teilen");
  await p.evaluate(() => document.getElementById("teilen").close());
  await p.click("#btn-uebertragen"); await p.waitForSelector("#uebertragen-box:not([hidden])");
  await p.evaluate(() => { document.getElementById("meldung").hidden = true; });
  await nachOben("#btn-teilen", 60); await foto("uebertragen"); await punkt("mc", "#mc-link");
  await nachOben("#rezept");
  await p.click("#btn-kochen"); await p.waitForSelector("#koch[open]");
  await foto("koch1"); await punkt("timer", "#btn-timer");
  await p.click("#btn-timer");
  for (let i = 0; i < 6; i++) { await foto(`koch1-${i}`); await p.clock.runFor(1000); }
  await punkt("weiter", "#btn-weiter"); await p.click("#btn-weiter"); await foto("koch2"); await punkt("timer2", "#btn-timer");
  await p.click("#btn-timer");
  for (let i = 0; i < 4; i++) { await foto(`koch2-${i}`); await p.clock.runFor(1000); }
  writeFileSync(`${ordner}punkte.js`, `window.P=${JSON.stringify(punkte)}\n`);
  console.log(punkte);
} finally { await browser.close(); }
