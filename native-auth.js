/* Completes Google sign-in started from a native Revise Desk app.
   The native shell opens this page in the system browser; after Google gives
   us an ID token we redirect it back to the loopback callback (desktop) or
   the revisedesk:// deep link (Android), where the app verifies and signs in. */
(function () {
  "use strict";
  var params = new URLSearchParams(location.search);
  var state = params.get("state") || "";
  var back = params.get("return") || "";
  var btn = document.getElementById("googleBtn");
  var status = document.getElementById("authStatus");
  var allowedReturn = /^revisedesk:\/\/auth-callback$/.test(back) ||
    /^http:\/\/127\.0\.0\.1:\d{4,5}\/native-auth-callback$/.test(back);

  function setStatus(text, cls) {
    status.textContent = text;
    status.className = "status" + (cls ? " " + cls : "");
  }
  function fail(text) {
    btn.innerHTML = "";
    setStatus(text, "error");
  }

  if (!state || !allowedReturn) {
    fail("This sign-in link is incomplete. Open Revise Desk and tap Continue with Google again.");
    return;
  }

  function done(credential) {
    if (!credential) { setStatus("Google did not return a sign-in token. Try again.", "error"); return; }
    setStatus("Signed in. Returning to the Revise Desk app…", "ok");
    btn.innerHTML = "";
    var sep = back.indexOf("?") >= 0 ? "&" : "?";
    var target = back + sep + "state=" + encodeURIComponent(state) + "&credential=" + encodeURIComponent(credential);
    setTimeout(function () { location.href = target; }, 150);
  }

  async function start() {
    var clientId = "";
    try {
      var r = await fetch("/api/chat");
      var j = r.ok ? await r.json() : null;
      clientId = (j && j.googleClientId) || "";
    } catch (e) {}
    if (!clientId) { fail("Google sign-in is not configured on the site yet. Sign in with a username in the app instead."); return; }

    await new Promise(function (resolve) {
      if (window.google && window.google.accounts && window.google.accounts.id) return resolve(true);
      var s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true; s.defer = true;
      s.onload = function () { resolve(!!(window.google && window.google.accounts && window.google.accounts.id)); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
    if (!(window.google && window.google.accounts && window.google.accounts.id)) {
      fail("Google sign-in could not load. Check your internet connection and reload this page.");
      return;
    }
    try {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: function (resp) { done(resp && resp.credential); },
        auto_select: false,
        cancel_on_tap_outside: true,
        ux_mode: "popup"
      });
      btn.innerHTML = "";
      window.google.accounts.id.renderButton(btn, {
        theme: "outline", size: "large", text: "continue_with", shape: "pill", width: 300
      });
      setStatus("Choose your Google account to continue.");
    } catch (e) {
      fail("Google sign-in is unavailable right now. Close this tab and try again from the app.");
    }
  }
  start();
})();
