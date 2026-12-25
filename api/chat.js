"use strict";
/* Revise Desk chat: direct messages and group chats.
   Storage lives in api/store.js (Firebase Firestore, with an Upstash Redis
   fallback until Firebase credentials are added).
   Environment variables:
     FIREBASE_SERVICE_ACCOUNT, or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
     CHAT_SECRET        a long random string, used to sign login tokens
     GOOGLE_CLIENT_ID   optional OAuth web client ID for "Continue with Google"
   The browser polls this function every few seconds; no websocket server is needed. */
const crypto = require("crypto");
const { promisify } = require("util");
const scrypt = promisify(crypto.scrypt);
const STORE = require("./store.js");
const PUSH = require("./push.js");

const env = k => String(process.env[k] || "").trim();
const secret = () => process.env.CHAT_SECRET || "";
const configured = () => STORE.configured() && secret().length >= 16;
const googleClientId = () => env("GOOGLE_CLIENT_ID");

/* ---------- tokens and passwords ---------- */
const hmac = p => crypto.createHmac("sha256", secret()).update(p).digest();
function sign(name, uid) {
  const body = { n: name, e: Date.now() + 30 * 864e5 };
  if (uid) body.i = uid;
  const p = Buffer.from(JSON.stringify(body)).toString("base64url");
  return p + "." + hmac(p).toString("base64url");
}
function decodeToken(t) {
  if (typeof t !== "string") return null;
  const [p, s] = t.split(".");
  if (!p || !s) return null;
  const want = hmac(p), got = Buffer.from(s, "base64url");
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const o = JSON.parse(Buffer.from(p, "base64url").toString());
    if (!(o.e > Date.now()) || typeof o.n !== "string" || !o.n) return null;
    return { name: o.n, uid: typeof o.i === "string" ? o.i : "" };
  } catch (e) { return null; }
}
function verify(t) {
  const c = decodeToken(t);
  return c ? c.name : null;
}
/* Tokens carry an immutable account id when issued. Usernames can now be
   changed and reused, so name + account id must both match the current user.
   Legacy tokens without an id keep working until that account is signed in
   again or renamed, and are rejected once the name is reused. */
async function authenticateToken(t) {
  const claims = decodeToken(t);
  if (!claims) return { error: "signed_out" };
  const u = await STORE.getUser(claims.name);
  if (!u) return { error: "signed_out" };
  if (u.renaming) return { error: "try_again", status: 409 };
  if (claims.uid) {
    if (u.uid !== claims.uid) return { error: "signed_out" };
  } else if (u.uid) {
    return { error: "signed_out" };
  }
  return { user: u, name: u.name };
}
const newUid = () => crypto.randomBytes(12).toString("hex");
async function hashPw(pw, salt) { return (await scrypt(pw, salt, 32)).toString("hex"); }
const limit = (key, max, secs) => STORE.limit(key, max, secs);

/* ---------- Google ID tokens ---------- */
/* Verify Google Identity Services ID tokens without an extra dependency.
   Google publishes its signing keys as JWKs; cache them for an hour. */
const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
let googleCerts = { at: 0, keys: new Map() };
const b64json = part => JSON.parse(Buffer.from(String(part), "base64url").toString("utf8"));
async function googleKey(kid) {
  const fresh = Date.now() - googleCerts.at < 3600 * 1000;
  if (fresh && googleCerts.keys.has(kid)) return googleCerts.keys.get(kid);
  const r = await fetch(GOOGLE_CERTS_URL, { headers: { "Cache-Control": "no-cache" } });
  if (!r.ok) throw new Error("google_certs_" + r.status);
  const j = await r.json();
  const keys = new Map();
  for (const k of (j && j.keys) || []) {
    if (k && k.kid && k.n && k.e && k.kty === "RSA") keys.set(k.kid, { kty: "RSA", n: k.n, e: k.e });
  }
  googleCerts = { at: Date.now(), keys };
  const key = keys.get(kid);
  if (!key) throw new Error("google_key_missing");
  return key;
}
async function verifyGoogleToken(credential) {
  const clientId = googleClientId();
  if (!clientId) throw { code: "google_not_configured" };
  if (typeof credential !== "string" || credential.length < 100 || credential.length > 12000) throw { code: "google_failed" };
  const parts = credential.split(".");
  if (parts.length !== 3) throw { code: "google_failed" };
  let header, payload;
  try { header = b64json(parts[0]); payload = b64json(parts[1]); } catch (e) { throw { code: "google_failed" }; }
  if (!header || header.alg !== "RS256" || !header.kid || !payload) throw { code: "google_failed" };
  let key;
  try { key = await googleKey(header.kid); } catch (e) { throw { code: "google_failed" }; }
  let valid = false;
  try {
    valid = crypto.verify("RSA-SHA256", Buffer.from(parts[0] + "." + parts[1]),
      crypto.createPublicKey({ key, format: "jwk" }), Buffer.from(parts[2], "base64url"));
  } catch (e) { valid = false; }
  if (!valid) throw { code: "google_failed" };
  const now = Date.now();
  if (!payload.sub || typeof payload.sub !== "string") throw { code: "google_failed" };
  const aud = Array.isArray(payload.aud) ? payload.aud.map(String) : [String(payload.aud)];
  if (!aud.includes(clientId)) throw { code: "google_failed" };
  if (payload.iss !== "accounts.google.com" && payload.iss !== "https://accounts.google.com") throw { code: "google_failed" };
  const exp = Number(payload.exp), iat = Number(payload.iat);
  if (!Number.isFinite(exp) || exp * 1000 <= now - 30000) throw { code: "google_failed" };
  if (!Number.isFinite(iat) || iat * 1000 > now + 300000) throw { code: "google_failed" };
  if (payload.email_verified === false || payload.email_verified === "false") throw { code: "google_failed" };
  return payload;
}
const googleName = sub => "g_" + crypto.createHash("sha256").update("google:" + sub).digest("hex").slice(0, 17);
const guestName = () => "guest_" + crypto.randomBytes(4).toString("hex");
/* A guest account gets a normal password so it can be recovered after the
   browser session ends. The password is returned only once, at creation. */
const guestPassword = () => crypto.randomBytes(12).toString("base64url");

/* ---------- helpers ---------- */
const NAME = /^[a-z0-9_]{3,20}$/;
const PUBLIC_ACTIONS = new Set(["register", "login", "google", "guest"]);
const clip = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
const fail = (res, code, error) => res.status(code).json({ error });
const rid = () => crypto.randomBytes(5).toString("hex");
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const code6 = () => Array.from(crypto.randomBytes(6), b => CODE_CHARS[b % CODE_CHARS.length]).join("");
const dmId = (a, b) => "d_" + [a, b].sort().join("~");
const otherOf = (id, me) => id.slice(2).split("~").find(x => x !== me) || me;
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const MAX_ROOMS = 60;
const KINDS = new Set(["text", "image", "video", "audio", "file", "poll"]);
const KIND_LABEL = { image: "📷 Photo", video: "🎬 Video", audio: "🎤 Voice message", file: "📎 File", poll: "📊 Poll" };
const REACTIONS = new Set(["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "🎉", "👀", "💯", "✅", "🙌"]);
function previewOf(m) {
  if (!m) return "";
  if (m.deleted) return "Message deleted";
  if (m.kind === "poll") return "📊 " + String((m.poll && m.poll.q) || "Poll");
  if (m.sticker) return "Sticker " + String(m.t || "");
  if (m.kind && m.kind !== "text") return (KIND_LABEL[m.kind] || "📎 File") + (m.t ? ": " + m.t : "");
  return String(m.t || "");
}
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
    avatar: safeAvatar(u.avatar),
    guest: !!u.guest
  };
}

async function isMember(room, me) {
  return STORE.isMember(room, me);
}

function cleanText(v) {
  return String(v == null ? "" : v).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1000);
}

/* ---------- actions ---------- */
/* Null-prototype map so names such as "toString" or "__proto__" are not
   mistaken for API actions. */
const A = Object.create(null);

A.register = async (b, me, res, ip) => {
  const name = clip(b.name, 20).toLowerCase(), pw = String(b.password || "");
  if (!NAME.test(name)) return fail(res, 400, "bad_name");
  if (pw.length < 6 || pw.length > 100) return fail(res, 400, "bad_password");
  if (await limit("rl:reg:" + ip, 10, 3600)) return fail(res, 429, "rate_limited");
  const salt = crypto.randomBytes(16).toString("hex");
  const uid = newUid();
  const user = { name, display: name, bio: "", avatar: "", uid, salt, hash: await hashPw(pw, salt), ts: Date.now() };
  if (!(await STORE.createUser(user))) return fail(res, 409, "name_taken");
  return res.status(200).json({ token: sign(name, uid), name, profile: publicProfile(user) });
};

A.login = async (b, me, res, ip) => {
  const name = clip(b.name, 20).toLowerCase(), pw = String(b.password || "");
  if (!NAME.test(name) || !pw) return fail(res, 400, "bad_login");
  if (await limit("rl:login:" + name, 10, 600) || await limit("rl:loginip:" + ip, 40, 600)) return fail(res, 429, "rate_limited");
  const u = await STORE.getUser(name);
  if (u && u.renaming) return fail(res, 409, "try_again");
  /* Guest accounts created by current versions carry a password too, so the
     same login endpoint can recover them. Older guest accounts have no salt
     or hash and still fail closed. */
  if (!u || !u.salt || !u.hash) return fail(res, 401, "bad_login");
  const a = Buffer.from(await hashPw(pw, u.salt)), c = Buffer.from(u.hash);
  if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) return fail(res, 401, "bad_login");
  let user = u;
  if (!user.uid) {
    user = Object.assign({}, user, { uid: newUid() });
    await STORE.saveUser(user);
  }
  return res.status(200).json({ token: sign(name, user.uid), name, profile: publicProfile(user) });
};

A.google = async (b, me, res, ip) => {
  if (!googleClientId()) return fail(res, 503, "google_not_configured");
  if (await limit("rl:google:" + ip, 20, 600)) return fail(res, 429, "rate_limited");
  let payload;
  try { payload = await verifyGoogleToken(b.credential); }
  catch (e) { return fail(res, e && e.code === "google_not_configured" ? 503 : 401, e && e.code === "google_not_configured" ? "google_not_configured" : "google_failed"); }
  const display = clip(payload.name, 40) || clip(String(payload.email || "").split("@")[0], 40) || "Google user";
  const email = clip(payload.email, 120);
  const defaultName = googleName(payload.sub);
  /* A Google account may have changed its username from the default g_… one,
     so find it by Google identifier first. */
  let u = await STORE.getUserByGoogleSub(payload.sub);
  if (!u) u = await STORE.getUser(defaultName);
  if (u && u.googleSub !== payload.sub) return fail(res, 409, "google_conflict");
  if (u && u.renaming) return fail(res, 409, "try_again");
  if (!u) {
    const uid = newUid();
    const user = { name: defaultName, display, bio: "", avatar: "", uid, googleSub: payload.sub, googleEmail: email, ts: Date.now() };
    if (!(await STORE.createUser(user))) {
      u = await STORE.getUserByGoogleSub(payload.sub) || await STORE.getUser(defaultName);
      if (!u || u.googleSub !== payload.sub) return fail(res, 409, "google_conflict");
      if (u.renaming) return fail(res, 409, "try_again");
    } else {
      await STORE.setGoogleSub(payload.sub, defaultName);
      return res.status(200).json({ token: sign(defaultName, uid), name: defaultName, profile: publicProfile(user) });
    }
  }
  const name = u.name;
  await STORE.setGoogleSub(payload.sub, name);
  let user = u;
  let changed = false;
  if (!user.uid) { user = Object.assign({}, user, { uid: newUid() }); changed = true; }
  if (user.display !== display || (email && user.googleEmail !== email)) {
    user = Object.assign({}, user, { display, googleEmail: email || user.googleEmail || "", updatedAt: Date.now() });
    changed = true;
  }
  if (changed) {
    await STORE.saveUser(user);
    await STORE.syncPeer(name, publicProfile(user));
  }
  return res.status(200).json({ token: sign(name, user.uid), name, profile: publicProfile(user) });
};

A.guest = async (b, me, res, ip) => {
  if (await limit("rl:guest:" + ip, 8, 3600)) return fail(res, 429, "rate_limited");
  const password = guestPassword();
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await hashPw(password, salt);
  for (let i = 0; i < 8; i++) {
    const name = guestName(), uid = newUid();
    const user = { name, display: "Guest " + name.slice(6, 10).toUpperCase(), bio: "", avatar: "", guest: true, uid, salt, hash, ts: Date.now() };
    if (await STORE.createUser(user)) {
      return res.status(200).json({ token: sign(name, uid), name, profile: publicProfile(user), guest: true, password });
    }
  }
  return fail(res, 500, "try_again");
};

/* Give an existing guest account a password, or replace one that was lost.
   The account name stays the same so chats and profile data are preserved. */
A.guestPassword = async (b, me, res) => {
  if (await limit("rl:guestpw:" + me, 5, 3600)) return fail(res, 429, "rate_limited");
  const u = await STORE.getUser(me);
  if (!u || !u.guest) return fail(res, 400, "not_guest");
  const password = guestPassword();
  const salt = crypto.randomBytes(16).toString("hex");
  const next = Object.assign({}, u, { salt, hash: await hashPw(password, salt), updatedAt: Date.now() });
  await STORE.saveUser(next);
  return res.status(200).json({ ok: true, name: u.name, password, guest: true });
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
  if (u.renaming) return fail(res, 409, "try_again");
  const wantName = b.username === undefined || b.username === null ? me : clip(b.username, 20).toLowerCase();
  if (!NAME.test(wantName)) return fail(res, 400, "bad_name");
  const display = clip(b.display, 40);
  const bio = clip(b.bio, 160);
  const avatar = b.avatar == null || b.avatar === "" ? "" : safeAvatar(b.avatar);
  if (b.avatar && !avatar) return fail(res, 400, "bad_avatar");
  if (wantName !== me) {
    if (await limit("rl:rename:" + me, 6, 3600)) return fail(res, 429, "rate_limited");
    const r = await STORE.renameUser(me, wantName, { display, bio, avatar, uid: u.uid || newUid() });
    if (r && r.error) {
      const code = r.error === "name_taken" ? 409 : r.error === "no_user" ? 404 : r.error === "try_again" ? 409 : 400;
      return fail(res, code, r.error);
    }
    const profile = publicProfile(r.user);
    return res.status(200).json({ profile, name: r.user.name, token: sign(r.user.name, r.user.uid), renamed: true });
  }
  const next = Object.assign({}, u, { display, bio, avatar, updatedAt: Date.now() });
  await STORE.saveUser(next);
  const profile = publicProfile(next);
  await STORE.syncPeer(me, profile);
  return res.status(200).json({ profile });
};

A.rooms = async (b, me, res) => {
  try { await STORE.touchPresence(me, Date.now()); } catch (e) {}
  return res.status(200).json({ rooms: await STORE.roomList(me) });
};

A.startDm = async (b, me, res) => {
  const to = clip(b.to, 20).toLowerCase();
  if (!NAME.test(to)) return fail(res, 400, "bad_name");
  const id = dmId(me, to);
  const known = await STORE.isMember(id, me);
  const mine = await STORE.getUser(me);
  const theirs = to === me ? mine : await STORE.getUser(to);
  if (!known && to !== me && !theirs) return fail(res, 404, "no_user");
  if (theirs && theirs.renaming) return fail(res, 409, "try_again");
  if (!known && (await STORE.roomCount(me)) >= MAX_ROOMS) return fail(res, 400, "too_many_rooms");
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
  const room = await STORE.getRoom(b.room);
  if (room && room.type === "group" && room.owner === me) return fail(res, 400, "owner_leave");
  await STORE.leaveRoom(b.room, me);
  return res.status(200).json({ ok: true });
};

A.members = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  return res.status(200).json({ members: await STORE.members(b.room) });
};

async function groupFor(me, id) {
  const room = await STORE.getRoom(String(id || ""));
  if (!room || room.type !== "group") return { error: "not_group" };
  if (!(room.members || []).includes(me)) return { error: "not_member" };
  return { room };
}
function groupRoom(room, me) {
  const admin = STORE.groupAdmin(room, me);
  return {
    id: room.id,
    name: room.name || "Group",
    bio: String(room.bio || "").slice(0, 160),
    avatar: safeAvatar(room.avatar),
    code: admin ? room.code : "",
    owner: room.owner || "",
    admins: Array.isArray(room.admins) ? room.admins : [],
    memberCount: (room.members || []).length,
    created: room.ts || 0
  };
}

A.groupInfo = async (b, me, res) => {
  const found = await groupFor(me, b.room);
  if (found.error) return fail(res, found.error === "not_member" ? 403 : 400, found.error);
  const room = found.room;
  const people = await Promise.all((room.members || []).map(async name => {
    const u = await STORE.getUser(name);
    const p = publicProfile(u) || { name, display: name, bio: "", avatar: "" };
    return Object.assign(p, { role: room.owner === name ? "owner" : (room.admins || []).includes(name) ? "admin" : "member" });
  }));
  const rank = p => p.role === "owner" ? 0 : p.role === "admin" ? 1 : 2;
  people.sort((a, c) => rank(a) - rank(c) || String(a.name).localeCompare(String(c.name)));
  return res.status(200).json({
    room: groupRoom(room, me),
    members: people,
    canEdit: STORE.groupAdmin(room, me),
    isOwner: room.owner === me,
    canManageAdmins: room.owner === me
  });
};

A.saveGroupProfile = async (b, me, res) => {
  const found = await groupFor(me, b.room);
  if (found.error) return fail(res, found.error === "not_member" ? 403 : 400, found.error);
  const room = found.room;
  if (!STORE.groupAdmin(room, me)) return fail(res, 403, "not_group_admin");
  if (await limit("rl:gprofile:" + me, 30, 3600)) return fail(res, 429, "rate_limited");
  const name = clip(b.name, 40);
  if (name.length < 2) return fail(res, 400, "bad_group_name");
  const bio = clip(b.bio, 160);
  const avatar = b.avatar == null || b.avatar === "" ? "" : safeAvatar(b.avatar);
  if (b.avatar && !avatar) return fail(res, 400, "bad_avatar");
  await STORE.updateGroupProfile(room.id, { name, bio, avatar, updatedAt: Date.now() });
  return res.status(200).json({ ok: true });
};

A.addGroupMember = async (b, me, res) => {
  const found = await groupFor(me, b.room);
  if (found.error) return fail(res, found.error === "not_member" ? 403 : 400, found.error);
  if (!STORE.groupAdmin(found.room, me)) return fail(res, 403, "not_group_admin");
  if (await limit("rl:gadd:" + me, 40, 3600)) return fail(res, 429, "rate_limited");
  const name = clip(b.name, 20).toLowerCase();
  if (!NAME.test(name)) return fail(res, 400, "bad_name");
  if (!(await STORE.getUser(name))) return fail(res, 404, "no_user");
  const r = await STORE.addGroupMember(found.room.id, name);
  if (r && r.error) return fail(res, 400, r.error);
  return res.status(200).json({ ok: true });
};

A.removeGroupMember = async (b, me, res) => {
  const found = await groupFor(me, b.room);
  if (found.error) return fail(res, found.error === "not_member" ? 403 : 400, found.error);
  const room = found.room;
  if (!STORE.groupAdmin(room, me)) return fail(res, 403, "not_group_admin");
  const name = clip(b.name, 20).toLowerCase();
  if (!NAME.test(name)) return fail(res, 400, "bad_name");
  if (name === room.owner) return fail(res, 400, "cannot_remove_owner");
  if (name === me) return fail(res, 400, "use_leave");
  if ((room.admins || []).includes(name) && room.owner !== me) return fail(res, 403, "not_allowed");
  if (await limit("rl:gremove:" + me, 40, 3600)) return fail(res, 429, "rate_limited");
  const r = await STORE.removeGroupMember(room.id, name);
  if (r && r.error) return fail(res, 400, r.error);
  return res.status(200).json({ ok: true });
};

A.setGroupAdmin = async (b, me, res) => {
  const found = await groupFor(me, b.room);
  if (found.error) return fail(res, found.error === "not_member" ? 403 : 400, found.error);
  const room = found.room;
  if (room.owner !== me) return fail(res, 403, "not_group_owner");
  const name = clip(b.name, 20).toLowerCase();
  if (!NAME.test(name)) return fail(res, 400, "bad_name");
  if (await limit("rl:gadmin:" + me, 60, 3600)) return fail(res, 429, "rate_limited");
  const r = await STORE.setGroupAdmin(room.id, name, b.admin === true);
  if (r && r.error) return fail(res, 400, r.error);
  return res.status(200).json({ ok: true });
};

A.rotateGroupCode = async (b, me, res) => {
  const found = await groupFor(me, b.room);
  if (found.error) return fail(res, found.error === "not_member" ? 403 : 400, found.error);
  const room = found.room;
  if (!STORE.groupAdmin(room, me)) return fail(res, 403, "not_group_admin");
  if (await limit("rl:gcode:" + me, 10, 3600)) return fail(res, 429, "rate_limited");
  let code = null;
  for (let i = 0; i < 8 && !code; i++) {
    const c = code6();
    if (await STORE.claimCode(c, room.id)) code = c;
  }
  if (!code) return fail(res, 500, "try_again");
  await STORE.rotateGroupCode(room.id, room.code, code);
  return res.status(200).json({ ok: true, code });
};

A.deleteGroup = async (b, me, res) => {
  const found = await groupFor(me, b.room);
  if (found.error) return fail(res, found.error === "not_member" ? 403 : 400, found.error);
  const room = found.room;
  if (room.owner !== me) return fail(res, 403, "not_group_owner");
  await STORE.deleteGroup(room.id);
  return res.status(200).json({ ok: true });
};

A.pushKey = async (b, me, res) => {
  const key = await PUSH.publicKey();
  if (!key) return fail(res, 503, "push_not_configured");
  return res.status(200).json({ key });
};

A.pushSub = async (b, me, res) => {
  if (await limit("rl:push:" + me, 120, 3600)) return fail(res, 429, "rate_limited");
  try { await PUSH.subscribe(me, b.sub); }
  catch (e) { return fail(res, 400, "bad_subscription"); }
  return res.status(200).json({ ok: true });
};

A.pushUnsub = async (b, me, res) => {
  try { await PUSH.unsubscribe(me, b.endpoint); } catch (e) {}
  return res.status(200).json({ ok: true });
};

A.pushTest = async (b, me, res) => {
  if (await limit("rl:pushtest:" + me, 5, 60)) return fail(res, 429, "rate_limited");
  const subs = await STORE.listPushSubs(me);
  const sent = await PUSH.notifyUsers([me], {
    title: "Revise Desk server test",
    body: "Server push works on this device. Messages and calls will arrive like this.",
    tag: "server-test-" + Date.now(),
    ts: Date.now()
  });
  return res.status(200).json({ ok: true, sent, devices: subs.length });
};

async function notifyNewMessage(roomId, msg, me) {
  try {
    const room = await STORE.getRoom(roomId);
    if (!room) return;
    const sender = await STORE.getUser(me);
    const senderName = (publicProfile(sender) || { display: me }).display || me;
    const preview = previewOf(msg).slice(0, 160);
    const group = room.type === "group";
    await PUSH.notifyUsers((room.members || []).filter(x => x !== me), {
      title: group ? (room.name || "Group") : "@" + me,
      body: group ? senderName + ": " + preview : preview,
      tag: "room-" + roomId,
      room: roomId,
      ts: msg.ts
    });
  } catch (e) {}
}

A.send = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const kind = KINDS.has(b.kind) ? b.kind : "text";
  const t = String(b.text == null ? "" : b.text).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1000);
  const isPoll = kind === "poll";
  if (kind === "text" && !t) return fail(res, 400, "empty");
  let att = null;
  if (kind !== "text" && !isPoll) {
    if (!isBlob(b.url) && !isFile(b.url)) return fail(res, 400, "bad_attachment");
    att = {
      url: String(b.url),
      name: clip(b.name, 80) || (KIND_LABEL[kind] || "File"),
      mime: clip(b.mime, 80),
      size: Math.min(Math.max(Number(b.size) || 0, 0), MAX_ATTACH),
      dur: Math.min(Math.max(Number(b.dur) || 0, 0), 15 * 60 * 1000)
    };
  }
  let poll = null;
  if (isPoll) {
    const raw = b.poll && typeof b.poll === "object" ? b.poll : {};
    const q = clip(raw.q, 120);
    if (q.length < 2) return fail(res, 400, "bad_poll");
    const src = Array.isArray(raw.opts) ? raw.opts : [];
    const seen = new Set();
    const opts = [];
    for (const o of src) {
      const label = clip(o, 80);
      if (label.length < 1 || seen.has(label.toLowerCase())) continue;
      if (opts.length >= 10) break;
      seen.add(label.toLowerCase());
      opts.push({ t: label, votes: [] });
    }
    if (opts.length < 2) return fail(res, 400, "bad_poll");
    poll = { q, opts };
  }
  if (await limit("rl:msg:" + me, 30, 60)) return fail(res, 429, "rate_limited");
  const draft = { u: me, t, ts: Date.now() };
  if (kind !== "text") draft.kind = kind;
  if (att) Object.assign(draft, att);
  if (poll) draft.poll = poll;
  if (kind === "text" && !isPoll && b.sticker === true && t) draft.sticker = true;
  if (kind === "text" && b.replyTo && typeof b.replyTo === "object") {
    const r = b.replyTo;
    const rs = Math.max(0, Number(r.s) || 0);
    const ru = clip(r.u, 20).toLowerCase();
    const rt = clip(r.t, 160);
    if (rs && NAME.test(ru)) draft.replyTo = { s: rs, u: ru, t: rt };
  }
  const msg = await STORE.addMessage(b.room, draft);
  await notifyNewMessage(b.room, msg, me);
  return res.status(200).json({ msg });
};

A.react = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const s = Math.max(0, Number(b.s) || 0);
  const emoji = String(b.emoji || "");
  if (!s) return fail(res, 400, "bad_message");
  if (!REACTIONS.has(emoji)) return fail(res, 400, "bad_reaction");
  if (await limit("rl:react:" + me, 120, 60)) return fail(res, 429, "rate_limited");
  const found = await STORE.findMessage(b.room, s);
  if (!found || !found.msg) return fail(res, 404, "not_found");
  if (found.msg.deleted) return fail(res, 400, "deleted");
  const cur = Object.assign({}, found.msg.reactions || {});
  const list = Array.isArray(cur[emoji]) ? cur[emoji].slice() : [];
  const at = list.indexOf(me);
  if (at >= 0) list.splice(at, 1); else list.push(me);
  if (list.length) cur[emoji] = list; else delete cur[emoji];
  const msg = Object.assign({}, found.msg, { reactions: cur });
  await STORE.putMessage(b.room, found, msg);
  await STORE.addEvent(b.room, { type: "react", s, msg, ts: Date.now() });
  return res.status(200).json({ ok: true, msg });
};

A.vote = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const s = Math.max(0, Number(b.s) || 0);
  const idx = Number(b.idx);
  if (!s || !Number.isInteger(idx) || idx < 0) return fail(res, 400, "bad_message");
  if (await limit("rl:vote:" + me, 120, 60)) return fail(res, 429, "rate_limited");
  const found = await STORE.findMessage(b.room, s);
  if (!found || !found.msg) return fail(res, 404, "not_found");
  if (found.msg.deleted) return fail(res, 400, "deleted");
  const p = found.msg.poll;
  if (!p || !Array.isArray(p.opts) || idx >= p.opts.length) return fail(res, 400, "bad_poll");
  const had = (p.opts[idx].votes || []).includes(me);
  const opts = p.opts.map((o, i) => {
    const votes = (o.votes || []).filter(x => x !== me);
    if (i === idx && !had) votes.push(me);
    return { t: o.t, votes };
  });
  const msg = Object.assign({}, found.msg, { poll: { q: p.q, opts } });
  await STORE.putMessage(b.room, found, msg);
  await STORE.addEvent(b.room, { type: "vote", s, msg, ts: Date.now() });
  return res.status(200).json({ ok: true, msg });
};

A.pin = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const s = Math.max(0, Number(b.s) || 0);
  if (!s) return fail(res, 400, "bad_message");
  if (await limit("rl:pin:" + me, 40, 60)) return fail(res, 429, "rate_limited");
  const found = await STORE.findMessage(b.room, s);
  if (!found || !found.msg) return fail(res, 404, "not_found");
  if (found.msg.deleted) return fail(res, 400, "deleted");
  const pins = await STORE.togglePin(b.room, me, found.msg);
  return res.status(200).json({ ok: true, pins });
};

A.forward = async (b, me, res) => {
  const fromRoom = String(b.room || ""), toRoom = String(b.to || "");
  if (!(await isMember(fromRoom, me)) || !(await isMember(toRoom, me))) return fail(res, 403, "not_member");
  const s = Math.max(0, Number(b.s) || 0);
  if (!s) return fail(res, 400, "bad_message");
  if (await limit("rl:fwd:" + me, 40, 60)) return fail(res, 429, "rate_limited");
  const found = await STORE.findMessage(fromRoom, s);
  if (!found || !found.msg) return fail(res, 404, "not_found");
  const src = found.msg;
  if (src.deleted) return fail(res, 400, "deleted");
  const draft = { u: me, t: String(src.t || "").slice(0, 1000), ts: Date.now(), fwd: src.u };
  if (src.kind && src.kind !== "text") {
    draft.kind = src.kind;
    for (const k of ["url", "name", "mime", "size", "dur"]) if (src[k] != null) draft[k] = src[k];
  }
  if (src.poll) draft.poll = { q: src.poll.q, opts: (src.poll.opts || []).map(o => ({ t: o.t, votes: [] })) };
  if (src.sticker) draft.sticker = true;
  const msg = await STORE.addMessage(toRoom, draft);
  await notifyNewMessage(toRoom, msg, me);
  return res.status(200).json({ msg });
};

A.read = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  const s = Math.max(0, Number(b.s) || 0);
  if (!s) return fail(res, 400, "bad_message");
  if (await limit("rl:read:" + me, 120, 60)) return fail(res, 429, "rate_limited");
  const read = await STORE.markRead(b.room, me, s);
  return res.status(200).json({ ok: true, read });
};

A.typing = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  if (await limit("rl:typing:" + me, 100, 60)) return fail(res, 429, "rate_limited");
  await STORE.setTyping(b.room, me, b.on === true);
  return res.status(200).json({ ok: true });
};

A.search = async (b, me, res) => {
  if (!(await isMember(b.room, me))) return fail(res, 403, "not_member");
  if (await limit("rl:search:" + me, 60, 60)) return fail(res, 429, "rate_limited");
  const q = clip(b.q, 60);
  if (!q) return res.status(200).json({ msgs: [] });
  const msgs = await STORE.searchMessages(String(b.room || ""), q, 40);
  return res.status(200).json({ msgs });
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
  try { await STORE.touchPresence(me, Date.now()); } catch (e) {}
  return res.status(200).json(data);
};

/* Call signalling. The browser stores short-lived WebRTC offers, answers and
   ICE candidates in the recipient's inbox; there is no websocket server. */
async function callPush(to, room, callId, media, from) {
  const sender = await STORE.getUser(from);
  const senderName = (publicProfile(sender) || { display: from }).display || from;
  return PUSH.notifyUsers([to], {
    title: "Incoming " + media + " call",
    body: senderName + " (@" + from + ") is calling you on Revise Desk.",
    tag: "call-" + callId,
    call: true,
    ring: true,
    requireInteraction: true,
    room,
    callId,
    ts: Date.now()
  });
}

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
  if (type === "offer") {
    try { await callPush(sig.to, room, callId, media, me); } catch (e) {}
  } else if (type === "decline" || type === "hangup") {
    /* Close the ringing notification on the other device as soon as the call
       ends, so a repeated call alert cannot keep sounding after it is over. */
    try {
      await PUSH.notifyUsers([sig.to], {
        cancel: true,
        tag: "call-" + callId,
        room,
        callId,
        ts: Date.now()
      });
    } catch (e) {}
  }
  return res.status(200).json({ ok: true, id: sig.id });
};

/* Repeated call alert. The caller sends this every few seconds while the call
   is still ringing. Each push replaces the same notification and re-alerts the
   device, which is the closest a web app can get to a ringing phone when the
   app itself is closed. */
A.ring = async (b, me, res) => {
  const room = String(b.room || "");
  if (!/^d_[a-z0-9_~]{3,60}$/.test(room)) return fail(res, 400, "bad_call");
  if (!(await isMember(room, me))) return fail(res, 403, "not_member");
  const callId = clip(b.callId, 40);
  if (!/^[a-z0-9]{6,40}$/i.test(callId)) return fail(res, 400, "bad_call");
  if (await limit("rl:ring:" + me, 90, 60)) return fail(res, 429, "rate_limited");
  const media = b.media === "video" ? "video" : "audio";
  let sent = 0;
  try { sent = await callPush(otherOf(room, me), room, callId, media, me); } catch (e) {}
  return res.status(200).json({ ok: true, sent });
};

A.signals = async (b, me, res) => {
  const signals = await STORE.listSignals(me, Date.now() - 120000);
  return res.status(200).json({ signals });
};

/* ---------- entry ---------- */
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (require("./cors.js")(req, res)) return;
  if (req.method === "GET") {
    const id = googleClientId();
    return res.status(configured() ? 200 : 503).json({
      ok: configured(), mode: STORE.mode(), guest: true,
      google: !!id, googleClientId: id
    });
  }
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return fail(res, 405, "bad_request"); }
  if (!configured()) return fail(res, 503, "not_configured");
  let b = req.body;
  if (typeof b === "string") b = parse(b);
  if (!b || typeof b !== "object" || typeof b.action !== "string" || !A[b.action]) return fail(res, 400, "bad_request");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  let me = null;
  if (!PUBLIC_ACTIONS.has(b.action)) {
    const h = String(req.headers.authorization || "");
    try {
      const auth = await authenticateToken(h.startsWith("Bearer ") ? h.slice(7) : "");
      if (auth.error) return fail(res, auth.status || 401, auth.error);
      me = auth.name;
    } catch (e) {
      return fail(res, 502, "upstream_error");
    }
  }
  try { return await A[b.action](b, me, res, ip); }
  catch (e) { return fail(res, 502, "upstream_error"); }
};

/* Reused by /api/upload for auth, limits and the storage mode. */
module.exports.verify = verify;
module.exports.authenticate = authenticateToken;
module.exports.limit = limit;
module.exports.configured = configured;
module.exports.mode = STORE.mode;
