/* Phone navigation for the student and faculty dashboards (styles at the end of portal.css).
   On small screens the sidebar becomes a slide-in drawer, with a top bar and a row of tabs at the bottom.
   Also, on every size: menu items work from the keyboard, and the open section is kept in the address (#attendance),
   so reload, Back and shared links land on the right section.
   Needs a sidebar of <a data-s="..."> items whose onclick switches the section. */
(function () {
  var side = document.querySelector(".sidebar, .side");
  if (!side) return;
  var doc = document, faculty = side.classList.contains("side");
  var ICON = {
    home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    check: '<path d="M4 5h16v15H4zM8 3v4M16 3v4M8.5 13l2.5 2.5 4.5-5"/>',
    page: '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 2.5-6 6-6s6 2 6 6M16 5a3.5 3.5 0 010 6.500M18 14.500c2 .8 3 2.700 3 5.500"/>',
    more: '<path d="M4 7h16M4 12h16M4 17h16"/>'
  };
  var TABS = faculty
    ? [["dash", "Home", "home"], ["att", "Attendance", "check"], ["students", "Students", "people"], ["marks", "Marks", "page"]]
    : [["dashboard", "Home", "home"], ["timetable", "Timetable", "clock"], ["attendance", "Attendance", "check"], ["exams", "Exams", "page"]];
  var svg = function (k) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + "</svg>"; };
  var items = [].slice.call(side.querySelectorAll("a[data-s]"));
  var item = function (id) { return items.filter(function (a) { return a.dataset.s === id; })[0]; };
  var label = function (a) { return a.firstChild.textContent.trim(); };

  side.id = side.id || "portalSide";
  var top = doc.createElement("div");
  top.className = "pn-top";
  top.innerHTML = '<button type="button" class="pn-menu" aria-expanded="false" aria-controls="' + side.id + '">' + svg("more") + '<span>Menu</span></button><b class="pn-title"></b><a href="index.html" class="pn-home">Website</a>';
  var tabs = doc.createElement("nav");
  tabs.className = "pn-tabs"; tabs.setAttribute("aria-label", "Quick sections");
  tabs.innerHTML = TABS.map(function (t) { return '<button type="button" data-t="' + t[0] + '">' + svg(t[2]) + "<span>" + t[1] + "</span></button>"; }).join("") +
    '<button type="button" data-more>' + svg("more") + "<span>More</span></button>";
  var shade = doc.createElement("div");
  shade.className = "pn-shade";
  doc.body.insertBefore(top, doc.body.firstChild);
  doc.body.appendChild(shade); doc.body.appendChild(tabs);
  doc.body.classList.add("has-pn");

  var menuBtn = top.querySelector(".pn-menu"), opener = null;
  function open(on) {
    if (on) opener = doc.activeElement;
    doc.body.classList.toggle("pn-open", on);
    menuBtn.setAttribute("aria-expanded", String(on));
    if (on) { var cur = side.querySelector("a.on") || items[0]; if (cur) cur.focus({ preventScroll: true }); }
    else if (opener && side.contains(doc.activeElement)) opener.focus({ preventScroll: true });
  }
  menuBtn.onclick = function () { open(!doc.body.classList.contains("pn-open")); };
  shade.onclick = function () { open(false); };
  addEventListener("keydown", function (e) { if (e.key === "Escape") open(false); });

  var last = null, quiet = false;      // quiet: the address already changed (Back/Forward), so don't add history
  function sync() {          // runs whenever the page switches section, however it was triggered
    var on = side.querySelector("a.on"); if (!on || on.dataset.s === last) return;
    var first = last === null; last = on.dataset.s;
    top.querySelector(".pn-title").textContent = label(on);
    [].forEach.call(tabs.children, function (b) { var me = b.dataset.t === last; b.classList.toggle("on", me); if (me) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    items.forEach(function (a) { if (a === on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (first) return;
    scrollTo(0, 0);
    if (quiet) { quiet = false; return; }
    if (location.hash.slice(1) !== last) history.pushState(null, "", "#" + last);
  }
  function fromHash() { var a = item(location.hash.slice(1) || items[0].dataset.s); if (a && !a.classList.contains("on")) { quiet = true; a.click(); } }

  items.concat([].slice.call(side.querySelectorAll(".logout, .out"))).forEach(function (a) {
    if (a.getAttribute("href")) return;
    a.setAttribute("role", "button"); a.tabIndex = 0;
    a.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); a.click(); } });
  });
  side.addEventListener("click", function (e) { if (e.target.closest("a")) open(false); });
  tabs.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-more")) return open(!doc.body.classList.contains("pn-open"));
    open(false); var a = item(b.dataset.t); if (a) a.click();
  });
  new MutationObserver(sync).observe(side, { subtree: true, attributes: true, attributeFilter: ["class"] });
  sync();
  addEventListener("popstate", fromHash);
  // wait for the whole page: its go() is defined in a script after this one
  if (location.hash) { if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", function () { setTimeout(fromHash, 0); }); else setTimeout(fromHash, 0); }
})();
