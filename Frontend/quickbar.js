/* Bottom bar for phones on the public pages: the things visitors come for, one tap away.
   Signed-in people get "Dashboard" in place of "Sign in". Self-contained (brings its own styles). */
(function () {
  var doc = document, role = null;
  try { role = localStorage.getItem("token") && localStorage.getItem("role"); } catch (e) {}
  var dash = { student: "student-dashboard.html", faculty: "faculty-dashboard.html", admin: "admin-dashboard.html" }[role];
  var LINKS = [
    ["index.html", "Home", '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'],
    ["apply.html", "Apply", '<path d="M5 19l1-4L16 5l3 3L9 18zM14 7l3 3"/>'],
    ["store.html", "Store", '<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2"/>'],
    ["pyq.html", "Papers", '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7"/>'],
    [dash || "login.html", dash ? "Dashboard" : "Sign in", '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3-7 8-7s8 2 8 7"/>']
  ];
  var here = location.pathname.split("/").pop().replace(/\.html$/, "") || "index";
  var css = doc.createElement("style");
  css.textContent =
    ".qb{display:none}" +
    "@media (max-width:760px){" +
    ".qb{display:grid;grid-template-columns:repeat(5,1fr);position:fixed;left:0;right:0;bottom:0;z-index:90;background:#F7F6F2;border-top:1px solid #DEDBD2;padding-bottom:env(safe-area-inset-bottom);transition:transform .25s}" +
    ".qb a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:56px;font:500 11px/1.2 'Public Sans',system-ui,sans-serif;color:#55564f;text-decoration:none}" +
    ".qb a[aria-current]{color:#7B2230}.qb a:active{background:#EFEDE6}.qb a:focus-visible{outline:2px solid #7B2230;outline-offset:-2px}" +
    "body{padding-bottom:calc(57px + env(safe-area-inset-bottom))}" +
    ".qb.away{transform:translateY(110%)}}" +
    "@media print{.qb{display:none}}@media (prefers-reduced-motion:reduce){.qb{transition:none}}";
  doc.head.appendChild(css);
  var nav = doc.createElement("nav");
  nav.className = "qb"; nav.setAttribute("aria-label", "Quick links");
  nav.innerHTML = LINKS.map(function (l) {
    return '<a href="' + l[0] + '"' + (l[0].replace(/\.html$/, "") === here ? ' aria-current="page"' : "") + '><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + l[2] + "</svg>" + l[1] + "</a>";
  }).join("");
  doc.body.appendChild(nav);
  nav.addEventListener("click", function (e) { var a = e.target.closest("a"); if (a && a.hasAttribute("aria-current")) { e.preventDefault(); scrollTo({ top: 0, behavior: "smooth" }); } });
  // step aside while the on-screen keyboard is up
  var typing = function (e) { return e.target.matches && e.target.matches("input:not([type=checkbox]):not([type=radio]),textarea,select"); };
  doc.addEventListener("focusin", function (e) { if (typing(e)) nav.classList.add("away"); });
  doc.addEventListener("focusout", function () { nav.classList.remove("away"); });
})();
