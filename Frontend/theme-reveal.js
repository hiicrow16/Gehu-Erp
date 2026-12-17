/* Theme switch with a circular reveal: the new look grows out of the button that was pressed.
   themeReveal(change, from)  change(): applies the new theme; from: the clicked element or the click event.
   Uses the browser's View Transitions; where they aren't supported, or the person prefers reduced
   motion, the theme simply changes at once. Used by dash.js (dashboards) and status.js.
   dayNight.isDay()      true from 6:00 to 17:59 on this device's clock ("Auto" looks)
   dayNight.watch(cb)    calls cb() whenever the clock crosses 6:00 or 18:00 (checked every 20 s and on return to the tab) */
(function () {
  "use strict";
  var MS = 800;
  var css = document.createElement("style");
  css.textContent =
    "html[data-reveal]::view-transition-group(root){animation-duration:" + MS + "ms}" +
    "html[data-reveal]::view-transition-old(root),html[data-reveal]::view-transition-new(root){animation:none;mix-blend-mode:normal}" +
    "html[data-reveal]::view-transition-old(root){z-index:1}" +
    "html[data-reveal]::view-transition-new(root){z-index:2;animation:themeReveal " + MS + "ms cubic-bezier(.2,.7,.2,1) forwards}" +
    "@keyframes themeReveal{from{clip-path:circle(0 at var(--rx,50%) var(--ry,50%))}to{clip-path:circle(var(--rr,150%) at var(--rx,50%) var(--ry,50%))}}";
  document.head.appendChild(css);

  var isDay = function () { var h = new Date().getHours(); return h >= 6 && h < 18; };
  window.dayNight = {
    isDay: isDay,
    watch: function (cb) {
      var was = isDay();
      var check = function () { var now = isDay(); if (now !== was) { was = now; cb(now); } };
      setInterval(check, 20000);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });
    },
  };

  window.themeReveal = function (change, from) {
    var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || still || document.hidden) { change(); return; }
    var x = innerWidth / 2, y = innerHeight / 2, el = from && from.currentTarget ? from.currentTarget : from;
    if (from && typeof from.clientX === "number" && (from.clientX || from.clientY)) { x = from.clientX; y = from.clientY; }
    else if (el && el.getBoundingClientRect) { var r = el.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
    var root = document.documentElement;
    root.style.setProperty("--rx", x + "px"); root.style.setProperty("--ry", y + "px");
    // radius that reaches the farthest corner, so the circle always covers the whole screen
    root.style.setProperty("--rr", Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + "px");
    root.setAttribute("data-reveal", "");
    var t = document.startViewTransition(change);
    t.finished.then(done, done);
    function done() { root.removeAttribute("data-reveal"); }
  };
})();
