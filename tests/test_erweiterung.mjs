// Leiste aus extension/content.js gegen eine erfundene MC-Seite; kein Netzzugriff (alles per context.route).
// PLAYWRIGHT=/pfad/playwright/index.mjs node tests/test_erweiterung.mjs [bilderordner]
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";

const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SKRIPT = readFileSync(new URL("../extension/content.js", import.meta.url), "utf8");
const MC = "https://www.monsieur-cuisine.com/de/create-recipe";
const BILDER = process.argv[2];

const SEITE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:sans-serif;margin:16px}input,textarea{display:block;margin:6px 0;max-width:90%}</style>
<h1>Rezept erstellen (erfunden)</h1>
<main id="eins">
  <input placeholder="Gib dem Rezept einen Namen"><textarea></textarea>
  <label><input type="checkbox">leicht</label><label><input type="checkbox">mittel</label><label><input type="checkbox">schwer</label>
  <div><div><input type="number" id="portionen"></div><div><input type="text" id="einheit" readonly></div></div>
  <input type="number" placeholder="-"><input type="number" placeholder="-"><input type="number" placeholder="-"><input type="number" placeholder="-">
  <input placeholder="Kategorie" id="kategorie">
  <div class="v-menu__content menuable__content__active"><div class="v-list-item" data-ziel="einheit">Portionen</div><div class="v-list-item" data-ziel="kategorie">Hauptgericht</div></div>
  <button type="button" id="weiter">Weiter</button>
</main>
<main id="zwei" hidden><input type="number" placeholder="0"><input type="number" placeholder="0"><input type="number" placeholder="0"><input type="number" placeholder="0"></main>
<script>
  for (const o of document.querySelectorAll(".v-list-item")) o.onclick = () => (document.getElementById(o.dataset.ziel).value = o.textContent);
  document.getElementById("weiter").onclick = () => { document.getElementById("eins").hidden = true; document.getElementById("zwei").hidden = false; };
</script>`;

const rezept = (mehr = {}) =>
  JSON.stringify({
    schema: "cooki-mc-smart/v1", titel: "Linsensuppe", kurzbeschreibung: "Warm und einfach.", portionen: 4,
    vorbereitungszeit_min: 15, gesamtzeit_min: 75, schwierigkeit: "mittel", kategorie: "Hauptgericht",
    naehrwerte: { brennwert: 500, eiweiss: 20, kohlenhydrate: 60, fett: 10 }, zutaten: [], schritte: [], ...mehr,
  });

// Anweisungen von Kochschritten gehen nicht verloren: kurz in den Titel, lang als eigener Schritt davor
const teil = SKRIPT.slice(SKRIPT.indexOf("  const istGeraeteschritt"), SKRIPT.indexOf("  async function fuelleSchritte"));
const mitAnweisung = new Function("mappeAutomatikprogramm", `${teil}; return mitAnweisung;`)((s) => (s.modus === "wiegen" ? "Waage" : "Manuelles Kochen"));
const koch = { titel: "Kochen", modus: "kochen", stufe: 1, messbecher_eingesetzt: false };
const lang = "Wasser zugeben und kochen. ".repeat(4).trim();
assert.deepEqual(mitAnweisung([{ ...koch, anweisung: "Wasser zugeben." }]).map((s) => s.titel), ["Kochen: Wasser zugeben. Ohne Messbecher."]);
assert.deepEqual(mitAnweisung([{ ...koch, anweisung: lang }]), [{ titel: "Kochen", anweisung: `${lang} Ohne Messbecher.` }, { ...koch, anweisung: lang }]);
for (const s of [{ titel: "Ruhen", modus: "manuell", anweisung: lang }, { titel: "Wiegen", modus: "wiegen", anweisung: lang }]) assert.deepEqual(mitAnweisung([s]), [s]);

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
  await context.route("**/*", (r) =>
    r.request().resourceType() === "document" ? r.fulfill({ contentType: "text/html", body: SEITE }) : r.abort()
  );
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const seitenfehler = [];
  page.on("pageerror", (e) => seitenfehler.push(e.message));
  // Zwischenablage nachgebaut, damit die echte unberührt bleibt; null = verweigert
  await page.addInitScript(() => {
    window.__clip = null;
    Object.defineProperty(navigator, "clipboard", {
      value: { readText: async () => { if (window.__clip === null) throw new DOMException("nein", "NotAllowedError"); return window.__clip; } },
    });
  });

  const lade = async (url = MC) => {
    await page.goto(url);
    await page.evaluate(() => sessionStorage.clear());
    await page.addScriptTag({ content: SKRIPT });
  };
  const leiste = page.locator("#cooki-floating-bar");
  const knopf = (name) => leiste.getByRole("button", { name, exact: true });
  const feld = leiste.getByPlaceholder("Rezept hier einfügen");
  const status = leiste.getByRole("status");
  const clip = (t) => page.evaluate((v) => (window.__clip = v), t);
  const titel = () => page.getByPlaceholder("Gib dem Rezept einen Namen").inputValue();

  const passtHinein = async () => {
    const m = await page.evaluate(() => {
      const bar = document.getElementById("cooki-floating-bar");
      const r = bar.getBoundingClientRect();
      return {
        links: r.left, rechts: r.right, oben: r.top, unten: r.bottom, b: innerWidth, h: innerHeight,
        zuBreit: [bar, ...bar.querySelectorAll("*")].filter((e) => e.tagName !== "TEXTAREA" && e.clientWidth && e.scrollWidth > e.clientWidth + 1).length,
        kleine: [...bar.querySelectorAll("button")].filter((e) => e.offsetParent && e.offsetHeight < 48).length,
      };
    });
    assert.ok(m.links >= 0 && m.rechts <= m.b && m.oben >= 0 && m.unten <= m.h, JSON.stringify(m));
    assert.equal(m.zuBreit, 0, "Überlauf in der Leiste");
    assert.equal(m.kleine, 0, "Knopf unter 48 px");
  };

  // Ersatzfeld bei verweigerter Zwischenablage, auch bei 320 px ohne Überlauf
  await lade();
  await passtHinein();
  await knopf("Ausfüllen").click();
  await feld.waitFor();
  await passtHinein();

  // Falsches Gerät und falscher Inhalt werden abgelehnt
  await feld.fill(rezept({ schema: "cooki/v1" }));
  assert.match(await status.innerText(), /nicht für den Monsieur Cuisine Smart/);
  for (const falsch of ["Hallo", rezept({ titel: 5 }), rezept({ zutaten: Array(101).fill({}) }), rezept({ schritte: [null] }), rezept({ x: "a".repeat(310_000) })]) {
    await feld.fill("");
    await clip(falsch);
    await knopf("Ausfüllen").click();
    await status.getByText(/kein CooKI-Rezept|zu groß/).waitFor();
    assert.equal(await titel(), "");
  }

  // Bösartiger Titel bleibt Text; zweites Einfügen klappt nur auf
  const boese = '<img src=x onerror="window.__boese=1">' + "Sehrlangerrezeptname".repeat(3);
  await feld.fill(rezept({ titel: boese }));
  assert.ok((await leiste.innerText()).includes(boese));
  assert.equal(await leiste.locator("img").count(), 0);
  assert.equal(await page.evaluate(() => window.__boese), undefined);
  await passtHinein();
  await knopf("CooKI einklappen").click();
  assert.equal(await knopf("Ausfüllen").isVisible(), false);
  await page.addScriptTag({ content: SKRIPT });
  assert.equal(await leiste.count(), 1);
  assert.equal(await knopf("Ausfüllen").isVisible(), true);

  // Ausfüllen aus der Zwischenablage, Seite 1 und 2
  await lade();
  await clip(rezept());
  await knopf("Ausfüllen").click();
  await status.getByText(/^OK:/).waitFor();
  assert.equal(await titel(), "CooKI – Linsensuppe");
  assert.equal(await page.locator("textarea").first().inputValue(), "Warm und einfach.");
  assert.equal(await page.locator("#portionen").inputValue(), "4");
  assert.equal(await page.locator("#einheit").inputValue(), "Portionen");
  assert.doesNotMatch(await leiste.innerText(), /JSON/);
  if (BILDER) {
    mkdirSync(BILDER, { recursive: true });
    for (const [w, h] of [[390, 780], [1280, 800]]) {
      await page.setViewportSize({ width: w, height: h });
      await passtHinein();
      await page.screenshot({ path: `${BILDER}/leiste-${w}.png` });
    }
    await page.setViewportSize({ width: 320, height: 640 });
  }
  await knopf("Weiter").click();

  // Gemerktes Rezept gilt, auch nach Neuladen und trotz anderem in der Zwischenablage
  await page.reload();
  await page.addScriptTag({ content: SKRIPT });
  assert.ok((await leiste.innerText()).includes("Linsensuppe"));
  await clip(rezept({ titel: "Anderes", vorbereitungszeit_min: 5 }));
  await page.locator("#weiter").evaluate((b) => b.click());
  await knopf("Ausfüllen").click();
  await status.getByText("OK: Vorb. 15 Min., Gesamt 75 Min.").waitFor();

  // Erst „Anderes Rezept“ wechselt
  await knopf("Anderes Rezept").click();
  await knopf("Ausfüllen").click();
  await status.getByText("OK: Vorb. 5 Min., Gesamt 75 Min.").waitFor();
  assert.ok((await leiste.innerText()).includes("Anderes"));

  // Fremde Domain (auch eine ähnlich klingende) bricht ab
  for (const url of ["https://example.com/", "https://boese-monsieur-cuisine.com/"]) {
    await lade(url);
    assert.equal(await leiste.count(), 0);
    await page.locator("#cooki-hinweis").waitFor();
  }

  assert.deepEqual(seitenfehler, []);
  console.log("Erweiterung: alle Prüfungen bestanden");
} finally {
  await browser.close();
}
