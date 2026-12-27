/* Completes Google sign-in started from a native Revise Desk app.
   Inside the app's built-in Google window the native shell exposes
   window.ReviseDeskAuth so the credential returns straight to the app with no
   browser hop. If the window is opened in a normal browser (or the user taps
   "Open in browser instead"), the credential falls back to the loopback
   callback (desktop) or revisedesk:// deep link (Android). */
(function () {
  "use strict";
  var params = new URLSearchParams(location.search);
  var state = params.get("state") || "";
  var back = params.get("return") || "";
  var btn = document.getElementById("googleBtn");
  var status = document.getElementById("authStatus");
  var intro = document.getElementById("authIntro");
  var fallback = document.getElementById("browserFallback");
  var bridge = null;
  try {
    if (window.ReviseDeskAuth && typeof window.ReviseDeskAuth.complete === "function") bridge = window.ReviseDeskAuth;
  } catch (e) {}
  var embedded = !!bridge;
  if (embedded) {
    try { document.documentElement.classList.add("embedded"); } catch (e) {}
    if (intro) intro.textContent = "Sign in with your Google account. You'll return to the app automatically.";
  }
  var allowedReturn = /^revisedesk:\/\/auth-callback$/.test(back) ||
    /^http:\/\/127\.0\.0\.1:478[23]\d\/native-auth-callback$/.test(back);
  var finished = false;

  function setStatus(text, cls) {
    status.textContent = text;
    status.className = "status" + (cls ? " " + cls : "");
  }
  function showFallback(show) {
    if (!fallback || !embedded) return;
    fallback.hidden = !show;
    if (show) fallback.setAttribute("data-ready", "1");
  }
  function fail(text, allowFallback) {
    btn.innerHTML = "";
    setStatus(text, "error");
    showFallback(!!allowFallback);
  }
  fallback.addEventListener("click", function () {
    var target = location.href;
    if (bridge && typeof bridge.openExternal === "function") {
      try { bridge.openExternal(target); return; } catch (e) {}
    }
    location.href = target;
  });
  if (embedded) showFallback(true);

  if (!state || !allowedReturn) {
    fail("This sign-in link is incomplete. Open Revise Desk and tap Continue with Google again.", false);
    return;
  }

  function done(credential) {
    if (finished) return;
    if (!credential) { setStatus("Google did not return a sign-in token. Try again.", "error"); return; }
    finished = true;
    setStatus("Signed in. Returning to the app…", "ok");
    btn.innerHTML = "";
    if (embedded) {
      try { bridge.complete(String(credential), state); return; } catch (e) {}
    }
    var sep = back.indexOf("?") >= 0 ? "&" : "?";
    var target = back + sep + "state=" + encodeURIComponent(state) + "&credential=" + encodeURIComponent(credential);
    setTimeout(function () { location.href = target; }, 100);
  }

  var CACHE_KEY = "revisedesk.googleClientId";
  /* Public OAuth web client ID for https://revisedesk.vercel.app. Used for the
     first paint so sign-in does not wait on a network round-trip; /api/chat
     below still refreshes it if the server is configured with a new ID. */
  var DEFAULT_CLIENT_ID = "286212066734-pr78mtr74ff77r5lj3d57t0tbb8nqm08.apps.googleusercontent.com";
  function cachedClientId() {
    try { return localStorage.getItem(CACHE_KEY) || DEFAULT_CLIENT_ID; } catch (e) { return DEFAULT_CLIENT_ID; }
  }
  function rememberClientId(id) {
    try { if (id) localStorage.setItem(CACHE_KEY, id); } catch (e) {}
  }
  function loadGoogle() {
    return new Promise(function (resolve) {
      if (window.google && window.google.accounts && window.google.accounts.id) { resolve(true); return; }
      var s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true; s.defer = true;
      s.onload = function () { resolve(!!(window.google && window.google.accounts && window.google.accounts.id)); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
  }
  function fetchClientId() {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 7000) : 0;
    return fetch("/api/chat", ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { var id = (j && j.googleClientId) || ""; if (id) rememberClientId(id); return id; })
      .catch(function () { return ""; })
      .then(function (id) { if (timer) clearTimeout(timer); return id; });
  }

  var cached = cachedClientId();
  var apiPromise = fetchClientId();
  var gsiPromise = loadGoogle();

  function renderGoogle(clientId) {
    try {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: function (resp) { done(resp && resp.credential); },
        auto_select: true,
        cancel_on_tap_outside: true,
        ux_mode: "popup"
      });
      btn.innerHTML = "";
      window.google.accounts.id.renderButton(btn, {
        theme: "outline", size: "large", text: "continue_with", shape: "pill", width: 300
      });
      setStatus(embedded ? "Tap your Google account to continue." : "Choose your Google account to continue.");
    } catch (e) {
      fail("Google sign-in is unavailable right now. Try again from the app.", true);
    }
  }

  async function start() {
    var gsiLoaded = await gsiPromise;
    var clientId = cached;
    if (!clientId) clientId = await apiPromise;
    if (!clientId) {
      fail("Google sign-in is not configured on the site yet. Sign in with a username in the app instead.", false);
      return;
    }
    if (cached) {
      apiPromise.then(function (fresh) {
        if (fresh && fresh !== cached) { cached = fresh; if (!finished && gsiLoaded) renderGoogle(fresh); }
      });
    }
    if (!gsiLoaded || !(window.google && window.google.accounts && window.google.accounts.id)) {
      fail("Google sign-in could not load. Check your internet connection and try again.", true);
      return;
    }
    renderGoogle(clientId);
  }
  start();
})();
