/* Padhai Desk service worker: network first, falls back to cache so the app opens offline. Never touches /api. */
/* Paths are relative so the same file works at a domain root (Render, Vercel)
   and in a subfolder (GitHub Pages project sites such as /padhai-desk/). */
const CACHE = "padhai-v13";
const SHELL = ["./", "./index.html", "./styles.css", "./app.js", "./bank.js", "./chat.js", "./facts1.js", "./facts2.js", "./facts3.js", "./tutor-kb.js", "./tutor-concepts.js", "./tutor-extra.js", "./tutor.js", "./manifest.webmanifest", "./icon.svg"];
const SHELL_REQUESTS = SHELL.map(p => new Request(new URL(p, self.location).href, { cache: "reload" }));
const OFFLINE = new URL("./index.html", self.location).href;
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL_REQUESTS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  e.respondWith(
    fetch(e.request, { cache: "no-store" }).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request).then(m => m || caches.match(OFFLINE)))
  );
});
