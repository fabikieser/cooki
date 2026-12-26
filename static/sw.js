/** Offline-Modus: zuerst Netz, sonst Cache. Wird als /sw.js ausgeliefert, scripts/bauen.sh setzt die Version. */
const VERSION = "__VERSION__";
const CACHE = `cooki-${VERSION}`;
const DATEIEN = [
  "/", "/app.html", "/datenschutz.html", "/erweiterung.html",
  ...["style.css", "app.js", "core.js", "erweiterung.js", "vendor/qrcode.mjs", "manifest.webmanifest", "app.webmanifest",
    "cooki-logo-512.jpg", "icon-192.png", "icon-512.png", "apple-touch-icon.png"].map((d) => `/static/${d}`),
];

self.addEventListener("install", (e) => {
  // "reload" umgeht den HTTP-Cache, sonst landet unter der neuen Version ein alter Stand
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((namen) => Promise.all(namen.filter((n) => n.startsWith("cooki-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Nur App-Dateien: Fremdes, Ausfüllhilfe und Zip laufen immer am Cache vorbei
  if (e.request.method !== "GET" || url.origin !== location.origin || !DATEIEN.includes(url.pathname)) return;
  e.respondWith(
    fetch(e.request).then(
      (antwort) => {
        if (antwort.ok) {
          const kopie = antwort.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(url.pathname, kopie)));
        }
        return antwort;
      },
      async () => (await caches.match(url.pathname)) ?? Response.error(),
    ),
  );
});
