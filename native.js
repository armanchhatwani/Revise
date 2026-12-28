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
      requireInteraction: !!opts.requireInteraction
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

  window.__REVISEDESK_NOTIFY__ = {
    supported: notifySupported,
    permission: notifyPermission,
    request: requestNotifyPermission,
    show: showNativeNotification,
    cancel: cancelNativeNotification,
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
    rewriteLinks();
    updateNativeCopy();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onDomReady);
  else onDomReady();
})();
