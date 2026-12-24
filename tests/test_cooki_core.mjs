// Tests der Kernlogik (static/core.js): Auftrag an die KI, Prüfung, Umrechnen, Teilen, Sicherung. Ohne Browser und Netz.
// Aufruf: npm test
import assert from "node:assert/strict";
import { buildPrompt, extractJson, formatAsText, formatDauer, validateRecipe } from "../static/core.js";

const prompt = buildPrompt({ eingabe: "Cremige Tomaten-Gnocchi", portionen: 4, tags: ["Schnell"] });
assert.match(prompt, /Monsieur Cuisine Smart/);
assert.match(prompt, /Cremige Tomaten-Gnocchi/);
assert.match(prompt, /cooki-mc-smart\/v1/);

const parsed = extractJson(`Hier ist dein Rezept:\n\`\`\`json\n{
  "titel": "Test-Suppe",
  "kurzbeschreibung": "Lecker",
  "portionen": 4,
  "zutaten": [{"name": "Wasser", "menge": 500, "einheit": "ml"}],
  "schritte": [{"titel": "Kochen", "anweisung": "Aufkochen", "modus": "kochen", "dauer_sekunden": 300, "temperatur_c": 100, "stufe": 2}]
}\n\`\`\``);
const recipe = validateRecipe(parsed);
assert.equal(recipe.schema, "cooki-mc-smart/v1");
assert.equal(recipe.schritte[0].nr, 1);

assert.equal(formatDauer(300), "5 Min.");
assert.equal(formatDauer(315), "5 Min. 15 Sek.");
assert.match(formatAsText(recipe), /Test-Suppe/);

assert.throws(() => validateRecipe({ ...parsed, schritte: [{ titel: "X", anweisung: "Y", temperatur_c: 20 }] }));
assert.throws(() => validateRecipe({ ...parsed, schritte: [{ titel: "X", anweisung: "Y", temperatur_c: 100, turbo: true }] }));
assert.throws(() => validateRecipe({ ...parsed, schritte: [{ titel: "X", anweisung: "Y", stufe: 12 }] }));

// Fester Teig: MC sperrt Speichern unter 1 Minute, 40 s werden auf 60 s angehoben, längere bleiben
const knet = (d) => validateRecipe({ ...parsed, schritte: [{ titel: "K", anweisung: "Kneten", modus: "kneten", dauer_sekunden: d, stufe: 4 }] }).schritte[0].dauer_sekunden;
assert.equal(knet(40), 60);
assert.equal(knet(150), 150);

console.log("CooKI core tests passed (all assertions green).");

// Waage: Gewicht wird übernommen bzw. aus der genannten Zutat abgeleitet, ohne Treffer Textschritt
{
  const basis = { titel: "Teig", zutaten: [{ name: "Weizenmehl", menge: 280, einheit: "g" }], schritte: [] };
  const w = (s) => validateRecipe({ ...basis, schritte: [s] }).schritte[0];
  assert.equal(w({ anweisung: "Mehl wiegen", modus: "wiegen", gewicht_g: 250 }).gewicht_g, 250);
  assert.equal(w({ anweisung: "Weizenmehl einwiegen", modus: "wiegen" }).gewicht_g, 280);
  const ohne = w({ anweisung: "Etwas abwiegen", modus: "wiegen" });
  assert.equal(ohne.modus, "manuell");
  assert.equal(ohne.gewicht_g, undefined);
  assert.match(buildPrompt({ eingabe: "Kekse" }), /gewicht_g/);
}
console.log("Waage-Tests grün");

// Menge umrechnen: Zutaten, Waage-Gewicht samt Anweisungstext, Portionen, Titel
{
  const { skaliereRezept } = await import("../static/core.js");
  const r = validateRecipe({
    titel: "Vanillekipferl", portionen: 1,
    zutaten: [{ name: "Weizenmehl", menge: 280, einheit: "g" }, { name: "Vanillezucker", menge: 1.5, einheit: "Stück" }, { name: "Salz", menge: null, einheit: "Prise" }],
    schritte: [{ titel: "Mehl", anweisung: "280 g Mehl einwiegen", modus: "wiegen", gewicht_g: 280 }, { titel: "Kneten", anweisung: "280 g Teig kneten", modus: "kneten", dauer_sekunden: 120, stufe: 4 }],
  });
  const { rezept: d, fuellmenge } = skaliereRezept(r, 2);
  assert.deepEqual(d.zutaten.map((z) => z.menge), [560, 3, null]);
  assert.equal(d.schritte[0].gewicht_g, 560);
  assert.equal(d.schritte[0].anweisung, "560 g Mehl einwiegen");
  assert.equal(d.schritte[1].anweisung, "280 g Teig kneten"); // nur Waage-Schritte werden umgeschrieben
  assert.equal(d.schritte[1].dauer_sekunden, 120);
  assert.equal(d.portionen, 2);
  assert.equal(d.titel, "Vanillekipferl (für 2)");
  assert.equal(fuellmenge, 560);
  assert.equal(r.zutaten[0].menge, 280); // Original unverändert
  assert.ok(skaliereRezept({ ...r, titel: "x".repeat(80) }, 2).rezept.titel.length <= 80);
}
console.log("Umrechnen-Tests grün");

// Geräteprofile
{
  const core = await import("../static/core.js");
  const { validateRecipe: v, buildPrompt: p } = core;
  const basis = { titel: "Suppe", zutaten: [{ name: "Wasser", menge: 1, einheit: "l" }] };
  const mit = (geraet, s) => v({ ...basis, geraet, schritte: [{ anweisung: "Kochen", ...s }] });
  assert.equal(mit(undefined, {}).geraet, "mcsmart"); // alte Rezepte ohne Gerät
  assert.equal(mit("constructor", {}).geraet, "mcsmart");
  assert.equal(mit("maschine", { temperatur_c: 150 }).schema, "cooki/v1");
  assert.equal(mit("maschine", { temperatur_c: 230 }).schritte[0].temperatur_c, 230);
  assert.throws(() => mit("maschine", { temperatur_c: 231 }));
  assert.throws(() => mit("mcsmart", { temperatur_c: 150 }));
  const herd = mit("herd", { einstellung: "Backofen 180 °C", temperatur_c: 180, stufe: 99 }).schritte[0];
  assert.equal(herd.temperatur_c, 0);
  assert.equal(herd.einstellung, "Backofen 180 °C");
  assert.match(p({ geraet: "herd", eingabe: "x" }), /KEINE Küchenmaschine/);
  assert.doesNotMatch(p({ geraet: "herd", eingabe: "x" }), /Linkslauf|linkslauf|Mixbehälter/);
  assert.match(p({ geraet: "maschine", eingabe: "x", tempMax: 100, liter: 4 }), /37 bis 100 °C/);
  assert.match(p({ eingabe: "x", ohne: "Nüsse" }), /AUF KEINEN FALL.*Nüsse/);
  assert.doesNotMatch(p({ eingabe: "x" }), /AUF KEINEN FALL/);
  assert.match(p({ art: "foto" }), /Foto angehängt/);
}
console.log("Geräte-Tests grün");

// Teilen, fremde Daten, Sicherung
{
  const { rezeptZuFragment, rezeptAusFragment, baueSicherung, liesSicherung, validateRecipe: v, extractJson: e } = await import("../static/core.js");
  const r = v({
    titel: "Käsespätzle „Omi“ 🧀", portionen: 3, naehrwerte: { kcal: 500 }, tipps: ["Heiß servieren"],
    zutaten: [{ name: "Mehl", menge: 280.5, einheit: "g" }, { name: "Salz" }],
    schritte: [{ titel: "Mehl", anweisung: "Mehl wiegen", modus: "wiegen", gewicht_g: 280 }, { anweisung: "Braten", messbecher_eingesetzt: false, temperatur_c: 120, linkslauf: true }],
  });
  const f = await rezeptZuFragment(r);
  assert.match(f, /^Kaesespaetzle-Omi&r=[\w-]+$/);
  assert.deepEqual(await rezeptAusFragment(`#${f.split("&")[1]}`), r); // Links von früher ohne Namen
  assert.match(await rezeptZuFragment({ ...r, titel: "🧀" }), /^r=/);
  assert.deepEqual(await rezeptAusFragment(`#${f}`), r); // nichts geht verloren
  assert.equal(await rezeptAusFragment("#sonstwas"), null);
  await assert.rejects(rezeptAusFragment(`#${f.slice(0, 40)}`), /unvollständig/);
  await assert.rejects(rezeptAusFragment(`#r=${"A".repeat(50000)}`), /unvollständig/);
  const { deflateRawSync } = await import("node:zlib");
  await assert.rejects(rezeptAusFragment(`#r=${deflateRawSync(Buffer.alloc(20_000_000, 32)).toString("base64url")}`), /unvollständig/);

  const lang = v({ titel: "a".repeat(9999), portionen: 1e9, zutaten: Array(500).fill({ name: "x", menge: 1 }), schritte: [{ anweisung: "y".repeat(1e5), dauer_sekunden: 1e12 }] });
  assert.deepEqual([lang.titel.length, lang.portionen, lang.zutaten.length, lang.schritte[0].anweisung.length, lang.schritte[0].dauer_sekunden], [200, 50, 100, 2000, 86400]);
  assert.throws(() => v({ titel: "Test", zutaten: [{ name: { a: 1 } }], schritte: [{ anweisung: "x" }] }));

  const { geraet, ...alt } = r; // Bestand aus der Zeit vor den Geräteprofilen
  const datei = baueSicherung([{ rezept: r }, { rezept: { ...r, titel: "Neu" }, quelle: "Q" }, { rezept: { titel: "kaputt" } }]);
  const erg = liesSicherung(datei, [{ rezept: alt }]);
  assert.deepEqual([erg.neu.length, erg.doppelt, erg.defekt, erg.neu[0].quelle], [1, 1, 1, "Q"]);
  assert.throws(() => liesSicherung("{}", []), /keine CooKI-Sicherung/);
  assert.throws(() => e("{ kaputt }"), /kein vollständiges Rezept/);
}
console.log("Teilen- und Sicherungs-Tests grün");

// Monsieur Cuisine Connect: eigenes Format, Stufe bei Hitze und Linkslauf begrenzt, Knetzeit nur 45 bis 120 Sekunden
{
  const connect = (schritt) => validateRecipe({ geraet: "mcconnect", titel: "Test", zutaten: [{ name: "Mehl" }], schritte: [{ anweisung: "Los.", ...schritt }] });
  assert.equal(connect({}).schema, "cooki-mc-connect/v1");
  assert.match(buildPrompt({ geraet: "mcconnect" }), /Monsieur Cuisine Connect[\s\S]*stufe höchstens 3[\s\S]*"geraet": "mcconnect"/);
  assert.equal(connect({ temperatur_c: 100, stufe: 6 }).schritte[0].stufe, 3);
  assert.equal(connect({ linkslauf: true, stufe: 5 }).schritte[0].stufe, 3);
  assert.equal(connect({ stufe: 8 }).schritte[0].stufe, 8);
  assert.equal(connect({ modus: "kneten", dauer_sekunden: 30 }).schritte[0].dauer_sekunden, 45);
  assert.throws(() => connect({ modus: "kneten", dauer_sekunden: 300 }), /höchstens 2 Min/);
  assert.throws(() => connect({ temperatur_c: 140 }));
  console.log("Connect-Tests grün");
}

// Monsieur Cuisine Compact: 1,5 Liter, Kneten 45 bis 90 Sekunden, Stufe bei Hitze, Linkslauf und langer Laufzeit begrenzt
{
  const compact = (schritt) => validateRecipe({ geraet: "mccompact", titel: "Test", zutaten: [{ name: "Mehl" }], schritte: [{ anweisung: "Los.", ...schritt }] });
  const auftrag = buildPrompt({ geraet: "mccompact" });
  assert.equal(compact({}).schema, "cooki-mc-compact/v1");
  assert.match(auftrag, /Monsieur Cuisine Compact \(1,5-Liter-Mixbehälter\)[\s\S]*höchstens 200 g Mehl[\s\S]*kneten 45 bis 90[\s\S]*"geraet": "mccompact"/);
  assert.match(buildPrompt({}), /Monsieur Cuisine Smart \(3-Liter-Mixbehälter\)/);
  assert.doesNotMatch(buildPrompt({ geraet: "mcconnect" }), /1,5 Liter/);
  assert.equal(compact({ temperatur_c: 100, stufe: 6 }).schritte[0].stufe, 3);
  assert.equal(compact({ linkslauf: true, stufe: 5 }).schritte[0].stufe, 3);
  assert.equal(compact({ stufe: 8, dauer_sekunden: 600 }).schritte[0].stufe, 8);
  assert.equal(compact({ stufe: 8, dauer_sekunden: 601 }).schritte[0].stufe, 6);
  assert.equal(compact({ modus: "kneten", dauer_sekunden: 30 }).schritte[0].dauer_sekunden, 45);
  assert.equal(compact({ modus: "kneten", dauer_sekunden: 90 }).schritte[0].dauer_sekunden, 90);
  assert.throws(() => compact({ modus: "kneten", dauer_sekunden: 91 }), /höchstens 1 Min\. 30 Sek\. am Stück\. Bitte deine KI um weniger Teig/);
  assert.throws(() => compact({ temperatur_c: 131 }));
  console.log("Compact-Tests grün");
}

// Neuigkeiten für die Projektseite: aus dem CHANGELOG, ohne „Unveröffentlicht“
{
  const { neuigkeiten } = await import("../scripts/neuigkeiten.mjs");
  assert.deepEqual(
    neuigkeiten("# Ä\n\n## [Unveröffentlicht]\n\n### Behoben\n- offen\n\n## [1.2.0] – 2026-12-22\n\n### Hinzugefügt\n- Neues Gerät für alle (Beta), auch am Handy.\n- B\n\n### Behoben\n- C\n"),
    [{ version: "1.2.0", datum: "2026-12-22", titel: "Neues Gerät für alle", punkte: ["Neues Gerät für alle (Beta), auch am Handy.", "B", "C"] }],
  );
  console.log("Neuigkeiten-Test grün");
}
