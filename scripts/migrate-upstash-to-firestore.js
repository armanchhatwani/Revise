"use strict";
/* Copy Revise Desk chat data from Upstash Redis to Firebase Firestore.
 *
 * Usage:
 *   FIREBASE_SERVICE_ACCOUNT='{"..."}' \
 *   UPSTASH_REDIS_REST_URL='https://...' UPSTASH_REDIS_REST_TOKEN='...' \
 *   node scripts/migrate-upstash-to-firestore.js
 *
 * Options:
 *   --dry-run   read everything and report, but write nothing
 *   --verify    after writing, print Firestore document counts
 *
 * The script is safe to re-run: document ids are deterministic. It never
 * deletes anything from Upstash, so keep the database until chat has been
 * checked on Firebase.
 *
 * TTL cleanup for temporary documents is a Firestore console setting on the
 * timestamp field "expireAt":
 *   signals  -> collection group "items"
 *   chunks   -> collection group "chunks"
 *   files    -> collection "files"
 *   rate     -> collection "rate"
 */
const fs = require("fs");
const path = require("path");

/* ---------- tiny .env loader, same rules as server.js ---------- */
try {
  const file = path.join(__dirname, "..", ".env");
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

const DRY = process.argv.includes("--dry-run");
const VERIFY = process.argv.includes("--verify");
const env = k => String(process.env[k] || "").trim();
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const die = msg => { console.error("✖ " + msg); process.exit(1); };

const base = (env("UPSTASH_REDIS_REST_URL") || env("KV_REST_API_URL")).replace(/\/$/, "");
const token = env("UPSTASH_REDIS_REST_TOKEN") || env("KV_REST_API_TOKEN");
if (!base || !token) die("Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.");

function serviceAccount() {
  const raw = env("FIREBASE_SERVICE_ACCOUNT");
  if (raw) {
    let text = raw;
    if (!text.startsWith("{")) { try { text = Buffer.from(text, "base64").toString("utf8"); } catch (e) {} }
    const o = parse(text);
    if (o && o.project_id && o.private_key) return Object.assign(o, { private_key: String(o.private_key).replace(/\\n/g, "\n") });
  }
  const projectId = env("FIREBASE_PROJECT_ID"), email = env("FIREBASE_CLIENT_EMAIL"), key = env("FIREBASE_PRIVATE_KEY");
  if (projectId && email && key) return { project_id: projectId, client_email: email, private_key: key.replace(/\\n/g, "\n") };
  return null;
}
const sa = serviceAccount();
if (!sa && !(env("FIRESTORE_EMULATOR_HOST") && env("FIREBASE_PROJECT_ID"))) {
  die("Set FIREBASE_SERVICE_ACCOUNT (or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY).");
}

/* ---------- Upstash ---------- */
async function rx(cmds) {
  const r = await fetch(base + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error("Upstash HTTP " + r.status);
  const out = await r.json();
  return out.map(x => { if (x.error) throw new Error(x.error); return x.result; });
}
const r1 = async (...c) => (await rx([c]))[0];

async function scanAll(match) {
  let cursor = "0";
  const keys = [];
  do {
    const [next, list] = await r1("SCAN", cursor, "MATCH", match, "COUNT", 500);
    cursor = String(next);
    for (const k of list || []) keys.push(k);
  } while (cursor !== "0");
  return [...new Set(keys)];
}

/* ---------- helpers ---------- */
const KIND_LABEL = { image: "📷 Photo", video: "🎬 Video", audio: "🎤 Voice message", file: "📎 File" };
function previewOf(m) {
  if (!m) return "";
  if (m.deleted) return "Message deleted";
  if (m.kind && m.kind !== "text") return (KIND_LABEL[m.kind] || "📎 File") + (m.t ? ": " + m.t : "");
  return String(m.t || "");
}
const safeAvatar = u => /^\/api\/file\?id=[a-f0-9]{32}$/.test(String(u)) || /^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\/chat\//.test(String(u)) ? String(u) : "";
function publicProfile(u) {
  if (!u || typeof u !== "object") return null;
  return {
    name: u.name,
    display: String(u.display || "").replace(/\s+/g, " ").trim().slice(0, 40) || u.name,
    bio: String(u.bio || "").replace(/\s+/g, " ").trim().slice(0, 160),
    avatar: safeAvatar(u.avatar)
  };
}
const otherOf = (id, me) => id.slice(2).split("~").find(x => x !== me) || me;

/* ---------- Firestore ---------- */
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
initializeApp(sa ? { credential: cert(sa), projectId: sa.project_id } : { projectId: env("FIREBASE_PROJECT_ID") });
const db = getFirestore();

const ops = [];
let opCount = 0;
function set(ref, data, opts) {
  opCount++;
  if (!DRY) ops.push({ ref, data, opts: opts || null });
}
async function flush() {
  if (DRY || !ops.length) return;
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    for (const o of ops.slice(i, i + 400)) {
      if (o.opts) batch.set(o.ref, o.data, o.opts);
      else batch.set(o.ref, o.data);
    }
    await batch.commit();
  }
  ops.length = 0;
}

/* ---------- read Upstash ---------- */
(async () => {
  console.log("Scanning Upstash…");
  const keys = await scanAll("*");
  console.log(`Found ${keys.length} keys.`);

  const users = {};
  const rooms = {};
  const files = [];
  const codes = {};
  const userRooms = {};     // user -> Set(room ids)

  const userKeys = keys.filter(k => /^user:[a-z0-9_]{3,20}$/.test(k));
  if (userKeys.length) {
    const vals = await rx(userKeys.map(k => ["GET", k]));
    userKeys.forEach((k, i) => {
      const u = parse(vals[i]);
      if (u && u.name) users[u.name] = u;
    });
  }

  const roomIds = keys
    .map(k => (k.match(/^room:(.+):meta$/) || [])[1])
    .filter(id => id && /^[dg]_[a-z0-9_~]{3,60}$/.test(id));
  for (const id of [...new Set(roomIds)]) {
    const [metaRaw, seqRaw, msgsRaw, membersRaw, eventsRaw] = await rx([
      ["GET", "room:" + id + ":meta"],
      ["GET", "room:" + id + ":seq"],
      ["LRANGE", "room:" + id + ":msgs", 0, -1],
      ["SMEMBERS", "room:" + id + ":members"],
      ["LRANGE", "room:" + id + ":events", 0, -1]
    ]);
    rooms[id] = {
      meta: parse(metaRaw) || { id },
      seq: Number(seqRaw) || 0,
      msgs: (msgsRaw || []).map(parse).filter(Boolean),
      members: (membersRaw || []).filter(x => /^[a-z0-9_]{3,20}$/.test(x)),
      events: (eventsRaw || []).map(parse).filter(Boolean)
    };
  }

  for (const k of keys) {
    const m = k.match(/^user:([a-z0-9_]{3,20}):rooms$/);
    if (!m) continue;
    const vals = await r1("SMEMBERS", k);
    userRooms[m[1]] = new Set(vals || []);
  }

  for (const k of keys) {
    const m = k.match(/^code:([A-Z0-9]{6})$/);
    if (!m) continue;
    const room = await r1("GET", k);
    if (room) codes[m[1]] = room;
  }

  const avatarFiles = new Set();
  for (const u of Object.values(users)) {
    const m = String(u.avatar || "").match(/^\/api\/file\?id=([a-f0-9]{32})$/);
    if (m) avatarFiles.add(m[1]);
  }

  for (const k of keys) {
    const m = k.match(/^file:([a-f0-9]{32})$/);
    if (!m) continue;
    const rec = parse(await r1("GET", k));
    if (rec && rec.data) files.push({ id: m[1], rec });
  }

  console.log(`Users ${Object.keys(users).length}, rooms ${Object.keys(rooms).length}, files ${files.length}, invites ${Object.keys(codes).length}.`);

  /* ---------- users ---------- */
  for (const u of Object.values(users)) {
    set(db.doc("users/" + u.name), {
      name: u.name, display: u.display || u.name, bio: u.bio || "", avatar: safeAvatar(u.avatar),
      salt: u.salt, hash: u.hash, ts: u.ts || Date.now(), updatedAt: u.updatedAt || u.ts || Date.now()
    });
  }

  /* ---------- rooms, messages, events ---------- */
  for (const [id, room] of Object.entries(rooms)) {
    const dm = id[0] === "d";
    const msgs = room.msgs.slice().sort((a, b) => (a.s || 0) - (b.s || 0));
    const seq = Math.max(room.seq || 0, ...msgs.map(m => Number(m.s) || 0));
    const ev = Math.max(0, ...room.events.map(e => Number(e.id) || 0));
    const last = msgs[msgs.length - 1];
    set(db.doc("rooms/" + id), {
      id,
      type: dm ? "dm" : "group",
      name: dm ? "" : (room.meta.name || "Group"),
      owner: room.meta.owner || "",
      code: room.meta.code || "",
      ts: room.meta.ts || Date.now(),
      seq,
      ev,
      members: room.members.slice(0, 50).sort(),
      last: last ? { u: last.u, t: previewOf(last).slice(0, 80), ts: last.ts } : null
    });

    for (const m of msgs) {
      const s = Number(m.s) || 0;
      if (!s) continue;
      set(db.doc(`rooms/${id}/messages/${s}_mig`), m);
    }
    for (const e of room.events) {
      const n = Number(e.id) || 0;
      if (!n) continue;
      set(db.doc(`rooms/${id}/events/${n}_mig`), e);
    }
  }

  /* ---------- per-user room index and peer snapshots ---------- */
  const all = new Set(Object.keys(userRooms));
  for (const room of Object.values(rooms)) for (const n of room.members) all.add(n);

  for (const name of all) {
    const ids = userRooms[name] || new Set(Object.entries(rooms).filter(([, r]) => r.members.includes(name)).map(([id]) => id));
    for (const id of ids) {
      if (!rooms[id]) continue;
      let peer = null;
      if (id[0] === "d") {
        const other = otherOf(id, name);
        if (other !== name) peer = publicProfile(users[other]);
      }
      set(db.doc(`users/${name}/rooms/${id}`), { id, peer, ts: Date.now() }, { merge: true });
    }
  }

  /* ---------- invites ---------- */
  for (const [code, id] of Object.entries(codes)) {
    set(db.doc("invites/" + code), { room: id, ts: Date.now() }, { merge: true });
  }

  /* ---------- files ---------- */
  const CHUNK = 500000;
  for (const { id, rec } of files) {
    const chunks = [];
    const data = String(rec.data || "");
    for (let i = 0; i < data.length; i += CHUNK) chunks.push(data.slice(i, i + CHUNK));
    if (!chunks.length) continue;
    const ttl = avatarFiles.has(id) ? 180 * 86400 : 30 * 86400;
    const expireAt = new Date(Date.now() + ttl * 1000);
    set(db.doc("files/" + id), {
      name: rec.name, type: rec.type, size: rec.size, ts: rec.ts || Date.now(),
      expiresAt: expireAt.getTime(), expireAt, chunks: chunks.length
    });
    chunks.forEach((c, i) => set(db.doc(`files/${id}/chunks/${i}`), { data: c, expireAt }));
  }

  console.log((DRY ? "Would write " : "Writing ") + opCount + " documents…");
  await flush();

  if (VERIFY && !DRY) {
    const [u, r, f] = await Promise.all([
      db.collection("users").get(),
      db.collection("rooms").get(),
      db.collection("files").get()
    ]);
    let msgs = 0;
    for (const d of r.docs) {
      const c = await d.ref.collection("messages").count().get();
      msgs += c.data().count;
    }
    console.log(`Firestore now has ${u.size} users, ${r.size} rooms, ${msgs} messages, ${f.size} files.`);
  }

  console.log(DRY ? "Dry run complete. Nothing was written." : "Migration complete. Upstash data was NOT deleted.");
  if (!DRY) {
    console.log("Next: add the Firebase variables to Vercel, redeploy, and check chat before removing Upstash.");
  }
})().catch(e => {
  console.error("✖ Migration failed:", e && e.message ? e.message : e);
  process.exit(1);
});
