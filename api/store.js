"use strict";
/* Chat storage for Padhai Desk.

   Primary backend: Cloud Firestore (firebase-admin). It keeps working while
   the app is unused, has no monthly command quota and survives restarts.

   Fallback backend: Upstash Redis over REST. It is only used when Firebase
   credentials are missing, so an existing deployment keeps its chat until the
   migration is finished. Once Firebase is configured, Redis is never touched.

   Environment:
     FIREBASE_SERVICE_ACCOUNT   service-account JSON (raw or base64)
       or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
     FIRESTORE_EMULATOR_HOST + FIREBASE_PROJECT_ID   local emulator, no keys
     UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN   legacy fallback */

const crypto = require("crypto");

const MAX_MEMBERS = 50;
const MAX_ROOMS = 60;
const FILE_CHUNK = 500000;
const KIND_LABEL = { image: "📷 Photo", video: "🎬 Video", audio: "🎤 Voice message", file: "📎 File" };

const env = k => String(process.env[k] || "").trim();
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const otherOf = (id, me) => id.slice(2).split("~").find(x => x !== me) || me;
const FILE_URL = /^\/api\/file\?id=[a-f0-9]{32}$/;
const safeAvatar = u => FILE_URL.test(String(u)) || /^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\/chat\//.test(String(u)) ? String(u) : "";
function profileOf(u) {
  if (!u || typeof u !== "object") return null;
  return {
    name: u.name,
    display: String(u.display || "").replace(/\s+/g, " ").trim().slice(0, 40) || u.name,
    bio: String(u.bio || "").replace(/\s+/g, " ").trim().slice(0, 160),
    avatar: safeAvatar(u.avatar)
  };
}

function previewOf(m) {
  if (!m) return "";
  if (m.deleted) return "Message deleted";
  if (m.kind && m.kind !== "text") return (KIND_LABEL[m.kind] || "📎 File") + (m.t ? ": " + m.t : "");
  return String(m.t || "");
}

/* ---------- Firebase configuration ---------- */
function serviceAccount() {
  const raw = env("FIREBASE_SERVICE_ACCOUNT");
  if (raw) {
    let text = raw;
    if (!text.startsWith("{")) { try { text = Buffer.from(text, "base64").toString("utf8"); } catch (e) {} }
    const o = parse(text);
    if (o && o.project_id && o.private_key) {
      o.private_key = String(o.private_key).replace(/\\n/g, "\n");
      return o;
    }
  }
  const projectId = env("FIREBASE_PROJECT_ID"), email = env("FIREBASE_CLIENT_EMAIL"), key = env("FIREBASE_PRIVATE_KEY");
  if (projectId && email && key) {
    return { project_id: projectId, client_email: email, private_key: key.replace(/\\n/g, "\n") };
  }
  return null;
}
const emulator = () => env("FIRESTORE_EMULATOR_HOST");
const firebaseReady = () => !!(emulator() ? env("FIREBASE_PROJECT_ID") : serviceAccount());
const useFirebase = () => firebaseReady();

let dbc = null;
function db() {
  if (dbc) return dbc;
  const { initializeApp, getApps, cert } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  const sa = serviceAccount();
  if (!getApps().length) {
    initializeApp(sa ? { credential: cert(sa), projectId: sa.project_id } : { projectId: env("FIREBASE_PROJECT_ID") });
  }
  dbc = getFirestore();
  return dbc;
}
const field = () => require("firebase-admin/firestore").FieldValue;

/* ---------- Redis fallback ---------- */
const redisBase = () => (env("UPSTASH_REDIS_REST_URL") || env("KV_REST_API_URL")).replace(/\/$/, "");
const redisTok = () => env("UPSTASH_REDIS_REST_TOKEN") || env("KV_REST_API_TOKEN");
const redisReady = () => !!(redisBase() && redisTok());
const configured = () => useFirebase() || redisReady();
const mode = () => useFirebase() ? "firebase" : (redisReady() ? "redis" : "");

async function rx(cmds) {
  const r = await fetch(redisBase() + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + redisTok(), "Content-Type": "application/json" },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error("redis " + r.status);
  return (await r.json()).map(x => { if (x.error) throw new Error(x.error); return x.result; });
}
const r1 = async (...c) => (await rx([c]))[0];

const already = e => e && (e.code === 6 || e.code === "already-exists" || e.code === 409 || e.code === "ALREADY_EXISTS");

/* ---------- users ---------- */
async function getUser(name) {
  if (useFirebase()) {
    const s = await db().doc("users/" + name).get();
    return s.exists ? s.data() : null;
  }
  return parse(await r1("GET", "user:" + name));
}

async function createUser(user) {
  if (useFirebase()) {
    try { await db().doc("users/" + user.name).create(user); return true; }
    catch (e) { if (already(e)) return false; throw e; }
  }
  return (await r1("SET", "user:" + user.name, JSON.stringify(user), "NX")) === "OK";
}

async function saveUser(user) {
  if (useFirebase()) { await db().doc("users/" + user.name).set(user); return; }
  await r1("SET", "user:" + user.name, JSON.stringify(user));
}

/* Copy a changed profile into the DM list of everyone who talks to this user,
   so opening the chat list does not need one extra read per person. */
async function syncPeer(me, peer) {
  if (!useFirebase()) return;
  const idx = await db().collection("users/" + me + "/rooms").get();
  const batch = db().batch();
  let writes = 0;
  for (const d of idx.docs) {
    const id = d.id;
    if (id[0] !== "d") continue;
    const other = otherOf(id, me);
    if (!other || other === me) continue;
    const ref = db().doc("users/" + other + "/rooms/" + id);
    const snap = await ref.get();
    if (!snap.exists) continue;
    batch.set(ref, { peer, ts: Date.now() }, { merge: true });
    writes++;
  }
  if (writes) await batch.commit();
}

/* ---------- rooms ---------- */
async function roomCount(me) {
  if (useFirebase()) return (await db().collection("users/" + me + "/rooms").get()).size;
  return Number(await r1("SCARD", "user:" + me + ":rooms")) || 0;
}

async function isMember(id, me) {
  if (typeof id !== "string" || !/^[dg]_[a-z0-9_~]{3,60}$/.test(id)) return false;
  if (useFirebase()) {
    const s = await db().doc("rooms/" + id).get();
    return s.exists && (s.data().members || []).includes(me);
  }
  return (await r1("SISMEMBER", "room:" + id + ":members", me)) === 1;
}

async function members(id) {
  if (useFirebase()) {
    const s = await db().doc("rooms/" + id).get();
    return s.exists ? (s.data().members || []).slice().sort() : [];
  }
  return ((await r1("SMEMBERS", "room:" + id + ":members")) || []).sort();
}

async function createDm(id, me, to, myProfile, peerProfile) {
  if (useFirebase()) {
    const batch = db().batch();
    const ref = db().doc("rooms/" + id);
    const snap = await ref.get();
    const pair = [me, to].filter((x, i, a) => a.indexOf(x) === i);
    if (!snap.exists) {
      batch.create(ref, {
        id, type: "dm", members: pair.slice().sort(),
        ts: Date.now(), seq: 0, ev: 0, last: null
      });
    } else {
      const list = snap.data().members || [];
      if (pair.some(x => !list.includes(x))) batch.update(ref, { members: field().arrayUnion(...pair) });
    }
    batch.set(db().doc("users/" + me + "/rooms/" + id), { id, peer: peerProfile, ts: Date.now() }, { merge: true });
    batch.set(db().doc("users/" + to + "/rooms/" + id), { id, peer: myProfile, ts: Date.now() }, { merge: true });
    await batch.commit();
    return;
  }
  await rx([
    ["SET", "room:" + id + ":meta", JSON.stringify({ id, type: "dm" }), "NX"],
    ["SADD", "room:" + id + ":members", me, to],
    ["SADD", "user:" + me + ":rooms", id],
    ["SADD", "user:" + to + ":rooms", id]
  ]);
}

async function createGroup(id, group, me) {
  if (useFirebase()) {
    const batch = db().batch();
    batch.create(db().doc("rooms/" + id), {
      id, type: "group", name: group.name, bio: "", avatar: "", owner: me, code: group.code,
      admins: [], ts: Date.now(), seq: 0, ev: 0, last: null, members: [me]
    });
    batch.set(db().doc("users/" + me + "/rooms/" + id), { id, peer: null, ts: Date.now() }, { merge: true });
    await batch.commit();
    return;
  }
  await rx([
    ["SET", "room:" + id + ":meta", JSON.stringify({ id, type: "group", name: group.name, bio: "", avatar: "", owner: me, code: group.code, admins: [], ts: Date.now() })],
    ["SADD", "room:" + id + ":members", me],
    ["SADD", "user:" + me + ":rooms", id]
  ]);
}

async function joinRoom(id, me) {
  if (useFirebase()) {
    return db().runTransaction(async tx => {
      const ref = db().doc("rooms/" + id);
      const snap = await tx.get(ref);
      if (!snap.exists) return { error: "bad_code" };
      const d = snap.data();
      const list = d.members || [];
      if (list.includes(me)) return { ok: true };
      if (list.length >= MAX_MEMBERS) return { error: "group_full" };
      tx.update(ref, { members: field().arrayUnion(me) });
      tx.set(db().doc("users/" + me + "/rooms/" + id), { id, peer: null, ts: Date.now() }, { merge: true });
      return { ok: true };
    });
  }
  if ((await r1("SCARD", "room:" + id + ":members")) >= MAX_MEMBERS) return { error: "group_full" };
  await rx([
    ["SADD", "room:" + id + ":members", me],
    ["SADD", "user:" + me + ":rooms", id]
  ]);
  return { ok: true };
}

async function leaveRoom(id, me) {
  if (useFirebase()) {
    const batch = db().batch();
    const ref = db().doc("rooms/" + id);
    const snap = await ref.get();
    const d = snap.exists ? snap.data() : {};
    const update = { members: field().arrayRemove(me) };
    if (Array.isArray(d.admins) && d.admins.includes(me)) update.admins = field().arrayRemove(me);
    batch.update(ref, update);
    batch.delete(db().doc("users/" + me + "/rooms/" + id));
    await batch.commit();
    return;
  }
  await rx([
    ["SREM", "room:" + id + ":members", me],
    ["SREM", "user:" + me + ":rooms", id]
  ]);
  const raw = await r1("GET", "room:" + id + ":meta");
  const meta = parse(raw);
  if (meta && Array.isArray(meta.admins) && meta.admins.includes(me)) {
    meta.admins = meta.admins.filter(x => x !== me);
    await r1("SET", "room:" + id + ":meta", JSON.stringify(meta));
  }
}

/* ---------- group profiles and admins ---------- */
const groupAdmin = (room, me) => !!(room && (room.owner === me || (Array.isArray(room.admins) && room.admins.includes(me))));

async function getRoom(id) {
  if (typeof id !== "string" || !/^[dg]_[a-z0-9_~]{3,60}$/.test(id)) return null;
  if (useFirebase()) {
    const s = await db().doc("rooms/" + id).get();
    return s.exists ? s.data() : null;
  }
  const meta = parse(await r1("GET", "room:" + id + ":meta"));
  if (!meta) return null;
  meta.members = (await r1("SMEMBERS", "room:" + id + ":members")) || [];
  return meta;
}

async function updateGroupProfile(id, patch) {
  if (useFirebase()) {
    await db().doc("rooms/" + id).set(patch, { merge: true });
    return;
  }
  const meta = parse(await r1("GET", "room:" + id + ":meta")) || {};
  await r1("SET", "room:" + id + ":meta", JSON.stringify(Object.assign(meta, patch)));
}

async function addGroupMember(id, name) {
  if (useFirebase()) {
    return db().runTransaction(async tx => {
      const ref = db().doc("rooms/" + id);
      const snap = await tx.get(ref);
      if (!snap.exists) return { error: "not_found" };
      const d = snap.data();
      const list = d.members || [];
      if (list.includes(name)) return { error: "member_exists" };
      if (list.length >= MAX_MEMBERS) return { error: "group_full" };
      tx.update(ref, { members: field().arrayUnion(name) });
      tx.set(db().doc("users/" + name + "/rooms/" + id), { id, peer: null, ts: Date.now() }, { merge: true });
      return { ok: true };
    });
  }
  if ((await r1("SISMEMBER", "room:" + id + ":members", name)) === 1) return { error: "member_exists" };
  if ((await r1("SCARD", "room:" + id + ":members")) >= MAX_MEMBERS) return { error: "group_full" };
  await rx([
    ["SADD", "room:" + id + ":members", name],
    ["SADD", "user:" + name + ":rooms", id]
  ]);
  return { ok: true };
}

async function removeGroupMember(id, name) {
  if (useFirebase()) {
    return db().runTransaction(async tx => {
      const ref = db().doc("rooms/" + id);
      const snap = await tx.get(ref);
      if (!snap.exists) return { error: "not_found" };
      if (!(snap.data().members || []).includes(name)) return { error: "not_member" };
      tx.update(ref, { members: field().arrayRemove(name), admins: field().arrayRemove(name) });
      tx.delete(db().doc("users/" + name + "/rooms/" + id));
      return { ok: true };
    });
  }
  if ((await r1("SISMEMBER", "room:" + id + ":members", name)) !== 1) return { error: "not_member" };
  await rx([
    ["SREM", "room:" + id + ":members", name],
    ["SREM", "user:" + name + ":rooms", id]
  ]);
  const raw = await r1("GET", "room:" + id + ":meta");
  const meta = parse(raw);
  if (meta && Array.isArray(meta.admins) && meta.admins.includes(name)) {
    meta.admins = meta.admins.filter(x => x !== name);
    await r1("SET", "room:" + id + ":meta", JSON.stringify(meta));
  }
  return { ok: true };
}

async function setGroupAdmin(id, name, admin) {
  if (useFirebase()) {
    return db().runTransaction(async tx => {
      const ref = db().doc("rooms/" + id);
      const snap = await tx.get(ref);
      if (!snap.exists) return { error: "not_found" };
      const d = snap.data();
      if (!(d.members || []).includes(name)) return { error: "not_member" };
      if (d.owner === name) return { error: "owner_admin" };
      tx.update(ref, { admins: admin ? field().arrayUnion(name) : field().arrayRemove(name) });
      return { ok: true };
    });
  }
  const meta = parse(await r1("GET", "room:" + id + ":meta"));
  if (!meta) return { error: "not_found" };
  if ((await r1("SISMEMBER", "room:" + id + ":members", name)) !== 1) return { error: "not_member" };
  if (meta.owner === name) return { error: "owner_admin" };
  const admins = Array.isArray(meta.admins) ? meta.admins : [];
  meta.admins = admin ? [...new Set([...admins, name])] : admins.filter(x => x !== name);
  await r1("SET", "room:" + id + ":meta", JSON.stringify(meta));
  return { ok: true };
}

async function rotateGroupCode(id, oldCode, newCode) {
  if (useFirebase()) {
    const batch = db().batch();
    batch.update(db().doc("rooms/" + id), { code: newCode });
    if (oldCode) batch.delete(db().doc("invites/" + oldCode));
    await batch.commit();
    return;
  }
  const meta = parse(await r1("GET", "room:" + id + ":meta")) || {};
  meta.code = newCode;
  await r1("SET", "room:" + id + ":meta", JSON.stringify(meta));
  if (oldCode) await r1("DEL", "code:" + oldCode);
}

async function deleteGroup(id) {
  const room = await getRoom(id);
  if (!room) return false;
  const members = Array.isArray(room.members) ? room.members : (await membersOf(id));
  if (useFirebase()) {
    const batch = db().batch();
    for (const m of members) batch.delete(db().doc("users/" + m + "/rooms/" + id));
    if (room.code) batch.delete(db().doc("invites/" + room.code));
    await batch.commit();
    await db().recursiveDelete(db().doc("rooms/" + id));
    return true;
  }
  const cmds = [["DEL", "room:" + id + ":meta"], ["DEL", "room:" + id + ":seq"], ["DEL", "room:" + id + ":msgs"], ["DEL", "room:" + id + ":events"], ["DEL", "room:" + id + ":members"]];
  for (const m of members) cmds.push(["SREM", "user:" + m + ":rooms", id]);
  if (room.code) cmds.push(["DEL", "code:" + room.code]);
  await rx(cmds);
  return true;
}

async function membersOf(id) {
  if (useFirebase()) {
    const s = await db().doc("rooms/" + id).get();
    return s.exists ? (s.data().members || []) : [];
  }
  return (await r1("SMEMBERS", "room:" + id + ":members")) || [];
}

async function claimCode(code, roomId) {
  if (useFirebase()) {
    try { await db().doc("invites/" + code).create({ room: roomId, ts: Date.now() }); return true; }
    catch (e) { if (already(e)) return false; throw e; }
  }
  return (await r1("SET", "code:" + code, roomId, "NX")) === "OK";
}

async function resolveCode(code) {
  if (useFirebase()) {
    const s = await db().doc("invites/" + code).get();
    return s.exists ? s.data().room : null;
  }
  return await r1("GET", "code:" + code);
}

async function roomList(me) {
  if (useFirebase()) {
    const idx = await db().collection("users/" + me + "/rooms").get();
    if (idx.empty) return [];
    const entries = idx.docs.map(d => ({ id: d.id, peer: d.data().peer || null }));
    const snaps = await Promise.all(entries.map(e => db().doc("rooms/" + e.id).get()));
    const rooms = [];
    entries.forEach((e, i) => {
      const s = snaps[i];
      if (!s.exists) return;
      const d = s.data(), dm = e.id[0] === "d";
      const admin = !dm && groupAdmin(d, me);
      rooms.push({
        id: e.id,
        type: dm ? "dm" : "group",
        name: dm ? otherOf(e.id, me) : (d.name || "Group"),
        display: e.peer ? e.peer.display : undefined,
        avatar: dm ? (e.peer ? e.peer.avatar : "") : safeAvatar(d.avatar),
        bio: dm ? (e.peer ? e.peer.bio : "") : String(d.bio || "").slice(0, 160),
        code: admin ? d.code : undefined,
        owner: d.owner,
        admins: dm ? undefined : (d.admins || []),
        role: dm ? undefined : d.owner === me ? "owner" : admin ? "admin" : "member",
        isAdmin: admin,
        seq: Number(d.seq) || 0,
        members: (d.members || []).length,
        last: d.last || null
      });
    });
    rooms.sort((x, y) => ((y.last && y.last.ts) || 0) - ((x.last && x.last.ts) || 0));
    return rooms;
  }

  const ids = (await r1("SMEMBERS", "user:" + me + ":rooms")) || [];
  if (!ids.length) return [];
  const cmds = [];
  for (const id of ids) {
    cmds.push(["GET", "room:" + id + ":meta"], ["GET", "room:" + id + ":seq"], ["LRANGE", "room:" + id + ":msgs", -1, -1], ["SCARD", "room:" + id + ":members"]);
    if (id[0] === "d") cmds.push(["GET", "user:" + otherOf(id, me)]);
  }
  const out = await rx(cmds), rooms = [];
  let at = 0;
  for (const id of ids) {
    const meta = parse(out[at++]) || {}, seq = Number(out[at++]) || 0, last = parse((out[at++] || [])[0]), count = Number(out[at++]) || 0;
    const peer = id[0] === "d" ? profileOf(parse(out[at++])) : null;
    const dm = id[0] === "d";
    const admin = !dm && groupAdmin(meta, me);
    rooms.push({
      id, type: dm ? "dm" : "group",
      name: dm ? otherOf(id, me) : (meta.name || "Group"),
      display: peer ? peer.display : undefined,
      avatar: dm ? (peer ? peer.avatar : "") : safeAvatar(meta.avatar),
      bio: dm ? (peer ? peer.bio : "") : String(meta.bio || "").slice(0, 160),
      code: admin ? meta.code : undefined, owner: meta.owner, admins: dm ? undefined : (meta.admins || []),
      role: dm ? undefined : meta.owner === me ? "owner" : admin ? "admin" : "member", isAdmin: admin,
      seq, members: count,
      last: last ? { u: last.u, t: previewOf(last).slice(0, 80), ts: last.ts } : null
    });
  }
  rooms.sort((x, y) => ((y.last && y.last.ts) || 0) - ((x.last && x.last.ts) || 0));
  return rooms;
}

/* ---------- messages ---------- */
async function addMessage(id, draft) {
  if (useFirebase()) {
    const ts = draft.ts || Date.now();
    const preview = previewOf(Object.assign({}, draft, { ts }));
    const ref = db().doc("rooms/" + id);
    /* A transaction gives every message a strictly increasing number, so two
       people writing in the same millisecond never share a message id. */
    const s = await db().runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("no_room");
      const next = Math.max(ts, (Number(snap.data().seq) || 0) + 1);
      tx.update(ref, { seq: next, last: { u: draft.u, t: preview.slice(0, 80), ts } });
      return next;
    });
    const msg = Object.assign({}, draft, { s, ts });
    await db().doc("rooms/" + id + "/messages/" + s + "_" + crypto.randomBytes(3).toString("hex")).set(msg);
    return msg;
  }
  const s = await r1("INCR", "room:" + id + ":seq");
  const msg = Object.assign({}, draft, { s });
  await rx([
    ["RPUSH", "room:" + id + ":msgs", JSON.stringify(msg)],
    ["LTRIM", "room:" + id + ":msgs", -300, -1]
  ]);
  return msg;
}

async function findMessage(id, s) {
  if (useFirebase()) {
    const q = await db().collection("rooms/" + id + "/messages").where("s", "==", s).limit(1).get();
    if (q.empty) return null;
    return { ref: q.docs[0].id, msg: q.docs[0].data() };
  }
  const key = "room:" + id + ":msgs";
  const raw = (await r1("LRANGE", key, 0, -1)) || [];
  for (let i = 0; i < raw.length; i++) {
    const m = parse(raw[i]);
    if (m && m.s === s) return { ref: { key, idx: i }, msg: m };
  }
  return null;
}

async function putMessage(id, found, msg) {
  if (useFirebase()) {
    await db().doc("rooms/" + id + "/messages/" + found.ref).set(msg);
    return;
  }
  await r1("LSET", found.ref.key, found.ref.idx, JSON.stringify(msg));
}

/* Edits and deletions can change the newest message, and the chat list shows a
   cached preview, so refresh it. Runs only on edit/delete, not on every send. */
async function refreshLast(id) {
  if (!useFirebase()) return;
  const q = await db().collection("rooms/" + id + "/messages").orderBy("s", "desc").limit(1).get();
  const m = q.empty ? null : q.docs[0].data();
  await db().doc("rooms/" + id).set({
    last: m ? { u: m.u, t: previewOf(m).slice(0, 80), ts: m.ts } : null
  }, { merge: true });
}

async function addEvent(id, event) {
  if (useFirebase()) {
    const ref = db().doc("rooms/" + id);
    const evId = await db().runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("no_room");
      const next = Math.max(Date.now(), (Number(snap.data().ev) || 0) + 1);
      tx.update(ref, { ev: next });
      return next;
    });
    event.id = evId;
    await db().doc("rooms/" + id + "/events/" + evId + "_" + crypto.randomBytes(3).toString("hex")).set(event);
    return evId;
  }
  const evId = await r1("INCR", "room:" + id + ":ev");
  event.id = evId;
  await rx([
    ["RPUSH", "room:" + id + ":events", JSON.stringify(event)],
    ["LTRIM", "room:" + id + ":events", -200, -1]
  ]);
  return evId;
}

async function pollRoom(id, me, since, sinceEv) {
  if (useFirebase()) {
    const snap = await db().doc("rooms/" + id).get();
    if (!snap.exists) return null;
    const d = snap.data();
    if (!(d.members || []).includes(me)) return null;
    const ev = Number(d.ev) || 0;
    let events = [];
    if (ev > sinceEv) {
      const coll = db().collection("rooms/" + id + "/events");
      const q = sinceEv
        ? await coll.where("id", ">", sinceEv).orderBy("id").limit(200).get()
        : await coll.orderBy("id", "desc").limit(200).get();
      events = q.docs.map(x => x.data());
      if (!sinceEv) events.reverse();
    }
    let msgs = [];
    if (since) {
      const q = await db().collection("rooms/" + id + "/messages").where("s", ">", since).orderBy("s").limit(80).get();
      msgs = q.docs.map(x => x.data());
    } else {
      const q = await db().collection("rooms/" + id + "/messages").orderBy("s", "desc").limit(80).get();
      msgs = q.docs.map(x => x.data()).reverse();
    }
    return { msgs, ev, events };
  }

  if (!(await isMember(id, me))) return null;
  const ev = Number(await r1("GET", "room:" + id + ":ev")) || 0;
  let events = [];
  if (ev > sinceEv) {
    const rawEv = (await r1("LRANGE", "room:" + id + ":events", -200, -1)) || [];
    events = rawEv.map(parse).filter(e => e && e.id > sinceEv && e.id <= ev);
  }
  const raw = (await r1("LRANGE", "room:" + id + ":msgs", -80, -1)) || [];
  const msgs = raw.map(parse).filter(m => m && m.s > since - 5);
  return { msgs, ev, events };
}

/* ---------- call signals ---------- */
async function pushSignal(to, sig) {
  if (useFirebase()) {
    const expireAt = new Date(Date.now() + 10 * 60 * 1000);
    await db().collection("signals/" + to + "/items").add(Object.assign({}, sig, { expiresAt: expireAt.getTime(), expireAt }));
    return;
  }
  await rx([
    ["RPUSH", "user:" + to + ":signals", JSON.stringify(sig)],
    ["LTRIM", "user:" + to + ":signals", -100, -1]
  ]);
}

async function listSignals(me, cutoff) {
  if (useFirebase()) {
    const q = await db().collection("signals/" + me + "/items").where("ts", ">=", cutoff).orderBy("ts").limit(60).get();
    return q.docs.map(x => x.data());
  }
  const raw = (await r1("LRANGE", "user:" + me + ":signals", -60, -1)) || [];
  return raw.map(parse).filter(s => s && s.to === me && s.ts >= cutoff);
}

/* ---------- files (fallback when Blob is not connected) ---------- */
async function putFile(id, rec, ttlSec) {
  if (useFirebase()) {
    const base64 = String(rec.data || "");
    const chunks = [];
    for (let i = 0; i < base64.length; i += FILE_CHUNK) chunks.push(base64.slice(i, i + FILE_CHUNK));
    const batch = db().batch();
    batch.set(db().doc("files/" + id), {
      name: rec.name, type: rec.type, size: rec.size, ts: rec.ts,
      expiresAt: Date.now() + ttlSec * 1000,
      expireAt: new Date(Date.now() + ttlSec * 1000), chunks: chunks.length
    });
    chunks.forEach((c, i) => batch.set(db().doc("files/" + id + "/chunks/" + i), {
      data: c, expireAt: new Date(Date.now() + ttlSec * 1000)
    }));
    await batch.commit();
    return;
  }
  await r1("SET", "file:" + id, JSON.stringify(rec), "EX", ttlSec);
}

async function getFile(id) {
  if (useFirebase()) {
    const meta = await db().doc("files/" + id).get();
    if (!meta.exists) return null;
    const m = meta.data();
    if (m.expiresAt && Number(m.expiresAt) < Date.now()) return null;
    const count = Number(m.chunks) || 0;
    if (!count) return null;
    const refs = [];
    for (let i = 0; i < count; i++) refs.push(db().doc("files/" + id + "/chunks/" + i));
    const docs = await db().getAll(...refs);
    const data = docs.map(d => d.exists ? String(d.data().data || "") : "").join("");
    if (!data) return null;
    return { name: m.name, type: m.type, size: m.size, data, ts: m.ts };
  }
  return parse(await r1("GET", "file:" + id));
}

/* ---------- push notifications ---------- */
async function getSetting(key) {
  if (useFirebase()) {
    const s = await db().doc("meta/" + key).get();
    return s.exists ? s.data() : null;
  }
  return parse(await r1("GET", "meta:" + key));
}

async function setSetting(key, value) {
  if (useFirebase()) { await db().doc("meta/" + key).set(value, { merge: true }); return; }
  const old = parse(await r1("GET", "meta:" + key)) || {};
  await r1("SET", "meta:" + key, JSON.stringify(Object.assign(old, value)));
}

const subId = endpoint => crypto.createHash("sha256").update(String(endpoint)).digest("hex").slice(0, 32);

async function savePushSub(user, sub) {
  const id = subId(sub.endpoint);
  const rec = { id, endpoint: sub.endpoint, keys: sub.keys, expirationTime: sub.expirationTime || null, ts: Date.now() };
  if (useFirebase()) {
    await db().doc("push/" + user + "/subs/" + id).set(rec);
    return id;
  }
  await r1("HSET", "push:" + user, id, JSON.stringify(rec));
  return id;
}

async function listPushSubs(user) {
  if (useFirebase()) {
    const q = await db().collection("push/" + user + "/subs").get();
    return q.docs.map(d => Object.assign({ id: d.id }, d.data()));
  }
  const raw = (await r1("HGETALL", "push:" + user)) || [];
  const out = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const rec = parse(raw[i + 1]);
    if (rec && rec.endpoint) out.push(Object.assign({ id: raw[i] }, rec));
  }
  return out;
}

async function removePushSub(user, id) {
  if (useFirebase()) { await db().doc("push/" + user + "/subs/" + id).delete(); return; }
  await r1("HDEL", "push:" + user, id);
}

/* ---------- rate limits ---------- */
async function limit(key, max, secs) {
  if (useFirebase()) {
    const id = String(key).replace(/\//g, "_").slice(0, 200);
    const ref = db().doc("rate/" + id);
    return db().runTransaction(async tx => {
      const snap = await tx.get(ref);
      const now = Date.now();
      const d = snap.exists ? snap.data() : null;
      let n = 1;
      if (d && Number(d.exp) > now) n = Number(d.n) + 1;
      tx.set(ref, { n, exp: now + secs * 1000, expireAt: new Date(now + 2 * secs * 1000) });
      return n > max;
    });
  }
  const n = await r1("INCR", key);
  if (n === 1) await r1("EXPIRE", key, secs);
  return n > max;
}

module.exports = {
  configured, mode, limit,
  getUser, createUser, saveUser, syncPeer,
  roomCount, isMember, members, membersOf, createDm, createGroup, joinRoom, leaveRoom,
  getRoom, groupAdmin, updateGroupProfile, addGroupMember, removeGroupMember,
  setGroupAdmin, rotateGroupCode, deleteGroup,
  claimCode, resolveCode, roomList,
  addMessage, findMessage, putMessage, addEvent, refreshLast, pollRoom,
  pushSignal, listSignals,
  putFile, getFile,
  getSetting, setSetting, savePushSub, listPushSubs, removePushSub,
  MAX_MEMBERS, MAX_ROOMS,
  _redis: { rx, r1 },
  _db: db
};
