"use strict";
/* Revise Desk chat: sign in, direct messages, group chats, media and calls.
   Talks to /api/chat (messages and WebRTC signalling) and /api/upload (Vercel Blob). */
(function () {
  const API_BASE = window.__REVISEDESK_API_BASE__ || "";
  const API = API_BASE + "/api/chat", UPLOAD = API_BASE + "/api/upload", TOKEN_KEY = "padhai-chat-v1", SEEN_KEY = "padhai-chat-seen-v1", PUSH_KEY = "padhai-push-key-v1", GUEST_KEY = "padhai-chat-guest-v1", HIDDEN_KEY = "padhai-chat-hidden-v1", PREFS_KEY = "padhai-chat-prefs-v1";
  const MAX_FILE = 3 * 1024 * 1024, MAX_VOICE_MS = 2 * 60 * 1000, TYPING_TTL = 8000;
  const NAME_RE = /^[a-z0-9_]{3,20}$/;
  const KIND_LABEL = { image: "📷 Photo", video: "🎬 Video", audio: "🎤 Voice message", file: "📎 File", poll: "📊 Poll" };
  const EMOJI = "😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😜 😝 🤪 🤗 🤭 🤫 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😮 😱 😨 😰 😥 😓 🤯 😳 🥺 😢 😭 😤 😠 😡 🤬 🤯 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 👻 💀 👽 🤖 💩 👍 👎 👌 ✌️ 🤞 🤟 🤘 👊 ✊ 👏 🙌 👐 🤲 🙏 💪 🫶 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ✨ ⭐ 🌟 🔥 💯 ✅ ❌ ⚠️ 📚 📖 ✏️ 📝 🎯 🏆 🥇 🎓 💡 🔔 ⏰ 📅 🚀 🌈 ☀️ 🌙 🍎 🍕 ☕".split(" ");

  const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "🎉", "👀", "💯", "✅", "🙌"];
  const STICKERS = ["😂", "❤️", "👍", "🔥", "🥳", "😎", "🤯", "🙏", "💯", "🎉", "😭", "🤝", "👏", "🚀", "✨", "💀", "🐐", "🧠", "📚", "☕", "😴", "🤓", "😤", "🥲"];

  const C = {
    ok: null, upload: null, token: "", name: "", profile: { name: "", display: "", bio: "", avatar: "" },
    rooms: [], cur: null, msgs: new Map(), seen: {},
    mode: "signin", panel: "", busy: false, sending: false, attach: null, rec: null, emoji: false, emojiTab: "emoji",
    search: "", edit: null, menu: 0, menuBelow: false, delConfirm: 0, ev: {},
    profileOpen: false, pending: null, avatarBusy: false, backend: "",
    groupOpen: false, groupInfo: null, groupDraft: null, groupBusy: false, groupAvatarBusy: false,
    groupConfirm: "", groupNew: "", pushOn: false, pushBusy: false, pendingRoom: "", googleClientId: "", guestCreds: null,
    typing: {}, reply: null, reactFor: 0, fwdMsg: null, fwdSel: [], fwdBusy: false, fwdError: "",
    pollOpen: false, pollDraft: null, pollBusy: false, pollError: "",
    searchOpen: false, searchQ: "", searchRes: [], searchBusy: false, searchErr: "",
    hidden: {}, prefs: { muted: {}, archived: {}, pinned: {} }, roomMenu: "", showArchived: false,
    typingSent: 0, highlight: 0, voteBusy: 0, infoMsg: 0, fmtOpen: false
  };
  let pollT = null, listT = null, sigT = null, typingTimer = null, typingStopT = null, searchT = null, highlightT = null;
  let hiddenAll = {}, prefsAll = {};
  try { hiddenAll = JSON.parse(localStorage.getItem(HIDDEN_KEY) || "{}") || {}; } catch (e) { hiddenAll = {}; }
  try { prefsAll = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") || {}; } catch (e) { prefsAll = {}; }
  function loadLocal() {
    if (!C.name) { C.hidden = {}; C.prefs = { muted: {}, archived: {}, pinned: {} }; return; }
    C.hidden = hiddenAll[C.name] && typeof hiddenAll[C.name] === "object" ? hiddenAll[C.name] : {};
    const p = prefsAll[C.name] && typeof prefsAll[C.name] === "object" ? prefsAll[C.name] : {};
    C.prefs = { muted: p.muted || {}, archived: p.archived || {}, pinned: p.pinned || {} };
  }
  function saveHiddenLocal() {
    if (!C.name) return;
    hiddenAll[C.name] = C.hidden;
    try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(hiddenAll)); } catch (e) {}
  }
  function savePrefsLocal() {
    if (!C.name) return;
    prefsAll[C.name] = C.prefs;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefsAll)); } catch (e) {}
  }
  const prefOn = (kind, id) => !!(C.prefs && C.prefs[kind] && C.prefs[kind][id]);
  function togglePref(kind, id) {
    if (!C.prefs[kind]) C.prefs[kind] = {};
    if (C.prefs[kind][id]) delete C.prefs[kind][id]; else C.prefs[kind][id] = true;
    savePrefsLocal();
  }
  const hiddenIds = roomId => Array.isArray(C.hidden[roomId]) ? C.hidden[roomId] : [];
  function hideMessage(roomId, s) {
    const list = hiddenIds(roomId).filter(x => x !== s);
    list.push(s);
    C.hidden[roomId] = list.slice(-500);
    saveHiddenLocal();
  }

  const CALL = {
    pc: null, stream: null, remote: null, room: "", peer: "", peerAvatar: "", callId: "", media: "audio", role: "",
    state: "idle", incoming: null, pendingIce: [], seen: new Set(), ringT: null, tickT: null, pushT: null, notifyT: null, startedAt: 0,
    muted: false, camOff: false
  };

  const view = () => location.hash.slice(1) === "chat";
  const nativeBackground = () => isNativeApp() && (document.hidden || window.__REVISEDESK_NATIVE_FOREGROUND__ === false);
  const foregroundActive = () => !document.hidden && !(isNativeApp() && window.__REVISEDESK_NATIVE_FOREGROUND__ === false);
  const appBackground = () => document.hidden || nativeBackground() || (isNativeApp() && typeof document.hasFocus === "function" && !document.hasFocus());
  const nativeAlertsOn = () => isNativeApp() && !!C.pushOn;
  const ERR = {
    bad_name: "Usernames use 3 to 20 letters, numbers or underscores.", bad_password: "Password needs at least 6 characters.",
    name_taken: "That username is taken. Try another.", bad_login: "Wrong username or password.", rate_limited: "Too many tries. Wait a minute.",
    no_user: "No one has that username yet.", bad_code: "That invite code is not valid.", group_full: "That group is full (50 people).",
    too_many_rooms: "You have reached the limit of 60 chats.", bad_group_name: "Give the group a name of at least 2 letters.",
    not_member: "You are not in that chat any more.", empty: "Type a message first.", not_configured: "Chat is not set up on this site yet.",
    network: "You are offline. Check your connection.", signed_out: "Please sign in again.",
    file_too_large: "That file is too big. Keep it under 3 MB.", bad_file: "That file type is not supported.",
    bad_attachment: "That attachment could not be sent.", upload_not_configured: "Attachments are not set up on this site yet.",
    upload_failed: "The upload failed. Try again.", bad_call: "The call could not connect.",
    not_owner: "You can only change your own messages.", not_found: "That message is no longer there.",
    deleted: "That message was already deleted.", bad_message: "That message could not be changed.",
    bad_avatar: "That profile photo could not be saved. Try a smaller image.",
    not_group: "That group is no longer available.", not_group_admin: "Only a group admin can do that.",
    not_group_owner: "Only the group owner can do that.", owner_leave: "The owner cannot leave. Delete the group or make someone else the owner first.",
    member_exists: "That person is already in the group.", cannot_remove_owner: "The group owner cannot be removed.",
    use_leave: "Use Leave group to remove yourself.", not_allowed: "Only the group owner can change another admin.",
    owner_admin: "The owner is always an admin.", bad_subscription: "This browser could not register for notifications.",
    push_not_configured: "Notifications are not available on this site right now.",
    google_not_configured: "Google sign-in is not set up on this site yet. Use a username or continue as guest.",
    google_failed: "Google sign-in could not be verified. Please try again.",
    google_conflict: "That Google account could not be linked. Try again or continue as guest.",
    not_guest: "Only guest accounts can use a guest password.",
    bad_poll: "A poll needs a question and at least two options.",
    bad_reaction: "That reaction could not be added.",
    try_again: "That did not work. Please try again."
  };
  const say = e => toast(ERR[e && e.code] || "Something went wrong. Try again.");

  try { const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); if (t && t.token) { C.token = t.token; C.name = t.name; } } catch (e) {}
  loadLocal();
  C.profile = { name: C.name, display: C.name, bio: "", avatar: "", guest: false };
  try { C.seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") || {}; } catch (e) {}
  try {
    const g = JSON.parse(localStorage.getItem(GUEST_KEY) || "null");
    if (g && typeof g.name === "string" && typeof g.password === "string" && g.name && g.password) C.guestCreds = g;
  } catch (e) {}
  function saveGuestCreds(name, password) {
    if (!name || !password) return;
    C.guestCreds = { name: String(name), password: String(password) };
    try { localStorage.setItem(GUEST_KEY, JSON.stringify(C.guestCreds)); } catch (e) {}
  }
  function clearGuestCreds() {
    C.guestCreds = null;
    try { localStorage.removeItem(GUEST_KEY); } catch (e) {}
  }
  try {
    const params = new URLSearchParams(location.search);
    if (params.get("room")) C.pendingRoom = params.get("room");
    if (params.has("room")) {
      params.delete("room");
      const q = params.toString();
      history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
    }
  } catch (e) {}
  const saveSeen = () => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(C.seen)); } catch (e) {} };

  async function request(path, body) {
    let res;
    try {
      res = await fetch(path, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, C.token ? { Authorization: "Bearer " + C.token } : {}), body: JSON.stringify(body) });
    } catch (e) { throw { code: "network" }; }
    let j = null; try { j = await res.json(); } catch (e) {}
    if (res.status === 401 && C.token && body.action !== "login") { signOut(true); throw { code: "signed_out" }; }
    if (!res.ok) throw { code: (j && j.error) || "upstream_error" };
    return j || {};
  }
  const api = body => request(API, body);
  const upload = body => request(UPLOAD, body);

  /* ---------- session ---------- */
  function resetTransient() {
    stopNativeCallAlert();
    C.rooms = []; C.cur = null; C.msgs = new Map(); C.panel = ""; C.search = ""; C.edit = null; C.menu = 0; C.delConfirm = 0; C.ev = {}; C.profileOpen = false; C.pending = null;
    C.groupOpen = false; C.groupInfo = null; C.groupDraft = null; C.groupConfirm = ""; C.groupNew = ""; C.pushOn = false;
    C.typing = {}; C.reply = null; C.reactFor = 0; C.fwdMsg = null; C.fwdSel = []; C.fwdBusy = false; C.fwdError = "";
    C.pollOpen = false; C.pollDraft = null; C.pollBusy = false; C.pollError = "";
    C.searchOpen = false; C.searchQ = ""; C.searchRes = []; C.searchBusy = false; C.searchErr = "";
    C.roomMenu = ""; C.showArchived = false; C.highlight = 0; C.typingSent = 0; C.voteBusy = 0; C.emoji = false; C.emojiTab = "emoji";
    C.infoMsg = 0; C.fmtOpen = false;
  }
  function setSession(j) {
    stopTyping(true);
    C.token = j.token; C.name = j.name;
    C.profile = j.profile || { name: j.name, display: j.name, bio: "", avatar: "", guest: !!j.guest };
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: j.token, name: j.name })); } catch (e) {}
    loadLocal(); resetTransient();
    refreshRooms().then(() => { startTimers(); return openPendingRoom(); }).catch(() => {}); refreshProfile(); syncPush().then(ok => { if (ok) render(); }).catch(() => {}); render();
  }
  function signOut(expired) {
    stopPush().catch(() => {});
    stopTyping(true);
    C.token = ""; C.name = ""; C.profile = { name: "", display: "", bio: "", avatar: "", guest: false };
    resetTransient(); loadLocal();
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
    if (CALL.state !== "idle" || CALL.incoming) endCall({ notify: false, silent: true });
    if (expired) toast("Please sign in again."); render(); updateDot();
  }

  /* ---------- data ---------- */
  async function refreshRooms() {
    if (!C.token) return;
    const before = new Map(C.rooms.map(r => [r.id, r]));
    try {
      const list = (await api({ action: "rooms" })).rooms || [];
      C.rooms = list.map(r => Object.assign({ reads: {}, pins: [], seen: 0 }, r));
    } catch (e) { return; }
    if (before.size) notifyRoomChanges(before);
    if (C.cur && !C.rooms.some(r => r.id === C.cur)) C.cur = null;
    updateDot(); if (view()) { renderList(); renderHead(); renderPins(); }
  }
  function notifyRoomChanges(before) {
    if (!C.token) return;
    for (const r of C.rooms) {
      const old = before.get(r.id);
      if (!old || !r.last || Number(r.seq) <= Number(old.seq) || r.last.u === C.name) continue;
      if (r.id === C.cur && view() && !appBackground()) continue;
      if (prefOn("muted", r.id) || prefOn("archived", r.id)) continue;
      const who = r.type === "group" ? (r.last.u || "Someone") : (r.display || r.name || "Someone");
      const title = r.type === "group" ? (r.name || "Group") : "New message from @" + who;
      const body = r.type === "group" ? who + ": " + (r.last.t || "") : (r.last.t || "");
      if (appBackground()) {
        if (isNativeApp()) {
          if (C.pushOn) NOTIFY.show(title, body, { tag: "room-" + r.id, data: { url: "./#chat", room: r.id } });
        } else if (!C.pushOn) {
          NOTIFY.show(title, body, { tag: "room-" + r.id, data: { url: "./#chat", room: r.id } });
        }
      } else {
        toast(title + ": " + String(r.last.t || "").slice(0, 90));
        NOTIFY.beep("message");
      }
    }
  }
  async function refreshProfile() {
    if (!C.token) return;
    try { const j = await api({ action: "me" }); if (j.profile) C.profile = j.profile; } catch (e) { return; }
    if (view()) render();
  }
  async function poll() {
    if (!C.token || !C.cur || C.busy) return;
    const id = C.cur; C.busy = true;
    try {
      const since = C.msgs.size ? Math.max(...C.msgs.keys()) : 0;
      const j = await api({ action: "poll", room: id, since, sinceEv: C.ev[id] || 0 });
      if (id !== C.cur) return;
      const room = C.rooms.find(x => x.id === id);
      let changed = false, listChanged = false, readsChanged = false;
      const apply = m => {
        if (!m) return;
        const old = C.msgs.get(m.s);
        if (old && old.editedAt === m.editedAt && old.deleted === m.deleted &&
            JSON.stringify(old.reactions || {}) === JSON.stringify(m.reactions || {}) &&
            JSON.stringify(old.poll || {}) === JSON.stringify(m.poll || {})) return;
        C.msgs.set(m.s, m); changed = true;
        if (room) {
          if (m.s > room.seq) { room.seq = m.s; listChanged = true; }
          if (room.last && room.last.ts === m.ts) { room.last = { u: m.u, t: previewOf(m).slice(0, 80), ts: m.ts }; listChanged = true; }
        }
      };
      for (const m of j.msgs || []) apply(m);
      for (const e of j.events || []) apply(e && e.msg);
      if (j.ev != null) C.ev[id] = Number(j.ev) || 0;
      if (room) {
        if (j.reads && typeof j.reads === "object") {
          const prev = JSON.stringify(room.reads || {});
          room.reads = j.reads;
          if (JSON.stringify(room.reads) !== prev) readsChanged = true;
        }
        if (Array.isArray(j.pins) && JSON.stringify(room.pins || []) !== JSON.stringify(j.pins)) {
          room.pins = j.pins; renderPins();
        }
      }
      C.typing[id] = j.typing && typeof j.typing === "object" ? j.typing : {};
      renderTyping();
      if (changed || readsChanged) { renderMsgs(); markSeen(); }
      if (listChanged) { renderList(); renderHead(); }
    } catch (e) { if (e.code === "not_member") { C.cur = null; render(); refreshRooms(); } }
    finally { C.busy = false; }
  }
  async function pollSignals() {
    if (!C.token) return;
    try { const j = await api({ action: "signals" }); if (j.signals && j.signals.length) handleSignals(j.signals); } catch (e) {}
  }
  function markSeen() {
    const r = C.rooms.find(x => x.id === C.cur); if (!r || !C.msgs.size) return;
    const top = Math.max(...C.msgs.keys());
    if ((C.seen[r.id] || 0) < top) { C.seen[r.id] = top; saveSeen(); updateDot(); renderList(); }
    r.reads = r.reads || {};
    if (Number(r.reads[C.name] || 0) < top) {
      r.reads[C.name] = top;
      if (C.token) api({ action: "read", room: r.id, s: top }).catch(() => {});
    }
  }
  const unread = r => Math.max(0, r.seq - (C.seen[r.id] || 0));
  function updateDot() {
    const n = C.rooms.reduce((a, r) => a + (r.id === C.cur || prefOn("muted", r.id) || prefOn("archived", r.id) ? 0 : (unread(r) > 0 ? 1 : 0)), 0);
    const d = $("#chatDot"); if (d) d.hidden = n === 0;
  }

  /* ---------- typing indicators ---------- */
  function typingNames(id) {
    const map = C.typing[id] || {}, now = Date.now();
    return Object.keys(map).filter(u => u !== C.name && Number(map[u] || 0) && now - Number(map[u]) < TYPING_TTL);
  }
  function renderTyping() {
    const el = $("#typingLine"); if (!el) return;
    const names = C.cur ? typingNames(C.cur) : [];
    if (!names.length) {
      el.hidden = true; el.textContent = "";
      if (typingTimer) { clearInterval(typingTimer); typingTimer = null; }
      return;
    }
    const r = C.rooms.find(x => x.id === C.cur);
    const label = r && r.type === "group" && names.length > 1
      ? names.slice(0, 3).map(n => "@" + n).join(", ") + (names.length > 3 ? " and others are typing…" : " are typing…")
      : "@" + names[0] + " is typing…";
    el.hidden = false; el.textContent = label;
    if (!typingTimer) typingTimer = setInterval(() => { renderTyping(); }, 1000);
  }
  function sendTypingOn() {
    if (!C.cur || !C.token) return;
    const now = Date.now();
    if (now - C.typingSent < 2500) return;
    C.typingSent = now;
    api({ action: "typing", room: C.cur, on: true }).catch(() => {});
  }
  function stopTyping(force) {
    clearTimeout(typingStopT); typingStopT = null;
    if (!C.cur || !C.token) { C.typingSent = 0; return; }
    if (!force && Date.now() - C.typingSent > 6000) { C.typingSent = 0; return; }
    if (C.typingSent) api({ action: "typing", room: C.cur, on: false }).catch(() => {});
    C.typingSent = 0;
  }
  function noteTyping() {
    if (!C.cur || C.edit || !C.token) return;
    sendTypingOn();
    clearTimeout(typingStopT);
    typingStopT = setTimeout(() => stopTyping(), 2600);
  }

  function startTimers() {
    stopTimers(); if (!C.token) return;
    /* Firestore bills per document read and has a daily free quota, so the
       Firebase backend polls less often than the legacy Redis one. */
    const fast = C.backend !== "firebase";
    const msgMs = fast ? 3000 : 6000;
    const listMs = () => {
      if (!foregroundActive() && nativeAlertsOn()) return fast ? 4000 : 6000;
      return fast ? (view() ? 8000 : 20000) : (view() ? 30000 : 90000);
    };
    const sigMs = busy => fast ? (busy ? 1200 : 2500) : (busy ? 1500 : 8000);
    const loop = () => { if (view() && foregroundActive()) poll(); pollT = setTimeout(loop, msgMs); };
    const list = () => { if (foregroundActive() || nativeAlertsOn()) refreshRooms(); listT = setTimeout(list, listMs()); };
    const sig = async () => {
      const busy = CALL.state !== "idle" || !!CALL.incoming;
      /* Calls must ring even when the user is reading the tutor or planner,
         and native apps keep checking for messages/calls in the background. */
      if (foregroundActive() || nativeAlertsOn()) await pollSignals();
      sigT = setTimeout(sig, busy ? (fast ? 1200 : 2500) : sigMs(false));
    };
    pollT = setTimeout(loop, msgMs); listT = setTimeout(list, fast ? 8000 : 15000); sigT = setTimeout(sig, fast ? 1200 : 1500);
  }
  function stopTimers() { clearTimeout(pollT); clearTimeout(listT); clearTimeout(sigT); }

  /* ---------- web push ---------- */
  const b64ToBytes = value => {
    const pad = "=".repeat((4 - value.length % 4) % 4);
    const raw = atob((value + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  };
  async function pushRegistration() {
    if (window.__REVISEDESK_NATIVE__ || !("serviceWorker" in navigator) || !("PushManager" in window)) return null;
    try {
      /* Never leave the Enable alerts button stuck if service-worker
         registration failed (a common iOS Safari case before install). */
      return await Promise.race([
        navigator.serviceWorker.ready,
        new Promise(resolve => setTimeout(() => resolve(null), 8000))
      ]);
    } catch (e) { return null; }
  }
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = () => {
    try { return navigator.standalone === true || matchMedia("(display-mode: standalone)").matches; } catch (e) { return false; }
  };
  const iosPushHint = "On iPhone or iPad, first tap Share → Add to Home Screen, open Revise Desk from the new icon, then enable alerts there.";
  let pushSyncing = null;
  function syncPush() {
    /* Session restore, the Enable alerts button and subscription-change
       messages can ask to sync at the same time. Share one in-flight run so
       the browser cannot create two push subscriptions for one device. */
    if (pushSyncing) return pushSyncing;
    pushSyncing = (async () => {
      if (!C.token) { C.pushOn = false; return false; }
      if (isNativeApp()) {
        let ok = false;
        try {
          const n = window.__REVISEDESK_NOTIFY__;
          ok = !!(n && n.supported() && NOTIFY.permission() === "granted");
        } catch (e) { ok = false; }
        C.pushOn = ok;
        return ok;
      }
      if (!("Notification" in window) || Notification.permission !== "granted") { C.pushOn = false; return false; }
      const reg = await pushRegistration();
      if (!reg) { C.pushOn = false; return false; }
      try {
        const j = await api({ action: "pushKey" });
        if (!j.key) { C.pushOn = false; return false; }
        let sub = await reg.pushManager.getSubscription();
        let savedKey = "";
        try { savedKey = localStorage.getItem(PUSH_KEY) || ""; } catch (e) {}
        /* If the server's VAPID key changed, the old subscription is useless and
           the push service rejects it. Replace it so alerts keep working. */
        if (sub && savedKey !== j.key) {
          try { await sub.unsubscribe(); } catch (e) {}
          sub = null;
        }
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(j.key) });
        const raw = sub.toJSON();
        await api({ action: "pushSub", sub: { endpoint: raw.endpoint, keys: raw.keys, expirationTime: raw.expirationTime || null } });
        try { localStorage.setItem(PUSH_KEY, j.key); } catch (e) {}
        C.pushOn = true;
        return true;
      } catch (e) { C.pushOn = false; return false; }
    })().finally(() => { pushSyncing = null; });
    return pushSyncing;
  }
  async function stopPush() {
    if (isNativeApp()) { C.pushOn = false; return; }
    const token = C.token; if (!token) return;
    const reg = await pushRegistration();
    if (!reg) return;
    try {
      const sub = await reg.pushManager.getSubscription();
      if (!sub) return;
      const endpoint = sub.endpoint;
      await fetch(API, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ action: "pushUnsub", endpoint }) }).catch(() => {});
      /* Remove this account from the server list but keep the browser
         subscription: another account on the same browser may still use it.
         Signing back in registers the same endpoint again. */
    } catch (e) {}
  }
  async function enablePush() {
    if (!C.token) { toast("Sign in to chat or continue as guest first, then enable message alerts."); return false; }
    if (isNativeApp()) {
      let perm = "denied";
      try { perm = await NOTIFY.request(); } catch (e) {}
      if (perm !== "granted") {
        toast(perm === "denied" ? "Notifications are blocked. Allow them in your device's notification settings." : "Notifications were not enabled.");
        return false;
      }
      const ok = await syncPush();
      if (ok) { startTimers(); render(); }
      toast(ok ? "Message and call alerts are on while Revise Desk is open, even when minimized." : "Could not enable notifications on this device.");
      return ok;
    }
    if (isIOS() && !isStandalone()) { toast(iosPushHint); return false; }
    if (!("Notification" in window) || !("PushManager" in window)) {
      toast("This browser does not support background notifications.");
      return false;
    }
    if (Notification.permission === "denied") { toast("Notifications are blocked. Allow them in your browser's site settings."); return false; }
    if (Notification.permission !== "granted") {
      let p = "denied";
      try { p = await Notification.requestPermission(); } catch (e) {}
      if (p !== "granted") { toast("Notifications were not enabled."); return false; }
    }
    try {
      const ok = await syncPush();
      if (ok) render();
      toast(ok ? "Message and call alerts are on, even when Revise Desk is closed." : (isIOS() && !isStandalone() ? iosPushHint : "Could not turn on background alerts for this browser."));
      return ok;
    } catch (e) { toast(ERR.bad_subscription); return false; }
  }

  async function openRoom(id) {
    if (id !== C.cur) { clearAttachment(); stopTyping(true); C.emoji = false; }
    C.cur = id; C.msgs = new Map(); C.panel = ""; C.search = ""; C.edit = null; C.menu = 0; C.delConfirm = 0;
    C.profileOpen = false; C.pending = null; C.groupOpen = false; C.groupInfo = null; C.groupDraft = null; C.groupConfirm = "";
    C.reply = null; C.reactFor = 0; C.fwdMsg = null; C.pollOpen = false; C.pollDraft = null; C.pollError = "";
    C.searchOpen = false; C.searchQ = ""; C.searchRes = []; C.searchBusy = false; C.searchErr = ""; C.roomMenu = ""; C.highlight = 0;
    C.infoMsg = 0; C.fmtOpen = false; C.showArchived = false;
    render();
    try {
      const j = await api({ action: "poll", room: id, since: 0 });
      if (C.cur !== id) return;
      for (const m of j.msgs || []) C.msgs.set(m.s, m);
      C.ev[id] = Number(j.ev) || 0;
      C.typing[id] = j.typing && typeof j.typing === "object" ? j.typing : {};
      const r = C.rooms.find(x => x.id === id);
      if (r) {
        if (j.reads && typeof j.reads === "object") r.reads = j.reads;
        if (Array.isArray(j.pins)) r.pins = j.pins;
      }
      renderMsgs(true); markSeen(); renderPins(); renderTyping();
    } catch (e) { say(e); }
    const t = $("#chatIn"); if (t && matchMedia("(min-width: 900px)").matches) t.focus();
  }
  async function openPendingRoom() {
    const id = C.pendingRoom; if (!id || !C.token) return;
    if (!C.rooms.some(r => r.id === id)) { await refreshRooms(); }
    if (!C.rooms.some(r => r.id === id)) return;
    C.pendingRoom = "";
    if (location.hash !== "#chat") location.hash = "chat";
    await openRoom(id);
  }

  /* ---------- actions ---------- */
  let googleScript = null, googleInitFor = "", authBusy = false, nativeAuthPending = null;
  const isNativeApp = () => !!window.__REVISEDESK_NATIVE__;
  function loadGoogle() {
    if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve(true);
    if (googleScript) return googleScript;
    googleScript = new Promise(resolve => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true; s.defer = true;
      s.onload = () => resolve(!!(window.google && window.google.accounts && window.google.accounts.id));
      s.onerror = () => { googleScript = null; resolve(false); };
      document.head.append(s);
    });
    return googleScript;
  }
  async function onGoogleCredential(resp) {
    const credential = resp && resp.credential;
    if (!credential) { toast("Google sign-in was cancelled."); return; }
    if (authBusy || C.token) return;
    authBusy = true;
    try { setSession(await api({ action: "google", credential })); }
    catch (er) { say(er); }
    finally { authBusy = false; }
  }
  function onNativeAuth(payload) {
    const p = payload || {};
    const credential = p.credential;
    if (nativeAuthPending && p.requestId && nativeAuthPending.id && p.requestId !== nativeAuthPending.id) return;
    if (nativeAuthPending) { clearTimeout(nativeAuthPending.timer); nativeAuthPending = null; }
    if (!credential) { toast("Google sign-in was cancelled."); return; }
    onGoogleCredential({ credential });
  }
  window.__revisedeskNativeAuth = onNativeAuth;
  (function drainNativeAuthQueue() {
    const q = window.__revisedeskAuthQueue__;
    if (Array.isArray(q) && q.length) {
      const items = q.splice(0, q.length);
      setTimeout(() => items.forEach(onNativeAuth), 0);
    }
  })();
  function startNativeGoogleAuth() {
    if (authBusy || C.token) return;
    if (!C.googleClientId) { toast(ERR.google_not_configured); return; }
    if (typeof window.__REVISEDESK_MAKE_AUTH_URL__ !== "function" || typeof window.__REVISEDESK_OPEN_AUTH__ !== "function") {
      toast(ERR.google_failed);
      return;
    }
    const req = window.__REVISEDESK_MAKE_AUTH_URL__();
    if (!req || !req.url || !req.requestId) { toast(ERR.google_failed); return; }
    if (nativeAuthPending) { clearTimeout(nativeAuthPending.timer); nativeAuthPending = null; }
    nativeAuthPending = {
      id: req.requestId,
      timer: setTimeout(() => {
        if (nativeAuthPending && nativeAuthPending.id === req.requestId) {
          nativeAuthPending = null;
          toast("Google sign-in timed out. Try again.");
        }
      }, 10 * 60 * 1000)
    };
    toast("Opening Google sign-in…");
    if (!window.__REVISEDESK_OPEN_AUTH__(req.url, req.requestId)) {
      clearTimeout(nativeAuthPending.timer);
      nativeAuthPending = null;
      toast(ERR.google_failed);
    }
  }
  async function mountGoogleButton() {
    if (isNativeApp()) return;
    const el = $("#googleBtn"); if (!el || !C.googleClientId) return;
    const loaded = await loadGoogle();
    if (!$("#googleBtn") || C.token) return;
    if (!loaded) {
      el.replaceChildren(h("span", { class: "small muted" }, "Google sign-in could not load. Check your connection or use a username."));
      return;
    }
    try {
      if (googleInitFor !== C.googleClientId) {
        window.google.accounts.id.initialize({
          client_id: C.googleClientId, callback: onGoogleCredential,
          auto_select: false, cancel_on_tap_outside: true, ux_mode: "popup"
        });
        googleInitFor = C.googleClientId;
      }
      el.replaceChildren();
      window.google.accounts.id.renderButton(el, {
        theme: "outline", size: "large", text: "continue_with", shape: "pill", width: 280
      });
    } catch (e) {
      el.replaceChildren(h("span", { class: "small muted" }, "Google sign-in is unavailable right now. Use a username or guest mode."));
    }
  }
  function authDivider() { return h("div", { class: "auth-or", role: "separator" }, h("span", {}, "or")); }
  function googleAuth() {
    if (isNativeApp()) {
      const action = C.googleClientId ? startNativeGoogleAuth : () => toast(ERR.google_not_configured);
      return h("button", { class: "btn ghost google-btn native-google-btn", type: "button", id: C.googleClientId ? "googleBtn" : null, onclick: action },
        h("span", { class: "gmark", "aria-hidden": "true" }, "G"), "Continue with Google");
    }
    if (C.googleClientId) return h("div", { class: "google-btn-wrap", id: "googleBtn" });
    return h("button", { class: "btn ghost google-btn", type: "button", onclick: () => toast(ERR.google_not_configured) },
      h("span", { class: "gmark", "aria-hidden": "true" }, "G"), "Continue with Google");
  }
  async function guestAuth() {
    if (authBusy || C.token) return;
    authBusy = true;
    try {
      /* The guest button creates an account the first time, then signs back
         in to that saved account instead of making a new one every visit. */
      const saved = C.guestCreds;
      if (saved) {
        try {
          const j = await api({ action: "login", name: saved.name, password: saved.password });
          setSession(j);
          toast("Signed in to your saved guest account.");
          return;
        } catch (er) {
          if (er && er.code === "bad_login") { clearGuestCreds(); toast("Saved guest login no longer works. Creating a new guest account."); }
          else { say(er); return; }
        }
      }
      const j = await api({ action: "guest" });
      if (j.password) saveGuestCreds(j.name, j.password);
      setSession(j);
      toast("Guest account created. Save your login from Your profile.");
      setTimeout(() => { if (!C.profileOpen && C.token) openProfile(); }, 80);
    } catch (er) { say(er); }
    finally { authBusy = false; }
  }
  async function createGuestPassword() {
    if (!C.token) return;
    try {
      const j = await api({ action: "guestPassword" });
      if (j.password) {
        saveGuestCreds(j.name || C.name, j.password);
        toast("Guest password created. Keep it somewhere safe.");
        render();
      }
    } catch (er) { say(er); }
  }
  async function copyGuestValue(value) {
    try { await navigator.clipboard.writeText(String(value)); toast("Copied."); }
    catch (e) { toast(String(value)); }
  }
  async function submitAuth(e) {
    e.preventDefault(); const f = e.target, btn = $("button[type=submit]", f); btn.disabled = true;
    try { setSession(await api({ action: C.mode === "signin" ? "login" : "register", name: f.u.value, password: f.p.value })); }
    catch (er) { say(er); } finally { btn.disabled = false; }
  }
  async function submitPanel(e) {
    e.preventDefault(); const v = e.target.v.value.trim(); if (!v) return; const btn = $("button[type=submit]", e.target); btn.disabled = true;
    try {
      let j;
      if (C.panel === "dm") j = await api({ action: "startDm", to: v });
      else if (C.panel === "new") j = await api({ action: "createGroup", name: v });
      else j = await api({ action: "joinGroup", code: v });
      await refreshRooms(); C.panel = ""; await openRoom(j.id);
      if (j.code) toast("Group created. Invite code: " + j.code);
    } catch (er) { say(er); } finally { btn.disabled = false; }
  }

  const previewOf = m => {
    if (!m) return "";
    if (m.deleted) return "Message deleted";
    if (m.kind === "poll") return "📊 " + String((m.poll && m.poll.q) || "Poll");
    if (m.sticker) return "Sticker " + String(m.t || "");
    if (m.kind && m.kind !== "text") return (KIND_LABEL[m.kind] || "📎 File") + (m.t ? ": " + m.t : "");
    return String(m.t || "");
  };
  const fmtSize = n => { n = Number(n) || 0; return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB" : (n / 1048576).toFixed(1) + " MB"; };
  const fmtClock = s => Math.floor(s / 60) + ":" + String(Math.max(0, Math.floor(s % 60))).padStart(2, "0");
  const safeBlob = u => {
    try {
      const x = new URL(String(u), location.href);
      if (x.pathname === "/api/file" && /^[a-f0-9]{32}$/.test(x.searchParams.get("id") || "")) {
        const base = window.__REVISEDESK_API_BASE__ || "";
        if (base && x.origin !== location.origin) return x.origin === new URL(base).origin ? base + x.pathname + x.search : "";
        if (x.origin === location.origin) return base ? base + x.pathname + x.search : x.pathname + x.search;
      }
      return x.protocol === "https:" && x.hostname.endsWith(".public.blob.vercel-storage.com") && x.pathname.startsWith("/chat/") ? x.href : "";
    } catch (e) { return ""; }
  };
  const isOnlineSeen = ts => { ts = Number(ts) || 0; return ts > 0 && Date.now() - ts < 70000; };
  const dmOnline = r => !!(r && r.type === "dm" && r.name !== C.name && isOnlineSeen(r.seen));
  function fmtSeen(ts) {
    ts = Number(ts) || 0; if (!ts) return "";
    if (isOnlineSeen(ts)) return "online";
    const d = new Date(ts), n = new Date();
    const hm = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (d.toDateString() === n.toDateString()) return "last seen today at " + hm;
    const y = new Date(n.getTime() - 864e5);
    if (d.toDateString() === y.toDateString()) return "last seen yesterday at " + hm;
    return "last seen " + d.toLocaleDateString([], { day: "numeric", month: "short" });
  }
  function avatar(url, name, cls, online) {
    const safe = safeBlob(url);
    return h("span", { class: "av" + (cls ? " " + cls : "") + (online ? " online" : ""), "aria-hidden": "true" },
      safe ? h("img", { src: safe, alt: "" }) : initial(name),
      online ? h("span", { class: "presence-dot", title: "Online" }) : null);
  }
  const MD_RE = /```([\s\S]+?)```|`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|\*([^*\n]+)\*|_([^_\n]+)_|(https?:\/\/[^\s<>"']+)|(@[a-z0-9_]{3,20})/gi;
  function formatText(text) {
    const frag = document.createDocumentFragment();
    const s = String(text == null ? "" : text);
    let last = 0, m;
    MD_RE.lastIndex = 0;
    while ((m = MD_RE.exec(s))) {
      if (m.index > last) frag.append(s.slice(last, m.index));
      if (m[1] != null) frag.append(h("pre", { class: "md-pre" }, m[1].replace(/^\n+|\n+$/g, "")));
      else if (m[2] != null) frag.append(h("code", { class: "md-code" }, m[2]));
      else if (m[3] != null || m[4] != null) frag.append(h("strong", {}, m[3] != null ? m[3] : m[4]));
      else if (m[5] != null) frag.append(h("s", {}, m[5]));
      else if (m6Or(m)) frag.append(h("em", {}, m[6] != null ? m[6] : m[7]));
      else if (m[8] != null) {
        const url = m[8].replace(/[.,;:!?)\]]+$/, "");
        frag.append(h("a", { class: "msg-link", href: url, target: "_blank", rel: "noopener noreferrer" }, url));
        if (url.length < m[8].length) frag.append(m[8].slice(url.length));
      } else if (m[9] != null) frag.append(h("span", { class: "mention" }, m[9]));
      last = MD_RE.lastIndex;
    }
    if (last < s.length) frag.append(s.slice(last));
    return frag;
  }
  function m6Or(m) { return m[6] != null || m[7] != null; }
  const labelOf = r => r && r.type === "dm" ? (r.display && r.display !== r.name ? r.display : "@" + r.name) : (r && r.name) || "Chat";

  function file64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => { const s = String(r.result || ""); resolve(s.slice(s.indexOf(",") + 1)); };
      r.onerror = () => reject({ code: "upload_failed" });
      r.readAsDataURL(file);
    });
  }

  async function send() {
    const t = $("#chatIn"); if (!t) return;
    const text = t.value.trim();
    if (C.rec) { toast("Tap ■ to stop the voice recording first."); return; }
    if (!C.cur || C.sending) return;
    if (C.edit) {
      if (!text) { toast("Type the new message first."); return; }
      C.sending = true; setSending(true);
      try {
        const j = await api({ action: "edit", room: C.cur, s: C.edit.s, text });
        const old = C.msgs.get(j.msg.s);
        C.msgs.set(j.msg.s, j.msg);
        if (old) { const r = C.rooms.find(x => x.id === C.cur); if (r && r.last && r.last.ts === old.ts) r.last = { u: j.msg.u, t: previewOf(j.msg).slice(0, 80), ts: j.msg.ts }; }
        C.edit = null; C.menu = 0; t.value = ""; renderList(); renderMsgs(true); renderEditBar(); updateSendLabel(); toast("Message updated.");
      } catch (er) { say(er); }
      finally { C.sending = false; setSending(false); if (t) t.focus(); }
      return;
    }
    if (!text && !C.attach) { toast("Type a message or attach a file."); return; }
    C.sending = true; setSending(true);
    const reply = C.reply, att = C.attach;
    if (C.edit || att || text) stopTyping(true);
    try {
      let extra = {};
      if (att) {
        if (att.file.size > MAX_FILE) throw { code: "file_too_large" };
        const up = await upload({ name: att.file.name || "file", type: att.file.type || "", size: att.file.size, data: await file64(att.file) });
        extra = { kind: att.kind, url: up.url, name: up.name, size: up.size, mime: up.type, dur: att.dur || 0 };
      }
      const payload = Object.assign({ action: "send", room: C.cur, text }, extra);
      if (reply) payload.replyTo = { s: reply.s, u: reply.u, t: reply.t };
      const j = await api(payload);
      t.value = ""; if (C.attach === att) clearAttachment(); C.emoji = false;
      if (C.reply === reply) { C.reply = null; renderReply(); }
      C.msgs.set(j.msg.s, j.msg);
      const r = C.rooms.find(x => x.id === C.cur);
      if (r) { r.seq = Math.max(r.seq, j.msg.s); r.last = { u: j.msg.u, t: previewOf(j.msg).slice(0, 80), ts: j.msg.ts }; }
      markSeen(); renderList(); renderMsgs(true); renderEmoji(); renderAttachBar();
    } catch (er) { say(er); }
    finally { C.sending = false; setSending(false); if (t) t.focus(); }
  }
  async function sendSticker(sticker) {
    if (!C.cur || C.sending || C.edit) { if (C.edit) toast("Cancel editing first."); return; }
    if (C.rec) { toast("Tap ■ to stop the voice recording first."); return; }
    C.sending = true; C.emoji = false; renderEmoji(); setSending(true);
    stopTyping(true);
    try {
      const j = await api({ action: "send", room: C.cur, text: sticker, sticker: true });
      C.msgs.set(j.msg.s, j.msg);
      const r = C.rooms.find(x => x.id === C.cur);
      if (r) { r.seq = Math.max(r.seq, j.msg.s); r.last = { u: j.msg.u, t: previewOf(j.msg).slice(0, 80), ts: j.msg.ts }; }
      markSeen(); renderList(); renderMsgs(true);
    } catch (er) { say(er); }
    finally { C.sending = false; setSending(false); }
  }
  function setSending(on) { const b = $("#chatSend"); if (b) { b.disabled = on; b.textContent = on ? "Saving…" : C.edit ? "Save" : "Send"; } }
  function updateSendLabel() { const b = $("#chatSend"); if (b && !C.sending) b.textContent = C.edit ? "Save" : "Send"; }
  function renderEditBar() {
    const bar = $("#editBar"); if (!bar) return;
    bar.hidden = !C.edit;
    if (!C.edit) { bar.replaceChildren(); return; }
    bar.replaceChildren(h("span", {}, h("b", {}, "Editing message"), " · changes show for everyone"), h("button", { class: "linkbtn", type: "button", onclick: cancelEdit }, "Cancel"));
  }
  function beginEdit(m) {
    if (!m || m.u !== C.name || m.deleted) return;
    C.edit = { s: m.s, text: m.t || "", draft: m.t || "" };
    C.menu = 0; C.delConfirm = 0; C.emoji = false; clearAttachment();
    renderMsgs(); renderEmoji(); renderEditBar(); updateSendLabel();
    const t = $("#chatIn");
    if (t) { t.value = C.edit.draft; t.focus(); try { t.setSelectionRange(t.value.length, t.value.length); } catch (e) {} }
  }
  function cancelEdit() {
    C.edit = null; C.menu = 0; C.delConfirm = 0;
    const t = $("#chatIn"); if (t) t.value = "";
    renderEditBar(); updateSendLabel(); renderMsgs();
  }
  async function deleteMsg(m) {
    if (!m || m.u !== C.name) return;
    C.menu = 0; C.delConfirm = 0;
    try {
      const j = await api({ action: "delete", room: C.cur, s: m.s });
      C.msgs.set(m.s, j.msg || { s: m.s, u: m.u, ts: m.ts, deleted: true });
      const r = C.rooms.find(x => x.id === C.cur);
      if (r && r.last && r.last.ts === m.ts) r.last = { u: m.u, t: "Message deleted", ts: m.ts };
      renderList(); renderMsgs(true);
    } catch (er) { say(er); }
  }

  async function leave() {
    const r = C.rooms.find(x => x.id === C.cur); if (!r) return;
    if (!$("#leaveBtn").dataset.sure) { const b = $("#leaveBtn"); b.dataset.sure = "1"; b.textContent = "Tap again to leave"; setTimeout(() => { b.dataset.sure = ""; b.textContent = "Leave"; }, 3500); return; }
    try { await api({ action: "leave", room: r.id }); C.cur = null; await refreshRooms(); render(); toast("You left the chat."); } catch (er) { say(er); }
  }
  async function showMembers() {
    try {
      const j = await api({ action: "members", room: C.cur }); const r = C.rooms.find(x => x.id === C.cur);
      const info = (r && r.code ? "Invite code " + r.code + " · " : "") + "Members: " + j.members.join(", ");
      const el = $("#chatInfo"); if (el) { el.textContent = info; el.title = info; }
    } catch (er) { say(er); }
  }

  const normName = v => String(v || "").trim().replace(/^@/, "").toLowerCase();
  async function startContact(to) {
    to = normName(to);
    if (!NAME_RE.test(to)) { toast(ERR.bad_name); return; }
    try {
      const j = await api({ action: "startDm", to });
      C.search = ""; await refreshRooms(); await openRoom(j.id);
    } catch (er) { say(er); }
  }
  function searchHit(q) {
    q = normName(q);
    return C.rooms.find(r => String(r.name || "").toLowerCase() === q ||
      (r.type === "dm" && String(r.display || "").toLowerCase() === q)) || null;
  }
  function searchEnter(e) {
    if (e.key === "Escape") { C.search = ""; e.target.value = ""; renderList(); return; }
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = normName(C.search), hit = searchHit(q);
    if (hit) { C.search = ""; openRoom(hit.id); return; }
    if (NAME_RE.test(q)) startContact(q);
    else toast(ERR.bad_name);
  }

  /* ---------- attachments ---------- */
  async function normalizeFile(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= 2.4 * 1024 * 1024) return file;
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
      const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.82));
      URL.revokeObjectURL(url);
      if (blob && blob.size < file.size) return new File([blob], (file.name || "photo").replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
      return file;
    } catch (e) { return file; }
  }
  function pickFile() {
    if (C.edit) { toast("Cancel editing first."); return; }
    if (C.upload === false) { toast(ERR.upload_not_configured); return; }
    const inp = h("input", { type: "file", accept: "image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip", style: "display:none" });
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; inp.remove(); if (!f) return;
      setAttachment(await normalizeFile(f));
    };
    document.body.append(inp); inp.click();
  }
  function setAttachment(file, kind, dur) {
    clearAttachment();
    if (file.size > MAX_FILE) { toast(ERR.file_too_large); return; }
    const k = kind || (/^image\//.test(file.type) ? "image" : /^video\//.test(file.type) ? "video" : /^audio\//.test(file.type) ? "audio" : "file");
    C.attach = { file, kind: k, dur: dur || 0, url: URL.createObjectURL(file) };
    C.emoji = false; renderAttachBar(); renderEmoji();
  }
  function clearAttachment() {
    if (C.attach && C.attach.url) { try { URL.revokeObjectURL(C.attach.url); } catch (e) {} }
    C.attach = null; renderAttachBar();
  }
  function renderAttachBar() {
    const bar = $("#attachBar"); if (!bar) return;
    if (C.rec) {
      bar.hidden = false;
      bar.replaceChildren(h("span", { class: "rec-dot", "aria-hidden": "true" }, "●"), h("span", {}, "Recording voice message · " + fmtClock((Date.now() - C.rec.started) / 1000)),
        h("button", { class: "linkbtn danger", type: "button", onclick: () => stopRecording() }, "Stop"));
      return;
    }
    const a = C.attach;
    if (!a) { bar.hidden = true; bar.replaceChildren(); return; }
    bar.hidden = false;
    const thumb = a.kind === "image" ? h("img", { class: "attach-thumb", src: a.url, alt: "" }) : h("span", { class: "attach-ico", "aria-hidden": "true" }, a.kind === "video" ? "🎬" : a.kind === "audio" ? "🎤" : "📎");
    bar.replaceChildren(thumb,
      h("span", { class: "attach-meta" }, h("b", {}, a.file.name || "File"), h("span", { class: "small muted" }, fmtSize(a.file.size) + (a.dur ? " · " + fmtClock(a.dur / 1000) : ""))),
      h("button", { class: "linkbtn danger", type: "button", title: "Remove attachment", onclick: () => clearAttachment() }, "Remove"));
  }
  function renderMic() {
    const b = $("#micBtn"); if (!b) return;
    const on = !!C.rec;
    b.classList.toggle("recording", on); b.setAttribute("aria-pressed", String(on));
    b.title = on ? "Stop recording" : "Record a voice message"; b.textContent = on ? "■" : "🎤";
  }
  function stopRecording() { if (C.rec) C.rec.stop(); }
  async function toggleRecording() {
    if (C.edit) { toast("Cancel editing first."); return; }
    if (C.upload === false) { toast(ERR.upload_not_configured); return; }
    if (C.rec) { stopRecording(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast("Voice recording is not supported in this browser."); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { toast("Allow microphone access to record a voice message."); return; }
    let rec;
    try {
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "";
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch (e) { stream.getTracks().forEach(t => t.stop()); toast("Voice recording is not supported in this browser."); return; }
    const chunks = [], started = Date.now();
    const tick = setInterval(() => renderAttachBar(), 500);
    const stop = () => { if (!C.rec) return; try { if (rec.state !== "inactive") rec.stop(); } catch (e) {} };
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      clearInterval(tick); stream.getTracks().forEach(t => t.stop());
      const dur = Date.now() - started;
      C.rec = null; renderMic();
      if (dur < 600 || !chunks.length) { renderAttachBar(); toast("Too short. Hold on a little longer."); return; }
      const type = (rec.mimeType || "audio/webm").split(";")[0];
      const ext = /mp4/.test(type) ? "m4a" : "webm";
      const blob = new Blob(chunks, { type });
      if (blob.size > MAX_FILE) { renderAttachBar(); toast(ERR.file_too_large); return; }
      setAttachment(new File([blob], "voice-" + Date.now() + "." + ext, { type }), "audio", dur);
    };
    C.rec = { rec, stream, started, stop };
    try { rec.start(250); } catch (e) { C.rec = null; clearInterval(tick); stream.getTracks().forEach(t => t.stop()); renderMic(); toast("Could not start recording."); return; }
    renderMic(); renderAttachBar();
    setTimeout(() => { if (C.rec && C.rec.rec === rec) stop(); }, MAX_VOICE_MS);
  }

  /* ---------- emoji and stickers ---------- */
  function renderEmoji() {
    const p = $("#emojiPop"); if (!p) return;
    p.hidden = !C.emoji;
    if (!C.emoji) { p.replaceChildren(); return; }
    const tab = C.emojiTab === "stickers" ? "stickers" : "emoji";
    const tabs = h("div", { class: "emoji-tabs" },
      h("button", { class: "emoji-tab" + (tab === "emoji" ? " on" : ""), type: "button", "aria-pressed": String(tab === "emoji"), onclick: () => { C.emojiTab = "emoji"; renderEmoji(); } }, "Emoji"),
      h("button", { class: "emoji-tab" + (tab === "stickers" ? " on" : ""), type: "button", "aria-pressed": String(tab === "stickers"), onclick: () => { C.emojiTab = "stickers"; renderEmoji(); } }, "Stickers"));
    const grid = tab === "stickers"
      ? h("div", { class: "sticker-grid" }, STICKERS.map(e => h("button", { class: "sticker-item", type: "button", title: "Send sticker " + e, "aria-label": "Send sticker " + e, onclick: () => sendSticker(e) }, e)))
      : h("div", { class: "emoji-grid" }, EMOJI.map(e => h("button", { class: "emoji", type: "button", "aria-label": "Insert " + e, onclick: () => insertEmoji(e) }, e)));
    p.replaceChildren(tabs, grid);
  }
  function insertEmoji(e) {
    const t = $("#chatIn"); if (!t) return;
    const s = t.selectionStart == null ? t.value.length : t.selectionStart;
    const en = t.selectionEnd == null ? s : t.selectionEnd;
    t.value = t.value.slice(0, s) + e + t.value.slice(en);
    t.focus(); const pos = s + e.length;
    try { t.setSelectionRange(pos, pos); } catch (err) {}
    C.emoji = false; renderEmoji();
  }

  /* ---------- profile ---------- */
  async function squareAvatar(file) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw { code: "bad_file" };
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      if (!side) throw new Error("empty");
      const c = document.createElement("canvas");
      c.width = 320; c.height = 320;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 320, 320);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 320, 320);
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.84));
      if (!blob) throw new Error("empty");
      return new File([blob], "avatar.jpg", { type: "image/jpeg" });
    } catch (e) {
      throw { code: "bad_file" };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function avatarPicked(input) {
    const file = input.files && input.files[0]; input.value = "";
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast("Choose a JPG, PNG or WebP photo."); return; }
    C.avatarBusy = true; render();
    try {
      const small = await squareAvatar(file);
      const up = await upload({ name: small.name, type: small.type, size: small.size, data: await file64(small), persist: true });
      if (!C.pending) return;
      C.pending.avatar = up.url;
      toast("Photo uploaded. Tap Save profile.");
    } catch (er) { say(er); }
    finally { C.avatarBusy = false; render(); }
  }
  function openProfile() {
    if (!C.token) { toast("Sign in to chat first."); return; }
    C.groupOpen = false; C.groupInfo = null; C.groupDraft = null;
    C.pending = { username: C.name, display: C.profile.display || C.profile.name || C.name, bio: C.profile.bio || "", avatar: C.profile.avatar || "" };
    C.profileOpen = true; C.panel = ""; C.menu = 0; render();
    setTimeout(() => { const el = $("#profileUsername") || $("#profileName"); if (el) el.focus(); }, 40);
  }
  function closeProfile() {
    C.profileOpen = false; C.pending = null; C.avatarBusy = false; render();
  }
  async function applyAccountRename(j, oldName) {
    const newName = j.name;
    const mapRoom = id => {
      if (!id || id[0] !== "d") return id;
      const parts = id.slice(2).split("~");
      if (!parts.includes(oldName)) return id;
      return "d_" + parts.map(x => x === oldName ? newName : x).sort().join("~");
    };
    if (C.cur) C.cur = mapRoom(C.cur);
    if (C.pendingRoom) C.pendingRoom = mapRoom(C.pendingRoom);
    for (const k of Object.keys(C.seen || {})) {
      const nk = mapRoom(k);
      if (nk !== k) { C.seen[nk] = C.seen[k]; delete C.seen[k]; }
    }
    saveSeen();
    C.token = j.token; C.name = newName;
    C.profile = j.profile || Object.assign({}, C.profile, { name: newName });
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: j.token, name: newName })); } catch (e) {}
    if (C.guestCreds && C.guestCreds.name === oldName) saveGuestCreds(newName, C.guestCreds.password);
    if (oldName && newName && oldName !== newName) {
      if (hiddenAll[oldName]) { hiddenAll[newName] = hiddenAll[oldName]; delete hiddenAll[oldName]; try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(hiddenAll)); } catch (e) {} }
      if (prefsAll[oldName]) { prefsAll[newName] = prefsAll[oldName]; delete prefsAll[oldName]; try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefsAll)); } catch (e) {} }
      loadLocal();
    }
    if (CALL.room && CALL.room[0] === "d") CALL.room = mapRoom(CALL.room);
    C.msgs = new Map(); C.ev = {};
    C.groupOpen = false; C.groupInfo = null; C.groupDraft = null; C.groupConfirm = ""; C.groupNew = "";
    await refreshRooms();
    if (C.cur && C.rooms.some(r => r.id === C.cur)) await openRoom(C.cur);
    render();
  }
  async function saveProfile(e) {
    e.preventDefault();
    if (C.avatarBusy) { toast("Wait for the photo to finish uploading."); return; }
    const p = C.pending || {};
    const username = normName(p.username);
    if (!NAME_RE.test(username)) { toast(ERR.bad_name); return; }
    const btn = $("button[type=submit]", e.target); if (btn) btn.disabled = true;
    const oldName = C.name;
    try {
      const j = await api({ action: "saveProfile", username, display: p.display || "", bio: p.bio || "", avatar: p.avatar || "" });
      if (j.token && j.name && j.name !== oldName) {
        C.profileOpen = false; C.pending = null;
        await applyAccountRename(j, oldName);
        toast("Username changed to @" + C.name + ". Your chats were kept.");
        return;
      }
      C.profile = j.profile || C.profile; C.profileOpen = false; C.pending = null;
      await refreshRooms(); render(); toast("Profile updated.");
    } catch (er) { say(er); if (btn) btn.disabled = false; }
  }
  function profileModal() {
    const p = C.pending || { display: "", bio: "", avatar: "" };
    const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/gif", style: "display:none", onchange: e => avatarPicked(e.target) });
    const isGuest = !!C.profile.guest;
    const creds = C.guestCreds && C.guestCreds.name === C.name ? C.guestCreds : null;
    const credRow = (label, value) => h("div", { class: "guest-cred" },
      h("span", { class: "small muted" }, label),
      h("code", {}, value),
      h("button", { class: "linkbtn", type: "button", onclick: () => copyGuestValue(value) }, "Copy"));
    const guestBox = isGuest ? h("div", { class: "guest-access" },
      h("h3", {}, "Guest login"),
      h("p", { class: "small muted" }, "This guest account is saved on this browser. Keep the username and password below to sign back in after signing out or clearing site data."),
      creds ? h("div", { class: "guest-creds" },
        credRow("Username", creds.name),
        credRow("Password", creds.password)) :
        h("div", { class: "guest-creds" },
          h("p", { class: "small muted" }, "No password is saved for this guest account yet."),
          h("button", { class: "btn ghost sm", type: "button", onclick: createGuestPassword }, "Create a guest password")),
      h("p", { class: "small muted" }, "Treat this password like any other account password. It can be used to sign in to this guest account.")) : null;
    return h("div", { class: "profile-overlay", role: "dialog", "aria-modal": "true", "aria-labelledby": "profileTitle",
      onclick: e => { if (e.target === e.currentTarget) closeProfile(); } },
      h("form", { class: "profile-card", onsubmit: saveProfile },
        h("div", { class: "profile-head" },
          h("h2", { id: "profileTitle" }, "Your profile"),
          h("button", { class: "iconbtn", type: "button", title: "Close", "aria-label": "Close profile", onclick: closeProfile }, "✕")),
        h("div", { class: "profile-photo" },
          avatar(p.avatar, p.display || C.name, "xl"),
          h("div", { class: "row" },
            h("button", { class: "btn ghost sm", type: "button", disabled: C.avatarBusy, onclick: () => file.click() }, C.avatarBusy ? "Uploading…" : "Change photo"),
            p.avatar ? h("button", { class: "linkbtn danger", type: "button", onclick: () => { p.avatar = ""; render(); } }, "Remove") : null),
          h("p", { class: "small muted" }, "A square photo looks best. JPG, PNG or WebP.")),
        file,
        h("div", {},
          h("label", { class: "lbl", for: "profileUsername" }, "Username"),
          h("input", { class: "in", id: "profileUsername", name: "username", maxlength: "20", autocomplete: "username", autocapitalize: "none", spellcheck: "false", value: p.username != null ? p.username : C.name, oninput: e => { p.username = e.target.value; } }),
          h("p", { class: "small muted", style: "margin:4px 0 0" }, "3–20 letters, numbers or underscores. Changing it keeps your chats and rejects a username someone already uses.")),
        h("div", {},
          h("label", { class: "lbl", for: "profileName" }, "Display name"),
          h("input", { class: "in", id: "profileName", name: "display", maxlength: "40", autocomplete: "nickname", value: p.display || "", oninput: e => { p.display = e.target.value; } })),
        h("div", {},
          h("label", { class: "lbl", for: "profileBio" }, "Bio"),
          h("textarea", { class: "in", id: "profileBio", name: "bio", rows: "3", maxlength: "160", placeholder: "Class 10 · loves maths and badminton", oninput: e => { p.bio = e.target.value; } }, p.bio || "")),
        guestBox,
        h("div", { class: "profile-actions" },
          h("button", { class: "btn ghost", type: "button", onclick: closeProfile }, "Cancel"),
          h("button", { class: "btn", type: "submit" }, "Save profile"))));
  }

  /* ---------- group info and admins ---------- */
  async function loadGroupInfo() {
    const id = C.cur; if (!id) return;
    C.groupBusy = true; render();
    try {
      const j = await api({ action: "groupInfo", room: id });
      if (C.cur !== id || !C.groupOpen) return;
      C.groupInfo = j;
      C.groupDraft = { name: j.room.name || "", bio: j.room.bio || "", avatar: j.room.avatar || "" };
    } catch (e) {
      say(e); C.groupOpen = false; C.groupInfo = null; C.groupDraft = null;
    } finally {
      C.groupBusy = false;
      if (C.groupOpen) render();
    }
  }
  function openGroupInfo() {
    const r = C.rooms.find(x => x.id === C.cur);
    if (!r || r.type !== "group") return;
    C.profileOpen = false; C.pending = null;
    C.groupOpen = true; C.groupInfo = null; C.groupDraft = null; C.groupConfirm = ""; C.groupNew = "";
    render(); loadGroupInfo();
  }
  function closeGroupInfo() {
    C.groupOpen = false; C.groupInfo = null; C.groupDraft = null; C.groupConfirm = ""; C.groupNew = "";
    C.groupBusy = false; C.groupAvatarBusy = false; render();
  }
  async function groupAvatarPicked(input) {
    const file = input.files && input.files[0]; input.value = "";
    if (!file || !C.groupDraft) return;
    if (!/^image\//.test(file.type)) { toast("Choose a JPG, PNG or WebP photo."); return; }
    C.groupAvatarBusy = true; render();
    try {
      const small = await squareAvatar(file);
      const up = await upload({ name: small.name, type: small.type, size: small.size, data: await file64(small), persist: true });
      if (!C.groupDraft) return;
      C.groupDraft.avatar = up.url;
      toast("Group photo uploaded. Tap Save group profile.");
    } catch (er) { say(er); }
    finally { C.groupAvatarBusy = false; render(); }
  }
  async function saveGroup(e) {
    e.preventDefault();
    if (!C.groupInfo || !C.groupDraft) return;
    const name = String(C.groupDraft.name || "").trim();
    if (name.length < 2) { toast(ERR.bad_group_name); return; }
    C.groupBusy = true; render();
    try {
      await api({ action: "saveGroupProfile", room: C.cur, name, bio: C.groupDraft.bio || "", avatar: C.groupDraft.avatar || "" });
      await refreshRooms();
      await loadGroupInfo();
      toast("Group profile updated.");
    } catch (er) { say(er); C.groupBusy = false; render(); }
  }
  async function addGroupMember(e) {
    e.preventDefault();
    const inp = $("#groupAddName"); const name = normName(inp && inp.value);
    if (!NAME_RE.test(name)) { toast(ERR.bad_name); return; }
    C.groupBusy = true; render();
    try {
      await api({ action: "addGroupMember", room: C.cur, name });
      C.groupNew = "";
      await loadGroupInfo();
      toast("@" + name + " was added to the group.");
    } catch (er) { say(er); C.groupBusy = false; render(); }
  }
  async function removeGroupMember(name) {
    if (C.groupConfirm !== name) {
      C.groupConfirm = name; render();
      setTimeout(() => { if (C.groupConfirm === name) { C.groupConfirm = ""; render(); } }, 4000);
      return;
    }
    C.groupConfirm = ""; C.groupBusy = true; render();
    try {
      await api({ action: "removeGroupMember", room: C.cur, name });
      await refreshRooms();
      await loadGroupInfo();
      toast("@" + name + " was removed from the group.");
    } catch (er) { say(er); C.groupBusy = false; render(); }
  }
  async function toggleGroupAdmin(name, admin) {
    C.groupBusy = true; render();
    try {
      await api({ action: "setGroupAdmin", room: C.cur, name, admin });
      await loadGroupInfo();
      toast(admin ? "@" + name + " is now an admin." : "@" + name + " is no longer an admin.");
    } catch (er) { say(er); C.groupBusy = false; render(); }
  }
  async function rotateGroupInvite() {
    C.groupBusy = true; render();
    try {
      const j = await api({ action: "rotateGroupCode", room: C.cur });
      if (C.groupInfo) C.groupInfo.room.code = j.code;
      await refreshRooms();
      await loadGroupInfo();
      toast("New invite code: " + j.code);
    } catch (er) { say(er); C.groupBusy = false; render(); }
  }
  async function copyGroupCode() {
    const code = C.groupInfo && C.groupInfo.room && C.groupInfo.room.code;
    if (!code) return;
    try { await navigator.clipboard.writeText(code); toast("Invite code copied."); }
    catch (e) { toast("Invite code: " + code); }
  }
  async function leaveCurrentGroup() {
    if (C.groupConfirm !== "__leave") {
      C.groupConfirm = "__leave"; render();
      setTimeout(() => { if (C.groupConfirm === "__leave") { C.groupConfirm = ""; render(); } }, 4000);
      return;
    }
    C.groupConfirm = ""; C.groupBusy = true; render();
    try {
      await api({ action: "leave", room: C.cur });
      C.groupOpen = false; C.groupInfo = null; C.cur = null;
      await refreshRooms(); render(); toast("You left the group.");
    } catch (er) { say(er); C.groupBusy = false; render(); }
  }
  async function deleteCurrentGroup() {
    if (C.groupConfirm !== "__delete") {
      C.groupConfirm = "__delete"; render();
      setTimeout(() => { if (C.groupConfirm === "__delete") { C.groupConfirm = ""; render(); } }, 4000);
      return;
    }
    C.groupConfirm = ""; C.groupBusy = true; render();
    try {
      await api({ action: "deleteGroup", room: C.cur });
      C.groupOpen = false; C.groupInfo = null; C.groupDraft = null; C.cur = null;
      await refreshRooms(); render(); toast("Group deleted.");
    } catch (er) { say(er); C.groupBusy = false; render(); }
  }
  function groupModal() {
    const info = C.groupInfo, d = C.groupDraft || {};
    const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/gif", style: "display:none", onchange: e => groupAvatarPicked(e.target) });
    const head = h("div", { class: "profile-head" },
      h("h2", { id: "groupTitle" }, "Group info"),
      h("button", { class: "iconbtn", type: "button", title: "Close", "aria-label": "Close group info", onclick: closeGroupInfo }, "✕"));
    if (!info) {
      return h("div", { class: "profile-overlay", role: "dialog", "aria-modal": "true", "aria-labelledby": "groupTitle", onclick: e => { if (e.target === e.currentTarget) closeGroupInfo(); } },
        h("div", { class: "profile-card" }, head, h("p", { class: "muted" }, C.groupBusy ? "Loading group…" : "Group details are not available.")));
    }
    const canEdit = !!info.canEdit, owner = !!info.isOwner;
    const shared = h("div", { class: "group-overview" },
      avatar(d.avatar, d.name || info.room.name, "xl"),
      h("div", { class: "group-overview-meta" },
        h("b", {}, d.name || info.room.name),
        h("span", { class: "small muted" }, info.room.memberCount + " member" + (info.room.memberCount === 1 ? "" : "s") + (owner ? " · you own this group" : canEdit ? " · you are an admin" : " · group")),
        h("span", { class: "small muted" }, String(info.room.bio || ""))));
    const profileFields = canEdit ? h("div", { class: "group-edit" },
      h("label", { class: "lbl", for: "groupName" }, "Group name"),
      h("input", { class: "in", id: "groupName", maxlength: "40", value: d.name || "", oninput: e => { d.name = e.target.value; } }),
      h("label", { class: "lbl", for: "groupBio" }, "Description"),
      h("textarea", { class: "in", id: "groupBio", rows: "2", maxlength: "160", placeholder: "What is this group for?", oninput: e => { d.bio = e.target.value; } }, d.bio || ""),
      h("div", { class: "row" },
        h("button", { class: "btn ghost sm", type: "button", disabled: C.groupAvatarBusy, onclick: () => file.click() }, C.groupAvatarBusy ? "Uploading…" : "Change group photo"),
        d.avatar ? h("button", { class: "linkbtn danger", type: "button", onclick: () => { d.avatar = ""; render(); } }, "Remove photo") : null),
      file) : null;

    const codeRow = info.room.code ? h("div", { class: "group-code" },
      h("div", {}, h("span", { class: "small muted" }, "Invite code"), h("b", { class: "code" }, info.room.code)),
      h("div", { class: "row" },
        h("button", { class: "btn ghost sm", type: "button", onclick: copyGroupCode }, "Copy"),
        canEdit ? h("button", { class: "btn ghost sm", type: "button", disabled: C.groupBusy, onclick: rotateGroupInvite }, "New code") : null)) : null;

    const memberRows = (info.members || []).map(p => {
      const canRemove = p.role !== "owner" && p.name !== C.name && (owner || (canEdit && p.role === "member"));
      const canRole = info.canManageAdmins && p.role !== "owner";
      return h("li", { class: "member-row" },
        avatar(p.avatar, p.name, "sm"),
        h("span", { class: "member-meta" }, h("b", {}, p.display || p.name), h("span", { class: "small muted" }, "@" + p.name)),
        h("span", { class: "tag member-role " + p.role }, p.role),
        canRole ? h("button", { class: "linkbtn", type: "button", disabled: C.groupBusy, onclick: () => toggleGroupAdmin(p.name, p.role !== "admin") }, p.role === "admin" ? "Remove admin" : "Make admin") : null,
        canRemove ? h("button", { class: "linkbtn danger", type: "button", disabled: C.groupBusy, onclick: () => removeGroupMember(p.name) }, C.groupConfirm === p.name ? "Confirm remove" : "Remove") : null);
    });

    const addForm = canEdit ? h("form", { class: "row group-add", onsubmit: addGroupMember },
      h("input", { class: "in", id: "groupAddName", placeholder: "Add by username", maxlength: "20", autocomplete: "off", autocapitalize: "none", spellcheck: "false", value: C.groupNew || "", oninput: e => { C.groupNew = e.target.value; } }),
      h("button", { class: "btn sm", type: "submit", disabled: C.groupBusy }, "Add member")) : null;

    return h("div", { class: "profile-overlay", role: "dialog", "aria-modal": "true", "aria-labelledby": "groupTitle", onclick: e => { if (e.target === e.currentTarget) closeGroupInfo(); } },
      h("div", { class: "profile-card group-card" }, head, shared,
        canEdit ? h("form", { onsubmit: saveGroup }, profileFields,
          h("div", { class: "profile-actions" }, h("button", { class: "btn sm", type: "submit", disabled: C.groupBusy }, C.groupBusy ? "Saving…" : "Save group profile"))) : null,
        codeRow,
        h("div", { class: "group-section" }, h("h3", {}, "Members"), h("ul", { class: "member-list" }, memberRows), addForm),
        h("div", { class: "profile-actions group-actions" },
          h("button", { class: "btn ghost", type: "button", onclick: closeGroupInfo }, "Close"),
          owner ? h("button", { class: "btn ghost danger", type: "button", disabled: C.groupBusy, onclick: deleteCurrentGroup }, C.groupConfirm === "__delete" ? "Tap again to delete" : "Delete group") :
            h("button", { class: "btn ghost danger", type: "button", disabled: C.groupBusy, onclick: leaveCurrentGroup }, C.groupConfirm === "__leave" ? "Tap again to leave" : "Leave group"))));
  }

  /* ---------- WebRTC calls ---------- */
  const callSupported = () => !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const rndId = () => {
    try { return (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "").slice(0, 32); }
    catch (e) { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
  };
  function postSignal(room, callId, media, type, extra) {
    return api(Object.assign({ action: "signal", room, type, callId, media }, extra || {})).catch(() => {});
  }
  const sendSignal = (type, extra) => CALL.room && CALL.callId ? postSignal(CALL.room, CALL.callId, CALL.media, type, extra) : Promise.resolve();
  function stopCallRingPush() {
    clearInterval(CALL.pushT); CALL.pushT = null;
  }
  function stopNativeCallAlert() {
    if (CALL.notifyT) { clearInterval(CALL.notifyT); CALL.notifyT = null; }
  }
  function showNativeCallNotification() {
    if (!isNativeApp() || !C.pushOn || !CALL.incoming || !CALL.callId) return;
    NOTIFY.show("Incoming " + (CALL.media === "video" ? "video" : "voice") + " call",
      "@" + CALL.peer + " is calling you on Revise Desk.", {
        tag: "call-" + CALL.callId,
        requireInteraction: true,
        data: { room: CALL.room, call: true, callId: CALL.callId, url: "./#chat" }
      });
  }
  function syncNativeCallAlert() {
    if (!isNativeApp() || !C.pushOn || !CALL.incoming) { stopNativeCallAlert(); return; }
    if (appBackground()) {
      showNativeCallNotification();
      if (!CALL.notifyT) CALL.notifyT = setInterval(() => {
        if (!CALL.incoming || !C.pushOn) { stopNativeCallAlert(); return; }
        if (appBackground()) showNativeCallNotification();
      }, 4000);
    } else {
      stopNativeCallAlert();
      if (CALL.callId) NOTIFY.cancel("call-" + CALL.callId);
    }
  }
  async function clearCallNotification(callId) {
    if (!callId) return;
    if (isNativeApp()) {
      stopNativeCallAlert();
      try { NOTIFY.cancel("call-" + callId); } catch (e) {}
      return;
    }
    if (!("serviceWorker" in navigator)) return;
    try {
      const reg = await pushRegistration();
      if (!reg || !reg.getNotifications) return;
      const list = await reg.getNotifications({ tag: "call-" + callId });
      for (const n of list) { try { n.close(); } catch (e) {} }
    } catch (e) {}
  }

  function setupPeer(stream) {
    if (CALL.pc) { try { CALL.pc.close(); } catch (e) {} }
    CALL.remote = new MediaStream();
    const pc = new RTCPeerConnection({ iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] });
    CALL.pc = pc;
    stream.getTracks().forEach(t => pc.addTrack(t, stream));
    pc.ontrack = e => {
      if (e.streams && e.streams[0]) {
        e.streams[0].getTracks().forEach(t => { if (!CALL.remote.getTracks().some(x => x.id === t.id)) CALL.remote.addTrack(t); });
      } else if (!CALL.remote.getTracks().some(x => x.id === e.track.id)) CALL.remote.addTrack(e.track);
      renderCall();
    };
    pc.onicecandidate = e => {
      if (!e.candidate) return;
      const c = e.candidate;
      sendSignal("ice", { candidate: { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex } });
    };
    pc.onconnectionstatechange = () => {
      if (CALL.pc !== pc) return;
      if (pc.connectionState === "connected") {
        clearTimeout(CALL.ringT); CALL.ringT = null;
        stopCallRingPush();
        if (CALL.state !== "active") { CALL.state = "active"; CALL.startedAt = Date.now(); startCallTick(); renderCall(); }
      } else if (pc.connectionState === "failed" && CALL.state !== "idle") {
        endCall({ notify: false, silent: true }); toast("Call disconnected.");
      }
    };
    return pc;
  }
  async function flushIce() {
    if (!CALL.pc) return;
    const q = CALL.pendingIce; CALL.pendingIce = [];
    for (const c of q) { try { await CALL.pc.addIceCandidate(c); } catch (e) {} }
  }

  async function startCall(media) {
    const r = C.rooms.find(x => x.id === C.cur);
    if (!r || r.type !== "dm") { toast("Calls work in direct messages."); return; }
    if (r.name === C.name) { toast("Calls need another person."); return; }
    if (CALL.state !== "idle" || CALL.incoming) { toast("You are already in a call."); return; }
    if (!callSupported()) { toast("Calls are not supported in this browser."); return; }
    const isVideo = media === "video";
    Object.assign(CALL, { room: r.id, peer: r.name, peerAvatar: r.avatar || "", callId: rndId(), media: isVideo ? "video" : "audio", role: "caller", state: "calling", incoming: null, pendingIce: [], startedAt: 0, muted: false, camOff: false });
    renderCall();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: isVideo });
      if (CALL.state !== "calling") { stream.getTracks().forEach(t => t.stop()); return; }
      CALL.stream = stream; setupPeer(stream); renderCall();
      const offer = await CALL.pc.createOffer();
      await CALL.pc.setLocalDescription(offer);
      await sendSignal("offer", { sdp: offer.sdp });
      /* The first push goes out with the offer. Repeat it while the call is
         still ringing so a closed-app device keeps alerting even though web
         push cannot start its own custom ringtone in the background. */
      stopCallRingPush();
      CALL.pushT = setInterval(() => {
        if (CALL.state !== "calling" || !CALL.room || !CALL.callId) { stopCallRingPush(); return; }
        api({ action: "ring", room: CALL.room, callId: CALL.callId, media: CALL.media }).catch(() => {});
      }, 4000);
      CALL.ringT = setTimeout(() => {
        if (CALL.state === "calling") { endCall({ notify: true, silent: true }); toast("No answer. Try again later."); }
      }, 45000);
    } catch (e) {
      stopCallRingPush();
      if (CALL.state !== "idle") endCall({ notify: false, silent: true });
      toast(isVideo ? "Allow camera and microphone access to make a video call." : "Allow microphone access to make a voice call.");
    }
  }

  function handleSignals(list) {
    for (const s of list) {
      if (!s || !s.id || CALL.seen.has(s.id)) continue;
      CALL.seen.add(s.id);
      if (s.type === "offer") {
        if (Date.now() - s.ts > 60000) continue;
        if (CALL.state !== "idle" || CALL.incoming) { postSignal(s.room, s.callId, s.media, "decline"); continue; }
        const peerRoom = C.rooms.find(x => x.id === s.room) || {};
        Object.assign(CALL, { room: s.room, peer: s.from, peerAvatar: peerRoom.avatar || "", callId: s.callId, media: s.media === "video" ? "video" : "audio", role: "callee", state: "ringing", incoming: s, pendingIce: [], startedAt: 0, muted: false, camOff: false });
        clearTimeout(CALL.ringT);
        CALL.ringT = setTimeout(() => {
          if (CALL.incoming && CALL.callId === s.callId) { endCall({ notify: false, silent: true }); toast("Missed call."); }
        }, 45000);
        renderCall();
        syncNativeCallAlert();
        try { const ring = window.NEO_RING || window.REVISE_RING; if (ring) ring.start(); } catch (e) {}
        if (!peerRoom.avatar) refreshRooms().then(() => {
          const r = C.rooms.find(x => x.id === CALL.room);
          if (r && r.avatar) CALL.peerAvatar = r.avatar;
          renderCall();
        }).catch(() => {});
        continue;
      }
      if (s.room !== CALL.room || s.callId !== CALL.callId) continue;
      if (s.type === "answer") {
        if (CALL.role === "caller" && CALL.pc && CALL.state === "calling") {
          stopCallRingPush();
          CALL.pc.setRemoteDescription({ type: "answer", sdp: s.sdp }).then(flushIce).then(() => {
            if (CALL.state === "calling") { CALL.state = "active"; CALL.startedAt = Date.now(); clearTimeout(CALL.ringT); startCallTick(); renderCall(); }
          }).catch(() => {});
        }
      } else if (s.type === "ice") {
        if (CALL.pc && CALL.pc.remoteDescription) CALL.pc.addIceCandidate(s.candidate).catch(() => {});
        else CALL.pendingIce.push(s.candidate);
      } else if (s.type === "decline") {
        if (CALL.state === "calling") { endCall({ notify: false, silent: true }); toast("@" + s.from + " declined the call."); }
      } else if (s.type === "hangup") {
        if (CALL.state !== "idle" || CALL.incoming) { endCall({ notify: false, silent: true }); toast("Call ended."); }
      }
    }
  }

  async function acceptCall() {
    const inc = CALL.incoming; if (!inc) return;
    clearCallNotification(inc.callId);
    try { const ring = window.NEO_RING || window.REVISE_RING; if (ring) ring.stop(); } catch (e) {}
    const isVideo = inc.media === "video";
    if (C.cur !== inc.room) openRoom(inc.room);
    CALL.incoming = null; CALL.state = "connecting"; renderCall();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: isVideo });
      if (CALL.state !== "connecting") { stream.getTracks().forEach(t => t.stop()); return; }
      CALL.stream = stream; setupPeer(stream); renderCall();
      await CALL.pc.setRemoteDescription({ type: "offer", sdp: inc.sdp });
      await flushIce();
      const ans = await CALL.pc.createAnswer();
      await CALL.pc.setLocalDescription(ans);
      await sendSignal("answer", { sdp: ans.sdp });
    } catch (e) {
      endCall({ notify: true, silent: true });
      toast(isVideo ? "Allow camera and microphone access to answer." : "Allow microphone access to answer.");
    }
  }

  function declineCall() {
    const room = CALL.room, callId = CALL.callId, media = CALL.media, had = !!CALL.incoming;
    clearCallNotification(callId);
    endCall({ notify: false, silent: true });
    if (had && room && callId) postSignal(room, callId, media, "decline");
    toast("Call declined.");
  }

  function endCall(opts) {
    opts = opts || {};
    const was = CALL.state, room = CALL.room, callId = CALL.callId, media = CALL.media;
    const notify = opts.notify !== false && was !== "idle" && !!room && !!callId;
    if (callId) clearCallNotification(callId);
    stopNativeCallAlert();
    clearTimeout(CALL.ringT); clearInterval(CALL.tickT); stopCallRingPush(); CALL.ringT = null; CALL.tickT = null;
    try { const ring = window.NEO_RING || window.REVISE_RING; if (ring) ring.stop(); } catch (e) {}
    if (CALL.stream) { try { CALL.stream.getTracks().forEach(t => t.stop()); } catch (e) {} }
    if (CALL.pc) { try { CALL.pc.close(); } catch (e) {} }
    Object.assign(CALL, { pc: null, stream: null, remote: null, room: "", peer: "", peerAvatar: "", callId: "", media: "audio", role: "", state: "idle", incoming: null, pendingIce: [], pushT: null, notifyT: null, startedAt: 0, muted: false, camOff: false });
    renderCall();
    if (notify) postSignal(room, callId, media, "hangup");
    if (!opts.silent && was !== "idle") toast("Call ended.");
  }
  function toggleMute() {
    if (!CALL.stream) return;
    const t = CALL.stream.getAudioTracks()[0]; if (!t) return;
    t.enabled = !t.enabled; CALL.muted = !t.enabled; renderCall();
  }
  function toggleCam() {
    if (!CALL.stream) return;
    const t = CALL.stream.getVideoTracks()[0]; if (!t) return;
    t.enabled = !t.enabled; CALL.camOff = !t.enabled; renderCall();
  }
  function callStatus() {
    if (CALL.state === "calling") return "Calling…";
    if (CALL.state === "connecting") return "Connecting…";
    if (CALL.state === "active") return "In call · " + fmtClock((Date.now() - (CALL.startedAt || Date.now())) / 1000);
    return "";
  }
  function startCallTick() {
    clearInterval(CALL.tickT);
    CALL.tickT = setInterval(() => { const el = $("#callStatusText"); if (el) el.textContent = callStatus(); }, 1000);
  }
  function initial(n) { return String(n || "?").trim().slice(0, 1).toUpperCase() || "?"; }
  function callAvatar() {
    const safe = safeBlob(CALL.peerAvatar || "");
    return h("div", { class: "call-avatar" }, safe ? h("img", { src: safe, alt: "" }) : initial(CALL.peer));
  }
  function callControls(isVideo) {
    return h("div", { class: "call-bar" },
      h("div", { class: "call-who" }, h("b", {}, "@" + CALL.peer), h("span", { class: "small", id: "callStatusText" }, callStatus())),
      h("div", { class: "call-btns" },
        h("button", { class: "callbtn", type: "button", title: CALL.muted ? "Unmute" : "Mute", "aria-label": CALL.muted ? "Unmute" : "Mute", onclick: toggleMute }, CALL.muted ? "🔇" : "🎙️"),
        isVideo ? h("button", { class: "callbtn", type: "button", title: CALL.camOff ? "Turn camera on" : "Turn camera off", "aria-label": CALL.camOff ? "Turn camera on" : "Turn camera off", onclick: toggleCam }, CALL.camOff ? "📷" : "🎥") : null,
        h("button", { class: "callbtn end", type: "button", onclick: () => endCall({ notify: true }) }, "End")));
  }
  function renderCall() {
    let root = $("#callRoot");
    if (!root) { root = h("div", { class: "call-root", id: "callRoot" }); document.body.append(root); }
    const show = CALL.state !== "idle" || !!CALL.incoming;
    root.hidden = !show; document.body.classList.toggle("calling", show);
    if (!show) { root.replaceChildren(); return; }
    if (CALL.incoming) {
      root.replaceChildren(h("div", { class: "call-card incoming" },
        callAvatar(),
        h("h2", {}, "Incoming " + (CALL.media === "video" ? "video" : "voice") + " call"),
        h("p", { class: "muted" }, "@" + CALL.peer),
        h("div", { class: "call-btns" },
          h("button", { class: "btn ghost", type: "button", onclick: declineCall }, "Decline"),
          h("button", { class: "btn hi", type: "button", onclick: acceptCall }, "Accept"))));
      return;
    }
    const isVideo = CALL.media === "video";
    const card = h("div", { class: "call-card " + (isVideo ? "video" : "voice") });
    if (isVideo) {
      const rv = h("video", { class: "call-remote", autoplay: true, playsinline: true });
      if (CALL.remote && CALL.remote.getTracks().length) rv.srcObject = CALL.remote;
      const lv = h("video", { class: "call-local", autoplay: true, playsinline: true, muted: true });
      if (CALL.stream) lv.srcObject = CALL.stream;
      const hasRemote = !!(CALL.remote && CALL.remote.getVideoTracks().length);
      card.classList.toggle("has-remote", hasRemote);
      card.append(rv, h("div", { class: "call-overlay" }, callAvatar(), h("b", {}, "@" + CALL.peer)), lv, callControls(true));
    } else {
      const ra = h("audio", { autoplay: true, playsinline: true });
      if (CALL.remote) ra.srcObject = CALL.remote;
      card.append(ra, callAvatar(), h("h2", {}, "@" + CALL.peer), callControls(false));
    }
    root.replaceChildren(card);
  }

  /* ---------- render ---------- */
  const fmtTime = ts => { const d = new Date(ts), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };
  const input = (id, label, type, extra) => [h("label", { class: "lbl", for: id }, label), h("input", Object.assign({ class: "in", id, name: id === "au" ? "u" : "p", type, required: true, autocomplete: "off" }, extra || {}))];

  function render() {
    const root = $("#chatRoot"); if (!root) return;
    if (C.ok === null) { root.replaceChildren(h("p", { class: "muted" }, "Checking chat…")); return; }
    if (!C.ok) { root.replaceChildren(h("div", { class: "empty" }, h("b", {}, "Chat is not available yet"), "The site owner has not switched it on. Everything else still works.")); return; }
    if (!C.token) {
      const f = h("form", { class: "authform", onsubmit: submitAuth },
        h("div", { class: "chips", role: "group", "aria-label": "Sign in or create account" },
          ["signin", "register"].map(m => h("button", { class: "chip", type: "button", "aria-pressed": String(C.mode === m), onclick: () => { C.mode = m; render(); } }, m === "signin" ? "Sign in" : "Create account"))),
        ...input("au", "Username", "text", { maxlength: "20", autocapitalize: "none", spellcheck: "false", autocomplete: "username" }),
        ...input("ap", "Password", "password", { minlength: "6", maxlength: "100", autocomplete: C.mode === "signin" ? "current-password" : "new-password" }),
        h("button", { class: "btn", type: "submit" }, C.mode === "signin" ? "Sign in" : "Create account"));
      const alt = h("div", { class: "auth-alt" },
        authDivider(),
        googleAuth(),
        h("button", { class: "btn ghost guest-btn", type: "button", onclick: guestAuth }, C.guestCreds ? "Sign in as saved guest" : "Continue as guest"),
        h("p", { class: "small muted" }, C.guestCreds
          ? "Signs back in to the guest account saved on this browser. Manage its username and password from Your profile after signing in."
          : "Creates a guest account with a saved username and password so you can chat right away and still sign back in later. No email needed."));
      root.replaceChildren(h("div", { class: "authbox" },
        h("h2", {}, "Chat with classmates"),
        h("p", { class: "muted", style: "margin:4px 0 14px" }, "Message one person or make a study group."),
        f, alt,
        h("p", { class: "small muted", style: "margin-top:12px" }, "Your username is what friends search for. Be kind, and never share your address, phone number or password in chat."),
        h("p", { class: "small muted" }, "By continuing you agree to the ",
          h("a", { href: "privacy.html", target: "_blank", rel: "noopener" }, "Privacy policy"), " and ",
          h("a", { href: "terms.html", target: "_blank", rel: "noopener" }, "Terms of use"), ".")));
      setTimeout(mountGoogleButton, 0);
      return;
    }
    const panel = C.panel ? h("form", { class: "panelform", onsubmit: submitPanel },
      h("label", { class: "lbl", for: "panelIn" }, C.panel === "dm" ? "Contact's username" : C.panel === "new" ? "Group name" : "Invite code (6 characters)"),
      h("div", { class: "row" }, h("input", { class: "in", id: "panelIn", name: "v", maxlength: C.panel === "join" ? "6" : "40", autocomplete: "off", autocapitalize: C.panel === "new" ? "sentences" : "none", required: true }),
        h("button", { class: "btn sm", type: "submit" }, C.panel === "dm" ? "Open chat" : C.panel === "new" ? "Create" : "Join"),
        h("button", { class: "btn ghost sm", type: "button", onclick: () => { C.panel = ""; render(); } }, "Cancel"))) : null;
    const archivedCount = C.rooms.filter(r => prefOn("archived", r.id)).length;
    const shell = h("div", { class: "chat-shell" + (C.cur ? " open" : "") },
      h("aside", { class: "chat-side", "aria-label": "Your chats" },
        h("div", { class: "side-top" },
          h("button", { class: "side-me", type: "button", title: "Edit your profile", "aria-label": "Edit your profile", onclick: openProfile },
            avatar(C.profile.avatar, C.profile.display || C.name),
            h("span", { class: "side-meta" },
              h("b", {}, C.profile.display || "@" + C.name),
              h("span", { class: "small muted" }, C.profile.display && C.profile.display !== C.name ? "@" + C.name : "Edit profile"))),
          h("button", { class: "linkbtn", type: "button", onclick: () => signOut(false) }, "Sign out")),
        h("div", { class: "contact-search" },
          h("span", { class: "sicon", "aria-hidden": "true" }),
          h("input", { class: "in", id: "contactSearch", type: "search", placeholder: "Search contacts", value: C.search, autocomplete: "off", autocapitalize: "none", spellcheck: "false", "aria-label": "Search contacts",
            oninput: e => { C.search = e.target.value; renderList(); }, onkeydown: searchEnter })),
        h("div", { class: "row side-actions" },
          h("button", { class: "btn sm", type: "button", onclick: () => { C.panel = "dm"; render(); $("#panelIn").focus(); } }, "New contact"),
          h("button", { class: "btn ghost sm", type: "button", onclick: () => { C.panel = "new"; render(); $("#panelIn").focus(); } }, "New group"),
          h("button", { class: "btn ghost sm", type: "button", onclick: () => { C.panel = "join"; render(); $("#panelIn").focus(); } }, "Join group")),
        archivedCount ? h("button", { class: "btn ghost sm archive-toggle", type: "button", "aria-pressed": String(C.showArchived), onclick: () => { C.showArchived = !C.showArchived; renderList(); render(); } }, (C.showArchived ? "Hide archived" : "Archived") + " (" + archivedCount + ")") : null,
        !C.pushOn ? h("button", { class: "btn ghost sm alert-btn", type: "button", onclick: () => enablePush() }, "🔔 Enable message alerts") : null,
        panel, h("ul", { class: "list roomlist", id: "roomList" })),
      h("section", { class: "chat-main", "aria-label": "Conversation" },
        h("div", { class: "main-top", id: "mainTop" }),
        !C.pushOn ? h("div", { class: "push-banner" },
          h("span", {}, isNativeApp()
            ? "🔔 Enable alerts so messages and calls reach you while Revise Desk is open, even when it is minimized or in the background."
            : "🔔 Enable alerts so messages and calls reach you even when Revise Desk is closed."),
          h("button", { class: "btn sm", type: "button", onclick: () => enablePush() }, "Enable")) : null,
        h("div", { class: "pins-bar", id: "pinsBar", hidden: true }),
        h("div", { class: "search-panel", id: "searchPanel", hidden: true }),
        h("div", { class: "msgs", id: "msgs", role: "log", "aria-live": "polite" }),
        h("div", { class: "typing-line", id: "typingLine", hidden: true }),
        h("form", { class: "chat-compose", id: "chatForm", onsubmit: e => { e.preventDefault(); send(); } },
          h("div", { class: "reply-bar", id: "replyBar", hidden: true }),
          h("div", { class: "fmt-bar", id: "fmtBar", hidden: true }),
          h("div", { class: "edit-bar", id: "editBar", hidden: true }),
          h("div", { class: "attach-bar", id: "attachBar", hidden: true }),
          h("div", { class: "emoji-pop", id: "emojiPop", hidden: true }),
          h("div", { class: "compose-row" },
            h("div", { class: "compose-tools" },
              h("button", { class: "iconbtn", type: "button", title: "Insert emoji or sticker", "aria-label": "Insert emoji or sticker", "data-emoji": "1", onclick: () => { C.emoji = !C.emoji; renderEmoji(); const t = $("#chatIn"); if (t) t.focus(); } }, "😊"),
              h("button", { class: "iconbtn", type: "button", title: "Formatting", "aria-label": "Formatting", "aria-pressed": String(C.fmtOpen), onclick: () => { C.fmtOpen = !C.fmtOpen; renderFmt(); const t = $("#chatIn"); if (t) t.focus(); } }, "Aa"),
              h("button", { class: "iconbtn", type: "button", title: C.upload === false ? "Attachments are not available yet" : "Attach a file", "aria-label": "Attach a file", disabled: C.upload === false || C.edit, onclick: pickFile }, "📎"),
              h("button", { class: "iconbtn", type: "button", title: C.edit ? "Cancel editing to create a poll" : "Create a poll", "aria-label": "Create a poll", disabled: !!C.edit, onclick: openPoll }, "📊"),
              h("button", { class: "iconbtn", id: "micBtn", type: "button", title: "Record a voice message", "aria-label": "Record a voice message", disabled: C.upload === false, onclick: toggleRecording }, "🎤")),
            h("label", { class: "sr", for: "chatIn" }, "Message"),
            h("textarea", { id: "chatIn", rows: "1", maxlength: "1000", placeholder: C.edit ? "Edit your message" : "Write a message",
              oninput: e => {
                if (C.edit) C.edit.draft = e.target.value; else noteTyping();
              },
              onkeydown: e => {
                if (e.key === "Escape" && C.edit) { e.preventDefault(); cancelEdit(); return; }
                if (e.key === "Escape" && C.reply) { e.preventDefault(); C.reply = null; renderReply(); return; }
                if (e.key === "Escape" && C.emoji) { C.emoji = false; renderEmoji(); }
                if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
              } }),
            h("button", { class: "btn", id: "chatSend", type: "submit" }, C.edit ? "Save" : "Send")))));
    root.replaceChildren(...[shell, C.profileOpen ? profileModal() : null, C.groupOpen ? groupModal() : null,
      C.fwdMsg ? fwdModal() : null, C.pollOpen ? pollModal() : null, C.infoMsg ? infoModal() : null].filter(Boolean));
    if (C.edit) { const t = $("#chatIn"); if (t) t.value = C.edit.draft || ""; }
    renderList(); renderHead(); renderMsgs(true);
    renderEditBar(); renderAttachBar(); renderEmoji(); renderMic(); updateSendLabel();
    renderPins(); renderTyping(); renderReply(); renderFmt(); renderSearch();
  }
  function renderList() {
    const ul = $("#roomList"); if (!ul) return;
    const q = normName(C.search);
    const matched = q ? C.rooms.filter(r => String(r.name || "").toLowerCase().includes(q) ||
      (r.type === "dm" && String(r.display || "").toLowerCase().includes(q))) : C.rooms.slice();
    const rooms = matched.filter(r => q || C.showArchived || !prefOn("archived", r.id) || r.id === C.cur);
    rooms.sort((a, b) => (prefOn("pinned", b.id) ? 1 : 0) - (prefOn("pinned", a.id) ? 1 : 0));
    const exact = q && C.rooms.some(r => String(r.name || "").toLowerCase() === q ||
      (r.type === "dm" && String(r.display || "").toLowerCase() === q));
    const canStart = q && NAME_RE.test(q) && !exact;
    if (!rooms.length && !canStart) {
      const hint = q ? (NAME_RE.test(q) ? "Search a username, or tap New contact." : "Use 3–20 letters, numbers or underscores.") : "Tap New contact or search a username above.";
      ul.replaceChildren(h("li", { class: "empty" }, h("b", {}, q ? "No contacts found" : "No chats yet"), hint));
      return;
    }
    const items = rooms.map(r => {
      const n = r.id === C.cur ? 0 : unread(r);
      const av = avatar(r.avatar, r.name, "", dmOnline(r));
      const icons = (prefOn("pinned", r.id) ? "📌 " : "") + (prefOn("muted", r.id) ? "🔕 " : "");
      return h("li", {}, h("button", { class: "room" + (r.id === C.cur ? " on" : ""), type: "button", onclick: () => openRoom(r.id) },
        av,
        h("span", { class: "rt" }, h("b", {}, labelOf(r)), h("span", { class: "small muted rl" }, icons + (r.last ? (r.last.u === C.name ? "You: " : (r.type === "group" ? r.last.u + ": " : "")) + r.last.t : r.type === "group" ? r.members + " members" : r.name === C.name ? "Message yourself" : "Say hi"))),
        n ? h("span", { class: "unread", "aria-label": n + " new" }, n > 99 ? "99+" : String(n)) : null));
    });
    if (canStart) items.push(h("li", {}, h("button", { class: "room start", type: "button", onclick: () => startContact(q) },
      h("span", { class: "av", "aria-hidden": "true" }, "+"),
      h("span", { class: "rt" }, h("b", {}, q === C.name ? "Open your own chat" : "Start chat with @" + q), h("span", { class: "small muted rl" }, q === C.name ? "Message yourself" : "Send a message to this username")))));
    ul.replaceChildren(...items);
  }
  function roomMenuPop(r) {
    return h("div", { class: "room-menu-pop", role: "menu" },
      h("button", { class: "linkbtn", type: "button", onclick: openSearch }, "🔍 Search in chat"),
      h("button", { class: "linkbtn", type: "button", onclick: () => toggleRoomPref("muted") }, prefOn("muted", r.id) ? "🔔 Unmute chat" : "🔕 Mute chat"),
      h("button", { class: "linkbtn", type: "button", onclick: () => toggleRoomPref("pinned") }, prefOn("pinned", r.id) ? "📌 Unpin chat" : "📌 Pin chat"),
      h("button", { class: "linkbtn", type: "button", onclick: () => toggleRoomPref("archived") }, prefOn("archived", r.id) ? "📤 Unarchive chat" : "🗄️ Archive chat"));
  }
  function renderHead() {
    const t = $("#mainTop"); if (!t) return; const r = C.rooms.find(x => x.id === C.cur);
    const shell = $(".chat-shell"); if (shell) shell.classList.toggle("open", !!r);
    if (!r) { t.replaceChildren(h("span", { class: "muted" }, "Pick a chat on the left, or start a new one.")); return; }
    const self = r.type === "dm" && r.name === C.name;
    let sub;
    if (r.type === "group") {
      sub = (r.code ? "Invite code " + r.code + " · " : "") + r.members + " members" + (r.role === "owner" ? " · owner" : r.role === "admin" ? " · admin" : "") + (prefOn("muted", r.id) ? " · muted" : "");
    } else if (self) {
      sub = "Message yourself";
    } else {
      const parts = [];
      if (r.display && r.display !== r.name) parts.push("@" + r.name);
      const pres = dmOnline(r) ? "online" : r.seen ? fmtSeen(r.seen) : "";
      if (pres) parts.push(pres);
      if (r.bio) parts.push(r.bio);
      sub = parts.join(" · ") || "Direct message";
    }
    const calls = r.type === "dm" && !self ? [
      h("button", { class: "iconbtn callicon", type: "button", title: "Voice call", "aria-label": "Voice call", onclick: () => startCall("audio") }, "📞"),
      h("button", { class: "iconbtn callicon", type: "button", title: "Video call", "aria-label": "Video call", onclick: () => startCall("video") }, "🎥")
    ] : [];
    const groupActions = r.type === "group" ? h("div", { class: "top-actions group-actions" },
      h("button", { class: "btn ghost sm", type: "button", onclick: openGroupInfo }, "Group info"),
      r.role === "owner" ? null : h("button", { class: "linkbtn danger", type: "button", id: "leaveBtn", onclick: leave }, "Leave")
    ) : null;
    const pop = C.roomMenu === r.id ? roomMenuPop(r) : null;
    t.replaceChildren(...[
      h("div", { class: "top-row" },
        h("button", { class: "btn ghost sm backbtn", type: "button", title: "Back to chats", "aria-label": "Back to chats", onclick: () => { C.cur = null; C.edit = null; C.menu = 0; render(); } }, "‹"),
        avatar(r.avatar, r.name, "sm", dmOnline(r)),
        h("div", { class: "ttl" },
          h("b", { title: labelOf(r) }, labelOf(r) + (prefOn("pinned", r.id) ? " 📌" : "")),
          h("span", { class: "small muted", id: "chatInfo", title: sub }, sub)),
        ...calls,
        h("button", { class: "iconbtn", type: "button", title: "Search in chat", "aria-label": "Search in chat", "data-search-btn": "1", onclick: openSearch }, "🔍"),
        h("button", { class: "iconbtn", type: "button", title: "Chat options", "aria-label": "Chat options", "data-room-menu": "1", "aria-expanded": String(C.roomMenu === r.id), onclick: e => { e.stopPropagation(); C.roomMenu = C.roomMenu === r.id ? "" : r.id; renderHead(); } }, "⋮")),
      groupActions, pop
    ].filter(Boolean));
  }
  function renderPins() {
    const bar = $("#pinsBar"); if (!bar) return;
    const r = C.rooms.find(x => x.id === C.cur);
    const pins = r && Array.isArray(r.pins) ? r.pins : [];
    if (!C.cur || !pins.length) { bar.hidden = true; bar.replaceChildren(); return; }
    const p = pins[pins.length - 1];
    bar.hidden = false;
    bar.replaceChildren(
      h("span", { class: "pin-ico", "aria-hidden": "true" }, "📌"),
      h("button", { class: "pin-link", type: "button", title: "Jump to pinned message", onclick: () => jumpTo(p.s) }, h("b", {}, "Pinned"), " · " + (p.t || "Message")),
      h("button", { class: "linkbtn", type: "button", onclick: () => unpinMessage(p) }, "Unpin"));
  }
  function renderReply() {
    const bar = $("#replyBar"); if (!bar) return;
    const r = C.reply;
    bar.hidden = !r;
    if (!r) { bar.replaceChildren(); return; }
    bar.replaceChildren(
      h("span", { class: "reply-meta" }, h("b", {}, "Replying to @" + r.u), h("span", { class: "small muted" }, " · " + (r.t || "Message"))),
      h("button", { class: "linkbtn", type: "button", onclick: clearReply }, "Cancel"));
  }
  function renderFmt() {
    const bar = $("#fmtBar"); if (!bar) return;
    bar.hidden = !C.fmtOpen;
    if (!C.fmtOpen) { bar.replaceChildren(); return; }
    const b = (label, title, fn) => h("button", { class: "fmt-btn", type: "button", title, onclick: fn }, label);
    bar.replaceChildren(
      b("B", "Bold", () => fmtWrap("**", "**", "bold text")),
      b("I", "Italic", () => fmtWrap("_", "_", "italic text")),
      b("S", "Strikethrough", () => fmtWrap("~~", "~~", "struck text")),
      b("</>", "Code", () => fmtWrap("`", "`", "code")),
      b("❝", "Code block", () => fmtWrap("```\n", "\n```", "code block")),
      h("span", { class: "small muted fmt-hint" }, "Wrap selected text, or tap to insert"));
  }
  function renderTypingLine() {
    const el = $("#typingLine"); if (!el) return;
    const names = C.cur ? typingNames(C.cur) : [];
    if (!names.length) { el.hidden = true; el.textContent = ""; return; }
    const r = C.rooms.find(x => x.id === C.cur);
    el.hidden = false;
    el.textContent = r && r.type === "group" && names.length > 1
      ? names.slice(0, 3).map(n => "@" + n).join(", ") + (names.length > 3 ? " and others are typing…" : " are typing…")
      : "@" + names[0] + " is typing…";
  }
  function closeSearch() {
    clearTimeout(searchT); searchT = null;
    C.searchOpen = false; C.searchBusy = false; C.searchErr = "";
    renderSearch(); renderHead();
  }
  function renderSearch() {
    const panel = $("#searchPanel"); if (!panel) return;
    panel.hidden = !C.searchOpen;
    if (!C.searchOpen) { panel.replaceChildren(); return; }
    panel.replaceChildren(
      h("div", { class: "search-row" },
        h("input", { class: "in", id: "msgSearchIn", type: "search", placeholder: "Search messages in this chat", value: C.searchQ, autocomplete: "off", "aria-label": "Search messages",
          oninput: e => { C.searchQ = e.target.value; clearTimeout(searchT); searchT = setTimeout(runSearch, 280); },
          onkeydown: e => { if (e.key === "Escape") { e.preventDefault(); closeSearch(); } } }),
        h("button", { class: "linkbtn", type: "button", onclick: closeSearch }, "Close")),
      h("div", { class: "search-results", id: "searchResults" }));
    renderSearchResults();
  }
  function renderSearchResults() {
    const box = $("#searchResults"); if (!box) return;
    if (C.searchBusy) { box.replaceChildren(h("p", { class: "small muted" }, "Searching…")); return; }
    if (C.searchErr) { box.replaceChildren(h("p", { class: "small muted" }, C.searchErr)); return; }
    const q = String(C.searchQ || "").trim();
    if (!q) { box.replaceChildren(h("p", { class: "small muted" }, "Type a word to find messages in this chat.")); return; }
    const list = C.searchRes || [];
    if (!list.length) { box.replaceChildren(h("p", { class: "small muted" }, "No messages found.")); return; }
    box.replaceChildren(...list.map(m => h("button", { class: "search-hit", type: "button", onclick: () => { const s = m.s; closeSearch(); jumpTo(s); } },
      h("span", { class: "search-hit-meta" }, h("b", {}, "@" + m.u), " · " + fmtTime(m.ts)),
      h("span", { class: "search-hit-text" }, previewOf(m).slice(0, 140)))));
  }
  async function runSearch() {
    if (!C.token || !C.cur || !C.searchOpen) return;
    const q = String(C.searchQ || "").trim();
    if (!q) { C.searchRes = []; C.searchErr = ""; C.searchBusy = false; renderSearchResults(); return; }
    const room = C.cur;
    C.searchBusy = true; C.searchErr = ""; renderSearchResults();
    try {
      const j = await api({ action: "search", room, q });
      if (room !== C.cur || !C.searchOpen) return;
      C.searchRes = Array.isArray(j.msgs) ? j.msgs : [];
    } catch (er) {
      if (room !== C.cur) return;
      C.searchErr = ERR[er.code] || "Could not search right now.";
      C.searchRes = [];
    } finally {
      if (room === C.cur) { C.searchBusy = false; renderSearchResults(); }
    }
  }
  function openSearch() {
    if (!C.cur) return;
    C.searchOpen = true; C.searchQ = ""; C.searchRes = []; C.searchErr = ""; C.searchBusy = false;
    C.roomMenu = ""; renderHead(); renderSearch();
    setTimeout(() => { const el = $("#msgSearchIn"); if (el) el.focus(); }, 30);
  }
  function mediaNode(m) {
    const url = safeBlob(m.url);
    if (m.kind === "image" && url) return h("a", { class: "media-link", href: url, target: "_blank", rel: "noopener noreferrer" }, h("img", { class: "chat-img", src: url, alt: m.name || "Photo", loading: "lazy" }));
    if (m.kind === "video" && url) return h("video", { class: "chat-video", src: url, controls: true, preload: "metadata", playsinline: true });
    if (m.kind === "audio" && url) return h("div", { class: "voice" }, h("audio", { src: url, controls: true, preload: "metadata" }), m.dur ? h("span", { class: "small muted" }, fmtClock(m.dur / 1000)) : null);
    if (m.kind === "file" && url) return h("a", { class: "filecard", href: url, target: "_blank", rel: "noopener noreferrer", download: m.name || "" }, h("span", { class: "fileico", "aria-hidden": "true" }, "📄"), h("span", { class: "filemeta" }, h("b", {}, m.name || "File"), h("span", { class: "small muted" }, fmtSize(m.size))));
    return h("div", { class: "mt" }, m.name || KIND_LABEL[m.kind] || "Attachment");
  }
  function pollNode(m) {
    const p = m.poll;
    if (!p || !Array.isArray(p.opts)) return h("div", { class: "mt" }, "Poll");
    const total = p.opts.reduce((a, o) => a + (Array.isArray(o.votes) ? o.votes.length : 0), 0);
    const opts = p.opts.map((o, i) => {
      const votes = Array.isArray(o.votes) ? o.votes : [];
      const voted = votes.includes(C.name);
      const pct = total ? Math.round(votes.length * 100 / total) : 0;
      return h("button", { class: "poll-opt" + (voted ? " voted" : ""), type: "button", disabled: C.voteBusy === m.s, onclick: () => votePoll(m, i) },
        h("span", { class: "poll-fill", style: "width:" + pct + "%", "aria-hidden": "true" }),
        h("span", { class: "poll-opt-label" }, (voted ? "✓ " : "") + o.t),
        h("span", { class: "poll-count" }, String(votes.length) + (total ? " · " + pct + "%" : "")));
    });
    return h("div", { class: "poll-card" },
      h("b", { class: "poll-q" }, "📊 " + p.q),
      opts,
      h("span", { class: "small muted poll-total" }, total ? total + " vote" + (total === 1 ? "" : "s") + " · tap to vote" : "No votes yet · tap to vote"));
  }
  function reactionBar(m) {
    const r = m.reactions && typeof m.reactions === "object" ? m.reactions : null;
    if (!r) return null;
    const list = [];
    for (const e of Object.keys(r)) {
      const users = Array.isArray(r[e]) ? r[e] : [];
      if (!users.length) continue;
      const mine = users.includes(C.name);
      list.push(h("button", { class: "react-chip" + (mine ? " mine" : ""), type: "button", title: users.map(u => "@" + u).join(", "), "aria-pressed": String(mine), onclick: () => toggleReaction(m, e) }, e + " " + users.length));
    }
    return list.length ? list : null;
  }
  function ticksFor(m, r) {
    if (!r || m.u !== C.name || m.deleted) return null;
    let read = false;
    if (r.type === "dm") read = Number((r.reads || {})[r.name] || 0) >= m.s;
    else read = Object.keys(r.reads || {}).some(u => u !== C.name && Number(r.reads[u] || 0) >= m.s);
    return h("span", { class: "ticks" + (read ? " read" : ""), title: read ? "Read" : "Sent" }, read ? "✓✓" : "✓");
  }
  function msgActionMenu(m) {
    const del = C.delConfirm === m.s, mine = m.u === C.name, deleted = !!m.deleted;
    if (del) {
      return h("div", { class: "msg-menu" + (C.menuBelow ? " below" : ""), role: "menu" },
        h("p", { class: "small", style: "margin:2px 4px 6px" }, "Delete this message for everyone?"),
        h("button", { class: "linkbtn danger", type: "button", onclick: () => deleteMsg(m) }, "Delete"),
        h("button", { class: "linkbtn", type: "button", onclick: () => { C.delConfirm = 0; renderMsgs(); } }, "Cancel"));
    }
    const item = (label, fn, cls) => h("button", { class: "linkbtn " + (cls || ""), type: "button", onclick: fn }, label);
    const picker = C.reactFor === m.s ? h("div", { class: "react-pick" }, REACTIONS.map(e => {
      const on = Array.isArray((m.reactions || {})[e]) && m.reactions[e].includes(C.name);
      return h("button", { class: "react-opt" + (on ? " on" : ""), type: "button", title: "React " + e, "aria-label": "React " + e, onclick: () => toggleReaction(m, e) }, e);
    })) : null;
    const rows = [];
    if (deleted) {
      rows.push(item("Delete for me", () => deleteForMe(m), "danger"));
    } else {
      rows.push(item("😊 React", () => { C.reactFor = C.reactFor === m.s ? 0 : m.s; C.delConfirm = 0; renderMsgs(); }));
      rows.push(item("↩ Reply", () => setReply(m)));
      rows.push(item("➡ Forward", () => openForward(m)));
      if (m.t) rows.push(item("⧉ Copy text", () => copyMsg(m)));
      const pinned = m.s && ((C.rooms.find(x => x.id === C.cur) || {}).pins || []).some(p => p.s === m.s);
      rows.push(item(pinned ? "📌 Unpin message" : "📌 Pin message", () => pinMessage(m)));
      if (mine) {
        rows.push(item((m.kind && m.kind !== "text") ? "Edit caption" : "Edit", () => beginEdit(m)));
        rows.push(item("Delete for everyone", () => { C.delConfirm = m.s; renderMsgs(); }, "danger"));
      }
      rows.push(item("Delete for me", () => deleteForMe(m), "danger"));
      rows.push(item("ⓘ Message info", () => { C.infoMsg = m.s; C.menu = 0; C.reactFor = 0; render(); }));
    }
    return h("div", { class: "msg-menu" + (C.menuBelow ? " below" : "") + (picker ? " has-picker" : ""), role: "menu" }, picker, ...rows);
  }
  function renderMsgs(force) {
    const box = $("#msgs"); if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
    if (!C.cur) { box.replaceChildren(h("div", { class: "empty" }, h("b", {}, "No chat open"), "Your messages show here.")); $("#chatForm").hidden = true; return; }
    $("#chatForm").hidden = false;
    const r = C.rooms.find(x => x.id === C.cur), group = r && r.type === "group";
    const hiddenSet = new Set(hiddenIds(C.cur));
    const list = [...C.msgs.values()].filter(m => m && !hiddenSet.has(m.s)).sort((a, b) => a.s - b.s);
    if (!list.length) { box.replaceChildren(h("div", { class: "empty" }, h("b", {}, "No messages yet"), "Say hello.")); return; }
    box.replaceChildren(...list.map(m => {
      const mine = m.u === C.name, deleted = !!m.deleted;
      const media = m.kind && m.kind !== "text" && m.kind !== "poll";
      const rep = m.replyTo && !deleted ? h("button", { class: "reply-quote", type: "button", title: "Jump to replied message", onclick: () => jumpTo(m.replyTo.s) },
        h("b", {}, "@" + m.replyTo.u), h("span", {}, " " + (m.replyTo.t || "Message"))) : null;
      let body;
      if (deleted) body = h("div", { class: "mt deleted-text" }, "This message was deleted");
      else if (m.sticker) body = h("div", { class: "sticker-big", "aria-label": "Sticker" }, m.t || "");
      else if (m.kind === "poll" && m.poll) body = pollNode(m);
      else body = [media ? mediaNode(m) : null, m.t ? h("div", { class: "mt" }, formatText(m.t)) : null];
      const foot = h("div", { class: "msg-foot" },
        m.editedAt && !deleted ? h("span", { class: "edited" }, "edited") : null,
        h("span", { class: "stamp" }, fmtTime(m.ts)),
        ticksFor(m, r),
        h("button", { class: "msg-more", type: "button", "data-msg-more": "1", title: "Message actions", "aria-label": "Message actions", "aria-expanded": String(C.menu === m.s), onclick: e => {
          e.stopPropagation();
          if (C.menu === m.s) { C.menu = 0; C.reactFor = 0; renderMsgs(); return; }
          const mb = $("#msgs"), br = mb ? mb.getBoundingClientRect() : null, er = e.currentTarget.getBoundingClientRect();
          C.menuBelow = !!(br && er.top - br.top < 180);
          C.menu = m.s; C.delConfirm = 0;
          if (C.reactFor !== m.s) C.reactFor = 0;
          renderMsgs();
        } }, "⋯"));
      const reacts = reactionBar(m);
      return h("div", { class: "msg " + (mine ? "me" : "them") + (deleted ? " deleted" : "") + (m.sticker ? " sticker" : "") + (C.highlight === m.s ? " highlight" : ""), "data-s": String(m.s) },
        (group && !mine) ? h("span", { class: "who" }, "@" + m.u) : null,
        (m.fwd && !deleted) ? h("span", { class: "fwd-tag" }, "↪ Forwarded") : null,
        rep, body,
        reacts ? h("div", { class: "reactions" }, reacts) : null,
        foot,
        C.menu === m.s ? msgActionMenu(m) : null);
    }));
    if (force || near) box.scrollTop = box.scrollHeight;
    if (C.highlight) {
      const s = C.highlight, target = box.querySelector('[data-s="' + s + '"]');
      if (target) { try { target.scrollIntoView({ block: "center" }); } catch (e) {} }
      clearTimeout(highlightT);
      highlightT = setTimeout(() => {
        if (C.highlight === s) { C.highlight = 0; const el = box.querySelector('[data-s="' + s + '"]'); if (el) el.classList.remove("highlight"); }
      }, 2000);
    }
  }

  /* ---------- chat features: reactions, replies, pins, forward, polls, presence ---------- */
  function previewOfMsg(m) { return previewOf(m); }
  function jumpTo(s) {
    if (!s || !C.msgs.has(s)) { toast("That message is not loaded here."); return; }
    C.highlight = s; renderMsgs(true);
  }
  function setReply(m) {
    C.reply = { s: m.s, u: m.u, t: previewOf(m).slice(0, 160) };
    C.menu = 0; C.reactFor = 0; C.delConfirm = 0; renderReply(); renderMsgs();
    const t = $("#chatIn"); if (t) t.focus();
  }
  function clearReply() { C.reply = null; renderReply(); }
  function copyMsg(m) {
    const text = String(m.t || previewOf(m));
    const done = () => { C.menu = 0; renderMsgs(); toast("Copied to clipboard."); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done).catch(() => toast("Could not copy.")); return; }
    } catch (e) {}
    try {
      const ta = h("textarea", { style: "position:fixed;left:-9999px;top:0" }, text);
      document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); done();
    } catch (e) { toast("Could not copy."); }
  }
  async function toggleReaction(m, emoji) {
    if (!m || m.deleted || !C.cur) return;
    try {
      const j = await api({ action: "react", room: C.cur, s: m.s, emoji });
      if (j && j.msg) C.msgs.set(m.s, j.msg);
      C.menu = 0; C.reactFor = 0; renderMsgs();
    } catch (er) { say(er); }
  }
  async function votePoll(m, idx) {
    if (!m || m.deleted || !C.cur || C.voteBusy) return;
    C.voteBusy = m.s; renderMsgs();
    try {
      const j = await api({ action: "vote", room: C.cur, s: m.s, idx });
      if (j && j.msg) C.msgs.set(m.s, j.msg);
    } catch (er) { say(er); }
    finally { C.voteBusy = 0; renderMsgs(); }
  }
  async function pinMessage(m) {
    if (!m || !C.cur) return;
    try {
      const j = await api({ action: "pin", room: C.cur, s: m.s });
      const r = C.rooms.find(x => x.id === C.cur);
      if (r) r.pins = Array.isArray(j.pins) ? j.pins : [];
      C.menu = 0; C.reactFor = 0;
      const pinned = (r && r.pins || []).some(p => p.s === m.s);
      renderPins(); renderMsgs(); toast(pinned ? "Message pinned." : "Message unpinned.");
    } catch (er) { say(er); }
  }
  async function unpinMessage(p) {
    if (!p || !C.cur) return;
    try {
      const j = await api({ action: "pin", room: C.cur, s: p.s });
      const r = C.rooms.find(x => x.id === C.cur);
      if (r) r.pins = Array.isArray(j.pins) ? j.pins : [];
      renderPins(); renderMsgs(); toast("Message unpinned.");
    } catch (er) { say(er); }
  }
  function deleteForMe(m) {
    if (!m || !C.cur) return;
    hideMessage(C.cur, m.s);
    C.menu = 0; C.reactFor = 0; C.delConfirm = 0;
    renderMsgs(); toast("Hidden for you.");
  }
  function toggleRoomPref(kind) {
    const id = C.cur; if (!id) return;
    togglePref(kind, id);
    C.roomMenu = "";
    const label = kind === "muted" ? (prefOn(kind, id) ? "Chat muted." : "Chat unmuted.") :
      kind === "pinned" ? (prefOn(kind, id) ? "Chat pinned to top." : "Chat unpinned.") :
      (prefOn(kind, id) ? "Chat archived." : "Chat unarchived.");
    render(); toast(label);
  }
  function fmtWrap(before, after, placeholder) {
    const t = $("#chatIn"); if (!t) return;
    const s = t.selectionStart == null ? t.value.length : t.selectionStart;
    const e = t.selectionEnd == null ? s : t.selectionEnd;
    const sel = t.value.slice(s, e) || placeholder || "text";
    t.value = t.value.slice(0, s) + before + sel + after + t.value.slice(e);
    if (C.edit) C.edit.draft = t.value;
    t.focus();
    const pos = s + before.length + sel.length + after.length;
    try { t.setSelectionRange(pos, pos); } catch (err) {}
  }
  function openPoll() {
    if (C.edit) { toast("Cancel editing first."); return; }
    if (!C.cur) return;
    C.pollOpen = true; C.pollDraft = { q: "", opts: ["", ""] }; C.pollError = ""; C.pollBusy = false;
    C.emoji = false; C.roomMenu = ""; C.menu = 0;
    render();
    setTimeout(() => { const el = $("#pollQ"); if (el) el.focus(); }, 30);
  }
  function closePoll() {
    if (C.pollBusy) return;
    C.pollOpen = false; C.pollDraft = null; C.pollError = ""; render();
  }
  function pollModal() {
    const d = C.pollDraft || { q: "", opts: ["", ""] };
    const opts = Array.isArray(d.opts) ? d.opts : ["", ""];
    const addOpt = () => {
      if (opts.length >= 10) return;
      d.opts = opts.concat("");
      render();
      setTimeout(() => { const el = $("#pollOpt-" + (d.opts.length - 1)); if (el) el.focus(); }, 30);
    };
    const removeOpt = i => {
      if (d.opts.length <= 2) return;
      d.opts = d.opts.filter((_, x) => x !== i); render();
    };
    return h("div", { class: "profile-overlay", role: "dialog", "aria-modal": "true", "aria-labelledby": "pollTitle", onclick: e => { if (e.target === e.currentTarget) closePoll(); } },
      h("form", { class: "profile-card poll-modal", onsubmit: submitPoll },
        h("div", { class: "profile-head" },
          h("h2", { id: "pollTitle" }, "Create a poll"),
          h("button", { class: "iconbtn", type: "button", title: "Close", "aria-label": "Close poll", disabled: C.pollBusy, onclick: closePoll }, "✕")),
        h("label", { class: "lbl", for: "pollQ" }, "Question"),
        h("input", { class: "in", id: "pollQ", maxlength: "120", placeholder: "Ask a question…", value: d.q || "", autocomplete: "off", oninput: e => { d.q = e.target.value; } }),
        h("div", { class: "poll-options" },
          opts.map((o, i) => h("div", { class: "poll-opt-row" },
            h("input", { class: "in", id: "pollOpt-" + i, maxlength: "80", placeholder: "Option " + (i + 1), value: o || "", autocomplete: "off", oninput: e => { d.opts[i] = e.target.value; } }),
            opts.length > 2 ? h("button", { class: "linkbtn danger", type: "button", "aria-label": "Remove option " + (i + 1), onclick: () => removeOpt(i) }, "✕") : null))),
        opts.length < 10 ? h("button", { class: "linkbtn add-opt", type: "button", onclick: addOpt }, "+ Add option") : null,
        C.pollError ? h("p", { class: "small poll-err", role: "alert" }, C.pollError) : null,
        h("div", { class: "profile-actions" },
          h("button", { class: "btn ghost", type: "button", disabled: C.pollBusy, onclick: closePoll }, "Cancel"),
          h("button", { class: "btn", type: "submit", disabled: C.pollBusy }, C.pollBusy ? "Creating…" : "Create poll"))));
  }
  async function submitPoll(e) {
    e.preventDefault();
    if (C.pollBusy || !C.cur) return;
    const d = C.pollDraft || {};
    const q = String(d.q || "").trim();
    const opts = (d.opts || []).map(x => String(x || "").trim()).filter(Boolean);
    if (q.length < 2) { C.pollError = "Add a question of at least 2 characters."; render(); return; }
    if (opts.length < 2) { C.pollError = "Add at least two options."; render(); return; }
    if (opts.length > 10) { C.pollError = "Polls can have up to 10 options."; render(); return; }
    C.pollBusy = true; C.pollError = ""; render();
    const room = C.cur;
    try {
      const j = await api({ action: "send", room, kind: "poll", poll: { q, opts } });
      C.pollOpen = false; C.pollDraft = null; C.pollBusy = false;
      if (C.cur === room) {
        C.msgs.set(j.msg.s, j.msg);
        const r = C.rooms.find(x => x.id === room);
        if (r) { r.seq = Math.max(r.seq || 0, j.msg.s); r.last = { u: j.msg.u, t: previewOf(j.msg).slice(0, 80), ts: j.msg.ts }; }
        markSeen(); renderList(); renderMsgs(true);
      }
      render(); toast("Poll created.");
    } catch (er) {
      C.pollBusy = false; C.pollError = ERR[er.code] || "Could not create the poll."; render();
    }
  }
  function openForward(m) {
    C.menu = 0; C.reactFor = 0; C.delConfirm = 0;
    C.fwdMsg = m; C.fwdSel = []; C.fwdBusy = false; C.fwdError = "";
    render();
  }
  function closeForward() {
    if (C.fwdBusy) return;
    C.fwdMsg = null; C.fwdSel = []; C.fwdError = ""; render();
  }
  function fwdModal() {
    const m = C.fwdMsg; if (!m) return null;
    const rooms = C.rooms.slice().sort((a, b) => (prefOn("pinned", b.id) ? 1 : 0) - (prefOn("pinned", a.id) ? 1 : 0));
    return h("div", { class: "profile-overlay", role: "dialog", "aria-modal": "true", "aria-labelledby": "fwdTitle", onclick: e => { if (e.target === e.currentTarget) closeForward(); } },
      h("div", { class: "profile-card fwd-modal" },
        h("div", { class: "profile-head" },
          h("h2", { id: "fwdTitle" }, "Forward message"),
          h("button", { class: "iconbtn", type: "button", title: "Close", "aria-label": "Close forward", disabled: C.fwdBusy, onclick: closeForward }, "✕")),
        h("div", { class: "fwd-preview" }, h("b", {}, "@" + m.u), h("span", {}, " " + previewOf(m).slice(0, 160))),
        C.fwdError ? h("p", { class: "small poll-err", role: "alert" }, C.fwdError) : null,
        rooms.length ? h("ul", { class: "fwd-list" }, rooms.map(r => h("li", {},
          h("button", { class: "fwd-room", type: "button", disabled: C.fwdBusy, onclick: () => forwardTo(r.id) },
            avatar(r.avatar, r.name, "sm"),
            h("span", { class: "rt" }, h("b", {}, labelOf(r)), h("span", { class: "small muted" }, r.type === "group" ? r.members + " members" : "@" + r.name === "@" + C.name ? "Message yourself" : "Direct message")),
            h("span", { class: "fwd-go" }, C.fwdBusy ? "…" : "Send"))))) : h("p", { class: "muted" }, "No chats to forward to yet."),
        h("div", { class: "profile-actions" }, h("button", { class: "btn ghost", type: "button", disabled: C.fwdBusy, onclick: closeForward }, "Cancel"))));
  }
  async function forwardTo(roomId) {
    if (C.fwdBusy || !C.fwdMsg || !C.cur) return;
    const m = C.fwdMsg, from = C.cur;
    C.fwdBusy = true; C.fwdError = ""; render();
    try {
      const j = await api({ action: "forward", room: from, to: roomId, s: m.s });
      C.fwdBusy = false; C.fwdMsg = null;
      if (roomId === from && C.cur === from) {
        C.msgs.set(j.msg.s, j.msg);
        const r = C.rooms.find(x => x.id === from);
        if (r) { r.seq = Math.max(r.seq || 0, j.msg.s); r.last = { u: j.msg.u, t: previewOf(j.msg).slice(0, 80), ts: j.msg.ts }; }
        markSeen(); renderList(); renderMsgs(true);
      } else {
        refreshRooms().catch(() => {});
      }
      render(); toast("Message forwarded.");
    } catch (er) {
      C.fwdBusy = false; C.fwdError = ERR[er.code] || "Could not forward this message."; render();
    }
  }
  function infoModal() {
    const m = C.msgs.get(C.infoMsg);
    if (!m) { C.infoMsg = 0; return null; }
    const r = C.rooms.find(x => x.id === C.cur) || {};
    const reads = r.reads && typeof r.reads === "object" ? r.reads : {};
    const readers = Object.keys(reads).filter(u => u !== C.name && Number(reads[u] || 0) >= m.s);
    const isDM = r.type === "dm";
    const readText = isDM
      ? (readers.length ? "Read by @" + readers.join(", @") : "Not read yet")
      : (readers.length ? "Read by " + readers.map(u => "@" + u).join(", ") : "Not read by anyone yet");
    return h("div", { class: "profile-overlay", role: "dialog", "aria-modal": "true", "aria-labelledby": "infoTitle", onclick: e => { if (e.target === e.currentTarget) { C.infoMsg = 0; render(); } } },
      h("div", { class: "profile-card info-card" },
        h("div", { class: "profile-head" },
          h("h2", { id: "infoTitle" }, "Message info"),
          h("button", { class: "iconbtn", type: "button", title: "Close", "aria-label": "Close message info", onclick: () => { C.infoMsg = 0; render(); } }, "✕")),
        h("div", { class: "info-preview" }, h("b", {}, "@" + m.u), h("p", { class: "small" }, previewOf(m).slice(0, 240))),
        h("dl", { class: "info-list" },
          h("dt", {}, "Sent"), h("dd", {}, fmtTime(m.ts)),
          m.editedAt ? h("dt", {}, "Edited") : null, m.editedAt ? h("dd", {}, fmtTime(m.editedAt)) : null,
          h("dt", {}, "Reactions"), h("dd", {}, Object.keys(m.reactions || {}).filter(e => (m.reactions[e] || []).length).map(e => e + " " + m.reactions[e].length).join(" · ") || "None"),
          h("dt", {}, "Read receipts"), h("dd", {}, readText)),
        h("div", { class: "profile-actions" }, h("button", { class: "btn ghost", type: "button", onclick: () => { C.infoMsg = 0; render(); } }, "Close"))));
  }

  /* ---------- start ---------- */
  async function init() {
    render();
    try { const r = await fetch(API); const j = r.ok ? await r.json() : null; C.ok = !!(j && j.ok); C.backend = (j && j.mode) || ""; C.googleClientId = (j && j.googleClientId) || ""; } catch (e) { C.ok = false; C.googleClientId = ""; }
    if (C.ok) {
      try { const r = await fetch(UPLOAD); const j = r.ok ? await r.json() : null; C.upload = !!(j && j.ok); } catch (e) { C.upload = false; }
    } else { C.upload = false; }
    render(); if (C.ok && C.token) { await refreshRooms(); refreshProfile(); startTimers(); syncPush().then(ok => { if (ok) render(); }).catch(() => {}); openPendingRoom(); }
  }
  function pushBeep() {
    /* Tabs in one browser profile share localStorage, so a push that reaches
       several open tabs still makes one sound. Hidden tabs keep the app audio
       alive on desktop even when the system notification itself is silent. */
    try {
      const now = Date.now();
      const last = Number(localStorage.getItem("padhai-push-beep") || 0);
      if (now - last < 1500) return;
      localStorage.setItem("padhai-push-beep", String(now));
    } catch (e) {}
    try { NOTIFY.beep("message"); } catch (e) {}
  }
  window.addEventListener("hashchange", () => { if (view() && C.token) { refreshRooms(); poll(); pollSignals(); } });
  function refreshFromForeground() {
    if (!C.token) return;
    refreshRooms(); if (view()) poll(); pollSignals(); openPendingRoom();
    if (isNativeApp()) {
      const wasPush = C.pushOn;
      syncPush().then(ok => {
        if (ok !== wasPush) { render(); startTimers(); }
      }).catch(() => {});
    } else if ("Notification" in window && Notification.permission === "granted") {
      const wasPush = C.pushOn;
      syncPush().then(ok => { if (ok !== wasPush) render(); }).catch(() => {});
    }
  }
  function handleNativeForeground(visible) {
    if (!visible) { if (CALL.incoming) syncNativeCallAlert(); return; }
    refreshFromForeground();
    if (CALL.incoming) syncNativeCallAlert();
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshFromForeground();
    if (CALL.incoming) syncNativeCallAlert();
  });
  window.addEventListener("revisedesk-native-resume", () => handleNativeForeground(true));
  window.addEventListener("revisedesk-native-visibility", e => {
    handleNativeForeground(!!(e && e.detail && e.detail.visible));
  });
  if (window.__REVISEDESK_NOTIFY__ && typeof NOTIFY.onChange === "function") {
    NOTIFY.onChange(() => {
      if (!C.token) return;
      const wasPush = C.pushOn;
      syncPush().then(ok => {
        if (ok !== wasPush) { render(); startTimers(); }
        if (CALL.incoming) syncNativeCallAlert();
      }).catch(() => {});
    });
  }
  if (typeof NOTIFY.onClick === "function") {
    NOTIFY.onClick(payload => {
      payload = payload && typeof payload === "object" ? payload : {};
      const room = String(payload.room || "");
      if (room) {
        C.pendingRoom = room;
        if (location.hash !== "#chat") location.hash = "chat";
        if (C.token) openPendingRoom();
        return;
      }
      const url = String(payload.url || "");
      const m = url.match(/#([a-z]+)/i);
      if (m && m[1]) {
        const h = m[1].toLowerCase();
        if ((h === "chat" || h === "today" || h === "settings") && location.hash !== "#" + h) location.hash = h;
        return;
      }
      if (C.token) handleOpenRoom("");
    });
  }
  let lastPushKey = "", lastPushAt = 0, lastOpenKey = "", lastOpenAt = 0;
  function handlePushMessage(payload) {
    const now = Date.now(), key = JSON.stringify(payload || {});
    if (key === lastPushKey && now - lastPushAt < 200) return;
    lastPushKey = key; lastPushAt = now;
    if (!payload.call && !payload.cancel && document.hidden) pushBeep();
    if (C.token) { refreshRooms(); if (view()) poll(); pollSignals(); }
  }
  function handleOpenRoom(room) {
    const now = Date.now(), key = String(room || "");
    if (key === lastOpenKey && now - lastOpenAt < 300) return;
    lastOpenKey = key; lastOpenAt = now;
    if (!C.token) return;
    if (room) C.pendingRoom = room;
    if (location.hash !== "#chat") location.hash = "chat";
    openPendingRoom();
    pollSignals();
  }
  if (!window.__REVISEDESK_NATIVE__ && "serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", e => {
      const data = e.data || {};
      if (data.type === "neo-push" || data.type === "revise-push") { handlePushMessage(data.payload || {}); return; }
      if (data.type === "neo-push-resubscribe" || data.type === "revise-push-resubscribe") { syncPush().then(ok => { if (ok) render(); }).catch(() => {}); return; }
      if (data.type === "neo-open-room" || data.type === "revise-open-room") handleOpenRoom(data.room || "");
    });
  }
  document.addEventListener("click", e => {
    const el = e.target instanceof Element ? e.target : null;
    if (C.roomMenu && el && !el.closest(".main-top")) { C.roomMenu = ""; renderHead(); }
    if (C.menu && el && !el.closest(".msg-menu") && !el.closest("[data-msg-more]")) { C.menu = 0; C.delConfirm = 0; renderMsgs(); }
    if (!C.emoji) return;
    const p = $("#emojiPop");
    const path = e.composedPath ? e.composedPath() : [];
    if (p && el && !path.includes(p) && !el.closest("[data-emoji]")) { C.emoji = false; renderEmoji(); }
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (C.groupOpen) closeGroupInfo();
    else if (C.profileOpen) closeProfile();
  });
  async function testPush() {
    if (!C.token) return { ok: false, signedOut: true };
    if (isNativeApp()) return { ok: true, native: true, sent: 0, devices: 0 };
    try {
      const j = await api({ action: "pushTest" });
      if (j && j.ok && j.sent === 0 && j.devices > 0) {
        /* The server removed dead subscriptions while trying to deliver.
           Replace this browser's subscription so the next try can succeed. */
        try { localStorage.removeItem(PUSH_KEY); } catch (e) {}
        const fixed = await syncPush();
        if (fixed) render();
        return Object.assign({ ok: true, resubscribed: fixed }, j);
      }
      return Object.assign({ ok: true }, j);
    } catch (e) { return { ok: false, error: (e && e.code) || "upstream_error" }; }
  }
  window.NEO_CHAT_PROFILE = openProfile;
  window.NEO_CHAT_PUSH = enablePush;
  window.NEO_CHAT_TEST_PUSH = testPush;
  window.NEO_CHAT_GROUP = openGroupInfo;
  /* Legacy aliases keep older cached pages working after an update. */
  window.REVISE_CHAT_PROFILE = openProfile;
  window.REVISE_CHAT_PUSH = enablePush;
  window.REVISE_CHAT_TEST_PUSH = testPush;
  window.REVISE_CHAT_GROUP = openGroupInfo;
  window.addEventListener("pagehide", () => { if (CALL.state !== "idle" || CALL.incoming) endCall({ notify: true, silent: true }); });
  init();
})();
