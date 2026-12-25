"use strict";
/* Uploads chat attachments.
   Primary storage is Vercel Blob (BLOB_READ_WRITE_TOKEN, created automatically
   when a Blob store is connected to the project). When no Blob store is
   connected, small files are kept in chat storage (Firestore) and served by
   /api/file, so photos, voice notes and files work with the same chat setup.
   Files are sent as JSON base64 so the function works without a multipart
   parser. Keep the limit below Vercel's 4.5 MB request body cap. */
const crypto = require("crypto");
const STORE = require("./store.js");
const CHAT = require("./chat.js");
const CORS = require("./cors.js");

const MAX = 3 * 1024 * 1024;
const FILE_TTL = 30 * 86400;
const ALLOWED = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "video/mp4", "video/webm", "video/quicktime",
  "audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-m4a",
  "application/pdf", "text/plain", "text/csv", "application/zip",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation"
]);
const EXT = {
  pdf: "application/pdf", txt: "text/plain", csv: "text/csv", zip: "application/zip",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
  m4a: "audio/mp4", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg"
};

const fail = (res, code, error) => res.status(code).json({ error });
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN || "";
const ready = () => !!blobToken() || CHAT.configured();

function mimeFor(name, type) {
  const base = String(type || "").toLowerCase().split(";")[0].trim();
  if (ALLOWED.has(base)) return base;
  const ext = (String(name).match(/\.([a-z0-9]{1,8})$/i) || [])[1];
  return (ext && EXT[ext.toLowerCase()]) || "";
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (CORS(req, res)) return;
  if (req.method === "GET") return res.status(200).json({ ok: ready() });
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return fail(res, 405, "bad_request"); }
  if (!ready()) return fail(res, 503, "upload_not_configured");

  const auth = String(req.headers.authorization || "");
  let me;
  try {
    const session = await CHAT.authenticate(auth.startsWith("Bearer ") ? auth.slice(7) : "");
    if (session.error) return fail(res, session.status || 401, session.error);
    me = session.name;
  } catch (e) {
    return fail(res, 502, "upstream_error");
  }

  let b = req.body;
  if (typeof b === "string") b = parse(b);
  if (!b || typeof b !== "object") return fail(res, 400, "bad_request");

  try {
    if (await STORE.limit("rl:upload:" + me, 60, 3600)) return fail(res, 429, "rate_limited");
  } catch (e) {
    return fail(res, 503, "not_configured");
  }

  const name = String(b.name || "file").slice(-90);
  const type = mimeFor(name, b.type);
  if (!type) return fail(res, 400, "bad_file");

  const data = String(b.data || "").replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (!data || data.length > Math.ceil(MAX * 4 / 3) + 16) return fail(res, 400, "file_too_large");
  let buf;
  try { buf = Buffer.from(data, "base64"); } catch (e) { return fail(res, 400, "bad_file"); }
  if (!buf.length) return fail(res, 400, "bad_file");
  if (buf.length > MAX) return fail(res, 400, "file_too_large");

  const safe = name.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").replace(/^[._]+/, "").slice(0, 70) || "file";

  if (!blobToken()) {
    try {
      const id = crypto.randomBytes(16).toString("hex");
      const rec = { name, type, size: buf.length, data: buf.toString("base64"), ts: Date.now() };
      await STORE.putFile(id, rec, b.persist === true ? 180 * 86400 : FILE_TTL);
      return res.status(200).json({ url: "/api/file?id=" + id, name, size: buf.length, type });
    } catch (e) {
      return fail(res, 502, "upload_failed");
    }
  }

  const pathname = "chat/" + me + "/" + Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex") + "-" + safe;

  try {
    const { put } = require("@vercel/blob");
    const blob = await put(pathname, buf, {
      access: "public",
      contentType: type,
      token: blobToken(),
      addRandomSuffix: true
    });
    return res.status(200).json({ url: blob.url, name, size: buf.length, type });
  } catch (e) {
    return fail(res, 502, "upload_failed");
  }
};
