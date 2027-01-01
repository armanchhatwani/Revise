"use strict";
/* Zero-dependency Node server for Render (or any Node host).
   Serves the static app and reuses the Vercel-style handlers in /api. */
const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

/* Read a local .env for convenience. Render/Vercel set real environment variables. */
try {
  const file = path.join(__dirname, ".env");
  if (fs.existsSync(file)) {
    for (let line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      line = line.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || process.env[key] != null) continue;
      let value = line.slice(eq + 1).trim();
      if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
      process.env[key] = value;
    }
  }
} catch (e) {}

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const AI = require("./api/ai.js");
const CHAT = require("./api/chat.js");
const UPLOAD = require("./api/upload.js");
const FILE = require("./api/file.js");
const VERSION = require("./api/version.js");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".wav": "audio/wav"
};
/* Only these files are public. Server code, config and API handlers stay private. */
const PUBLIC = new Set([
  "index.html", "styles.css", "native.css", "app.js", "bank.js", "chat.js", "native.js",
  "native-auth.html", "native-auth.js", "about.html", "download.html",
  "facts1.js", "facts2.js", "facts3.js", "tutor-kb.js", "tutor-concepts.js",
  "tutor-extra.js", "tutor-math.js", "tutor.js", "sw.js", "manifest.webmanifest",
  "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "alert.wav",
  "privacy.html", "terms.html"
]);
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://*.public.blob.vercel-storage.com; media-src 'self' blob: https://*.public.blob.vercel-storage.com; connect-src 'self' https://accounts.google.com https://revisedesk.vercel.app; manifest-src 'self'; worker-src 'self'; frame-src https://accounts.google.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", c => {
      size += c.length;
      if (size > 6 * 1024 * 1024) { reject(new Error("too_large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
function enhance(res) {
  res.status = code => { res.statusCode = code; return res; };
  res.json = obj => {
    if (!res.headersSent) res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(obj));
    return res;
  };
  return res;
}
function fail(res, code, text) {
  if (res.headersSent) { try { res.end(); } catch (e) {} return; }
  res.statusCode = code;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end(text);
}
async function api(req, res, handler) {
  enhance(res);
  if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") {
    const raw = await readBody(req);
    if (raw) { try { req.body = JSON.parse(raw); } catch (e) { req.body = null; } }
  }
  if (!req.headers["x-forwarded-for"]) {
    req.headers["x-forwarded-for"] = String(req.socket.remoteAddress || "").replace(/^::ffff:/, "");
  }
  await handler(req, res);
}
function staticFile(req, res, pathname) {
  let rel = pathname === "/" ? "/index.html" : pathname;
  try { rel = decodeURIComponent(rel); } catch (e) { return fail(res, 400, "Bad request"); }
  if (rel.includes("\0")) return fail(res, 400, "Bad request");
  const full = path.normalize(path.join(ROOT, rel));
  if (!full.startsWith(ROOT + path.sep)) return fail(res, 403, "Forbidden");
  const relative = path.relative(ROOT, full).split(path.sep).join("/");
  if (!PUBLIC.has(relative)) return fail(res, 404, "Not found");
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return fail(res, 404, "Not found");
    const ext = path.extname(full).toLowerCase();
    res.statusCode = 200;
    for (const k in SECURITY) res.setHeader(k, SECURITY[k]);
    res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
    if (ext === ".html" || relative === "sw.js") res.setHeader("Cache-Control", "no-cache");
    else res.setHeader("Cache-Control", "public, max-age=3600");
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(full).on("error", () => fail(res, 500, "Server error")).pipe(res);
  });
}
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://" + (req.headers.host || "localhost"));
    const pathname = u.pathname;
    if (pathname === "/api/ai" || pathname === "/api/ai/") return await api(req, res, AI);
    if (pathname === "/api/chat" || pathname === "/api/chat/") return await api(req, res, CHAT);
    if (pathname === "/api/upload" || pathname === "/api/upload/") return await api(req, res, UPLOAD);
    if (pathname === "/api/file" || pathname === "/api/file/") return await api(req, res, FILE);
    if (pathname === "/api/version" || pathname === "/api/version/") return await api(req, res, VERSION);
    if (pathname.startsWith("/api/")) return fail(res, 404, "Not found");
    if (req.method !== "GET" && req.method !== "HEAD") return fail(res, 405, "Method not allowed");
    Promise.resolve(staticFile(req, res, pathname));
  } catch (e) {
    fail(res, 500, "Server error");
  }
});
server.listen(PORT, () => {
  console.log("Revise Desk running on http://localhost:" + PORT);
});
