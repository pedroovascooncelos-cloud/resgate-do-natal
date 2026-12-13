// Rede primeiro (correções do roteiro chegam na hora); sem internet, usa a cópia salva.
const CACHE = "ensaio-v4";
const FILES = ["./", "index.html", "styles.css", "data.js", "core.js", "app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "logo.png"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }) // confere no servidor, não usa o cache do navegador
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
