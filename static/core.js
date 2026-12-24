/**
 * CooKI-Kernlogik (läuft 100 % lokal im Browser und in Node-Tests).
 * Geräteprofile, Prompt-Bau, Prüfung von Rezepten (auch aus fremden Links/Dateien), Umrechnen, Teilen, Export.
 */

/** Arbeitsweisen, die ein Schritt haben darf. Alles andere behandelt `validateRecipe` als „manuell“. */
export const ERLAUBTE_MODI = new Set([
  "manuell",
  "wiegen",
  "zerkleinern",
  "anbraten",
  "kochen",
  "dampfgaren",
  "kneten",
  "ruehren",
  "warmhalten",
]);

/**
 * Geräteprofile. `maschine: false` heißt: keine Temperatur/Stufe je Schritt, stattdessen Freitext `einstellung`.
 * `mc` ist das Gerätekürzel auf monsieur-cuisine.com; nur damit lässt sich ein Rezept dorthin übertragen.
 * `beta` zeigt den Zusatz „(Beta)“ in der Geräteanzeige.
 * `tempMax`/`liter` sind bei „andere Küchenmaschine“ nur Vorgaben, die der Nutzer anpassen kann.
 */
export const GERAETE = {
  mcsmart: { name: "Monsieur Cuisine Smart", maschine: true, tempMax: 130, liter: 3, schema: "cooki-mc-smart/v1", mc: "mc-smart" },
  mcconnect: { name: "Monsieur Cuisine Connect", maschine: true, tempMax: 130, liter: 3, schema: "cooki-mc-connect/v1", mc: "mc-connect", beta: true },
  mccompact: { name: "Monsieur Cuisine Compact", maschine: true, tempMax: 130, liter: 1.5, schema: "cooki-mc-compact/v1", mc: "mc-compact", beta: true },
  maschine: { name: "Andere Küchenmaschine", maschine: true, tempMax: 120, liter: 2, schema: "cooki/v1" },
  herd: { name: "Herd & Backofen", maschine: false, tempMax: 0, liter: 0, schema: "cooki/v1" },
};
/** Heißer wird keine der gängigen Kochmaschinen; schützt vor Unsinn in fremden Rezepten. */
const TEMP_MAX_MASCHINE = 230;

/** Wie das Rezept entsteht: `feld` = Beschriftung im Prompt. */
export const ARTEN = {
  wunsch: { feld: "Gericht / Wunsch", auftrag: "Erstelle ein praxistaugliches Rezept" },
  reste: {
    feld: "Vorhandene Zutaten",
    auftrag:
      "Erstelle ein praxistaugliches Rezept, das vor allem die vorhandenen Zutaten verwendet. Übliche Vorräte (Salz, Pfeffer, Öl, Mehl, Gewürze) darfst du ergänzen, alles andere nur, wenn es wirklich nötig ist",
  },
  text: {
    feld: "Vorhandenes Rezept",
    auftrag: "Übertrage das vorhandene Rezept auf das genannte Gerät. Bleib bei Zutaten und Geschmack des Originals, formuliere die Schritte neu",
  },
  foto: {
    feld: "Hinweise zum Foto",
    auftrag:
      "Im Chat ist ein Foto angehängt (Rezept aus Buch, Zettel oder Verpackung). Lies es genau und übertrage es auf das genannte Gerät. Ist kein Foto angehängt oder etwas unleserlich, frag nach, statt zu raten",
  },
};

/** Sekunden als „5 Min. 30 Sek.“, leer bei 0. */
export function formatDauer(sek) {
  if (!sek || sek <= 0) return "";
  const m = Math.floor(sek / 60);
  const s = sek % 60;
  if (m && s) return `${m} Min. ${s} Sek.`;
  if (m) return `${m} Min.`;
  return `${s} Sek.`;
}

// Bausteine des Auftrags: technische Regeln und Beispielschritt, je nachdem, ob das Gerät eine Maschine ist
const REGELN_MASCHINE = (tempMax) => `- temperatur_c: 0 (aus) oder 37 bis ${tempMax} °C
- stufe: 0 (aus) oder 1 bis 10
- turbo: nur true bei kurzem Zerkleinern ohne Hitze (temperatur_c = 0)
- linkslauf: true bei Nudeln, Fleischstücken, Kartoffelwürfeln, Risotto usw.
- modus: exakt einer von: ${[...ERLAUBTE_MODI].join(", ")}
- Waage: Jede Zutat, die in den Mixbehälter kommt und in g oder ml angegeben ist, bekommt in Einfüllreihenfolge einen EIGENEN Schritt mit modus "wiegen" und gewicht_g = Menge dieser Zutat (z. B. 280). Ein Wiege-Schritt wiegt genau eine Zutat ab, der Verarbeitungsschritt folgt danach.
- messbecher_eingesetzt: false beim Anbraten oder Reduzieren, sonst meist true
- einstellung: nur für Schritte außerhalb der Maschine (z. B. "Backofen 180 °C Umluft"), sonst ""`;

const REGELN_CONNECT = `- Sobald temperatur_c über 0 liegt oder linkslauf true ist: stufe höchstens 3
- Teig: höchstens 500 g Mehl
- dampfgaren: temperatur_c 120, stufe 0, vorher mindestens 500 ml Wasser in den Mixbehälter
`;

// Bedienungsanleitung SMCC 1100 A1, Kapitel 7.1, 8.7 bis 8.11 und 11; beim Hefeteig gilt die kleinere der dort genannten Mehlmengen
const REGELN_COMPACT = `- Kleiner Mixbehälter: Alle Zutaten zusammen höchstens 1,5 Liter, auf Stufe 10 oder mit Turbo höchstens 1 Liter. Passt die Menge nicht, rechne das Rezept auf weniger Portionen um und trage diese Zahl bei portionen ein
- Sobald temperatur_c über 0 liegt oder linkslauf true ist: stufe höchstens 3
- Schritte über 10 Minuten: stufe höchstens 6
- Teig: höchstens 200 g Mehl bei festem Teig oder Hefeteig, höchstens 500 g bei flüssigem Teig. Nur EIN Knet-Schritt je Rezept, danach braucht das Gerät 30 Minuten Pause vom Kneten
- anbraten: höchstens 500 g, temperatur_c 100 bis 130, stufe 1, höchstens 840 Sekunden
- dampfgaren: nur wenn ausdrücklich gewünscht (Dampfaufsatz ist Zubehör), temperatur_c 120, stufe 0, vorher mindestens 500 ml Wasser in den Mixbehälter
`;
/** Zusatzregeln je Gerät für den Auftrag an die KI. */
const REGELN_GERAET = { mcconnect: REGELN_CONNECT, mccompact: REGELN_COMPACT };

const REGELN_HERD = `- Es gibt KEINE Küchenmaschine: nur Herd, Backofen und übliche Küchengeräte (Topf, Pfanne, Messer, Handrührgerät).
- einstellung: Hitze oder Ofen kurz und konkret, z. B. "mittlere Hitze" oder "Backofen 180 °C Umluft", sonst ""`;

const SCHRITT_MASCHINE = `{"titel": "Mehl abwiegen", "anweisung": "250 g Mehl in den Mixbehälter wiegen.", "modus": "wiegen", "gewicht_g": 250}, {"titel": "...", "anweisung": "...", "modus": "zerkleinern", "dauer_sekunden": 5, "temperatur_c": 0, "stufe": 6, "turbo": false, "linkslauf": false, "messbecher_eingesetzt": true, "einstellung": ""}`;
const SCHRITT_HERD = `{"titel": "...", "anweisung": "...", "dauer_sekunden": 480, "einstellung": "mittlere Hitze"}`;

/**
 * Prompt für die KI des Nutzers.
 * @param {{art?: string, eingabe?: string, portionen?: number, tags?: string[], ohne?: string, geraet?: string,
 *          tempMax?: number, liter?: number}} o
 */
export function buildPrompt({ art = "wunsch", eingabe = "", portionen = 4, tags = [], ohne = "", geraet = "mcsmart", tempMax, liter } = {}) {
  const g = GERAETE[geraet] ?? GERAETE.mcsmart;
  const a = ARTEN[art] ?? ARTEN.wunsch;
  const fuer = !g.maschine
    ? "Herd und Backofen (ohne Küchenmaschine)"
    : g.mc
      ? `den ${g.name} (${String(g.liter).replace(".", ",")}-Liter-Mixbehälter)`
      : `eine Küchenmaschine mit Kochfunktion und Waage (${liter || g.liter}-Liter-Mixbehälter)`;
  const knetregel =
    { mcsmart: "; kneten mindestens 60 (Programm „Fester Teig“, empfohlen 120)", mcconnect: "; kneten 45 bis 120, nie länger; dampfgaren höchstens 3600", mccompact: "; kneten 45 bis 90, nie länger; dampfgaren höchstens 3600" }[geraet] ?? "";
  const laengen =
    g.mc
      ? "titel: höchstens 80 Zeichen, anweisung: höchstens 220 Zeichen (harte Grenze bei monsieur-cuisine.com!)"
      : "titel: höchstens 80 Zeichen, anweisung: höchstens 400 Zeichen";
  return `Du bist ein erfahrener Kochbuch-Autor und schreibst Rezepte für ${fuer}.
${a.auftrag}. Antworte auf Deutsch und gib AUSSCHLIESSLICH ein gültiges JSON-Objekt zurück (keine Erklärung davor oder danach).

${a.feld}: ${eingabe.trim() || "keine"}
Portionen: ${portionen}
Vorgaben: ${tags.length ? tags.join(", ") : "keine besonderen Vorgaben"}${
    ohne.trim() ? `\nAUF KEINEN FALL verwenden (Allergie oder Abneigung), auch nicht versteckt in Fertigzutaten: ${ohne.trim()}` : ""
  }

Technische Regeln:
${g.maschine ? REGELN_MASCHINE(g.mc ? g.tempMax : tempMax || g.tempMax) : REGELN_HERD}
${REGELN_GERAET[geraet] ?? ""}- dauer_sekunden: immer ganze Sekunden (z. B. 5 Minuten = 300), 0 wenn der Schritt keine feste Zeit hat${knetregel}
- ${laengen}
- Sicherheit: Geflügel und Hackfleisch vollständig durchgaren (Kerntemperatur mindestens 75 °C) und das im Schritt erwähnen${
    g.maschine ? "; Mixbehälter nie über die maximale Füllmenge füllen" : ""
  }

JSON-Format:
{
  "schema": "${g.schema}",
  "geraet": "${GERAETE[geraet] ? geraet : "mcsmart"}",
  "titel": "...",
  "kurzbeschreibung": "...",
  "portionen": ${portionen},
  "vorbereitungszeit_min": 10,
  "gesamtzeit_min": 30,
  "schwierigkeit": "einfach",
  "kategorie": "Hauptgericht",
  "naehrwerte": {"brennwert": 520, "eiweiss": 16, "kohlenhydrate": 62, "fett": 21},
  "tags": [],
  "zutaten": [{"name": "...", "menge": 250, "einheit": "g", "hinweis": ""}],
  "schritte": [${g.maschine ? SCHRITT_MASCHINE : SCHRITT_HERD}],
  "tipps": ["..."]
}`;
}

/** Holt das Rezept aus der KI-Antwort, auch wenn davor oder danach noch Text oder ein Codeblock steht. */
export function extractJson(raw) {
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    throw new Error("Bitte zuerst die KI-Antwort einfügen.");
  }
  const fehler = "Darin steckt kein vollständiges Rezept. Bitte die ganze Antwort der KI kopieren, von der ersten { bis zur letzten }.";
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error(fehler);
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new Error(fehler);
  }
}

/** Knetzeit in Sekunden, die sich auf monsieur-cuisine.com speichern lässt. */
const KNETEN = { mcsmart: [60, Infinity], mcconnect: [45, 120], mccompact: [45, 90] };

// Obergrenzen für Rezepte aus fremder Hand (geteilte Links, Sicherungsdateien)
const MAX_EINTRAEGE = 100;
// Wandeln beliebige Eingaben in saubere Werte um: Text gekürzt, Zahl immer endlich, Zahl in festen Grenzen
const text = (v, max) => (v === null || v === undefined || typeof v === "object" ? "" : String(v)).trim().slice(0, max);
const zahl = (v, vorgabe = 0) => {
  const n = Number(v ?? vorgabe);
  return Number.isFinite(n) ? n : vorgabe;
};
const begrenzt = (v, min, max, vorgabe) => Math.max(min, Math.min(max, Math.round(zahl(v, vorgabe))));
const TAG_SEKUNDEN = 86400;

/** Gerät eines Rezepts; ältere Rezepte ohne `geraet` sind immer für den MC Smart. */
export function geraetVon(input) {
  return Object.hasOwn(GERAETE, input?.geraet) ? input.geraet : "mcsmart";
}

/**
 * Wichtigste Schutzstelle: Jedes Rezept läuft hier durch, egal ob aus KI-Antwort, Link, Sicherung oder Speicher.
 * Gibt ein neues Objekt nur mit bekannten Feldern zurück. Gefährliches oder Unbrauchbares (falsche Temperatur, fehlende
 * Zutaten) wirft einen Fehler mit verständlichem Text, Nebensächliches bekommt eine Vorgabe.
 */
export function validateRecipe(input) {
  if (!input || typeof input !== "object") {
    throw new Error("Rezeptdaten fehlen oder sind ungültig.");
  }
  const geraet = geraetVon(input);
  const g = GERAETE[geraet];
  const tempMax = g.mc ? g.tempMax : TEMP_MAX_MASCHINE;

  const titel = text(input.titel, 200);
  if (titel.length < 2) throw new Error("Rezept-Titel fehlt.");

  const zutatenRaw = Array.isArray(input.zutaten) ? input.zutaten.slice(0, MAX_EINTRAEGE) : [];
  if (!zutatenRaw.length) throw new Error("Es fehlen Zutaten im Rezept.");

  const schritteRaw = Array.isArray(input.schritte) ? input.schritte.slice(0, MAX_EINTRAEGE) : [];
  if (!schritteRaw.length) throw new Error("Es fehlen Zubereitungsschritte im Rezept.");

  const zutaten = zutatenRaw.map((z, idx) => {
    const name = text(z?.name, 200);
    if (!name) throw new Error(`Zutat ${idx + 1} hat keinen Namen.`);
    const menge = z?.menge === null || z?.menge === undefined || z?.menge === "" ? null : Number(z.menge);
    if (menge !== null && (!Number.isFinite(menge) || menge < 0)) {
      throw new Error(`Zutat „${name}“ hat eine ungültige Menge.`);
    }
    return { name, menge, einheit: text(z?.einheit, 40), hinweis: text(z?.hinweis, 200) };
  });

  const schritte = schritteRaw.map((s, idx) => {
    const stepTitel = text(s?.titel, 200) || `Schritt ${idx + 1}`;
    const anweisung = text(s?.anweisung, 2000);
    if (!anweisung) throw new Error(`Schritt ${idx + 1} hat keine Anweisung.`);
    let dauer = begrenzt(s?.dauer_sekunden, 0, TAG_SEKUNDEN, 0);
    const einstellung = text(s?.einstellung, 80);
    const basis = { nr: idx + 1, titel: stepTitel, anweisung, ...(einstellung ? { einstellung } : {}) };

    if (!g.maschine) {
      return { ...basis, modus: "manuell", dauer_sekunden: dauer, temperatur_c: 0, stufe: 0, turbo: false, linkslauf: false, messbecher_eingesetzt: true };
    }

    const temp = Math.round(zahl(s?.temperatur_c));
    if (temp !== 0 && (temp < 37 || temp > tempMax)) {
      throw new Error(`Schritt ${idx + 1}: Temperatur ${temp} °C ist nicht zulässig (${g.name}: 0 oder 37–${tempMax} °C).`);
    }

    let stufe = Math.round(zahl(s?.stufe));
    if (stufe < 0 || stufe > 10) {
      throw new Error(`Schritt ${idx + 1}: Stufe ${stufe} muss zwischen 0 und 10 liegen.`);
    }

    const turbo = Boolean(s?.turbo);
    if (turbo && temp > 0) {
      throw new Error(`Schritt ${idx + 1}: Turbo darf nicht mit Hitze kombiniert werden.`);
    }

    const modus = ERLAUBTE_MODI.has(s?.modus) ? s.modus : "manuell";
    if (modus === "kneten" && dauer > 0 && KNETEN[geraet]) {
      const [min, max] = KNETEN[geraet];
      // Zu kurzes Kneten anheben, sonst sperrt monsieur-cuisine.com das Speichern. Zu langes nicht still kürzen: Der Teig würde nichts.
      dauer = Math.max(min, dauer);
      if (dauer > max) throw new Error(`Schritt ${idx + 1}: Der ${g.name} knetet höchstens ${formatDauer(max)} am Stück. ${geraet === "mccompact" ? "Bitte deine KI um weniger Teig und kürzeres Kneten." : "Bitte deine KI, das Kneten auf mehrere Schritte zu verteilen."}`);
    }
    // Connect und Compact rühren bei Hitze und im Linkslauf höchstens auf Stufe 3 (Bedienungsanleitungen, Kapitel 10.7/10.8 und 8.7/8.10)
    if ((geraet === "mcconnect" || geraet === "mccompact") && (temp > 0 || s?.linkslauf)) stufe = Math.min(stufe, 3);
    // Stufe 7 bis 10 läuft beim Compact höchstens 10 Minuten, sonst lässt sich der Schritt nicht speichern
    if (geraet === "mccompact" && dauer > 600) stufe = Math.min(stufe, 6);

    // Waage braucht ein Zielgewicht; fehlt es, aus der genannten Zutat (g/ml) ableiten, sonst Textschritt
    let gewicht = begrenzt(s?.gewicht_g, 0, 10000, 0);
    let modusFinal = modus;
    if (modus === "wiegen" && !(gewicht > 0)) {
      const inhalt = `${stepTitel} ${anweisung}`.toLowerCase();
      const z = zutaten.find((z) => z.menge > 0 && /^(g|ml)$/i.test(z.einheit) && inhalt.includes(z.name.toLowerCase().split(/[ ,(]/)[0]));
      if (z) gewicht = Math.round(z.menge);
      else modusFinal = "manuell";
    }

    return {
      ...basis,
      modus: modusFinal,
      ...(modusFinal === "wiegen" ? { gewicht_g: gewicht } : {}),
      dauer_sekunden: dauer,
      temperatur_c: temp,
      stufe,
      turbo,
      linkslauf: Boolean(s?.linkslauf),
      messbecher_eingesetzt: s?.messbecher_eingesetzt !== false,
    };
  });

  const nwRaw = input.naehrwerte && typeof input.naehrwerte === "object" ? input.naehrwerte : {};
  // Nährwerte sind freiwillig: unbekannt bleibt `null`, damit nie eine erfundene 0 angezeigt wird
  const toNum = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
  };
  const liste = (v) => (Array.isArray(v) ? v.slice(0, 20).map((t) => text(t, 500)).filter(Boolean) : []);

  return {
    schema: g.schema,
    geraet,
    titel,
    kurzbeschreibung: text(input.kurzbeschreibung, 1000),
    portionen: begrenzt(input.portionen, 1, 50, 4),
    vorbereitungszeit_min: begrenzt(input.vorbereitungszeit_min, 0, 2880, 10),
    gesamtzeit_min: begrenzt(input.gesamtzeit_min, 1, 2880, 30),
    schwierigkeit: text(input.schwierigkeit, 40) || "einfach",
    kategorie: text(input.kategorie, 80) || "Hauptgericht",
    naehrwerte: {
      brennwert: toNum(nwRaw.brennwert ?? nwRaw.kcal),
      eiweiss: toNum(nwRaw.eiweiss ?? nwRaw.protein),
      kohlenhydrate: toNum(nwRaw.kohlenhydrate ?? nwRaw.carbs),
      fett: toNum(nwRaw.fett ?? nwRaw.fat),
    },
    tags: liste(input.tags),
    zutaten,
    schritte,
    tipps: liste(input.tipps),
  };
}

/** Menge mit deutschem Komma, z. B. „1,5 Stück“. */
export function formatMenge(z) {
  if (z.menge === null) return z.einheit;
  return `${String(z.menge).replace(".", ",")} ${z.einheit}`.trim();
}

/** Kurze Angaben eines Schritts (Waage, Zeit, Hitze …) für Karten, Kochmodus und Textfassung. */
export function schrittAngaben(s) {
  const a = [];
  if (s.gewicht_g) a.push(`Waage ${s.gewicht_g} g`);
  if (s.dauer_sekunden) a.push(formatDauer(s.dauer_sekunden));
  if (s.temperatur_c) a.push(`${s.temperatur_c} °C`);
  if (s.turbo) a.push("Turbo");
  else if (s.stufe) a.push(`Stufe ${s.stufe}`);
  if (s.linkslauf) a.push("Linkslauf");
  if (s.einstellung) a.push(s.einstellung);
  if (!s.messbecher_eingesetzt) a.push("ohne Messbecher");
  return a;
}

/** Rezept als lesbarer Text (Markdown) zum Kopieren und Weiterschicken. */
export function formatAsText(rezept) {
  const lines = [
    `# ${rezept.titel}`,
    rezept.kurzbeschreibung,
    `Portionen: ${rezept.portionen} | Gesamtzeit: ${rezept.gesamtzeit_min} Min. | ${rezept.schwierigkeit}`,
    "",
    "## Zutaten",
  ];
  for (const z of rezept.zutaten) {
    const menge = formatMenge(z);
    lines.push(`- ${menge ? `${menge} ` : ""}${z.name}${z.hinweis ? ` (${z.hinweis})` : ""}`);
  }
  lines.push("", `## Zubereitung (${GERAETE[geraetVon(rezept)].name})`);
  rezept.schritte.forEach((s, i) => {
    const angaben = schrittAngaben(s);
    lines.push(`${i + 1}. **${s.titel}**${angaben.length ? ` [${angaben.join(" · ")}]` : ""}`);
    lines.push(`   ${s.anweisung}`);
  });
  if (rezept.tipps?.length) {
    lines.push("", "## Tipps", ...rezept.tipps.map((t) => `- ${t}`));
  }
  return lines.join("\n");
}

/**
 * Rezept auf eine andere Portionszahl umrechnen, als eigenes Rezept (MC erlaubt bei Community-Rezepten nur eine
 * Portionsgröße). Zeiten bleiben gleich. Gibt zusätzlich die Füllmenge in g/ml zurück, damit die App vor einem
 * zu vollen Mixbehälter warnen kann.
 */
export function skaliereRezept(rezept, portionen) {
  const faktor = portionen / rezept.portionen;
  const mal = (n) => Math.round(n * faktor * 100) / 100;
  const zutaten = rezept.zutaten.map((z) => ({ ...z, menge: z.menge === null ? null : mal(z.menge) }));
  const schritte = rezept.schritte.map((s) => {
    if (!(s.gewicht_g > 0)) return { ...s };
    // Das Gerät zeigt das Zielgewicht nur im Anweisungstext, also auch dort „280 g“ → „560 g“
    const neu = Math.max(1, Math.round(s.gewicht_g * faktor));
    const anweisung = s.anweisung.replace(new RegExp(`\\b${s.gewicht_g}(\\s?g)\\b`, "g"), `${neu}$1`);
    return { ...s, gewicht_g: neu, anweisung };
  });
  const zusatz = ` (für ${portionen})`;
  const titel = rezept.titel.replace(/ \(für \d+\)$/, "").slice(0, 80 - zusatz.length) + zusatz;
  const fuellmenge = zutaten
    .filter((z) => z.menge > 0 && /^(g|ml)$/i.test(z.einheit))
    .reduce((summe, z) => summe + z.menge, 0);
  return { rezept: { ...rezept, titel, portionen, zutaten, schritte }, fuellmenge };
}

// --- Teilen per Link -------------------------------------------------------------------------------------------
// Das Rezept steckt gepackt hinter dem # der Adresse. Diesen Teil schickt der Browser nie an einen Server.

// Obergrenzen für fremde Links: Ein kleiner Link könnte sich sonst beim Entpacken riesig aufblähen („Zip-Bombe“)
const MAX_LINK_ZEICHEN = 40_000;
const MAX_ENTPACKT = 300_000;

/** Schickt Bytes durch einen Packer oder Entpacker und bricht ab, sobald mehr als `max` Bytes herauskommen. */
async function durchStrom(bytes, strom, max = Infinity) {
  const leser = new Blob([bytes]).stream().pipeThrough(strom).getReader();
  const teile = [];
  let summe = 0;
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    summe += value.length;
    if (summe > max) {
      await leser.cancel().catch(() => {});
      throw new Error("Rezept zu groß");
    }
    teile.push(value);
  }
  return new Uint8Array(await new Blob(teile).arrayBuffer());
}

/** Leere und selbstverständliche Angaben weglassen, damit Link und QR-Code kurz bleiben; die Prüfung ergänzt sie wieder. */
function schlank(rezept) {
  const { schema, naehrwerte, ...rest } = rezept;
  return JSON.stringify(
    { ...rest, ...(Object.values(naehrwerte).some((v) => v !== null) ? { naehrwerte } : {}) },
    (schluessel, wert) =>
      wert === "" || wert === false && schluessel !== "messbecher_eingesetzt" || wert === null || schluessel === "nr" ||
      (schluessel === "messbecher_eingesetzt" && wert === true) || (Array.isArray(wert) && !wert.length)
        ? undefined
        : wert
  );
}

/** Rezeptname für den Anfang des Links: Netzwerke zeigen oft nur die ersten Zeichen, Umlaute würden zu %C3%A4. */
const linkName = (titel) =>
  titel.replace(/ß/g, "ss").replace(/[äöüÄÖÜ]/g, "$&e").normalize("NFD").replace(/[^a-z0-9\p{M}]+/giu, "-").replace(/\p{M}/gu, "")
    .slice(0, 50).replace(/^-+|-+$/g, "");

/** Rezept → `Name&r=…` für die Adresse: JSON packen, dann Base64 mit Zeichen, die in Links erlaubt sind. */
export async function rezeptZuFragment(rezept) {
  const bytes = await durchStrom(new TextEncoder().encode(schlank(rezept)), new CompressionStream("deflate-raw"));
  let binaer = "";
  for (const b of bytes) binaer += String.fromCharCode(b);
  const name = linkName(rezept.titel);
  return `${name && `${name}&`}r=${btoa(binaer).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** Gegenstück zu rezeptZuFragment; `null`, wenn im Fragment kein Rezept steckt. */
export async function rezeptAusFragment(hash) {
  const treffer = /^#?(?:[\w-]+&)?r=([\w-]+)$/.exec(hash || "");
  if (!treffer) return null;
  const fehler = new Error("Der Rezept-Link ist unvollständig oder beschädigt. Bitte noch einmal schicken lassen.");
  if (treffer[1].length > MAX_LINK_ZEICHEN) throw fehler;
  let daten;
  try {
    const bytes = Uint8Array.from(atob(treffer[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    daten = JSON.parse(new TextDecoder().decode(await durchStrom(bytes, new DecompressionStream("deflate-raw"), MAX_ENTPACKT)));
  } catch {
    throw fehler;
  }
  return validateRecipe(daten);
}

// --- Sicherungsdatei -------------------------------------------------------------------------------------------

/** Inhalt der Sicherungsdatei mit allen gespeicherten Rezepten. */
export function baueSicherung(eintraege) {
  return JSON.stringify({ format: "cooki-sicherung/v1", erstellt: new Date().toISOString(), rezepte: eintraege }, null, 1);
}

/** Rezepte einer Sicherungsdatei, die noch nicht im Bestand sind. Defekte Einträge werden gezählt, nicht übernommen. */
export function liesSicherung(inhalt, bestand) {
  let daten;
  try {
    daten = JSON.parse(inhalt);
  } catch {
    throw new Error("Das ist keine CooKI-Sicherung.");
  }
  if (daten?.format !== "cooki-sicherung/v1" || !Array.isArray(daten.rezepte)) throw new Error("Das ist keine CooKI-Sicherung.");
  const kennung = (rezept) => JSON.stringify(rezept);
  // Auch der Bestand läuft durch die Prüfung: Ältere Einträge ohne `geraet` gelten sonst als verschieden
  const bekannt = new Set();
  for (const e of bestand) {
    try { bekannt.add(kennung(validateRecipe(e.rezept))); } catch { /* alter defekter Eintrag: zählt nicht als bekannt */ }
  }
  const neu = [];
  let defekt = 0;
  let doppelt = 0;
  for (const e of daten.rezepte) {
    try {
      const rezept = validateRecipe(e?.rezept);
      if (bekannt.has(kennung(rezept))) { doppelt++; continue; }
      bekannt.add(kennung(rezept));
      neu.push({ rezept, quelle: text(e?.quelle, 60) || "Sicherung" });
    } catch {
      defekt++;
    }
  }
  return { neu, defekt, doppelt };
}
