/* Sign-in page: role choice, CAPTCHA, remember me, lock messages, forgot password / ID, request status.
   Talks to /api/auth (Backend/routes/auth.js). Needs config.js (window.API_BASE). */
(function () {
  "use strict";
  var API = window.API_BASE, $ = function (id) { return document.getElementById(id); };
  var HOME = { student: "student-dashboard.html", faculty: "faculty-dashboard.html", admin: "admin-dashboard.html" };
  var NAME = { student: "Student", faculty: "Faculty", admin: "Admin" };
  var store = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

  // already signed in? go straight to the dashboard
  var had = store.get("token"), hadRole = store.get("role");
  if (had && HOME[hadRole] && !/[?&]switch\b/.test(location.search)) {
    try { var exp = JSON.parse(atob(had.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp; if (exp * 1000 > Date.now() + 60e3) { location.replace(HOME[hadRole]); return; } } catch (e) { /* bad token: sign in again */ }
  }

  /* ---------- greeting, session and clock ---------- */
  function tick() {
    var d = new Date(), h = d.getHours(), y = d.getFullYear(), s = d.getMonth() >= 6 ? y : y - 1;
    $("lgGreet").textContent = h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    $("lgSession").textContent = "Session " + s + "–" + String(s + 1).slice(2);
    $("lgClock").textContent = d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + " · " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  tick(); setInterval(tick, 15000);

  /* ---------- role choice (arrow keys move between them) ---------- */
  var roles = [].slice.call(document.querySelectorAll(".lg-roles [role=radio]")), role = "student";
  function pick(r, focus) {
    role = r; store.set("loginRole", r);
    roles.forEach(function (b) { var on = b.dataset.role === r; b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    $("idLab").textContent = r === "faculty" ? "Faculty ID" : r === "admin" ? "Admin username" : "Campus ID";
  }
  roles.forEach(function (b, i) {
    b.addEventListener("click", function () { pick(b.dataset.role); });
    b.addEventListener("keydown", function (e) {
      var k = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (k) { e.preventDefault(); pick(roles[(i + k + roles.length) % roles.length].dataset.role, true); }
    });
  });
  pick(HOME[store.get("loginRole")] ? store.get("loginRole") : "student");

  /* ---------- remembered ID ---------- */
  var savedId = store.get("rememberId");
  if (savedId) { $("username").value = savedId; $("remember").checked = true; }

  /* ---------- password: show / hide, Caps Lock ---------- */
  $("eye").addEventListener("click", function () {
    var show = $("password").type === "password";
    $("password").type = show ? "text" : "password";
    this.setAttribute("aria-pressed", show); this.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });
  $("password").addEventListener("keyup", function (e) { if (e.getModifierState) $("caps").hidden = !e.getModifierState("CapsLock"); });
  $("password").addEventListener("blur", function () { $("caps").hidden = true; });

  /* ---------- CAPTCHA ---------- */
  var caps = {};
  function loadCaptcha(pic, slot) {
    var box = $(pic); box.innerHTML = "<span>Loading…</span>";
    return fetch(API + "/auth/captcha", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.success) throw new Error(d.message);
      caps[slot] = d.token; box.innerHTML = d.svg;
    }).catch(function () { caps[slot] = ""; box.innerHTML = "<span>Couldn't load the picture. Tap ↻</span>"; });
  }
  $("capNew").addEventListener("click", function () { $("capAns").value = ""; loadCaptcha("capPic", "in"); $("capAns").focus(); });
  $("fcapNew").addEventListener("click", function () { $("forgotForm").captchaAnswer.value = ""; loadCaptcha("fcapPic", "fg"); });
  loadCaptcha("capPic", "in");
  [$("capAns"), $("forgotForm").captchaAnswer].forEach(function (i) { i.addEventListener("input", function () { var p = i.selectionStart; i.value = i.value.toUpperCase().replace(/\s/g, ""); i.setSelectionRange(p, p); }); });

  /* ---------- sign in ---------- */
  function say(el, text, ok) { el.textContent = text || ""; el.classList.toggle("ok", !!ok); }
  function bad(input) { var f = input.closest(".lg-field"); if (f) { f.classList.add("bad"); input.addEventListener("input", function once() { f.classList.remove("bad"); input.removeEventListener("input", once); }); } }
  function shake() { var c = document.querySelector(".lg-card"); c.classList.remove("shake"); void c.offsetWidth; c.classList.add("shake"); }

  $("signinForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var msg = $("loginMessage"), btn = $("goBtn"), u = $("username"), p = $("password"), a = $("capAns");
    var missing = !u.value.trim() ? [u, "Enter your " + $("idLab").textContent + "."] : !p.value ? [p, "Enter your password."] : !a.value.trim() ? [a, "Type the security code from the picture."] : null;
    if (missing) { bad(missing[0]); missing[0].focus(); say(msg, missing[1]); return; }
    if (!caps.in) { say(msg, "The security picture didn't load. Tap ↻ to get a new one."); return; }
    btn.disabled = true; btn.classList.add("busy"); btn.firstChild.textContent = "Signing in"; say(msg, "");
    var remember = $("remember").checked;
    fetch(API + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u.value.trim(), password: p.value, role: role, remember: remember, captchaToken: caps.in, captchaAnswer: a.value.trim() }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { d.status = r.status; return d; }); })
      .then(function (d) {
        if (d.success) {
          store.set("token", d.token); store.set("role", d.role); store.set("username", d.username);
          store.set("displayName", (d.profile && d.profile.name) || d.username);
          store.set("profileId", d.profile && d.profile._id ? d.profile._id : null);
          store.set("rememberId", remember ? u.value.trim() : null);
          btn.firstChild.textContent = "Welcome";
          location.href = HOME[d.role] || "index.html";
          return;
        }
        // every picture works once, so a failed try always needs a new one
        a.value = ""; loadCaptcha("capPic", "in");
        if (d.wrongRole && HOME[d.wrongRole]) { pick(d.wrongRole); say(msg, "That's " + (d.wrongRole === "admin" ? "an " : "a ") + NAME[d.wrongRole] + " account, so we switched to " + NAME[d.wrongRole] + ". Type the new security code and sign in again."); a.focus(); }
        else if (d.status === 400 && d.captcha) { bad(a); a.focus(); say(msg, d.message); }
        else if (d.status === 401) { p.value = ""; bad(p); p.focus(); say(msg, d.message || "Wrong Campus ID or password."); shake(); }
        else { say(msg, d.message || "Couldn't sign in. Try again."); if (d.locked) shake(); }
      })
      .catch(function () { say(msg, "Couldn't reach the server. Check your connection and try again."); loadCaptcha("capPic", "in"); })
      .then(function () { if (!/Welcome/.test(btn.textContent)) { btn.disabled = false; btn.classList.remove("busy"); btn.firstChild.textContent = "Sign in"; } });
  });

  /* ---------- switching panes ---------- */
  var kind = "password";
  function show(pane, k) {
    ["paneSignin", "paneForgot", "paneStatus"].forEach(function (id) { $(id).hidden = id !== pane; });
    if (pane === "paneForgot") {
      kind = k || kind;
      var pw = kind === "password", f = $("forgotForm");
      $("fgTitle").textContent = pw ? "Reset your password" : "Find your Campus ID";
      $("fgSub").textContent = pw ? "The portal office checks your details and sets a new password for you. They contact you on the phone or e-mail the college has." : "Tell us who you are. The office checks the records and tells you your Campus ID.";
      $("fgIdRow").hidden = !pw; f.campusId.required = pw;
      if (pw && !f.campusId.value) f.campusId.value = $("username").value.trim();
      f.hidden = false; $("fgDone").hidden = true; say($("fgMsg"), "");
      loadCaptcha("fcapPic", "fg");
    }
    var first = $(pane).querySelector("input:not([type=checkbox]),h2"); if (first && first.tagName === "INPUT") first.focus(); else if (first) { first.tabIndex = -1; first.focus(); }
  }
  document.addEventListener("click", function (e) { var b = e.target.closest("[data-pane]"); if (b) show(b.dataset.pane, b.dataset.kind); });

  /* ---------- forgot password / ID ---------- */
  $("forgotForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, msg = $("fgMsg"), btn = f.querySelector(".lg-go");
    var v = function (n) { return f[n].value.trim(); };
    if (kind === "password" && !v("campusId")) { bad(f.campusId); f.campusId.focus(); return say(msg, "Enter your Campus ID."); }
    if (!v("name")) { bad(f.name); f.name.focus(); return say(msg, "Enter your full name."); }
    if (!v("email") && !v("phone")) { bad(f.email); f.email.focus(); return say(msg, "Enter the e-mail or phone number the college has for you."); }
    if (v("email") && !f.email.checkValidity()) { bad(f.email); f.email.focus(); return say(msg, "That e-mail address doesn't look right."); }
    if (!v("captchaAnswer")) { bad(f.captchaAnswer); f.captchaAnswer.focus(); return say(msg, "Type the security code from the picture."); }
    btn.disabled = true; btn.classList.add("busy"); say(msg, "");
    fetch(API + "/auth/help", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: kind, role: role, campusId: kind === "password" ? v("campusId") : "", name: v("name"), email: v("email"), phone: v("phone"), message: v("message"), captchaToken: caps.fg, captchaAnswer: v("captchaAnswer") }) })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (d) {
        if (d.success) { f.reset(); f.hidden = true; $("fgCode").textContent = d.code; $("stCode").value = d.code; $("fgDone").hidden = false; $("fgCheck").focus(); return; }
        f.captchaAnswer.value = ""; loadCaptcha("fcapPic", "fg"); say(msg, d.message || "Couldn't send the request. Try again.");
      })
      .catch(function () { say(msg, "Couldn't reach the server. Try again."); })
      .then(function () { btn.disabled = false; btn.classList.remove("busy"); });
  });

  /* ---------- request status ---------- */
  $("statusForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var code = $("stCode").value.trim().toUpperCase(), msg = $("stMsg");
    if (!/^[A-Z0-9]{8}$/.test(code)) { bad($("stCode")); return say(msg, "The code has 8 letters and numbers."); }
    msg.classList.remove("ok"); msg.textContent = "Checking…";
    fetch(API + "/auth/help/status/" + encodeURIComponent(code)).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.success) return say(msg, d.message || "No request has that code.");
      var what = d.kind === "id" ? "Find my Campus ID" : "Reset my password";
      var line = d.status === "Open" ? "Waiting for the office. Sent " + new Date(d.sentAt).toLocaleString() + "." : d.status === "Done" ? "Done " + new Date(d.resolvedAt).toLocaleString() + "." : "Refused " + new Date(d.resolvedAt).toLocaleString() + ".";
      msg.innerHTML = '<span class="st"><b></b><span></span></span>';
      msg.querySelector("b").textContent = what + " · " + d.status;
      msg.querySelector(".st span").textContent = line + (d.note ? " Note from the office: " + d.note : "");
    }).catch(function () { say(msg, "Couldn't reach the server. Try again."); });
  });
})();
