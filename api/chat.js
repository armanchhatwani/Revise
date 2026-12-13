"use strict";
/* Padhai Desk chat: direct messages and group chats.
   Storage lives in api/store.js (Firebase Firestore, with an Upstash Redis
   fallback until Firebase credentials are added).
   Environment variables:
     FIREBASE_SERVICE_ACCOUNT, or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
     CHAT_SECRET   a long random string, used to sign login tokens
   The browser polls this function every few seconds; no websocket server is needed. */
const crypto = require("crypto");
const { promisify } = require("util");
const scrypt = promisify(crypto.scrypt);
const STORE = require("./store.js");

const secret = () => process.env.CHAT_SECRET || "";
const configured = () => STORE.configured() && secret().length >= 16;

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
const limit = (key, max, secs) => STORE.limit(key, max, secs);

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
const MAX_ROOMS = 60;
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

async function isMember(room, me) {
  return STORE.isMember(room, me);
}

function cleanText(v) {
  return String(v == null ? "" : v).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1000);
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
  if (!(await STORE.createUser(user))) return fail(res, 409, "name_taken");
  return res.status(200).json({ token: sign(name), name, profile: publicProfile(user) });
};

A.login = async (b, me, res, ip) => {
  const name = clip(b.name, 20).toLowerCase(), pw = String(b.password || "");
  if (!NAME.test(name) || !pw) return fail(res, 400, "bad_login");
  if (await limit("rl:login:" + name, 10, 600) || await limit("rl:loginip:" + ip, 40, 600)) return fail(res, 429, "rate_limited");
  const u = await STORE.getUser(name);
  if (!u) return fail(res, 401, "bad_login");
  const a = Buffer.from(await hashPw(pw, u.salt)), c = Buffer.from(u.hash);
  if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) return fail(res, 401, "bad_login");
  return res.status(200).json({ token: sign(name), name, profile: publicProfile(u) });
};

A.me = async (b, me, res) => {
  const u = await STORE.getUser(me);
  if (!u) return fail(res, 404, "no_user");
  return res.status(200).json({ profile: publicProfile(u) });
};

A.profile = async (b, me, res) => {
  const name = b.name ? clip(b.name, 20).toLowerCase() : me;
  if (!NAME.test(name)) return fail(res, 400, "bad_name");
  const u = await STORE.getUser(name);
  if (!u) return fail(res, 404, "no_user");
  return res.status(200).json({ profile: publicProfile(u) });
};

A.saveProfile = async (b, me, res) => {
  if (await limit("rl:profile:" + me, 20, 3600)) return fail(res, 429, "rate_limited");
  const u = await STORE.getUser(me);
  if (!u) return fail(res, 404, "no_user");
  const display = clip(b.display, 40);
  const bio = clip(b.bio, 160);
  const avatar = b.avatar == null || b.avatar === "" ? "" : safeAvatar(b.avatar);
  if (b.avatar && !avatar) return fail(res, 400, "bad_avatar");
  const next = Object.assign({}, u, { display, bio, avatar, updatedAt: Date.now() });
  await STORE.saveUser(next);
  const profile = publicProfile(next);
  await STORE.syncPeer(me, profile);
  return res.status(200).json({ profile });
};

A.rooms = async (b, me, res) => {
  return res.status(200).json({ rooms: await STORE.roomList(me) });
};

A.startDm = async (b, me, res) => {
  const to = clip(b.to, 20).toLowerCase();
  if (!NAME.test(to)) return fail(res, 400, "bad_name");
  const id = dmId(me, to);
  const known = await STORE.isMember(id, me);
  if (!known && to !== me && !(await STORE.getUser(to))) return fail(res, 404, "no_user");
  if (!known && (await STORE.roomCount(me)) >= MAX_ROOMS) return fail(res, 400, "too_many_rooms");
  const mine = await STORE.getUser(me);
  const theirs = to === me ? mine : await STORE.getUser(to);
  await STORE.createDm(id, me, to, publicProfile(mine), publicProfile(theirs));
  return res.status(200).json({ id });
};

A.createGroup = async (b, me, res) => {
  const name = clip(b.name, 40);
  if (name.length < 2) return fail(res, 400, "bad_group_name");
  if ((await STORE.roomCount(me)) >= MAX_ROOMS) return fail(res, 400, "too_many_rooms");
  const id = "g_" + rid();
  let code = null;
  for (let i = 0; i < 6 && !code; i++) { const c = code6(); if (await STORE.claimCode(c, id)) code = c; }
  if (!code) return fail(res, 500, "try_again");
  await STORE.createGroup(id, { name, code }, me);
  return res.status(200).json({ id, code });
};

A.joinGroup = async (b, me, res) => {
  const code = clip(b.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) return fail(res, 400, "bad_code");
  if (await limit("rl:join:" + me, 15, 600)) return fail(res, 429, "rate_limited");
  const id = await STORE.resolveCode(code);
  if (!id) return fail(res, 404, "bad_code");
  if (await STORE.isMember(id, me)) return res.status(200).json({ id });
  if ((await STORE.roomCount(me)) >= MAX_ROOMS) return fail(res, 400, "too_many_rooms");
  const joined = await STORE.joinRoom(id, me);
  if (joined && joined.error) return fail(res, 400, joined.error);
  return res.status(200).json({ id });
};

A.leave = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  await STORE.leaveRoom(b.room, me);
  return res.status(200).json({ ok: true });
};

A.members = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  return res.status(200).json({ members: await STORE.members(b.room) });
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
  const draft = { u: me, t, ts: Date.now() };
  if (kind !== "text") { draft.kind = kind; Object.assign(draft, att); }
  const msg = await STORE.addMessage(b.room, draft);
  return res.status(200).json({ msg });
};

A.edit = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const s = Math.max(0, Number(b.s) || 0);
  if (!s) return fail(res, 400, "bad_message");
  if (await limit("rl:edit:" + me, 60, 60)) return fail(res, 429, "rate_limited");
  const found = await STORE.findMessage(b.room, s);
  if (!found) return fail(res, 404, "not_found");
  if (found.msg.u !== me) return fail(res, 403, "not_owner");
  if (found.msg.deleted) return fail(res, 400, "deleted");
  const t = cleanText(b.text);
  if (!t) return fail(res, 400, "empty");
  const msg = Object.assign({}, found.msg, { t, editedAt: Date.now() });
  await STORE.putMessage(b.room, found, msg);
  await STORE.addEvent(b.room, { type: "edit", s: msg.s, msg, ts: msg.editedAt });
  await STORE.refreshLast(b.room);
  return res.status(200).json({ ok: true, msg });
};

A.delete = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const s = Math.max(0, Number(b.s) || 0);
  if (!s) return fail(res, 400, "bad_message");
  if (await limit("rl:del:" + me, 30, 60)) return fail(res, 429, "rate_limited");
  const found = await STORE.findMessage(b.room, s);
  if (!found) return fail(res, 404, "not_found");
  if (found.msg.u !== me) return fail(res, 403, "not_owner");
  if (found.msg.deleted) return res.status(200).json({ ok: true, msg: found.msg });
  const msg = { s: found.msg.s, u: found.msg.u, ts: found.msg.ts, deleted: true, deletedAt: Date.now() };
  await STORE.putMessage(b.room, found, msg);
  await STORE.addEvent(b.room, { type: "delete", s: msg.s, msg, ts: msg.deletedAt });
  await STORE.refreshLast(b.room);
  return res.status(200).json({ ok: true, msg });
};

A.poll = async (b, me, res) => {
  const since = Math.max(0, Number(b.since) || 0);
  const sinceEv = Math.max(0, Number(b.sinceEv) || 0);
  const data = await STORE.pollRoom(String(b.room || ""), me, since, sinceEv);
  if (!data) return fail(res, 403, "not_member");
  return res.status(200).json(data);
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
  await STORE.pushSignal(sig.to, sig);
  return res.status(200).json({ ok: true, id: sig.id });
};

A.signals = async (b, me, res) => {
  const signals = await STORE.listSignals(me, Date.now() - 120000);
  return res.status(200).json({ signals });
};

/* ---------- entry ---------- */
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") return res.status(configured() ? 200 : 503).json({ ok: configured(), mode: STORE.mode() });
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

/* Reused by /api/upload for auth, limits and the storage mode. */
module.exports.verify = verify;
module.exports.limit = limit;
module.exports.configured = configured;
module.exports.mode = STORE.mode;
