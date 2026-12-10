"use strict";
/* Padhai Desk chat: sign in, direct messages, group chats. Talks to /api/chat and polls for new messages. */
(function () {
  const API = "/api/chat", TOKEN_KEY = "padhai-chat-v1", SEEN_KEY = "padhai-chat-seen-v1";
  const C = { ok: null, token: "", name: "", rooms: [], cur: null, msgs: new Map(), seen: {}, mode: "signin", panel: "", busy: false, sending: false };
  let pollT = null, listT = null;
  const view = () => location.hash.slice(1) === "chat";
  const ERR = {
    bad_name: "Usernames use 3 to 20 letters, numbers or underscores.", bad_password: "Password needs at least 6 characters.",
    name_taken: "That username is taken. Try another.", bad_login: "Wrong username or password.", rate_limited: "Too many tries. Wait a minute.",
    no_user: "No one has that username yet.", bad_code: "That invite code is not valid.", group_full: "That group is full (50 people).",
    too_many_rooms: "You have reached the limit of 60 chats.", bad_group_name: "Give the group a name of at least 2 letters.",
    not_member: "You are not in that chat any more.", empty: "Type a message first.", not_configured: "Chat is not set up on this site yet."
  };
  const say = e => toast(ERR[e && e.code] || "Something went wrong. Try again.");

  try { const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); if (t && t.token) { C.token = t.token; C.name = t.name; } } catch (e) {}
  try { C.seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") || {}; } catch (e) {}
  const saveSeen = () => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(C.seen)); } catch (e) {} };

  async function api(body) {
    let res;
    try { res = await fetch(API, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, C.token ? { Authorization: "Bearer " + C.token } : {}), body: JSON.stringify(body) }); }
    catch (e) { throw { code: "network" }; }
    let j = null; try { j = await res.json(); } catch (e) {}
    if (res.status === 401 && C.token && body.action !== "login") { signOut(true); throw { code: "signed_out" }; }
    if (!res.ok) throw { code: (j && j.error) || "upstream_error" };
    return j || {};
  }

  /* ---------- session ---------- */
  function setSession(j) {
    C.token = j.token; C.name = j.name;
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: j.token, name: j.name })); } catch (e) {}
    C.rooms = []; C.cur = null; C.msgs = new Map(); C.panel = "";
    refreshRooms().then(startTimers); render();
  }
  function signOut(expired) {
    C.token = ""; C.name = ""; C.rooms = []; C.cur = null; C.msgs = new Map(); C.panel = ""; stopTimers();
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
    if (expired) toast("Please sign in again."); render(); updateDot();
  }

  /* ---------- data ---------- */
  async function refreshRooms() {
    if (!C.token) return;
    try { C.rooms = (await api({ action: "rooms" })).rooms || []; } catch (e) { return; }
    if (C.cur && !C.rooms.some(r => r.id === C.cur)) C.cur = null;
    updateDot(); if (view()) renderList(); renderHead();
  }
  async function poll() {
    if (!C.token || !C.cur || C.busy) return;
    const id = C.cur; C.busy = true;
    try {
      const since = C.msgs.size ? Math.max(...C.msgs.keys()) : 0;
      const j = await api({ action: "poll", room: id, since });
      if (id !== C.cur) return;
      let added = false; for (const m of j.msgs || []) if (!C.msgs.has(m.s)) { C.msgs.set(m.s, m); added = true; }
      if (added) { renderMsgs(); markSeen(); }
    } catch (e) { if (e.code === "not_member") { C.cur = null; render(); refreshRooms(); } }
    finally { C.busy = false; }
  }
  function markSeen() {
    const r = C.rooms.find(x => x.id === C.cur); if (!r || !C.msgs.size) return;
    const top = Math.max(...C.msgs.keys()); if ((C.seen[r.id] || 0) < top) { C.seen[r.id] = top; saveSeen(); updateDot(); renderList(); }
  }
  const unread = r => Math.max(0, r.seq - (C.seen[r.id] || 0));
  function updateDot() { const n = C.rooms.reduce((a, r) => a + (r.id === C.cur ? 0 : (unread(r) > 0 ? 1 : 0)), 0); const d = $("#chatDot"); if (d) d.hidden = n === 0; }

  function startTimers() {
    stopTimers(); if (!C.token) return;
    const loop = () => { if (view() && !document.hidden) poll(); pollT = setTimeout(loop, 3000); };
    const list = () => { if (!document.hidden) refreshRooms(); listT = setTimeout(list, view() ? 8000 : 20000); };
    pollT = setTimeout(loop, 3000); listT = setTimeout(list, 8000);
  }
  function stopTimers() { clearTimeout(pollT); clearTimeout(listT); }

  async function openRoom(id) {
    C.cur = id; C.msgs = new Map(); C.panel = ""; render();
    try {
      const j = await api({ action: "poll", room: id, since: 0 });
      if (C.cur !== id) return; for (const m of j.msgs || []) C.msgs.set(m.s, m);
      renderMsgs(true); markSeen();
    } catch (e) { say(e); }
    const t = $("#chatIn"); if (t && matchMedia("(min-width: 900px)").matches) t.focus();
  }

  /* ---------- actions ---------- */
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
  async function send() {
    const t = $("#chatIn"); const text = t.value.trim(); if (!text || C.sending || !C.cur) return;
    C.sending = true; $("#chatSend").disabled = true;
    try { const j = await api({ action: "send", room: C.cur, text }); t.value = ""; C.msgs.set(j.msg.s, j.msg); renderMsgs(true); const r = C.rooms.find(x => x.id === C.cur); if (r) { r.seq = Math.max(r.seq, j.msg.s); r.last = { u: j.msg.u, t: j.msg.t.slice(0, 80), ts: j.msg.ts }; } markSeen(); renderList(); }
    catch (er) { say(er); } finally { C.sending = false; const b = $("#chatSend"); if (b) b.disabled = false; t.focus(); }
  }
  async function leave() {
    const r = C.rooms.find(x => x.id === C.cur); if (!r) return;
    if (!$("#leaveBtn").dataset.sure) { const b = $("#leaveBtn"); b.dataset.sure = "1"; b.textContent = "Tap again to leave"; setTimeout(() => { b.dataset.sure = ""; b.textContent = "Leave"; }, 3500); return; }
    try { await api({ action: "leave", room: r.id }); C.cur = null; await refreshRooms(); render(); toast("You left the chat."); } catch (er) { say(er); }
  }
  async function showMembers() {
    try { const j = await api({ action: "members", room: C.cur }); const r = C.rooms.find(x => x.id === C.cur);
      $("#chatInfo").textContent = (r && r.code ? "Invite code " + r.code + " · " : "") + "Members: " + j.members.join(", "); } catch (er) { say(er); }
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
        h("button", { class: "btn", type: "submit" }, C.mode === "signin" ? "Sign in" : "Create account"),
        h("p", { class: "small muted" }, "Your username is what friends search for. Be kind, and never share your address, phone number or password in chat."));
      root.replaceChildren(h("div", { class: "authbox" }, h("h2", {}, "Chat with classmates"), h("p", { class: "muted", style: "margin:4px 0 14px" }, "Message one person or make a study group."), f)); return;
    }
    const panel = C.panel ? h("form", { class: "panelform", onsubmit: submitPanel },
      h("label", { class: "lbl", for: "panelIn" }, C.panel === "dm" ? "Friend's username" : C.panel === "new" ? "Group name" : "Invite code (6 characters)"),
      h("div", { class: "row" }, h("input", { class: "in", id: "panelIn", name: "v", maxlength: C.panel === "join" ? "6" : "40", autocomplete: "off", autocapitalize: C.panel === "new" ? "sentences" : "none", required: true }),
        h("button", { class: "btn sm", type: "submit" }, C.panel === "dm" ? "Open chat" : C.panel === "new" ? "Create" : "Join"),
        h("button", { class: "btn ghost sm", type: "button", onclick: () => { C.panel = ""; render(); } }, "Cancel"))) : null;
    const shell = h("div", { class: "chat-shell" + (C.cur ? " open" : "") },
      h("aside", { class: "chat-side", "aria-label": "Your chats" },
        h("div", { class: "side-top" }, h("b", {}, "@" + C.name), h("button", { class: "linkbtn", type: "button", onclick: () => signOut(false) }, "Sign out")),
        h("div", { class: "row side-actions" },
          h("button", { class: "btn sm", type: "button", onclick: () => { C.panel = "dm"; render(); $("#panelIn").focus(); } }, "New message"),
          h("button", { class: "btn ghost sm", type: "button", onclick: () => { C.panel = "new"; render(); $("#panelIn").focus(); } }, "New group"),
          h("button", { class: "btn ghost sm", type: "button", onclick: () => { C.panel = "join"; render(); $("#panelIn").focus(); } }, "Join group")),
        panel, h("ul", { class: "list roomlist", id: "roomList" })),
      h("section", { class: "chat-main", "aria-label": "Conversation" },
        h("div", { class: "main-top", id: "mainTop" }),
        h("div", { class: "msgs", id: "msgs", role: "log", "aria-live": "polite" }),
        h("form", { class: "chat-compose", id: "chatForm", onsubmit: e => { e.preventDefault(); send(); } },
          h("label", { class: "sr", for: "chatIn" }, "Message"),
          h("textarea", { id: "chatIn", rows: "1", maxlength: "1000", placeholder: "Write a message", onkeydown: e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } } }),
          h("button", { class: "btn", id: "chatSend", type: "submit" }, "Send"))));
    root.replaceChildren(shell); renderList(); renderHead(); renderMsgs(true);
  }
  function renderList() {
    const ul = $("#roomList"); if (!ul) return;
    if (!C.rooms.length) { ul.replaceChildren(h("li", { class: "empty" }, h("b", {}, "No chats yet"), "Start a message with a friend's username, or join a group with an invite code.")); return; }
    ul.replaceChildren(...C.rooms.map(r => { const n = r.id === C.cur ? 0 : unread(r);
      return h("li", {}, h("button", { class: "room" + (r.id === C.cur ? " on" : ""), type: "button", onclick: () => openRoom(r.id) },
        h("span", { class: "av", "aria-hidden": "true" }, r.type === "dm" ? r.name[0].toUpperCase() : "#"),
        h("span", { class: "rt" }, h("b", {}, r.type === "dm" ? "@" + r.name : r.name), h("span", { class: "small muted rl" }, r.last ? (r.last.u === C.name ? "You: " : (r.type === "group" ? r.last.u + ": " : "")) + r.last.t : r.type === "group" ? r.members + " members" : "Say hi")),
        n ? h("span", { class: "unread", "aria-label": n + " new" }, n > 99 ? "99+" : String(n)) : null)); }));
  }
  function renderHead() {
    const t = $("#mainTop"); if (!t) return; const r = C.rooms.find(x => x.id === C.cur);
    $(".chat-shell") && $(".chat-shell").classList.toggle("open", !!r);
    if (!r) { t.replaceChildren(h("span", { class: "muted" }, "Pick a chat on the left, or start a new one.")); return; }
    t.replaceChildren(...[h("button", { class: "btn ghost sm backbtn", type: "button", onclick: () => { C.cur = null; render(); } }, "‹ Chats"),
      h("div", { class: "ttl" }, h("b", {}, r.type === "dm" ? "@" + r.name : r.name), h("span", { class: "small muted", id: "chatInfo" }, r.type === "group" ? (r.code ? "Invite code " + r.code + " · " : "") + r.members + " members" : "Direct message")),
      r.type === "group" ? h("button", { class: "linkbtn", type: "button", onclick: showMembers }, "Members") : null,
      h("button", { class: "linkbtn danger", type: "button", id: "leaveBtn", onclick: leave }, "Leave")].filter(Boolean));
  }
  function renderMsgs(force) {
    const box = $("#msgs"); if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
    if (!C.cur) { box.replaceChildren(h("div", { class: "empty" }, h("b", {}, "No chat open"), "Your messages show here.")); $("#chatForm").hidden = true; return; }
    $("#chatForm").hidden = false;
    const r = C.rooms.find(x => x.id === C.cur), group = r && r.type === "group";
    const list = [...C.msgs.values()].sort((a, b) => a.s - b.s);
    if (!list.length) { box.replaceChildren(h("div", { class: "empty" }, h("b", {}, "No messages yet"), "Say hello.")); return; }
    box.replaceChildren(...list.map(m => { const mine = m.u === C.name;
      return h("div", { class: "msg " + (mine ? "me" : "them") }, (group && !mine) ? h("span", { class: "who" }, "@" + m.u) : null, h("div", { class: "mt" }, m.t), h("span", { class: "stamp" }, fmtTime(m.ts))); }));
    if (force || near) box.scrollTop = box.scrollHeight;
  }

  /* ---------- start ---------- */
  async function init() {
    render();
    try { const r = await fetch(API); const j = r.ok ? await r.json() : null; C.ok = !!(j && j.ok); } catch (e) { C.ok = false; }
    render(); if (C.ok && C.token) { await refreshRooms(); startTimers(); }
  }
  window.addEventListener("hashchange", () => { if (view() && C.token) { refreshRooms(); poll(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && view() && C.token) { refreshRooms(); poll(); } });
  init();
})();
