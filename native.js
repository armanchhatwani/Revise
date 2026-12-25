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

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", rewriteLinks);
  else rewriteLinks();
})();
