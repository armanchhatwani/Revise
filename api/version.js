"use strict";
/* Public release metadata used by the bundled native apps for their in-app
   "update available" checks. Keep this in sync with the latest published
   download filenames in downloads/ whenever a new app version ships. */
const applyCors = require("./cors.js");

const RELEASE = {
  ok: true,
  version: "1.14.4",
  released: "2027-01-01",
  notes: "In-app Linux window controls, update checks in all apps and more reliable notification sounds.",
  downloads: {
    android: "downloads/ReviseDesk-1.14.4.apk",
    windows: "downloads/ReviseDesk-1.14.4-windows.exe",
    linux: "downloads/revise-desk_1.14.4_amd64.deb"
  }
};

module.exports = async function handler(req, res) {
  if (applyCors(req, res)) return;
  const method = String(req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    res.statusCode = 405;
    if (typeof res.status === "function") res.status(405);
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("Method not allowed");
    return;
  }
  res.statusCode = 200;
  if (typeof res.status === "function") res.status(200);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  const body = JSON.stringify(RELEASE);
  if (method === "HEAD") {
    res.setHeader("Content-Length", String(Buffer.byteLength(body)));
    res.end();
    return;
  }
  res.end(body);
};
