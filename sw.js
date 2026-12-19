/* Revise Desk service worker: network first, falls back to cache so the app opens offline. Never touches /api. */
/* Paths are relative so the same file works at a domain root (Render, Vercel)
   and in a subfolder (GitHub Pages project sites such as /revise-desk/). */
const CACHE = "revise-v25";
const SHELL = ["./", "./index.html", "./styles.css", "./app.js", "./bank.js", "./chat.js", "./facts1.js", "./facts2.js", "./facts3.js", "./tutor-kb.js", "./tutor-concepts.js", "./tutor-extra.js", "./tutor-math.js", "./tutor.js", "./manifest.webmanifest", "./icon.svg", "./alert.wav"];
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

/* ---------- notifications and web push ---------- */
function notificationData(data) {
  const d = data || {};
  const room = d.room ? encodeURIComponent(String(d.room)) : "";
  return {
    url: new URL((room ? "?room=" + room : "") + "#chat", self.registration.scope).href,
    room: d.room || "",
    call: !!d.call,
    tag: d.tag || ""
  };
}
async function showPush(payload) {
  const data = payload || {};
  const meta = notificationData(data);
  const options = {
    body: String(data.body || ""),
    icon: new URL("./icon-192.png", self.registration.scope).href,
    badge: new URL("./icon-192.png", self.registration.scope).href,
    tag: String(data.tag || meta.tag || "revise-message"),
    renotify: true,
    data: meta,
    vibrate: data.call ? [600, 200, 600, 200, 600] : [180, 80, 180],
    sound: new URL("./alert.wav", self.registration.scope).href,
    requireInteraction: !!data.call || !!data.requireInteraction,
    silent: false
  };
  try {
    return await self.registration.showNotification(String(data.title || "Revise Desk"), options);
  } catch (err) {
    /* Some older browsers reject unknown options such as vibrate. Retry with
       the minimum needed so a closed-app message still surfaces. */
    return self.registration.showNotification(String(data.title || "Revise Desk"), {
      body: options.body, icon: options.icon, badge: options.badge,
      tag: options.tag, data: options.data, requireInteraction: options.requireInteraction
    });
  }
}
self.addEventListener("push", e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { data = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil((async () => {
    let windows = [];
    try { windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true }); } catch (err) {}
    /* Let every open tab refresh immediately. Do not skip the system
       notification when a tab happens to be visible: a second tab, another
       account or a side-by-side window would silence the alert completely. */
    for (const client of windows) {
      try { client.postMessage({ type: "neo-push", payload: data });
        try { client.postMessage({ type: "revise-push", payload: data }); } catch (err) {} } catch (err) {}
    }
    await showPush(data);
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const data = e.notification.data || {};
  let target = data.room ? "?room=" + encodeURIComponent(data.room) + "#chat" : (data.url || "#chat");
  try { target = new URL(target, self.registration.scope).href; } catch (err) { target = new URL("#chat", self.registration.scope).href; }
  e.waitUntil((async () => {
    let windows = [];
    try { windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true }); } catch (err) {}
    for (const client of windows) {
      try {
        if (client.url.startsWith(self.registration.scope)) {
          await client.focus();
          try { client.postMessage({ type: "neo-open-room", room: data.room || "", call: !!data.call });
          try { client.postMessage({ type: "revise-open-room", room: data.room || "", call: !!data.call }); } catch (err) {} } catch (err) {}
          return;
        }
      } catch (err) {}
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
