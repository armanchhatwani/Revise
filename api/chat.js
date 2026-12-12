"use strict";
/* Padhai Desk chat: direct messages and group chats.
   Storage is Upstash Redis over its REST API (free tier, one click in the Vercel Marketplace).
   Environment variables:
     UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN   (or KV_REST_API_URL + KV_REST_API_TOKEN)
     CHAT_SECRET   a long random string, used to sign login tokens
   The browser polls this function every few seconds; no websocket server is needed. */
const crypto = require("crypto");
const { promisify } = require("util");
const scrypt = promisify(crypto.scrypt);

const base = () => (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").replace(/\/$/, "");
const rtok = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
const secret = () => process.env.CHAT_SECRET || "";
const configured = () => !!(base() && rtok() && secret().length >= 16);

async function rx(cmds) {
  const r = await fetch(base() + "/pipeline", { method: "POST", headers: { Authorization: "Bearer " + rtok(), "Content-Type": "application/json" }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error("redis " + r.status);
  return (await r.json()).map(x => { if (x.error) throw new Error(x.error); return x.result; });
}
const r1 = async (...c) => (await rx([c]))[0];

/* ---------- tokens and passwords ---------- */
const hmac = p => crypto.createHmac("sha256", secret()).update(p).digest();
function sign(name) {
  const p = Buffer.from(JSON.stringify({ n: name, e: Date.now() + 30 * 864e5 })).toString("base64url");
  return p + "." + hmac(p).toString("base64url");
}
function verify(t) {
  if (typeof t !== "string") return null;
  const [p, s] = t.split(".");
  if (!p || !s) return null;
  const want = hmac(p), got = Buffer.from(s, "base64url");
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try { const o = JSON.parse(Buffer.from(p, "base64url").toString()); return o.e > Date.now() ? o.n : null; } catch (e) { return null; }
}
async function hashPw(pw, salt) { return (await scrypt(pw, salt, 32)).toString("hex"); }
async function limit(key, max, secs) {
  const n = await r1("INCR", key);
  if (n === 1) await r1("EXPIRE", key, secs);
  return n > max;
}

/* ---------- helpers ---------- */
const NAME = /^[a-z0-9_]{3,20}$/;
const clip = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
const fail = (res, code, error) => res.status(code).json({ error });
const rid = () => crypto.randomBytes(5).toString("hex");
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const code6 = () => Array.from(crypto.randomBytes(6), b => CODE_CHARS[b % CODE_CHARS.length]).join("");
const dmId = (a, b) => "d_" + [a, b].sort().join("~");
const otherOf = (id, me) => id.slice(2).split("~").find(x => x !== me) || me;
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const MAX_ROOMS = 60, MAX_MEMBERS = 50, KEEP = 300;
const KINDS = new Set(["text", "image", "video", "audio", "file"]);
const KIND_LABEL = { image: "📷 Photo", video: "🎬 Video", audio: "🎤 Voice message", file: "📎 File" };
const BLOB_HOST = ".public.blob.vercel-storage.com";
const MAX_ATTACH = 8 * 1024 * 1024;
const SIGNS = new Set(["offer", "answer", "ice", "decline", "hangup"]);
const FILE_URL = /^\/api\/file\?id=[a-f0-9]{32}$/;

function isBlob(u) {
  try {
    const x = new URL(String(u));
    return x.protocol === "https:" && x.hostname.endsWith(BLOB_HOST) && x.pathname.startsWith("/chat/");
  } catch (e) { return false; }
}
const isFile = u => FILE_URL.test(String(u));
const safeAvatar = u => isBlob(u) || isFile(u) ? String(u) : "";
function publicProfile(u) {
  if (!u || typeof u !== "object") return null;
  return {
    name: u.name,
    display: clip(u.display, 40) || u.name,
    bio: clip(u.bio, 160),
    avatar: safeAvatar(u.avatar)
  };
}
function previewOf(m) {
  if (!m) return "";
  if (m.deleted) return "Message deleted";
  if (m.kind && m.kind !== "text") return (KIND_LABEL[m.kind] || "📎 File") + (m.t ? ": " + m.t : "");
  return String(m.t || "");
}

async function isMember(room, me) {
  if (typeof room !== "string" || !/^[dg]_[a-z0-9_~]{3,60}$/.test(room)) return false;
  return (await r1("SISMEMBER", "room:" + room + ":members", me)) === 1;
}

/* Edit/delete events let every open chat update a message without downloading
   the whole history again. The 200-event history is enough for live clients. */
async function addEvent(room, event) {
  const id = await r1("INCR", "room:" + room + ":ev");
  event.id = id;
  await rx([["RPUSH", "room:" + room + ":events", JSON.stringify(event)], ["LTRIM", "room:" + room + ":events", -200, -1]]);
  return id;
}

function cleanText(v) {
  return String(v == null ? "" : v).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1000);
}

async function findMessage(room, s) {
  const key = "room:" + room + ":msgs";
  const raw = (await r1("LRANGE", key, 0, -1)) || [];
  for (let i = 0; i < raw.length; i++) {
    const m = parse(raw[i]);
    if (m && m.s === s) return { key, idx: i, msg: m };
  }
  return null;
}

/* ---------- actions ---------- */
const A = {};

A.register = async (b, me, res, ip) => {
  const name = clip(b.name, 20).toLowerCase(), pw = String(b.password || "");
  if (!NAME.test(name)) return fail(res, 400, "bad_name");
  if (pw.length < 6 || pw.length > 100) return fail(res, 400, "bad_password");
  if (await limit("rl:reg:" + ip, 10, 3600)) return fail(res, 429, "rate_limited");
  const salt = crypto.randomBytes(16).toString("hex");
  const user = { name, display: name, bio: "", avatar: "", salt, hash: await hashPw(pw, salt), ts: Date.now() };
  const rec = JSON.stringify(user);
  if ((await r1("SET", "user:" + name, rec, "NX")) !== "OK") return fail(res, 409, "name_taken");
  return res.status(200).json({ token: sign(name), name, profile: publicProfile(user) });
};

A.login = async (b, me, res, ip) => {
  const name = clip(b.name, 20).toLowerCase(), pw = String(b.password || "");
  if (!NAME.test(name) || !pw) return fail(res, 400, "bad_login");
  if (await limit("rl:login:" + name, 10, 600) || await limit("rl:loginip:" + ip, 40, 600)) return fail(res, 429, "rate_limited");
  const u = parse(await r1("GET", "user:" + name));
  if (!u) return fail(res, 401, "bad_login");
  const a = Buffer.from(await hashPw(pw, u.salt)), c = Buffer.from(u.hash);
  if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) return fail(res, 401, "bad_login");
  return res.status(200).json({ token: sign(name), name, profile: publicProfile(u) });
};

A.me = async (b, me, res) => {
  const u = parse(await r1("GET", "user:" + me));
  if (!u) return fail(res, 404, "no_user");
  return res.status(200).json({ profile: publicProfile(u) });
};

A.profile = async (b, me, res) => {
  const name = b.name ? clip(b.name, 20).toLowerCase() : me;
  if (!NAME.test(name)) return fail(res, 400, "bad_name");
  const u = parse(await r1("GET", "user:" + name));
  if (!u) return fail(res, 404, "no_user");
  return res.status(200).json({ profile: publicProfile(u) });
};

A.saveProfile = async (b, me, res) => {
  if (await limit("rl:profile:" + me, 20, 3600)) return fail(res, 429, "rate_limited");
  const u = parse(await r1("GET", "user:" + me));
  if (!u) return fail(res, 404, "no_user");
  const display = clip(b.display, 40);
  const bio = clip(b.bio, 160);
  const avatar = b.avatar == null || b.avatar === "" ? "" : safeAvatar(b.avatar);
  if (b.avatar && !avatar) return fail(res, 400, "bad_avatar");
  const next = Object.assign({}, u, { display, bio, avatar, updatedAt: Date.now() });
  await r1("SET", "user:" + me, JSON.stringify(next));
  return res.status(200).json({ profile: publicProfile(next) });
};

A.rooms = async (b, me, res) => {
  const ids = (await r1("SMEMBERS", "user:" + me + ":rooms")) || [];
  if (!ids.length) return res.status(200).json({ rooms: [] });
  const cmds = [];
  for (const id of ids) {
    cmds.push(["GET", "room:" + id + ":meta"], ["GET", "room:" + id + ":seq"], ["LRANGE", "room:" + id + ":msgs", -1, -1], ["SCARD", "room:" + id + ":members"]);
    if (id[0] === "d") cmds.push(["GET", "user:" + otherOf(id, me)]);
  }
  const out = await rx(cmds), rooms = [];
  let at = 0;
  for (const id of ids) {
    const meta = parse(out[at++]) || {}, seq = Number(out[at++]) || 0, last = parse((out[at++] || [])[0]), members = Number(out[at++]) || 0;
    const peer = id[0] === "d" ? publicProfile(parse(out[at++])) : null;
    rooms.push({
      id, type: id[0] === "d" ? "dm" : "group", name: id[0] === "d" ? otherOf(id, me) : (meta.name || "Group"),
      display: peer ? peer.display : undefined, avatar: peer ? peer.avatar : "", bio: peer ? peer.bio : "",
      code: id[0] === "g" && meta.owner === me ? meta.code : undefined, owner: meta.owner,
      seq, members,
      last: last ? { u: last.u, t: previewOf(last).slice(0, 80), ts: last.ts } : null
    });
  }
  rooms.sort((x, y) => ((y.last && y.last.ts) || 0) - ((x.last && x.last.ts) || 0));
  return res.status(200).json({ rooms });
};

A.startDm = async (b, me, res) => {
  const to = clip(b.to, 20).toLowerCase();
  if (!NAME.test(to)) return fail(res, 400, "bad_name");
  if (to !== me && !(await r1("EXISTS", "user:" + to))) return fail(res, 404, "no_user");
  const id = dmId(me, to);
  if ((await r1("SCARD", "user:" + me + ":rooms")) >= MAX_ROOMS && !(await r1("SISMEMBER", "user:" + me + ":rooms", id))) return fail(res, 400, "too_many_rooms");
  await rx([["SET", "room:" + id + ":meta", JSON.stringify({ id, type: "dm" }), "NX"], ["SADD", "room:" + id + ":members", me, to], ["SADD", "user:" + me + ":rooms", id], ["SADD", "user:" + to + ":rooms", id]]);
  return res.status(200).json({ id });
};

A.createGroup = async (b, me, res) => {
  const name = clip(b.name, 40);
  if (name.length < 2) return fail(res, 400, "bad_group_name");
  if ((await r1("SCARD", "user:" + me + ":rooms")) >= MAX_ROOMS) return fail(res, 400, "too_many_rooms");
  const id = "g_" + rid();
  let code = null;
  for (let i = 0; i < 6 && !code; i++) { const c = code6(); if ((await r1("SET", "code:" + c, id, "NX")) === "OK") code = c; }
  if (!code) return fail(res, 500, "try_again");
  await rx([["SET", "room:" + id + ":meta", JSON.stringify({ id, type: "group", name, owner: me, code, ts: Date.now() })], ["SADD", "room:" + id + ":members", me], ["SADD", "user:" + me + ":rooms", id]]);
  return res.status(200).json({ id, code });
};

A.joinGroup = async (b, me, res) => {
  const code = clip(b.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) return fail(res, 400, "bad_code");
  if (await limit("rl:join:" + me, 15, 600)) return fail(res, 429, "rate_limited");
  const id = await r1("GET", "code:" + code);
  if (!id) return fail(res, 404, "bad_code");
  if (await r1("SISMEMBER", "room:" + id + ":members", me)) return res.status(200).json({ id });
  if ((await r1("SCARD", "room:" + id + ":members")) >= MAX_MEMBERS) return fail(res, 400, "group_full");
  if ((await r1("SCARD", "user:" + me + ":rooms")) >= MAX_ROOMS) return fail(res, 400, "too_many_rooms");
  await rx([["SADD", "room:" + id + ":members", me], ["SADD", "user:" + me + ":rooms", id]]);
  return res.status(200).json({ id });
};

A.leave = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  await rx([["SREM", "room:" + b.room + ":members", me], ["SREM", "user:" + me + ":rooms", b.room]]);
  return res.status(200).json({ ok: true });
};

A.members = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  return res.status(200).json({ members: ((await r1("SMEMBERS", "room:" + b.room + ":members")) || []).sort() });
};

A.send = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const kind = KINDS.has(b.kind) ? b.kind : "text";
  const t = String(b.text == null ? "" : b.text).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1000);
  if (kind === "text" && !t) return fail(res, 400, "empty");
  let att = null;
  if (kind !== "text") {
    if (!isBlob(b.url) && !isFile(b.url)) return fail(res, 400, "bad_attachment");
    att = {
      url: String(b.url),
      name: clip(b.name, 80) || (KIND_LABEL[kind] || "File"),
      mime: clip(b.mime, 80),
      size: Math.min(Math.max(Number(b.size) || 0, 0), MAX_ATTACH),
      dur: Math.min(Math.max(Number(b.dur) || 0, 0), 15 * 60 * 1000)
    };
  }
  if (await limit("rl:msg:" + me, 30, 60)) return fail(res, 429, "rate_limited");
  const s = await r1("INCR", "room:" + b.room + ":seq");
  const msg = { s, u: me, t, ts: Date.now() };
  if (kind !== "text") { msg.kind = kind; Object.assign(msg, att); }
  await rx([["RPUSH", "room:" + b.room + ":msgs", JSON.stringify(msg)], ["LTRIM", "room:" + b.room + ":msgs", -KEEP, -1]]);
  return res.status(200).json({ msg });
};

A.edit = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const s = Math.max(0, Number(b.s) || 0);
  if (!s) return fail(res, 400, "bad_message");
  if (await limit("rl:edit:" + me, 60, 60)) return fail(res, 429, "rate_limited");
  const found = await findMessage(b.room, s);
  if (!found) return fail(res, 404, "not_found");
  if (found.msg.u !== me) return fail(res, 403, "not_owner");
  if (found.msg.deleted) return fail(res, 400, "deleted");
  const t = cleanText(b.text);
  if (!t) return fail(res, 400, "empty");
  const msg = Object.assign({}, found.msg, { t, editedAt: Date.now() });
  await r1("LSET", found.key, found.idx, JSON.stringify(msg));
  await addEvent(b.room, { type: "edit", s: msg.s, msg, ts: msg.editedAt });
  return res.status(200).json({ ok: true, msg });
};

A.delete = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const s = Math.max(0, Number(b.s) || 0);
  if (!s) return fail(res, 400, "bad_message");
  if (await limit("rl:del:" + me, 30, 60)) return fail(res, 429, "rate_limited");
  const found = await findMessage(b.room, s);
  if (!found) return fail(res, 404, "not_found");
  if (found.msg.u !== me) return fail(res, 403, "not_owner");
  if (found.msg.deleted) return res.status(200).json({ ok: true, msg: found.msg });
  const msg = { s: found.msg.s, u: found.msg.u, ts: found.msg.ts, deleted: true, deletedAt: Date.now() };
  await r1("LSET", found.key, found.idx, JSON.stringify(msg));
  await addEvent(b.room, { type: "delete", s: msg.s, msg, ts: msg.deletedAt });
  return res.status(200).json({ ok: true, msg });
};

A.poll = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const since = Math.max(0, Number(b.since) || 0);
  const sinceEv = Math.max(0, Number(b.sinceEv) || 0);
  const ev = Number(await r1("GET", "room:" + b.room + ":ev")) || 0;
  let events = [];
  if (sinceEv && ev > sinceEv) {
    const rawEv = (await r1("LRANGE", "room:" + b.room + ":events", -200, -1)) || [];
    events = rawEv.map(parse).filter(e => e && e.id > sinceEv && e.id <= ev);
  }
  const raw = (await r1("LRANGE", "room:" + b.room + ":msgs", -80, -1)) || [];
  const msgs = raw.map(parse).filter(m => m && m.s > since - 5);
  return res.status(200).json({ msgs, ev, events });
};

/* Call signalling. The browser stores short-lived WebRTC offers, answers and
   ICE candidates in the recipient's inbox; there is no websocket server. */
A.signal = async (b, me, res) => {
  const room = String(b.room || "");
  if (!/^d_[a-z0-9_~]{3,60}$/.test(room)) return fail(res, 400, "bad_call");
  if (!(await isMember(room, me))) return fail(res, 403, "not_member");
  const type = String(b.type || "");
  if (!SIGNS.has(type)) return fail(res, 400, "bad_call");
  const callId = clip(b.callId, 40);
  if (!/^[a-z0-9]{6,40}$/i.test(callId)) return fail(res, 400, "bad_call");
  if (await limit("rl:call:" + me, 240, 60)) return fail(res, 429, "rate_limited");
  const media = b.media === "video" ? "video" : "audio";
  const sig = { id: crypto.randomBytes(6).toString("hex"), room, from: me, to: otherOf(room, me), type, callId, media, ts: Date.now() };
  if (type === "offer" || type === "answer") {
    const sdp = String(b.sdp || "");
    if (sdp.length < 20 || sdp.length > 40000) return fail(res, 400, "bad_call");
    sig.sdp = sdp;
  }
  if (type === "ice") {
    const c = b.candidate;
    if (!c || typeof c !== "object") return fail(res, 400, "bad_call");
    const cand = {
      candidate: clip(c.candidate, 2000),
      sdpMid: c.sdpMid == null ? "" : clip(c.sdpMid, 64),
      sdpMLineIndex: Math.max(0, Number(c.sdpMLineIndex) || 0)
    };
    if (!cand.candidate) return fail(res, 400, "bad_call");
    sig.candidate = cand;
  }
  await rx([["RPUSH", "user:" + sig.to + ":signals", JSON.stringify(sig)], ["LTRIM", "user:" + sig.to + ":signals", -100, -1]]);
  return res.status(200).json({ ok: true, id: sig.id });
};

A.signals = async (b, me, res) => {
  const raw = (await r1("LRANGE", "user:" + me + ":signals", -60, -1)) || [];
  const cutoff = Date.now() - 120000;
  const signals = raw.map(parse).filter(s => s && s.to === me && s.ts >= cutoff);
  return res.status(200).json({ signals });
};

/* ---------- entry ---------- */
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") return res.status(configured() ? 200 : 503).json({ ok: configured() });
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return fail(res, 405, "bad_request"); }
  if (!configured()) return fail(res, 503, "not_configured");
  let b = req.body;
  if (typeof b === "string") b = parse(b);
  if (!b || typeof b !== "object" || !A[b.action] || b.action === "constructor") return fail(res, 400, "bad_request");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  let me = null;
  if (b.action !== "register" && b.action !== "login") {
    const h = String(req.headers.authorization || "");
    me = verify(h.startsWith("Bearer ") ? h.slice(7) : "");
    if (!me) return fail(res, 401, "signed_out");
  }
  try { return await A[b.action](b, me, res, ip); }
  catch (e) { return fail(res, 502, "upstream_error"); }
};

/* Reused by /api/upload and /api/file for auth, limits and fallback storage. */
module.exports.verify = verify;
module.exports.limit = limit;
module.exports.r1 = r1;
module.exports.configured = configured;
