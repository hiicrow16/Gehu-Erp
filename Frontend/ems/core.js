// HIICROW EMS Command: core (docs/ems.md). API calls, the router, the shell (sidebar, top bar, profile menu) and small
// UI helpers. The sign-in is an httpOnly cookie the page can't read; the page only holds the CSRF token for this
// session, which it sends with every change.
(function () {
  "use strict";
  var BASE = "/ems/api/v1";
  var E = window.EMS = { me: null, hospital: null, csrf: "", pages: [], nav: [], ready: [] };
  var $ = E.$ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = E.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = E.esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  E.can = function (k) { return !!(E.me && (E.me.isDirector || (E.me.perms || []).indexOf(k) >= 0)); };
  E.canAny = function () { for (var i = 0; i < arguments.length; i++) if (E.can(arguments[i])) return true; return false; };

  /* ---------- API ---------- */
  E.api = function (method, path, body, opts) {
    opts = opts || {};
    var h = { Accept: "application/json" };
    if (method !== "GET") h["X-EMS-CSRF"] = E.csrf;
    var init = { method: method, headers: h, credentials: "same-origin" };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) { h["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
    return fetch(BASE + path, init).then(function (r) {
      var ct = r.headers.get("content-type") || "";
      if (opts.raw) return r;
      return (ct.indexOf("json") >= 0 ? r.json() : r.text().then(function (t) { return { success: r.ok, message: t }; })).then(function (d) {
        d = d || {}; d.status = r.status;
        if (r.status === 401 && !opts.quiet && E.me) { E.me = null; E.go("/ems/login?next=" + encodeURIComponent(location.pathname)); }
        return d;
      });
    }).catch(function () { return { success: false, status: 0, message: "Can't reach the server. Check your connection (the server may be waking up: try again in a minute)." }; });
  };

  /* ---------- time, in the hospital's timezone ---------- */
  var tz = function () { return (E.hospital && E.hospital.timezone) || "Asia/Kolkata"; };
  E.fmt = {
    date: function (d) { return d ? new Date(d).toLocaleDateString("en-GB", { timeZone: tz(), day: "numeric", month: "short", year: "numeric" }) : "–"; },
    time: function (d) { return d ? new Date(d).toLocaleTimeString("en-GB", { timeZone: tz(), hour: "2-digit", minute: "2-digit" }) : "–"; },
    dt: function (d) { return d ? E.fmt.date(d) + ", " + E.fmt.time(d) : "–"; },
    ago: function (d) {
      if (!d) return "never"; var s = (Date.now() - new Date(d)) / 1000;
      if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago";
      if (s < 86400 * 7) return Math.floor(s / 86400) + " d ago"; return E.fmt.date(d);
    },
    hours: function (sec) { sec = Math.max(0, Math.round(sec || 0)); var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h + "h " + (m < 10 ? "0" : "") + m + "m"; },
  };

  // <input type="datetime-local"> values in the hospital's timezone (not the browser's)
  function zoneParts(d) { var o = {}; new Intl.DateTimeFormat("en-GB", { timeZone: tz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).forEach(function (p) { o[p.type] = p.value; }); return o; }
  function zoneOffset(d) { var o = zoneParts(d); return (Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute) - Math.floor(d.getTime() / 60000) * 60000) / 60000; }
  E.toInput = function (iso) { if (!iso) return ""; var o = zoneParts(new Date(iso)); return o.year + "-" + o.month + "-" + o.day + "T" + o.hour + ":" + o.minute; };
  E.fromInput = function (v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v || ""); if (!m) return null;
    var guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), t = guess - zoneOffset(new Date(guess)) * 60000;
    t = guess - zoneOffset(new Date(t)) * 60000; return new Date(t).toISOString();
  };
  E.dayInput = function (d) { var o = zoneParts(d || new Date()); return o.year + "-" + o.month + "-" + o.day; };
  E.tzName = tz;

  /* ---------- small UI pieces ---------- */
  E.toast = function (text, bad) {
    var t = document.createElement("div"); t.className = "toast" + (bad ? " bad" : ""); t.textContent = text;
    $(".toasts").appendChild(t); setTimeout(function () { t.remove(); }, bad ? 6500 : 3800);
  };
  E.badge = function (text, kind) { return '<span class="badge ' + (kind || "") + '">' + esc(text) + "</span>"; };
  E.statusBadge = function (s) { return E.badge(s, { Active: "good", Inactive: "", "On Leave": "info", Suspended: "warn", Terminated: "bad", "Pending Approval": "info" }[s] || ""); };
  E.rankChip = function (r) { return r ? '<span class="rank-chip"><i style="background:' + esc(r.color || "#3b82f6") + '"></i>' + esc(r.name) + "</span>" : '<span class="muted">–</span>'; };
  E.initials = function (n) { return String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase(); };
  E.avatar = function (m, cls) { return m && m.avatar ? '<img class="av ' + (cls || "") + '" alt="" src="' + BASE + "/files/" + esc(m.avatar) + '">' : '<span class="av ' + (cls || "") + '" aria-hidden="true">' + esc(E.initials(m && m.fullName)) + "</span>"; };
  E.empty = function (title, text, action) { return '<div class="empty"><b>' + esc(title) + "</b>" + esc(text || "") + (action ? '<div style="margin-top:12px">' + action + "</div>" : "") + "</div>"; };
  E.loading = function () { return '<div class="card"><div class="skel" style="width:40%"></div><div class="skel"></div><div class="skel" style="width:80%"></div></div>'; };
  E.errorBox = function (d) { return '<div class="msg bad">' + esc((d && d.message) || "Something went wrong.") + "</div>"; };
  E.table = function (heads, rows, emptyHtml, attrs) {
    if (!rows.length) return '<div class="card">' + (emptyHtml || E.empty("Nothing here yet")) + "</div>";
    return '<div class="tbl-wrap"><table class="tbl"><thead><tr>' + heads.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r, i) { return "<tr" + (attrs ? attrs(i) : "") + ">" + r.map(function (c) { return "<td>" + (c == null ? "" : c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
  };
  E.opts = function (list, sel) { return list.map(function (o) { var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (String(v) === String(sel) ? " selected" : "") + ">" + esc(t) + "</option>"; }).join(""); };
  E.formData = function (form) { var o = {}; new FormData(form).forEach(function (v, k) { o[k] = typeof v === "string" ? v.trim() : v; }); return o; };
  E.busy = function (btn, on) { if (!btn) return; if (on) { btn.dataset.t = btn.textContent; btn.disabled = true; btn.textContent = "Working…"; } else { btn.disabled = false; if (btn.dataset.t) btn.textContent = btn.dataset.t; } };

  // dialogs: E.dialog({title, body, ok, wide, danger}) → a promise of the form element (or null when cancelled)
  E.dialog = function (o) {
    var m = $("#modal");
    m.innerHTML = '<div class="dialog' + (o.wide ? " wide" : "") + '" role="dialog" aria-modal="true" aria-labelledby="dlgT"><form novalidate><header><h2 id="dlgT">' + esc(o.title) + '</h2><button type="button" class="icon-btn" data-x aria-label="Close">✕</button></header><div class="body">' + o.body + '<div class="msg bad" data-err hidden style="margin-top:12px"></div></div><footer>' +
      (o.noCancel ? "" : '<button type="button" class="btn ghost" data-x>' + esc(o.cancel || "Cancel") + "</button>") + (o.ok === false ? "" : '<button class="btn ' + (o.danger ? "bad" : "pri") + '" type="submit">' + esc(o.ok || "Save") + "</button>") + "</footer></form></div>";
    m.hidden = false;
    var f = $("form", m), first = $("input:not([type=hidden]),select,textarea", f);
    setTimeout(function () { (first || $("button[type=submit]", f) || $("[data-x]", f)).focus(); }, 30);
    return new Promise(function (resolve) {
      var close = function (v) { m.hidden = true; m.innerHTML = ""; document.removeEventListener("keydown", key); resolve(v); };
      var key = function (e) { if (e.key === "Escape") close(null); };
      document.addEventListener("keydown", key);
      $$("[data-x]", m).forEach(function (b) { b.onclick = function () { close(null); }; });
      f.onsubmit = function (e) {
        e.preventDefault();
        if (!o.submit) return close(f);
        var btn = $("button[type=submit]", f); E.busy(btn, true);
        Promise.resolve(o.submit(f)).then(function (r) {
          E.busy(btn, false);
          if (r && r.error) { var er = $("[data-err]", f); er.textContent = r.error; er.hidden = false; return; }
          close(r === undefined ? f : r);
        });
      };
      if (o.onOpen) o.onOpen(f);
    });
  };
  E.confirm = function (title, text, ok, danger) { return E.dialog({ title: title, body: "<p style='margin:0'>" + esc(text) + "</p>", ok: ok || "OK", danger: danger }).then(function (f) { return !!f; }); };
  // send a form's values; on failure the dialog shows the message and stays open
  E.send = function (method, path, body) { return E.api(method, path, body).then(function (d) { return d.success ? d : { error: d.message || "Couldn't save." }; }); };

  /* ---------- icons (simple outline set) ---------- */
  var I = E.icons = {
    home: "M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z",
    users: "M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 19v-1a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75",
    shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
    rank: "M12 2l3 6 6 .9-4.5 4.3 1 6.3L12 16.6 6.5 19.5l1-6.3L3 8.9 9 8z",
    key: "M15 7a4 4 0 11-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0115 7z",
    log: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
    gear: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z",
    lock: "M6 11h12v10H6zM8 11V7a4 4 0 118 0v4",
    menu: "M4 6h16M4 12h16M4 18h16",
    search: "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3",
    clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2",
    book: "M4 19.5A2.5 2.5 0 016.5 17H20V3H6.5A2.5 2.5 0 004 5.5zM20 17v4H6.5",
    cap: "M22 10L12 5 2 10l10 5 10-5zM6 12v5c3 2 9 2 12 0v-5",
    bell: "M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0",
    megaphone: "M3 11v2a1 1 0 001 1h3l5 4V6L7 10H4a1 1 0 00-1 1zM16 8a5 5 0 010 8",
    cal: "M3 6h18v15H3zM16 3v4M8 3v4M3 10h18",
    file: "M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9zM14 3v6h6",
    chart: "M3 3v18h18M7 15l4-4 3 3 5-6",
    truck: "M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z",
    link: "M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7",
    user: "M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z",
    briefcase: "M3 7h18v13H3zM8 7V4h8v3",
  };
  E.icon = function (n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (I[n] || I.file) + '"/></svg>'; };

  /* ---------- router ---------- */
  // E.page(/regex/, render(params) → html | Promise<html>, { title, perm(s) (any of), public, crumbs })
  E.page = function (re, view, o) { E.pages.push({ re: re, view: view, o: o || {} }); };
  // nav: { group, href, label, icon, show() }
  E.navItem = function (n) { E.nav.push(n); };
  // a module switched off in the control centre: its pages are hidden (the server refuses its API too)
  E.modOff = function (path) {
    var mp = E.modulePages || {}, mods = E.modules || {};
    return Object.keys(mp).filter(function (k) { return mods[k] === false && mp[k].some(function (p) { return path === p || path.indexOf(p + "/") === 0; }); })[0] || null;
  };
  E.go = function (path, replace) { if (replace) history.replaceState({}, "", path); else history.pushState({}, "", path); route(); };
  var cleanup = [];
  E.onLeave = function (fn) { cleanup.push(fn); };
  document.addEventListener("click", function (e) {
    var a = e.target.closest("a[data-link],a[href^='/ems']");
    if (a && !a.target && !e.ctrlKey && !e.metaKey && !e.shiftKey && a.origin === location.origin && !a.hasAttribute("download") && !/^\/ems\/api\//.test(a.getAttribute("href"))) { /* API links (Discord sign-in, files) leave the page */ e.preventDefault(); E.go(a.getAttribute("href")); return; }
    var tr = e.target.closest("tr[data-href]");
    if (tr && !e.target.closest("a,button,input,select")) E.go(tr.dataset.href);
  });
  window.addEventListener("popstate", function () { route(); });
  E.params = function () { return new URLSearchParams(location.search); };

  function find(path) {
    for (var i = 0; i < E.pages.length; i++) { var m = path.match(E.pages[i].re); if (m) return { p: E.pages[i], m: m }; }
    return null;
  }
  function route() {
    cleanup.forEach(function (fn) { try { fn(); } catch (e) {} }); cleanup = [];
    var path = location.pathname.replace(/\/+$/, "") || "/ems";
    // /ems is the public PHMC website (ems/site.js); with that module switched off it goes where it used to
    if (path === "/ems" && (!E.pages.some(function (p) { return p.re.test("/ems"); }) || (E.modules && E.modules.website === false))) return E.go(E.me ? E.landing() : "/ems/login", true);
    var hit = find(path);
    if (!hit) return shell("Not found", '<div class="card">' + E.empty("Page not found", "That EMS page doesn't exist.", '<a class="btn" href="/ems/dashboard">Go to the dashboard</a>') + "</div>");
    var o = hit.p.o;
    if (!o.public && !E.me) return E.go("/ems/login?next=" + encodeURIComponent(location.pathname + location.search), true);
    if (!o.public && E.me && E.me.must2fa && path !== "/ems/profile/security") return E.go("/ems/profile/security", true); // their position needs two-factor sign-in first
    if (o.public && o.signedOutOnly && E.me) return E.go(E.landing(), true);
    var perms = o.perms || (o.perm ? [o.perm] : null);
    if (perms && !E.canAny.apply(null, perms)) return shell(o.title || "No access", '<div class="card">' + E.empty("You don't have access to this page", "Ask command staff if you think you should.") + "</div>", o);
    if (!o.public && E.modOff(path)) return shell(o.title || "Switched off", '<div class="card">' + E.empty("This module is switched off", "Its records are kept. " + (E.can("sys.modules") ? "You can switch it on in the control centre." : "Ask a Director if you need it."), E.can("sys.modules") ? '<a class="btn pri" href="/ems/admin/control">Control centre</a>' : "") + "</div>", o);
    var out = hit.p.view.apply(null, hit.m.slice(1));
    var draw = function (html) {
      if (o.public) { $("#app").className = ""; $("#app").innerHTML = html; } else shell(o.title, html, o);
      document.title = o.site ? (o.title && o.title.indexOf((E.hospital && E.hospital.name) || "\u0000") < 0 ? o.title + " · " : "") + ((E.hospital && E.hospital.name) || "Pillbox Hill Medical Centre") : (o.title ? o.title + " · " : "") + ((E.hospital && E.hospital.short) || "EMS") + " EMS Command";
      if (o.after) o.after(); E.ready.forEach(function (fn) { fn(path); });
    };
    if (out && out.then) { if (!o.public) shell(o.title, E.loading(), o); out.then(draw); } else draw(out);
  }
  E.route = route;
  // where a member lands after signing in, by what they can do (each page checks permissions on the server too)
  E.landing = function () {
    if (!E.me) return "/ems/login";
    if (E.me.isDirector) return "/ems/admin/control";
    if (E.can("personnel.edit") && E.can("duty.view")) return "/ems/command";
    if (E.can("dispatch.manage") && !E.modOff("/ems/dispatch")) return "/ems/dispatch";
    return "/ems/dashboard";
  };

  /* ---------- the shell ---------- */
  function brandHtml() {
    var h = E.hospital || {}, logo = h.logos && (h.logos.emsLogo || h.logos.hospitalLogo);
    return '<div class="brand">' + (logo ? '<img alt="" src="' + BASE + "/files/" + esc(logo) + '">' : '<span class="logo">' + esc((h.short || "EMS").slice(0, 4)) + "</span>") +
      "<div><b>" + esc(h.short || "EMS") + " EMS COMMAND</b><small>" + esc(h.name || "") + "</small></div></div>";
  }
  E.brandHtml = brandHtml;
  function navHtml(active) {
    var groups = [], by = {};
    E.nav.forEach(function (n) { if (n.show && !n.show()) return; if (E.modOff(n.href)) return; if (!by[n.group]) { by[n.group] = []; groups.push(n.group); } by[n.group].push(n); });
    var ORDER = ["", "Duty", "Department", "Training", "HR", "Communication", "Operations", "Administration"];
    groups.sort(function (a, b) { var x = ORDER.indexOf(a), y = ORDER.indexOf(b); return (x < 0 ? 50 : x) - (y < 0 ? 50 : y); });
    return groups.map(function (g) {
      return (g ? '<div class="grp">' + esc(g) + "</div>" : "") + by[g].map(function (n) {
        var on = active === n.href || (n.href !== "/ems/dashboard" && active.indexOf(n.href + "/") === 0);
        return '<a href="' + n.href + '" class="' + (on ? "on" : "") + '"' + (on ? ' aria-current="page"' : "") + " title=\"" + esc(n.label) + "\">" + E.icon(n.icon) + "<span>" + esc(n.label) + "</span></a>";
      }).join("");
    }).join("");
  }
  function shell(title, html, o) {
    o = o || {};
    var app = $("#app"), path = location.pathname;
    if (!$(".shell", app)) {
      app.className = "";
      app.innerHTML = '<div class="shell' + (localStorage.getItem("emsSide") === "1" ? " collapsed" : "") + '"><aside class="side" aria-label="EMS Command"><div data-brand></div><nav class="nav" data-nav></nav><div class="side-foot">Student-built tool for a GTA RP / FiveM department. Not a real medical service.</div></aside>' +
        '<div class="col"><header class="top"><button class="icon-btn mobile-only" data-open aria-label="Open the menu">' + E.icon("menu") + '</button><button class="icon-btn desk-only" data-collapse aria-label="Collapse the menu">' + E.icon("menu") + '</button><div class="crumbs" data-crumbs></div><div data-topright class="row"></div></header><main id="main" tabindex="-1"></main></div></div>';
      $("[data-collapse]", app).onclick = function () { var s = $(".shell"); s.classList.toggle("collapsed"); localStorage.setItem("emsSide", s.classList.contains("collapsed") ? "1" : "0"); };
      $("[data-open]", app).onclick = function () { $(".shell").classList.add("open"); var sc = document.createElement("div"); sc.className = "scrim"; sc.onclick = function () { $(".shell").classList.remove("open"); sc.remove(); }; document.body.appendChild(sc); };
      topRight();
    }
    $(".shell").classList.remove("open"); var sc = $(".scrim"); if (sc) sc.remove();
    $("[data-brand]").innerHTML = brandHtml();
    $("[data-nav]").innerHTML = navHtml(path);
    $("[data-crumbs]").innerHTML = (o.crumbs || []).map(function (c) { return '<a href="' + c[0] + '">' + esc(c[1]) + "</a> / "; }).join("") + "<b>" + esc(title || "") + "</b>";
    $("#main").innerHTML = html;
    window.scrollTo(0, 0);
  }
  E.shell = shell;
  E.topItems = []; // later phases add buttons (notifications …) here: function → html, with E.ready hooks to wire them
  function topRight() {
    var me = E.me, box = $("[data-topright]");
    box.innerHTML = (E.can("personnel.view") ? '<div class="search desk-only">' + E.icon("search") + '<input class="in" type="search" placeholder="Search members" aria-label="Search members" data-search><div class="results" data-results hidden></div></div>' : "") +
      E.topItems.map(function (f) { return f(); }).join("") +
      '<button class="me-btn" data-me aria-haspopup="menu" aria-expanded="false">' + E.avatar(me) + "<span>" + esc(me.fullName.split(" ")[0]) + "</span></button>";
    var menu = null;
    $("[data-me]").onclick = function (e) {
      e.stopPropagation();
      if (menu) { menu.remove(); menu = null; return; }
      menu = document.createElement("div"); menu.className = "menu"; menu.setAttribute("role", "menu");
      menu.innerHTML = '<div class="who"><b>' + esc(me.fullName) + "</b><small>" + esc(me.emsId) + " · " + esc(me.rank ? me.rank.name : "") + (me.isDirector ? " · Director access" : "") + '</small></div><a href="/ems/profile" role="menuitem">My profile</a><a href="/ems/profile/security" role="menuitem">Password and sessions</a><button data-logout role="menuitem">Sign out</button>';
      document.body.appendChild(menu);
      $("[data-logout]", menu).onclick = function () { E.api("POST", "/auth/logout").then(function () { E.me = null; location.href = "/ems/login"; }); };
      setTimeout(function () { document.addEventListener("click", function off() { if (menu) menu.remove(); menu = null; document.removeEventListener("click", off); }); }, 0);
    };
    var s = $("[data-search]");
    if (s) {
      var t = 0, res = $("[data-results]");
      s.oninput = function () {
        clearTimeout(t); var q = s.value.trim();
        if (q.length < 2) { res.hidden = true; return; }
        t = setTimeout(function () {
          E.api("GET", "/members?q=" + encodeURIComponent(q)).then(function (d) {
            var items = (d.items || []).slice(0, 8);
            res.innerHTML = items.length ? items.map(function (m) { return '<a href="/ems/roster/' + m.id + '">' + esc(m.fullName) + ' <span class="muted small">' + esc(m.emsId) + " · " + esc(m.rank ? m.rank.name : "") + "</span></a>"; }).join("") : '<div class="muted small" style="padding:8px">No one found.</div>';
            res.hidden = false;
          });
        }, 220);
      };
      s.onblur = function () { setTimeout(function () { res.hidden = true; }, 200); };
    }
  }
  E.topRight = function () { if ($("[data-topright]")) topRight(); };

  // colours from the hospital's branding
  E.applyBranding = function () {
    var h = E.hospital; if (!h) return;
    var st = document.documentElement.style;
    st.setProperty("--pri", h.colors.primary); st.setProperty("--sec", h.colors.secondary); st.setProperty("--acc", h.colors.accent);
    if (h.logos && h.logos.favicon) $("#emsIcon").href = BASE + "/files/" + h.logos.favicon;
  };
  E.loadMe = function () {
    return E.api("GET", "/auth/me", undefined, { quiet: true }).then(function (d) {
      if (d.success) { E.me = d.me; E.csrf = d.csrf; E.hospital = d.hospital; E.modules = d.modules || {}; E.modulePages = d.modulePages || {}; }
      else E.me = null;
      return d;
    });
  };
  E.start = function () {
    Promise.all([E.loadMe(), E.me ? null : E.api("GET", "/settings/public", undefined, { quiet: true })]).then(function (r) {
      if (!E.hospital && r[1] && r[1].success) E.hospital = r[1].hospital;
      E.applyBranding();
      route();
    });
  };
})();
