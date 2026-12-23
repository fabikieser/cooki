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

// Connect ohne Schritt-Titel: Anweisung immer als eigener Schritt davor, auch wenn sie kurz ist
assert.deepEqual(mitAnweisung([{ ...koch, anweisung: "Wasser zugeben." }], true).map((s) => s.anweisung), ["Wasser zugeben. Ohne Messbecher.", "Wasser zugeben."]);

// Nachbau der Connect-Schritte: kein Titelfeld, das Anweisungsfeld verschwindet bei Programmen (außer Waage und Turbo)
const CONNECT_SEITE = `<!doctype html><meta charset="utf-8"><button>MC connect</button><button id="neu">Schritt hinzufügen</button>
<div class="v-dialog" hidden><p>Automatikprogramm hinzufügen / Waage / Turbo</p><input type="checkbox" id="an">
<div id="wahl" hidden><label for="prog">Automatikprogramm auswählen</label><div class="v-input__slot"><input type="text" id="prog" readonly></div></div>
<div id="zeit" hidden><input type="number" placeholder="0" id="min"><input type="number" placeholder="0" id="sek"></div>
<div id="gewicht" class="parameter-weight-field" hidden><input type="number" id="g"></div>
<textarea placeholder="z. B. Zwiebeln schälen und in feine Ringe schneiden."></textarea><button id="ok">Hinzufügen</button></div>
<div class="v-menu__content menuable__content__active" hidden></div>
<script>
  const $ = (s) => document.querySelector(s); const text = $("textarea"); const menue = $(".v-menu__content"); window.__schritte = [];
  for (const n of ["Einfaches Kneten", "Dampfgaren", "Anbraten", "Waage", "Manuelles Kochen", "Turbo"]) {
    const e = document.createElement("div"); e.className = "v-list-item"; e.textContent = n; menue.append(e);
    e.onclick = () => { $("#prog").value = n; menue.hidden = true; text.hidden = !["Waage", "Turbo"].includes(n); $("#gewicht").hidden = n !== "Waage"; $("#zeit").hidden = ["Waage", "Turbo"].includes(n); };
  }
  $("#prog").onclick = () => (menue.hidden = false);
  $("#an").onchange = () => { $("#wahl").hidden = !$("#an").checked; text.hidden = $("#an").checked; };
  $("#neu").onclick = () => { for (const e of document.querySelectorAll(".v-dialog input, textarea")) { e.value = ""; e.checked = false; } $("#wahl").hidden = $("#zeit").hidden = $("#gewicht").hidden = true; text.hidden = false; $(".v-dialog").hidden = false; };
  $("#ok").onclick = () => { __schritte.push([$("#prog").value, text.value, $("#min").value, $("#sek").value, $("#g").value].join("|")); $(".v-dialog").hidden = true; };
</script>`;

// Compact: gleiche Programme wie der Connect, aber mit Titelfeld wie beim Smart; Turbo behält hier kein Anweisungsfeld
const COMPACT_SEITE = CONNECT_SEITE.replace("MC connect", "MC compact")
  .replace('<div class="v-dialog" hidden>', '<div class="v-dialog" hidden><input type="text" id="titel" placeholder="z. B. Zwiebeln vorbereiten">')
  .replace('!["Waage", "Turbo"].includes(n); $("#gewicht")', 'n !== "Waage"; $("#gewicht")')
  .replace("__schritte.push([", '__schritte.push([$("#titel").value, ')
  // Die echte Seite entfernt den Dialog beim Schließen, daran erkennt die Ausfüllhilfe das Ende
  .replace('$(".v-dialog").hidden = true; };', '$(".v-dialog").hidden = true; $("#titel").placeholder = ""; };')
  .replace('$("#neu").onclick = () => {', '$("#neu").onclick = () => { $("#titel").placeholder = "z. B. Zwiebeln vorbereiten";');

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
  assert.match(await status.innerText(), /nicht für den Monsieur Cuisine Smart, Connect oder Compact/);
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

  // Connect: Schritte füllen; ein Smart-Rezept wird dort abgelehnt
  await context.route(`${MC}?connect`, (r) => r.fulfill({ contentType: "text/html", body: CONNECT_SEITE }));
  await lade(`${MC}?connect`);
  await clip(rezept());
  await knopf("Ausfüllen").click();
  await status.getByText("Dein Rezept ist für den Smart, diese Seite für den Connect.").waitFor();
  await knopf("Anderes Rezept").click();
  await clip(rezept({ schema: "cooki-mc-connect/v1", schritte: [
    { titel: "Mehl", anweisung: "Mehl einwiegen.", modus: "wiegen", gewicht_g: 250 },
    { titel: "Teig", anweisung: "Glatt kneten.", modus: "kneten", dauer_sekunden: 90 },
    { titel: "Garen", anweisung: "", modus: "dampfgaren", dauer_sekunden: 1200, temperatur_c: 120 },
    { titel: "Ruhen", anweisung: "Abdecken.", modus: "manuell" },
  ] }));
  await knopf("Ausfüllen").click();
  await status.getByText("6/6 Schritte").waitFor({ timeout: 25000 });
  assert.deepEqual(await page.evaluate(() => window.__schritte), [
    "Waage|Mehl: Mehl einwiegen.|||250", "|Teig: Glatt kneten.|||", "Einfaches Kneten||1|30|", "|Garen|||", "Dampfgaren||20|0|", "|Ruhen: Abdecken.|||",
  ]);

  // Compact: Titel und Programme zusammen; ein Connect-Rezept wird dort abgelehnt
  await context.route(`${MC}?compact`, (r) => r.fulfill({ contentType: "text/html", body: COMPACT_SEITE }));
  await lade(`${MC}?compact`);
  await clip(rezept({ schema: "cooki-mc-connect/v1" }));
  await knopf("Ausfüllen").click();
  await status.getByText("Dein Rezept ist für den Connect, diese Seite für den Compact.").waitFor();
  await knopf("Anderes Rezept").click();
  await clip(rezept({ schema: "cooki-mc-compact/v1", schritte: [
    { titel: "Mehl", anweisung: "Mehl einwiegen.", modus: "wiegen", gewicht_g: 200 },
    { titel: "Teig", anweisung: "Glatt kneten.", modus: "kneten", dauer_sekunden: 90 },
    { titel: "Garen", anweisung: "", modus: "dampfgaren", dauer_sekunden: 1200, temperatur_c: 120 },
    { titel: "Hacken", anweisung: "Kurz drücken.", modus: "zerkleinern", turbo: true },
    { titel: "Ruhen", anweisung: "Abdecken.", modus: "manuell" },
  ] }));
  await knopf("Ausfüllen").click();
  await status.getByText("5/5 Schritte").waitFor({ timeout: 25000 });
  assert.deepEqual(await page.evaluate(() => window.__schritte), [
    "Mehl|Waage|Mehl einwiegen.|||200", "Teig: Glatt kneten.|Einfaches Kneten||1|30|", "Garen|Dampfgaren||20|0|",
    "Hacken: Kurz drücken.|Turbo||||", "Ruhen||Abdecken.|||",
  ]);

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
