/* Revise Desk native bridge.
   Loaded on every page. When the app is opened inside the bundled Android,
   Windows or Linux shell (?native=... or the native user-agent tag) this file
   points API calls at the live backend, opens Google sign-in in the system
   browser, sends external links to the browser, and rewrites download links
   so file downloads always come from the website rather than the app bundle.
   In a normal browser it does almost nothing. */
(function () {
  "use strict";
  var PROD = "https://revisedesk.vercel.app";
  var params;
  try { params = new URLSearchParams(location.search); } catch (e) { params = null; }
  var queryMode = params ? (params.get("native") || "") : "";
  var ua = navigator.userAgent || "";
  var looksAndroid = /ReviseDeskAndroid\//.test(ua);
  var mode = queryMode || (looksAndroid ? "android" : "");
  var isNative = !!mode;
  var isAndroid = mode === "android" || looksAndroid;
  var port = (params && params.get("port")) || location.port || "";

  window.__REVISEDESK_PROD__ = PROD;
  window.__REVISEDESK_NATIVE__ = isNative ? (isAndroid ? "android" : "desktop") : "";
  window.__REVISEDESK_IS_NATIVE__ = isNative;
  window.__REVISEDESK_API_BASE__ = isNative ? PROD : "";
  window.__REVISEDESK_NATIVE_FOREGROUND__ = true;

  /* Queue native auth callbacks that land before chat.js has loaded. */
  if (!window.__revisedeskAuthQueue__) window.__revisedeskAuthQueue__ = [];
  if (typeof window.__revisedeskNativeAuth !== "function") {
    window.__revisedeskNativeAuth = function (payload) {
      if (payload) window.__revisedeskAuthQueue__.push(payload);
    };
  }

  if (!isNative) return;
  try {
    document.documentElement.classList.add("native-app");
    document.documentElement.classList.add(isAndroid ? "native-android" : "native-desktop");
  } catch (e) {}

  function makeId() {
    try {
      var a = new Uint8Array(16);
      crypto.getRandomValues(a);
      return Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    } catch (e) {
      return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    }
  }

  /* Native notifications. The shells expose a small bridge instead of a
     browser PushManager, so notifications are delivered by the operating
     system (Android NotificationManager, Windows tray/toast, Linux GNotification).
     Alerts stay opt-in like the website: after the user enables them once we
     remember that choice locally, while the OS still controls permission. */
  var NOTIFY_KEY = "padhai-native-notify-v1";
  var clickListeners = [];
  var clickQueue = [];
  var permissionWaiters = [];
  var permissionListeners = [];

  function nativeBridge() {
    try { return window.ReviseDeskNative || null; } catch (e) { return null; }
  }
  function notifySupported() {
    var b = nativeBridge();
    return !!(b && typeof b.showNotification === "function" && typeof b.notificationPermission === "function");
  }
  function notifyOptedIn() {
    try { return localStorage.getItem(NOTIFY_KEY) === "1"; } catch (e) { return false; }
  }
  function setNotifyOptedIn(on) {
    try {
      if (on) localStorage.setItem(NOTIFY_KEY, "1");
      else localStorage.removeItem(NOTIFY_KEY);
    } catch (e) {}
  }
  function osNotificationPermission() {
    var b = nativeBridge();
    if (!b || typeof b.notificationPermission !== "function") return "unsupported";
    try {
      var status = String(b.notificationPermission() || "default");
      return (status === "granted" || status === "denied" || status === "default") ? status : "default";
    } catch (e) { return "default"; }
  }
  function notifyPermission() {
    if (!notifySupported()) return "unsupported";
    var p = osNotificationPermission();
    if (p === "denied") return "denied";
    if (p === "unsupported") return "unsupported";
    return (p === "granted" && notifyOptedIn()) ? "granted" : "default";
  }
  function emitPermission(status) {
    for (var i = 0; i < permissionListeners.length; i++) {
      try { permissionListeners[i](status); } catch (e) {}
    }
  }
  function resolvePermissionWaiters(status) {
    var list = permissionWaiters.splice(0, permissionWaiters.length);
    for (var i = 0; i < list.length; i++) {
      try { list[i](status); } catch (e) {}
    }
  }
  window.__revisedeskNativeNotifyPermission = function (status) {
    status = String(status || "default").toLowerCase();
    if (status !== "granted" && status !== "denied" && status !== "default") status = "default";
    resolvePermissionWaiters(status);
    emitPermission(notifyPermission());
  };
  window.__revisedeskNativeNotifyClick = function (payload) {
    if (typeof payload === "string") {
      try { payload = JSON.parse(payload); } catch (e) { payload = {}; }
    }
    payload = payload && typeof payload === "object" ? payload : {};
    if (clickListeners.length) {
      for (var i = 0; i < clickListeners.length; i++) {
        try { clickListeners[i](payload); } catch (e) {}
      }
    } else {
      clickQueue.push(payload);
    }
  };
  function setNativeForeground(visible) {
    visible = !!visible;
    window.__REVISEDESK_NATIVE_FOREGROUND__ = visible;
    try {
      window.dispatchEvent(new CustomEvent("revisedesk-native-visibility", { detail: { visible: visible } }));
    } catch (e) {}
  }
  window.__revisedeskNativePause = function () { setNativeForeground(false); };
  window.__revisedeskNativeVisibility = setNativeForeground;
  window.__revisedeskNativeResume = function () {
    window.__REVISEDESK_NATIVE_FOREGROUND__ = true;
    try { window.dispatchEvent(new Event("revisedesk-native-resume")); } catch (e) {}
  };
  function requestNotifyPermission() {
    if (!notifySupported()) return Promise.resolve("unsupported");
    var current = osNotificationPermission();
    if (current === "denied") return Promise.resolve("denied");
    if (current === "granted") {
      setNotifyOptedIn(true);
      emitPermission(notifyPermission());
      return Promise.resolve("granted");
    }
    var b = nativeBridge();
    if (!b || typeof b.requestNotificationPermission !== "function") return Promise.resolve("unsupported");
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        var now = osNotificationPermission();
        if (now === "granted") setNotifyOptedIn(true);
        var final = now === "granted" ? "granted" : (now === "denied" ? "denied" : "default");
        emitPermission(notifyPermission());
        resolve(final);
      }, 120000);
      permissionWaiters.push(function (status) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        var now = osNotificationPermission();
        var final = (status === "granted" || now === "granted") ? "granted"
          : ((status === "denied" || now === "denied") ? "denied" : "default");
        /* Remember the opt-in only after permission was really granted. */
        if (final === "granted") setNotifyOptedIn(true);
        resolve(final);
      });
      try { b.requestNotificationPermission(); } catch (e) {
        if (!settled) { settled = true; clearTimeout(timer); resolve("denied"); }
      }
    });
  }
  function showNativeNotification(title, body, opts) {
    if (notifyPermission() !== "granted") return Promise.resolve(false);
    opts = opts || {};
    var data = opts.data && typeof opts.data === "object" ? opts.data : {};
    var payload = {
      title: String(title || "Revise Desk"),
      body: String(body || ""),
      tag: String(opts.tag || ""),
      room: String(data.room || ""),
      url: String(data.url || ""),
      call: !!data.call,
      callId: String(data.callId || ""),
      requireInteraction: !!opts.requireInteraction,
      silent: !!opts.silent
    };
    try {
      var b = nativeBridge();
      if (!b || typeof b.showNotification !== "function") return Promise.resolve(false);
      return Promise.resolve(b.showNotification(JSON.stringify(payload)) !== false);
    } catch (e) { return Promise.resolve(false); }
  }
  function cancelNativeNotification(tag) {
    if (!tag) return;
    try {
      var b = nativeBridge();
      if (b && typeof b.cancelNotification === "function") b.cancelNotification(String(tag));
    } catch (e) {}
  }

  function playNativeAlert(kind) {
    var b = nativeBridge();
    if (!b || typeof b.playAlert !== "function") return false;
    var k = kind === "alarm" ? "alarm" : (kind === "call" ? "call" : "message");
    try { b.playAlert(k); return true; } catch (e) { return false; }
  }

  window.__REVISEDESK_NOTIFY__ = {
    supported: notifySupported,
    permission: notifyPermission,
    request: requestNotifyPermission,
    show: showNativeNotification,
    cancel: cancelNativeNotification,
    playAlert: playNativeAlert,
    onChange: function (fn) {
      if (typeof fn !== "function") return;
      permissionListeners.push(fn);
      try { fn(notifyPermission()); } catch (e) {}
    },
    onClick: function (fn) {
      if (typeof fn !== "function") return;
      clickListeners.push(fn);
      while (clickQueue.length) {
        try { fn(clickQueue.shift()); } catch (e) {}
      }
    }
  };

  /* Native app version, in-app window controls and update checks. The shells
     expose appVersion()/platform(); Linux adds minimize, maximize/restore,
     close, drag and resize methods, while Windows and Android keep their own
     native window/navigation controls and use the update banner + Settings
     check. Update metadata comes from the same-origin /api/version endpoint on
     the production site, whose CORS headers allow the bundled app origins. */
  function appVersion() {
    var v = "";
    var b = nativeBridge();
    if (b && typeof b.appVersion === "function") {
      try { v = String(b.appVersion() || "").trim(); } catch (e) { v = ""; }
    }
    if (!v) {
      try {
        var meta = document.querySelector ? document.querySelector('meta[name="revisedesk-version"]') : null;
        if (meta && typeof meta.getAttribute === "function") v = String(meta.getAttribute("content") || "").trim();
      } catch (e) {}
    }
    if (!v) {
      var m = ua.match(/ReviseDeskAndroid\/([0-9]+(?:\.[0-9]+)+)/i);
      if (m) v = m[1];
    }
    v = v.replace(/^v/i, "").trim();
    return /^[0-9]+(?:\.[0-9]+){0,3}$/.test(v) ? v : "";
  }
  function nativePlatform() {
    var b = nativeBridge();
    if (b && typeof b.platform === "function") {
      try {
        var p = String(b.platform() || "").toLowerCase();
        if (p === "linux" || p === "windows" || p === "android") return p;
      } catch (e) {}
    }
    if (isAndroid || /Android/i.test(ua)) return "android";
    if (/Windows/i.test(ua)) return "windows";
    if (/Linux|X11/i.test(ua)) return "linux";
    return isNative ? "desktop" : "";
  }

  var currentVersion = appVersion();
  var currentPlatform = isNative ? nativePlatform() : "";
  window.__REVISEDESK_PLATFORM__ = currentPlatform;

  var UPDATE_DISMISS_KEY = "padhai-native-update-dismissed-v1";
  var UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;
  var UPDATE_RETRY_MS = 15 * 60 * 1000;
  var updateState = "idle";
  var updateInfo = null;
  var updateError = "";
  var updateLastAttempt = 0;
  var updateTimer = null;
  var updateButtons = [];

  function parseVersion(v) {
    var m = String(v || "").replace(/^v/i, "").trim().match(/^([0-9]+)(?:\.([0-9]+))?(?:\.([0-9]+))?(?:\.([0-9]+))?$/);
    if (!m) return null;
    return [Number(m[1]), Number(m[2] || 0), Number(m[3] || 0), Number(m[4] || 0)];
  }
  function compareVersions(a, b) {
    var x = parseVersion(a), y = parseVersion(b);
    if (!x || !y) return 0;
    for (var i = 0; i < 4; i++) {
      if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
    }
    return 0;
  }
  function updateDismissed(version) {
    try { return localStorage.getItem(UPDATE_DISMISS_KEY) === String(version); } catch (e) { return false; }
  }
  function dismissUpdate(version) {
    try { localStorage.setItem(UPDATE_DISMISS_KEY, String(version)); } catch (e) {}
  }
  function resolveUpdateUrl(data) {
    var downloads = data && data.downloads && typeof data.downloads === "object" ? data.downloads : {};
    var key = currentPlatform === "android" ? "android"
      : (currentPlatform === "windows" ? "windows" : (currentPlatform === "linux" ? "linux" : ""));
    var rel = key ? downloads[key] : "";
    if (!rel || typeof rel !== "string") rel = "download.html#downloads";
    try {
      var u = new URL(rel, PROD + "/");
      if (u.protocol === "http:" || u.protocol === "https:") return u.href;
    } catch (e) {}
    return PROD + "/download.html#downloads";
  }
  function setClass(el, cls, on) {
    if (!el || !el.classList) return;
    if (typeof el.classList.toggle === "function") {
      try { el.classList.toggle(cls, !!on); return; } catch (e) {}
    }
    if (on) el.classList.add(cls);
    else if (typeof el.classList.remove === "function") el.classList.remove(cls);
  }
  function uiToast(msg) {
    try { if (typeof toast === "function") toast(msg); } catch (e) {}
  }
  function updateButtonText() {
    if (updateState === "checking") return "Checking…";
    if (updateState === "current") return "Up to date";
    if (updateState === "available" && updateInfo) return "Update available · v" + updateInfo.version;
    return "Check for updates";
  }
  function updateButtonTitle() {
    if (updateState === "checking") return "Checking for updates…";
    if (updateState === "current") return "Revise Desk " + currentVersion + " is up to date. Check again.";
    if (updateState === "available" && updateInfo) return "Update available: v" + updateInfo.version + ". Download update.";
    if (updateState === "error") return "Couldn't check for updates. Try again.";
    return "Check for updates";
  }
  function settingsUpdateStatus() {
    if (!currentVersion) return "Update check unavailable in this app build.";
    if (updateState === "checking") return "Checking for updates…";
    if (updateState === "current") return "You're using the latest version (v" + currentVersion + ").";
    if (updateState === "available" && updateInfo) return "Version " + updateInfo.version + " is available. Use the update button to download it.";
    if (updateState === "error") return "Couldn't check for updates. Check your connection and try again.";
    return "Revise Desk " + currentVersion + " is installed.";
  }
  function hideUpdateBanner() {
    var b = document.getElementById ? document.getElementById("nativeUpdateBanner") : null;
    if (b && b.parentNode) b.parentNode.removeChild(b);
  }
  function ensureUpdateBanner() {
    if (!document.body || typeof document.createElement !== "function") return null;
    var existing = document.getElementById ? document.getElementById("nativeUpdateBanner") : null;
    if (existing) return existing;
    var banner = document.createElement("div");
    banner.id = "nativeUpdateBanner";
    banner.className = "native-update-banner";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    var text = document.createElement("div");
    text.className = "native-update-banner-text";
    var title = document.createElement("b");
    title.id = "nativeUpdateBannerTitle";
    var note = document.createElement("span");
    note.id = "nativeUpdateBannerNote";
    text.appendChild(title);
    text.appendChild(note);
    var go = document.createElement("button");
    go.type = "button";
    go.className = "native-update-banner-go";
    go.textContent = "Download";
    go.addEventListener("click", function () { openUpdateDownload(); });
    var close = document.createElement("button");
    close.type = "button";
    close.className = "native-update-banner-x";
    close.setAttribute("aria-label", "Dismiss update notice");
    close.textContent = "×";
    close.addEventListener("click", function () {
      if (updateInfo) dismissUpdate(updateInfo.version);
      if (banner.parentNode) banner.parentNode.removeChild(banner);
    });
    banner.appendChild(text);
    banner.appendChild(go);
    banner.appendChild(close);
    document.body.appendChild(banner);
    return banner;
  }
  function showUpdateBanner(force) {
    if (updateState !== "available" || !updateInfo) return;
    if (force) {
      try { localStorage.removeItem(UPDATE_DISMISS_KEY); } catch (e) {}
    } else if (updateDismissed(updateInfo.version)) {
      return;
    }
    var banner = ensureUpdateBanner();
    if (!banner) return;
    var title = document.getElementById ? document.getElementById("nativeUpdateBannerTitle") : null;
    var note = document.getElementById ? document.getElementById("nativeUpdateBannerNote") : null;
    if (title) title.textContent = "Update available · v" + updateInfo.version;
    if (note) note.textContent = updateInfo.notes || "Download the latest Revise Desk app for this device.";
  }
  function renderUpdateUi() {
    var text = updateButtonText();
    var title = updateButtonTitle();
    for (var i = 0; i < updateButtons.length; i++) {
      var btn = updateButtons[i];
      if (!btn) continue;
      setClass(btn, "is-checking", updateState === "checking");
      setClass(btn, "is-current", updateState === "current");
      setClass(btn, "is-available", updateState === "available");
      setClass(btn, "is-error", updateState === "error");
      btn.disabled = updateState === "checking";
      var label = btn.querySelector ? btn.querySelector(".native-update-label") : null;
      if (label) label.textContent = text;
      btn.setAttribute("title", title);
      btn.setAttribute("aria-label", title);
    }
    var checkBtn = document.getElementById ? document.getElementById("nativeCheckUpdate") : null;
    var status = document.getElementById ? document.getElementById("nativeUpdateStatus") : null;
    if (checkBtn) {
      checkBtn.textContent = updateState === "checking" ? "Checking…" : (updateState === "available" ? "Download update" : "Check for updates");
      checkBtn.disabled = updateState === "checking";
    }
    if (status) {
      status.textContent = settingsUpdateStatus();
      setClass(status, "is-available", updateState === "available");
      setClass(status, "is-error", updateState === "error");
    }
    if (updateState !== "available") hideUpdateBanner();
  }
  function openUpdateDownload() {
    if (updateState !== "available" || !updateInfo || !updateInfo.url) return false;
    var ok = openExternal(updateInfo.url);
    if (!ok) uiToast("Open " + PROD + "/download.html to download the update.");
    return ok;
  }
  function onUpdateButtonClick() {
    if (updateState === "checking") return;
    if (updateState === "available") { openUpdateDownload(); return; }
    checkForUpdates(true).then(function (state) {
      if (state === "current") uiToast("Revise Desk " + currentVersion + " is up to date.");
      else if (state === "error") uiToast("Couldn't check for updates. Check your connection and try again.");
      else if (state === "available" && updateInfo) uiToast("Version " + updateInfo.version + " is available.");
    });
  }
  function checkForUpdates(manual) {
    if (!currentVersion) return Promise.resolve(updateState);
    if (updateState === "checking") return Promise.resolve(updateState);
    if (typeof window.fetch !== "function") {
      updateState = "error";
      updateError = "unsupported";
      renderUpdateUi();
      return Promise.resolve(updateState);
    }
    updateState = "checking";
    updateError = "";
    updateLastAttempt = Date.now();
    renderUpdateUi();
    return new Promise(function (resolve) {
      var settled = false;
      var controller = null;
      try { if (typeof AbortController !== "undefined") controller = new AbortController(); } catch (e) {}
      var timer = setTimeout(function () {
        if (settled) return;
        if (controller) { try { controller.abort(); } catch (e) {} }
        finish(new Error("timeout"), null);
      }, 12000);
      function finish(err, data) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err || !data || typeof data !== "object") {
          updateState = "error";
          updateError = "network";
          updateInfo = null;
          renderUpdateUi();
          resolve(updateState);
          return;
        }
        var remote = String(data.version || data.latest || "").replace(/^v/i, "").trim();
        if (!parseVersion(remote)) {
          updateState = "error";
          updateError = "response";
          updateInfo = null;
          renderUpdateUi();
          resolve(updateState);
          return;
        }
        if (compareVersions(remote, currentVersion) > 0) {
          updateState = "available";
          updateError = "";
          updateInfo = {
            version: remote,
            notes: typeof data.notes === "string" ? data.notes.slice(0, 120) : "",
            url: resolveUpdateUrl(data)
          };
          renderUpdateUi();
          if (manual) showUpdateBanner(true);
          else showUpdateBanner(false);
        } else {
          updateState = "current";
          updateError = "";
          updateInfo = null;
          renderUpdateUi();
        }
        resolve(updateState);
      }
      var opts = { method: "GET", cache: "no-store", headers: { "Accept": "application/json" } };
      if (controller) opts.signal = controller.signal;
      try {
        window.fetch(PROD + "/api/version", opts)
          .then(function (res) {
            if (!res || !res.ok) throw new Error("http_" + (res ? res.status : "error"));
            return res.json();
          })
          .then(function (data) { finish(null, data); })
          .catch(function (error) { finish(error, null); });
      } catch (error) {
        finish(error, null);
      }
    });
  }

  function supportsWindowControls() {
    var b = nativeBridge();
    return !!(b && typeof b.minimize === "function" && typeof b.toggleMaximize === "function" && typeof b.close === "function");
  }
  function buildUpdateButton(id, extraClass) {
    var btn = document.createElement("button");
    btn.type = "button";
    if (id) btn.id = id;
    btn.className = "native-update-btn" + (extraClass ? " " + extraClass : "");
    btn.innerHTML = '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7a5 5 0 1 1-1.5-3.6"/><path d="M12 1.8V5H8.8"/></svg><span class="native-update-label">Check for updates</span>';
    btn.addEventListener("click", onUpdateButtonClick);
    updateButtons.push(btn);
    return btn;
  }
  function applyWindowState(maximized) {
    maximized = !!maximized;
    window.__REVISEDESK_WINDOW_MAXIMIZED__ = maximized;
    setClass(document.documentElement, "native-window-maximized", maximized);
    var maxBtn = document.getElementById ? document.getElementById("nativeMaxBtn") : null;
    if (maxBtn) {
      var label = maximized ? "Restore window" : "Maximize";
      maxBtn.setAttribute("aria-label", label);
      maxBtn.setAttribute("title", label);
    }
  }
  window.__revisedeskNativeWindowState = function (state) {
    if (state === "true") state = true;
    else if (state === "false") state = false;
    applyWindowState(state === true || !!(state && (state.maximized || state.isMaximized)));
  };
  function setupTitlebar() {
    if (!document.body || typeof document.createElement !== "function") return;
    if (document.getElementById && document.getElementById("nativeTitlebar")) return;
    setClass(document.documentElement, "native-custom-frame", true);
    var bar = document.createElement("header");
    bar.id = "nativeTitlebar";
    bar.className = "native-titlebar";
    var brand = document.createElement("div");
    brand.className = "native-titlebar-brand";
    brand.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5Z"/><path d="M12 6.5V19.5"/></svg><span>Revise Desk</span>';
    bar.appendChild(brand);
    bar.appendChild(buildUpdateButton("nativeTitlebarUpdate"));
    var controls = document.createElement("div");
    controls.className = "native-window-controls";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Window controls");
    controls.innerHTML =
      '<button type="button" class="native-win-btn" id="nativeMinBtn" aria-label="Minimize" title="Minimize">' +
        '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1.5 6h9"/></svg></button>' +
      '<button type="button" class="native-win-btn" id="nativeMaxBtn" aria-label="Maximize" title="Maximize">' +
        '<svg class="icon-max" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" rx="0.8"/></svg>' +
        '<svg class="icon-restore" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="3.5" width="7" height="7" rx="0.8"/><path d="M3.8 3.5V2.3c0-.5.4-.8.8-.8h5.1c.5 0 .8.4.8.8v5.1c0 .5-.4.8-.8.8H8.5"/></svg></button>' +
      '<button type="button" class="native-win-btn native-close-btn" id="nativeCloseBtn" aria-label="Close" title="Close">' +
        '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="m2 2 8 8M10 2l-8 8"/></svg></button>';
    bar.appendChild(controls);
    bar.addEventListener("pointerdown", function (ev) {
      if (ev.button !== undefined && ev.button !== 0) return;
      var t = ev.target;
      if (t && t.closest && t.closest("button, a, input, textarea, select")) return;
      ev.preventDefault();
      var b = nativeBridge();
      if (ev.detail >= 2) {
        if (b && typeof b.toggleMaximize === "function") b.toggleMaximize();
        return;
      }
      if (!b || typeof b.startDrag !== "function") return;
      var startX = ev.clientX || 0, startY = ev.clientY || 0, started = false;
      var pointerId = ev.pointerId;
      function finish() {
        if (typeof bar.removeEventListener === "function") {
          bar.removeEventListener("pointermove", onMove);
          bar.removeEventListener("pointerup", finish);
          bar.removeEventListener("pointercancel", finish);
        }
        try {
          if (pointerId !== undefined && typeof bar.releasePointerCapture === "function") {
            bar.releasePointerCapture(pointerId);
          }
        } catch (e) {}
      }
      function onMove(moveEv) {
        if (started) return;
        var dx = (moveEv.clientX || 0) - startX;
        var dy = (moveEv.clientY || 0) - startY;
        if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
        started = true;
        finish();
        b.startDrag();
      }
      if (typeof bar.addEventListener !== "function") return;
      try {
        if (pointerId !== undefined && typeof bar.setPointerCapture === "function") {
          bar.setPointerCapture(pointerId);
        }
      } catch (e) {}
      bar.addEventListener("pointermove", onMove);
      bar.addEventListener("pointerup", finish);
      bar.addEventListener("pointercancel", finish);
    });
    var minBtn = controls.querySelector("#nativeMinBtn");
    var maxBtn = controls.querySelector("#nativeMaxBtn");
    var closeBtn = controls.querySelector("#nativeCloseBtn");
    if (minBtn) minBtn.addEventListener("click", function () {
      var b = nativeBridge();
      if (b && typeof b.minimize === "function") b.minimize();
    });
    if (maxBtn) maxBtn.addEventListener("click", function () {
      var b = nativeBridge();
      if (b && typeof b.toggleMaximize === "function") b.toggleMaximize();
    });
    if (closeBtn) closeBtn.addEventListener("click", function () {
      var b = nativeBridge();
      if (b && typeof b.close === "function") b.close();
    });
    document.body.appendChild(bar);
    applyWindowState(!!window.__REVISEDESK_WINDOW_MAXIMIZED__);
  }
  function setupResizeHandles() {
    if (!document.body || typeof document.createElement !== "function") return;
    var edges = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];
    for (var i = 0; i < edges.length; i++) {
      (function (edge) {
        var handle = document.createElement("div");
        handle.className = "native-resize-handle native-resize-" + edge;
        handle.setAttribute("aria-hidden", "true");
        handle.addEventListener("pointerdown", function (ev) {
          if (ev.button !== undefined && ev.button !== 0) return;
          ev.preventDefault();
          var b = nativeBridge();
          if (b && typeof b.startResize === "function") b.startResize(edge);
        });
        document.body.appendChild(handle);
      })(edges[i]);
    }
  }
  function setupSidebarUpdate() {
    if (!document.querySelector || typeof document.createElement !== "function") return;
    var tabs = document.querySelector(".tabs");
    if (!tabs) return;
    if (tabs.querySelector && tabs.querySelector(".native-side-update")) return;
    var brand = tabs.querySelector ? tabs.querySelector(".brand") : null;
    var btn = buildUpdateButton("", "native-side-update");
    if (brand && brand.parentNode === tabs) tabs.insertBefore(btn, brand.nextSibling);
    else tabs.insertBefore(btn, tabs.firstChild);
  }
  function setupNativeUi() {
    if (!isNative) return;
    var customFrame = currentPlatform === "linux" && supportsWindowControls();
    if (customFrame) {
      setupTitlebar();
      setupResizeHandles();
    } else if (!isAndroid) {
      setupSidebarUpdate();
    }
    var row = document.getElementById ? document.getElementById("nativeUpdateRow") : null;
    if (row) {
      row.hidden = false;
      var checkBtn = document.getElementById("nativeCheckUpdate");
      if (checkBtn) checkBtn.addEventListener("click", onUpdateButtonClick);
    }
    renderUpdateUi();
    if (currentVersion && typeof window.fetch === "function" && (customFrame || updateButtons.length || row)) {
      setTimeout(function () {
        if (updateState === "idle") checkForUpdates(false);
      }, 120);
      if (typeof setInterval === "function" && !updateTimer) {
        updateTimer = setInterval(function () {
          if (updateState !== "checking") checkForUpdates(false);
        }, UPDATE_INTERVAL_MS);
      }
      window.addEventListener("revisedesk-native-resume", function () {
        if (updateState === "checking") return;
        if (Date.now() - updateLastAttempt > UPDATE_RETRY_MS) checkForUpdates(false);
      });
    }
  }
  window.__REVISEDESK_UPDATE__ = {
    get version() { return currentVersion; },
    get platform() { return currentPlatform; },
    get state() { return updateState; },
    get latest() { return updateInfo ? updateInfo.version : ""; },
    check: function () { return checkForUpdates(true); },
    compare: compareVersions,
    download: openUpdateDownload
  };

  function authCallback() {
    if (port) return "http://127.0.0.1:" + port + "/native-auth-callback";
    if (isAndroid) return "revisedesk://auth-callback";
    return "http://127.0.0.1:47820/native-auth-callback";
  }

  function productionUrl(url) {
    url = String(url || "");
    try {
      var x = new URL(url, location.href);
      var rel = x.pathname.replace(/^\/+/, "");
      if (rel.indexOf("downloads/") === 0) return PROD + "/" + rel + x.search + x.hash;
      if (isExternal(x.href)) return x.href;
    } catch (e) {}
    return url;
  }

  function openExternal(url) {
    url = productionUrl(url);
    if (!url) return false;
    try {
      if (window.ReviseDeskNative && typeof window.ReviseDeskNative.openExternal === "function") {
        window.ReviseDeskNative.openExternal(url);
        return true;
      }
    } catch (e) {}
    try { window.open(url, "_blank", "noopener"); return true; } catch (e) { return false; }
  }

  function openAuth(url, requestId) {
    url = String(url || "");
    try {
      if (window.ReviseDeskNative && typeof window.ReviseDeskNative.openAuth === "function") {
        window.ReviseDeskNative.openAuth(url, String(requestId || ""));
        return true;
      }
    } catch (e) {}
    try { window.open(url, "_blank", "noopener"); return true; } catch (e) { return false; }
  }

  function makeAuthUrl() {
    var requestId = makeId();
    var url = PROD + "/native-auth.html?state=" + encodeURIComponent(requestId) +
      "&return=" + encodeURIComponent(authCallback());
    return { requestId: requestId, url: url };
  }

  window.__REVISEDESK_OPEN_EXTERNAL__ = openExternal;
  window.__REVISEDESK_OPEN_AUTH__ = openAuth;
  window.__REVISEDESK_MAKE_AUTH_URL__ = makeAuthUrl;
  window.__REVISEDESK_AUTH_CALLBACK__ = authCallback;

  function isExternal(href) {
    try {
      var x = new URL(href, location.href);
      return (x.protocol === "http:" || x.protocol === "https:" || x.protocol === "mailto:" || x.protocol === "tel:") &&
        x.origin !== location.origin;
    } catch (e) { return false; }
  }

  function rewriteLinks() {
    var links = document.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var a = links[i], href = a.getAttribute("href") || "";
      if (!href || /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(href)) continue;
      var rel = href.replace(/^\.\//, "").replace(/^\//, "");
      if (rel.indexOf("downloads/") === 0) {
        a.setAttribute("href", PROD + "/" + rel);
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener noreferrer");
      }
    }
  }

  document.addEventListener("click", function (ev) {
    var t = ev.target;
    while (t && t !== document && t.nodeType !== 1) t = t.parentNode;
    var a = t && t.closest ? t.closest("a[href]") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (!href || href.charAt(0) === "#" || /^javascript:/i.test(href)) return;
    if (a.hasAttribute("download") || isExternal(href) || a.getAttribute("target") === "_blank" ||
        /^(?:\.?\/)?downloads\//.test(href)) {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      if (openExternal(a.href)) ev.preventDefault();
    }
  }, true);

  function updateNativeCopy() {
    if (!isNative || typeof document.getElementById !== "function") return;
    var intro = document.getElementById("notifyIntro");
    if (intro) {
      intro.textContent = "Get an alert with the message text when someone messages you, a repeated ringing alert for incoming calls, and an alarm when a focus session ends. After you sign in to Chat (or continue as guest), message and call alerts use your device's notifications while Revise Desk is open, even if it is minimized or in the background.";
    }
    var footnote = document.getElementById("notifyFootnote");
    if (footnote) {
      footnote.textContent = "Revise Desk uses your device's native notification system (Android notifications, Windows notifications and Linux desktop notifications). Message, call and focus alerts arrive while Revise Desk is open, including when it is minimized or in the background. Closing the app stops message and call alerts. Incoming calls repeat their alert while the caller is still ringing, then stop when the call ends, is answered or is declined. Check that system notifications, media sound and vibration are not muted or in Do Not Disturb mode. Focus timer alarms ring while Revise Desk is open and catch up when you return.";
    }
  }

  function onDomReady() {
    setupNativeUi();
    rewriteLinks();
    updateNativeCopy();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onDomReady);
  else onDomReady();
})();
