/**
 * CooKI-Leiste für monsieur-cuisine.com. Füllt ein CooKI-Rezept in „Rezept erstellen“.
 *
 * Zwei Startwege, dieselbe Datei (darum keine chrome.*-Aufrufe):
 *   - Erweiterung (Chrome, Edge, Firefox auch für Android): Content Script.
 *   - Handy ohne Erweiterung: Lesezeichen lädt https://cooki.kieserit.io/ausfuellen.js als Seitenskript.
 *
 * Erkennt automatisch, welche der 4 Seiten gerade offen ist:
 *   1. Rezeptdetails (Titel, Beschreibung, Portionen, optional Nährwerte)
 *   2. Zeit (Vorbereitungszeit Std./Min., Gesamtzeit Std./Min.)
 *   3. Zutaten* (Karotten-Plus-Button + Name, Menge, Einheit)
 *   4. Schritte (Schritt hinzufügen → Titel, Anweisung inkl. MC-Werten, Hinzufügen)
 *
 * Gespeichert oder veröffentlicht wird nie, das bleibt beim Menschen.
 *
 * Die Seite gehört nicht zu CooKI und hat keine Schnittstelle. Darum sucht der Code Felder über sichtbare Texte und
 * Platzhalter und bedient sie wie ein Mensch. Sie ist mit Vue und Vuetify 2 gebaut, das erklärt die Umwege bei
 * Auswahllisten und Reglern. Die kurzen Pausen (`sleep`) lassen der Seite Zeit, sich neu zu zeichnen.
 * Ändert sich die Seite, hilft die Anleitung in extension/README.md.
 */
(() => {
  // Lesezeichen auf fremder Seite angetippt: kurz erklären, sonst nichts tun
  if (!/(^|\.)monsieur-cuisine\.com$/.test(location.hostname)) {
    if (document.getElementById("cooki-hinweis")) return;
    const hinweis = document.createElement("div");
    hinweis.id = "cooki-hinweis";
    hinweis.setAttribute("role", "status");
    hinweis.textContent = "CooKI füllt nur auf monsieur-cuisine.com aus. Öffne dort „Rezept erstellen“ und tippe das Lesezeichen noch einmal an.";
    hinweis.style.cssText =
      "position:fixed;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom, 0px));max-width:420px;box-sizing:border-box;z-index:2147483640;background:#101820;color:#f3f6f8;border:1px solid #ff6b2c;border-radius:14px;padding:14px;font:15px/1.4 -apple-system,BlinkMacSystemFont,sans-serif";
    document.body.appendChild(hinweis);
    setTimeout(() => hinweis.remove(), 6000);
    return;
  }
  // Zweiter Aufruf: vorhandene Leiste wieder aufklappen (Klick wirkt auch zwischen Erweiterung und Seite)
  const vorhanden = document.getElementById("cooki-floating-bar");
  if (vorhanden) {
    vorhanden.querySelector("[data-cooki-auf]")?.click();
    return;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Cookie-Banner (OneTrust) nie anfassen: Einwilligungen entscheidet der Mensch
  const istConsent = (el) =>
    Boolean(el.closest("#onetrust-consent-sdk, #onetrust-pc-sdk, .onetrust-pc-dark-filter")) ||
    String(el.id || "").startsWith("ot-");

  const istSichtbar = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  // Gehört das Element zur CooKI-Leiste selbst?
  const istEigen = (el) => Boolean(el.closest("#cooki-floating-bar"));

  // Schreibt so in ein Feld, dass die Seite es merkt: Vue überschreibt den Setter von `value` und hört auf Ereignisse.
  // Ein schlichtes `el.value = …` stünde zwar sichtbar im Feld, würde aber nicht gespeichert.
  const setzeWert = (el, wert) => {
    if (!el || wert === undefined || wert === null || wert === "") return false;
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    el.focus();
    if (setter) setter.call(el, String(wert));
    else el.value = String(wert);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
    return true;
  };

  const alleButtons = () =>
    [...document.querySelectorAll("button")].filter((b) => !istConsent(b) && istSichtbar(b) && !istEigen(b));

  const findeButton = (text) =>
    alleButtons().find((b) => b.innerText.trim().toLowerCase() === text.toLowerCase());

  // MC fragt beim Umschalten des Automatikprogramms nach („… geht die aktuelle Beschreibung/Anweisung … verloren“).
  // Nur in genau diesem Rückfrage-Dialog den Bestätigen-Knopf drücken, nie „Zurück“; ohne Rückfrage passiert nichts.
  const bestaetigeRueckfrage = async () => {
    const rueckfrage = await warteAuf(
      () =>
        [...document.querySelectorAll(".v-dialog")].find(
          (d) => istSichtbar(d) && /verloren/i.test(d.innerText) && !/Automatikprogramm hinzufügen/i.test(d.innerText) && !d.querySelector('input[placeholder="z. B. Zwiebeln vorbereiten"]')
        ),
      800
    );
    if (!rueckfrage) return false;
    const ja = [...rueckfrage.querySelectorAll("button")].find(
      (b) => istSichtbar(b) && !/^(zurück|abbrechen|schließen)$/i.test(b.innerText.trim())
    );
    if (!ja) return false;
    ja.click();
    await sleep(250);
    return true;
  };

  const sichtbareInputs = () =>
    [...document.querySelectorAll("input, textarea")].filter(
      (el) => !istConsent(el) && el.type !== "hidden" && istSichtbar(el) && !istEigen(el)
    );

  // Alle Beschriftungen eines Felds in einem Text, um es am Namen zu erkennen
  const labelText = (el) => {
    const label = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
    return [label?.innerText, el.placeholder, el.getAttribute("aria-label"), el.name].filter(Boolean).join(" ").toLowerCase();
  };

  // Fragt immer wieder nach, bis `fn` etwas liefert; `null` nach Ablauf der Zeit
  async function warteAuf(fn, timeoutMs = 4000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const res = fn();
      if (res) return res;
      await sleep(80);
    }
    return null;
  }

  // Auswahlfeld öffnen und den ersten passenden Eintrag nehmen. Der Klick muss auf den Rahmen des Feldes gehen, das
  // Eingabefeld selbst reagiert nicht überall (z. B. in der Handy-Ansicht).
  async function waehleAusListe(feldEl, wuensche) {
    const klein = wuensche.map((w) => w.toLowerCase());
    const eintraege = () =>
      [...document.querySelectorAll(".v-menu__content.menuable__content__active .v-list-item")].filter(istSichtbar);
    const rahmen = feldEl.closest(".v-input__slot") || feldEl;
    rahmen.click();
    await warteAuf(() => eintraege().length, 1500);
    await sleep(80);
    const treffer = eintraege().find((el) => klein.includes(el.innerText.trim().toLowerCase()));
    (treffer || rahmen).click(); // ohne Treffer die Liste wieder schließen
    await warteAuf(() => !eintraege().length, 1000);
    return Boolean(treffer);
  }

  // Schreibweisen der KI → Einträge der Liste von monsieur-cuisine.com (dort: g, El, Tl, Msp., Prise(n), Stück …)
  const EINHEITEN = {
    gramm: ["g"], esslöffel: ["El"], teelöffel: ["Tl"], messerspitze: ["Msp."], msp: ["Msp."],
    stk: ["Stück"], "stk.": ["Stück"], stücke: ["Stück"], prise: ["Prise", "Prisen"], prisen: ["Prisen", "Prise"],
  };

  // Gleiche Schreibweise wie in static/core.js. Hier noch einmal, weil diese Datei ohne Importe auskommen muss.
  function formatDauer(sek) {
    if (!sek || sek <= 0) return "";
    const m = Math.floor(sek / 60);
    const s = sek % 60;
    if (m && s) return `${m} Min. ${s} Sek.`;
    if (m) return `${m} Min.`;
    return `${s} Sek.`;
  }

  // Geräteeinstellungen als Text, z. B. „[5 Min. · 100 °C · Stufe 2]“, für Schritte ohne Automatikprogramm
  function formatMcEinstellungen(s) {
    const chips = [];
    if (s.dauer_sekunden) chips.push(formatDauer(s.dauer_sekunden));
    if (s.temperatur_c) chips.push(`${s.temperatur_c} °C`);
    if (s.turbo) chips.push("Turbo");
    else if (s.stufe) chips.push(`Stufe ${s.stufe}`);
    if (s.linkslauf) chips.push("Linkslauf");
    if (s.messbecher_eingesetzt === false) chips.push("ohne Messbecher");
    return chips.length ? `[${chips.join(" · ")}]` : "";
  }

  // Seite 1: Rezeptdetails (Titel, Beschreibung, Schwierigkeit, Portionen, Nährwerte, Kategorie)
  async function fuelleRezeptdetails(rezept) {
    const felder = sichtbareInputs();
    const hits = [];

    const titelEl = felder.find((el) => el.tagName === "INPUT" && el.placeholder.toLowerCase().includes("gib dem rezept"));
    const titelMitMarke = rezept.titel && !rezept.titel.toLowerCase().startsWith("cooki")
      ? `CooKI – ${rezept.titel}`
      : rezept.titel;
    if (setzeWert(titelEl, titelMitMarke)) hits.push("Titel");

    const descEl = felder.find((el) => el.tagName === "TEXTAREA");
    if (setzeWert(descEl, rezept.kurzbeschreibung)) hits.push("Beschreibung");

    // Schwierigkeit: 3 sichtbare Checkboxen (0 = leicht/einfach, 1 = mittel, 2 = schwer/anspruchsvoll)
    const boxes = felder.filter((el) => el.type === "checkbox");
    if (boxes.length >= 3) {
      const s = String(rezept.schwierigkeit || "einfach").toLowerCase();
      const idx = s.includes("schwer") || s.includes("anspruch") ? 2 : s.includes("mittel") ? 1 : 0;
      const target = boxes[idx];
      if (target && !target.checked) {
        target.click();
        target.dispatchEvent(new Event("change", { bubbles: true }));
      }
      hits.push("Schwierigkeit");
    }

    // Erstes Number-Feld ohne Label/Placeholder "-" ist die Portionsanzahl
    const portEl = felder.find((el) => el.type === "number" && !labelText(el).includes("brennwert") && el.placeholder !== "-");
    if (setzeWert(portEl, rezept.portionen)) hits.push("Portionen");

    // Einheit daneben (Dropdown, readonly) ist Pflicht: ohne sie bleibt „Rezept vervollständigen“ gesperrt
    let reihe = portEl;
    for (let i = 0; i < 8 && reihe; i++) {
      reihe = reihe.parentElement;
      if (reihe?.querySelector('input[readonly]:not([type="number"])')) break;
    }
    const einheitEl = reihe?.querySelector('input[readonly]:not([type="number"])');
    if (einheitEl && !einheitEl.value.trim()) {
      const ziel = Number(rezept.portionen) === 1 ? "Portion" : "Portionen";
      if (await waehleAusListe(einheitEl, [ziel])) hits.push(`Einheit ${ziel}`);
    }

    // Nährwerte: zuerst über Label, als robuster Fallback direkt über die 4 number-Felder mit placeholder="-"
    const nw = rezept.naehrwerte || {};
    const nwDash = felder.filter((f) => f.type === "number" && f.placeholder === "-");
    const nwMap = [
      ["brennwert", nw.brennwert ?? nw.kcal, 0],
      ["eiweiß", nw.eiweiss ?? nw.protein, 1],
      ["kohlenhydrate", nw.kohlenhydrate ?? nw.carbs, 2],
      ["fett", nw.fett ?? nw.fat, 3],
    ];
    let nwHits = 0;
    for (const [key, val, idx] of nwMap) {
      if (val === undefined || val === null) continue;
      const el = felder.find((f) => f.type === "number" && labelText(f).includes(key)) || nwDash[idx];
      if (setzeWert(el, val)) {
        hits.push(key);
        nwHits++;
      }
    }
    if (nwHits === 0) hits.push("Nährwerte-leer-im-JSON");

    // Kategorie (Vuetify-Dropdown / Autocomplete)
    const katEl = felder.find((el) => el.placeholder.toLowerCase().includes("kategorie"));
    const katZiel = String(rezept.kategorie || "Hauptgericht").trim().toLowerCase();
    if (katEl && katZiel) {
      katEl.click();
      katEl.focus();
      await sleep(160);
      const items = [...document.querySelectorAll('.v-menu__content .v-list-item, [role="option"]')]
        .filter((el) => !istConsent(el) && istSichtbar(el));
      const match =
        items.find((el) => el.innerText.trim().toLowerCase().includes(katZiel)) ||
        items.find((el) => el.innerText.trim().toLowerCase().includes("haupt")) ||
        items[0];
      if (match) {
        match.click();
        hits.push("Kategorie");
      } else if (setzeWert(katEl, rezept.kategorie || "Hauptgericht")) {
        hits.push("Kategorie");
      }
      await sleep(120);
    }

    return hits.length ? `OK: ${hits.join(", ")}` : "Keine Rezeptdetails-Felder erkannt";
  }

  // Seite 2: Zeit (4× input[type="number"][placeholder="0"] ohne Labels: Vorb. Std/Min, Gesamt Std/Min)
  function fuelleZeit(rezept) {
    const nums = sichtbareInputs().filter((el) => el.type === "number" && el.placeholder === "0");
    if (nums.length < 4) return "Zeit-Felder nicht gefunden";

    const prep = Math.max(0, Math.round(Number(rezept.vorbereitungszeit_min || 10)));
    const total = Math.max(prep, Math.round(Number(rezept.gesamtzeit_min || 30)));

    setzeWert(nums[0], Math.floor(prep / 60));
    setzeWert(nums[1], prep % 60);
    setzeWert(nums[2], Math.floor(total / 60));
    setzeWert(nums[3], total % 60);
    return `OK: Vorb. ${prep} Min., Gesamt ${total} Min.`;
  }

  // Seite 3: Zutaten*
  async function fuelleZutaten(rezept, zeige) {
    const zutaten = rezept.zutaten || [];
    if (!zutaten.length) return "Keine Zutaten im JSON";

    const findeKarottenPlus = () => {
      const btns = alleButtons();
      // Handy-Ansicht: beschrifteter Knopf statt Karotten-Symbol
      const beschriftet = btns.find((b) => /^zutat(en)? hinzufügen$/i.test(b.innerText.trim()));
      if (beschriftet) return beschriftet;
      for (let i = 0; i < btns.length; i++) {
        const icon = btns[i].querySelector("i")?.className || "";
        if (icon.includes("mdi-chevron-down") && btns[i + 1] && !btns[i + 1].innerText.trim() && !btns[i + 1].querySelector("i")) {
          return btns[i + 1];
        }
      }
      return null;
    };

    let angelegt = 0;
    for (let i = 0; i < zutaten.length; i++) {
      const z = zutaten[i];
      zeige(`Zutat ${i + 1}/${zutaten.length} …`);
      const plusBtn = findeKarottenPlus();
      const vorher = document.querySelectorAll('input[placeholder="Zutat"]').length;
      if (plusBtn) {
        plusBtn.click();
        await warteAuf(() => document.querySelectorAll('input[placeholder="Zutat"]').length > vorher, 2500);
        await sleep(100);
      }

      const nameFelder = [...document.querySelectorAll('input[placeholder="Zutat"]')].filter(istSichtbar);
      const mengeFelder = [...document.querySelectorAll('input[placeholder="0"]')].filter(istSichtbar);
      const nameEl = nameFelder[nameFelder.length - 1];
      const mengeEl = mengeFelder[mengeFelder.length - 1];

      if (!nameEl) break;
      let vollerName = z.hinweis ? `${z.name} (${z.hinweis})` : z.name;
      if (z.menge !== null && z.menge !== undefined && mengeEl) {
        setzeWert(mengeEl, z.menge);
      }

      if (z.einheit && mengeEl) {
        const zeile = mengeEl.closest(".row, .v-row, li, form") || mengeEl.parentElement?.parentElement?.parentElement;
        const textInputs = zeile ? [...zeile.querySelectorAll('input[type="text"]')].filter(istSichtbar) : [];
        const einheitEl = textInputs.find((el) => el !== nameEl && el !== mengeEl);
        // ml, Dose, Bund … gibt es dort nicht: dann vor den Namen, damit „500 ml Wasser“ lesbar bleibt
        const wunsch = EINHEITEN[z.einheit.trim().toLowerCase()] || [z.einheit.trim()];
        if (!einheitEl || !(await waehleAusListe(einheitEl, wunsch))) vollerName = `${z.einheit} ${vollerName}`;
      } else if (z.einheit) {
        vollerName = `${z.einheit} ${vollerName}`;
      }
      setzeWert(nameEl, vollerName);

      angelegt++;
      await sleep(120);
    }

    return `${angelegt}/${zutaten.length} Zutaten eingefügt`;
  }

  // Modus aus dem Rezept → Name des Automatikprogramms in der Auswahlliste der Seite
  // `kleineListe`: Connect und Compact haben dieselben sechs Programme, der Smart deutlich mehr
  function mappeAutomatikprogramm(s, kleineListe = false) {
    // Explizit gesetztes Programm im JSON hat immer Vorrang.
    if (s.programm) return s.programm;
    if (s.turbo) return "Turbo";
    switch (String(s.modus || "").toLowerCase()) {
      case "wiegen": return "Waage";
      case "kneten": return kleineListe ? "Einfaches Kneten" : "Fester Teig";
      // Nur Connect und Compact bieten hier ein eigenes Programm dafür; ohne Zeit lässt es sich nicht speichern
      case "dampfgaren": return kleineListe && s.dauer_sekunden ? "Dampfgaren" : "Manuelles Kochen";
      case "puerieren": return "Pürieren";
      case "smoothie": return "Smoothie";
      case "sous_vide": return "Sous-vide";
      case "fermentieren": return "Fermentieren";
      // „anbraten“, „kochen“, „ruehren“, „zerkleinern“ etc. laufen über „Manuelles Kochen“,
      // da dort Temperatur (0–130 °C), Min./Sek., Stufe und LINKSLAUF/RECHTSLAUF exakt steuerbar sind.
      default: return "Manuelles Kochen";
    }
  }

  // Diskrete Temperatur-Stufen des MC Smart (0..20 entsprechen aria-valuemin=0..aria-valuemax=20).
  const TEMP_STUFEN = [0, 37, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105, 110, 115, 120, 125, 130];

  // Der Regler zählt Rastpunkte statt Grad: nächstgelegenen Rastpunkt suchen
  function tempZuSliderIndex(tempC, maxIdx = 20) {
    if (!tempC || tempC <= 0) return 0;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < Math.min(TEMP_STUFEN.length, maxIdx + 1); i++) {
      const diff = Math.abs(TEMP_STUFEN[i] - tempC);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  // Setzt einen Vuetify-2 v-slider zuverlässig über diskrete Index-Schritte (Track-Click + ArrowRight mit keyCode 39).
  async function setzeSliderIndex(slider, zielIndex) {
    if (!slider) return false;
    const roleEl = slider.querySelector?.('[role="slider"]');
    const min = Number(roleEl?.getAttribute("aria-valuemin") ?? 0);
    const max = Number(roleEl?.getAttribute("aria-valuemax") ?? 10);
    const ziel = Math.max(min, Math.min(max, Math.round(Number(zielIndex))));

    // 1) Track exakt auf Ziel-Prozentposition klicken
    const track = slider.querySelector?.(".v-slider__track-container") || slider;
    const r = track.getBoundingClientRect();
    if (r.width > 0 && max > min) {
      const ratio = (ziel - min) / (max - min);
      const x = r.left + r.width * ratio;
      const y = r.top + r.height / 2;
      const opts = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, view: window };
      track.dispatchEvent(new MouseEvent("mousedown", opts));
      await sleep(30);
      window.dispatchEvent(new MouseEvent("mouseup", { ...opts, buttons: 0 }));
      track.dispatchEvent(new MouseEvent("click", { ...opts, buttons: 0 }));
    }

    // 2) Exakter Tastatur-Feinabgleich auf role="slider" (inkl. keyCode/which für Vuetify 2!)
    await sleep(90);
    if (roleEl) {
      roleEl.focus();
      await sleep(30);
      const lese = () => {
        const raw = roleEl.getAttribute("aria-valuenow");
        if (raw === null || raw === "") return null;
        const n = Number(raw);
        return Number.isFinite(n) ? n : null;
      };
      let aktuell = lese();
      let versuche = 0;
      while (aktuell !== null && aktuell !== ziel && versuche < 30) {
        const hoch = aktuell < ziel;
        const key = hoch ? "ArrowRight" : "ArrowLeft";
        const kc = hoch ? 39 : 37;
        roleEl.dispatchEvent(new KeyboardEvent("keydown", { key, code: key, keyCode: kc, which: kc, bubbles: true, cancelable: true }));
        await sleep(35);
        versuche++;
        const neu = lese();
        if (neu === null || neu === aktuell) break;
        aktuell = neu;
      }
      roleEl.blur();
    }
    await sleep(80);
    return true;
  }

  // Seite 4: Schritte (mit echtem Automatikprogramm + Dauer, Temperatur, Stufe, LINKSLAUF/RECHTSLAUF)
  // Eine Dauer allein ist kein Geräteschritt: „Ofen vorheizen, 15 Min.“ (modus manuell) bleibt Text
  const istGeraeteschritt = (s) =>
    Boolean(s.programm || s.turbo || Number(s.temperatur_c) > 0 || Number(s.stufe) > 0 || (s.modus && s.modus !== "manuell"));

  // „Manuelles Kochen“ hat kein Feld für die Anweisung, sie ginge still verloren („Wasser zugeben“, „ohne Messbecher“).
  // Deshalb kurz in den Titel (höchstens 80 Zeichen), sonst als eigener Textschritt davor. Nur die Waage behält das Feld.
  // Der Connect kennt keine Schritt-Titel, dort immer als Textschritt. Bei Connect und Compact behält auch Turbo das Feld.
  function mitAnweisung(schritte, connect = false, kleineListe = connect) {
    return schritte.flatMap((s) => {
      const programm = mappeAutomatikprogramm(s, kleineListe);
      if (!istGeraeteschritt(s) || programm === "Waage" || (kleineListe && programm === "Turbo")) return [s];
      const anweisung = [String(s.anweisung || "").trim(), s.messbecher_eingesetzt === false ? "Ohne Messbecher." : ""].filter(Boolean).join(" ");
      if (connect) return [{ titel: s.titel, anweisung }, s];
      if (!anweisung) return [s];
      const kurz = `${s.titel}: ${anweisung}`;
      return kurz.length <= 80 ? [{ ...s, titel: kurz }] : [{ titel: s.titel, anweisung }, s];
    });
  }

  // Legt je Schritt einen Dialog an, füllt ihn und bestätigt ihn. Bricht mit einer Meldung ab, sobald etwas nicht passt,
  // damit nie unbemerkt ein halber Schritt im Rezept landet.
  async function fuelleSchritte(rezept, zeige) {
    const connect = rezept.schema === CONNECT;
    const kleineListe = connect || rezept.schema === COMPACT;
    const schritte = mitAnweisung(rezept.schritte || [], connect, kleineListe);
    if (!schritte.length) return "Keine Schritte im JSON";

    let angelegt = 0;
    for (let i = 0; i < schritte.length; i++) {
      const s = schritte[i];
      zeige(`Schritt ${i + 1}/${schritte.length} …`);
      const addBtn = findeButton("Schritt hinzufügen");
      if (!addBtn) break;
      addBtn.click();

      const programm = mappeAutomatikprogramm(s, kleineListe);
      // Smart und Compact: Dialog am Titelfeld erkennen. Connect: hat keins, also an der Überschrift des Programmschalters.
      const titelEl = connect ? null : await warteAuf(() => document.querySelector('input[placeholder="z. B. Zwiebeln vorbereiten"]'), 3000);
      const connectDialog = connect
        ? await warteAuf(() => [...document.querySelectorAll(".v-dialog")].find((d) => istSichtbar(d) && /Automatikprogramm hinzufügen/i.test(d.innerText)), 3000)
        : null;
      if (!titelEl && !connectDialog) break;
      await sleep(100);

      if (titelEl) setzeWert(titelEl, (s.titel || `Schritt ${i + 1}`).slice(0, 80));
      // Alle späteren Suchen nur im Schritt-Dialog: Die Seite hat einen zweiten (Rückfrage-)Dialog mit eigenem
      // „Hinzufügen“, den die globale Suche sonst trifft
      const schrittDialog = connectDialog || titelEl.closest(".v-dialog") || document;

      const mcPrefix = formatMcEinstellungen(s);
      const ohneTitel = [mcPrefix, s.anweisung].filter(Boolean).join(" ") || s.titel || "";
      const mitTitel = `${s.titel}: ${ohneTitel}`;
      const fullText = (connect && s.titel && ohneTitel !== s.titel && mitTitel.length <= 240 ? mitTitel : ohneTitel).slice(0, 240);
      const schreibeAnweisung = () => {
        const descEl = schrittDialog.querySelector('textarea[placeholder="z. B. Zwiebeln schälen und in feine Ringe schneiden."]');
        if (descEl) setzeWert(descEl, fullText);
      };

      // Echte Cooking-Pilot-Automatik aktivieren, falls der Schritt eine Geräteaktion hat
      const brauchtProgramm = istGeraeteschritt(s);
      // Ohne Programm: reiner Textschritt. Mit Programm erst den Schalter, sonst fragt MC „Anweisung geht verloren“ nach.
      if (!brauchtProgramm) schreibeAnweisung();
      if (brauchtProgramm) {
        const dialog = schrittDialog;
        const cb = [...dialog.querySelectorAll('input[type="checkbox"]')].find((el) => !istConsent(el) && !istEigen(el));
        if (cb && !cb.checked) {
          cb.click();
          cb.dispatchEvent(new Event("change", { bubbles: true }));
          await sleep(180);
          await bestaetigeRueckfrage();
        }
        const progInput = await warteAuf(() => {
          return [...document.querySelectorAll('input[type="text"]')]
            .filter((el) => !istConsent(el) && !istEigen(el) && istSichtbar(el))
            .find((el) => labelText(el).includes("automatikprogramm"));
        }, 2000);
        let progGewaehlt = false;
        if (progInput) {
          const zielProg = programm.toLowerCase();
          const slot = progInput.closest(".v-input__slot") || progInput;

          // Sauberes Öffnen ohne Doppelklick-Race: je Versuch nur eine Öffnungsmethode!
          for (let versuch = 0; versuch < 3 && !progGewaehlt; versuch++) {
            if (versuch === 0) {
              progInput.focus();
              progInput.click();
            } else if (versuch === 1) {
              slot.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
              slot.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
            } else {
              progInput.focus();
              progInput.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", keyCode: 40, which: 40, bubbles: true }));
            }

            const items = (await warteAuf(() => {
              const aktive = [...document.querySelectorAll('.v-menu__content.menuable__content__active .v-list-item, .v-menu__content.menuable__content__active [role="option"]')]
                .filter((el) => !istConsent(el) && istSichtbar(el) && el.innerText.trim().length > 0);
              if (aktive.length > 0) return aktive;
              const alle = [...document.querySelectorAll('.v-menu__content .v-list-item, [role="option"]')]
                .filter((el) => !istConsent(el) && istSichtbar(el) && el.innerText.trim().length > 0);
              return alle.length > 0 ? alle : null;
            }, 700)) || [];

            const match =
              items.find((el) => el.innerText.trim().toLowerCase() === zielProg) ||
              items.find((el) => el.innerText.trim().toLowerCase().includes(zielProg)) ||
              items.find((el) => el.innerText.trim().toLowerCase().includes("manuelles kochen"));

            if (match) {
              match.scrollIntoView({ block: "nearest" });
              match.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
              match.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
              match.click();
              await sleep(320);
              // Vuetify-2 zeigt gewählten Wert teils in .v-select__selection statt in input.value
              const hatRegler = document.querySelectorAll('.v-dialog .v-slider, .v-dialog input[placeholder="0"]').length > 0;
              const selText = slot.innerText?.trim().toLowerCase() || "";
              progGewaehlt = hatRegler || Boolean(progInput.value?.trim()) || selText.includes("kochen") || selText.includes(zielProg);
            } else {
              zeige(`S${i + 1}: Menü-Versuch ${versuch + 1} (${items.length} Einträge)`, true);
              await sleep(220);
            }
          }

          if (progGewaehlt) {
            // Nach Auswahl eines Programms: echte Regler setzen!
            const aktiveBox = connectDialog || titelEl.closest(".v-dialog, .v-card") || document;

            // 0) Waage: Zielgewicht (Vorgabe 5 g) im Feld .parameter-weight-field
            if (programm === "Waage" && Number(s.gewicht_g) > 0) {
              const gewEl = aktiveBox.querySelector(".parameter-weight-field input");
              if (!setzeWert(gewEl, Math.round(Number(s.gewicht_g)))) zeige(`S${i + 1}: Gewichtsfeld nicht gefunden`, true);
            }

            // 1) Dauer: Min. / Sek.
            let dauer = Math.max(0, Math.round(Number(s.dauer_sekunden || 0)));
            // Wie static/core.js: „Fester Teig“ erst ab 1 Minute speicherbar (für ältere Rezepte in der Zwischenablage)
            if (programm === "Fester Teig" && dauer > 0 && dauer < 60) dauer = 60;
            if (dauer > 0) {
              const zeitInputs = [...aktiveBox.querySelectorAll('input[type="number"], input[placeholder="0"]')]
                .filter((el) => !istConsent(el) && istSichtbar(el) && el !== titelEl);
              if (zeitInputs.length >= 2) {
                setzeWert(zeitInputs[0], Math.floor(dauer / 60));
                setzeWert(zeitInputs[1], dauer % 60);
              }
            }

            // 2) Temperatur-Slider (diskreter Index 0..20) ZUERST setzen, kurz warten (Vue begrenzt max. Stufe bei Hitze!), dann Stufe
            const sliders = [...aktiveBox.querySelectorAll(".v-slider")].filter(
              (el) => !istConsent(el) && istSichtbar(el)
            );
            if (sliders.length >= 1 && s.temperatur_c) {
              const tempMax = Number(sliders[0].querySelector('[role="slider"]')?.getAttribute("aria-valuemax") ?? 20);
              const idx = tempZuSliderIndex(s.temperatur_c, tempMax);
              await setzeSliderIndex(sliders[0], idx);
              await sleep(280);
            }
            if (sliders.length >= 2 && s.stufe) {
              const stufeSlider = [...aktiveBox.querySelectorAll(".v-slider")].filter(
                (el) => !istConsent(el) && istSichtbar(el)
              )[1];
              await setzeSliderIndex(stufeSlider, s.stufe);
            }

            // 3) Richtung: LINKSLAUF / RECHTSLAUF
            const dirZiel = s.linkslauf ? "linkslauf" : "rechtslauf";
            const dirBtn = [...aktiveBox.querySelectorAll("button")]
              .filter((b) => !istConsent(b) && istSichtbar(b))
              .find((b) => b.innerText.trim().toLowerCase() === dirZiel);
            if (dirBtn) {
              dirBtn.click();
              await sleep(100);
            }
          } else if (cb && cb.checked) {
            // Sicherheitsnetz: Wenn das Dropdown kein Programm annimmt, Toggle zurück aus → Textschritt bleibt speicherbar!
            cb.click();
            cb.dispatchEvent(new Event("change", { bubbles: true }));
            await sleep(180);
            await bestaetigeRueckfrage();
            schreibeAnweisung();
          }
        }
      }

      // Manche Programme (Waage) behalten das Pflichtfeld „Anweisung“, „Manuelles Kochen“ blendet es aus:
      // ist es noch sichtbar und leer, jetzt füllen
      const restAnweisung = schrittDialog.querySelector('textarea[placeholder="z. B. Zwiebeln schälen und in feine Ringe schneiden."]');
      if (restAnweisung && istSichtbar(restAnweisung) && !restAnweisung.value.trim()) schreibeAnweisung();

      await sleep(160);
      const okImDialog = () =>
        [...schrittDialog.querySelectorAll("button")].find((b) => istSichtbar(b) && b.innerText.trim().toLowerCase() === "hinzufügen");
      let okBtn = okImDialog();
      if (!okBtn || okBtn.disabled) {
        await sleep(300);
        okBtn = okImDialog();
      }
      if (!okBtn || okBtn.disabled) {
        return `Stopp bei Schritt ${i + 1}: Pflichtfeld fehlt (Hinzufügen grau)`;
      }
      okBtn.click();

      const geschlossen = await warteAuf(
        () => (connectDialog ? !istSichtbar(connectDialog) : !document.querySelector('input[placeholder="z. B. Zwiebeln vorbereiten"]')),
        3500
      );
      if (!geschlossen) {
        return `Stopp bei Schritt ${i + 1}: Dialog blieb offen`;
      }
      await sleep(220);
      angelegt++;
    }

    return `${angelegt}/${schritte.length} Schritte inkl. Cooking Pilot`;
  }

  // Rezept kommt aus Zwischenablage, Textfeld oder sessionStorage: immer erst prüfen
  const SPEICHER = "cooki_rezept";
  const CONNECT = "cooki-mc-connect/v1";
  const COMPACT = "cooki-mc-compact/v1";
  const KEIN_REZEPT = "Das ist kein CooKI-Rezept. Kopiere es in CooKI noch einmal.";

  // Kurze Prüfung auf Größe, Format und Listen. Streng geprüft hat schon CooKI selbst (validateRecipe).
  function pruefeRezept(text) {
    if (new TextEncoder().encode(text).length > 300 * 1024) throw new Error("Das Rezept ist zu groß.");
    let r;
    try {
      r = JSON.parse(text);
    } catch {
      throw new Error(KEIN_REZEPT);
    }
    if (r?.schema === "cooki/v1") {
      throw new Error("Dieses Rezept ist nicht für den Monsieur Cuisine Smart, Connect oder Compact. Stell in CooKI dein Gerät um und erstelle es neu.");
    }
    const liste = (l) => Array.isArray(l) && l.length <= 100 && l.every((e) => e && typeof e === "object");
    const passt = r?.schema === "cooki-mc-smart/v1" || r?.schema === "kochki-mc-smart/v1" || r?.schema === CONNECT || r?.schema === COMPACT;
    if (!passt || typeof r.titel !== "string" || !liste(r.zutaten) || !liste(r.schritte)) throw new Error(KEIN_REZEPT);
    return r;
  }

  let gemerkt = null;

  // Schwebende Leiste unten, am PC links
  const bar = document.createElement("div");
  bar.id = "cooki-floating-bar";
  bar.style.cssText =
    "position:fixed;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom, 0px));max-width:420px;z-index:2147483640;font-family:-apple-system,BlinkMacSystemFont,sans-serif;font-size:14px;line-height:1.4;text-align:left";

  // Alles inline, damit die Stile der fremden Seite nicht durchschlagen
  const BASIS = "box-sizing:border-box;margin:0;font-family:inherit;letter-spacing:normal;text-transform:none;";
  const element = (tag, css, text = "") => {
    const e = document.createElement(tag);
    e.style.cssText = BASIS + css;
    e.textContent = text;
    return e;
  };

  const makeBtn = (label, primary = false) => {
    const b = element(
      "button",
      "flex:1 1 auto;min-height:48px;min-width:48px;border:0;border-radius:10px;padding:8px 12px;font-weight:700;font-size:15px;line-height:1.3;white-space:normal;cursor:pointer;" +
        (primary ? "background:#ff6b2c;color:#101820" : "background:#263847;color:#f3f6f8"),
      label
    );
    b.type = "button";
    return b;
  };

  const panel = element(
    "div",
    "display:flex;flex-direction:column;gap:8px;max-height:70vh;overflow:auto;background:#101820;color:#f3f6f8;border:1px solid #ff6b2c;border-radius:14px;padding:10px;box-shadow:0 8px 24px rgba(0,0,0,0.45)"
  );
  const kopfzeile = element("div", "display:flex;gap:8px;align-items:center");
  const marke = element("strong", "color:#ff6b2c;font-size:16px", "CooKI");
  const titel = element("span", "flex:1;min-width:0;overflow-wrap:anywhere;font-size:14px;color:#f3f6f8");
  const btnZu = makeBtn("×");
  btnZu.style.flex = "0 0 48px";
  btnZu.style.fontSize = "22px";
  btnZu.setAttribute("aria-label", "CooKI einklappen");
  kopfzeile.append(marke, titel, btnZu);

  // 16 px Schrift, sonst zoomt iOS beim Antippen
  const feld = element(
    "textarea",
    "display:none;width:100%;height:80px;flex-shrink:0;padding:8px;border:1px solid #6b8296;border-radius:10px;background:#18222c;color:#f3f6f8;font-size:16px"
  );
  feld.placeholder = "Rezept hier einfügen";
  feld.setAttribute("aria-label", "Rezept hier einfügen");

  const msg = element("div", "overflow-wrap:anywhere;font-size:14px;color:#c3ced8");
  msg.setAttribute("role", "status");

  const knoepfe = element("div", "display:flex;flex-wrap:wrap;gap:8px");
  const btnFill = makeBtn("Ausfüllen", true);
  const btnNext = makeBtn("Weiter");
  const btnAnderes = makeBtn("Anderes Rezept");
  knoepfe.append(btnFill, btnNext, btnAnderes);
  panel.append(kopfzeile, feld, msg, knoepfe);

  const btnAuf = makeBtn("CooKI", true);
  btnAuf.dataset.cookiAuf = "";
  btnAuf.style.display = "none";
  btnAuf.style.boxShadow = "0 8px 24px rgba(0,0,0,0.45)";

  bar.append(panel, btnAuf);
  document.body.appendChild(bar);

  const klappe = (zu) => {
    panel.style.display = zu ? "none" : "flex";
    btnAuf.style.display = zu ? "block" : "none";
    bar.style.right = zu ? "auto" : "8px";
  };
  btnZu.onclick = () => klappe(true);
  btnAuf.onclick = () => klappe(false);

  const zeige = (t, err = false) => {
    msg.textContent = t;
    msg.style.color = err ? "#ff8a8a" : "#2ecc71";
  };

  // Rezept über alle vier Seiten behalten; sessionStorage endet mit dem Tab
  const merke = (text) => {
    gemerkt = pruefeRezept(text);
    try {
      sessionStorage.setItem(SPEICHER, text);
    } catch {
      // Speicher gesperrt: dann gilt das Rezept nur bis zum Neuladen
    }
    titel.textContent = gemerkt.titel;
    btnAnderes.style.display = "";
    feld.style.display = "none";
    feld.value = "";
    return gemerkt;
  };

  const vergiss = () => {
    gemerkt = null;
    try {
      sessionStorage.removeItem(SPEICHER);
    } catch {
      // siehe merke()
    }
    titel.textContent = "";
    btnAnderes.style.display = "none";
  };

  btnAnderes.style.display = "none";
  try {
    const alt = sessionStorage.getItem(SPEICHER);
    if (alt) merke(alt);
  } catch {
    vergiss();
  }

  // Gemerktes Rezept gilt, bis „Anderes Rezept“ gedrückt wird
  async function holeRezept() {
    if (gemerkt) return gemerkt;
    let fehler = "Ich komme nicht an deine Zwischenablage. Füge das Rezept unten ein.";
    try {
      const text = feld.value.trim() || (await navigator.clipboard.readText());
      return merke(text.trim());
    } catch (e) {
      // Eigene Meldungen sind schlichte Errors, alles andere kommt von der Zwischenablage
      if (e.constructor === Error) fehler = `${e.message} Du kannst es auch unten einfügen.`;
    }
    feld.style.display = "block";
    zeige(fehler, true);
    return null;
  }

  feld.oninput = () => {
    if (!feld.value.trim()) return;
    try {
      merke(feld.value.trim());
      zeige("Rezept erkannt. Tippe auf „Ausfüllen“.");
    } catch (e) {
      zeige(e.message, true);
    }
  };

  btnAnderes.onclick = () => {
    vergiss();
    feld.style.display = "block";
    zeige("Kopiere das neue Rezept in CooKI und tippe auf „Ausfüllen“, oder füge es unten ein.");
  };

  const sperre = (an) => {
    for (const b of [btnFill, btnNext, btnAnderes]) {
      b.disabled = an;
      b.style.opacity = an ? "0.6" : "1";
    }
    btnFill.textContent = an ? "Fülle aus …" : "Ausfüllen";
  };

  btnFill.onclick = async () => {
    sperre(true);
    try {
      const rezept = await holeRezept();
      if (!rezept) return;
      // Die Seite nennt ihr Gerät auf einem Knopf oben. Smart-Werte passen nicht zum Connect und umgekehrt.
      const seitengeraet = alleButtons().map((b) => /^mc\s+(smart|connect|compact)$/i.exec(b.innerText.trim())?.[1].toLowerCase()).find(Boolean);
      const rezeptgeraet = { [CONNECT]: "connect", [COMPACT]: "compact" }[rezept.schema] ?? "smart";
      const name = (g) => g[0].toUpperCase() + g.slice(1);
      if (seitengeraet && seitengeraet !== rezeptgeraet) {
        return zeige(`Dein Rezept ist für den ${name(rezeptgeraet)}, diese Seite für den ${name(seitengeraet)}. Öffne Monsieur Cuisine über den Knopf in CooKI.`, true);
      }
      zeige("Ich fülle die Seite aus …");
      const nums0 = sichtbareInputs().filter((el) => el.type === "number" && el.placeholder === "0");

      let res;
      if (findeButton("Schritt hinzufügen")) {
        res = await fuelleSchritte(rezept, zeige);
      } else if (findeButton("Neue Gruppe erstellen")) {
        res = await fuelleZutaten(rezept, zeige);
      } else if (nums0.length >= 4) {
        res = fuelleZeit(rezept);
      } else {
        res = await fuelleRezeptdetails(rezept);
      }
      // Meldungen der Füll-Funktionen für Menschen glätten
      res = res.replace(/(, )?Nährwerte-leer-im-JSON/, "").replace("im JSON", "im Rezept");
      zeige(res, /^(Keine|Stopp|Zeit-Felder|0\/)/.test(res));
    } catch (e) {
      console.warn("CooKI", e);
      zeige("Das hat nicht geklappt. Lade die Seite neu und versuch es noch einmal.", true);
    } finally {
      sperre(false);
    }
  };

  btnNext.onclick = () => {
    const weiter = findeButton("Weiter");
    if (!weiter) return zeige("Hier gibt es keinen „Weiter“-Knopf.", true);
    weiter.click();
    zeige("Weiter geklickt");
  };

  // Werkzeug für Entwickler: Umschalt-Klick auf „CooKI“ kopiert die Feldliste der Seite
  marke.onclick = async (ereignis) => {
    if (!ereignis.shiftKey) return;
    const list = [...document.querySelectorAll("input, textarea, select, button, [contenteditable='true']")]
      .filter((el) => !istConsent(el) && istSichtbar(el) && !istEigen(el))
      .map((el) => {
        const label = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
        const iconEl = el.querySelector("i, svg");
        return {
          tag: el.tagName,
          type: el.type || "",
          ph: el.placeholder || "",
          label: label?.innerText?.trim() || "",
          aria: el.getAttribute("aria-label") || "",
          icon: iconEl ? (iconEl.className?.toString() || iconEl.tagName).slice(0, 60) : "",
          text: el.tagName === "BUTTON" ? el.innerText.trim().slice(0, 40) : "",
        };
      });
    try {
      await navigator.clipboard.writeText(JSON.stringify(list, null, 2));
      zeige(`${list.length} Felder kopiert`);
    } catch (e) {
      zeige(e.message || "Kopieren fehlgeschlagen", true);
    }
  };
})();
