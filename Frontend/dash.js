/* Shared by the student and faculty dashboards (styles in dash.css): sidebar icons, profile box, light/dark,
   search box and date. Each page's own script (student-dash.js, faculty-dash.js) adds the rest.
   DASH.search(fn): fn returns the things that can be found, as { t: title, x: extra text, k: kind, run: function } */
var DASH = (function () {
  var doc = document, $ = function (id) { return doc.getElementById(id); };
  var safe = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var P = {
    Dashboard: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', "My Subjects": '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11"/>',
    Attendance: '<path d="M4 5h16v15H4zM8 3v4M16 3v4M8.500 13l2.500 2.500 4.500-5"/>', Timetable: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
    "Academic calendar": '<path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4"/>', "Academic Calendar": '<path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4"/>', "Grade card": '<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h4"/>', "Semester Marks": '<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h4"/>', "Exams & Results": '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3"/>', Assignments: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
    Notices: '<path d="M4 10v4h3l8 5V5l-8 5zM18.500 9a4 4 0 010 6"/>', Leave: '<path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4M9.500 15h5"/>', 'Course materials': '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>', 'Event sign-ups': '<path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>', Events: '<path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4"/>', Placement: '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>', Certificates: '<path d="M5 3h14v12H5zM8 7h8M8 10h5M10 15l-1.500 6 3-1.500 3 1.500L13 15"/>', Library: '<path d="M5 4h5v16H5zM10 4h4v16h-4zM15 5l3.500-1 3 15.500-3.500 1z"/>', Fees: '<path d="M3 6h18v12H3zM3 10h18M7 15h4"/>', Grievances: '<path d="M4 5h16v11H9l-5 4zM12 8v3M12 13.500v.1"/>',
    "My Orders": '<path d="M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9"/>', "Digital ID": '<path d="M3 5h18v14H3zM14 10h4M14 14h4"/><circle cx="8.500" cy="11" r="2"/><path d="M5.500 16c.5-2 5.500-2 6 0"/>',
    "Question papers": '<path d="M5 4h10l4 4v12H5zM10 11a2 2 0 112.800 1.800c-.6.300-.8.700-.8 1.200M12 17v.1"/>', Store: '<path d="M5 8h14l1 12H4zM9 8V7a3 3 0 016 0v1"/>',
    Account: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7"/>',
    "My Timetable": '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>', "Student Lists": '<circle cx="9" cy="8" r="3.500"/><path d="M3 20c0-4 2.500-6 6-6s6 2 6 6M16 5a3.500 3.500 0 010 6.500M18 14.500c2 .8 3 2.700 3 5.500"/>',
    "Mark Attendance": '<path d="M4 5h16v15H4zM8 3v4M16 3v4M8.500 13l2.500 2.500 4.500-5"/>', "Enter Marks": '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3"/>',
    "Leave Requests": '<path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4M9.500 15h5"/>', "Face Attendance": '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 10v.1M15 10v.1M9 14.500c1.800 1.600 4.200 1.600 6 0"/>',
    "Verify Student ID": '<path d="M3 5h18v14H3zM13 12l2 2 3.500-4"/><circle cx="8" cy="11" r="2"/><path d="M5.500 16c.5-2 4.500-2 5 0"/>',
    find: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>', copy: '<path d="M9 9h11v11H9zM15 9V4H4v11h5"/>'
  };
  var svg = function (k, n) { return '<svg viewBox="0 0 24 24" width="' + n + '" height="' + n + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[k] || "") + "</svg>"; };

  // the icon goes after the label: portal-nav.js reads the label from the first node
  var links = [].slice.call(doc.querySelectorAll(".sidebar a, .side a"));
  links.forEach(function (a) { a.insertAdjacentHTML("beforeend", svg(a.firstChild.textContent.trim(), 18)); });

  /* ---------- light / dark ---------- */
  // "auto" follows the clock: the page's day look from 6 am, dark from 6 pm (theme-reveal.js dayNight)
  var dayLook = doc.querySelector('.sd-look [data-v="blue"]') ? "blue" : "light", choice;
  var resolve = function (v) { return v === "auto" ? (window.dayNight && !window.dayNight.isDay() ? "dark" : dayLook) : v; };
  function look(v, save) {
    choice = v;
    doc.documentElement.dataset.look = resolve(v);
    [].forEach.call(doc.querySelectorAll(".sd-look button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === v)); });
    if (save) try { localStorage.setItem("gehu-look", v); } catch (e) { /* storage blocked */ }
  }
  var saved = null; try { saved = localStorage.getItem("gehu-look"); } catch (e) { /* storage blocked */ }
  look(saved && doc.querySelector('.sd-look [data-v="' + saved + '"]') ? saved : "auto");
  if (window.dayNight) window.dayNight.watch(function () {
    if (choice !== "auto") return;
    var go = function () { look("auto"); };
    if (window.themeReveal) window.themeReveal(go); else go();
  });
  doc.querySelector(".sd-look").onclick = function (e) {
    var b = e.target.closest("button"); if (!b || b.dataset.v === choice) return;
    var go = function () { look(b.dataset.v, true); };
    if (resolve(b.dataset.v) === doc.documentElement.dataset.look) return go(); // same colours (e.g. Auto by day): no reveal
    if (window.themeReveal) window.themeReveal(go, e); else go(); // grows the new look out of the button (theme-reveal.js)
  };

  /* ---------- search ---------- */
  var box = $("sdFind"), hits = $("sdHits"), cur = -1, things = function () { return []; };
  var sections = function () { return links.map(function (a) { return { t: a.firstChild.textContent.trim(), k: "Section", run: function () { a.click(); } }; }); };
  var found = [];
  function search() {
    var q = box.value.trim().toLowerCase(); cur = q ? 0 : -1;
    hits.hidden = !q; box.setAttribute("aria-expanded", String(!!q)); if (!q) return;
    found = sections().concat(things()).filter(function (i) { return (i.t + " " + (i.x || "")).toLowerCase().indexOf(q) >= 0; }).slice(0, 12);
    hits.innerHTML = found.length ? found.map(function (i, n) { return '<a role="option" id="sdh' + n + '" data-n="' + n + '"><span>' + safe(i.t) + "</span><small>" + i.k + "</small></a>"; }).join("") : "<p>Nothing matches “" + safe(box.value.trim()) + "”.</p>";
    mark();
  }
  function mark() {
    [].forEach.call(hits.querySelectorAll("a"), function (a, n) { a.classList.toggle("cur", n === cur); a.setAttribute("aria-selected", String(n === cur)); if (n === cur) a.scrollIntoView({ block: "nearest" }); });
    if (found.length && cur >= 0) box.setAttribute("aria-activedescendant", "sdh" + cur); else box.removeAttribute("aria-activedescendant");
  }
  function close() { hits.hidden = true; box.setAttribute("aria-expanded", "false"); box.removeAttribute("aria-activedescendant"); }
  function pick(n) { var i = found[n]; if (!i) return; box.value = ""; close(); box.blur(); i.run(); }
  box.oninput = search; box.onfocus = search;
  box.onkeydown = function (e) {
    if (e.key === "Escape") { close(); box.blur(); return; }
    if (hits.hidden || !found.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); cur = (cur + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length; mark(); }
    if (e.key === "Enter") { e.preventDefault(); pick(cur); }
  };
  hits.onmousedown = function (e) { e.preventDefault(); };
  hits.onclick = function (e) { var a = e.target.closest("a"); if (a) pick(+a.dataset.n); };
  box.onblur = close;
  addEventListener("keydown", function (e) { if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test((doc.activeElement || {}).tagName)) { e.preventDefault(); box.focus(); } });

  // quick actions work from the keyboard
  [].forEach.call(doc.querySelectorAll(".sd-acts [role=button]"), function (a) { a.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); a.click(); } }); });

  /* ---------- who is signed in ---------- */
  function profile(name, code, what) {
    var w = String(name).trim().split(/\s+/), ini = w.map(function (x) { return x[0]; }).slice(0, 2).join("").toUpperCase();
    $("sdMe").innerHTML = '<span class="sd-av" aria-hidden="true">' + safe(ini) + "</span><div><b>" + safe(name) + '</b><button type="button" id="sdCopy" aria-label="Copy ' + what + " " + safe(code) + '">' + safe(code) + svg("copy", 14) + "</button></div>";
    $("sdCopy").onclick = function () {
      var b = this, done = function (t) { var old = b.innerHTML; b.textContent = t; setTimeout(function () { b.innerHTML = old; }, 1400); };
      if (navigator.clipboard) navigator.clipboard.writeText(code).then(function () { done("Copied"); }, function () { done("Couldn't copy"); }); else done("Couldn't copy");
    };
  }
  function greeting() { var h = new Date().getHours(); return "Good " + (h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"); }
  function term(list) { var t = (list || []).filter(function (x) { return x.isCurrent; })[0] || null; $("sdTermBox").hidden = !t; if (t) $("sdTerm").textContent = t.academicYear; return t; }
  $("sdDate").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return { $: $, safe: safe, svg: svg, profile: profile, greeting: greeting, term: term, search: function (fn) { things = fn; } };
})();
