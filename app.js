
"use strict";
/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in (props || {})) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}

/* ---------- call ringtones ---------- */
const RING_KEY = "padhai-ring-v1";
const RINGTONES = [
  { id: "classic", name: "Classic bell" },
  { id: "chime", name: "Chime" },
  { id: "marimba", name: "Marimba" },
  { id: "digital", name: "Digital beep" },
  { id: "soft", name: "Soft pulse" },
  { id: "silent", name: "Silent (vibrate only)" }
];
const RING = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, timer = null, vib = null, running = false;
  const choice = () => {
    let v = ""; try { v = localStorage.getItem(RING_KEY) || ""; } catch (e) {}
    return RINGTONES.some(r => r.id === v) ? v : "classic";
  };
  function ensure() {
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  function tone(c, freq, at, dur, type, gain, endFreq) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(freq, at);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain || 0.1, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(c.destination); o.start(at); o.stop(at + dur + 0.05);
  }
  const bell = (c, f, at, dur, gain) => {
    tone(c, f, at, dur, "sine", gain);
    tone(c, f * 2.01, at, dur * 0.75, "sine", (gain || 0.12) * 0.4);
  };
  const patterns = {
    classic: { every: 2500, play(c, t) { bell(c, 880, t, 0.55, 0.14); bell(c, 660, t + 0.42, 0.7, 0.11); } },
    chime: { every: 3000, play(c, t) { [523.25, 659.25, 783.99].forEach((f, i) => tone(c, f, t + i * 0.18, 0.65, "sine", 0.1)); } },
    marimba: { every: 2200, play(c, t) { [784, 988, 1175, 988].forEach((f, i) => tone(c, f, t + i * 0.13, 0.24, "triangle", 0.13, f * 0.99)); } },
    digital: { every: 2000, play(c, t) { [1200, 1200, 1600].forEach((f, i) => tone(c, f, t + i * 0.22, 0.14, "square", 0.045)); } },
    soft: { every: 3200, play(c, t) { tone(c, 523.25, t, 0.9, "sine", 0.09); tone(c, 659.25, t + 0.28, 0.9, "sine", 0.07); } },
    silent: { every: 0, play() {} }
  };
  function cycle() {
    const c = ensure(); if (!c) return;
    const p = patterns[choice()] || patterns.classic;
    p.play(c, c.currentTime + 0.03);
    if (running && p.every) timer = setTimeout(cycle, p.every);
  }
  function stop() {
    running = false;
    clearTimeout(timer); timer = null;
    clearInterval(vib); vib = null;
    try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {}
  }
  const unlock = () => { if (running) return; ensure(); };
  document.addEventListener("pointerdown", unlock, { passive: true });
  document.addEventListener("keydown", unlock);
  return {
    list: RINGTONES,
    choice,
    start() {
      stop(); running = true; cycle();
      try {
        if (navigator.vibrate) {
          navigator.vibrate([260, 140, 260]);
          vib = setInterval(() => { try { navigator.vibrate([260, 140, 260]); } catch (e) {} }, 3200);
        }
      } catch (e) {}
    },
    stop,
    preview(id) {
      stop();
      const p = patterns[id] || patterns.classic, c = ensure();
      if (c) p.play(c, c.currentTime + 0.03);
    },
    playing: () => running
  };
})();
window.NEO_RING = RING;
window.REVISE_RING = RING;
function setRingtone(id) {
  const ok = RINGTONES.some(r => r.id === id) ? id : "classic";
  try { localStorage.setItem(RING_KEY, ok); } catch (e) {}
  return ok;
}

/* ---------- browser / native notifications ---------- */
const NOTIFY = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  let alertAudio = null;
  const nativeBridge = () => window.__REVISEDESK_NOTIFY__ || null;
  const isNative = () => !!nativeBridge();
  const supported = () => {
    const n = nativeBridge();
    return n ? n.supported() : typeof Notification !== "undefined";
  };
  const permission = () => {
    const n = nativeBridge();
    if (n) return n.permission();
    return supported() ? Notification.permission : "unsupported";
  };
  function ensure() {
    if (!AC) return null;
    if (!ctx) {
      try { ctx = new AC(); } catch (e) { ctx = null; return null; }
    }
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    }
    return ctx;
  }
  function alertSrc() {
    try { return new URL("alert.wav", document.baseURI || location.href).href; } catch (e) { return "alert.wav"; }
  }
  function preloadAlert() {
    if (!alertAudio) {
      try {
        alertAudio = new Audio(alertSrc());
        alertAudio.preload = "auto";
      } catch (e) { alertAudio = null; }
    }
    return alertAudio;
  }
  function playWavFallback() {
    try {
      const a = preloadAlert();
      if (!a) return;
      try { a.currentTime = 0; } catch (e) {}
      const p = a.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch (e) {}
  }
  function scheduleTones(c, kind) {
    const t = c.currentTime + 0.02;
    function tone(at, freq, dur, gain, type) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine"; o.frequency.setValueAtTime(freq, at);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(gain || 0.12, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g).connect(c.destination); o.start(at); o.stop(at + dur + 0.05);
    }
    if (kind === "alarm") {
      [0, 0.5, 1, 1.5, 2, 2.5].forEach((d, i) => {
        tone(t + d, i % 2 ? 880 : 1180, 0.35, 0.16, "square");
        tone(t + d, i % 2 ? 660 : 1480, 0.28, 0.06, "sine");
      });
    } else {
      tone(t, 880, 0.12, 0.14, "sine");
      tone(t + 0.18, 1180, 0.16, 0.14, "sine");
      tone(t + 0.4, 988, 0.2, 0.1, "sine");
    }
  }
  function beep(kind) {
    kind = kind === "alarm" ? "alarm" : "message";
    const n = nativeBridge();
    if (n && typeof n.playAlert === "function") {
      let handled = false;
      try { handled = n.playAlert(kind) !== false; } catch (e) { handled = false; }
      if (handled) return;
    }
    const c = ensure();
    if (!c) { playWavFallback(); return; }
    const run = () => {
      try {
        if (c.state === "running") { scheduleTones(c, kind); return true; }
      } catch (e) {}
      return false;
    };
    if (c.state === "suspended" && typeof c.resume === "function") {
      let done = false;
      let timer = null;
      const fail = () => { if (done) return; done = true; playWavFallback(); };
      const start = () => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (!run()) playWavFallback();
      };
      timer = setTimeout(fail, 900);
      try {
        const p = c.resume();
        if (p && typeof p.then === "function") {
          p.then(start).catch(() => { if (timer) clearTimeout(timer); fail(); });
          return;
        }
        if (timer) clearTimeout(timer);
      } catch (e) { if (timer) clearTimeout(timer); }
    }
    if (!run()) playWavFallback();
  }
  async function request() {
    const n = nativeBridge();
    if (n) {
      try { return await n.request(); } catch (e) { return "denied"; }
    }
    if (!supported()) return "unsupported";
    try { return await Notification.requestPermission(); }
    catch (e) { return "denied"; }
  }
  async function cancel(tag) {
    const n = nativeBridge();
    if (!n || !tag) return;
    try { n.cancel(tag); } catch (e) {}
  }
  async function show(title, body, opts) {
    const n = nativeBridge();
    if (n) {
      try { return await n.show(title, body, opts || {}); } catch (e) { return false; }
    }
    if (!supported() || Notification.permission !== "granted") return false;
    opts = opts || {};
    const base = new URL("./", location.href).href;
    const options = {
      body: String(body || ""), icon: base + "icon-192.png", badge: base + "icon-192.png",
      data: opts.data || {}, vibrate: opts.vibrate || [180, 80, 180],
      silent: false, requireInteraction: !!opts.requireInteraction
    };
    if (opts.tag) { options.tag = opts.tag; options.renotify = true; }
    if (!window.__REVISEDESK_NATIVE__ && "serviceWorker" in navigator) {
      try {
        const reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise(resolve => setTimeout(() => resolve(null), 2500))
        ]);
        if (reg && reg.showNotification) {
          await reg.showNotification(title, options);
          return true;
        }
      } catch (e) {}
    }
    try { new Notification(title, options); return true; } catch (e) {
      try { new Notification(title, { body: options.body, icon: options.icon }); return true; } catch (e2) { return false; }
    }
  }
  const statusText = () => {
    if (isNative()) {
      const p = permission();
      if (p === "unsupported") return "Notifications are not available in this app build. Timer and call sounds still play while Revise Desk is open.";
      if (p === "granted") return "Notifications are on. Message and call alerts arrive through your device's notifications while Revise Desk is open, including when it is minimized or in the background; focus timer alerts ring while Revise Desk is open and catch up when you return.";
      if (p === "denied") return "Notifications are blocked for Revise Desk. Allow them in your device's notification settings, then reopen the app or check Settings again.";
      return "Notifications are off. Tap Enable notifications so messages, calls and focus alerts can reach you while Revise Desk is open.";
    }
    if (!supported()) return "This browser does not support notifications. Timer and call sounds still play while the app is open.";
    if (Notification.permission === "granted") return "Notifications are on. Message and call alerts can arrive even when Revise Desk is closed; focus timer alerts ring while Revise Desk is open and catch up when you return.";
    if (Notification.permission === "denied") return "Notifications are blocked for this site. Allow them in your browser's site settings, then reload.";
    return "Notifications are off. Tap Enable notifications so messages, calls and focus alerts can reach you.";
  };
  /* Create and unlock the audio context on the first interaction. Creating
     it only when the first message arrives is too late: mobile browsers block
     audio that was not started by a tap, so the alert stayed silent. */
  function unlockAudio() {
    ensure();
    preloadAlert();
  }
  function onChange(fn) {
    const n = nativeBridge();
    if (n && typeof n.onChange === "function") { try { n.onChange(fn); } catch (e) {} }
  }
  function onClick(fn) {
    const n = nativeBridge();
    if (n && typeof n.onClick === "function") { try { n.onClick(fn); } catch (e) {} }
  }
  document.addEventListener("pointerdown", unlockAudio, { passive: true });
  document.addEventListener("keydown", unlockAudio);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) unlockAudio(); });
  window.addEventListener("revisedesk-native-resume", unlockAudio);
  window.addEventListener("revisedesk-native-visibility", e => {
    if (!e || !e.detail || e.detail.visible) unlockAudio();
  });
  return { supported, permission, request, show, cancel, beep, statusText, onChange, onClick, native: isNative };
})();
window.NEO_NOTIFY = NOTIFY;
window.REVISE_NOTIFY = NOTIFY;

const dkey = t => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- state ---------- */
const LS = "padhai-desk-v1";
const blank = () => ({
  v: 1, updatedAt: 0, xp: 0, goal: 30, lang: "Hinglish", focusMin: 25, lastSubject: "",
  subjects: ["Maths", "Science", "English", "Social Science", "Physics", "Chemistry", "Biology", "Coding"],
  sessions: [], tasks: [], quizzes: [], quizXp: {}, gameBest: 0, gamePlays: 0, gameXp: {}, gameScores: {}, gameWins: {}, gameFlags: {}, badges: {}, tasksDone: 0, seeded: false
});
let S = blank();
try { const raw = localStorage.getItem(LS); if (raw) S = Object.assign(blank(), JSON.parse(raw)); } catch (e) {}
if (!S.seeded) {
  S.seeded = true;
  S.tasks.push(
    { id: "ex1", title: "Revise Light: reflection and refraction", subj: "Science", done: false, xpGiven: false, steps: [], example: true },
    { id: "ex2", title: "Solve 10 quadratic equations", subj: "Maths", done: false, xpGiven: false, steps: [], example: true }
  );
}

function save() {
  S.updatedAt = Date.now();
  try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {}
}

/* ---------- derived ---------- */
const LEVELS = ["Fresher", "Learner", "Achiever", "Scholar", "Topper", "Gold Medalist"];
const level = () => Math.floor(S.xp / 100) + 1;
function minutesByDay() { const m = {}; for (const s of S.sessions) { const k = dkey(s.t); m[k] = (m[k] || 0) + s.m; } return m; }
function streak() {
  const m = minutesByDay(); const d = new Date(); let n = 0;
  if ((m[dkey(d)] || 0) < 10) d.setDate(d.getDate() - 1);
  while ((m[dkey(d)] || 0) >= 10) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function bestStreak() {
  const m = minutesByDay();
  const keys = Object.keys(m).filter(k => m[k] >= 10).sort();
  let best = 0, run = 0, prev = null;
  for (const k of keys) {
    const [y, mo, da] = k.split("-").map(Number); const d = new Date(y, mo - 1, da, 12);
    run = prev && Math.round((d - prev) / 864e5) === 1 ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  return best;
}
const totalMin = () => S.sessions.reduce((a, s) => a + s.m, 0);
const langName = () => S.lang === "Hindi" ? "Hindi (Devanagari script)" : S.lang === "Hinglish" ? "Hinglish (Hindi written in English letters, mixed with simple English)" : "simple English";

const BADGES = [
  { id: "first", name: "First focus", desc: "Finish one focus session", test: () => S.sessions.length >= 1 },
  { id: "s3", name: "Three in a row", desc: "3-day streak", test: () => bestStreak() >= 3 },
  { id: "s7", name: "Week warrior", desc: "7-day streak", test: () => bestStreak() >= 7 },
  { id: "h10", name: "Ten hours", desc: "10 hours of focus in total", test: () => totalMin() >= 600 },
  { id: "ace", name: "Quiz ace", desc: "Full marks on a 5-question quiz", test: () => S.quizzes.some(q => q.total >= 5 && q.score === q.total) },
  { id: "gamer", name: "Game on", desc: "Finish 5 game rounds", test: () => (Number(S.gamePlays) || 0) >= 5 },
  { id: "champ", name: "Arcade champ", desc: "Score 500+ in 2048 or Snake", test: () => Math.max(Number(S.gameScores && S.gameScores["2048"]) || 0, Number(S.gameScores && S.gameScores.snake) || 0) >= 500 },
  { id: "tile2048", name: "2048 club", desc: "Reach the 2048 tile", test: () => !!(S.gameFlags && S.gameFlags["2048win"]) },
  { id: "t10", name: "Task finisher", desc: "Complete 10 tasks", test: () => S.tasksDone >= 10 }
];
function checkBadges() {
  for (const b of BADGES) if (!S.badges[b.id] && b.test()) { S.badges[b.id] = Date.now(); toast("Badge unlocked: " + b.name); }
}
function addXp(n) {
  const before = level(); S.xp += n;
  if (level() > before) toast("Level up! You are now level " + level() + ", " + LEVELS[Math.min(level() - 1, LEVELS.length - 1)]);
}

/* ---------- navigation ---------- */
const VIEWS = ["today", "plan", "tutor", "quiz", "games", "chat", "progress", "settings"];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "today";
  if (v !== "games") cancelGame();
  VIEWS.forEach(n => { $("#v-" + n).hidden = n !== v; });
  $$(".tabs a[data-view]").forEach(a => { if (a.dataset.view === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  $("#main").scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

/* ---------- AI (served by this site's /api/ai function) ---------- */
const ai = { status: "pending" };
const API_BASE = window.__REVISEDESK_API_BASE__ || "";
const API = API_BASE + "/api/ai";
function aiError(e) {
  const c = e && e.code;
  if (c === "rate_limited") return "Too many requests. Wait a minute and try again.";
  if (c === "not_configured") return "The AI is not set up on this site yet.";
  if (c === "cancelled") return "";
  if (c === "invalid_json" || c === "bad_request") return "Could not answer that. Try rewording it.";
  return "Could not reach the AI. Try again in a moment.";
}
async function apiCall(body, signal) {
  let res;
  try { res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }); }
  catch (e) { throw { code: e && e.name === "AbortError" ? "cancelled" : "upstream_error" }; }
  if (!res.ok) {
    let c = res.status === 429 ? "rate_limited" : "upstream_error";
    try { const j = await res.json(); if (j && j.error) c = j.error; } catch (e) {}
    throw { code: c };
  }
  return res;
}
async function apiJson(body) {
  const res = await apiCall(body);
  let j = null; try { j = await res.json(); } catch (e) {}
  if (!j || j.data == null) throw { code: "invalid_json" };
  return j.data;
}
async function apiTutor(history, signal, onText) {
  const res = await apiCall({ task: "tutor", lang: S.lang, messages: history }, signal);
  const rd = res.body.getReader(), dec = new TextDecoder(); let text = "";
  try {
    for (;;) { const { done, value } = await rd.read(); if (done) break; const t = dec.decode(value, { stream: true }); if (t) { text += t; onText(text); } }
  } catch (e) { throw { code: e && e.name === "AbortError" ? "cancelled" : "upstream_error", text }; }
  if (!text.trim()) throw { code: "upstream_error" };
  return text;
}
async function initAi() {
  ai.status = "pending"; renderAiState();
  try {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(API, { signal: ctrl.signal }); clearTimeout(t);
    const j = r.ok ? await r.json() : null; ai.status = j && j.ok ? "on" : "off";
  } catch (e) { ai.status = "off"; }
  renderAiState();
}
function renderAiState() {
  const on = ai.status === "on", off = ai.status === "off";
  $$("[data-ai]").forEach(e => { e.hidden = !on; });
  $$("[data-noai]").forEach(e => { e.hidden = !off; });
  renderTutorStatus();
  renderTasks();
}

/* ---------- timer ---------- */
const C = 2 * Math.PI * 88;
const T = { running: false, started: false, dur: 25 * 60000, left: 25 * 60000, endAt: 0, iv: null, subject: "" };
let wake = null;
function fmt(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }
function renderTimer() {
  const left = T.running ? T.endAt - Date.now() : T.left;
  $("#timeText").textContent = fmt(left);
  $("#ringArc").style.strokeDashoffset = String(C * (1 - (T.dur - left) / T.dur));
  $("#timeSub").textContent = T.running ? "stay with it" : T.started ? "paused" : "minutes of focus";
  $("#startBtn").textContent = T.running ? "Pause" : T.started ? "Resume" : "Start";
  $("#finishBtn").hidden = !T.started; $("#resetBtn").hidden = !T.started;
  $("#subjectIn").disabled = T.started;
  $$("#durChips .chip").forEach(b => { b.disabled = T.started; b.setAttribute("aria-pressed", String(Number(b.dataset.m) * 60000 === T.dur)); });
  document.title = T.running ? fmt(left) + " · Revise Desk" : "Revise Desk";
}
function tick() { if (T.endAt - Date.now() <= 0) completeSession(); else renderTimer(); }
function startPause() {
  if (T.running) {
    T.left = T.endAt - Date.now(); T.running = false; clearInterval(T.iv);
    if (wake) { wake.release().catch(() => {}); wake = null; }
  } else {
    if (!T.started) { T.started = true; T.subject = $("#subjectIn").value.trim() || "General"; }
    T.running = true; T.endAt = Date.now() + T.left; T.iv = setInterval(tick, 250);
    try { if (navigator.wakeLock) navigator.wakeLock.request("screen").then(l => { wake = l; }).catch(() => {}); } catch (e) {}
  }
  renderTimer();
}
function resetTimer() {
  clearInterval(T.iv); T.running = false; T.started = false; T.left = T.dur;
  if (wake) { wake.release().catch(() => {}); wake = null; }
  renderTimer();
}
function recordSession(min) {
  const subj = T.subject || "General";
  S.sessions.push({ t: Date.now(), m: min, s: subj });
  if (S.sessions.length > 400) S.sessions = S.sessions.slice(-400);
  if (subj !== "General" && !S.subjects.some(x => x.toLowerCase() === subj.toLowerCase())) S.subjects.push(subj);
  S.lastSubject = subj === "General" ? "" : subj;
  addXp(min); checkBadges(); save(); renderAll();
}
function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
    const ctx = new Ctx(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 660; g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 1);
  } catch (e) {}
}
function completeSession() {
  const min = Math.round(T.dur / 60000), subj = T.subject || "General";
  if (!NOTIFY.native()) beep();
  NOTIFY.beep("alarm");
  const focusNotify = {
    tag: "focus-done", data: { url: "./#today" }, requireInteraction: true
  };
  if (NOTIFY.native()) focusNotify.silent = true;
  NOTIFY.show("Focus session complete", min + " minutes of " + subj + " logged. +" + min + " XP", focusNotify);
  recordSession(min); toast("Session done: " + min + " min logged, +" + min + " XP"); resetTimer();
}
function finishEarly() {
  const elapsed = T.dur - (T.running ? T.endAt - Date.now() : T.left);
  const min = Math.floor(elapsed / 60000);
  if (min >= 1) { recordSession(min); toast(min + " min logged, +" + min + " XP"); }
  else toast("Under a minute, so it was not counted.");
  resetTimer();
}

/* ---------- render: today ---------- */
function renderSubjects() {
  const dl = $("#subjList"); dl.replaceChildren(...S.subjects.map(s => h("option", { value: s })));
  const sel = $("#taskSubj"); const cur = sel.value;
  sel.replaceChildren(h("option", { value: "" }, "No subject"), ...S.subjects.map(s => h("option", { value: s }, s)));
  sel.value = S.subjects.includes(cur) ? cur : "";
}
function renderToday() {
  const now = new Date(), hr = now.getHours();
  $("#dateLine").textContent = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  $("#h-today").textContent = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  const m = minutesByDay(), today = m[dkey(now)] || 0;
  $("#todayMin").textContent = today; $("#goalMin").textContent = S.goal;
  const gp = Math.min(100, Math.round(today / S.goal * 100));
  $("#goalFill").style.width = gp + "%"; $("#goalMeter").setAttribute("aria-valuenow", gp);
  $("#streakNum").textContent = streak();
  const lv = level(), inLv = S.xp % 100;
  $("#lvlText").textContent = "Lv " + lv + " " + LEVELS[Math.min(lv - 1, LEVELS.length - 1)];
  $("#xpFill").style.width = inLv + "%"; $("#xpMeter").setAttribute("aria-valuenow", inLv);
  $("#xpNote").textContent = (100 - inLv) + " XP to level " + (lv + 1);

  const days = []; for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push({ d, min: m[dkey(d)] || 0 }); }
  const scale = Math.max(S.goal, ...days.map(x => x.min), 10) * 1.1;
  $("#bars").replaceChildren(...days.map((x, i) => h("div", { class: "bar-col" + (i === 6 ? " today" : "") },
    h("span", { class: "v" }, x.min ? String(x.min) : ""),
    h("div", { class: "b", style: "height:" + Math.max(2, Math.round(x.min / scale * 100)) + "px", title: x.min + " min" }),
    h("span", { class: "d" }, x.d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 3)))));
  const gl = $("#goalLine"); gl.style.bottom = (22 + Math.round(S.goal / scale * 100)) + "px"; gl.style.top = "auto";
  $("#goalLbl").textContent = "goal " + S.goal;

  const next = S.tasks.filter(t => !t.done).slice(0, 4);
  $("#nextList").replaceChildren(...(next.length ? next.map(t => taskCard(t, true)) :
    [h("li", { class: "empty" }, h("b", {}, "Nothing pending"), "Add a task in Plan and it shows up here.")]));
}

/* ---------- render: tasks ---------- */
function toggleTask(t, on) {
  t.done = on;
  if (on && !t.xpGiven) { t.xpGiven = true; S.tasksDone++; addXp(5); toast("Task done, +5 XP"); checkBadges(); }
  save(); renderAll();
}
function taskCard(t, compact) {
  const li = h("li", { class: "task" + (t.done ? " done" : "") });
  const cb = h("input", { type: "checkbox", "aria-label": "Mark done: " + t.title, onchange: e => toggleTask(t, e.target.checked) });
  cb.checked = t.done;
  const main = h("div", { class: "t-main" }, h("div", { class: "t-title" }, t.title),
    h("div", { class: "tags" }, t.subj ? h("span", { class: "tag" }, t.subj) : null, t.example ? h("span", { class: "tag ex" }, "Example") : null));
  li.append(h("div", { class: "task-head" }, cb, main));
  if (compact) return li;
  const acts = h("div", { class: "task-actions" });
  if (ai.status === "on" && !t.steps.length && !t.done) {
    const b = h("button", { class: "linkbtn", type: "button" }, "Split into steps");
    b.addEventListener("click", () => splitTask(t, b)); acts.append(b);
  }
  acts.append(h("button", { class: "linkbtn danger", type: "button", onclick: () => { S.tasks = S.tasks.filter(x => x !== t); save(); renderAll(); } }, "Delete"));
  main.append(acts);
  if (t.steps.length) {
    li.append(h("ul", { class: "steps" }, t.steps.map(s => {
      const c = h("input", { type: "checkbox", onchange: e => {
        s.d = e.target.checked;
        if (t.steps.every(x => x.d) && !t.done) toggleTask(t, true); else { save(); renderAll(); }
      } });
      c.checked = s.d;
      return h("li", {}, h("label", {}, c, h("span", { class: s.d ? "sdone" : "" }, s.t)));
    })));
  }
  return li;
}
function renderTasks() {
  const list = $("#taskList");
  const sorted = [...S.tasks.filter(t => !t.done), ...S.tasks.filter(t => t.done)];
  list.replaceChildren(...(sorted.length ? sorted.map(t => taskCard(t, false)) :
    [h("li", { class: "empty" }, h("b", {}, "No tasks yet"), "Write what you need to finish today. Small and specific works best.")]));
}
async function splitTask(t, btn) {
  btn.disabled = true; btn.textContent = "Splitting…";
  try {
    const steps = await apiJson({ task: "split", lang: S.lang, title: t.title, subject: t.subj || "" });
    const clean = (Array.isArray(steps) ? steps : []).filter(x => typeof x === "string" && x.trim()).slice(0, 8);
    if (!clean.length) throw { code: "invalid_json" };
    t.steps = clean.map(x => ({ t: x.trim().slice(0, 160), d: false })); save(); renderAll();
  } catch (e) { const m = aiError(e); if (m) toast(m); btn.disabled = false; btn.textContent = "Split into steps"; }
}

/* ---------- tutor ---------- */
const TUTOR_LS = "padhai-tutor-chats-v1";
let ctl = null, tutorBusy = false, tutorReqSeq = 0;
let tutorChats = [], activeChatId = "";
function blankTutorChat() {
  return {
    id: "tc" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: "New chat", createdAt: Date.now(), updatedAt: Date.now(), messages: []
  };
}
function cleanTutorMessage(m) {
  if (!m || (m.role !== "user" && m.role !== "assistant")) return null;
  const out = { role: m.role, content: String(m.content == null ? "" : m.content) };
  if (m.web) out.web = true;
  if (Array.isArray(m.sources) && m.sources.length) {
    out.sources = m.sources.slice(0, 6).map(s => ({ title: String((s && s.title) || ""), url: String((s && s.url) || "") }));
  }
  if (m.search) out.search = String(m.search);
  return out;
}
function loadTutorChats() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(TUTOR_LS) || "null"); } catch (e) {}
  const chats = [];
  if (saved && Array.isArray(saved.chats)) {
    for (const c of saved.chats.slice(0, 40)) {
      if (!c || !c.id) continue;
      const messages = Array.isArray(c.messages) ? c.messages.map(cleanTutorMessage).filter(Boolean).slice(-200) : [];
      chats.push({
        id: String(c.id),
        title: String(c.title || "New chat").slice(0, 80) || "New chat",
        createdAt: Number(c.createdAt) || Date.now(),
        updatedAt: Number(c.updatedAt) || Date.now(),
        messages
      });
    }
  }
  if (!chats.length) chats.push(blankTutorChat());
  tutorChats = chats;
  activeChatId = saved && chats.some(c => c.id === saved.activeId) ? saved.activeId : chats[0].id;
}
loadTutorChats();
function activeChat() {
  let c = tutorChats.find(x => x.id === activeChatId);
  if (!c) {
    if (!tutorChats.length) tutorChats.push(blankTutorChat());
    c = tutorChats[0];
    activeChatId = c.id;
  }
  return c;
}
function saveTutorChats() {
  try {
    localStorage.setItem(TUTOR_LS, JSON.stringify({
      activeId: activeChatId,
      chats: tutorChats.slice(0, 40).map(c => ({
        id: c.id, title: c.title || "New chat", createdAt: c.createdAt, updatedAt: c.updatedAt,
        messages: c.messages.filter(m => !m.pending).map(cleanTutorMessage).filter(Boolean).slice(-200)
      }))
    }));
  } catch (e) {}
}
function cancelTutorWork() {
  if (ctl) { try { ctl.abort(); } catch (e) {} }
  ctl = null;
  tutorReqSeq++;
  tutorBusy = false;
  for (const c of tutorChats) c.messages = c.messages.filter(m => !m.pending);
  const stop = $("#stopBtn"); if (stop) stop.hidden = true;
  const askBtn = $("#askBtn"); if (askBtn) askBtn.disabled = false;
}
function selectTutorChat(id) {
  if (id === activeChatId) { const inp = $("#tutorIn"); if (inp) inp.focus(); return; }
  const target = tutorChats.find(c => c.id === id);
  if (!target) return;
  cancelTutorWork();
  activeChatId = id;
  saveTutorChats();
  renderRelated([]);
  renderTutorChats();
  const inp = $("#tutorIn"); if (inp) inp.focus();
}
function startNewTutorChat() {
  const cur = activeChat();
  if (!cur.messages.length) {
    const inp = $("#tutorIn"); if (inp) inp.focus();
    return;
  }
  cancelTutorWork();
  const chat = blankTutorChat();
  tutorChats.unshift(chat);
  while (tutorChats.length > 40) {
    let idx = tutorChats.length - 1;
    while (idx >= 0 && tutorChats[idx].id === chat.id) idx--;
    if (idx < 0) break;
    tutorChats.splice(idx, 1);
  }
  activeChatId = chat.id;
  saveTutorChats();
  renderRelated([]);
  renderTutorChats();
  const inp = $("#tutorIn"); if (inp) inp.focus();
}
function deleteTutorChat(id) {
  const idx = tutorChats.findIndex(c => c.id === id);
  if (idx < 0) return;
  if (id === activeChatId) cancelTutorWork();
  tutorChats.splice(idx, 1);
  if (!tutorChats.length) tutorChats.push(blankTutorChat());
  if (!tutorChats.some(c => c.id === activeChatId)) {
    activeChatId = tutorChats[Math.min(idx, tutorChats.length - 1)].id;
  }
  saveTutorChats();
  if (id === activeChatId) renderRelated([]);
  renderTutorChats();
  const inp = $("#tutorIn"); if (inp) inp.focus();
}
function renderTutorChatList() {
  const box = $("#tutorChatList");
  if (!box) return;
  const list = tutorChats.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  box.replaceChildren(...list.map(c => {
    const active = c.id === activeChatId;
    const n = c.messages.filter(m => m.role === "user").length;
    const open = h("button", {
      class: "tutor-chat-open", type: "button",
      "aria-current": active ? "true" : false,
      title: c.title || "New chat",
      onclick: () => selectTutorChat(c.id)
    },
      h("span", { class: "tutor-chat-title" }, c.title || "New chat"),
      h("span", { class: "tutor-chat-meta" }, n ? n + " question" + (n === 1 ? "" : "s") : "Empty chat")
    );
    const del = h("button", {
      class: "tutor-chat-del", type: "button",
      "aria-label": "Delete chat: " + (c.title || "New chat"),
      title: "Delete chat",
      onclick: e => { e.stopPropagation(); deleteTutorChat(c.id); }
    }, "×");
    return h("div", { class: "tutor-chat-item" + (active ? " active" : "") }, open, del);
  }));
}
function renderTutorChats() {
  renderTutorChatList();
  renderChat();
}
function renderChat() {
  const box = $("#chat");
  if (!box) return;
  const turns = activeChat().messages;
  if (!turns.length) {
    box.replaceChildren(
      h("div", { class: "bubble bot" }, "Hi! I am Revise Desk, your study tutor. Ask me any school question, or type a maths problem and I will solve it step by step."),
      h("div", { class: "bubble bot" }, "Try:\n• What is photosynthesis?\n• Solve 2x + 5 = 17\n• What is the capital of Australia?")
    );
    return;
  }
  box.replaceChildren(...turns.map(t => {
    const kids = [t.content];
    if (t.web) kids.push(h("span", { class: "tag web-tag" }, "Web answer"));
    if (t.webPending) kids.push(h("div", { class: "small muted web-status" }, "Searching the web…"));
    if (t.sources && t.sources.length) {
      const links = t.sources.map(s => {
        const url = externalUrl(s.url);
        return url ? h("a", { class: "search-link", href: url, target: "_blank", rel: "noopener noreferrer" }, s.title || new URL(url).hostname) : null;
      }).filter(Boolean);
      if (links.length) kids.push(h("div", { class: "search-wrap web-sources" }, h("span", { class: "small muted" }, "Sources: "), ...links));
    }
    if (t.search) {
      kids.push(h("div", { class: "search-wrap" },
        h("a", { class: "search-link", href: t.search, target: "_blank", rel: "noopener noreferrer" }, t.sources && t.sources.length ? "Open these results on Google ↗" : "Search this question on Google ↗")
      ));
    }
    return h("div", { class: "bubble " + (t.role === "user" ? "me" : "bot") }, kids);
  }));
  box.scrollTop = box.scrollHeight;
}
function externalUrl(u) {
  try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch (e) { return ""; }
}
function renderRelated(qs) {
  const box = $("#related"); if (!box) return;
  if (!qs || !qs.length) { box.hidden = true; box.replaceChildren(); return; }
  box.hidden = false;
  box.replaceChildren(...qs.map(q => h("button", { class: "chip", type: "button", onclick: () => { const i = $("#tutorIn"); i.value = q; i.focus(); } }, q)));
}
function renderTutorStatus() {
  const n = window.TUTOR ? window.TUTOR.count() : 0;
  const on = ai.status === "on";
  const dot = $("#tutorDot"), status = $("#tutorStatus"), count = $("#tutorCount"), note = $("#tutorNote");
  if (dot) dot.className = "tutor-dot " + (on ? "ai" : "local");
  if (status) status.textContent = on ? "AI tutor · Gemini" : ai.status === "pending" ? "Built-in tutor · ready" : "Built-in tutor · works offline";
  if (count) { count.hidden = !n; count.textContent = n ? n.toLocaleString("en-IN") + " answers" : ""; }
  if (note) note.textContent = on
    ? "AI answers in " + (S.lang === "Hindi" ? "Hindi" : S.lang === "Hinglish" ? "Hinglish" : "simple English") + ". If the AI cannot be reached, the built-in tutor answers and searches the web when it is unsure."
    : "Works without an API key, even offline. When the built-in bank is unsure, it searches the web automatically for an answer and sources.";
}
function localAnswer(q, history) {
  try {
    if (!window.TUTOR) throw new Error("missing");
    const r = window.TUTOR.answer(q, { history: history || [] });
    return { text: (r && r.text) || "I could not answer that yet. Try rephrasing it.", related: (r && r.related) || [], search: (r && r.search) || "" };
  } catch (e) {
    return { text: "Something went wrong while answering. Reload the page and try again.", related: [], search: "" };
  }
}
async function searchWeb(q, signal) {
  const res = await apiCall({ task: "search", q, lang: S.lang }, signal);
  let j = null; try { j = await res.json(); } catch (e) {}
  if (!j || !j.data) throw { code: "invalid_json" };
  return j.data;
}
/* Tiny, repeated-letter or conversational follow-ups should stay with the
   built-in tutor instead of being sent to a web search that may latch onto
   an unrelated page (for example "uuu" matching an airport code). */
function shouldWebSearch(q) {
  const raw = String(q || "").trim().toLowerCase();
  if (!raw) return false;
  const words = raw.replace(/[^a-z0-9\u0900-\u097f]+/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  if (words.every(w => /^(.)\1+$/.test(w))) return false;
  const chars = raw.replace(/[^a-z0-9\u0900-\u097f]/g, "");
  if (chars.length < 3) return false;
  if (words.length === 1) {
    const w = words[0];
    if (w.length < 3) return false;
    if (/^[a-z]+$/.test(w) && !/[aeiouy]/.test(w) && w.length <= 4) return false;
    if (/^[a-z]+$/.test(w) && /[bcdfghjklmnpqrstvwxz]{5,}/.test(w)) return false;
  }
  if (/^(hi|hello|hey|namaste|thanks|thank you|ok|okay|yes|no|bye|goodbye)(\s|$)/.test(raw) && words.length <= 3) return false;
  if (/\b(prev\w*|last|earlier)\b.*\b(message|messages|question|questions|answer|reply)\b/.test(raw) ||
      /\b(message|messages|question|questions|answer|reply)\b.*\b(prev\w*|last|earlier)\b/.test(raw)) return false;
  if (/\b(who are you|your name|what can you do|what are you)\b/.test(raw)) return false;
  /* Short pronoun follow-ups are answered from the previous tutor turn. */
  if (words.length <= 10 && /^(?:(?:so|and|ok(?:ay)?|then|but)\s+)?(?:what\s+(?:does|do|did)\s+(?:it|that|this|they|those|these)\b|what\s+(?:is|was)\s+(?:it|that|this)\b|(?:explain|describe|clarify|summari[sz]e)\s+(?:it|that|this)\b|tell\s+me\s+(?:more\s+)?about\s+(?:it|that|this)\b|why\s+(?:does|did|is|was)\s+(?:it|that|this)\s+so\b)/.test(raw)) return false;
  return true;
}
async function webFallback(q, bot, chat, reqId) {
  if (chat.messages.indexOf(bot) < 0) return;
  if (!shouldWebSearch(q)) {
    bot.pending = false; bot.webPending = false;
    if (chat.id === activeChatId) renderChat();
    if (reqId === tutorReqSeq) { const stop = $("#stopBtn"); if (stop) stop.hidden = true; saveTutorChats(); }
    return;
  }
  bot.webPending = true;
  if (chat.id === activeChatId) renderChat();
  const controller = new AbortController();
  ctl = controller;
  if (chat.id === activeChatId) { const stop = $("#stopBtn"); if (stop) stop.hidden = false; }
  try {
    const data = await searchWeb(q, controller.signal);
    if (chat.messages.indexOf(bot) < 0) return;
    if (data && data.answer && Array.isArray(data.results) && data.results.length) {
      bot.content = data.answer;
      bot.web = true;
      bot.sources = data.results.slice(0, 4);
      bot.search = externalUrl(data.google) || "";
    }
  } catch (e) {
    if (e && e.code === "cancelled") return;
    /* Keep the built-in answer when the web search is unavailable. */
  } finally {
    bot.webPending = false;
    if (ctl === controller) ctl = null;
    if (chat.messages.indexOf(bot) >= 0) bot.pending = false;
    if (chat.id === activeChatId) renderChat();
    if (reqId === tutorReqSeq) {
      const stop = $("#stopBtn"); if (stop) stop.hidden = true;
      if (chat.messages.indexOf(bot) >= 0) saveTutorChats();
    }
  }
}
async function ask() {
  const inp = $("#tutorIn"), q = inp.value.trim();
  if (!q || tutorBusy) return;
  const chat = activeChat();
  if (!chat.title || chat.title === "New chat") {
    chat.title = q.length > 44 ? q.slice(0, 43).trim() + "…" : q;
  }
  tutorBusy = true; $("#askBtn").disabled = true; renderRelated([]);
  const seq = ++tutorReqSeq;
  /* Keep earlier turns for local follow-up questions such as "what was my
     previous message?". The current question is not part of the history. */
  const before = chat.messages
    .filter(m => !m.pending && m.content && m.content !== "Thinking…")
    .slice(-24)
    .map(m => ({ role: m.role, content: m.content }));
  chat.messages.push({ role: "user", content: q });
  chat.updatedAt = Date.now();
  inp.value = "";
  const bot = { role: "assistant", content: "Thinking…", pending: true };
  chat.messages.push(bot);
  saveTutorChats();
  renderTutorChatList();
  renderChat();
  const history = chat.messages.filter(m => m.role === "user" || !m.pending).slice(-12).map(t => ({ role: t.role, content: t.content }));
  const paint = text => {
    bot.content = text;
    if (chat.id !== activeChatId) return;
    const box = $("#chat"), done = chat.messages.indexOf(bot) < 0;
    if (done) return;
    const el = box && box.lastElementChild;
    if (el && el.classList.contains("bot")) { el.textContent = text; box.scrollTop = box.scrollHeight; }
  };
  try {
    if (ai.status === "on") {
      const controller = new AbortController(); ctl = controller; $("#stopBtn").hidden = false;
      try {
        const text = await apiTutor(history, controller.signal, paint);
        paint(text);
        bot.pending = false;
      } catch (e) {
        if (e && e.code === "cancelled") {
          const i = chat.messages.indexOf(bot);
          if (i >= 0) chat.messages.splice(i, 1);
          return;
        }
        if (chat.messages.indexOf(bot) < 0) return;
        const res = localAnswer(q, before);
        bot.pending = false;
        paint(res.text); bot.search = res.search;
        if (chat.id === activeChatId) renderRelated(res.related);
        const m = aiError(e);
        toast(m ? m + " Answered from the built-in tutor." : "AI unavailable. Answered from the built-in tutor.");
        if (res.search) await webFallback(q, bot, chat, seq);
      }
    } else {
      await new Promise(r => setTimeout(r, 180));
      if (chat.messages.indexOf(bot) < 0) return;
      const res = localAnswer(q, before);
      bot.pending = false;
      paint(res.text); bot.search = res.search;
      if (chat.id === activeChatId) renderRelated(res.related);
      if (res.search) await webFallback(q, bot, chat, seq);
    }
  } finally {
    if (chat.messages.indexOf(bot) >= 0) bot.pending = false;
    if (seq === tutorReqSeq) {
      ctl = null; tutorBusy = false; $("#askBtn").disabled = false; $("#stopBtn").hidden = true;
      saveTutorChats();
      renderTutorChatList();
      renderChat();
    }
  }
}

/* ---------- quiz ---------- */
const BANK = [
  { q: "Ana Sagar Lake is in which city of Rajasthan?", o: ["Ajmer", "Udaipur", "Jaisalmer", "Bikaner"], a: 0, why: "Ana Sagar is an artificial lake in Ajmer." },
  { q: "Which gas do plants take in for photosynthesis?", o: ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"], a: 1, why: "Plants absorb carbon dioxide and release oxygen." },
  { q: "What is 15% of 200?", o: ["25", "30", "35", "40"], a: 1, why: "15/100 × 200 = 30." },
  { q: "What does HTML stand for?", o: ["HyperText Markup Language", "High Transfer Machine Language", "Hyperlink Tool Logic", "Home Text Layer"], a: 0, why: "HTML gives a web page its structure." },
  { q: "What is the SI unit of force?", o: ["Joule", "Pascal", "Newton", "Watt"], a: 2, why: "Force is measured in newtons (kg·m/s²)." },
  { q: "What is the chemical symbol of sodium?", o: ["So", "Sd", "Na", "S"], a: 2, why: "Na comes from the Latin name natrium." },
  { q: "Kota stands on the bank of which river?", o: ["Banas", "Chambal", "Luni", "Mahi"], a: 1, why: "Kota is on the Chambal river." },
  { q: "What are the roots of x² − 5x + 6 = 0?", o: ["1 and 6", "2 and 3", "−2 and −3", "5 and 1"], a: 1, why: "It factors as (x − 2)(x − 3) = 0." },
  { q: "Which part of the cell is called its powerhouse?", o: ["Nucleus", "Ribosome", "Mitochondria", "Golgi body"], a: 2, why: "Mitochondria release energy from food as ATP." },
  { q: "Who wrote the Indian national anthem, Jana Gana Mana?", o: ["Bankim Chandra Chatterjee", "Rabindranath Tagore", "Sarojini Naidu", "Subramania Bharati"], a: 1, why: "Rabindranath Tagore wrote it in 1911." }
];
const Q = { items: [], i: 0, score: 0, picked: null, topic: "", source: "" };
function startQuiz(items, topic, source) { Q.items = items; Q.i = 0; Q.score = 0; Q.picked = null; Q.topic = topic; Q.source = source; renderQuiz(); }
function practice() {
  const subj = $("#practiceSubj").value || "Mixed", n = Number($("#practiceN").value) || 10;
  const items = window.QBANK ? window.QBANK.make(subj, n) : [];
  if (!items.length) { toast("No questions found for that subject."); return; }
  startQuiz(items, subj + " practice", "bank");
}
function initBank() {
  if (!window.QBANK) return;
  $("#practiceSubj").replaceChildren(...window.QBANK.names().map(n => h("option", { value: n }, n === "Maths" ? "Maths (endless new problems)" : n)));
  $("#bankNote").textContent = "Maths makes fresh numbers every time, so it never runs out. Other subjects hold " + window.QBANK.count() + " written questions and are shuffled each round. Correct answers earn 10 XP each, up to 100 XP a day.";
}
async function makeQuiz() {
  const topic = $("#quizTopic").value.trim();
  if (!topic) { $("#quizNote").textContent = "Type a topic first."; $("#quizTopic").focus(); return; }
  const btn = $("#makeQuiz"); btn.disabled = true; btn.textContent = "Writing questions…"; $("#quizNote").textContent = "";
  try {
    const raw = await apiJson({ task: "quiz", lang: S.lang, topic, difficulty: $("#quizDiff").value });
    const ok = (Array.isArray(raw) ? raw : []).filter(x => x && typeof x.q === "string" && Array.isArray(x.o) && x.o.length === 4 && x.o.every(o => typeof o === "string") && Number.isInteger(x.a) && x.a >= 0 && x.a < 4)
      .slice(0, 5).map(x => { const idx = shuffle([0, 1, 2, 3]); return { q: x.q, o: idx.map(i => x.o[i]), a: idx.indexOf(x.a), why: typeof x.why === "string" ? x.why : "" }; });
    if (ok.length < 3) throw { code: "invalid_json" };
    startQuiz(ok, topic, "ai");
  } catch (e) { const m = aiError(e); if (m) $("#quizNote").textContent = m; }
  finally { btn.disabled = false; btn.textContent = "Make 5 questions with AI"; }
}
function renderQuiz() {
  const box = $("#quizBox");
  if (!Q.items.length) { box.replaceChildren(h("div", { class: "empty" }, h("b", {}, "No quiz running"), "Start one on the left. Questions appear here.")); return; }
  if (Q.i >= Q.items.length) {
    const total = Q.items.length, day = dkey(Date.now()), used = S.quizXp[day] || 0;
    const gain = Math.max(0, Math.min(Q.score * 10, 100 - used));
    box.replaceChildren(
      h("p", { class: "eyebrow" }, "Result · " + Q.topic),
      h("div", { class: "score num" }, Q.score + " / " + total),
      h("p", { class: "muted", style: "margin:8px 0 14px" }, gain > 0 ? "+" + gain + " XP earned." : "No XP this time (daily quiz limit of 100 XP reached, or no correct answers)."),
      h("div", { class: "row" },
        h("button", { class: "btn", type: "button", onclick: () => (Q.source === "ai" && ai.status === "on") ? ($("#quizTopic").value = Q.topic, makeQuiz()) : practice() }, "Another round"),
        h("button", { class: "btn ghost", type: "button", onclick: () => { Q.items = []; renderQuiz(); } }, "Done")));
    return;
  }
  const it = Q.items[Q.i];
  const opts = it.o.map((o, i) => {
    const cls = "opt" + (Q.picked != null ? (i === it.a ? " right" : i === Q.picked ? " wrong" : "") : "");
    return h("button", { class: cls, type: "button", disabled: Q.picked != null, onclick: () => pick(i) }, o);
  });
  box.replaceChildren(...[
    h("div", { class: "qhead" }, h("span", {}, Q.topic), h("span", { class: "num" }, "Question " + (Q.i + 1) + " of " + Q.items.length)),
    h("p", { class: "qtext" }, it.q), ...opts,
    Q.picked != null ? h("div", {}, h("div", { class: "why" }, (Q.picked === it.a ? "Correct. " : "Not quite. ") + (it.why || "Check the correct option.")),
      h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "btn", type: "button", onclick: next }, Q.i + 1 >= Q.items.length ? "See result" : "Next question"))) : null
  ].filter(Boolean));
}
function pick(i) { if (Q.picked != null) return; Q.picked = i; if (i === Q.items[Q.i].a) Q.score++; renderQuiz(); }
function next() {
  Q.i++; Q.picked = null;
  if (Q.i >= Q.items.length) {
    const day = dkey(Date.now()), used = S.quizXp[day] || 0, gain = Math.max(0, Math.min(Q.score * 10, 100 - used));
    S.quizXp[day] = used + gain; addXp(gain);
    S.quizzes.push({ t: Date.now(), topic: Q.topic, score: Q.score, total: Q.items.length }); S.quizzes = S.quizzes.slice(-40);
    checkBadges(); save(); renderToday(); renderProgress();
  }
  renderQuiz();
}

/* ---------- games ---------- */
const GAME_XP_CAP = 50, GAME_2048_GOAL = 2048;
const GAMES = [
  { id: "2048", name: "2048", icon: "🔢", tag: "Number puzzle", lead: "Slide tiles, merge matching numbers and build your way up to the 2048 tile.", unit: "best score",
    how: ["Use the arrow keys, WASD, a swipe or the pad to slide every tile.", "Two equal tiles merge into one and add their value to your score.", "The round ends when you reach 2048 or the board has no moves left."] },
  { id: "snake", name: "Snake", icon: "🐍", tag: "Arcade classic", lead: "Guide the snake to apples, grow longer and steer clear of the walls and your own tail.", unit: "best score",
    how: ["Use the arrow keys, WASD, a swipe or the pad to turn.", "Each apple adds 10 points and makes the snake longer and faster.", "The round ends if you hit a wall or your own tail."] },
  { id: "memory", name: "Memory Match", icon: "🃏", tag: "Brain game", lead: "Flip two cards at a time and find all eight matching pairs in as few moves as you can.", unit: "best score",
    how: ["Tap or click a card to flip it, then turn over a second card.", "A matching pair stays face up; anything else flips back.", "You score more by finishing with fewer moves and in less time."] },
  { id: "ttt", name: "Tic-Tac-Toe", icon: "⭕", tag: "Board game", lead: "You are X and the bot is O. Line up three in a row before the bot does.", unit: "wins",
    how: ["Tap an empty square to place your X.", "The bot replies with its best move.", "A win earns the most XP; a draw still earns some."] }
];
const MEM_FACES = ["🚀", "🌙", "🪐", "⭐", "🍎", "🎸", "🐬", "🏆"];
const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const GAME = {
  view: "hub", mode: "idle", id: "", running: false, timerId: null, nextId: null,
  reward: 0, rawXp: 0, newBest: false, summary: null,
  g2048: null, snake: null, mem: null, ttt: null
};
let gameAudio = null;
function ensureGameState() {
  if (!S.gameScores || typeof S.gameScores !== "object") S.gameScores = {};
  for (const g of GAMES) S.gameScores[g.id] = Number(S.gameScores[g.id]) || 0;
  if (!S.gameWins || typeof S.gameWins !== "object") S.gameWins = {};
  S.gameWins.ttt = Number(S.gameWins.ttt) || 0;
  if (!S.gameFlags || typeof S.gameFlags !== "object") S.gameFlags = {};
  if (!S.gameXp || typeof S.gameXp !== "object") S.gameXp = {};
  S.gamePlays = Number(S.gamePlays) || 0;
}
function gameXpToday() { const used = S.gameXp && S.gameXp[dkey(Date.now())]; return Number(used) || 0; }
function gameDef(id) { return GAMES.find(g => g.id === id) || null; }
function gameBest(id) { return Number(S.gameScores && S.gameScores[id]) || 0; }
function gameBestText(id) {
  if (id === "ttt") { const w = Number(S.gameWins && S.gameWins.ttt) || 0; return w + " win" + (w === 1 ? "" : "s"); }
  return "Best " + gameBest(id);
}
function gameTone(kind) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    if (!gameAudio) gameAudio = new AC();
    if (gameAudio.state === "suspended") gameAudio.resume().catch(() => {});
    const play = (freq, start, dur, type, gain) => {
      const t = gameAudio.currentTime + start, o = gameAudio.createOscillator(), g = gameAudio.createGain();
      o.type = type || "triangle"; o.frequency.setValueAtTime(freq, t);
      if (kind === "ok") o.frequency.exponentialRampToValueAtTime(freq * 1.35, t + dur * 0.7);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain || 0.07, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(gameAudio.destination); o.start(t); o.stop(t + dur + 0.03);
    };
    if (kind === "ok") play(620, 0, 0.16, "triangle", 0.08);
    else if (kind === "bad") play(220, 0, 0.22, "sawtooth", 0.05);
    else if (kind === "win") { play(523, 0, 0.16, "triangle", 0.08); play(659, 0.12, 0.16, "triangle", 0.08); play(784, 0.24, 0.28, "triangle", 0.09); }
    else play(480, 0, 0.06, "sine", 0.045);
  } catch (e) {}
}
function clearGameTimers() {
  if (GAME.timerId) { clearInterval(GAME.timerId); clearTimeout(GAME.timerId); GAME.timerId = null; }
  if (GAME.nextId) { clearTimeout(GAME.nextId); GAME.nextId = null; }
}
function resetGameState() {
  clearGameTimers();
  GAME.view = "hub"; GAME.mode = "idle"; GAME.id = ""; GAME.running = false;
  GAME.reward = 0; GAME.rawXp = 0; GAME.newBest = false; GAME.summary = null;
  GAME.g2048 = null; GAME.snake = null; GAME.mem = null; GAME.ttt = null;
}
function cancelGame() { resetGameState(); }
function backToGameHub() {
  resetGameState();
  renderGame();
}
function openGame(id) {
  resetGameState();
  if (!gameDef(id)) return;
  GAME.view = "play"; GAME.id = id; GAME.mode = "intro";
  renderGame();
}
function bindGameSwipe(el, cb) {
  if (!el) return;
  let sx = 0, sy = 0;
  el.addEventListener("touchstart", e => { const t = e.changedTouches && e.changedTouches[0]; if (!t) return; sx = t.clientX; sy = t.clientY; }, { passive: true });
  el.addEventListener("touchend", e => {
    const t = e.changedTouches && e.changedTouches[0]; if (!t) return;
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
    cb(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  }, { passive: true });
}
function gameDpad(onDir) {
  const dirs = [["up", "↑", "Up"], ["left", "←", "Left"], ["down", "↓", "Down"], ["right", "→", "Right"]];
  return h("div", { class: "game-dpad", role: "group", "aria-label": "Direction controls" },
    ...dirs.map(([id, glyph, label]) => h("button", { class: "game-dpad-btn d-" + id, type: "button", "aria-label": label, onclick: () => onDir(id) }, glyph)));
}
function gameHud(items) {
  return h("div", { class: "game-hud" }, ...items.map(([label, id, val]) =>
    h("div", { class: "game-hud-item" }, h("span", {}, label), h("b", { class: "num", id }, String(val)))));
}

/* ----- round results and XP ----- */
function finishRound(gameId, score, rawXp, title, big, sub, stat, won) {
  ensureGameState();
  clearGameTimers();
  GAME.running = false; GAME.mode = "over";
  const day = dkey(Date.now()), used = Number(S.gameXp[day]) || 0;
  GAME.rawXp = Math.max(0, Number(rawXp) || 0);
  GAME.reward = Math.max(0, Math.min(GAME.rawXp, GAME_XP_CAP - used));
  if (GAME.reward > 0) { S.gameXp[day] = used + GAME.reward; addXp(GAME.reward); }
  S.gamePlays = (Number(S.gamePlays) || 0) + 1;
  let newBest = false;
  if (gameId === "ttt") {
    if (won) { S.gameWins.ttt = (Number(S.gameWins.ttt) || 0) + 1; newBest = true; }
  } else {
    const n = Number(score) || 0, prev = Number(S.gameScores[gameId]) || 0;
    if (n > prev) { S.gameScores[gameId] = n; newBest = true; }
  }
  if (gameId === "2048" && won) S.gameFlags["2048win"] = Date.now();
  const all = Object.values(S.gameScores).map(Number).filter(Number.isFinite);
  S.gameBest = Math.max(Number(S.gameScores["2048"]) || 0, Number(S.gameScores.snake) || 0, ...all, 0);
  GAME.newBest = newBest && gameId !== "ttt" || (gameId === "ttt" && won && (Number(S.gameWins.ttt) || 0) > 1);
  GAME.summary = { gameId, title, big: String(big), sub: sub || "", stat: stat || "", won: !!won };
  if (gameId === "2048" && won) gameTone("win"); else if (won) gameTone("win"); else if (GAME.reward > 0) gameTone("ok");
  checkBadges(); save(); renderProgress(); renderToday();
  renderGame();
}

/* ----- shared render ----- */
function renderGame() {
  const root = $("#gameRoot"); if (!root) return;
  ensureGameState();
  let node;
  if (GAME.view === "hub" || !GAME.id) node = renderGameHub();
  else if (GAME.mode === "over") node = renderGameOver();
  else if (GAME.mode === "playing") {
    if (GAME.id === "2048") node = render2048();
    else if (GAME.id === "snake") node = renderSnake();
    else if (GAME.id === "memory") node = renderMemory();
    else node = renderTTT();
  } else node = renderGameIntro();
  root.replaceChildren(node);
}
function renderGameHub() {
  ensureGameState();
  const plays = Number(S.gamePlays) || 0, used = gameXpToday(), pct = Math.min(100, Math.round(used / GAME_XP_CAP * 100));
  const cards = GAMES.map(g => h("button", { class: "game-card", type: "button", onclick: () => openGame(g.id) },
    h("span", { class: "game-card-top" },
      h("span", { class: "game-card-ico", "aria-hidden": "true" }, g.icon),
      h("span", { class: "game-card-tag" }, g.tag)),
    h("b", { class: "game-card-name" }, g.name),
    h("span", { class: "game-card-lead" }, g.lead),
    h("span", { class: "game-card-foot" },
      h("span", { class: "game-card-best" }, gameBestText(g.id)),
      h("span", { class: "game-card-play" }, "Play →"))));
  return h("div", { class: "game-hub-layout" },
    h("article", { class: "game-arena game-hub", "aria-labelledby": "gameTitle" },
      h("div", { class: "game-top" },
        h("div", {}, h("p", { class: "game-eyebrow" }, "Brain break arcade"), h("h3", { class: "game-title", id: "gameTitle" }, "Mini games")),
        h("div", { class: "game-best" }, h("span", {}, "Rounds played"), h("b", { class: "num" }, String(plays)))),
      h("p", { class: "game-lead" }, "Four real games for your study break — puzzle, arcade, memory and board. No quiz questions here: just quick fun that still earns a little XP."),
      h("div", { class: "game-hub-grid" }, ...cards)),
    h("div", { class: "col game-hub-side" },
      h("article", { class: "card", "aria-label": "Game XP" },
        h("h2", {}, "Game XP today"),
        h("div", { class: "game-record" },
          h("div", {}, h("span", { class: "cap" }, "Earned"), h("b", { class: "num" }, used + " / " + GAME_XP_CAP)),
          h("div", {}, h("span", { class: "cap" }, "Game rounds"), h("b", { class: "num" }, String(plays)))),
        h("div", { class: "meter", role: "progressbar", "aria-label": "Game XP earned today", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct) }, h("i", { style: "width:" + pct + "%" })),
        h("p", { class: "small muted", style: "margin-top:10px" }, "Finishing a round earns XP, capped at 50 a day. Personal bests are saved on this device."),
        h("p", { class: "small muted", style: "margin-top:6px" }, "Looking for subject practice? Use the Quiz tab.")),
      h("article", { class: "card" },
        h("h2", {}, "Badges to unlock"),
        h("ul", { class: "game-rules" },
          h("li", {}, "Game on — finish 5 game rounds."),
          h("li", {}, "Arcade champ — score 500+ in 2048 or Snake."),
          h("li", {}, "2048 club — reach the 2048 tile.")))));
}
function renderGameIntro() {
  const g = gameDef(GAME.id) || GAMES[0];
  return h("div", { class: "col" },
    h("article", { class: "game-arena game-intro", "aria-labelledby": "gameTitle" },
      h("div", { class: "game-top" },
        h("div", {},
          h("button", { class: "game-back", type: "button", onclick: backToGameHub }, "‹ Arcade"),
          h("p", { class: "game-eyebrow" }, g.tag),
          h("h3", { class: "game-title", id: "gameTitle" }, g.icon + " " + g.name)),
        h("div", { class: "game-best" }, h("span", {}, g.id === "ttt" ? "Total wins" : "Personal best"),
          h("b", { class: "num" }, g.id === "ttt" ? String(Number(S.gameWins && S.gameWins.ttt) || 0) : String(gameBest(g.id))))),
      h("p", { class: "game-lead" }, g.lead),
      h("ul", { class: "game-rules game-intro-rules" }, ...g.how.map(x => h("li", {}, x))),
      h("div", { class: "game-start-row" },
        h("button", { class: "btn hi game-start", type: "button", onclick: startGame }, "Start game"),
        h("span", { class: "game-hint" }, "Earn up to " + GAME_XP_CAP + " game XP a day"))));
}
function renderGameOver() {
  const s = GAME.summary || { gameId: GAME.id, title: "Round over", big: "", sub: "", stat: "" };
  const def = gameDef(s.gameId) || GAMES[0];
  const rewardText = GAME.reward > 0 ? "+" + GAME.reward + " XP" : GAME.rawXp > 0 ? "Daily game XP limit reached" : "No XP this round";
  const bestTxt = s.gameId === "ttt" ? "Total wins: " + (Number(S.gameWins && S.gameWins.ttt) || 0) : "Best: " + gameBest(s.gameId);
  return h("div", { class: "col" },
    h("article", { class: "game-arena game-ended", "aria-labelledby": "gameTitle" },
      h("p", { class: "game-eyebrow" }, def.icon + " " + def.name),
      h("h3", { class: "game-title", id: "gameTitle" }, GAME.newBest ? "New personal best!" : s.title),
      h("div", { class: "game-result-score num" }, s.big),
      h("p", { class: "game-result-line" }, s.sub),
      h("div", { class: "game-result-pills" },
        h("span", { class: "game-pill" }, bestTxt),
        h("span", { class: "game-pill" }, s.stat),
        h("span", { class: "game-pill hi" }, rewardText)),
      h("div", { class: "game-start-row" },
        h("button", { class: "btn hi", type: "button", onclick: startGame }, "Play again"),
        h("button", { class: "btn chalk", type: "button", onclick: backToGameHub }, "Back to arcade"))));
}
function startGame() {
  if (!gameDef(GAME.id)) return;
  resetGameStateKeepId();
  GAME.mode = "playing"; GAME.running = true; GAME.reward = 0; GAME.rawXp = 0; GAME.newBest = false; GAME.summary = null;
  if (GAME.id === "2048") start2048();
  else if (GAME.id === "snake") startSnake();
  else if (GAME.id === "memory") startMemory();
  else startTTT();
  renderGame();
  if (GAME.id === "snake") { drawSnake(); updateSnakeHud(); scheduleSnake(); }
}
function resetGameStateKeepId() {
  const id = GAME.id; clearGameTimers();
  GAME.running = false; GAME.reward = 0; GAME.rawXp = 0; GAME.newBest = false; GAME.summary = null;
  GAME.g2048 = null; GAME.snake = null; GAME.mem = null; GAME.ttt = null;
  GAME.id = id; GAME.view = "play";
}
function quitRound() {
  resetGameStateKeepId();
  GAME.mode = "intro";
  renderGame();
}

/* ----- 2048 ----- */
function start2048() {
  GAME.g2048 = { grid: Array(16).fill(0), score: 0 };
  add2048Tile(); add2048Tile();
}
function add2048Tile() {
  const g = GAME.g2048; if (!g) return false;
  const empty = [];
  g.grid.forEach((v, i) => { if (!v) empty.push(i); });
  if (!empty.length) return false;
  const i = empty[Math.floor(Math.random() * empty.length)];
  g.grid[i] = Math.random() < 0.9 ? 2 : 4;
  return true;
}
function canMove2048(grid) {
  for (let i = 0; i < 16; i++) {
    if (!grid[i]) return true;
    if (i % 4 < 3 && grid[i] === grid[i + 1]) return true;
    if (i < 12 && grid[i] === grid[i + 4]) return true;
  }
  return false;
}
function move2048(dir) {
  const g = GAME.g2048;
  if (!g || GAME.mode !== "playing" || GAME.id !== "2048") return;
  const grid = g.grid, lines = [];
  if (dir === "left" || dir === "right") {
    for (let r = 0; r < 4; r++) { const idx = [0, 1, 2, 3].map(c => r * 4 + c); if (dir === "right") idx.reverse(); lines.push(idx); }
  } else {
    for (let c = 0; c < 4; c++) { const idx = [0, 1, 2, 3].map(r => r * 4 + c); if (dir === "down") idx.reverse(); lines.push(idx); }
  }
  let moved = false, gained = 0;
  for (const idx of lines) {
    const vals = idx.map(i => grid[i]).filter(Boolean), out = [];
    for (let i = 0; i < vals.length; i++) {
      if (i + 1 < vals.length && vals[i] === vals[i + 1]) { const v = vals[i] * 2; out.push(v); gained += v; i++; }
      else out.push(vals[i]);
    }
    while (out.length < 4) out.push(0);
    idx.forEach((cell, k) => { if (grid[cell] !== out[k]) moved = true; grid[cell] = out[k]; });
  }
  if (!moved) return;
  g.score += gained;
  add2048Tile();
  gameTone(gained > 0 ? "ok" : "tap");
  if (grid.some(v => v >= GAME_2048_GOAL)) {
    const raw = Math.max(10, Math.min(40, 10 + Math.floor(g.score / 200) * 5));
    finishRound("2048", g.score, raw, "You reached 2048!", g.score, "points · 2048 tile unlocked", "Tile 2048", true);
    return;
  }
  if (!canMove2048(grid)) {
    const raw = Math.max(5, Math.min(40, 5 + Math.floor(g.score / 200) * 5));
    finishRound("2048", g.score, raw, "No moves left", g.score, "points", "Board full", false);
    return;
  }
  renderGame();
}
function render2048() {
  const g = GAME.g2048 || { grid: Array(16).fill(0), score: 0 };
  const board = h("div", { class: "g2048-board", id: "g2048Board", role: "grid", "aria-label": "2048 board" },
    ...g.grid.map(v => h("div", { class: "g2048-tile " + (v ? "tile-" + (v <= 2048 ? v : "super") : "empty"), role: "gridcell", "aria-label": v ? String(v) : "empty" }, v ? String(v) : "")));
  bindGameSwipe(board, dir => move2048(dir));
  return h("div", { class: "col" },
    h("article", { class: "game-arena game-2048", "aria-labelledby": "gameTitle" },
      h("div", { class: "game-top" },
        h("div", {},
          h("button", { class: "game-back", type: "button", onclick: quitRound }, "‹ Quit round"),
          h("p", { class: "game-eyebrow" }, "Number puzzle"),
          h("h3", { class: "game-title", id: "gameTitle" }, "🔢 2048")),
        gameHud([["Score", "g2048Score", g.score], ["Best", "g2048Best", Math.max(gameBest("2048"), g.score)], ["Daily XP", "g2048Xp", Math.min(GAME_XP_CAP, gameXpToday()) + "/" + GAME_XP_CAP]])),
      h("p", { class: "game-lead" }, "Merge matching tiles to reach 2048. Slide with the arrow keys, WASD, swipe or the pad."),
      board,
      gameDpad(dir => move2048(dir)),
      h("div", { class: "game-foot" }, h("button", { class: "btn chalk sm", type: "button", onclick: quitRound }, "Quit round"))));
}

/* ----- Snake ----- */
function startSnake() {
  const snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
  GAME.snake = { cols: 20, rows: 20, cells: snake, dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 }, food: null, score: 0, alive: true, speed: 150 };
  placeSnakeFood();
}
function placeSnakeFood() {
  const s = GAME.snake; if (!s) return;
  const free = [];
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    if (!s.cells.some(c => c.x === x && c.y === y)) free.push({ x, y });
  }
  s.food = free.length ? free[Math.floor(Math.random() * free.length)] : null;
}
function setSnakeDir(dir) {
  const s = GAME.snake; if (!s || !s.alive || GAME.mode !== "playing") return;
  const map = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
  const nd = map[dir]; if (!nd) return;
  if (nd.x === -s.dir.x && nd.y === -s.dir.y) return;
  s.nextDir = nd;
}
function scheduleSnake() {
  clearTimeout(GAME.nextId);
  if (!GAME.running || GAME.id !== "snake" || !GAME.snake || !GAME.snake.alive) return;
  GAME.nextId = setTimeout(snakeStep, GAME.snake.speed);
}
function snakeStep() {
  const s = GAME.snake;
  if (!GAME.running || GAME.id !== "snake" || !s || !s.alive || GAME.mode !== "playing") return;
  if (document.hidden) { scheduleSnake(); return; }
  s.dir = s.nextDir;
  const head = { x: s.cells[0].x + s.dir.x, y: s.cells[0].y + s.dir.y };
  const hitWall = head.x < 0 || head.y < 0 || head.x >= s.cols || head.y >= s.rows;
  const ate = !!(s.food && head.x === s.food.x && head.y === s.food.y);
  const body = ate ? s.cells : s.cells.slice(0, -1);
  const hitSelf = body.some(c => c.x === head.x && c.y === head.y);
  if (hitWall || hitSelf) {
    s.alive = false;
    gameTone("bad");
    const raw = s.score > 0 ? Math.min(40, Math.ceil(s.score / 3)) : 0;
    finishRound("snake", s.score, raw, "Snake game over", s.score, "points · " + (s.cells.length - 3) + " apple" + (s.cells.length - 3 === 1 ? "" : "s"), "Length " + s.cells.length, false);
    return;
  }
  s.cells.unshift(head);
  if (ate) { s.score += 10; placeSnakeFood(); s.speed = Math.max(78, s.speed - 4); gameTone("ok"); }
  else s.cells.pop();
  updateSnakeHud(); drawSnake(); scheduleSnake();
}
function snakeCell(ctx, x, y, cell, inset, r) {
  const x0 = x * cell + inset, y0 = y * cell + inset, w = cell - inset * 2, hh = w;
  ctx.beginPath();
  const rr = Math.min(r, w / 2);
  ctx.moveTo(x0 + rr, y0); ctx.lineTo(x0 + w - rr, y0); ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + rr);
  ctx.lineTo(x0 + w, y0 + hh - rr); ctx.quadraticCurveTo(x0 + w, y0 + hh, x0 + w - rr, y0 + hh);
  ctx.lineTo(x0 + rr, y0 + hh); ctx.quadraticCurveTo(x0, y0 + hh, x0, y0 + hh - rr);
  ctx.lineTo(x0, y0 + rr); ctx.quadraticCurveTo(x0, y0, x0 + rr, y0); ctx.closePath();
}
function drawSnake(canvas) {
  const s = GAME.snake; if (!s) return;
  const cv = canvas || $("#gSnakeCanvas"); if (!cv) return;
  const ctx = cv.getContext && cv.getContext("2d"); if (!ctx) return;
  const size = cv.width, cell = size / s.cols;
  ctx.fillStyle = "#0b130e"; ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = "rgba(241, 240, 228, 0.045)"; ctx.lineWidth = 1;
  for (let i = 1; i < s.cols; i++) {
    ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke();
  }
  if (s.food) {
    ctx.fillStyle = "#ff6b5e";
    ctx.beginPath(); ctx.arc(s.food.x * cell + cell / 2, s.food.y * cell + cell / 2, cell * 0.31, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#8fe3a0";
    ctx.beginPath(); ctx.ellipse(s.food.x * cell + cell * 0.62, s.food.y * cell + cell * 0.28, cell * 0.16, cell * 0.08, -0.6, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = s.cells.length - 1; i >= 0; i--) {
    const c = s.cells[i];
    ctx.fillStyle = i === 0 ? "#f1c232" : (i % 2 ? "#3ecf8e" : "#2da874");
    snakeCell(ctx, c.x, c.y, cell, cell * 0.08, cell * 0.28); ctx.fill();
    if (i === 0) {
      const look = s.dir, ex = c.x * cell + cell / 2 + look.x * cell * 0.16, ey = c.y * cell + cell / 2 + look.y * cell * 0.16;
      const px = look.x === 0 ? cell * 0.14 : 0, py = look.y === 0 ? cell * 0.14 : 0;
      ctx.fillStyle = "#12241b";
      ctx.beginPath(); ctx.arc(ex - px, ey - py, cell * 0.055, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex + px, ey + py, cell * 0.055, 0, Math.PI * 2); ctx.fill();
    }
  }
}
function updateSnakeHud() {
  const s = GAME.snake; if (!s) return;
  const sc = $("#gSnakeScore"), ln = $("#gSnakeLen"), bt = $("#gSnakeBest");
  if (sc) sc.textContent = String(s.score);
  if (ln) ln.textContent = String(s.cells.length);
  if (bt) bt.textContent = String(Math.max(gameBest("snake"), s.score));
}
function renderSnake() {
  const s = GAME.snake || { score: 0, cells: [], cols: 20, rows: 20 };
  const cv = h("canvas", { class: "snake-canvas", id: "gSnakeCanvas", width: "480", height: "480", role: "img", "aria-label": "Snake game board. Use arrow keys, WASD, swipe or the direction pad to play." });
  bindGameSwipe(cv, dir => setSnakeDir(dir));
  return h("div", { class: "col" },
    h("article", { class: "game-arena game-snake", "aria-labelledby": "gameTitle" },
      h("div", { class: "game-top" },
        h("div", {},
          h("button", { class: "game-back", type: "button", onclick: quitRound }, "‹ Quit round"),
          h("p", { class: "game-eyebrow" }, "Arcade classic"),
          h("h3", { class: "game-title", id: "gameTitle" }, "🐍 Snake")),
        gameHud([["Score", "gSnakeScore", s.score], ["Length", "gSnakeLen", s.cells.length], ["Best", "gSnakeBest", Math.max(gameBest("snake"), s.score)]])),
      h("p", { class: "game-lead" }, "Eat apples, grow longer and avoid the walls and your own tail."),
      h("div", { class: "snake-stage" }, cv),
      gameDpad(dir => setSnakeDir(dir)),
      h("div", { class: "game-foot" }, h("button", { class: "btn chalk sm", type: "button", onclick: quitRound }, "Quit round"))));
}

/* ----- Memory Match ----- */
function startMemory() {
  const deck = shuffle(MEM_FACES.concat(MEM_FACES)).map((emoji, id) => ({ id, emoji, matched: false }));
  GAME.mem = { cards: deck, open: [], moves: 0, matched: 0, locked: false, startedAt: Date.now() };
  clearInterval(GAME.timerId);
  GAME.timerId = setInterval(() => {
    const el = $("#gMemTime"); if (el && GAME.mem) el.textContent = Math.floor((Date.now() - GAME.mem.startedAt) / 1000) + "s";
  }, 500);
}
function flipMemory(i) {
  const m = GAME.mem;
  if (!m || m.locked || GAME.mode !== "playing" || GAME.id !== "memory") return;
  const c = m.cards[i];
  if (!c || c.matched || m.open.includes(i)) return;
  m.open.push(i);
  gameTone("tap");
  if (m.open.length === 2) {
    m.moves++;
    const [a, b] = m.open;
    if (m.cards[a].emoji === m.cards[b].emoji) {
      m.cards[a].matched = true; m.cards[b].matched = true; m.matched++; m.open = [];
      gameTone("ok");
      if (m.matched === MEM_FACES.length) {
        clearInterval(GAME.timerId); GAME.timerId = null;
        const secs = Math.max(1, Math.round((Date.now() - m.startedAt) / 1000));
        const score = Math.max(20, 300 - m.moves * 8 - Math.floor(secs / 2));
        const raw = m.moves <= 12 ? 30 : 20;
        finishRound("memory", score, raw, "All pairs matched!", score, "points", m.moves + " moves · " + secs + "s", true);
        return;
      }
      renderGame();
    } else {
      m.locked = true; renderGame();
      GAME.nextId = setTimeout(() => {
        if (GAME.mem !== m || GAME.mode !== "playing") return;
        m.open = []; m.locked = false; GAME.nextId = null; renderGame();
      }, 750);
    }
  } else renderGame();
}
function renderMemory() {
  const m = GAME.mem || { cards: [], open: [], moves: 0, matched: 0, startedAt: Date.now() };
  const elapsed = Math.floor((Date.now() - m.startedAt) / 1000);
  const grid = h("div", { class: "mem-grid", role: "group", "aria-label": "Memory cards" },
    ...m.cards.map((c, i) => {
      const shown = !!c.matched || m.open.includes(i);
      return h("button", { class: "mem-card" + (shown ? " shown" : "") + (c.matched ? " matched" : "") + (m.open.includes(i) ? " open" : ""),
        type: "button", disabled: c.matched, "aria-label": c.matched ? "Matched " + c.emoji : shown ? "Card showing " + c.emoji : "Face down card " + (i + 1),
        onclick: () => flipMemory(i) }, h("span", { class: "mem-face", "aria-hidden": "true" }, shown ? c.emoji : "✦"));
    }));
  return h("div", { class: "col" },
    h("article", { class: "game-arena game-memory", "aria-labelledby": "gameTitle" },
      h("div", { class: "game-top" },
        h("div", {},
          h("button", { class: "game-back", type: "button", onclick: quitRound }, "‹ Quit round"),
          h("p", { class: "game-eyebrow" }, "Brain game"),
          h("h3", { class: "game-title", id: "gameTitle" }, "🃏 Memory Match")),
        gameHud([["Moves", "gMemMoves", m.moves], ["Pairs", "gMemPairs", m.matched + "/" + MEM_FACES.length], ["Time", "gMemTime", elapsed + "s"]])),
      h("p", { class: "game-lead" }, "Find all eight matching pairs. Fewer moves and less time means a higher score."),
      grid,
      h("div", { class: "game-foot" }, h("button", { class: "btn chalk sm", type: "button", onclick: quitRound }, "Quit round"))));
}

/* ----- Tic-Tac-Toe ----- */
function startTTT() { GAME.ttt = { board: Array(9).fill(""), over: false, busy: false, result: "" }; }
function tttWinner(b) {
  for (const l of TTT_LINES) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[1]] === b[l[2]]) return { who: b[l[0]], line: l };
  return null;
}
function tttMinimax(b, turn, depth) {
  const w = tttWinner(b);
  if (w) return w.who === "O" ? 10 - depth : depth - 10;
  if (b.every(Boolean)) return 0;
  const moves = [];
  for (let i = 0; i < 9; i++) if (!b[i]) moves.push(i);
  if (turn === "O") {
    let best = -Infinity;
    for (const i of moves) { b[i] = "O"; best = Math.max(best, tttMinimax(b, "X", depth + 1)); b[i] = ""; }
    return best;
  }
  let best = Infinity;
  for (const i of moves) { b[i] = "X"; best = Math.min(best, tttMinimax(b, "O", depth + 1)); b[i] = ""; }
  return best;
}
function tttBestMove(board) {
  const b = board.slice(); let best = -Infinity; const picks = [];
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    b[i] = "O"; const sc = tttMinimax(b, "X", 1); b[i] = "";
    if (sc > best) { best = sc; picks.length = 0; picks.push(i); }
    else if (sc === best) picks.push(i);
  }
  return picks.length ? picks[Math.floor(Math.random() * picks.length)] : -1;
}
function finishTTT(result, line) {
  const t = GAME.ttt; if (!t) return;
  t.over = true; t.result = result; t.line = line || null; t.busy = false;
  const won = result === "win";
  const score = won ? 100 : result === "draw" ? 50 : 0;
  const raw = won ? 20 : result === "draw" ? 10 : 0;
  const title = won ? "You win!" : result === "draw" ? "It's a draw" : "The bot wins this round";
  const big = won ? "Win!" : result === "draw" ? "Draw" : "Loss";
  const sub = won ? "Three in a row — nicely played." : result === "draw" ? "Nobody could break through." : "The bot got three in a row first.";
  finishRound("ttt", score, raw, title, big, sub, won ? "+1 win" : result === "draw" ? "+1 draw" : "No win this time", won);
}
function tttClick(i) {
  const t = GAME.ttt;
  if (!t || GAME.mode !== "playing" || GAME.id !== "ttt" || t.over || t.busy || t.board[i]) return;
  t.board[i] = "X"; gameTone("tap");
  const w = tttWinner(t.board);
  if (w) { finishTTT("win", w.line); return; }
  if (t.board.every(Boolean)) { finishTTT("draw"); return; }
  t.busy = true; renderGame();
  GAME.nextId = setTimeout(() => {
    if (GAME.ttt !== t || GAME.mode !== "playing") return;
    GAME.nextId = null;
    const move = tttBestMove(t.board);
    if (move >= 0) t.board[move] = "O";
    t.busy = false;
    const w2 = tttWinner(t.board);
    if (w2) { gameTone("bad"); finishTTT(w2.who === "X" ? "win" : "loss", w2.line); return; }
    if (t.board.every(Boolean)) { finishTTT("draw"); return; }
    gameTone("tap"); renderGame();
  }, 380);
}
function renderTTT() {
  const t = GAME.ttt || { board: Array(9).fill(""), over: false, busy: false };
  const winLine = (tttWinner(t.board) || {}).line || [];
  const board = h("div", { class: "ttt-board", role: "group", "aria-label": "Tic-tac-toe board. You are X." },
    ...t.board.map((v, i) => h("button", {
      class: "ttt-cell" + (v ? " " + v.toLowerCase() : "") + (winLine.includes(i) ? " win" : ""),
      type: "button", disabled: !!v || t.over || t.busy, "aria-label": v ? "Square " + (i + 1) + ": " + v : "Empty square " + (i + 1),
      onclick: () => tttClick(i)
    }, v || "")));
  return h("div", { class: "col" },
    h("article", { class: "game-arena game-ttt", "aria-labelledby": "gameTitle" },
      h("div", { class: "game-top" },
        h("div", {},
          h("button", { class: "game-back", type: "button", onclick: quitRound }, "‹ Quit round"),
          h("p", { class: "game-eyebrow" }, "Board game · You are X"),
          h("h3", { class: "game-title", id: "gameTitle" }, "⭕ Tic-Tac-Toe")),
        gameHud([["Wins", "gTttWins", Number(S.gameWins && S.gameWins.ttt) || 0], ["Rounds", "gTttRounds", Number(S.gamePlays) || 0], ["You / Bot", "gTttSides", "X / O"]])),
      h("p", { class: "game-lead" }, t.busy ? "Bot is thinking…" : "Tap an empty square to place your X. Get three in a row to win."),
      board,
      h("div", { class: "game-foot" }, h("button", { class: "btn chalk sm", type: "button", onclick: quitRound }, "Quit round"))));
}

/* ---------- progress ---------- */
function renderProgress() {
  const mins = totalMin();
  const stat = (cap, big, small) => h("div", { class: "stat" }, h("div", { class: "cap" }, cap), h("div", { class: "big" }, big, small ? h("small", {}, " " + small) : null));
  $("#totals").replaceChildren(stat("Focus time", (mins / 60).toFixed(1), "hours"), stat("Sessions", String(S.sessions.length)), stat("Best streak", String(bestStreak()), "days"), stat("Total XP", String(S.xp)));
  const m = minutesByDay(), cells = [], first = new Date(); first.setDate(first.getDate() - 34);
  const wd = []; for (let i = 0; i < 7; i++) { const d = new Date(first); d.setDate(first.getDate() + i); wd.push(d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 1)); }
  $("#heatDays").replaceChildren(...wd.map(x => h("span", {}, x)));
  for (let i = 0; i < 35; i++) {
    const d = new Date(first); d.setDate(first.getDate() + i); const v = m[dkey(d)] || 0;
    cells.push(h("i", { class: v >= 60 ? "l4" : v >= 30 ? "l3" : v >= 15 ? "l2" : v > 0 ? "l1" : "", title: d.toLocaleDateString() + ": " + v + " min" }));
  }
  $("#heat").replaceChildren(...cells);
  const rec = S.sessions.slice(-6).reverse();
  $("#recent").replaceChildren(...(rec.length ? rec.map(s => h("div", { class: "sess" }, h("span", {}, s.s), h("span", { class: "muted num" }, s.m + " min · " + new Date(s.t).toLocaleDateString(undefined, { day: "numeric", month: "short" })))) :
    [h("div", { class: "empty" }, h("b", {}, "No sessions yet"), "Finish a focus session and it is listed here.")]));
  $("#badges").replaceChildren(...BADGES.map(b => h("div", { class: "badge " + (S.badges[b.id] ? "on" : "off") }, h("b", {}, b.name), h("span", { class: "small muted" }, b.desc + (S.badges[b.id] ? " · earned" : "")))));
}

function renderNotifySettings() {
  const state = $("#notifyState"), btn = $("#notifyBtn");
  if (state) state.textContent = NOTIFY.statusText();
  if (btn) {
    const p = NOTIFY.permission();
    btn.disabled = p === "unsupported" || p === "denied";
    btn.textContent = p === "granted" ? "Notifications on" : p === "denied" ? (NOTIFY.native() ? "Blocked in device settings" : "Blocked by browser") : "Enable notifications";
  }
}
function renderSettings() {
  $("#focusSel").value = String(S.focusMin || 25);
  const ring = $("#ringSel"); if (ring) ring.value = RING.choice();
  renderNotifySettings();
}

function renderAll() { renderSubjects(); renderToday(); renderTasks(); renderProgress(); renderSettings(); renderTutorChats(); renderQuiz(); renderGame(); renderTimer(); }

/* ---------- events ---------- */
function init() {
  NOTIFY.onChange(renderNotifySettings);
  $("#durChips").replaceChildren(...[15, 25, 45, 60].map(m => h("button", { class: "chip", type: "button", "data-m": m, onclick: () => { if (T.started) return; T.dur = T.left = m * 60000; S.focusMin = m; save(); renderTimer(); renderSettings(); } }, m + " min")));
  T.dur = T.left = (S.focusMin || 25) * 60000;
  $("#subjectIn").value = S.lastSubject || "";
  $("#startBtn").addEventListener("click", startPause);
  $("#finishBtn").addEventListener("click", finishEarly);
  $("#resetBtn").addEventListener("click", resetTimer);
  $("#goalUp").addEventListener("click", () => { S.goal = Math.min(480, S.goal + 5); save(); renderToday(); });
  $("#goalDown").addEventListener("click", () => { S.goal = Math.max(10, S.goal - 5); save(); renderToday(); });
  $("#taskForm").addEventListener("submit", e => {
    e.preventDefault(); const inp = $("#taskIn"), title = inp.value.trim(); if (!title) { inp.focus(); return; }
    S.tasks.unshift({ id: "t" + Date.now(), title: title.slice(0, 140), subj: $("#taskSubj").value, done: false, xpGiven: false, steps: [] });
    inp.value = ""; save(); renderAll(); inp.focus();
  });
  $("#askBtn").addEventListener("click", ask);
  $("#stopBtn").addEventListener("click", () => { if (ctl) ctl.abort(); });
  $("#clearChat").addEventListener("click", startNewTutorChat);
  const newChatBtn = $("#newTutorChat");
  if (newChatBtn) newChatBtn.addEventListener("click", startNewTutorChat);
  $("#tutorIn").addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); }
  });
  $$("#starters .chip").forEach(b => b.addEventListener("click", () => { const i = $("#tutorIn"); i.value = b.dataset.p; i.focus(); }));
  $("#makeQuiz").addEventListener("click", makeQuiz);
  $("#quizTopic").addEventListener("keydown", e => { if (e.key === "Enter") makeQuiz(); });
  $("#practiceBtn").addEventListener("click", practice);
  $("#focusSel").addEventListener("change", e => {
    const m = Number(e.target.value) || 25;
    S.focusMin = m; save();
    if (!T.started) { T.dur = T.left = m * 60000; renderTimer(); }
    else toast("The new focus length applies to your next session.");
  });
  $("#ringSel").addEventListener("change", e => {
    const id = setRingtone(e.target.value);
    RING.preview(id);
    toast("Incoming call bell: " + (RINGTONES.find(r => r.id === id) || {}).name);
  });
  $("#ringTest").addEventListener("click", () => RING.preview(RING.choice()));
  async function enableNotifications() {
    const native = NOTIFY.native();
    const p = await NOTIFY.request();
    renderNotifySettings();
    if (p !== "granted") {
      toast(p === "denied" ? (native ? "Notifications are blocked. Allow them in your device's notification settings." : "Notifications are blocked. Allow them in your browser's site settings.") : "Notifications were not enabled.");
      return;
    }
    NOTIFY.beep("message");
    let push = false;
    const chatPush = window.NEO_CHAT_PUSH || window.REVISE_CHAT_PUSH;
    if (chatPush) {
      try { push = await chatPush(); } catch (e) { push = false; }
    }
    if (native) {
      toast(push ? "Notifications are on. Messages and calls alert you while Revise Desk is open, even when minimized." : "Notifications are on. Sign in to Chat (or continue as guest) to get message alerts while Revise Desk is open.");
      return;
    }
    toast(push ? "Background alerts are on. Messages and calls can arrive even when Revise Desk is closed." : "Local alerts are on. Sign in to Chat (or use guest mode) to get message alerts when Revise Desk is closed. Focus timer alarms ring while Revise Desk is open.");
  }
  $("#notifyBtn").addEventListener("click", enableNotifications);
  $("#notifyTest").addEventListener("click", async () => {
    if (NOTIFY.permission() !== "granted") { await enableNotifications(); return; }
    NOTIFY.beep("message");
    const testNotify = { tag: "test-alert" };
    if (NOTIFY.native()) testNotify.silent = true;
    const ok = await NOTIFY.show("Revise Desk test alert", "Messages, calls and focus timers will look like this. Check your phone's sound and notification settings.", testNotify);
    if (!ok) { toast("Could not show a notification. Check browser permission."); return; }
    if (NOTIFY.native()) {
      toast("Test notification sent. If you do not see it, check your device's sound and notification settings.");
      return;
    }
    let push = null;
    const testPush = window.NEO_CHAT_TEST_PUSH || window.REVISE_CHAT_TEST_PUSH;
    if (testPush) {
      try { push = await testPush(); } catch (e) { push = null; }
    }
    if (push && push.ok) {
      if (push.sent > 0) toast("Test sent: server push reached " + push.sent + " device" + (push.sent === 1 ? "" : "s") + ".");
      else if (push.devices > 0) toast(push.resubscribed ? "The old subscription was replaced. Tap Test alert again." : "Local test shown, but the server could not reach this device. Tap Test alert again.");
      else toast("Local test shown. Open Chat and tap Enable message alerts for background alerts.");
    } else if (push && push.signedOut) {
      toast("Local test shown. Sign in to Chat or continue as guest to test background push.");
    } else if (push && !push.ok) {
      toast("Local test shown. " + (push.error === "rate_limited" ? "Wait a minute and try again."
        : push.error === "signed_out" ? "Sign in to Chat or use guest mode to test background push."
        : push.error === "network" ? "Check your connection and try again."
        : "Background push is not available on this site yet."));
    } else {
      toast("Test alert sent.");
    }
  });
  $("#editProfileBtn").addEventListener("click", () => {
    location.hash = "chat";
    setTimeout(() => {
      const openProfile = window.NEO_CHAT_PROFILE || window.REVISE_CHAT_PROFILE;
      if (openProfile) openProfile();
      else toast("Sign in to chat first.");
    }, 120);
  });
  let armed = false, armT;
  $("#wipeBtn").addEventListener("click", () => {
    const b = $("#wipeBtn");
    if (!armed) { armed = true; b.textContent = "Tap again to erase everything"; armT = setTimeout(() => { armed = false; b.textContent = "Erase all my data"; }, 4000); return; }
    clearTimeout(armT); armed = false; b.textContent = "Erase all my data";
    resetTimer(); S = blank(); S.seeded = true; T.dur = T.left = (S.focusMin || 25) * 60000; Q.items = []; save();
    cancelTutorWork();
    cancelGame();
    try { localStorage.removeItem(TUTOR_LS); } catch (e) {}
    tutorChats = [blankTutorChat()]; activeChatId = tutorChats[0].id; saveTutorChats();
    renderRelated([]); renderAll(); toast("All data erased.");
  });
  const wakeTimer = () => { if (T.running) tick(); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wakeTimer(); });
  window.addEventListener("focus", wakeTimer);
  window.addEventListener("pageshow", wakeTimer);
  document.addEventListener("keydown", e => {
    if (location.hash !== "#games" || GAME.view !== "play" || GAME.mode !== "playing") return;
    const map = { arrowleft: "left", a: "left", arrowright: "right", d: "right", arrowup: "up", w: "up", arrowdown: "down", s: "down" };
    const dir = map[String(e.key || "").toLowerCase()];
    if (!dir) return;
    if (GAME.id === "2048") { e.preventDefault(); move2048(dir); }
    else if (GAME.id === "snake") { e.preventDefault(); setSnakeDir(dir); }
  });
  ensureGameState();
  initBank();
  route(); renderAll(); renderAiState();
  $("#storeNote").textContent = "Your progress is saved in this browser, on this device.";
  initAi();
}
init();

if (!window.__REVISEDESK_NATIVE__ && "serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]", "::1"].includes(location.hostname))) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
      .then(reg => reg.update()).catch(() => {});
  });
}
