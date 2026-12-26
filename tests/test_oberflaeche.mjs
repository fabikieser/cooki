/**
 * Oberflächentest: baut dist/, liefert es mit der strengen CSP aus und klickt die Abläufe durch.
 * Lokal: PLAYWRIGHT=$HOME/Entwicklung/tv-muenster/node_modules/playwright/index.mjs node tests/test_oberflaeche.mjs
 * BILDER=<Ordner> speichert zusätzlich Bildschirmfotos.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const wurzel = fileURLToPath(new URL("..", import.meta.url));
execFileSync("bash", [join(wurzel, "scripts/bauen.sh")], { stdio: "inherit" });

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self'; connect-src 'self' https://generativelanguage.googleapis.com https://api.openai.com https://api.anthropic.com; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const TYPEN = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".png": "image/png", ".webmanifest": "application/manifest+json", ".mp4": "video/mp4", ".txt": "text/plain", ".zip": "application/zip" };
const server = createServer((req, res) => {
  let pfad = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (pfad === "/") pfad = "/index.html";
  try {
    const inhalt = readFileSync(join(wurzel, "dist", pfad));
    res.writeHead(200, { "Content-Type": TYPEN[extname(pfad)] || "application/octet-stream", "Content-Security-Policy": CSP });
    res.end(inhalt);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ADRESSE = `http://127.0.0.1:${server.address().port}`;

// Installierbar, aber die Einrichtung des Lesezeichens muss außerhalb der App liegen
const liesManifest = (name) => JSON.parse(readFileSync(join(wurzel, "dist/static", name), "utf8"));
assert.equal(liesManifest("manifest.webmanifest").display, "browser");
const manifest = liesManifest("app.webmanifest");
assert.equal(manifest.display, "standalone");
assert.ok(manifest.start_url.startsWith(manifest.scope));
assert.ok(!"/erweiterung.html".startsWith(manifest.scope));

const bilder = process.env.BILDER;
if (bilder) mkdirSync(bilder, { recursive: true });
const fehler = [];
const browser = await chromium.launch();

// Lesezeichen-Code: Manche Handy-Browser lehnen Adressen mit Leerzeichen ab. Als Adresse aufgerufen muss er die Ausfüllhilfe laden
{
  const page = await browser.newPage();
  await page.goto(`${ADRESSE}/erweiterung.html`);
  const code = await page.locator("#code").inputValue();
  assert.doesNotMatch(code, /\s/);
  await page.route("https://www.monsieur-cuisine.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<body><p id=da>da</p></body>" }));
  await page.route("https://cooki.kieserit.io/ausfuellen.js?*", (r) => r.fulfill({ contentType: "text/javascript", body: "window.geladen = true" }));
  await page.goto("https://www.monsieur-cuisine.com/");
  await page.evaluate((c) => { location.href = c; }, code);
  await page.waitForFunction(() => window.geladen && document.getElementById("da"));
  await page.close();
}

/** Meldet die Adresse, die die Seite als Nächstes ansteuert, auch bei Schemas, die Chromium nicht kennt. */
async function cdpNavigation(page, fertig) {
  const cdp = await page.context().newCDPSession(page);
  cdp.once("Page.frameRequestedNavigation", (e) => fertig(e.url));
  await cdp.send("Page.enable");
}

async function seite(breite, farbe, optionen = {}) {
  const context = await browser.newContext({ viewport: { width: breite, height: breite > 800 ? 800 : 740 }, colorScheme: farbe, permissions: ["clipboard-read", "clipboard-write"], ...optionen });
  const page = await context.newPage();
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) fehler.push(`${breite} ${farbe}: ${m.text()}`); });
  page.on("pageerror", (e) => fehler.push(`${breite} ${farbe}: ${e.message}`));
  page.on("dialog", (d) => { fehler.push(`unerwarteter Dialog: ${d.message()}`); d.dismiss(); });
  return { context, page };
}
const nichtQuer = async (page, wo) => {
  const zuBreit = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll("dialog[open]")].some((e) => e.scrollWidth > e.clientWidth));
  assert.ok(!zuBreit, `waagerechtes Scrollen: ${wo}`);
};
const foto = async (page, name, breite, farbe) => {
  if (!bilder || !((breite === 390 && farbe === "light") || (breite === 1280 && farbe === "dark"))) return;
  await page.evaluate(() => { const m = document.getElementById("meldung"); if (m) m.hidden = true; });
  await page.screenshot({ path: join(bilder, `${name}-${breite}-${farbe}.png`) });
};
const antwort = (titel, extra = {}) => "Gern!\n```json\n" + JSON.stringify({
  titel, portionen: 4, zutaten: [{ name: "Weizenmehl", menge: 1800, einheit: "g" }],
  schritte: [{ titel: "Warten", anweisung: "Kurz warten.", dauer_sekunden: 2 }, { titel: "Ruhen", anweisung: "Ruhen lassen.", dauer_sekunden: 600 }],
  ...extra,
}) + "\n```";

try {
  for (const [breite, farbe] of [[320, "light"], [320, "dark"], [390, "light"], [390, "dark"], [1280, "light"], [1280, "dark"]]) {
    const { context, page } = await seite(breite, farbe);
    await page.goto(ADRESSE);
    assert.ok(await page.isVisible("#geraet-wahl"));
    assert.ok(await page.isHidden("#start"));
    await nichtQuer(page, "Start leer");
    await foto(page, "1-start-leer", breite, farbe);
    await page.click('[data-geraet="maschine"]');
    assert.equal(await page.inputValue("#temp-max"), "120");
    await nichtQuer(page, "Maschinenfelder");
    await page.click('[data-geraet="mcconnect"]');
    await page.click("#btn-beispiel");
    assert.match(await page.getAttribute("#mc-link", "href"), /devices=mc-connect$/);
    assert.ok(await page.isVisible("#btn-uebertragen"));
    await page.click("#btn-geraet");
    await page.click('[data-geraet="mccompact"]');
    assert.equal(await page.textContent("#geraet-name"), "Monsieur Cuisine Compact (Beta)");
    await page.click("#btn-beispiel");
    assert.match(await page.getAttribute("#mc-link", "href"), /devices=mc-compact$/);
    assert.match(await page.textContent("#r-meta"), /^2 Portionen/);
    await page.click("#btn-geraet");
    await page.click('[data-geraet="mcsmart"]');
    assert.equal(await page.textContent("#geraet-name"), "Monsieur Cuisine Smart");
    await page.click(".arten label:has-text('Das ist noch da')");
    assert.equal(await page.textContent("#eingabe-label"), "Was ist noch da?");
    await nichtQuer(page, "Start");
    await foto(page, "2-start-auswahl", breite, farbe);
    // Tippziele: sichtbare Knöpfe mindestens 48 px hoch
    const klein = await page.$$eval("button, a.btn, footer a, summary", (els) =>
      els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 47.5).map((e) => e.textContent.trim()));
    assert.deepEqual(klein, []);
    assert.match(await page.getAttribute("#unterstuetzen", "href"), /^https:\/\/buy\.stripe\.com\//);
    assert.match(await page.getAttribute("#bewerten", "href"), /^https:\/\/search\.google\.com\/local\/writereview/);
    await page.click("#btn-beispiel");
    assert.equal(await page.textContent("#anzahl"), "0"); // Ansehen speichert nicht
    await nichtQuer(page, "Rezept");
    await foto(page, "3-rezept", breite, farbe);
    await page.click("#btn-teilen");
    await page.waitForSelector("#qr");
    await nichtQuer(page, "Teilen");
    await foto(page, "5-teilen", breite, farbe);
    await page.keyboard.press("Escape");
    await page.click("#btn-kochen");
    await page.click("#btn-weiter");
    await page.click("#btn-timer");
    await nichtQuer(page, "Kochmodus");
    await foto(page, "4-kochmodus", breite, farbe);
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => document.activeElement.id), "btn-kochen");
    await page.click("#btn-uebertragen");
    await nichtQuer(page, "Übertragen");
    for (const unter of ["erweiterung.html", "datenschutz.html"]) {
      await page.goto(`${ADRESSE}/${unter}`);
      await nichtQuer(page, unter);
      if (unter === "erweiterung.html") await foto(page, "6-erweiterung", breite, farbe);
    }
    await context.close();
  }

  // Abläufe
  const { context, page } = await seite(390, "light", { acceptDownloads: true });
  // Alter Bestand ohne `geraet`, dazu ein defekter Eintrag, der nie gelöscht werden darf
  await page.goto(`${ADRESSE}/datenschutz.html`);
  await page.evaluate(() => localStorage.setItem("cooki_rezepte_v1", JSON.stringify([
    { id: 1, quelle: "Importiert", rezept: { titel: "Altes Rezept", zutaten: [{ name: "Ei", menge: 1, einheit: "" }], schritte: [{ anweisung: "Kochen" }] } },
    { id: 2, quelle: "kaputt", rezept: { titel: "x" } },
  ])));
  await page.goto(ADRESSE);
  assert.equal(await page.textContent("#anzahl"), "1");
  await page.click('[data-geraet="mcsmart"]');

  // Auftrag kopieren: ohne Eingabe Hinweis, mit Eingabe in der Zwischenablage
  await page.click("#btn-nur-kopieren");
  assert.match(await page.textContent("#status"), /Schreib zuerst/);
  await page.fill("#eingabe", "Gnocchi");
  await page.fill("#ohne", "Nüsse");
  await page.click("#btn-nur-kopieren");
  await page.waitForFunction(() => document.getElementById("status").textContent.includes("kopiert"));
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Nüsse/);

  // KI-Knopf: erst erklären, dass kopiert ist, dann die KI öffnen
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await page.click('[data-ki="gemini"]');
  await page.waitForSelector("#weiter[open]");
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Gnocchi/);
  assert.match(await page.innerText("#btn-ki-auf"), /Gemini öffnen/);
  assert.equal(await page.isVisible("#weiter-foto"), false);
  if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/weiter.png` });
  await page.evaluate(() => { window.open = (url) => { window.geoeffnet = url; }; });
  await page.click("#btn-ki-auf");
  assert.match(await page.evaluate(() => window.geoeffnet), /^https:\/\/gemini\.google\.com/);
  assert.equal(await page.isVisible("#weiter"), false);

  // Unvollständig Eingefügtes bleibt stehen, erst „Rezept übernehmen“ meldet den Fehler
  await page.fill("#antwort", antwort("Suppe").slice(0, 80));
  assert.equal(await page.isVisible("#rezept"), false);
  await page.click("#btn-uebernehmen");
  assert.match(await page.textContent("#status"), /kein vollständiges Rezept/);
  if (process.env.BILDER) {
    await page.click("#status-zu");
    await page.locator("#s2").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.BILDER}/einfuegen.png` });
  }
  await page.fill("#antwort", "");

  // Antwort von Hand eingefügt: Rezept erscheint sofort, bösartiger Titel bleibt Text
  const boese = "<img src=x onerror=alert(1)>";
  await page.evaluate((t) => navigator.clipboard.writeText(t), antwort(boese));
  await page.focus("#antwort");
  await page.keyboard.press("ControlOrMeta+v");
  await page.waitForSelector("#rezept:not([hidden])");
  assert.equal(await page.textContent("#r-titel"), boese);
  assert.equal(await page.locator("main img").count(), 0);
  await page.reload();
  assert.equal(await page.textContent("#anzahl"), "2");
  assert.equal(await page.inputValue("#ohne"), "Nüsse");
  assert.equal(await page.textContent("#geraet-name"), "Monsieur Cuisine Smart");

  // Zusatzknopf: mit Erlaubnis übernimmt er die Antwort, ohne zeigt er den Hinweis
  for (const permissions of [["clipboard-read", "clipboard-write"], []]) {
    const kontext = await browser.newContext({ viewport: { width: 390, height: 740 }, permissions });
    const p = await kontext.newPage();
    await p.goto(ADRESSE);
    await p.click('[data-geraet="mcsmart"]');
    if (permissions.length) await p.evaluate((t) => navigator.clipboard.writeText(t), antwort("Suppe"));
    await p.click("#btn-einfuegen");
    if (permissions.length) {
      await p.waitForSelector("#rezept:not([hidden])");
      assert.equal(await p.textContent("#r-titel"), "Suppe");
    } else {
      await p.waitForFunction(() => document.getElementById("status").textContent.includes("sperrt diesen Knopf"));
      assert.equal(await p.isVisible("#rezept"), false);
    }
    await kontext.close();
  }

  // Teilen-Link in frischem Kontext
  await page.click("#btn-meine");
  await page.click("#meine-liste li >> nth=0 >> text=Öffnen");
  await page.click("#btn-teilen");
  await page.click("#btn-link");
  await page.waitForFunction(() => document.getElementById("teilen-status").textContent);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(link, /\/#[\w-]+&r=/);
  const [bild] = await Promise.all([page.waitForEvent("download"), page.click("#btn-qr-bild")]);
  assert.match(bild.suggestedFilename(), /-qr\.png$/);
  if (bilder) await bild.saveAs(join(bilder, "teilen-bild.png"));
  await page.keyboard.press("Escape");
  const gast = await seite(390, "dark");
  await gast.page.goto(link);
  await gast.page.waitForSelector("#rezept:not([hidden])");
  assert.equal(await gast.page.textContent("#r-titel"), boese);
  assert.equal(await gast.page.textContent("#r-quelle"), "Mit dir geteilt");
  assert.equal(await gast.page.textContent("#anzahl"), "0");
  // Fremdes Gerät: Der Gast hat noch keins gewählt, nimmt den Compact und bekommt den Auftrag zum Umschreiben
  await gast.page.click("#btn-anpassen");
  assert.ok(await gast.page.isVisible("#geraet-wahl"));
  await gast.page.click('[data-geraet="mccompact"]');
  await gast.page.click("#btn-anpassen");
  await foto(gast.page, "6-anpassen", 390, "light");
  await gast.page.click("#btn-nur-kopieren");
  await gast.page.waitForFunction(() => document.getElementById("status").textContent.includes("Auftrag ist kopiert"));
  const umbau = await gast.page.evaluate(() => navigator.clipboard.readText());
  for (const teil of ["Monsieur Cuisine Compact (1,5-Liter", "Übertrage das vorhandene Rezept", boese, '"geraet": "mccompact"', "höchstens 1,5 Liter"]) assert.ok(umbau.includes(teil), teil);
  await gast.page.click("#btn-geraet");
  await gast.page.click('[data-geraet="mcsmart"]');
  assert.ok(await gast.page.isHidden("#btn-anpassen")); // schon fürs eigene Gerät
  await gast.page.click("#btn-speichern");
  assert.equal(await gast.page.textContent("#anzahl"), "1");
  assert.equal(new URL(gast.page.url()).hash, "");
  await gast.page.evaluate(() => (location.hash = "r=kaputt"));
  await gast.page.waitForFunction(() => document.getElementById("status").textContent.includes("beschädigt"));
  await gast.context.close();

  // Umrechnen mit Füllmengen-Warnung
  for (let i = 0; i < 4; i++) await page.click("#um-plus");
  await page.click("#btn-umrechnen");
  assert.match(await page.textContent("#r-titel"), /\(für 8\)/);
  assert.match(await page.textContent("#r-zutaten"), /3600 g/);
  assert.match(await page.textContent("#status"), /3-Liter/);
  assert.equal(await page.textContent("#anzahl"), "3");

  // Kochmodus: Timer läuft beim Blättern weiter und meldet sich
  await page.click("#btn-kochen");
  await page.click("#btn-timer");
  await page.click("#btn-weiter");
  assert.match(await page.textContent("#timer-leiste"), /Schritt 1: /);
  await page.waitForFunction(() => document.getElementById("koch-status").textContent.includes("Schritt 1 ist fertig"), null, { timeout: 5000 });
  await page.click("#btn-koch-zu");

  // Löschen und Rückgängig
  await page.click("#btn-meine");
  await page.click("#meine-liste li >> nth=0 >> text=Löschen");
  assert.equal(await page.textContent("#anzahl"), "2");
  await page.click("#status-aktion");
  assert.equal(await page.textContent("#anzahl"), "3");
  await page.fill("#suche", "altes");
  assert.equal(await page.locator("#meine-liste li").count(), 1);
  await page.fill("#suche", "");
  await nichtQuer(page, "Meine Rezepte");

  // Sichern und Sicherung laden
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#btn-sichern")]);
  assert.match(download.suggestedFilename(), /^cooki-rezepte-\d{4}-\d\d-\d\d\.json$/);
  const sicherung = JSON.parse(readFileSync(await download.path(), "utf8"));
  assert.equal(sicherung.rezepte.length, 4); // auch der defekte bleibt erhalten
  sicherung.rezepte.push({ rezept: { titel: "Neu aus Datei", zutaten: [{ name: "Salz" }], schritte: [{ anweisung: "Salzen" }] } });
  const datei = join(mkdtempSync(join(tmpdir(), "cooki-")), "s.json");
  writeFileSync(datei, JSON.stringify(sicherung));
  await page.setInputFiles("#datei-sicherung", datei);
  await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Geladen"));
  assert.equal(await page.textContent("#status"), "Geladen: 1 neu, 3 schon vorhanden, 1 defekt.");

  // Herd: Beispiel ohne Maschine, keine Übertragung; Druckansicht nur mit Rezept
  await page.click("#btn-meine-zu");
  await page.click("#btn-geraet");
  await page.click('[data-geraet="herd"]');
  await page.click("#btn-beispiel");
  assert.ok(await page.isHidden("#btn-uebertragen"));
  assert.ok(await page.isHidden("#bild-box"));
  assert.match(await page.textContent("#r-meta"), /Herd/);
  await page.emulateMedia({ media: "print" });
  assert.ok(await page.isHidden("#btn-kochen"));
  assert.ok(await page.isHidden("#start"));
  assert.ok(await page.isVisible("#r-titel"));
  await page.emulateMedia({ media: "screen" });

  // Eigener Schlüssel: Anfrage abgefangen, Textblock hinter einem anderen Block wird gefunden
  let anfrage;
  await context.route("https://api.anthropic.com/**", (route) => {
    anfrage = route.request().postDataJSON();
    route.fulfill({ json: { content: [{ type: "thinking", thinking: "" }, { type: "text", text: antwort("Direkt-Rezept", { geraet: "herd" }) }] }, headers: { "access-control-allow-origin": "*" } });
  });
  await page.click("summary");
  await page.selectOption("#byok-anbieter", "anthropic");
  await page.fill("#byok-key", "erfunden");
  await page.click("#byok-form button[type=submit]");
  await page.fill("#eingabe", "Suppe");
  await page.click("#btn-byok-los");
  await page.waitForFunction(() => document.getElementById("r-titel").textContent === "Direkt-Rezept");
  assert.equal(anfrage.model, "claude-haiku-5-5");
  assert.equal(anfrage.max_tokens, 8192);
  assert.ok(!("temperature" in anfrage));

  // Installierte App: Beide Links müssen in den Browser führen
  {
    const c = await browser.newContext();
    const p = await c.newPage();
    await p.goto(ADRESSE);
    const cdp = await c.newCDPSession(p);
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors.filter((f) => f.errorId !== "in-incognito"), []);
    assert.match((await cdp.send("Page.getAppManifest")).url, /app\.webmanifest$/);
    assert.ok(await p.isVisible("#als-app"));
    await c.close();
    // Android: Das Symbol muss den echten Browser öffnen
    const a = await browser.newContext({ userAgent: "Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile Safari/537.36" });
    const ap = await a.newPage();
    await ap.goto(ADRESSE);
    await ap.waitForFunction(() => !document.getElementById("geraet-wahl").hidden);
    assert.match((await (await a.newCDPSession(ap)).send("Page.getAppManifest")).url, /\/manifest\.webmanifest$/);
    await a.close();
  }
  for (const [name, userAgent, ios] of [
    ["Android", "Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile Safari/537.36", false],
    ["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Mobile/15E148", true],
    ["altes iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 16_7 like Mac OS X) Mobile/15E148", true],
  ]) {
    const c = await browser.newContext({ userAgent, permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 390, height: 740 } });
    const p = await c.newPage();
    await p.addInitScript((istIos) => {
      if (istIos) Object.defineProperty(navigator, "standalone", { value: true });
      const echt = window.matchMedia.bind(window);
      window.matchMedia = (q) => (q === "(display-mode: standalone)" ? { matches: true } : echt(q));
    }, ios);
    await p.goto(`${ADRESSE}/app.html`);
    await p.click('[data-geraet="mcsmart"]');
    await p.click("#btn-beispiel");
    await p.click("#btn-uebertragen");
    assert.ok(await p.isHidden("#als-app"), name);
    assert.equal(await p.isVisible("#app-hinweis"), name === "Android", name);
    if (name === "Android") await foto(p, "7-app", 390, "light");
    for (const [link, ziel] of [["#mc-link", "https://www.monsieur-cuisine.com/de/create-recipe?devices=mc-smart"], ["#einrichten-link", `${ADRESSE}/erweiterung.html`]]) {
      if (name === "iPhone") {
        const anfrage = new Promise((r) => cdpNavigation(p, r));
        await p.click(link);
        assert.equal(await anfrage, `x-safari-${ziel}`);
      } else {
        await c.route("https://www.monsieur-cuisine.com/**", (r) => r.fulfill({ contentType: "text/html", body: "ok" }));
        const [fenster] = await Promise.all([c.waitForEvent("page"), p.click(link)]);
        await fenster.waitForURL(ziel);
        await fenster.close();
      }
      assert.equal(p.url(), `${ADRESSE}/app.html`, name);
    }
    await c.close();
  }

  // Offline nach dem ersten Laden (Server aus, Netz aus)
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  server.close();
  server.closeAllConnections();
  await page.reload();
  await page.click("#btn-beispiel");
  assert.equal(await page.textContent("#r-titel"), "Cremige Tomaten-Gnocchi");
  await context.close();

  assert.deepEqual(fehler, []);
  console.log("Oberflächentest grün");
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
