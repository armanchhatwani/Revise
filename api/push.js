"use strict";
/* Web Push for Revise Desk chat alerts.
   Subscriptions are stored per account in chat storage. VAPID keys are read
   from the environment, or generated once and kept in the server-only meta
   collection so notifications work without extra setup. */
const webpush = require("web-push");
const STORE = require("./store.js");

const env = k => String(process.env[k] || "").trim();
let cached = null;

async function config() {
  if (cached) return cached;
  let pub = env("VAPID_PUBLIC_KEY"), priv = env("VAPID_PRIVATE_KEY");
  if (!pub || !priv) {
    let stored = await STORE.getSetting("push");
    if (!stored || !stored.publicKey || !stored.privateKey) {
      const keys = webpush.generateVAPIDKeys();
      stored = { publicKey: keys.publicKey, privateKey: keys.privateKey, ts: Date.now() };
      await STORE.setSetting("push", stored);
      /* Another cold instance may have written a different pair at the same
         moment. Read it back so every instance ends up with the same key. */
      const again = await STORE.getSetting("push");
      if (again && again.publicKey && again.privateKey) stored = again;
    }
    pub = stored.publicKey;
    priv = stored.privateKey;
  }
  const subject = env("VAPID_SUBJECT") || "mailto:revisedesk@revisedesk.vercel.app";
  webpush.setVapidDetails(subject, pub, priv);
  cached = { publicKey: pub, privateKey: priv, subject };
  return cached;
}

async function publicKey() {
  try { return (await config()).publicKey; } catch (e) { return ""; }
}

function cleanSubscription(sub) {
  if (!sub || typeof sub !== "object") return null;
  const endpoint = String(sub.endpoint || "");
  if (endpoint.length < 20 || endpoint.length > 4096) return null;
  let url;
  try { url = new URL(endpoint); } catch (e) { return null; }
  if (url.protocol !== "https:") return null;
  const keys = sub.keys || {};
  const p256dh = String(keys.p256dh || ""), auth = String(keys.auth || "");
  /* Browsers send a 65-byte P-256 key and a 16-byte auth secret, both
     base64url encoded. Reject other values so junk cannot fill storage. */
  if (!/^[A-Za-z0-9_-]{80,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,100}$/.test(auth)) return null;
  return { endpoint, keys: { p256dh, auth }, expirationTime: sub.expirationTime || null };
}

async function subscribe(me, sub) {
  const clean = cleanSubscription(sub);
  if (!clean) throw new Error("bad_subscription");
  return STORE.savePushSub(me, clean);
}

async function unsubscribe(me, endpoint) {
  const match = String(endpoint || "");
  const subs = await STORE.listPushSubs(me);
  const found = subs.filter(s => s.endpoint === match);
  for (const s of found) await STORE.removePushSub(me, s.id);
  return found.length;
}

async function deliver(user, payload) {
  const subs = await STORE.listPushSubs(user);
  if (!subs.length) return 0;
  await config();
  const body = JSON.stringify(payload || {});
  const isCall = !!(payload && (payload.call || payload.cancel));
  let sent = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body, {
        /* Keep a message notification for a day so a phone that was briefly
           offline or asleep still shows it when it reconnects. A call alert is
           only useful while the caller is still ringing; the caller sends
           repeated high-priority alerts and a cancel push when the call ends. */
        TTL: isCall ? 120 : 86400,
        timeout: 8000,
        urgency: isCall ? "high" : "normal"
      });
      sent++;
    } catch (e) {
      const code = Number(e && e.statusCode);
      /* The browser has thrown away the subscription. Remove it so future
         messages do not keep trying a dead endpoint. */
      if (code === 404 || code === 410) {
        try { await STORE.removePushSub(user, sub.id); } catch (err) {}
      }
    }
  }
  return sent;
}

async function notifyUsers(users, payload) {
  const list = [...new Set((users || []).filter(x => typeof x === "string" && x))];
  if (!list.length) return 0;
  let at = 0;
  const worker = async () => {
    let delivered = 0;
    while (at < list.length) {
      const who = list[at++];
      try { delivered += await deliver(who, payload); } catch (e) {}
    }
    return delivered;
  };
  const counts = await Promise.all(Array.from({ length: Math.min(6, list.length) }, worker));
  return counts.reduce((sum, n) => sum + n, 0);
}

module.exports = { config, publicKey, subscribe, unsubscribe, notifyUsers, cleanSubscription };
