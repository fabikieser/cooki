/**
 * Macht aus CHANGELOG.md die Datei neuigkeiten.json (Aufruf in bauen.sh, Ausgabe nach stdout).
 * Die Projektseite kieserit.io/projekte/cooki/ zeigt sie als „Was ist neu“, so muss dort niemand Versionen nachtragen.
 */
import { readFileSync } from "node:fs";

/** Überschrift für die zugeklappte Zeile: Anfang des ersten Punkts bis zur ersten Pause */
const titel = (punkt) => punkt.split(/(?<=^.{15,})(?: \(|: |, |\. |\.$)/)[0];

export function neuigkeiten(changelog) {
  return changelog.split(/^## /m).slice(1).flatMap((abschnitt) => {
    const kopf = abschnitt.match(/^\[(\d+\.\d+\.\d+)\] – (\d{4}-\d{2}-\d{2})/);
    if (!kopf) return []; // „Unveröffentlicht“
    const punkte = [...abschnitt.matchAll(/^- (.+)$/gm)].map((m) => m[1].trim());
    return punkte.length ? [{ version: kopf[1], datum: kopf[2], titel: titel(punkte[0]), punkte }] : [];
  });
}

if (process.argv[1] === import.meta.filename) {
  const liste = neuigkeiten(readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8"));
  if (!liste.length) throw new Error("CHANGELOG.md enthält keine lesbare Version");
  process.stdout.write(JSON.stringify({ neuigkeiten: liste }));
}
