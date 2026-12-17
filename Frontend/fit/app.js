// Hiicrow Fitness: one page for every /fitness/... address (netlify.toml sends them all to fitness.html).
// Talks to /api/fitness (Backend/routes/fitness). Its sign-in is separate from the college portal's.
(function () {
  "use strict";
  var API = function () { return window.API_BASE || ""; };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var main = $("#main");
  var tok = localStorage.getItem("fitToken");
  var ME = null, COUNTS = {}, EMAIL_ON = false;

  /* ---------------- server ---------------- */
  function api(method, path, body, opts) {
    opts = opts || {};
    var h = {};
    if (tok) h.Authorization = "Bearer " + tok;
    var init = { method: method, headers: h };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) { h["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
    return fetch(API() + "/fitness" + path, init).then(function (r) {
      return r.json().catch(function () { return { success: false, message: "The server sent an unexpected reply." }; }).then(function (d) {
        d.status = r.status;
        if (r.status === 401 && d.signin && tok && !opts.keep) { setToken(null); ME = null; }
        return d;
      });
    }, function () { return { success: false, status: 0, message: "Can't reach the server. Check your connection, or wait a moment while it wakes up." }; });
  }
  function setToken(t) { tok = t; if (t) localStorage.setItem("fitToken", t); else localStorage.removeItem("fitToken"); }

  /* ---------------- bits ---------------- */
  var I = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    explore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>',
    rec: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/></svg>',
    route: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/></svg>',
    people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  };
  var COLORS = ["#ff5b14", "#2d7ff9", "#14a37f", "#a24bd8", "#e0465e", "#d49a00", "#1aa0b8"];
  function avatar(u, cls) {
    cls = "av" + (cls ? " " + cls : "");
    if (u && u.avatar) return '<img class="' + cls + '" src="' + esc(API() + "/fitness/media/" + u.avatar) + '" alt="" loading="lazy">';
    var n = (u && (u.name || u.username)) || "?", ini = n.split(/[\s._]+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase();
    var h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
    return '<span class="' + cls + '" style="background:' + COLORS[h % COLORS.length] + '" aria-hidden="true">' + esc(ini || "?") + "</span>";
  }
  var nameOf = function (u) { return u.name || "@" + u.username; };
  var lockIf = function (u) { return u.isPrivate ? '<span class="lock" title="Private account" aria-label="Private account"></span>' : ""; };
  function ago(d) {
    var s = (Date.now() - new Date(d)) / 1000;
    if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago";
    if (s < 7 * 86400) return Math.floor(s / 86400) + " d ago";
    return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  var toastT;
  function toast(m) { var t = $(".toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("on"); }, 3200); }
  function msg(box, text, kind) { box.innerHTML = text ? '<div class="msg ' + (kind || "bad") + '">' + esc(text) + "</div>" : ""; }
  function busy(btn, on, label) { if (!btn) return; if (on) { btn.dataset.l = btn.textContent; btn.textContent = label || "Working…"; btn.disabled = true; } else { btn.textContent = btn.dataset.l || btn.textContent; btn.disabled = false; } }
  function empty(icon, title, text, action) { return '<div class="empty"><div class="glyph">' + I[icon] + "</div><h3>" + esc(title) + '</h3><p class="small">' + esc(text) + "</p>" + (action || "") + "</div>"; }
  function setTitle(t) { document.title = (t ? t + " · " : "") + "Hiicrow Fitness"; }
  function shareLink(url, title) {
    if (navigator.share) return navigator.share({ title: title, url: url }).catch(function () {});
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast("Link copied"); }, function () { prompt("Copy this link", url); });
  }
  function personRow(u, right) {
    return '<div class="person">' + avatar(u) + '<div class="who"><a href="/fitness/profile/' + esc(u.username) + '" data-link>' + esc(nameOf(u)) + "</a>" + lockIf(u) + "<div>@" + esc(u.username) + (u.city ? " · " + esc(u.city) : "") + "</div></div>" + (right || "") + "</div>";
  }
  function followBtn(u) {
    if (u.self || (ME && u.username === ME.username)) return "";
    var s = u.following;
    return '<button class="btn sm ' + (s ? "" : "o") + '" data-follow="' + esc(u.username) + '" data-state="' + (s || "") + '">' + (s === "accepted" ? "Following" : s === "pending" ? "Requested" : "Follow") + "</button>";
  }
  // follow buttons anywhere on the page
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-follow]"); if (!b) return;
    if (!ME) return go("/fitness/login?next=" + encodeURIComponent(location.pathname));
    var u = b.dataset.follow, st = b.dataset.state;
    if (st === "accepted" && !confirm("Stop following @" + u + "?")) return;
    b.disabled = true;
    api(st ? "DELETE" : "POST", "/users/" + encodeURIComponent(u) + "/follow").then(function (d) {
      b.disabled = false;
      if (!d.success) return toast(d.message);
      var s = d.following; b.dataset.state = s || ""; b.textContent = s === "accepted" ? "Following" : s === "pending" ? "Requested" : "Follow"; b.classList.toggle("o", !s);
      if (s === "pending") toast("Request sent. They'll see it in their notifications.");
      if (b.dataset.reload) render();
    });
  });

  function captchaBox() {
    return '<label class="f"><span>Type the letters in the picture</span><div class="captcha"><div class="pic" aria-label="Picture of letters to type"></div><button type="button" class="btn sm ghost" data-newcap>New picture</button></div><input class="in" name="captchaAnswer" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="10" required style="margin-top:8px"><input type="hidden" name="captchaToken"></label>';
  }
  function loadCaptcha(form) {
    var pic = $(".pic", form); pic.innerHTML = '<span class="faint small">Loading…</span>';
    fetch(API() + "/auth/captcha").then(function (r) { return r.json(); }).then(function (d) {
      if (!d.success) { pic.innerHTML = '<span class="small">' + esc(d.message || "Couldn't load the picture.") + "</span>"; return; }
      pic.innerHTML = d.svg; form.captchaToken.value = d.token; form.captchaAnswer.value = "";
    }, function () { pic.innerHTML = '<span class="small">Can\'t reach the server.</span>'; });
  }
  function wireCaptcha(form) { loadCaptcha(form); $("[data-newcap]", form).onclick = function () { loadCaptcha(form); }; }

  /* ---------------- frame ---------------- */
  var NAV = [["/fitness/dashboard", "Dashboard", "home"], ["/fitness/explore", "Explore", "explore"], ["/fitness/record", "Record", "rec"], ["/fitness/challenges", "Challenges", "trophy"], ["/fitness/activities", "My activities", "route"]];
  function chrome() {
    var path = location.pathname.replace(/\/+$/, "") || "/fitness";
    var cur = function (p) { return path === p || path.indexOf(p + "/") === 0 ? ' aria-current="page"' : ""; };
    $(".nav").innerHTML = ME ? NAV.map(function (n) { return '<a href="' + n[0] + '" data-link' + cur(n[0]) + ">" + n[1] + "</a>"; }).join("") : "";
    var theme = document.documentElement.dataset.theme;
    $(".right").innerHTML = '<button class="icon-btn" data-theme-btn aria-label="Switch to ' + (theme === "dark" ? "light" : "dark") + ' mode">' + (theme === "dark" ? I.sun : I.moon) + "</button>" +
      (ME ? '<a class="icon-btn" href="/fitness/notifications" data-link aria-label="Notifications' + (COUNTS.unread ? ", " + COUNTS.unread + " unread" : "") + '">' + I.bell + (COUNTS.unread ? '<span class="dot">' + (COUNTS.unread > 99 ? "99+" : COUNTS.unread) + "</span>" : "") + "</a>" +
        '<button class="me-btn" data-me-btn aria-haspopup="menu" aria-expanded="false" aria-label="Your account menu">' + avatar(ME, "s") + "</button>"
        : '<a class="btn sm ghost" href="/fitness/login" data-link>Sign in</a><a class="btn sm o" href="/fitness/join" data-link>Join free</a>');
    $(".tabs").innerHTML = ME ? [["/fitness/dashboard", "Home", "home"], ["/fitness/explore", "Explore", "explore"], ["/fitness/record", "Record", "rec"], ["/fitness/challenges", "Challenges", "trophy"], ["/fitness/profile/" + ME.username, "You", "user"]].map(function (n) {
      return '<a href="' + n[0] + '" data-link' + cur(n[0]) + (n[2] === "rec" ? ' class="rec"' : "") + ">" + (n[2] === "rec" ? '<span class="r">' + I.rec + "</span>" : I[n[2]]) + "<span>" + n[1] + "</span></a>";
    }).join("") : "";
  }
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-theme-btn]")) {
      var t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = t; localStorage.setItem("fitTheme", t); chrome(); return;
    }
    var mb = e.target.closest("[data-me-btn]"), open = $(".menu");
    if (open && !e.target.closest(".menu")) { open.remove(); $$("[data-me-btn]").forEach(function (b) { b.setAttribute("aria-expanded", "false"); }); if (mb) return; }
    if (mb) {
      mb.setAttribute("aria-expanded", "true");
      var m = document.createElement("div"); m.className = "menu"; m.setAttribute("role", "menu");
      m.innerHTML = '<div style="padding:8px 12px 6px"><b>' + esc(nameOf(ME)) + '</b><div class="faint small">@' + esc(ME.username) + "</div></div><hr>" +
        '<a role="menuitem" href="/fitness/profile/' + esc(ME.username) + '" data-link>My profile</a><a role="menuitem" href="/fitness/activities" data-link>My activities</a><a role="menuitem" href="/fitness/clubs" data-link>Clubs</a><a role="menuitem" href="/fitness/heatmap" data-link>Heatmap</a><a role="menuitem" href="/fitness/year" data-link>Year in Sport</a><a role="menuitem" href="/fitness/training" data-link>Training plan</a><a role="menuitem" href="/fitness/goals" data-link>Goals</a><a role="menuitem" href="/fitness/gear" data-link>Gear</a><a role="menuitem" href="/fitness/settings" data-link>Settings</a><hr><button role="menuitem" data-signout>Sign out</button>';
      document.body.appendChild(m); var f = $("a,button", m); if (f) f.focus();
    }
    if (e.target.closest("[data-signout]")) { setToken(null); ME = null; COUNTS = {}; $(".menu") && $(".menu").remove(); toast("Signed out"); go("/fitness"); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $(".menu")) { $(".menu").remove(); var b = $("[data-me-btn]"); if (b) { b.setAttribute("aria-expanded", "false"); b.focus(); } } });

  /* ---------------- routing ---------------- */
  function go(url, replace) { history[replace ? "replaceState" : "pushState"](null, "", url); render(); }
  document.addEventListener("click", function (e) {
    var a = e.target.closest("a[data-link]");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault(); if ($(".menu")) $(".menu").remove();
    go(a.getAttribute("href"));
  });
  addEventListener("popstate", render);

  var ROUTES = [
    [/^\/fitness$/, home],
    [/^\/fitness\/login$/, login],
    [/^\/fitness\/join$/, join],
    [/^\/fitness\/forgot$/, forgot],
    [/^\/fitness\/reset$/, reset],
    [/^\/fitness\/verify$/, verify],
    [/^\/fitness\/dashboard$/, dashboard, 1],
    [/^\/fitness\/explore$/, explore],
    [/^\/fitness\/notifications$/, notifications, 1],
    [/^\/fitness\/profile\/([a-z0-9_.]{1,40})$/i, profile],
    [/^\/fitness\/settings$/, settings, 1],
    [/^\/fitness\/challenges$/, soon("Challenges", "Monthly distance goals, streaks and badges, set by the site admins.", 6)],
    [/^\/fitness\/leaderboard$/, soon("Leaderboards", "Segments made from real routes, with weekly, monthly and all-time rankings.", 6)],
    [/^\/fitness\/admin$/, adminLink],
  ];
  var renderN = 0, LEAVE = [];
  // other scripts (fit/maps.js) add their pages here
  window.Fit = {
    api: api, esc: esc, $: $, $$: $$, go: go, toast: toast, msg: msg, busy: busy, empty: empty, setTitle: setTitle, avatar: avatar, nameOf: nameOf, person: function (u, right) { return personRow(u, right); },
    then: function (v, fn) { then(v, fn); }, params: function () { return params(); }, icons: I, shareLink: shareLink, me: function () { return ME; }, counts: function () { return COUNTS; },
    page: function (re, view, signed) { ROUTES.unshift([re, view, signed ? 1 : 0]); },
    onLeave: function (fn) { LEAVE.push(fn); }, // run when the page changes (stop maps, timers)
    token: function () { return tok; }, shrink: function (f, max) { return shrink(f, max); },
  };
  function render() {
    while (LEAVE.length) { try { LEAVE.pop()(); } catch (e) { /* ignore */ } }
    var n = ++renderN, path = location.pathname.replace(/\/+$/, "") || "/fitness";
    if (path === "/fitness.html") path = "/fitness";
    var hit = null, m;
    for (var i = 0; i < ROUTES.length; i++) if ((m = ROUTES[i][0].exec(path))) { hit = ROUTES[i]; break; }
    if ($(".menu")) $(".menu").remove();
    chrome();
    if (!hit) { setTitle("Not found"); main.innerHTML = '<div class="view card">' + empty("explore", "That page doesn't exist", "The address may be mistyped, or the page was removed.", '<a class="btn o" href="/fitness" data-link>Go to Hiicrow Fitness</a>') + "</div>"; return; }
    if (hit[2] && !ME) return go("/fitness/login?next=" + encodeURIComponent(path + location.search), true);
    main.innerHTML = '<div class="view"><div class="skel" style="width:40%"></div><div class="skel"></div><div class="skel" style="width:70%"></div></div>';
    scrollTo(0, 0);
    Promise.resolve(hit[1].apply(null, m.slice(1))).then(function (html) {
      if (n !== renderN || html === undefined) return;
      main.innerHTML = '<div class="view">' + html + "</div>";
      if (hit[1].after) hit[1].after.apply(null, m.slice(1));
      if (hit[1]._after) { var f = hit[1]._after; hit[1]._after = null; f(); }
    });
  }
  var then = function (view, fn) { view._after = fn; };
  var params = function () { return new URLSearchParams(location.search); };
  var nextUrl = function () { var n = params().get("next") || ""; return /^\/fitness(\/[\w.\/-]*)?(\?[\w=&%.-]*)?$/.test(n) ? n : "/fitness/dashboard"; };

  /* ---------------- views ---------------- */
  function home() {
    if (ME) { go("/fitness/dashboard", true); return; }
    setTitle("");
    return '<section class="hero"><div><span class="tag o">Free · on hiicrow.site</span><h1 style="margin-top:14px">Every run.<br>Every ride.<br><em>Every climb.</em></h1>' +
      '<p class="lead">Record with your phone\'s GPS, see your progress week by week, and train with friends. No app to install, no subscription.</p>' +
      '<div class="row wrap" style="margin-top:22px"><a class="btn o" href="/fitness/join" data-link>Join Hiicrow Fitness</a><a class="btn ghost" href="/fitness/login" data-link>I have an account</a></div>' +
      (localStorage.getItem("token") ? '<p class="small muted" style="margin-top:14px">Signed in to the GEHU portal? <button class="btn sm" data-portal>Continue with my portal account</button></p>' : "") + "</div>" +
      '<div class="pulse" aria-hidden="true"><svg viewBox="0 0 400 220" preserveAspectRatio="none"><path class="grid" d="M0 55H400M0 110H400M0 165H400M80 0V220M160 0V220M240 0V220M320 0V220"/><path class="trace" d="M20 180 C60 170 70 120 110 125 S150 170 185 140 210 60 250 70 290 150 320 120 350 40 380 50"/></svg></div></section>' +
      '<div class="feat">' + [["bolt", "Record for real", "Live GPS tracking in your browser, with distance, pace, speed and climb. Swims and gym sessions by hand.", "Ready"],
        ["people", "Train together", "Follow friends and see their activities in your feed. Kudos, comments and photos. Private accounts and blocking built in.", "Ready"],
        ["trophy", "See your progress", "Weekly and monthly stats and personal records from your GPS recordings. Segments, leaderboards and challenges are next.", "Ready"]].map(function (f) {
        return '<div class="card flat"><h3>' + I[f[0]].replace("<svg", '<svg width="18" height="18" style="color:var(--o)"') + " " + f[1] + ' <span class="tag" style="margin-left:auto">' + f[3] + '</span></h3><p class="muted small" style="margin:0">' + f[2] + "</p></div>";
      }).join("") + "</div>";
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-portal]"); if (!b) return;
    busy(b, true, "Signing in…");
    api("POST", "/auth/portal", { portalToken: localStorage.getItem("token") }).then(function (d) {
      busy(b, false);
      if (!d.success) return toast(d.message);
      setToken(d.token); ME = d.me; refreshCounts(); toast("Welcome, " + nameOf(ME) + "!"); go(nextUrl(), true);
    });
  });

  function login() {
    if (ME) { go(nextUrl(), true); return; }
    setTitle("Sign in");
    then(login, function () {
      var f = $("#loginF");
      f.onsubmit = function (e) {
        e.preventDefault(); var b = $("button[type=submit]", f); busy(b, true, "Signing in…");
        api("POST", "/auth/login", { login: f.login.value, password: f.password.value }).then(function (d) {
          busy(b, false);
          if (!d.success) { msg($(".m", f), d.message); f.password.select(); return; }
          setToken(d.token); ME = d.me; refreshCounts(); go(nextUrl(), true);
        });
      };
      f.login.focus();
    });
    return '<div class="auth card" style="margin:20px auto"><h1>Sign in</h1><p class="muted">Welcome back.</p><form id="loginF" novalidate><div class="m"></div>' +
      '<label class="f"><span>Username or email</span><input class="in" name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>' +
      '<label class="f"><span>Password</span><input class="in" type="password" name="password" autocomplete="current-password" required></label>' +
      '<button class="btn o block" type="submit">Sign in</button></form>' +
      '<div class="spread small" style="margin-top:14px"><a href="/fitness/forgot" data-link>Forgot password?</a><a href="/fitness/join' + (location.search ? esc(location.search) : "") + '" data-link>Create an account</a></div>' +
      '<div class="sep"></div><button class="btn block" data-portal-or-login>Continue with my GEHU portal account</button><p class="hint">For GEHU students and staff. Your Campus ID stays private.</p></div>';
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-portal-or-login]"); if (!b) return;
    if (!localStorage.getItem("token")) { toast("Sign in to the GEHU portal first; you'll come back here after."); setTimeout(function () { location.href = "/login.html"; }, 1200); return; }
    b.setAttribute("data-portal", ""); b.click(); b.removeAttribute("data-portal");
  });

  function join() {
    if (ME) { go(nextUrl(), true); return; }
    setTitle("Join");
    then(join, function () {
      var f = $("#joinF"); wireCaptcha(f);
      f.onsubmit = function (e) {
        e.preventDefault(); var b = $("button[type=submit]", f); busy(b, true, "Creating your account…");
        api("POST", "/auth/register", { name: f.name.value, username: f.username.value.trim(), email: f.email.value.trim(), password: f.password.value, primarySport: f.sport.value, agree: f.agree.checked, captchaToken: f.captchaToken.value, captchaAnswer: f.captchaAnswer.value }).then(function (d) {
          busy(b, false);
          if (!d.success) { msg($(".m", f), d.message); loadCaptcha(f); $(".m", f).scrollIntoView({ block: "nearest" }); return; }
          setToken(d.token); ME = d.me; refreshCounts(); toast("Welcome to Hiicrow Fitness!"); go("/fitness/dashboard", true);
        });
      };
    });
    return '<div class="auth card" style="margin:20px auto"><h1>Join Hiicrow Fitness</h1><p class="muted">Free. It takes a minute.</p><form id="joinF" novalidate><div class="m"></div>' +
      '<label class="f"><span>Your name</span><input class="in" name="name" maxlength="60" autocomplete="name"></label>' +
      '<label class="f"><span>Username</span><input class="in" name="username" maxlength="30" autocomplete="username" autocapitalize="none" spellcheck="false" required pattern="[a-zA-Z0-9_.]{3,30}"><div class="hint">3–30 letters, numbers, dots or underscores. People find you by it.</div></label>' +
      '<label class="f"><span>Email</span><input class="in" type="email" name="email" maxlength="254" autocomplete="email" required><div class="hint">Only for signing in and resetting your password. Never shown to others.</div></label>' +
      '<label class="f"><span>Password</span><input class="in" type="password" name="password" minlength="8" autocomplete="new-password" required><div class="hint">At least 8 characters, with letters and a number.</div></label>' +
      '<label class="f"><span>Your main sport</span><select class="in" name="sport">' + ["Run", "Ride", "Walk", "Hike", "Trek", "Swim", "Gym", "Other"].map(function (s) { return "<option>" + s + "</option>"; }).join("") + "</select></label>" +
      captchaBox() +
      '<label class="check"><input type="checkbox" name="agree"><span class="small">I\'ll be respectful, post only my own activities, and I understand this is a student-built site, not an official GEHU service.</span></label>' +
      '<button class="btn o block" type="submit">Create account</button></form>' +
      '<p class="small muted" style="margin-top:14px;text-align:center">Already a member? <a href="/fitness/login" data-link>Sign in</a></p></div>';
  }

  function forgot() {
    setTitle("Forgot password");
    then(forgot, function () {
      var f = $("#fgF"); wireCaptcha(f);
      f.onsubmit = function (e) {
        e.preventDefault(); var b = $("button[type=submit]", f); busy(b, true, "Sending…");
        api("POST", "/auth/forgot", { email: f.email.value.trim(), captchaToken: f.captchaToken.value, captchaAnswer: f.captchaAnswer.value }).then(function (d) {
          busy(b, false); msg($(".m", f), d.message, d.success ? "good" : "bad"); if (!d.success) loadCaptcha(f);
        });
      };
    });
    return '<div class="auth card" style="margin:20px auto"><h1>Forgot your password?</h1><p class="muted">We\'ll email you a link to set a new one.</p><form id="fgF" novalidate><div class="m"></div>' +
      '<label class="f"><span>Email of your account</span><input class="in" type="email" name="email" autocomplete="email" required></label>' + captchaBox() +
      '<button class="btn o block" type="submit">Send the link</button></form><p class="small muted" style="margin-top:14px">Signed up with a GEHU portal account? You don\'t need a password: use <a href="/fitness/login" data-link>Continue with my GEHU portal account</a>.</p></div>';
  }

  function reset() {
    setTitle("New password");
    var raw = location.hash.slice(1);
    if (raw) { sessionStorage.setItem("fitReset", raw); history.replaceState(null, "", location.pathname); }
    raw = sessionStorage.getItem("fitReset");
    if (!raw) return '<div class="auth card" style="margin:20px auto">' + empty("bolt", "This link is incomplete", "Open the link from the email again, or ask for a new one.", '<a class="btn o" href="/fitness/forgot" data-link>Ask for a new link</a>') + "</div>";
    then(reset, function () {
      var f = $("#rsF");
      f.onsubmit = function (e) {
        e.preventDefault();
        if (f.password.value !== f.again.value) return msg($(".m", f), "The two passwords don't match.");
        var b = $("button[type=submit]", f); busy(b, true, "Saving…");
        api("POST", "/auth/reset", { token: raw, password: f.password.value }).then(function (d) {
          busy(b, false);
          if (!d.success) return msg($(".m", f), d.message);
          sessionStorage.removeItem("fitReset"); setToken(d.token); ME = d.me; refreshCounts(); toast("Password changed. You're signed in."); go("/fitness/dashboard");
        });
      };
    });
    return '<div class="auth card" style="margin:20px auto"><h1>Set a new password</h1><form id="rsF" novalidate><div class="m"></div>' +
      '<label class="f"><span>New password</span><input class="in" type="password" name="password" autocomplete="new-password" minlength="8" required></label>' +
      '<label class="f"><span>Type it again</span><input class="in" type="password" name="again" autocomplete="new-password" required></label>' +
      '<button class="btn o block" type="submit">Save password</button></form></div>';
  }

  function verify() {
    setTitle("Confirm email");
    var raw = location.hash.slice(1); history.replaceState(null, "", location.pathname);
    if (!raw) return '<div class="auth card" style="margin:20px auto">' + empty("bolt", "This link is incomplete", "Open the link from the email again.", "") + "</div>";
    return api("POST", "/auth/verify", { token: raw }).then(function (d) {
      if (d.success && ME) ME.emailVerified = true;
      return '<div class="auth card" style="margin:20px auto">' + empty("bolt", d.success ? "Email confirmed" : "That didn't work", d.message, '<a class="btn o" href="' + (ME ? "/fitness/dashboard" : "/fitness/login") + '" data-link>Continue</a>') + "</div>";
    });
  }

  function dashboard() {
    setTitle("Dashboard");
    return Promise.all([api("GET", "/me"), api("GET", "/me/requests")]).then(function (r) {
      var d = r[0], rq = r[1];
      if (!d.success) return '<div class="msg bad">' + esc(d.message) + "</div>";
      ME = d.me; COUNTS = d.counts; chrome();
      var hello = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 17 ? "Good afternoon" : "Good evening";
      var left = '<div class="grid side-l"><aside class="card prof" style="padding:0"><div class="cover" style="height:84px"></div><div class="body" style="margin-top:-36px;padding-bottom:16px">' + avatar(ME, "l") +
        '<h2 style="margin:10px 0 0"><a href="/fitness/profile/' + esc(ME.username) + '" data-link style="text-decoration:none">' + esc(nameOf(ME)) + "</a>" + lockIf(ME) + '</h2><div class="faint small">@' + esc(ME.username) + "</div>" +
        '<div class="stats"><a href="/fitness/profile/' + esc(ME.username) + '?tab=following" data-link><b>' + d.counts.following + '</b><span>Following</span></a><a href="/fitness/profile/' + esc(ME.username) + '?tab=followers" data-link><b>' + d.counts.followers + '</b><span>Followers</span></a><a href="/fitness/activities" data-link><b>' + (d.counts.activities || 0) + '</b><span>Activities</span></a></div>' +
        '<div data-week class="week-mini"></div></div></aside><div data-plan-today></div><div data-goals-mini></div></div>';
      var center = '<section class="grid"><div><span class="faint small" style="font-weight:700">' + hello.toUpperCase() + '</span><h1 style="margin-top:4px">' + esc((ME.name || ME.username).split(" ")[0]) + "</h1></div>" +
        (rq.success && rq.items.length ? '<div class="card"><h2>Follow requests <span class="tag o">' + rq.items.length + "</span></h2>" + rq.items.slice(0, 4).map(function (x) { return personRow(x.user, '<div class="row"><button class="btn sm o" data-req="' + x.id + '" data-act="accept">Accept</button><button class="btn sm" data-req="' + x.id + '" data-act="decline">Decline</button></div>'); }).join("") + (rq.items.length > 4 ? '<a class="small" href="/fitness/notifications" data-link>See all</a>' : "") + "</div>" : "") +
        (ME.email && !ME.emailVerified && d.email ? '<div class="card flat spread"><div><b>Confirm your email</b><div class="small muted">So you can reset your password if you forget it.</div></div><button class="btn sm" data-sendverify>Send link</button></div>' : "") +
        '<div data-feed><div class="card"><div class="skel"></div><div class="skel"></div></div></div></section>';
      var right = '<aside class="grid side-r"><div class="card"><h2>Find people</h2><form data-findform><input class="in" name="q" placeholder="Search by name or @username" aria-label="Search people" minlength="2"></form><div data-found></div></div>' +
        '<div class="card flat"><h3>Invite friends</h3><p class="small muted">Training is better together.</p><button class="btn sm block" data-invite>Share Hiicrow Fitness</button></div></aside>';
      then(dashboard, function () { if (window.Fit.feed) { window.Fit.feed($("[data-feed]")); window.Fit.week($("[data-week]"), ME.username); } if (window.Fit.dashPlan) window.Fit.dashPlan(); });
      return '<div class="cols3">' + left + center + right + "</div>";
    });
  }
  document.addEventListener("submit", function (e) {
    var f = e.target.closest("[data-findform]"); if (!f) return;
    e.preventDefault(); var out = f.parentNode.querySelector("[data-found]"), q = f.q.value.trim();
    if (q.length < 2) return msg(out, "Type at least 2 letters.", "info");
    out.innerHTML = '<div class="skel"></div>';
    api("GET", "/users/search?q=" + encodeURIComponent(q)).then(function (d) {
      if (!d.success) return msg(out, d.message);
      out.innerHTML = d.items.length ? d.items.map(function (u) { return personRow(u, followBtn(u)); }).join("") : '<p class="small muted">No one found for “' + esc(q) + "”.</p>";
    });
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-req]");
    if (b) { b.disabled = true; api("POST", "/me/requests/" + b.dataset.req + "/" + b.dataset.act).then(function (d) { if (!d.success) { b.disabled = false; return toast(d.message); } toast(b.dataset.act === "accept" ? "Accepted" : "Declined"); refreshCounts(); render(); }); return; }
    if (e.target.closest("[data-invite]")) shareLink(location.origin + "/fitness", "Join me on Hiicrow Fitness");
    var v = e.target.closest("[data-sendverify]");
    if (v) { busy(v, true, "Sending…"); api("POST", "/auth/verify/send").then(function (d) { busy(v, false); toast(d.message); }); }
  });

  function explore() {
    setTitle("Explore");
    var q = params().get("q") || "";
    then(explore, function () { var f = $("[data-findform]"); f.q.value = q; if (q.length >= 2) f.requestSubmit(); else f.q.focus(); });
    return '<h1>Explore</h1><div class="tabbar" role="tablist"><button role="tab" aria-selected="true">People</button></div>' +
      '<div class="cols"><div class="card"><form data-findform><input class="in" name="q" placeholder="Search by name or @username" aria-label="Search people" minlength="2"></form><div data-found style="margin-top:8px"></div></div>' +
      '<div class="card flat"><h3>Routes and segments</h3><p class="small muted">Find public routes that start near you, or plan your own on the map.</p><a class="btn sm" href="/fitness/routes?tab=near" data-link>Routes near me</a> <a class="btn sm ghost" href="/fitness/routes" data-link>Plan a route</a></div></div>';
  }

  var NOTE = { follow: "started following you", follow_request: "asked to follow you", follow_accepted: "accepted your follow request", like: "gave you kudos", comment: "commented on your activity", challenge: "", record: "", activity: "posted an activity", announcement: "", gear: "", goal: "" };
  function notifications() {
    setTitle("Notifications");
    return Promise.all([api("GET", "/notifications"), api("GET", "/me/requests")]).then(function (r) {
      var d = r[0], rq = r[1];
      if (!d.success) return '<div class="msg bad">' + esc(d.message) + "</div>";
      then(notifications, function () {
        if (d.unread) api("POST", "/notifications/read").then(function (x) { if (x.success) { COUNTS.unread = x.unread; chrome(); } });
      });
      var reqs = rq.success && rq.items.length ? '<div class="card" style="margin-bottom:18px"><h2>Follow requests</h2>' + rq.items.map(function (x) { return personRow(x.user, '<div class="row"><button class="btn sm o" data-req="' + x.id + '" data-act="accept">Accept</button><button class="btn sm" data-req="' + x.id + '" data-act="decline">Decline</button></div>'); }).join("") + "</div>" : "";
      var list = d.items.length ? d.items.map(function (n) {
        var who = n.actor ? '<a href="/fitness/profile/' + esc(n.actor.username) + '" data-link><b>' + esc(nameOf(n.actor)) + "</b></a> " : "";
        var text = esc(n.text || NOTE[n.type] || "");
        if (n.ref && ["like", "comment", "record", "announcement"].indexOf(n.type) >= 0) text = '<a href="/fitness/activity/' + esc(n.ref) + '" data-link>' + text + "</a>";
        else if (n.ref && (n.type === "club" || n.type === "event")) text = '<a href="/fitness/' + n.type + "/" + esc(n.ref) + '" data-link>' + text + "</a>";
        else if (n.type === "gear" || n.type === "goal") text = '<a href="/fitness/' + (n.type === "gear" ? "gear" : "goals") + '" data-link>' + text + "</a>";
        return '<div class="notif' + (n.read ? "" : " unread") + '">' + (n.actor ? avatar(n.actor) : '<span class="av" style="background:var(--o)">' + (n.type === "record" || n.type === "goal" ? I.trophy : I.bolt) + "</span>") + '<div class="t">' + who + text + '<time datetime="' + esc(n.at) + '">' + esc(ago(n.at)) + "</time></div></div>";
      }).join("") : empty("bell", "Nothing yet", "Follows, kudos, comments and challenge news will show up here.");
      return '<div style="max-width:720px;margin:0 auto"><h1>Notifications</h1>' + reqs + '<div class="card">' + list + "</div></div>";
    });
  }

  function profile(username) {
    username = username.toLowerCase();
    var tab = params().get("tab") || "activities";
    return api("GET", "/users/" + encodeURIComponent(username)).then(function (d) {
      if (!d.success) { setTitle("Not found"); return '<div class="card">' + empty("user", d.status === 404 ? "No one has that username" : "Couldn't open this profile", d.message, '<a class="btn" href="/fitness/explore" data-link>Find people</a>') + "</div>"; }
      var u = d.user, rel = d.relation, self = rel.self;
      setTitle(nameOf(u));
      var action = self ? '<a class="btn" href="/fitness/settings" data-link>Edit profile</a>'
        : rel.blockedByYou ? '<button class="btn" data-unblock="' + esc(u.username) + '">Unblock</button>'
        : followBtn({ username: u.username, following: rel.following }).replace("data-follow", 'data-reload="1" data-follow');
      var more = '<button class="btn ghost sm" data-share-profile="' + esc(u.username) + '">Share</button>' + (self || !ME ? "" : '<button class="btn ghost sm" data-more="' + esc(u.username) + '" data-follows-you="' + (rel.followsYou ? 1 : 0) + '" data-blocked="' + (rel.blockedByYou ? 1 : 0) + '" aria-haspopup="menu">More</button>');
      var head = '<div class="card prof"><div class="cover"></div><div class="body"><div class="spread" style="align-items:flex-end">' + avatar(u, "xl") + '<div class="row wrap" style="justify-content:flex-end">' + more + action + "</div></div>" +
        "<h1>" + esc(nameOf(u)) + lockIf(u) + '</h1><div class="faint">@' + esc(u.username) + (u.city ? " · " + esc(u.city) : "") + (rel.followsYou ? ' · <span class="tag">Follows you</span>' : "") + "</div>" +
        (u.bio ? '<p style="margin:10px 0 0;max-width:640px;white-space:pre-line">' + esc(u.bio) + "</p>" : "") +
        '<div class="stats" style="max-width:420px;text-align:left"><a href="?tab=following" data-link><b>' + d.counts.following + '</b><span>Following</span></a><a href="?tab=followers" data-link><b>' + d.counts.followers + '</b><span>Followers</span></a><div><b>' + (d.counts.activities || 0) + '</b><span>Activities</span></div></div></div></div>';
      var tabs = '<div class="tabbar" role="tablist" style="margin-top:18px">' + [["activities", "Activities"], ["stats", "Stats"], ["followers", "Followers"], ["following", "Following"]].map(function (t) { return '<button role="tab" aria-selected="' + (tab === t[0]) + '" data-ptab="' + t[0] + '">' + t[1] + "</button>"; }).join("") + "</div>";
      var body;
      if (!d.canSeeInside) body = '<div class="card">' + empty("user", "This account is private", rel.following === "pending" ? "Your request is waiting for an answer." : "Follow this account to see their activities, followers and who they follow.", "") + "</div>";
      else if (tab === "activities" && self) { body = '<div class="card" data-recent><div class="skel"></div><div class="skel"></div></div>'; then(profile, function () { if (window.Fit.recent) window.Fit.recent($("[data-recent]"), 20); }); }
      else if (tab === "activities") { body = '<div data-ulist><div class="card"><div class="skel"></div><div class="skel"></div></div></div>'; then(profile, function () { if (window.Fit.userActs) window.Fit.userActs($("[data-ulist]"), u.username); }); }
      else if (tab === "stats") { body = '<div data-stats><div class="card"><div class="skel"></div><div class="skel"></div></div></div>'; then(profile, function () { if (window.Fit.stats) window.Fit.stats($("[data-stats]"), u.username, self); }); }
      else { body = '<div class="card" data-plist><div class="skel"></div><div class="skel"></div></div>'; then(profile, function () { loadList(u.username, tab); }); }
      return '<div style="max-width:900px;margin:0 auto">' + head + tabs + body + "</div>";
    });
  }
  function loadList(username, which) {
    var box = $("[data-plist]");
    api("GET", "/users/" + encodeURIComponent(username) + "/" + which).then(function (d) {
      if (!box) return;
      if (!d.success) return msg(box, d.message);
      box.innerHTML = d.items.length ? d.items.map(function (u) { return personRow(u, followBtn(u)); }).join("") : empty("people", which === "followers" ? "No followers yet" : "Not following anyone yet", "", "");
    });
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-ptab]");
    if (t) { var p = params(); p.set("tab", t.dataset.ptab); go(location.pathname + "?" + p.toString(), true); return; }
    var s = e.target.closest("[data-share-profile]");
    if (s) { shareLink(location.origin + "/fitness/profile/" + s.dataset.shareProfile, "@" + s.dataset.shareProfile + " on Hiicrow Fitness"); return; }
    var ub = e.target.closest("[data-unblock]");
    if (ub) { api("DELETE", "/users/" + encodeURIComponent(ub.dataset.unblock) + "/block").then(function (d) { toast(d.message); render(); }); return; }
    var mo = e.target.closest("[data-more]");
    if (mo) {
      var u = mo.dataset.more, m = document.createElement("div"); m.className = "menu"; m.setAttribute("role", "menu");
      var r = mo.getBoundingClientRect(); m.style.top = (r.bottom + scrollY + 6) + "px"; m.style.right = Math.max(12, innerWidth - r.right) + "px"; m.style.position = "absolute";
      m.innerHTML = (mo.dataset.followsYou === "1" ? '<button role="menuitem" data-rmfollower="' + esc(u) + '">Remove follower</button>' : "") +
        (mo.dataset.blocked === "1" ? "" : '<button role="menuitem" data-block="' + esc(u) + '">Block @' + esc(u) + "</button>") + '<button role="menuitem" data-report="' + esc(u) + '">Report @' + esc(u) + "</button>";
      setTimeout(function () { document.body.appendChild(m); $("button", m).focus(); });
      return;
    }
    var bl = e.target.closest("[data-block]");
    if (bl) { $(".menu") && $(".menu").remove(); if (!confirm("Block @" + bl.dataset.block + "? You'll stop following each other, and they won't be able to find you or see your profile.")) return; api("POST", "/users/" + encodeURIComponent(bl.dataset.block) + "/block").then(function (d) { toast(d.message); render(); }); return; }
    var rf = e.target.closest("[data-rmfollower]");
    if (rf) { $(".menu") && $(".menu").remove(); if (!confirm("Remove @" + rf.dataset.rmfollower + " from your followers? They won't be told.")) return; api("DELETE", "/users/" + encodeURIComponent(rf.dataset.rmfollower) + "/follower").then(function (d) { toast(d.success ? "Removed" : d.message); render(); }); return; }
    var rp = e.target.closest("[data-report]");
    if (rp) { $(".menu") && $(".menu").remove(); report(rp.dataset.report); }
  });
  function report(username) {
    var dlg = document.createElement("dialog");
    dlg.innerHTML = '<form method="dialog" id="rpF"><h2>Report @' + esc(username) + '</h2><p class="small muted">The site admins will look at it. They won\'t tell this person who reported them.</p><div class="m"></div>' +
      '<label class="f"><span>Reason</span><select class="in" name="reason" required><option value="">Choose…</option><option value="spam">Spam</option><option value="harassment">Harassment or bullying</option><option value="inappropriate">Inappropriate content</option><option value="fake">Fake activities</option><option value="impersonation">Pretending to be someone</option><option value="other">Something else</option></select></label>' +
      '<label class="f"><span>Anything else? (optional)</span><textarea class="in" name="details" maxlength="1000"></textarea></label><div class="row" style="justify-content:flex-end"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="send">Send report</button></div></form>';
    document.body.appendChild(dlg); dlg.showModal();
    var f = $("#rpF", dlg);
    f.addEventListener("submit", function (e) {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      if (!f.reason.value) return msg($(".m", f), "Pick a reason.");
      api("POST", "/reports", { type: "user", username: username, reason: f.reason.value, details: f.details.value }).then(function (d) { if (!d.success) return msg($(".m", f), d.message); dlg.close(); toast(d.message); });
    });
    dlg.addEventListener("close", function () { dlg.remove(); });
  }

  /* ---------------- settings ---------------- */
  function settings() {
    setTitle("Settings");
    var tab = params().get("tab") || "profile";
    return api("GET", "/me").then(function (d) {
      if (!d.success) return '<div class="msg bad">' + esc(d.message) + "</div>";
      ME = d.me; EMAIL_ON = d.email;
      var T = [["profile", "Profile"], ["fitness", "Fitness details"], ["privacy", "Privacy"], ["safety", "Safety"], ["account", "Account"], ["data", "Your data"], ["blocked", "Blocked people"], ["delete", "Delete account"]];
      var EC = ME.emergency || { name: "", phone: "", relation: "", email: "" };
      var bodies = {
        profile: '<form id="sP"><div class="m"></div><div class="row" style="margin-bottom:18px">' + avatar(ME, "l") + '<div class="row wrap"><label class="btn sm">Change picture<input type="file" accept="image/jpeg,image/png,image/webp" hidden data-pic></label>' + (ME.avatar ? '<button type="button" class="btn sm ghost" data-rmpic>Remove</button>' : "") + "</div></div>" +
          '<div class="two"><label class="f"><span>Name</span><input class="in" name="name" maxlength="60" value="' + esc(ME.name) + '"></label><label class="f"><span>Username</span><input class="in" name="username" maxlength="30" value="' + esc(ME.username) + '" autocapitalize="none" spellcheck="false"></label></div>' +
          '<label class="f"><span>Bio</span><textarea class="in" name="bio" maxlength="300">' + esc(ME.bio) + "</textarea></label>" +
          '<div class="two"><label class="f"><span>City</span><input class="in" name="city" maxlength="60" value="' + esc(ME.city) + '"></label><label class="f"><span>Main sport</span><select class="in" name="primarySport">' + ["Run", "Ride", "Walk", "Hike", "Trek", "Swim", "Gym", "Other"].map(function (s) { return "<option" + (s === ME.primarySport ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select></label></div>" +
          '<button class="btn o">Save profile</button></form>',
        fitness: '<form id="sF"><div class="m"></div><p class="small muted">Optional. Only you see these. Birth year and max heart rate set your heart-rate zones; FTP sets your power zones.</p><div class="two">' +
          '<label class="f"><span>Birth year</span><input class="in" name="birthYear" type="number" min="1900" max="' + (new Date().getFullYear() - 10) + '" value="' + esc(ME.birthYear || "") + '"></label>' +
          '<label class="f"><span>Height (cm)</span><input class="in" name="heightCm" type="number" min="50" max="260" step="0.1" value="' + esc(ME.heightCm || "") + '"></label>' +
          '<label class="f"><span>Weight (kg)</span><input class="in" name="weightKg" type="number" min="20" max="400" step="0.1" value="' + esc(ME.weightKg || "") + '"></label></div>' +
          '<div class="two"><label class="f"><span>Max heart rate (bpm)</span><input class="in" name="maxHr" type="number" min="100" max="230" value="' + esc(ME.maxHr || "") + '"><div class="hint">The highest you\'ve really seen. Empty: estimated as 220 − age.</div></label>' +
          '<label class="f"><span>FTP (watts)</span><input class="in" name="ftp" type="number" min="30" max="700" value="' + esc(ME.ftp || "") + '"><div class="hint">The power you can hold for about an hour, from a test or your bike computer.</div></label></div><button class="btn o">Save</button></form>',
        privacy: '<form id="sV"><div class="m"></div>' +
          '<label class="switch"><span><b>Private account</b><div class="small muted">People must ask to follow you, and only followers see your activities.</div></span><input type="checkbox" name="isPrivate"' + (ME.isPrivate ? " checked" : "") + "></label>" +
          '<label class="switch"><span><b>Hide the start and end of my routes</b><div class="small muted">The first and last 200 m are left off maps others see, so your home stays private.</div></span><input type="checkbox" name="hideEnds"' + (ME.settings.hideEnds ? " checked" : "") + "></label>" +
          '<label class="switch"><span><b>Show my totals and records on my profile</b></span><input type="checkbox" name="showStats"' + (ME.settings.showStats ? " checked" : "") + "></label>" +
          '<label class="switch"><span><b>Share my heart rate and power</b><div class="small muted">From imported watch and bike files. Off: only you see heart rate, power and cadence.</div></span><input type="checkbox" name="shareSensors"' + (ME.settings.shareSensors ? " checked" : "") + "></label>" +
          '<label class="f" style="margin-top:12px"><span>Who sees new activities</span><select class="in" name="defaultVisibility">' + [["public", "Everyone"], ["followers", "Followers"], ["private", "Only me"]].map(function (o) { return '<option value="' + o[0] + '"' + (ME.settings.defaultVisibility === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + '</select><div class="hint">You can change it for each activity.</div></label><button class="btn o">Save privacy</button></form>',
        account: '<form id="sE"><div class="m"></div><h3>Email</h3><label class="f"><span>Email address</span><input class="in" type="email" name="email" value="' + esc(ME.email) + '" autocomplete="email"><div class="hint">' + (ME.email ? (ME.emailVerified ? "Confirmed." : "Not confirmed yet." + (EMAIL_ON ? ' <button type="button" class="btn sm ghost" data-sendverify>Send link</button>' : " (Email isn't set up on this site yet.)")) : "None yet.") + '</div></label><button class="btn">Save email</button></form>' +
          '<div class="sep"></div><form id="sW"><div class="m"></div><h3>' + (ME.hasPassword ? "Change password" : "Add a password") + "</h3>" + (ME.hasPassword ? '<label class="f"><span>Current password</span><input class="in" type="password" name="current" autocomplete="current-password"></label>' : '<p class="small muted">You sign in with your GEHU portal account. A password lets you sign in with your username too.</p>') +
          '<label class="f"><span>New password</span><input class="in" type="password" name="password" autocomplete="new-password" minlength="8"></label><button class="btn">' + (ME.hasPassword ? "Change password" : "Add password") + "</button></form>" +
          (ME.linked ? '<div class="sep"></div><p class="small muted">Linked to your GEHU portal account. Your Campus ID is never shown here.</p>' : ""),
        safety: '<form id="sS"><div class="m"></div><h3 style="margin-top:0">Emergency contact</h3><p class="small muted">Only you see this. While recording, the Record page has buttons to call them or 112, and you can email them your live location link.</p>' +
          '<div class="two"><label class="f"><span>Name</span><input class="in" name="ecName" maxlength="60" value="' + esc(EC.name) + '" autocomplete="off"></label><label class="f"><span>Relation (optional)</span><input class="in" name="ecRel" maxlength="30" value="' + esc(EC.relation) + '" placeholder="Mother, friend…"></label></div>' +
          '<div class="two"><label class="f"><span>Phone</span><input class="in" name="ecPhone" type="tel" maxlength="20" value="' + esc(EC.phone) + '" placeholder="+91 98765 43210" autocomplete="off"></label><label class="f"><span>Email (optional)</span><input class="in" name="ecEmail" type="email" maxlength="254" value="' + esc(EC.email) + '" autocomplete="off"><div class="hint">For sending your live location link.</div></label></div>' +
          '<div class="row"><button class="btn o">Save contact</button>' + (ME.emergency ? '<button class="btn ghost" type="button" data-ecclear>Remove</button>' : "") + "</div></form>" +
          '<div class="card flat small muted" style="margin-top:16px"><b>Live location</b><br>Start it from the Record page. It makes a private link that shows where you are until the time you pick (at most 12 hours), until you stop it, or until you save or discard the recording. Anyone with the link can see it, so only send it to people you trust. When it ends, your positions are wiped at once.</div>',
        data: '<div><h3 style="margin-top:0">Download your data</h3><p class="small muted">One zip file with your profile, every activity (with GPS points, as JSON and as GPX files), the files you imported, your photos, routes, gear, goals, training plans, comments, kudos you gave, who you follow and your notifications. Other people appear only by username.</p>' +
          '<div class="m" data-expmsg></div><button class="btn o" data-export>Download my data</button></div>',
        blocked: '<div data-blocks><div class="skel"></div></div>',
        delete: '<form id="sD"><div class="m"></div><p>This deletes your profile, follows, notifications' + " and everything you've recorded. It can't be undone.</p>" + (ME.hasPassword ? '<label class="f"><span>Your password</span><input class="in" type="password" name="password" autocomplete="current-password"></label>' : '<label class="f"><span>Type your username (' + esc(ME.username) + ') to confirm</span><input class="in" name="confirm" autocapitalize="none"></label>') + '<button class="btn danger">Delete my account</button></form>',
      };
      if (!bodies[tab]) tab = "profile";
      then(settings, function () { wireSettings(tab); });
      return '<h1>Settings</h1><div class="tabbar" role="tablist">' + T.map(function (t) { return '<button role="tab" aria-selected="' + (t[0] === tab) + '" data-stab="' + t[0] + '">' + t[1] + "</button>"; }).join("") + '</div><div class="card" style="max-width:720px">' + bodies[tab] + "</div>";
    });
  }
  document.addEventListener("click", function (e) { var t = e.target.closest("[data-stab]"); if (t) go("/fitness/settings?tab=" + t.dataset.stab, true); });
  function save(form, body, done) {
    var b = $("button:not([type=button])", form); busy(b, true, "Saving…");
    return api("PUT", "/me", body).then(function (d) { busy(b, false); msg($(".m", form), d.message, d.success ? "good" : "bad"); if (d.success) { ME = d.me; chrome(); if (done) done(d); } });
  }
  function wireSettings(tab) {
    var f;
    if (tab === "profile") {
      f = $("#sP");
      f.onsubmit = function (e) { e.preventDefault(); save(f, { name: f.name.value, username: f.username.value.trim(), bio: f.bio.value, city: f.city.value, primarySport: f.primarySport.value }); };
      $("[data-pic]").onchange = function (e) {
        var file = e.target.files[0]; if (!file) return;
        msg($(".m", f), "Uploading…", "info");
        shrink(file, 512).then(function (blob) {
          var fd = new FormData(); fd.append("picture", blob, "avatar.jpg");
          return api("POST", "/me/avatar", fd);
        }).then(function (d) { if (!d.success) return msg($(".m", f), d.message); ME = d.me; toast("Picture updated"); render(); }, function () { msg($(".m", f), "That picture couldn't be read. Try a JPG or PNG."); });
      };
      var rm = $("[data-rmpic]"); if (rm) rm.onclick = function () { api("DELETE", "/me/avatar").then(function (d) { if (d.success) { ME = d.me; render(); } else toast(d.message); }); };
    }
    if (tab === "fitness") { f = $("#sF"); f.onsubmit = function (e) { e.preventDefault(); save(f, { birthYear: f.birthYear.value, heightCm: f.heightCm.value, weightKg: f.weightKg.value, maxHr: f.maxHr.value, ftp: f.ftp.value }); }; }
    if (tab === "privacy") { f = $("#sV"); f.onsubmit = function (e) { e.preventDefault(); save(f, { isPrivate: f.isPrivate.checked, settings: { hideEnds: f.hideEnds.checked, showStats: f.showStats.checked, shareSensors: f.shareSensors.checked, defaultVisibility: f.defaultVisibility.value } }); }; }
    if (tab === "safety") {
      f = $("#sS");
      f.onsubmit = function (e) { e.preventDefault(); save(f, { emergency: { name: f.ecName.value, phone: f.ecPhone.value, relation: f.ecRel.value, email: f.ecEmail.value } }); };
      var cl = $("[data-ecclear]"); if (cl) cl.onclick = function () { save(f, { emergency: null }, function () { render(); }); };
    }
    if (tab === "data") {
      var xb = $("[data-export]");
      xb.onclick = function () {
        busy(xb, true, "Preparing…");
        fetch((window.API_BASE || "") + "/fitness/me/export", { headers: { Authorization: "Bearer " + tok } }).then(function (r) {
          if (!r.ok) return r.json().then(function (d) { msg($("[data-expmsg]"), d.message || "The download failed."); });
          var name = ((r.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/) || [])[1] || "hiicrow-fitness.zip";
          return r.blob().then(function (b) { var a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 10000); msg($("[data-expmsg]"), "Downloaded " + name + " (" + Math.max(1, Math.round(b.size / 1024)) + " KB).", "good"); });
        }, function () { msg($("[data-expmsg]"), "Can't reach the server."); }).then(function () { busy(xb, false); });
      };
    }
    if (tab === "account") {
      f = $("#sE"); f.onsubmit = function (e) { e.preventDefault(); save(f, { email: f.email.value.trim() }, function () { render(); }); };
      var w = $("#sW"); w.onsubmit = function (e) {
        e.preventDefault(); var b = $("button", w); busy(b, true, "Saving…");
        api("PUT", "/me/password", { current: w.current ? w.current.value : "", password: w.password.value }).then(function (d) { busy(b, false); msg($(".m", w), d.message, d.success ? "good" : "bad"); if (d.success) { setToken(d.token); ME = d.me; w.reset(); } });
      };
    }
    if (tab === "blocked") {
      api("GET", "/me/blocks").then(function (d) {
        var box = $("[data-blocks]"); if (!box) return;
        if (!d.success) return msg(box, d.message);
        box.innerHTML = d.items.length ? d.items.map(function (u) { return personRow(u, '<button class="btn sm" data-unblock="' + esc(u.username) + '">Unblock</button>'); }).join("") : '<p class="muted">You haven\'t blocked anyone.</p>';
      });
    }
    if (tab === "delete") {
      f = $("#sD"); f.onsubmit = function (e) {
        e.preventDefault();
        if (!confirm("Delete your Hiicrow Fitness account for good? This can't be undone.")) return;
        var b = $("button", f); busy(b, true, "Deleting…");
        api("DELETE", "/me", { password: f.password ? f.password.value : "", confirm: f.confirm ? f.confirm.value : "" }).then(function (d) {
          busy(b, false); if (!d.success) return msg($(".m", f), d.message);
          setToken(null); ME = null; COUNTS = {}; toast(d.message); go("/fitness");
        });
      };
    }
  }
  // shrink a picture in the browser before upload (a phone photo is often 5 MB; this makes it ~100 KB)
  function shrink(file, max) {
    return new Promise(function (ok, bad) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? ok(b) : bad(); }, "image/jpeg", 0.86);
      };
      img.onerror = function () { URL.revokeObjectURL(url); bad(); };
      img.src = url;
    });
  }

  // Fitness moderation lives in the college portal's admin dashboard (only the portal admin can use it)
  function adminLink() {
    setTitle("Admin");
    var isAdmin = localStorage.getItem("role") === "admin" && localStorage.getItem("token");
    return '<div class="card" style="max-width:640px;margin:20px auto">' + empty("people", "Hiicrow Fitness admin", "Reports, people, activities, routes and announcements are managed from the main admin dashboard, with the college portal's admin account. Fitness accounts can't open it.",
      isAdmin ? '<a class="btn o" href="/admin-dashboard.html#fitness">Open Fitness admin</a>' : '<a class="btn" href="/login.html">Admin sign-in</a>') + "</div>";
  }

  // parts of the plan that come in later steps: an honest page, not a pretend one
  function soon(title, text, phase) {
    return function () {
      setTitle(title);
      return '<div class="card" style="max-width:640px;margin:20px auto">' + empty("bolt", title, text, '<p class="small faint">Being built now (step ' + phase + ' of 8). Nothing here is pretend: it opens when it really works.</p><a class="btn" href="/fitness/dashboard" data-link>Back to the dashboard</a>') + "</div>";
    };
  }

  /* ---------------- start ---------------- */
  function refreshCounts() {
    if (!tok) return;
    api("GET", "/me", undefined, { keep: false }).then(function (d) { if (d.success) { ME = d.me; COUNTS = d.counts; EMAIL_ON = d.email; chrome(); } });
  }
  setInterval(function () { if (ME && document.visibilityState === "visible") refreshCounts(); }, 60e3);
  var boot = function () { (tok ? api("GET", "/me") : Promise.resolve({})).then(function (d) {
    if (d.success) { ME = d.me; COUNTS = d.counts; EMAIL_ON = d.email; }
    render();
  }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
