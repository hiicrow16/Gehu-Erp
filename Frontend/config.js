// Single place to point the frontend at your backend. It works in BOTH places with no edits:
//
//   * Opened from localhost / 127.0.0.1 / a LAN address (or a file)  ->  your local backend
//                                                                      (http://<same host>:5000/api)
//   * Opened from the live website (hiicrow.site etc.)                ->  the live backend (LIVE_API below)
//
// Want to mix them while testing? On a LOCAL page only, add to the address bar:
//   ?api=live    use the live backend (careful: real data!)
//   ?api=local   use the local backend again (the default)
// The choice is remembered in this browser. The live website ignores all of this and always uses LIVE_API.
(function () {
  var LIVE_API = "https://gehu-erp-backend.onrender.com/api";
  var LOCAL_PORT = 5000; // must match PORT in Backend/.env

  var host = location.hostname;
  var isLocal = location.protocol === "file:" || host === "localhost" || host === "127.0.0.1" || host === "[::1]" ||
    /^192\.168\.\d+\.\d+$/.test(host) || /^10\.\d+\.\d+\.\d+$/.test(host) || /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);

  var api = LIVE_API;
  if (isLocal) {
    var pick = null;
    try {
      var q = new URLSearchParams(location.search).get("api");
      if (q === "live" || q === "local") localStorage.setItem("gehu_api_mode", q);
      pick = localStorage.getItem("gehu_api_mode");
    } catch (e) { /* storage blocked: fall back to local */ }
    // Same hostname as the page, so 127.0.0.1 and phones on your Wi-Fi (192.168.x.x) work too
    var localHost = location.protocol === "file:" ? "localhost" : host;
    api = pick === "live" ? LIVE_API : "http://" + localHost + ":" + LOCAL_PORT + "/api";
  }

  window.API_BASE = api;
  window.API_MODE = api === LIVE_API ? "live" : "local";
  if (isLocal) {
    console.info("[GEHU] Frontend is using the " + window.API_MODE.toUpperCase() + " backend: " + api);
    // Tiny corner badge so you never forget which backend you are talking to (never shown on the live site)
    var badge = function () {
      if (document.documentElement.hasAttribute("data-no-api-badge")) return; // the game needs that corner
      var b = document.createElement("div");
      b.textContent = window.API_MODE === "live" ? "LIVE DATA (local page)" : "LOCAL BACKEND";
      b.title = "Add ?api=live or ?api=local to the address to switch. Click to hide.";
      b.style.cssText = "position:fixed;left:8px;bottom:" + (window.innerWidth < 901 ? 68 : 8) + "px;z-index:2147483647;font:600 11px/1 system-ui,sans-serif;letter-spacing:.04em;" +
        "padding:5px 8px;border-radius:6px;color:#fff;opacity:.85;cursor:pointer;background:" + (window.API_MODE === "live" ? "#b91c1c" : "#15803d");
      b.onclick = function () { b.remove(); };
      document.body.appendChild(b);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", badge); else badge();
  }
})();

/* ------------------------------------------------------------------
   SUPPORT CONTACTS
   The WhatsApp number is NOT stored here. It lives on the backend
   (Render environment variable SUPPORT_WHATSAPP) and the WhatsApp card
   links to <API_BASE>/support/whatsapp, which forwards into WhatsApp.
------------------------------------------------------------------- */
window.SUPPORT = {
  email: "support@hiicrow.site",
  message: "Hi GEHU Portal team, I need help with "
};

(function () {
  var S = window.SUPPORT || {};
  function apply() {
    document.querySelectorAll('[data-support="whatsapp"]').forEach(function (a) {
      a.href = window.API_BASE + "/support/whatsapp" + (S.message ? "?text=" + encodeURIComponent(S.message) : "");
    });
    if (S.email) {
      document.querySelectorAll('a[href^="mailto:support@"]').forEach(function (a) { a.href = "mailto:" + S.email; });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply); else apply();
})();

/* ------------------------------------------------------------------
   HOMEPAGE CONTENT YOU CAN FILL IN (both are empty on purpose: the
   homepage only shows verified information)
------------------------------------------------------------------- */
// Real photographs for the Campus and facilities grid (library, labs, hostels...).
// Put the files in Frontend/img and list them here:
// window.GEHU_GALLERY = [
//   { src: "img/library.webp", alt: "Reading hall of the central library", caption: "Library" },
//   { src: "img/laboratory.webp", alt: "A teaching laboratory", caption: "Laboratories" }
// ];
window.GEHU_GALLERY = [];

// Placement / achievement figures. Each needs a value, a label and a source (with year).
// window.GEHU_FIGURES = [{ value: "2,270+", label: "Offers made", source: "Placement report 2025" }];
window.GEHU_FIGURES = [];
