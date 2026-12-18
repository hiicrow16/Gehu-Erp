// HIICROW EMS Command: sign-in, first-run setup, password links, the member dashboard and "my profile".
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;

  function authCard(inner) {
    var h = E.hospital || {}, logo = h.logos && (h.logos.loginLogo || h.logos.emsLogo || h.logos.hospitalLogo);
    return '<div class="auth"><div class="auth-card"><div class="brand">' + (logo ? '<img alt="" src="/ems/api/v1/files/' + esc(logo) + '">' : '<span class="logo">' + esc((h.short || "EMS").slice(0, 4)) + "</span>") +
      "<div><b>" + esc(h.short || "EMS") + " EMS COMMAND</b><small>" + esc(h.name || "") + "</small></div></div>" + inner +
      '<p class="auth-foot">A student-built tool for a GTA RP / FiveM department on <a href="/">hiicrow.site</a>. Not a real medical service. Separate from the college portal: college accounts don\'t work here.</p></div></div>';
  }
  E.authCard = authCard;
  var nextUrl = function () { var n = E.params().get("next") || ""; return /^\/ems\/[a-z]/.test(n) && !/^\/ems\/(login|setup)/.test(n) ? n : E.landing(); };

  /* ---------- sign in ---------- */
  E.page(/^\/ems\/login$/, function () {
    return E.api("GET", "/setup/status", undefined, { quiet: true }).then(function (st) {
      var setup = st.success && st.needed ? '<div class="msg warn" style="margin-bottom:14px">No Director account exists yet. ' + (st.enabled ? '<a href="/ems/setup">Set up EMS Command</a>.' : "Set <code>EMS_SETUP_CODE</code> on the server to allow the first-run setup.") + "</div>" : "";
      return authCard(setup + '<form class="form" id="loginF" novalidate><label class="f"><span>Username</span><input class="in" name="username" autocomplete="username" autocapitalize="none" required></label>' +
        '<label class="f"><span>Password</span><input class="in" type="password" name="password" autocomplete="current-password" required></label><div class="msg bad" data-err hidden></div>' +
        '<button class="btn pri" style="justify-content:center">Sign in</button><p class="muted small" style="margin:0">Forgot your password? Ask command staff for a reset link.</p></form>');
    });
  }, { public: true, signedOutOnly: true, title: "Sign in", after: function () {
    var f = $("#loginF"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault(); var d = E.formData(f), err = $("[data-err]", f), btn = $("button", f);
      if (!d.username || !d.password) { err.textContent = "Enter your username and password."; err.hidden = false; return; }
      E.busy(btn, true);
      E.api("POST", "/auth/login", d, { quiet: true }).then(function (r) {
        if (!r.success) { E.busy(btn, false); err.textContent = r.message; err.hidden = false; f.password.value = ""; f.password.focus(); return; }
        if (r.twoFactor) return codeStep(f, r.ticket);
        E.loadMe().then(function () { E.applyBranding(); E.go(nextUrl(), true); });
      });
    };
  } });

  // second step of signing in: the 6-digit code from their app, or a recovery code
  function codeStep(f, ticket) {
    f.innerHTML = '<p>Enter the 6-digit code from your authenticator app.</p><label class="f"><span>Code</span><input class="in" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="11" autofocus></label><p class="muted small">Lost your phone? Enter one of your recovery codes instead.</p><div class="msg bad" data-err hidden></div><button class="btn pri" type="submit">Sign in</button>';
    var err = $("[data-err]", f), btn = $("button", f); f.code.focus();
    f.onsubmit = function (e) { e.preventDefault(); E.busy(btn, true);
      E.api("POST", "/auth/login/2fa", { ticket: ticket, code: f.code.value }, { quiet: true }).then(function (r) {
        if (!r.success) { E.busy(btn, false); err.textContent = r.message; err.hidden = false; f.code.value = ""; if (/again/.test(r.message)) setTimeout(function () { E.go("/ems/login", true); }, 1800); return; }
        if (r.recoveryLeft !== undefined) E.toast("Signed in with a recovery code. " + r.recoveryLeft + " left.");
        E.loadMe().then(function () { E.applyBranding(); E.go(nextUrl(), true); });
      }); };
  }

  /* ---------- first-run setup ---------- */
  E.page(/^\/ems\/setup$/, function () {
    return E.api("GET", "/setup/status", undefined, { quiet: true }).then(function (st) {
      if (!st.needed) return authCard('<div class="msg">EMS Command is already set up. <a href="/ems/login">Sign in</a>.</div>');
      if (!st.enabled) return authCard('<div class="msg warn">First-run setup is switched off. The site owner must set <code>EMS_SETUP_CODE</code> (12+ characters) in the server\'s environment, then come back here.</div>');
      return authCard('<h2>Set up the first Director</h2><p class="muted small">This works once. The setup code is in the server\'s environment (<code>EMS_SETUP_CODE</code>); a college admin account can\'t do this.</p>' +
        '<form class="form" id="setupF" novalidate><label class="f"><span>Setup code</span><input class="in" type="password" name="code" autocomplete="off" required></label>' +
        '<label class="f"><span>Your full name</span><input class="in" name="fullName" required></label><label class="f"><span>Username</span><input class="in" name="username" autocapitalize="none" autocomplete="username" required></label>' +
        '<label class="f"><span>Password</span><input class="in" type="password" name="password" autocomplete="new-password" required><div class="hint">10+ characters with a letter and a number.</div></label>' +
        '<div class="msg bad" data-err hidden></div><button class="btn pri" style="justify-content:center">Create the Director account</button></form>');
    });
  }, { public: true, signedOutOnly: true, title: "Setup", after: function () {
    var f = $("#setupF"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault(); var btn = $("button", f), err = $("[data-err]", f); E.busy(btn, true);
      E.api("POST", "/setup", E.formData(f), { quiet: true }).then(function (r) {
        if (!r.success) { E.busy(btn, false); err.textContent = r.message; err.hidden = false; return; }
        E.loadMe().then(function () { E.toast("Welcome, Director. Your department's 15 ranks are ready."); E.go("/ems/dashboard", true); });
      });
    };
  } });

  /* ---------- welcome / reset link ---------- */
  E.page(/^\/ems\/reset\/([A-Za-z0-9_-]{40,60})$/, function (token) {
    return E.api("GET", "/auth/reset/" + token, undefined, { quiet: true }).then(function (d) {
      if (!d.success) return authCard('<div class="msg bad">' + esc(d.message) + '</div><p style="text-align:center"><a href="/ems/login">Go to sign in</a></p>');
      return authCard("<h2>" + (d.purpose === "welcome" ? "Welcome, " + esc(d.fullName) : "Choose a new password") + '</h2><p class="muted small">Username: <b>' + esc(d.username) + "</b></p>" +
        '<form class="form" id="resetF" data-token="' + esc(token) + '" novalidate><input type="hidden" name="username" value="' + esc(d.username) + '" autocomplete="username">' +
        '<label class="f"><span>New password</span><input class="in" type="password" name="password" autocomplete="new-password" required><div class="hint">10+ characters with a letter and a number.</div></label>' +
        '<label class="f"><span>Type it again</span><input class="in" type="password" name="again" autocomplete="new-password" required></label><div class="msg bad" data-err hidden></div><button class="btn pri" style="justify-content:center">Save password</button></form>');
    });
  }, { public: true, title: "Password", after: function () {
    var f = $("#resetF"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault(); var d = E.formData(f), err = $("[data-err]", f), btn = $("button", f);
      if (d.password !== d.again) { err.textContent = "The two passwords don't match."; err.hidden = false; return; }
      E.busy(btn, true);
      E.api("POST", "/auth/reset", { token: f.dataset.token, password: d.password }, { quiet: true }).then(function (r) {
        if (!r.success) { E.busy(btn, false); err.textContent = r.message; err.hidden = false; return; }
        $("#app").innerHTML = authCard('<div class="msg good">' + esc(r.message) + '</div><p style="text-align:center"><a class="btn pri" href="/ems/login">Sign in</a></p>');
      });
    };
  } });

  /* ---------- dashboard (Phase 2 adds duty, Phase 5 announcements …) ---------- */
  E.dashboardCards = []; // later phases add: function → Promise<html> (shown in order)
  E.navItem({ group: "", href: "/ems/dashboard", label: "Dashboard", icon: "home" });
  E.page(/^\/ems\/dashboard$/, function () {
    var me = E.me;
    var head = '<div class="page-head"><div><h1>Welcome, ' + esc(me.fullName.split(" ")[0]) + '</h1><p class="sub">' + esc(E.hospital.name) + " · " + esc(E.hospital.department) + "</p></div></div>";
    var profile = '<div class="card"><div class="row" style="gap:14px">' + E.avatar(me, "lg") + '<div style="flex:1;min-width:0"><h2 style="margin:0">' + esc(me.fullName) + "</h2><div class=\"muted\">" + esc(me.emsId) + (me.callSign ? " · " + esc(me.callSign) : "") + "</div><div style=\"margin-top:6px\" class=\"row\">" + E.rankChip(me.rank) + E.statusBadge(me.status) + (me.isDirector ? E.badge("Director access", "info") : "") + "</div></div></div>" +
      '<dl class="facts" style="margin-top:14px"><dt>Division</dt><dd>' + esc(me.division || "–") + "</dd><dt>Hospital</dt><dd>" + esc(me.hospital || E.hospital.name) + "</dd><dt>Joined</dt><dd>" + E.fmt.date(me.joinedAt) + "</dd></dl></div>";
    return Promise.all(E.dashboardCards.map(function (f) { return Promise.resolve(f()).catch(function () { return ""; }); })).then(function (cards) {
      return head + '<div class="grid g2" style="align-items:start"><div class="stack">' + profile + "</div><div class=\"stack\">" + cards.filter(Boolean).join("") + "</div></div>";
    });
  }, { title: "Dashboard" });

  /* ---------- my profile, password and sessions ---------- */
  function profileTabs(on) { return '<div class="tabs"><a href="/ems/profile" class="' + (on === "p" ? "on" : "") + '">Profile</a><a href="/ems/profile/security" class="' + (on === "s" ? "on" : "") + '">Password and sessions</a></div>'; }
  E.page(/^\/ems\/profile$/, function () {
    var me = E.me;
    return '<div class="page-head"><h1>My profile</h1></div>' + profileTabs("p") + '<div class="card"><div class="row" style="gap:14px;margin-bottom:14px">' + E.avatar(me, "lg") + "<div><h2 style=\"margin:0\">" + esc(me.fullName) + "</h2><div class=\"muted\">@" + esc(me.username) + "</div><div data-profile-photo></div></div></div>" +
      '<dl class="facts"><dt>EMS ID</dt><dd class="mono">' + esc(me.emsId) + "</dd><dt>Rank</dt><dd>" + E.rankChip(me.rank) + "</dd><dt>Call sign</dt><dd>" + esc(me.callSign || "–") + "</dd><dt>Status</dt><dd>" + E.statusBadge(me.status) + "</dd><dt>Division</dt><dd>" + esc(me.division || "–") +
      "</dd><dt>Specialisations</dt><dd>" + (me.specialisations.length ? me.specialisations.map(function (s) { return E.badge(s, "plain"); }).join(" ") : "–") + "</dd><dt>Discord</dt><dd>" + esc(me.discordName || "Not linked") + "</dd><dt>Joined</dt><dd>" + E.fmt.date(me.joinedAt) + "</dd><dt>My permissions</dt><dd>" + (me.isDirector ? "Everything (Director)" : me.perms.length + " permissions") + "</dd></dl>" +
      '<p class="muted small" style="margin-bottom:0">Your details are kept by command staff. Ask them if something is wrong.</p></div>' + '<div data-mysecs></div>';
  }, { title: "My profile", after: function () {
    (E.profileAfter || []).forEach(function (f) { f(); });
    // the same cards as HR → My profile (game characters, public website profile, awards …)
    var me = { id: E.me.id, fullName: E.me.fullName }, box = $("[data-mysecs]");
    var mine = (E.memberSections || []).filter(function (s) { return !s.show || s.show(me); });
    Promise.all(mine.map(function (s) { return Promise.resolve(s.html(me)).catch(function () { return ""; }); })).then(function (parts) {
      if (!box || !document.body.contains(box)) return;
      box.innerHTML = parts.join(""); mine.forEach(function (s) { if (s.wire) s.wire(me); });
    });
  } });
  // two-factor card on the security page
  function codesHtml(list) { return '<div class="msg warn"><b>Save these recovery codes now.</b> Each works once if you lose your phone. They won\'t be shown again.</div><pre class="card mono" style="user-select:all">' + list.join("\n") + "</pre>"; }
  function tfa() {
    var box = $("#tfaBox"); if (!box) return;
    E.api("GET", "/auth/2fa").then(function (d) {
      if (!d.success) return;
      box.innerHTML = '<div class="card" style="margin-bottom:14px"><div class="spread"><h2 style="margin:0">Two-factor sign-in</h2>' + (d.enabled ? E.badge("On", "good") : d.required ? E.badge("Required", "bad") : E.badge("Off", "plain")) + "</div>" +
        (d.required && !d.enabled ? '<div class="msg warn">Your position has to use two-factor sign-in. Set it up to keep using EMS Command.</div>' : "") +
        (d.enabled ? '<p class="muted">On since ' + E.fmt.date(d.enabledAt) + ". " + d.recoveryLeft + ' recovery codes left.</p><div class="row"><button class="btn" data-tfa="codes">New recovery codes</button>' + (d.required ? "" : '<button class="btn danger" data-tfa="off">Turn off</button>') + "</div>"
          : '<p class="muted">After your password you also type a code from an app on your phone (Google Authenticator, Microsoft Authenticator, Authy, 1Password…). Someone with only your password can\'t sign in.</p><button class="btn pri" data-tfa="setup">Set it up</button>') + '<div id="tfaStep"></div></div>';
      var step = $("#tfaStep");
      $$("[data-tfa]").forEach(function (b) { b.onclick = function () { var k = b.dataset.tfa;
        if (k === "setup") step.innerHTML = '<form class="form" id="tfa1" style="margin-top:12px"><label class="f"><span>Your password</span><input class="in" type="password" name="password" autocomplete="current-password"></label><button class="btn pri">Next</button></form>';
        if (k === "codes") step.innerHTML = '<form class="form" id="tfaC" style="margin-top:12px"><label class="f"><span>A code from your app</span><input class="in" name="code" inputmode="numeric" maxlength="7"></label><p class="muted small">Your old recovery codes stop working.</p><button class="btn">Make new codes</button></form>';
        if (k === "off") step.innerHTML = '<form class="form" id="tfaO" style="margin-top:12px"><label class="f"><span>Your password</span><input class="in" type="password" name="password" autocomplete="current-password"></label><label class="f"><span>A code from your app (or a recovery code)</span><input class="in" name="code" maxlength="11"></label><button class="btn danger">Turn off</button></form>';
        var f1 = $("#tfa1"); if (f1) f1.onsubmit = function (e) { e.preventDefault(); E.api("POST", "/auth/2fa/setup", { password: f1.password.value }).then(function (r) {
          if (!r.success) return E.toast(r.message, true);
          step.innerHTML = '<ol style="margin-top:12px"><li>In your authenticator app, add an account. On this phone you can <a href="' + esc(r.uri) + '">open it in the app</a>; otherwise choose “enter a setup key” and type:<div class="card mono" style="user-select:all;margin:8px 0;font-size:1.1em">' + esc(r.secret) + '</div>Account: <b>' + esc(E.me.username) + '</b> · Type: time-based</li><li>Type the 6-digit code the app shows:</li></ol><form class="form" id="tfa2"><label class="f"><span>Code</span><input class="in" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></label><button class="btn pri">Turn on</button></form>';
          var f2 = $("#tfa2"); f2.code.focus(); f2.onsubmit = function (e2) { e2.preventDefault(); E.api("POST", "/auth/2fa/enable", { code: f2.code.value }).then(function (r2) {
            if (!r2.success) return E.toast(r2.message, true);
            step.innerHTML = codesHtml(r2.recoveryCodes) + '<button class="btn pri" data-tfadone>I saved them</button>';
            $("[data-tfadone]").onclick = function () { E.loadMe().then(function () { E.route(); }); };
          }); };
        }); };
        var fc = $("#tfaC"); if (fc) fc.onsubmit = function (e) { e.preventDefault(); E.api("POST", "/auth/2fa/recovery", { code: fc.code.value }).then(function (r) { if (!r.success) return E.toast(r.message, true); step.innerHTML = codesHtml(r.recoveryCodes); }); };
        var fo = $("#tfaO"); if (fo) fo.onsubmit = function (e) { e.preventDefault(); E.api("POST", "/auth/2fa/disable", { password: fo.password.value, code: fo.code.value }).then(function (r) { E.toast(r.success ? "Two-factor sign-in is off." : r.message, !r.success); if (r.success) E.route(); }); };
      }; });
    });
  }
  E.page(/^\/ems\/profile\/security$/, function () {
    return Promise.all([E.api("GET", "/auth/sessions"), E.api("GET", "/auth/logins")]).then(function (r) {
      var s = r[0], l = r[1];
      return '<div class="page-head"><h1>My profile</h1></div>' + profileTabs("s") + '<div id="tfaBox"></div>' +
        '<div class="grid g2" style="align-items:start"><div class="card"><h2>Change password</h2><form class="form" id="pwF" novalidate><input type="hidden" name="username" value="' + esc(E.me.username) + '" autocomplete="username"><label class="f"><span>Current password</span><input class="in" type="password" name="current" autocomplete="current-password"></label>' +
        '<label class="f"><span>New password</span><input class="in" type="password" name="password" autocomplete="new-password"><div class="hint">10+ characters with a letter and a number. Your other devices will be signed out.</div></label><label class="f"><span>Type it again</span><input class="in" type="password" name="again" autocomplete="new-password"></label><div class="msg bad" data-err hidden></div><div><button class="btn pri">Change password</button></div></form></div>' +
        '<div class="card"><div class="spread"><h2 style="margin:0">Signed-in devices</h2>' + ((s.items || []).length > 1 ? '<button class="btn sm" data-others>Sign out the others</button>' : "") + "</div>" +
        (s.items || []).map(function (x) { return '<div class="spread" style="border-top:1px solid var(--line);padding:10px 0;margin-top:10px"><div><b>' + esc(ua(x.ua)) + "</b>" + (x.current ? " " + E.badge("This device", "good") : "") + '<div class="muted small">Since ' + E.fmt.dt(x.since) + " · last seen " + E.fmt.ago(x.lastSeen) + "</div></div>" + (x.current ? "" : '<button class="btn sm" data-revoke="' + x.id + '">Sign out</button>') + "</div>"; }).join("") + "</div></div>" +
        '<h2 style="margin-top:20px">Recent sign-ins</h2>' + E.table(["When", "Result", "Device"], (l.items || []).map(function (x) { return [E.fmt.dt(x.at), x.ok ? E.badge("Signed in", "good") : E.badge(reasonText(x.reason), "bad"), esc(ua(x.ua))]; }));
    });
  }, { title: "Password and sessions", after: function () {
    tfa();
    var f = $("#pwF");
    if (f) f.onsubmit = function (e) {
      e.preventDefault(); var d = E.formData(f), err = $("[data-err]", f);
      if (d.password !== d.again) { err.textContent = "The two new passwords don't match."; err.hidden = false; return; }
      E.api("POST", "/auth/password", { current: d.current, password: d.password }).then(function (r) { if (!r.success) { err.textContent = r.message; err.hidden = false; return; } E.toast(r.message); E.route(); });
    };
    var o = $("[data-others]"); if (o) o.onclick = function () { E.api("POST", "/auth/sessions/others").then(function (r) { E.toast(r.success ? r.count + " signed out." : r.message, !r.success); E.route(); }); };
    E.$$("[data-revoke]").forEach(function (b) { b.onclick = function () { E.api("DELETE", "/auth/sessions/" + b.dataset.revoke).then(function (r) { E.toast(r.success ? "Signed out." : r.message, !r.success); E.route(); }); }; });
  } });
  function ua(s) {
    s = String(s || ""); var b = /Edg\//.test(s) ? "Edge" : /OPR\//.test(s) ? "Opera" : /Chrome\//.test(s) ? "Chrome" : /Firefox\//.test(s) ? "Firefox" : /Safari\//.test(s) ? "Safari" : "Browser";
    var os = /Android/.test(s) ? "Android" : /iPhone|iPad/.test(s) ? "iPhone/iPad" : /Windows/.test(s) ? "Windows" : /Mac OS/.test(s) ? "Mac" : /Linux/.test(s) ? "Linux" : "";
    return b + (os ? " on " + os : "");
  }
  E.ua = ua;
  function reasonText(r) { return { "wrong-password": "Wrong password", "wrong-password-locked": "Wrong password, locked", locked: "Locked", "no-account": "No such account", status: "Account not active", "no-password": "Password not set yet" }[r] || r; }
  E.reasonText = reasonText;
})();
