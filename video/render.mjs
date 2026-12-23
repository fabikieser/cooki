// Rendert die Videos (FILM=lesezeichen oder ablauf): Szenenlänge = Sprecher + Pause, jedes Bild aus szene.html, vier Seiten parallel.
// Aufruf: PLAYWRIGHT=…/index.mjs TON=<Ordner mit cooki-lz-N.wav bzw. cooki-ab-N.wav> node video/render.mjs <ausgabe.mp4> [--probe]
// FILM=ablauf braucht vorher ablauf-fotos.mjs und schreibt neben das Video Untertitel (.vtt)
// SOCIAL=1: Fassung für Reels und Stories mit Rand für die Knöpfe der Apps
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const dir = new URL("./", import.meta.url), ziel = process.argv[2], FPS = 25, PAUSE = 0.8;
const [drehbuch, stimme] = process.env.FILM === "ablauf" ? ["drehbuch-ablauf.json", "cooki-ab"] : ["drehbuch.json", "cooki-lz"];
const ton = (s) => join(process.env.TON, `${stimme}-${s.nr}.wav`);
const dauer = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]));
const szenen = JSON.parse(readFileSync(new URL(drehbuch, dir), "utf8"));
let t = 0;
for (const s of szenen) { s.start = t; t += Math.round((dauer(ton(s)) + PAUSE) * FPS) / FPS; s.ende = t; }
const tmp = mkdtempSync(join(tmpdir(), "cooki-video-"));
const browser = await chromium.launch();
const seite = async () => {
  const p = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  p.on("pageerror", (e) => { throw e; });
  await p.goto(new URL(process.env.SOCIAL ? "szene.html?social" : "szene.html", dir).href);
  await p.evaluate((s) => window.init(s), szenen);
  return p;
};
const bild = async (p, sek, path) => {
  await p.evaluate(async (x) => { window.zeichne(x); await Promise.all([...document.images].map((i) => i.decode())); }, sek);
  await p.screenshot({ path, type: "jpeg", quality: 92 });
};
if (process.argv.includes("--probe")) {
  const p = await seite();
  let n = 0;
  for (const s of szenen) for (const x of s.teil ? [0.3, 0.6, 0.9] : [0.5]) await bild(p, s.start + (s.ende - s.start - 0.35) * x, `${ziel}-${String(n++).padStart(2, "0")}.jpg`);
} else {
  const anzahl = Math.round(t * FPS);
  await Promise.all([0, 1, 2, 3].map(async (w) => {
    const p = await seite();
    for (let i = w; i < anzahl; i += 4) await bild(p, i / FPS, join(tmp, `${String(i).padStart(5, "0")}.jpg`));
  }));
  const filter = szenen.map((s, i) => `[${i + 1}:a]aresample=48000,apad=whole_dur=${(s.ende - s.start).toFixed(3)}[a${i}]`).join(";") + ";" + szenen.map((_, i) => `[a${i}]`).join("") + `concat=n=${szenen.length}:v=0:a=1,loudnorm=I=-16:TP=-1.5[ton]`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(tmp, "%05d.jpg"), ...szenen.flatMap((s) => ["-i", ton(s)]), "-filter_complex", filter, "-map", "0:v", "-map", "[ton]",
    "-c:v", "libx264", "-crf", "24", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-ar", "48000", "-movflags", "+faststart", "-shortest", ziel]);
  if (szenen[0].text) {
    const zeit = (x) => new Date(Math.round(x * 1000)).toISOString().slice(11, 23);
    writeFileSync(ziel.replace(/\.mp4$/, ".vtt"), "WEBVTT\n\n" + szenen.map((s, i) => `${i + 1}\n${zeit(s.start)} --> ${zeit(s.ende - PAUSE / 2)}\n${s.text}\n`).join("\n"));
  }
}
await browser.close();
rmSync(tmp, { recursive: true });
console.log(`${t.toFixed(1)} s`);
