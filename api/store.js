"use strict";
/* Chat storage for Revise Desk.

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
const RENAME_STALE_MS = 60 * 1000;
const KIND_LABEL = { image: "📷 Photo", video: "🎬 Video", audio: "🎤 Voice message", file: "📎 File", poll: "📊 Poll" };

const env = k => String(process.env[k] || "").trim();
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const otherOf = (id, me) => id.slice(2).split("~").find(x => x !== me) || me;
const dmId = (a, b) => "d_" + [a, b].sort().join("~");
const replaceName = (list, from, to) => [...new Set((list || []).map(x => x === from ? to : x))];
const peerOf = u => ({
  name: u.name,
  display: String(u.display || "").replace(/\s+/g, " ").trim().slice(0, 40) || u.name,
  bio: String(u.bio || "").replace(/\s+/g, " ").trim().slice(0, 160),
  avatar: safeAvatar(u.avatar),
  guest: !!u.guest,
  seen: Number(u.seen) || 0
});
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
  if (m.kind === "poll") return "📊 " + String((m.poll && m.poll.q) || "Poll");
  if (m.sticker) return "Sticker " + String(m.t || "");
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
const renameStale = u => !!(u && u.renaming && Date.now() - Number(u.renamingAt || 0) >= RENAME_STALE_MS);
function renameNames(name, u) {
  const oldName = typeof u.renamingFrom === "string" && u.renamingFrom ? u.renamingFrom : name;
  const newName = typeof u.renamingTo === "string" && u.renamingTo ? u.renamingTo : name;
  return oldName && newName && oldName !== newName ? [oldName, newName] : null;
}

async function getUser(name) {
  if (useFirebase()) {
    const ref = db().doc("users/" + name);
    let s = await ref.get();
    let u = s.exists ? s.data() : null;
    if (renameStale(u)) {
      const pair = renameNames(name, u);
      if (pair) {
        try { await recoverRenameFirebase(pair[0], pair[1]); } catch (e) {}
        s = await ref.get();
        u = s.exists ? s.data() : null;
      }
    }
    return u;
  }
  return parse(await r1("GET", "user:" + name));
}

async function createUser(user) {
  if (useFirebase()) {
    const ref = db().doc("users/" + user.name);
    for (let attempt = 0; attempt < 2; attempt++) {
      try { await ref.create(user); return true; }
      catch (e) {
        if (!already(e)) throw e;
        if (attempt === 0) {
          const s = await ref.get(), d = s.exists ? s.data() : null;
          if (renameStale(d)) {
            const pair = renameNames(user.name, d);
            if (pair) {
              try { await recoverRenameFirebase(pair[0], pair[1]); } catch (err) {}
              continue;
            }
          }
        }
        return false;
      }
    }
    return false;
  }
  return (await r1("SET", "user:" + user.name, JSON.stringify(user), "NX")) === "OK";
}

async function saveUser(user) {
  /* Merge instead of replace so a concurrent rename lock (renaming flag)
     written to the old user document is not wiped out by a profile save. */
  if (useFirebase()) { await db().doc("users/" + user.name).set(user, { merge: true }); return; }
  await r1("SET", "user:" + user.name, JSON.stringify(user));
}

/* Find a Google-linked account even after its username was changed. Redis
   fallback keeps an explicit sub -> username mapping; Firestore queries the
   single indexed field on user documents. */
async function getUserByGoogleSub(sub) {
  if (typeof sub !== "string" || !sub) return null;
  if (useFirebase()) {
    const fetchOne = async () => {
      const q = await db().collection("users").where("googleSub", "==", sub).limit(1).get();
      return q.empty ? null : q.docs[0].data();
    };
    let u = await fetchOne();
    if (renameStale(u)) {
      const pair = renameNames(u.name || "", u);
      if (pair) {
        try { await recoverRenameFirebase(pair[0], pair[1]); } catch (e) {}
        u = await fetchOne();
      }
    }
    return u;
  }
  const name = await r1("GET", "google:" + sub);
  return name ? await getUser(name) : null;
}

async function setGoogleSub(sub, name) {
  if (typeof sub !== "string" || !sub || typeof name !== "string" || !name) return;
  if (!useFirebase()) await r1("SET", "google:" + sub, name);
}

function batchQueue() {
  let batch = db().batch(), count = 0;
  const flush = async () => {
    if (!count) return;
    const b = batch; batch = db().batch(); count = 0;
    await b.commit();
  };
  return {
    add: async fn => { fn(batch); count++; if (count >= 400) await flush(); },
    flush
  };
}

async function deleteFirebaseRoom(id) {
  await deleteFirebaseTree(db().doc("rooms/" + id));
}

async function deleteFirebaseTree(ref) {
  const root = db();
  if (typeof root.recursiveDelete === "function") {
    try { await root.recursiveDelete(ref); return; } catch (e) {}
  }
  let cols = [];
  try { cols = await ref.listCollections(); } catch (e) {}
  for (const col of cols) {
    const snap = await col.get();
    for (const d of snap.docs) await deleteFirebaseTree(d.ref);
  }
  await ref.delete().catch(() => {});
}

/* A rename copies data to the new username before old copies are deleted.
   If the process dies between those steps, both docs keep a renaming flag.
   After a minute without progress, the next access either finishes deleting
   old leftovers (when the new account was already finalised) or rolls the
   partial migration back to the original account. Recovery is idempotent and
   serialised through the old document, so a retry after another crash works. */
async function recoverRenameFirebase(oldName, newName) {
  if (typeof oldName !== "string" || typeof newName !== "string" || !oldName || !newName || oldName === newName) {
    return { error: "bad_name" };
  }
  const root = db(), F = field();
  const oldRef = root.doc("users/" + oldName), newRef = root.doc("users/" + newName);
  let claim;
  try {
    claim = await root.runTransaction(async tx => {
      const [o, n] = await Promise.all([tx.get(oldRef), tx.get(newRef)]);
      if (!o.exists) return { error: "no_user" };
      const od = o.data();
      if (!od.renaming) return { error: "not_renaming" };
      if (od.renamingTo && od.renamingTo !== newName) return { error: "mismatch" };
      if (Date.now() - Number(od.renamingAt || 0) < RENAME_STALE_MS) return { error: "fresh" };
      tx.update(oldRef, { renamingAt: Date.now(), recovering: true });
      return { oldData: od, newData: n.exists ? n.data() : null };
    });
  } catch (e) {
    throw e;
  }
  if (claim.error) return claim;
  const newData = claim.newData;
  const oldIndex = await root.collection("users/" + oldName + "/rooms").get();

  if (newData && !newData.renaming) {
    /* Rename finished (new account is live); remove old leftovers only. */
    for (const d of oldIndex.docs) {
      const id = d.id;
      if (id[0] !== "d") continue;
      try {
        await deleteFirebaseRoom(id);
        const other = otherOf(id, oldName);
        if (other && other !== oldName) await root.doc("users/" + other + "/rooms/" + id).delete();
      } catch (e) {}
    }
    try { await deleteFirebaseTree(root.doc("push/" + oldName)); } catch (e) {}
    try { await deleteFirebaseTree(root.doc("signals/" + oldName)); } catch (e) {}
    try { await deleteFirebaseTree(oldRef); } catch (e) {}
    return { completed: true, user: newData };
  }

  /* Migration was interrupted before the new account became live: roll back. */
  try { await deleteFirebaseTree(newRef); } catch (e) {}
  try { await deleteFirebaseTree(root.doc("push/" + newName)); } catch (e) {}
  try { await deleteFirebaseTree(root.doc("signals/" + newName)); } catch (e) {}

  for (const d of oldIndex.docs) {
    const id = d.id;
    if (id[0] !== "d") continue;
    const other = otherOf(id, oldName);
    const newId = dmId(newName, other === oldName ? newName : other);
    try { await deleteFirebaseRoom(newId); } catch (e) {}
    if (!other || other === oldName || other === newName) continue;
    try { await root.doc("users/" + other + "/rooms/" + newId).delete(); } catch (e) {}
    try {
      const sigs = await root.collection("signals/" + other + "/items").where("from", "==", newName).get();
      for (const s of sigs.docs) {
        const sd = Object.assign({}, s.data(), { from: oldName });
        if (sd.room === newId) sd.room = id;
        await s.ref.set(sd);
      }
    } catch (e) {}
  }

  for (const d of oldIndex.docs) {
    const id = d.id;
    if (id[0] !== "g") continue;
    try {
      const ref = root.doc("rooms/" + id), snap = await ref.get();
      if (!snap.exists) continue;
      const rd = snap.data(), upd = {};
      if (Array.isArray(rd.members) && rd.members.includes(newName)) upd.members = replaceName(rd.members, newName, oldName);
      if (rd.owner === newName) upd.owner = oldName;
      if (Array.isArray(rd.admins) && rd.admins.includes(newName)) upd.admins = replaceName(rd.admins, newName, oldName);
      if (rd.last && rd.last.u === newName) upd.last = Object.assign({}, rd.last, { u: oldName });
      if (Object.keys(upd).length) await ref.update(upd);
      const msgs = await ref.collection("messages").where("u", "==", newName).get();
      for (const m of msgs.docs) await m.ref.update({ u: oldName });
      const evs = await ref.collection("events").where("msg.u", "==", newName).get();
      for (const ev of evs.docs) {
        const ed = ev.data();
        await ev.ref.set(Object.assign({}, ed, { msg: Object.assign({}, ed.msg, { u: oldName }) }));
      }
    } catch (e) {}
  }

  await oldRef.update({
    renaming: F.delete(), renamingTo: F.delete(), renamingAt: F.delete(), recovering: F.delete()
  });
  return { rolledBack: true };
}

async function renameUserFirebase(oldName, newName, patch) {
  const root = db(), F = field();
  const oldRef = root.doc("users/" + oldName), newRef = root.doc("users/" + newName);
  let claim;
  try {
    claim = await root.runTransaction(async tx => {
      const [o, n] = await Promise.all([tx.get(oldRef), tx.get(newRef)]);
      if (!o.exists) return { error: "no_user" };
      if (n.exists) return { error: "name_taken" };
      const oldData = o.data();
      if (oldData.renaming) return { error: "try_again" };
      const now = Date.now();
      const next = Object.assign({}, oldData, patch || {}, { name: newName, updatedAt: now });
      tx.create(newRef, Object.assign({}, next, { renaming: true, renamingFrom: oldName, renamingAt: now }));
      tx.update(oldRef, { renaming: true, renamingTo: newName, renamingAt: now });
      return { oldData, next };
    });
  } catch (e) {
    if (already(e)) return { error: "name_taken" };
    throw e;
  }
  if (claim.error) return claim;
  const next = claim.next, nextProfile = peerOf(next);
  const rollbackClaim = async () => {
    try {
      await oldRef.update({
        renaming: F.delete(), renamingTo: F.delete(), renamingAt: F.delete(), recovering: F.delete()
      });
    } catch (e) {}
    try { await deleteFirebaseRoomDoc(newRef); } catch (e) {}
  };

  const plans = [];
  try {
    const oldIndex = await root.collection("users/" + oldName + "/rooms").get();
    for (const d of oldIndex.docs) {
      const id = d.id;
      if (id[0] !== "d" && id[0] !== "g") continue;
      if (id[0] === "d") {
        const other = otherOf(id, oldName);
        const newId = dmId(newName, other === oldName ? newName : other);
        const exists = await root.doc("rooms/" + newId).get();
        if (exists.exists && newId !== id) { await rollbackClaim(); return { error: "name_taken" }; }
        plans.push({ kind: "dm", id, newId, other, self: other === oldName, data: Object.assign({}, d.data() || {}) });
      } else {
        plans.push({ kind: "group", id, data: Object.assign({}, d.data() || {}) });
      }
    }
  } catch (e) {
    try { await rollbackClaim(); } catch (err) {}
    throw e;
  }

  const q = batchQueue();
  const oldDmIds = [], newDmIds = [], newOtherIndexRefs = [], oldOtherIndexRefs = [];
  const newPushRefs = [], newSignalRefs = [];
  const otherSignalOriginals = [], groupIds = [];
  const dmOthers = new Set();
  const dmRoomMap = new Map(plans.filter(p => p.kind === "dm").map(p => [p.id, p.newId]));
  let finalUser;
  try {
    for (const plan of plans) {
      if (plan.kind === "group") {
        const ref = root.doc("rooms/" + plan.id);
        const snap = await ref.get();
        if (snap.exists) {
          const rd = snap.data(), upd = {};
          if (Array.isArray(rd.members)) upd.members = replaceName(rd.members, oldName, newName);
          if (rd.owner === oldName) upd.owner = newName;
          if (Array.isArray(rd.admins)) upd.admins = replaceName(rd.admins, oldName, newName);
          if (rd.last && rd.last.u === oldName) upd.last = Object.assign({}, rd.last, { u: newName });
          if (Object.keys(upd).length) await q.add(b => b.update(ref, upd));
          const [msgs, evs] = await Promise.all([
            ref.collection("messages").where("u", "==", oldName).get(),
            ref.collection("events").where("msg.u", "==", oldName).get()
          ]);
          for (const m of msgs.docs) await q.add(b => b.update(m.ref, { u: newName }));
          for (const e of evs.docs) {
            const ed = e.data();
            const updated = Object.assign({}, ed, { msg: Object.assign({}, ed.msg, { u: newName }) });
            await q.add(b => b.set(e.ref, updated));
          }
          groupIds.push(plan.id);
        }
        await q.add(b => b.set(root.doc("users/" + newName + "/rooms/" + plan.id), { id: plan.id, peer: null, ts: plan.data.ts || Date.now() }));
      } else {
        const oldRoomRef = root.doc("rooms/" + plan.id);
        const roomSnap = await oldRoomRef.get();
        if (roomSnap.exists) {
          const rd = roomSnap.data();
          const members = Array.isArray(rd.members) ? replaceName(rd.members, oldName, newName).sort() :
            [newName].concat(plan.self ? [] : [plan.other]).sort();
          const last = rd.last && rd.last.u === oldName ? Object.assign({}, rd.last, { u: newName }) : (rd.last || null);
          await q.add(b => b.set(root.doc("rooms/" + plan.newId), Object.assign({}, rd, { id: plan.newId, members, last })));
          const [msgs, evs] = await Promise.all([oldRoomRef.collection("messages").get(), oldRoomRef.collection("events").get()]);
          for (const m of msgs.docs) {
            const md = Object.assign({}, m.data());
            if (md.u === oldName) md.u = newName;
            await q.add(b => b.set(root.doc("rooms/" + plan.newId + "/messages/" + m.id), md));
          }
          for (const e of evs.docs) {
            const ed = Object.assign({}, e.data());
            if (ed.msg && ed.msg.u === oldName) ed.msg = Object.assign({}, ed.msg, { u: newName });
            await q.add(b => b.set(root.doc("rooms/" + plan.newId + "/events/" + e.id), ed));
          }
          oldDmIds.push(plan.id); newDmIds.push(plan.newId);
          const myPeer = plan.self ? nextProfile : (plan.data.peer || null);
          await q.add(b => b.set(root.doc("users/" + newName + "/rooms/" + plan.newId), Object.assign({}, plan.data, { id: plan.newId, peer: myPeer })));
          if (!plan.self) {
            dmOthers.add(plan.other);
            const otherOldRef = root.doc("users/" + plan.other + "/rooms/" + plan.id);
            const otherSnap = await otherOldRef.get();
            const otherNewRef = root.doc("users/" + plan.other + "/rooms/" + plan.newId);
            const ts = otherSnap.exists && otherSnap.data().ts ? otherSnap.data().ts : Date.now();
            await q.add(b => b.set(otherNewRef, { id: plan.newId, peer: nextProfile, ts }));
            oldOtherIndexRefs.push(otherOldRef); newOtherIndexRefs.push(otherNewRef);
          }
        } else {
          await q.add(b => b.set(root.doc("users/" + newName + "/rooms/" + plan.newId), Object.assign({}, plan.data, { id: plan.newId })));
        }
      }
    }

    const pushSnap = await root.collection("push/" + oldName + "/subs").get();
    for (const p of pushSnap.docs) {
      const newRef = root.doc("push/" + newName + "/subs/" + p.id);
      await q.add(b => b.set(newRef, Object.assign({}, p.data())));
      newPushRefs.push(newRef);
    }
    const sigSnap = await root.collection("signals/" + oldName + "/items").get();
    for (const s of sigSnap.docs) {
      const sd = Object.assign({}, s.data());
      if (sd.to === oldName) sd.to = newName;
      if (sd.from === oldName) sd.from = newName;
      if (sd.room && dmRoomMap.has(sd.room)) sd.room = dmRoomMap.get(sd.room);
      const newRef = root.doc("signals/" + newName + "/items/" + s.id);
      await q.add(b => b.set(newRef, sd));
      newSignalRefs.push(newRef);
    }
    for (const other of dmOthers) {
      if (!other || other === oldName || other === newName) continue;
      const qs = await root.collection("signals/" + other + "/items").where("from", "==", oldName).get();
      for (const s of qs.docs) {
        const original = s.data();
        const sd = Object.assign({}, original, { from: newName });
        if (sd.room && dmRoomMap.has(sd.room)) sd.room = dmRoomMap.get(sd.room);
        await q.add(b => b.set(s.ref, sd));
        otherSignalOriginals.push({ ref: s.ref, data: original });
      }
    }
    await q.flush();
    finalUser = Object.assign({}, next); delete finalUser.renaming;
    await newRef.set(finalUser);
  } catch (e) {
    try { await rollbackClaim(); } catch (err) {}
    for (const id of newDmIds) { try { await deleteFirebaseRoom(id); } catch (err) {} }
    for (const ref of newOtherIndexRefs) { try { await ref.delete(); } catch (err) {} }
    for (const ref of newPushRefs) { try { await ref.delete(); } catch (err) {} }
    for (const ref of newSignalRefs) { try { await ref.delete(); } catch (err) {} }
    for (const s of otherSignalOriginals) { try { await s.ref.set(s.data); } catch (err) {} }
    for (const id of groupIds) {
      try {
        const ref = root.doc("rooms/" + id), snap = await ref.get();
        if (!snap.exists) continue;
        const rd = snap.data(), upd = {};
        if (Array.isArray(rd.members) && rd.members.includes(newName)) upd.members = replaceName(rd.members, newName, oldName);
        if (rd.owner === newName) upd.owner = oldName;
        if (Array.isArray(rd.admins) && rd.admins.includes(newName)) upd.admins = replaceName(rd.admins, newName, oldName);
        if (rd.last && rd.last.u === newName) upd.last = Object.assign({}, rd.last, { u: oldName });
        if (Object.keys(upd).length) await ref.update(upd);
        const msgs = await ref.collection("messages").where("u", "==", newName).get();
        for (const m of msgs.docs) await m.ref.update({ u: oldName });
        const evs = await ref.collection("events").where("msg.u", "==", newName).get();
        for (const ev of evs.docs) {
          const ed = ev.data();
          await ev.ref.set(Object.assign({}, ed, { msg: Object.assign({}, ed.msg, { u: oldName }) }));
        }
      } catch (err) {}
    }
    throw e;
  }
  for (const id of oldDmIds) { try { await deleteFirebaseRoom(id); } catch (e) {} }
  for (const ref of oldOtherIndexRefs) { try { await ref.delete(); } catch (e) {} }
  try { await deleteFirebaseTree(root.doc("push/" + oldName)); } catch (e) {}
  try { await deleteFirebaseTree(root.doc("signals/" + oldName)); } catch (e) {}
  try { await deleteFirebaseTree(oldRef); }
  catch (e) { try { await oldRef.delete(); } catch (err) {} }
  return { user: finalUser };
}

/* Delete a document and its subcollections (used for placeholder user
   trees, push subscriptions and call signal lists). */
async function deleteFirebaseRoomDoc(ref) {
  await deleteFirebaseTree(ref);
}

async function redisReplaceList(key, values) {
  const cmds = [["DEL", key]];
  for (let i = 0; i < values.length; i += 40) cmds.push(["RPUSH", key, ...values.slice(i, i + 40)]);
  await rx(cmds);
}

async function renameUserRedis(oldName, newName, patch) {
  if (oldName === newName) return { error: "same_name" };
  const lockKey = "lock:rename:" + oldName;
  const lock = await r1("SET", lockKey, "1", "NX", "EX", 60);
  if (lock !== "OK") return { error: "try_again" };
  let claimedNew = false, movedGoogleKey = "";
  const cleanupKeys = [], otherRoomMoves = [], otherSignalRestores = [];
  try {
    const oldUser = parse(await r1("GET", "user:" + oldName));
    if (!oldUser) return { error: "no_user" };
    const next = Object.assign({}, oldUser, patch || {}, { name: newName, updatedAt: Date.now() });
    const roomIds = (await r1("SMEMBERS", "user:" + oldName + ":rooms")) || [];
    const dmMoves = [], dmOthers = new Set();
    const dmRoomMap = new Map();
    for (const id of roomIds) {
      if (id[0] !== "d") continue;
      const other = otherOf(id, oldName);
      const newId = dmId(newName, other === oldName ? newName : other);
      if (await r1("GET", "room:" + newId + ":meta")) return { error: "name_taken" };
      dmMoves.push({ oldId: id, newId, other, self: other === oldName });
      dmRoomMap.set(id, newId);
    }
    if ((await r1("SET", "user:" + newName, JSON.stringify(next), "NX")) !== "OK") return { error: "name_taken" };
    claimedNew = true;
    cleanupKeys.push("user:" + newName, "user:" + newName + ":rooms");

    for (const id of roomIds) {
      if (id[0] === "g") {
        const members = (await r1("SMEMBERS", "room:" + id + ":members")) || [];
        if (members.includes(oldName)) {
          await rx([["SREM", "room:" + id + ":members", oldName], ["SADD", "room:" + id + ":members", newName]]);
        }
        const meta = parse(await r1("GET", "room:" + id + ":meta"));
        if (meta) {
          let changed = false;
          if (meta.owner === oldName) { meta.owner = newName; changed = true; }
          if (Array.isArray(meta.admins) && meta.admins.includes(oldName)) {
            meta.admins = replaceName(meta.admins, oldName, newName); changed = true;
          }
          if (changed) await r1("SET", "room:" + id + ":meta", JSON.stringify(meta));
        }
        for (const [suffix, field] of [["msgs", "u"], ["events", "msg"]]) {
          const raw = (await r1("LRANGE", "room:" + id + ":" + suffix, 0, -1)) || [];
          let changed = false;
          const out = raw.map(v => {
            const o = parse(v); if (!o) return v;
            const target = field === "msg" ? o.msg : o;
            if (target && target.u === oldName) { target.u = newName; changed = true; return JSON.stringify(o); }
            return v;
          });
          if (changed) await redisReplaceList("room:" + id + ":" + suffix, out);
        }
        await r1("SADD", "user:" + newName + ":rooms", id);
      }
    }

    for (const mv of dmMoves) {
      const { oldId, newId, other, self } = mv;
      const meta = parse(await r1("GET", "room:" + oldId + ":meta")) || { id: oldId, type: "dm" };
      meta.id = newId;
      await r1("SET", "room:" + newId + ":meta", JSON.stringify(meta));
      cleanupKeys.push("room:" + newId + ":meta");
      const members = [...new Set(((await r1("SMEMBERS", "room:" + oldId + ":members")) || []).map(x => x === oldName ? newName : x))];
      if (members.length) {
        await r1("SADD", "room:" + newId + ":members", ...members);
        cleanupKeys.push("room:" + newId + ":members");
      }
      for (const [suffix, field] of [["msgs", "u"], ["events", "msg"]]) {
        const raw = (await r1("LRANGE", "room:" + oldId + ":" + suffix, 0, -1)) || [];
        const out = raw.map(v => {
          const o = parse(v); if (!o) return v;
          const target = field === "msg" ? o.msg : o;
          if (target && target.u === oldName) { target.u = newName; return JSON.stringify(o); }
          return v;
        });
        if (out.length) {
          await redisReplaceList("room:" + newId + ":" + suffix, out);
          cleanupKeys.push("room:" + newId + ":" + suffix);
        }
      }
      for (const suffix of ["seq", "ev"]) {
        const val = await r1("GET", "room:" + oldId + ":" + suffix);
        if (val != null) {
          await r1("SET", "room:" + newId + ":" + suffix, val);
          cleanupKeys.push("room:" + newId + ":" + suffix);
        }
      }
      await r1("SADD", "user:" + newName + ":rooms", newId);
      if (!self) {
        dmOthers.add(other);
        otherRoomMoves.push({ other, oldId, newId });
        await rx([
          ["SREM", "user:" + other + ":rooms", oldId],
          ["SADD", "user:" + other + ":rooms", newId]
        ]);
      }
    }

    const pushRaw = (await r1("HGETALL", "push:" + oldName)) || [];
    if (pushRaw.length) {
      const cmds = [];
      for (let i = 0; i + 1 < pushRaw.length; i += 2) cmds.push(["HSET", "push:" + newName, pushRaw[i], pushRaw[i + 1]]);
      await rx(cmds);
      cleanupKeys.push("push:" + newName);
    }

    const sigRaw = (await r1("LRANGE", "user:" + oldName + ":signals", 0, -1)) || [];
    if (sigRaw.length) {
      const out = sigRaw.map(v => {
        const s = parse(v); if (!s) return v;
        if (s.to === oldName) s.to = newName;
        if (s.from === oldName) s.from = newName;
        if (s.room && dmRoomMap.has(s.room)) s.room = dmRoomMap.get(s.room);
        return JSON.stringify(s);
      });
      await redisReplaceList("user:" + newName + ":signals", out);
      cleanupKeys.push("user:" + newName + ":signals");
    }
    for (const other of dmOthers) {
      if (!other || other === oldName || other === newName) continue;
      const raw = (await r1("LRANGE", "user:" + other + ":signals", 0, -1)) || [];
      let changed = false;
      const out = raw.map(v => {
        const s = parse(v);
        if (s && s.from === oldName) {
          s.from = newName;
          if (s.room && dmRoomMap.has(s.room)) s.room = dmRoomMap.get(s.room);
          changed = true; return JSON.stringify(s);
        }
        if (s && s.room && dmRoomMap.has(s.room)) { s.room = dmRoomMap.get(s.room); changed = true; return JSON.stringify(s); }
        return v;
      });
      if (changed) {
        await redisReplaceList("user:" + other + ":signals", out);
        otherSignalRestores.push({ other, raw });
      }
    }
    if (next.googleSub) {
      const gkey = "google:" + next.googleSub;
      await r1("SET", gkey, newName);
      movedGoogleKey = gkey;
    }

    const cmds = [["DEL", "user:" + oldName], ["DEL", "user:" + oldName + ":rooms"], ["DEL", "user:" + oldName + ":signals"], ["DEL", "push:" + oldName]];
    for (const mv of dmMoves) {
      for (const suffix of ["meta", "members", "msgs", "events", "seq", "ev"]) cmds.push(["DEL", "room:" + mv.oldId + ":" + suffix]);
    }
    await rx(cmds);
    claimedNew = false;
    return { user: next };
  } catch (e) {
    if (claimedNew) {
      try { await r1("DEL", "user:" + newName); } catch (err) {}
      for (const key of cleanupKeys) { if (key !== "user:" + newName) { try { await r1("DEL", key); } catch (err) {} } }
      for (const m of otherRoomMoves) {
        try { await rx([["SREM", "user:" + m.other + ":rooms", m.newId], ["SADD", "user:" + m.other + ":rooms", m.oldId]]); } catch (err) {}
      }
      for (const s of otherSignalRestores) {
        try { await redisReplaceList("user:" + s.other + ":signals", s.raw); } catch (err) {}
      }
      if (movedGoogleKey && oldName) {
        try { await r1("SET", movedGoogleKey, oldName); } catch (err) {}
      }
    }
    throw e;
  } finally {
    try { await r1("DEL", lockKey); } catch (e) {}
  }
}

async function renameUser(oldName, newName, patch) {
  if (useFirebase()) return renameUserFirebase(oldName, newName, patch);
  return renameUserRedis(oldName, newName, patch);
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
    const dmAt = [];
    entries.forEach((e, i) => { if (e.id[0] === "d") dmAt.push(i); });
    const refs = entries.map(e => db().doc("rooms/" + e.id));
    const peerRefs = dmAt.map(i => db().doc("users/" + otherOf(entries[i].id, me)));
    const snaps = await db().getAll(...refs, ...peerRefs);
    const livePeerAt = new Map();
    dmAt.forEach((entryIdx, j) => {
      const s = snaps[entries.length + j];
      if (s && s.exists) livePeerAt.set(entryIdx, s.data());
    });
    const rooms = [];
    entries.forEach((e, i) => {
      const s = snaps[i];
      if (!s.exists) return;
      const d = s.data(), dm = e.id[0] === "d";
      const admin = !dm && groupAdmin(d, me);
      const livePeer = dm ? (livePeerAt.get(i) || null) : null;
      const peer = e.peer || null;
      const seen = dm ? Number((livePeer && livePeer.seen) || (peer && peer.seen) || 0) : 0;
      rooms.push({
        id: e.id,
        type: dm ? "dm" : "group",
        name: dm ? otherOf(e.id, me) : (d.name || "Group"),
        display: dm ? (peer && peer.display) || (livePeer ? String(livePeer.display || "").slice(0, 40) : undefined) : undefined,
        avatar: dm ? (peer ? peer.avatar : "") : safeAvatar(d.avatar),
        bio: dm ? (peer ? peer.bio : "") : String(d.bio || "").slice(0, 160),
        code: admin ? d.code : undefined,
        owner: d.owner,
        admins: dm ? undefined : (d.admins || []),
        role: dm ? undefined : d.owner === me ? "owner" : admin ? "admin" : "member",
        isAdmin: admin,
        seq: Number(d.seq) || 0,
        members: (d.members || []).length,
        last: d.last || null,
        seen,
        reads: d.reads && typeof d.reads === "object" ? d.reads : {},
        pins: Array.isArray(d.pins) ? d.pins : []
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
    const rawPeer = id[0] === "d" ? parse(out[at++]) : null;
    const peer = rawPeer ? Object.assign(profileOf(rawPeer) || {}, { seen: Number(rawPeer.seen) || 0 }) : null;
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
      last: last ? { u: last.u, t: previewOf(last).slice(0, 80), ts: last.ts } : null,
      seen: dm && peer ? Number(peer.seen) || 0 : 0,
      reads: meta.reads && typeof meta.reads === "object" ? meta.reads : {},
      pins: Array.isArray(meta.pins) ? meta.pins : []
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

const TYPING_TTL = 8000;
const MAX_PINS = 5;

function freshTyping(map, now) {
  const out = {};
  if (!map || typeof map !== "object") return out;
  for (const u of Object.keys(map)) {
    const ts = Number(map[u]) || 0;
    if (ts && now - ts < TYPING_TTL) out[u] = ts;
  }
  return out;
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
    const now = Date.now();
    return {
      msgs, ev, events,
      pins: Array.isArray(d.pins) ? d.pins : [],
      reads: d.reads && typeof d.reads === "object" ? d.reads : {},
      typing: freshTyping(d.typing, now),
      now
    };
  }

  if (typeof id !== "string" || !/^[dg]_[a-z0-9_~]{3,60}$/.test(id)) return null;
  const out = await rx([
    ["SISMEMBER", "room:" + id + ":members", me],
    ["GET", "room:" + id + ":ev"],
    ["GET", "room:" + id + ":meta"],
    ["LRANGE", "room:" + id + ":events", -200, -1],
    ["LRANGE", "room:" + id + ":msgs", -80, -1]
  ]);
  if (out[0] !== 1) return null;
  const ev = Number(out[1]) || 0;
  const meta = parse(out[2]) || {};
  let events = [];
  if (ev > sinceEv) {
    events = (out[3] || []).map(parse).filter(e => e && e.id > sinceEv && e.id <= ev);
  }
  const msgs = (out[4] || []).map(parse).filter(m => m && m.s > since - 5);
  const now = Date.now();
  return {
    msgs, ev, events,
    pins: Array.isArray(meta.pins) ? meta.pins : [],
    reads: meta.reads && typeof meta.reads === "object" ? meta.reads : {},
    typing: freshTyping(meta.typing, now),
    now
  };
}

/* ---------- presence, typing, reads, pins, search ---------- */
const presenceTouched = new Map();
async function touchPresence(me, ts) {
  if (!me) return;
  ts = Math.max(0, Number(ts) || Date.now());
  const last = Number(presenceTouched.get(me) || 0);
  if (ts - last < 40000) return;
  presenceTouched.set(me, ts);
  try {
    if (useFirebase()) {
      await db().doc("users/" + me).set({ seen: ts }, { merge: true });
    } else {
      const u = parse(await r1("GET", "user:" + me));
      if (!u) return;
      u.seen = ts;
      await r1("SET", "user:" + me, JSON.stringify(u));
    }
  } catch (e) { presenceTouched.delete(me); }
}

async function setTyping(id, me, on) {
  const ts = on ? Date.now() : 0;
  if (useFirebase()) {
    await db().doc("rooms/" + id).update({ ["typing." + me]: ts });
    return;
  }
  const meta = parse(await r1("GET", "room:" + id + ":meta")) || {};
  meta.typing = Object.assign({}, meta.typing || {}, { [me]: ts });
  await r1("SET", "room:" + id + ":meta", JSON.stringify(meta));
}

async function markRead(id, me, s) {
  s = Math.max(0, Number(s) || 0);
  if (!s) return 0;
  if (useFirebase()) {
    let top = 0;
    await db().runTransaction(async tx => {
      const ref = db().doc("rooms/" + id);
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const d = snap.data();
      const max = Math.min(s, Number(d.seq) || s);
      const prev = Number((d.reads && d.reads[me]) || 0);
      if (prev >= max) { top = prev; return; }
      top = max;
      tx.update(ref, { ["reads." + me]: max });
    });
    return top;
  }
  const meta = parse(await r1("GET", "room:" + id + ":meta"));
  if (!meta) return 0;
  const max = Math.min(s, Number(await r1("GET", "room:" + id + ":seq")) || s);
  meta.reads = meta.reads || {};
  const prev = Number(meta.reads[me] || 0);
  if (prev >= max) return prev;
  meta.reads[me] = max;
  await r1("SET", "room:" + id + ":meta", JSON.stringify(meta));
  return max;
}

async function togglePin(id, me, msg) {
  const pin = { s: msg.s, u: msg.u, t: previewOf(msg).slice(0, 140), ts: Date.now(), by: me };
  if (useFirebase()) {
    let pins = [];
    await db().runTransaction(async tx => {
      const ref = db().doc("rooms/" + id);
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const cur = Array.isArray(snap.data().pins) ? snap.data().pins : [];
      const has = cur.some(p => p.s === msg.s);
      pins = has ? cur.filter(p => p.s !== msg.s) : cur.concat(pin).slice(-MAX_PINS);
      tx.update(ref, { pins });
    });
    return pins;
  }
  const meta = parse(await r1("GET", "room:" + id + ":meta")) || {};
  const cur = Array.isArray(meta.pins) ? meta.pins : [];
  const has = cur.some(p => p.s === msg.s);
  const pins = has ? cur.filter(p => p.s !== msg.s) : cur.concat(pin).slice(-MAX_PINS);
  meta.pins = pins;
  await r1("SET", "room:" + id + ":meta", JSON.stringify(meta));
  return pins;
}

async function searchMessages(id, q, max) {
  const needle = String(q || "").toLowerCase().trim().slice(0, 80);
  if (!needle) return [];
  let list = [];
  if (useFirebase()) {
    const snap = await db().collection("rooms/" + id + "/messages").orderBy("s", "desc").limit(250).get();
    list = snap.docs.map(x => x.data()).reverse();
  } else {
    const raw = (await r1("LRANGE", "room:" + id + ":msgs", -300, -1)) || [];
    list = raw.map(parse).filter(Boolean);
  }
  const out = [];
  for (const m of list) {
    if (!m || m.deleted) continue;
    const hay = (previewOf(m) + " " + String(m.t || "")).toLowerCase();
    if (hay.includes(needle)) out.push(m);
  }
  return out.slice(-(max || 40)).reverse();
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
  getUserByGoogleSub, setGoogleSub, renameUser,
  roomCount, isMember, members, membersOf, createDm, createGroup, joinRoom, leaveRoom,
  getRoom, groupAdmin, updateGroupProfile, addGroupMember, removeGroupMember,
  setGroupAdmin, rotateGroupCode, deleteGroup,
  claimCode, resolveCode, roomList,
  addMessage, findMessage, putMessage, addEvent, refreshLast, pollRoom,
  touchPresence, setTyping, markRead, togglePin, searchMessages,
  pushSignal, listSignals,
  putFile, getFile,
  getSetting, setSetting, savePushSub, listPushSubs, removePushSub,
  MAX_MEMBERS, MAX_ROOMS,
  _redis: { rx, r1 },
  _db: db
};
