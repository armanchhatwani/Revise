"use strict";
/* Serves attachments that /api/upload kept in Upstash Redis because no Vercel
   Blob store is connected. URLs contain a random 128-bit id and are public,
   like the Blob URLs they replace. */
const CHAT = require("./chat.js");

const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const notFound = res => { res.status(404).json({ error: "not_found" }); };

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({ error: "bad_request" });
  }
  const id = new URL(req.url, "http://localhost").searchParams.get("id") || "";
  if (!/^[a-f0-9]{32}$/.test(id)) return notFound(res);

  let rec = null;
  try { rec = parse(await CHAT.r1("GET", "file:" + id)); } catch (e) { return res.status(503).json({ error: "not_configured" }); }
  if (!rec || !rec.data) return notFound(res);

  let buf;
  try { buf = Buffer.from(String(rec.data), "base64"); } catch (e) { return notFound(res); }
  if (!buf.length) return notFound(res);

  const type = String(rec.type || "").replace(/[^\w.+\/-]/g, "") || "application/octet-stream";
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Length", buf.length);
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "HEAD") return res.end();
  return res.end(buf);
};
