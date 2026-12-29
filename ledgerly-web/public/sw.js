/* Deliberately cache only immutable, public offline shell resources.
 * No credentials, financial responses, authenticated HTML, API or OAuth caching. */
const CACHE = "khataflow-public-offline-v1";
const SHELL = [
  "/offline.html",
  "/offline.css",
  "/offline.js",
  "/logo.png",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest",
];
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const path of SHELL) {
        const response = await fetch(path, {
          credentials: "omit",
          cache: "reload",
          redirect: "error",
        });
        if (!response.ok || response.type !== "basic") throw new Error("Offline shell unavailable");
        await cache.put(path, response);
      }
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("khataflow-public-offline-") && name !== CACHE)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (
    req.mode === "navigate" &&
    url.pathname !== "/api" &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/auth") &&
    !url.pathname.startsWith("/neon-review") &&
    !url.pathname.startsWith("/ledger-share") &&
    (!url.search || url.search === "?create=true")
  ) {
    event.respondWith(
      fetch(req).catch(async () => (await caches.open(CACHE)).match("/offline.html")),
    );
  } else if (SHELL.includes(url.pathname) && !url.search) {
    event.respondWith(
      (async () => (await (await caches.open(CACHE)).match(url.pathname)) || fetch(req))(),
    );
  }
});
