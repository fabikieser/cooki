/** CooKI-Oberfläche: verbindet die Seite mit der Kernlogik aus core.js. Alles bleibt im Browser. */
import {
  GERAETE, baueSicherung, buildPrompt, extractJson, formatAsText, formatMenge, geraetVon, liesSicherung,
  rezeptAusFragment, rezeptZuFragment, schrittAngaben, skaliereRezept, validateRecipe,
} from "./core.js";
import qrcode from "./vendor/qrcode.mjs";

// Schlüssel im localStorage. Nie umbenennen, sonst sind gespeicherte Rezepte der Nutzer nicht mehr zu finden.
const SPEICHER = { rezepte: "cooki_rezepte_v1", geraet: "cooki_geraet_v1", ohne: "cooki_ohne_v1", byok: "cooki_byok_v1" };
// Vorgaben für Nutzer mit eigenem Schlüssel (im Formular änderbar) und die Chat-Seiten für alle anderen
const MODELLE = { gemini: "gemini-3.5-flash-lite", openai: "gpt-5.4-nano", anthropic: "claude-haiku-5-5" };
const KI_NAMEN = { gemini: "Gemini", chatgpt: "ChatGPT", claude: "Claude" };
const KI_SEITEN = { gemini: "https://gemini.google.com/app", chatgpt: "https://chatgpt.com/", claude: "https://claude.ai/new" };
// Beschriftung und Beispiel des Eingabefelds, je nach Art des Wunsches
const EINGABE = {
  wunsch: ["Dein Wunsch", "z. B. Cremige Tomaten-Gnocchi, eine Zucchini muss noch weg"],
  reste: ["Was ist noch da?", "z. B. 3 Eier, halbe Paprika, gekochte Kartoffeln, etwas Käse"],
  text: ["Dein Rezept", "Zutaten und Zubereitung hier einfügen"],
  foto: ["Hinweise zum Foto (freiwillig)", "z. B. bitte ohne Alkohol"],
};

// Kurzformen: Element holen, Element bauen. Fremder Text kommt nur per textContent in die Seite, nie als HTML.
const $ = (id) => document.getElementById(id);
const neu = (tag, text = "", klasse = "") => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (klasse) e.className = klasse;
  return e;
};

/** Gerade angezeigtes Rezept: {rezept, quelle, gespeichert, geteilt} */
let aktuell = null;
// umPortionen: Zahl beim Umrechnen eines Rezepts, portionen: Zahl für den nächsten Auftrag an die KI
let umPortionen = 4;
let portionen = 4;

// --- Speicher ----------------------------------------------------------------------------------------------------

/** Liest eine Einstellung; fehlt sie oder ist sie beschädigt, gilt die Vorgabe. */
function lese(schluessel, vorgabe) {
  try {
    return JSON.parse(localStorage.getItem(schluessel)) ?? vorgabe;
  } catch {
    return vorgabe;
  }
}

/** Rohe Einträge; `null`, wenn der Speicher unlesbar ist (dann darf nichts darüber geschrieben werden). */
function bestand() {
  try {
    const liste = JSON.parse(localStorage.getItem(SPEICHER.rezepte) || "[]");
    return Array.isArray(liste) ? liste : null;
  } catch {
    return null;
  }
}

/** Nur prüfbare Rezepte anzeigen; defekte bleiben unangetastet im Speicher. */
function lesbare() {
  return (bestand() ?? []).flatMap((e) => {
    try {
      return [{ ...e, rezept: validateRecipe(e.rezept) }];
    } catch {
      return [];
    }
  });
}

/** Schreibt die ganze Rezeptliste und wirft einen verständlichen Fehler, wenn der Browser das ablehnt. */
function schreibe(liste) {
  try {
    localStorage.setItem(SPEICHER.rezepte, JSON.stringify(liste));
  } catch (err) {
    if (err.name === "QuotaExceededError") {
      throw new Error("Der Speicher ist voll, deshalb wurde nicht gespeichert. Sichere deine Rezepte als Datei und lösche einige.");
    }
    throw new Error("Dein Browser erlaubt kein Speichern (vielleicht ein privates Fenster).");
  }
  zeigeAnzahl();
}

/** Stellt neue Rezepte oben in die Liste. */
function fuegeHinzu(eintraege) {
  const liste = bestand();
  if (!liste) throw new Error("Der Rezeptspeicher ist beschädigt. Es wurde nichts überschrieben.");
  const jetzt = Date.now();
  schreibe([...eintraege.map((e, i) => ({ id: jetzt + i, erstellt_am: new Date().toISOString(), ...e })), ...liste]);
  // Bittet den Browser, die Rezepte bei Platzmangel nicht wegzuräumen
  navigator.storage?.persist?.().catch(() => {});
}

// --- Meldungen und Kopieren --------------------------------------------------------------------------------------

let meldungUhr;
/** Meldung am unteren Rand, auf Wunsch mit Knopf (z. B. „Rückgängig“). */
function melde(text, { fehler = false, aktion } = {}) {
  clearTimeout(meldungUhr);
  $("status").textContent = text;
  $("meldung").classList.toggle("fehler", fehler);
  $("meldung").hidden = false;
  const knopf = $("status-aktion");
  knopf.hidden = !aktion;
  knopf.textContent = aktion?.name ?? "";
  knopf.onclick = aktion ? () => { $("meldung").hidden = true; aktion.tu(); } : null;
  // Fehler bleiben stehen, bis sie gelesen und geschlossen sind
  if (!fehler) meldungUhr = setTimeout(() => ($("meldung").hidden = true), aktion ? 15000 : 8000);
}
const meldeFehler = (err) => melde(err.message, { fehler: true });
$("status-zu").onclick = () => ($("meldung").hidden = true);

/** Muss ohne vorheriges await direkt im Klick laufen, sonst verweigert iOS Safari die Zwischenablage. */
function kopiere(text, erfolg) {
  let lauf;
  try {
    lauf = navigator.clipboard.writeText(text);
  } catch (err) {
    lauf = Promise.reject(err);
  }
  return lauf.then(erfolg, () => {
    $("kopier-text").value = text;
    $("kopieren").showModal();
    $("kopier-text").select();
  });
}

// --- Gerät -------------------------------------------------------------------------------------------------------

/** Gespeichertes Gerät oder `null`, wenn noch keins gewählt ist. */
function meinGeraet() {
  const g = lese(SPEICHER.geraet, null);
  return g && Object.hasOwn(GERAETE, g.geraet) ? g : null;
}

function speichereGeraet(geraet, tempMax = GERAETE[geraet].tempMax, liter = GERAETE[geraet].liter) {
  try {
    localStorage.setItem(SPEICHER.geraet, JSON.stringify({ geraet, tempMax, liter }));
  } catch {
    return melde("Dein Browser erlaubt kein Speichern (vielleicht ein privates Fenster).", { fehler: true });
  }
  zeigeGeraet();
}

function zeigeGeraet() {
  const g = meinGeraet();
  $("geraet-wahl").hidden = Boolean(g);
  $("geraet-zeile").hidden = !g;
  $("start").hidden = !g;
  zeigeAnpassen();
  if (g) $("geraet-name").textContent = GERAETE[g.geraet].name + (GERAETE[g.geraet].beta ? " (Beta)" : "");
}

/** Der Knopf erscheint nur, wenn das offene Rezept nicht schon fürs eigene Gerät ist (oder noch keins gewählt ist). */
function zeigeAnpassen() {
  $("btn-anpassen").hidden = !aktuell || meinGeraet()?.geraet === aktuell.rezept.geraet;
}

// Füllt „Rezept umwandeln“ aus. Umschreiben muss die KI: Behälter, Stufen und Programme der Geräte sind verschieden
$("btn-anpassen").onclick = () => {
  const { rezept } = aktuell;
  $("wunsch-form").elements.art.value = "text";
  zeigeArt();
  $("eingabe").value = formatAsText(rezept);
  setzePortionen(rezept.portionen);
  const g = meinGeraet();
  $(g ? "s1" : "geraet-wahl").scrollIntoView();
  melde(g ? `Rezept ist eingetragen. Wähle jetzt deine KI, sie schreibt es für ${GERAETE[g.geraet].name} um.` : "Wähle zuerst dein Gerät. Das Rezept ist schon eingetragen.");
};

document.querySelectorAll(".geraet").forEach((knopf) => {
  knopf.onclick = () => {
    const geraet = knopf.dataset.geraet;
    $("maschine-felder").hidden = geraet !== "maschine";
    if (geraet === "maschine") $("temp-max").focus();
    else speichereGeraet(geraet);
  };
});
$("maschine-felder").onsubmit = (e) => {
  e.preventDefault();
  speichereGeraet("maschine", Number($("temp-max").value), Number($("liter").value));
};
$("btn-geraet").onclick = () => {
  const g = meinGeraet();
  if (g?.geraet === "maschine") {
    $("temp-max").value = g.tempMax;
    $("liter").value = g.liter;
    $("maschine-felder").hidden = false;
  }
  $("geraet-wahl").hidden = false;
  $("geraet-wahl").scrollIntoView();
};

// --- Wunsch ------------------------------------------------------------------------------------------------------

const art = () => $("wunsch-form").elements.art.value;

/** Passt Eingabefeld und Hinweise an die gewählte Art an (Wunsch, Reste, Text, Foto). */
function zeigeArt() {
  const a = art();
  [$("eingabe-label").textContent, $("eingabe").placeholder] = EINGABE[a];
  $("eingabe").rows = a === "text" ? 9 : 3;
  $("foto-hinweis").hidden = a !== "foto";
  zeigeByokKnopf();
}

function setzePortionen(n) {
  portionen = Math.min(12, Math.max(1, n));
  $("portionen").textContent = portionen;
}
$("port-minus").onclick = () => setzePortionen(portionen - 1);
$("port-plus").onclick = () => setzePortionen(portionen + 1);
$("wunsch-form").onchange = (e) => { if (e.target.name === "art") zeigeArt(); };
$("wunsch-form").onsubmit = (e) => e.preventDefault();
$("ohne").value = lese(SPEICHER.ohne, "");
$("ohne").oninput = () => {
  try {
    localStorage.setItem(SPEICHER.ohne, JSON.stringify($("ohne").value));
  } catch { /* dann merkt er es sich eben nicht */ }
};

/** Baut aus dem Formular den Auftrag für die KI. */
function auftrag() {
  const eingabe = $("eingabe").value;
  if (art() !== "foto" && !eingabe.trim()) {
    $("eingabe").focus();
    throw new Error("Schreib zuerst oben hinein, was du kochen möchtest.");
  }
  const tags = [...document.querySelectorAll(".chips input:checked")].map((c) => c.value);
  return buildPrompt({ art: art(), eingabe, portionen, tags, ohne: $("ohne").value, ...meinGeraet() });
}

document.querySelectorAll("[data-ki]").forEach((knopf) => {
  knopf.onclick = () => {
    let text;
    try {
      text = auftrag();
    } catch (err) {
      return meldeFehler(err);
    }
    // Erst erklären, dann öffnen: Im neuen Tab sähe niemand mehr, dass der Auftrag kopiert ist
    const weiter = () => zeigeWeiter(knopf.dataset.ki);
    kopiere(text, weiter).then(() => {
      if ($("kopieren").open) $("kopieren").addEventListener("close", weiter, { once: true });
    });
  };
});

/** Sagt, was bei der KI zu tun ist, und öffnet sie von dort aus. */
function zeigeWeiter(ki) {
  $("weiter-ki").textContent = KI_NAMEN[ki];
  $("btn-ki-auf").textContent = `${KI_NAMEN[ki]} öffnen`;
  $("weiter-foto").hidden = art() !== "foto";
  $("btn-ki-auf").onclick = () => {
    // synchron im Klick, sonst greift der Popup-Blocker
    window.open(KI_SEITEN[ki], "_blank", "noopener,noreferrer");
    $("weiter").close();
    // Wer zurückkommt, steht gleich beim nächsten Schritt
    $("s2").scrollIntoView();
  };
  $("weiter").showModal();
}
$("btn-nur-kopieren").onclick = () => {
  try {
    kopiere(auftrag(), () => melde("Auftrag ist kopiert. Füge ihn bei deiner KI ein."));
  } catch (err) {
    meldeFehler(err);
  }
};

// --- Antwort übernehmen ------------------------------------------------------------------------------------------

/** Macht aus der eingefügten KI-Antwort ein geprüftes Rezept. */
function ausAntwort(raw) {
  const daten = extractJson(raw);
  // Lässt die KI das Gerät weg, gilt das gewählte, nicht automatisch der MC Smart
  return validateRecipe({ ...daten, geraet: daten.geraet ?? meinGeraet()?.geraet });
}

/** Speichert und zeigt; ist kein Platz mehr, bleibt das Rezept trotzdem sichtbar. */
function uebernimm(rezept, quelle, erfolg) {
  try {
    fuegeHinzu([{ quelle, rezept }]);
    zeigeRezept({ rezept, quelle, gespeichert: true });
    melde(erfolg);
    return true;
  } catch (err) {
    zeigeRezept({ rezept, quelle, gespeichert: false });
    meldeFehler(err);
  }
}

function uebernimmAntwort() {
  try {
    uebernimm(ausAntwort($("antwort").value), "Von deiner KI", "Rezept geprüft und gespeichert.");
    $("antwort").value = "";
  } catch (err) {
    meldeFehler(err);
  }
}
$("btn-uebernehmen").onclick = uebernimmAntwort;
// Nur ein Zusatz: Viele Browser sperren das Lesen der Zwischenablage, der Hauptweg ist das Einfügen von Hand.
$("btn-einfuegen").onclick = async () => {
  try {
    $("antwort").value = await navigator.clipboard.readText();
  } catch {
    $("antwort").focus();
    return melde(
      "Dein Browser sperrt diesen Knopf. Halte den Finger auf das Feld und wähle „Einfügen“. Freigeben kannst du ihn über das Symbol links neben der Adresse, unter „Berechtigungen“ bei „Zwischenablage“.",
      { fehler: true },
    );
  }
  uebernimmAntwort();
};
// Ein vollständig eingefügtes Rezept gleich übernehmen. „input“ statt „paste“, weil Handy-Tastaturen
// ihren Einfügen-Vorschlag ohne „paste“ senden. Unvollständiges bleibt stehen, den Fehler zeigt „Rezept übernehmen“.
$("antwort").oninput = () => {
  try {
    ausAntwort($("antwort").value);
  } catch {
    return;
  }
  uebernimmAntwort();
};

// --- Beispiel ----------------------------------------------------------------------------------------------------

/** Fertiges Beispielrezept, damit man CooKI ohne KI ausprobieren kann. */
function beispiel(geraet) {
  const f = geraet === "mccompact" ? 0.5 : 1; // halbe Menge, sonst wäre der kleine Mixbehälter randvoll
  const s = (titel, anweisung, rest) => ({ titel, anweisung, ...rest });
  const maschine = [
    s("Zerkleinern", "Zwiebel und Knoblauch einfüllen, zerkleinern und nach unten schieben.", { modus: "zerkleinern", dauer_sekunden: 5, stufe: 6 }),
    s("Anbraten", "Olivenöl zugeben und ohne Messbecher anschwitzen.", { modus: "anbraten", dauer_sekunden: 180, temperatur_c: 120, stufe: 1, messbecher_eingesetzt: false }),
    s("Soße kochen", `Passierte Tomaten, ${200 * f} ml Wasser, Salz und Pfeffer aufkochen.`, { modus: "kochen", dauer_sekunden: 300, temperatur_c: 100, stufe: 2 }),
    s("Gnocchi garen", "Gnocchi zugeben und im Linkslauf gar ziehen.", { modus: "kochen", dauer_sekunden: 480, temperatur_c: 100, stufe: 1, linkslauf: true }),
    s("Cremig rühren", "Frischkäse unterrühren und heiß servieren.", { modus: "ruehren", dauer_sekunden: 60, temperatur_c: 80, stufe: 2, linkslauf: true }),
  ];
  const herd = [
    s("Schneiden", "Zwiebel und Knoblauch fein würfeln.", {}),
    s("Anschwitzen", "Olivenöl im Topf erhitzen, Zwiebel und Knoblauch glasig dünsten.", { dauer_sekunden: 180, einstellung: "mittlere Hitze" }),
    s("Soße kochen", "Passierte Tomaten, 200 ml Wasser, Salz und Pfeffer zugeben und köcheln lassen.", { dauer_sekunden: 300, einstellung: "mittlere Hitze" }),
    s("Gnocchi garen", "Gnocchi zugeben und unter Rühren gar ziehen.", { dauer_sekunden: 480, einstellung: "kleine Hitze" }),
    s("Fertig machen", "Frischkäse unterrühren und heiß servieren.", { dauer_sekunden: 60, einstellung: "kleine Hitze" }),
  ];
  const z = (name, menge, einheit, hinweis = "") => ({ name, menge: menge * f, einheit, hinweis });
  return validateRecipe({
    geraet,
    titel: "Cremige Tomaten-Gnocchi",
    kurzbeschreibung: "Feierabend-Gericht in einem Topf – ideal für die ganze Familie.",
    portionen: 4 * f,
    vorbereitungszeit_min: 10,
    gesamtzeit_min: 25,
    naehrwerte: { brennwert: 495, eiweiss: 14, kohlenhydrate: 61, fett: 20 },
    zutaten: [z("Zwiebel", 1, "Stück", "halbiert"), z("Knoblauchzehe", 2, "Stück"), z("Olivenöl", 20, "g"), z("Passierte Tomaten", 500, "g"), z("Gnocchi", 500, "g"), z("Frischkäse", 150, "g")],
    schritte: geraet === "herd" ? herd : maschine,
    tipps: ["Mit frischem Basilikum und Parmesan servieren."],
  });
}
$("btn-beispiel").onclick = () => zeigeRezept({ rezept: beispiel(meinGeraet()?.geraet ?? "mcsmart"), quelle: "Beispiel", gespeichert: false });

// --- Rezeptansicht -----------------------------------------------------------------------------------------------

/** Geteilte Rezepte bleiben in der Adresse, bis sie gespeichert oder verlassen sind (Neuladen verliert nichts). */
function ohneFragment() {
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
}

/** Zeigt ein Rezept an und macht es zum aktuellen, auf das sich alle Knöpfe der Ansicht beziehen. */
function zeigeRezept(eintrag) {
  aktuell = eintrag;
  if (!eintrag.geteilt) ohneFragment();
  const r = eintrag.rezept;
  $("r-quelle").textContent = eintrag.geteilt ? "Mit dir geteilt" : eintrag.quelle ?? "";
  $("r-titel").textContent = r.titel;
  $("r-desc").textContent = r.kurzbeschreibung;
  $("r-meta").textContent = `${r.portionen} Portionen · ${r.gesamtzeit_min} Min. · ${r.schwierigkeit} · ${GERAETE[r.geraet].name}`;
  $("btn-speichern").hidden = eintrag.gespeichert;
  zeigeAnpassen();
  const { mc } = GERAETE[r.geraet];
  $("btn-uebertragen").hidden = !mc;
  $("mc-link").href = `https://www.monsieur-cuisine.com/de/create-recipe?devices=${mc}`;
  $("bild-box").hidden = !mc;
  $("uebertragen-box").hidden = true;

  $("r-zutaten").replaceChildren(...r.zutaten.map((z) => {
    const haken = neu("input");
    haken.type = "checkbox";
    const label = neu("label");
    label.append(haken, neu("span", `${formatMenge(z)} ${z.name}${z.hinweis ? ` (${z.hinweis})` : ""}`.trim()));
    const li = neu("li");
    li.append(label);
    return li;
  }));
  $("r-schritte").replaceChildren(...r.schritte.map((s) => {
    const li = neu("li");
    li.append(neu("strong", s.titel), neu("p", schrittAngaben(s).join(" · "), "angaben"), neu("p", s.anweisung));
    return li;
  }));
  $("r-tipps").hidden = !r.tipps.length;
  $("r-tipps-liste").replaceChildren(...r.tipps.map((t) => neu("li", t)));
  const n = r.naehrwerte;
  const werte = [["brennwert", "", " kcal"], ["eiweiss", "Eiweiß ", " g"], ["kohlenhydrate", "Kohlenhydrate ", " g"], ["fett", "Fett ", " g"]]
    .filter(([k]) => n[k] !== null)
    .map(([k, vor, nach]) => `${vor}ca. ${n[k]}${nach}`);
  $("r-naehrwerte").textContent = werte.length ? `Nährwerte (Schätzung der KI): ${werte.join(" · ")}` : "";

  setzeUmPortionen(r.portionen);
  aktuellesFotoImg = null;
  if (mc) drawRezeptBild(r);

  zeigeMeine(false);
  $("rezept").hidden = false;
  $("r-titel").focus({ preventScroll: true });
  $("rezept").scrollIntoView();
}

$("btn-speichern").onclick = () => {
  const { rezept, geteilt } = aktuell;
  const quelle = geteilt ? "Geteilt" : aktuell.quelle;
  try {
    fuegeHinzu([{ quelle, rezept }]);
  } catch (err) {
    return meldeFehler(err);
  }
  aktuell = { rezept, quelle, gespeichert: true };
  $("btn-speichern").hidden = true;
  ohneFragment();
  melde("In „Meine Rezepte“ gespeichert.");
};

function setzeUmPortionen(n) {
  umPortionen = Math.min(50, Math.max(1, n));
  $("um-wert").textContent = umPortionen;
}
$("um-minus").onclick = () => setzeUmPortionen(umPortionen - 1);
$("um-plus").onclick = () => setzeUmPortionen(umPortionen + 1);
$("btn-umrechnen").onclick = () => {
  if (umPortionen === aktuell.rezept.portionen) return melde("Wähle zuerst mit − oder + eine andere Zahl.");
  const { rezept, fuellmenge } = skaliereRezept(aktuell.rezept, umPortionen);
  const mein = meinGeraet();
  const liter = mein?.geraet === rezept.geraet ? mein.liter : GERAETE[rezept.geraet].liter;
  const gespeichert = uebernimm(rezept, "Umgerechnet", `Für ${umPortionen} Portionen als eigenes Rezept gespeichert.`);
  if (gespeichert && rezept.geraet !== "herd" && fuellmenge > liter * 1000) {
    melde(`Achtung: zusammen ${Math.round(fuellmenge)} g/ml. Das passt vielleicht nicht in deinen ${String(liter).replace(".", ",")}-Liter-Behälter.`, { fehler: true });
  }
};

$("btn-text").onclick = () => kopiere(formatAsText(aktuell.rezept), () => melde("Rezept als Text kopiert."));
$("btn-drucken").onclick = () => window.print();
$("btn-uebertragen").onclick = () => {
  $("uebertragen-box").hidden = false;
  // In die Bildmitte, sonst verdeckt die Meldung unten am Handy den Knopf „Monsieur Cuisine öffnen“
  $("uebertragen-box").scrollIntoView({ block: "center" });
  kopiere(JSON.stringify(aktuell.rezept, null, 2), () => melde("Rezept ist kopiert."));
};

// --- Installierte App ------------------------------------------------------------------------------------------------

// Android bleibt beim Manifest mit display "browser": Das Symbol öffnet den echten Chrome samt Lesezeichen. Aus einer App käme
// man dort nur über das Chrome-Menü heraus. iPhone und Computer schaffen den Sprung, sie bekommen die echte App.
if (!/Android/.test(navigator.userAgent)) document.querySelector('link[rel="manifest"]').href = "/static/app.webmanifest";

// Das Lesezeichen der Ausfüllhilfe gibt es nur im echten Browser, also müssen diese beiden Links aus der App heraus
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
  $("als-app").hidden = true;
  document.querySelector(".marke").href = "/app.html";
  // shortcut: iPads mit iPadOS 16 oder älter melden sich als Mac und sind nicht erkennbar, dort geht der Link nicht auf
  const safari = navigator.standalone && !/OS 1[0-6]_/.test(navigator.userAgent);
  // Nur noch für Android-Apps aus Version 1.11.0. Chrome am Handy lässt keine Seite aus der App in den Browser springen (auch intent:// nicht), nur über sein Menü
  $("app-hinweis").hidden = !/Android/.test(navigator.userAgent);
  for (const link of [$("mc-link"), $("einrichten-link")]) {
    link.target = "_blank";
    // Erst beim Klick umschreiben: Die Adresse von mc-link wechselt mit dem Rezept
    if (safari) link.onclick = (e) => { e.preventDefault(); location.href = `x-safari-${link.href}`; };
  }
}

// --- Rezeptbild (nur Monsieur Cuisine) -------------------------------------------------------------------------------

// Titelbild fürs Gerät: eigenes Foto oder ruhige Farbfläche. Entsteht im Browser, nichts wird hochgeladen.
let aktuellesFotoImg = null;
const cookiLogoImg = new Image();
cookiLogoImg.onload = () => {
  if (aktuell && GERAETE[aktuell.rezept.geraet].mc) drawRezeptBild(aktuell.rezept);
};
cookiLogoImg.src = "/static/cooki-logo-512.jpg";

/** Pfad eines Rechtecks mit runden Ecken. */
function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawRezeptBild(rezept) {
  const canvas = $("bild-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;

  ctx.clearRect(0, 0, W, H);

  if (aktuellesFotoImg) {
    // Eigenes Foto formatfüllend (cover)
    const scale = Math.max(W / aktuellesFotoImg.width, H / aktuellesFotoImg.height);
    const dw = aktuellesFotoImg.width * scale;
    const dh = aktuellesFotoImg.height * scale;
    ctx.drawImage(aktuellesFotoImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    // Ruhige, mittelhelle Fläche ohne Text: Das Gerät blendet weiße Schrift (Schritttext oben links, Gewicht
    // in der Mitte, Skala unten) direkt auf das Bild. Dunkel wirkt erdrückend, zu hell macht die weiße Schrift
    // unlesbar. Den Rezepttitel zeigt das Gerät ohnehin selbst.
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#a89a8c");
    bg.addColorStop(1, "#8f8478");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }

  // Kleines CooKI-Roboter-Logo unten links innerhalb der 4:3-Safe-Zone
  if (cookiLogoImg.complete && cookiLogoImg.naturalWidth > 0) {
    const size = 120; // klein und leicht durchscheinend: das Logo ist dunkel, die Karte soll hell wirken
    const padX = 220;
    const padY = 64;
    const x = padX; // unten links: rechts liegen am Gerät Pfeil und Waagen-Skala
    const y = H - size - padY;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.12)";
    ctx.shadowBlur = 16;
    drawRoundRect(ctx, x, y, size, size, 28);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundRect(ctx, x, y, size, size, 28);
    ctx.clip();
    ctx.globalAlpha = 0.85;
    ctx.drawImage(cookiLogoImg, x, y, size, size);
    ctx.restore();

    ctx.save();
    drawRoundRect(ctx, x, y, size, size, 28);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255,107,44,0.35)";
    ctx.stroke();
    ctx.restore();
  }
}

$("btn-foto").onclick = () => $("datei-foto").click();
$("datei-foto").onchange = (e) => {
  const datei = e.target.files[0];
  e.target.value = "";
  if (!datei) return;
  const url = URL.createObjectURL(datei);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    aktuellesFotoImg = img;
    drawRezeptBild(aktuell.rezept);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    melde("Dieses Bild kann nicht geöffnet werden.", { fehler: true });
  };
  img.src = url;
};

const dateiname = (titel) => titel.toLowerCase().replace(/[^a-z0-9äöüß]+/g, "-").replace(/^-|-$/g, "") || "rezept";

function ladeHerunter(name, href) {
  const a = neu("a");
  a.download = name;
  a.href = href;
  a.click();
}
$("btn-bild").onclick = () => ladeHerunter(`${dateiname(aktuell.rezept.titel)}-cooki.jpg`, $("bild-canvas").toDataURL("image/jpeg", 0.92));

// --- Teilen ------------------------------------------------------------------------------------------------------

/** Zeichnet den QR-Code; `false`, wenn der Link dafür zu lang ist (dann bleibt nur der Link). */
function zeichneQr(link) {
  if (link.length > 2300) return false;
  let qr;
  try {
    qr = qrcode(0, "L");
    qr.addData(link);
    qr.make();
  } catch {
    return false;
  }
  const n = qr.getModuleCount();
  const rand = 4;
  const px = Math.ceil(640 / (n + 2 * rand));
  const canvas = $("qr");
  canvas.width = canvas.height = (n + 2 * rand) * px;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  for (let z = 0; z < n; z++) {
    for (let s = 0; s < n; s++) if (qr.isDark(z, s)) ctx.fillRect((s + rand) * px, (z + rand) * px, px, px);
  }
  return true;
}

/** Bild zum Posten: Rezeptname, QR-Code und Hinweis. Entsteht im Browser aus dem schon gezeichneten Code. */
function qrBild(titel) {
  const qr = $("qr");
  const canvas = neu("canvas");
  // Genau doppelt so groß wie der Code: füllt die ganze Breite, und die Kästchen bleiben scharf
  const breite = (canvas.width = qr.width * 2);
  const p = breite / 100;
  canvas.height = Math.round(125 * p);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, breite, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, 0, Math.round(14 * p), breite, breite);
  ctx.fillStyle = "#1c1c1c";
  ctx.textAlign = "center";
  ctx.font = `bold ${5 * p}px system-ui, sans-serif`;
  // Auf höchstens zwei Zeilen umbrechen, der Rest wird mit … gekürzt
  const zeilen = [""];
  for (const wort of titel.split(/\s+/)) {
    const versuch = `${zeilen.at(-1)} ${wort}`.trim();
    if (!zeilen.at(-1) || ctx.measureText(versuch).width <= 90 * p) zeilen[zeilen.length - 1] = versuch;
    else zeilen.push(wort);
  }
  if (zeilen.length > 2) zeilen[1] += " …";
  zeilen.slice(0, 2).forEach((zeile, i) => ctx.fillText(zeile, breite / 2, (7.5 + i * 6) * p, 94 * p));
  ctx.font = `${3.6 * p}px system-ui, sans-serif`;
  ctx.fillText("Mit der Handy-Kamera scannen und nachkochen", breite / 2, 116 * p, 94 * p);
  ctx.font = `bold ${3.6 * p}px system-ui, sans-serif`;
  ctx.fillText("cooki.kieserit.io", breite / 2, 121.5 * p);
  return canvas.toDataURL("image/png");
}

// Link vor dem Öffnen berechnen: „Senden“ braucht eine frische Nutzergeste ohne Wartezeit
$("btn-teilen").onclick = async () => {
  const titel = aktuell.rezept.titel;
  let link;
  try {
    link = `${location.origin}/#${await rezeptZuFragment(aktuell.rezept)}`;
  } catch {
    return melde("Dein Browser kann keinen Link erstellen. Nimm „Als Text kopieren“.", { fehler: true });
  }
  const mitQr = zeichneQr(link.replace(/#.*&/, "#")); // ohne Namen, damit der Code gröber und leichter lesbar ist
  $("qr").hidden = !mitQr;
  $("qr-hinweis").textContent = mitQr
    ? "Mit der Handy-Kamera abfotografieren oder den Link schicken."
    : "Dieses Rezept ist zu lang für einen QR-Code. Schick einfach den Link.";
  $("teilen-status").textContent = "";
  $("btn-qr-bild").hidden = !mitQr;
  $("btn-qr-bild").onclick = () => ladeHerunter(`${dateiname(titel)}-qr.png`, qrBild(titel));
  $("btn-senden").hidden = !navigator.share;
  $("btn-link").classList.toggle("haupt", !navigator.share);
  $("btn-senden").onclick = () => navigator.share({ title: titel, text: `${titel}, ein Rezept aus CooKI:`, url: link }).catch(() => {});
  $("btn-link").onclick = () => kopiere(link, () => ($("teilen-status").textContent = "Link ist kopiert."));
  $("teilen").showModal();
};

/** Öffnet ein geteiltes Rezept aus der Adresse, beim Start und wenn sich der Teil hinter dem # ändert. */
async function oeffneLink() {
  try {
    const rezept = await rezeptAusFragment(location.hash);
    if (!rezept) return;
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    zeigeRezept({ rezept, gespeichert: false, geteilt: true });
  } catch (err) {
    ohneFragment();
    meldeFehler(err);
  }
}
window.addEventListener("hashchange", oeffneLink);

// --- Meine Rezepte -----------------------------------------------------------------------------------------------

function zeigeAnzahl() {
  $("anzahl").textContent = lesbare().length;
}

/** Baut „Meine Rezepte“ neu auf, gefiltert nach dem Suchfeld. */
function zeigeListe() {
  const alle = lesbare();
  const suche = $("suche").value.trim().toLowerCase();
  const treffer = alle.filter((e) => e.rezept.titel.toLowerCase().includes(suche));
  $("meine-liste").replaceChildren(...treffer.map((e) => {
    const info = neu("div");
    info.append(neu("strong", e.rezept.titel), neu("span", `${e.rezept.portionen} Port. · ${e.rezept.gesamtzeit_min} Min. · ${GERAETE[geraetVon(e.rezept)].name}`, "klein"));
    const auf = neu("button", "Öffnen", "btn");
    auf.onclick = () => zeigeRezept({ rezept: e.rezept, quelle: e.quelle, gespeichert: true });
    const weg = neu("button", "Löschen", "btn leise");
    weg.onclick = () => loesche(e.id);
    auf.type = weg.type = "button";
    const li = neu("li");
    li.append(info, auf, weg);
    return li;
  }));
  if (!treffer.length) $("meine-liste").append(neu("li", alle.length ? "Nichts gefunden." : "Noch keine Rezepte gespeichert."));
}

/** Löscht ein Rezept und bietet an, es an derselben Stelle wieder einzusetzen. */
function loesche(id) {
  const liste = bestand();
  const stelle = liste.findIndex((e) => e?.id === id);
  if (stelle < 0) return;
  const [weg] = liste.splice(stelle, 1);
  try {
    schreibe(liste);
  } catch (err) {
    return meldeFehler(err);
  }
  zeigeListe();
  melde("Rezept gelöscht.", {
    aktion: {
      name: "Rückgängig",
      tu() {
        const jetzt = bestand();
        jetzt.splice(stelle, 0, weg);
        try {
          schreibe(jetzt);
          zeigeListe();
          melde("Rezept ist wieder da.");
        } catch (err) {
          meldeFehler(err);
        }
      },
    },
  });
}

function zeigeMeine(an) {
  $("meine").hidden = !an;
  $("btn-meine").setAttribute("aria-expanded", String(an));
  if (an) {
    zeigeListe();
    $("meine").scrollIntoView();
  }
}
$("btn-meine").onclick = () => zeigeMeine($("meine").hidden);
$("btn-meine-zu").onclick = () => zeigeMeine(false);
$("suche").oninput = zeigeListe;

$("btn-sichern").onclick = () => {
  const liste = bestand();
  if (!liste?.length) return melde("Es gibt noch nichts zu sichern.");
  const url = URL.createObjectURL(new Blob([baueSicherung(liste)], { type: "application/json" }));
  ladeHerunter(`cooki-rezepte-${new Date().toLocaleDateString("sv-SE")}.json`, url);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  melde("Sicherung wurde heruntergeladen.");
};
$("btn-laden").onclick = () => $("datei-sicherung").click();
$("datei-sicherung").onchange = async (e) => {
  const datei = e.target.files[0];
  e.target.value = "";
  if (!datei) return;
  try {
    if (datei.size > 20 * 1024 * 1024) throw new Error("Die Datei ist zu groß (höchstens 20 MB).");
    const { neu: frisch, doppelt, defekt } = liesSicherung(await datei.text(), bestand() ?? []);
    if (frisch.length) fuegeHinzu(frisch);
    zeigeListe();
    melde(`Geladen: ${frisch.length} neu, ${doppelt} schon vorhanden, ${defekt} defekt.`);
  } catch (err) {
    meldeFehler(err);
  }
};

// --- Kochmodus ---------------------------------------------------------------------------------------------------

let kochRezept = null;
let kochIndex = 0;
/** Schritt-Index → {ende, rest}. Endzeitpunkt statt Mitzählen, weil Handys Hintergrund-Uhren drosseln. */
const timer = new Map();
let ticker = null;
let audio = null;
let wachhalter = null;

const uhr = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const restVon = (t) => (t.ende ? Math.max(0, t.ende - Date.now()) : t.rest);

/** Hält den Bildschirm beim Kochen an. Der Browser hebt das beim Wegwechseln auf, daher unten der erneute Aufruf. */
async function bleibWach() {
  try {
    wachhalter = await navigator.wakeLock?.request("screen");
    if (!$("koch").open) wachhalter?.release();
  } catch { /* z. B. Stromsparmodus: dann eben ohne */ }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && $("koch").open) bleibWach();
});

/** Vibration und drei Töne, wenn ein Timer abgelaufen ist. */
function klingel() {
  navigator.vibrate?.([400, 200, 400, 200, 400]);
  if (!audio) return;
  audio.resume();
  for (let i = 0; i < 3; i++) {
    const ton = audio.createOscillator();
    ton.frequency.value = 880;
    ton.connect(audio.destination);
    ton.start(audio.currentTime + i * 0.7);
    ton.stop(audio.currentTime + i * 0.7 + 0.4);
  }
}

/** Zeichnet den Timer des offenen Schritts und eine Leiste mit den Timern der anderen Schritte. */
function zeigeTimer() {
  const s = kochRezept.schritte[kochIndex];
  const t = timer.get(kochIndex);
  $("timer-box").hidden = !s.dauer_sekunden;
  if (s.dauer_sekunden) {
    const rest = t ? restVon(t) : s.dauer_sekunden * 1000;
    $("timer-zeit").textContent = uhr(rest);
    $("btn-timer").textContent = !t ? "Timer starten" : rest === 0 ? "Noch einmal" : t.ende ? "Pause" : "Weiterlaufen";
  }
  // Timer anderer Schritte bleiben mit Nummer im Blick; Antippen springt hin
  const andere = [...timer].filter(([i]) => i !== kochIndex);
  const leiste = $("timer-leiste");
  if (leiste.dataset.schritte !== String(andere.map(([i]) => i))) {
    leiste.dataset.schritte = andere.map(([i]) => i);
    leiste.replaceChildren(...andere.map(([i]) => {
      const knopf = neu("button", "", "btn");
      knopf.type = "button";
      knopf.onclick = () => { kochIndex = i; zeigeSchritt(); };
      return knopf;
    }));
  }
  andere.forEach(([i, lauf], nr) => {
    leiste.children[nr].textContent = `Schritt ${i + 1}: ${restVon(lauf) ? uhr(restVon(lauf)) : "fertig!"}`;
  });
}

/** Läuft viermal pro Sekunde, solange ein Timer aktiv ist, und schaltet sich danach selbst ab. */
function tick() {
  for (const [i, t] of timer) {
    if (t.ende && Date.now() >= t.ende) {
      t.ende = 0;
      t.rest = 0;
      klingel();
      const text = `Timer für Schritt ${i + 1} ist fertig.`;
      if ($("koch").open) $("koch-status").textContent = text;
      else melde(text);
    }
  }
  if ($("koch").open) zeigeTimer();
  if (![...timer.values()].some((t) => t.ende)) {
    clearInterval(ticker);
    ticker = null;
  }
}

/** Zeigt den aktuellen Schritt im Kochmodus. */
function zeigeSchritt() {
  const s = kochRezept.schritte[kochIndex];
  const anzahl = kochRezept.schritte.length;
  $("koch-fortschritt").textContent = `Schritt ${kochIndex + 1} von ${anzahl}`;
  $("koch-titel").textContent = s.titel;
  $("koch-angaben").textContent = schrittAngaben(s).join(" · ");
  $("koch-anweisung").textContent = s.anweisung;
  $("koch-status").textContent = "";
  $("btn-zurueck").disabled = kochIndex === 0;
  $("btn-weiter").textContent = kochIndex === anzahl - 1 ? "Fertig!" : "Weiter";
  zeigeTimer();
}

$("btn-kochen").onclick = () => {
  // Laufende Timer überleben versehentliches Schließen, gelten aber nur fürs selbe Rezept
  if (kochRezept !== aktuell.rezept) timer.clear();
  kochRezept = aktuell.rezept;
  kochIndex = 0;
  zeigeSchritt();
  $("koch").showModal();
  bleibWach();
};
$("koch").onclose = () => wachhalter?.release().catch(() => {});
$("btn-koch-zu").onclick = () => $("koch").close();
$("btn-zurueck").onclick = () => { kochIndex--; zeigeSchritt(); };
$("btn-weiter").onclick = () => {
  if (kochIndex < kochRezept.schritte.length - 1) {
    kochIndex++;
    zeigeSchritt();
  } else $("koch").close();
};
$("btn-timer").onclick = () => {
  // Ton beim Start-Klick vorbereiten, sonst bleibt iOS am Ende stumm
  const Ton = window.AudioContext || window.webkitAudioContext;
  if (Ton) (audio ??= new Ton()).resume();
  const t = timer.get(kochIndex);
  if (t?.ende) timer.set(kochIndex, { ende: 0, rest: restVon(t) });
  else timer.set(kochIndex, { ende: Date.now() + (t?.rest || kochRezept.schritte[kochIndex].dauer_sekunden * 1000), rest: 0 });
  ticker ??= setInterval(tick, 250);
  zeigeTimer();
};
$("btn-timer-neu").onclick = () => {
  timer.delete(kochIndex);
  $("koch-status").textContent = "";
  zeigeTimer();
};

// --- Eigener KI-Schlüssel ----------------------------------------------------------------------------------------

// „byok“ = bring your own key: Der Schlüssel liegt nur in diesem Browser und geht nur an den gewählten Anbieter.
/** Einstellungen dafür, mit Vorgaben ergänzt. */
function byok() {
  const cfg = lese(SPEICHER.byok, {});
  const provider = Object.hasOwn(MODELLE, cfg.provider) ? cfg.provider : "gemini";
  return { provider, model: cfg.model || MODELLE[provider], key: cfg.key || "" };
}

/** Der direkte Weg geht nur mit Schlüssel und nicht mit Foto (das Bild hängt im Chat der KI an). */
function zeigeByokKnopf() {
  const foto = art() === "foto";
  const hatKey = Boolean(byok().key);
  $("btn-byok-los").hidden = !hatKey || foto;
  $("byok-foto").hidden = !hatKey || !foto;
}

function zeigeByok() {
  const cfg = byok();
  $("byok-anbieter").value = cfg.provider;
  $("byok-modell").value = cfg.model;
  $("byok-key").value = cfg.key;
  zeigeByokKnopf();
}

/** Fragt den gewählten Anbieter direkt aus dem Browser und gibt den Antworttext zurück. */
async function frageKi(prompt) {
  const { provider, model, key } = byok();
  const nachricht = [{ role: "user", content: prompt }];
  // Je Anbieter: Adresse, Kopfzeilen, Anfrage und wo in der Antwort der Text steht
  const [url, headers, body, antwort] = {
    gemini: () => [
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { "x-goog-api-key": key },
      { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json" } },
      (d) => d.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join(""),
    ],
    openai: () => [
      "https://api.openai.com/v1/chat/completions",
      { Authorization: `Bearer ${key}` },
      { model, messages: nachricht },
      (d) => d.choices?.[0]?.message?.content,
    ],
    anthropic: () => [
      "https://api.anthropic.com/v1/messages",
      { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      { model, max_tokens: 8192, messages: nachricht },
      (d) => d.content?.filter((c) => c.type === "text").map((c) => c.text).join(""),
    ],
  }[provider]();
  let res;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Keine Verbindung zum Anbieter. Bist du online?");
  }
  if (!res.ok) throw new Error(`Der Anbieter hat abgelehnt (Fehler ${res.status}). Prüfe Schlüssel und Modell.`);
  return antwort(await res.json()) || "";
}

$("byok-anbieter").onchange = (e) => ($("byok-modell").value = MODELLE[e.target.value]);
$("byok-form").onsubmit = (e) => {
  e.preventDefault();
  const provider = $("byok-anbieter").value;
  try {
    localStorage.setItem(SPEICHER.byok, JSON.stringify({ provider, model: $("byok-modell").value.trim() || MODELLE[provider], key: $("byok-key").value.trim() }));
  } catch {
    return melde("Dein Browser erlaubt kein Speichern.", { fehler: true });
  }
  zeigeByok();
  melde(byok().key ? "Schlüssel im Browser gespeichert." : "Es ist kein Schlüssel eingetragen.");
};
$("btn-byok-weg").onclick = () => {
  localStorage.removeItem(SPEICHER.byok);
  zeigeByok();
  melde("Schlüssel gelöscht.");
};
$("btn-byok-los").onclick = async () => {
  const knopf = $("btn-byok-los");
  try {
    const prompt = auftrag();
    knopf.disabled = true;
    melde("Deine KI schreibt das Rezept …");
    uebernimm(ausAntwort(await frageKi(prompt)), "Direkt erstellt", "Rezept erstellt, geprüft und gespeichert.");
  } catch (err) {
    meldeFehler(err);
  } finally {
    knopf.disabled = false;
  }
};

// --- Start -------------------------------------------------------------------------------------------------------

zeigeGeraet();
zeigeArt();
zeigeByok();
zeigeAnzahl();
oeffneLink();
// Unter dem Entwicklungsserver gibt es kein /sw.js, dann ohne Offline-Modus
navigator.serviceWorker?.register("/sw.js").catch(() => {});
