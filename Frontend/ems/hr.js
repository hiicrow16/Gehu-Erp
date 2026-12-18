// HIICROW EMS Command, Phase 4: the public application form, recruitment, leave (SOP §22), promotions (§20),
// private discipline and appeals (§23, §24), and the calendar.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc, F = E.fmt;
  var KIND = { New: "info", Reviewing: "plain", Interview: "warn", Accepted: "good", Rejected: "bad", Withdrawn: "plain", Pending: "warn", Approved: "good", Denied: "bad", Cancelled: "plain", Ended: "plain", Active: "bad", Expired: "plain", Overturned: "good", Upheld: "bad", Passed: "good" };
  var B = function (s) { return E.badge(s, KIND[s] || "plain"); };
  var who = function (p) { return p ? esc(p.fullName) + (p.callSign ? ' <span class="muted small">' + esc(p.callSign) + "</span>" : "") : "–"; };
  var tabs = function (base, cur, list) { return '<div class="tabs">' + list.map(function (x) { return '<a href="' + base + (x[0] ? "?status=" + x[0] : "") + '" class="' + (cur === x[0] ? "on" : "") + '">' + x[1] + "</a>"; }).join("") + "</div>"; };
  var dayLabel = function (k) { var d = new Date(k + "T12:00:00Z"); return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
  var range = function (a, b) { return a === b ? dayLabel(a) : dayLabel(a) + " – " + dayLabel(b); };

  E.navItem({ group: "HR", href: "/ems/leave", label: "Leave", icon: "cal" });
  E.navItem({ group: "HR", href: "/ems/recruitment", label: "Recruitment", icon: "user", show: function () { return E.can("hr.applications"); } });
  E.navItem({ group: "HR", href: "/ems/promotions", label: "Promotions", icon: "rank", show: function () { return E.canAny("hr.promotions", "hr.promotions.recommend"); } });
  E.navItem({ group: "HR", href: "/ems/discipline", label: "Discipline", icon: "shield", show: function () { return E.canAny("hr.discipline", "hr.discipline.limited"); } });
  E.navItem({ group: "HR", href: "/ems/my-record", label: "My record", icon: "file" });
  E.navItem({ group: "Duty", href: "/ems/calendar", label: "Calendar", icon: "cal" });

  /* ---------- dashboard ---------- */
  E.dashboardCards.push(function () {
    if (!E.canAny("hr.applications", "hr.leave", "hr.promotions", "hr.discipline")) return "";
    return E.api("GET", "/hr/summary").then(function (d) {
      var rows = [["applications", "/ems/recruitment", "new application", "new applications"], ["leave", "/ems/leave", "leave request waiting", "leave requests waiting"], ["promotions", "/ems/promotions", "promotion to decide", "promotions to decide"], ["appeals", "/ems/discipline?status=appeals", "appeal to review", "appeals to review"]]
        .filter(function (r) { return d[r[0]]; }).map(function (r) { return '<a class="hit" href="' + r[1] + '"><b>' + d[r[0]] + " " + (d[r[0]] === 1 ? r[2] : r[3]) + "</b></a>"; });
      return rows.length ? '<div class="card"><h2>Needs your decision</h2>' + rows.join("") + "</div>" : "";
    });
  });
  E.dashboardCards.push(function () {
    return E.api("GET", "/events/upcoming").then(function (d) {
      if (!d.items || !d.items.length) return "";
      return '<div class="card"><div class="spread"><h2 style="margin:0">Coming up</h2><a class="small" href="/ems/calendar">Calendar</a></div>' + d.items.map(function (e) { return '<a class="hit" href="/ems/calendar/' + e.id + '"><b>' + esc(e.title) + "</b> " + E.badge(e.kind, "plain") + (e.required ? " " + E.badge("Required", "warn") : "") + '<span class="muted small">' + F.dt(e.startsAt) + (e.location ? " · " + esc(e.location) : "") + (e.rsvp ? " · you said " + esc(e.rsvp) : "") + "</span></a>"; }).join("") + "</div>";
    });
  });

  /* ---------- public application form ---------- */
  E.page(/^\/ems\/apply$/, function () {
    return E.api("GET", "/apply", undefined, { quiet: true }).then(function (d) {
      if (!d.success) return E.authCard(E.errorBox(d));
      if (d.hospital) E.hospital = E.hospital || d.hospital;
      if (!d.open) return E.authCard('<h2 style="margin:0 0 8px">Applications are closed</h2><p class="muted">Recruitment isn\'t open right now. Check the department\'s Discord for when it opens.</p>');
      E._cap = d.captcha; E._test = d.test;
      var dc = d.discord || { mode: "off" }, me = dc.me, q = E.params().get("dc");
      var dcMsg = { cancelled: "Discord sign-in was cancelled.", failed: "Discord sign-in didn't work. Try again.", norole: "You signed in, but you don't have the " + (dc.role || "required") + " role on our Discord server yet.", unavailable: "Discord sign-in isn't set up yet." }[q];
      var dcBox = dc.mode === "off" ? "" : '<div class="card" style="margin:0 0 12px;padding:12px">' + (me ? '<div class="spread"><span>Signed in with Discord as <b>' + esc(me.name) + '</b> <span class="muted small">@' + esc(me.username) + "</span>" + (me.hasRole ? "" : " " + E.badge("role missing", "bad")) + '</span><button type="button" class="btn sm ghost" data-dcout>Sign out</button></div>'
        : '<p class="small" style="margin:0 0 8px">' + (dc.mode === "required" ? "Sign in with Discord to apply. We only see your Discord name and ID." : "Sign in with Discord so command can reach you (optional). We only see your Discord name and ID.") + (dc.role ? " You need the <b>" + esc(dc.role) + "</b> role on our Discord server." : "") + '</p><a class="btn pri" href="/ems/api/v1/apply/discord/start">Sign in with Discord</a>') +
        (dcMsg ? '<div class="msg ' + (q === "ok" ? "good" : "bad") + ' small" style="margin-top:8px">' + esc(dcMsg) + "</div>" : "") + "</div>";
      if (dc.mode === "required" && (!me || (dc.role && !me.hasRole))) return E.authCard('<h2 style="margin:0 0 6px">Apply to join</h2>' + (d.intro ? '<p class="muted small" style="white-space:pre-line">' + esc(d.intro) + "</p>" : "") + dcBox);
      var qs = (d.test && d.test.questions) || [], sec = null, n = 0;
      var testHtml = qs.map(function (q) {
        var h = "";
        if (q.section !== sec) { sec = q.section; if (sec) h += '<h3 style="margin:18px 0 4px;font-size:15px">' + esc(sec) + "</h3>"; }
        n++; var lab = '<span>' + n + ". " + esc(q.text) + (q.required ? ' <b style="color:var(--bad,#ef4444)">*</b>' : ' <span class="muted">(optional)</span>') + "</span>";
        if (q.type === "long") return h + '<label class="f">' + lab + '<textarea class="in" data-q="' + q.id + '" maxlength="2000" rows="4"></textarea></label>';
        if (q.type === "short") return h + '<label class="f">' + lab + '<input class="in" data-q="' + q.id + '" maxlength="300"></label>';
        var opts = q.type === "yesno" ? ["Yes", "No"] : q.options;
        return h + '<fieldset class="f" style="border:0;padding:0;margin:0 0 10px"><legend style="padding:0;margin-bottom:6px;font-size:12.5px;font-weight:500">' + lab.replace(/^<span>|<\/span>$/g, "") + "</legend>" +
          opts.map(function (o) { return '<label class="check" style="margin:4px 0"><input type="radio" name="tq_' + q.id + '" data-q="' + q.id + '" value="' + esc(o) + '"> <span>' + esc(o) + "</span></label>"; }).join("") + "</fieldset>";
      }).join("");
      return E.authCard('<h2 style="margin:0 0 6px">Apply to join</h2>' + (d.intro ? '<p class="muted small" style="white-space:pre-line">' + esc(d.intro) + "</p>" : "") + dcBox +
        '<form class="form" id="applyF" novalidate><label class="f"><span>Character\'s full name</span><input class="in" name="fullName" required maxlength="80"></label>' +
        (me ? "" : '<div class="two"><label class="f"><span>Discord username</span><input class="in" name="discordName" required maxlength="40"></label><label class="f"><span>Discord ID (optional)</span><input class="in" name="discordId" inputmode="numeric" maxlength="22"></label></div>') +
        '<div class="two"><label class="f"><span>Username you\'d like (optional)</span><input class="in" name="username" autocapitalize="none" maxlength="30"></label><label class="f"><span>Age (optional)</span><input class="in" name="age" type="number" min="13" max="120"></label></div>' +
        '<div class="two"><label class="f"><span>Timezone</span><input class="in" name="timezone" maxlength="60" placeholder="e.g. IST"></label><label class="f"><span>When can you play?</span><input class="in" name="availability" maxlength="300"></label></div>' +
        '<label class="f"><span>RP / EMS experience</span><textarea class="in" name="experience" maxlength="2000"></textarea></label><label class="f"><span>Why do you want to join?</span><textarea class="in" name="motivation" maxlength="2000" required></textarea></label>' +
        (qs.length ? '<div style="border-top:1px solid var(--line);margin-top:8px;padding-top:6px"><h2 style="margin:8px 0 2px">Application test</h2><p class="muted small" style="margin:0">' + qs.length + ' questions. Answer in your own words; command staff read every answer. Questions marked * must be answered.</p>' + testHtml + "</div>" : "") +
        '<input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
        '<div class="f"><span>Type the letters in the picture</span><div class="row"><span class="cap" id="capImg">' + (d.captcha ? d.captcha.svg : "") + '</span><input class="in" name="captcha" autocomplete="off" autocapitalize="characters" style="max-width:160px"></div></div>' +
        '<div class="msg bad" data-err hidden></div><button class="btn pri" style="justify-content:center">Send application</button><p class="muted small" style="margin:0">No account is made until command accepts you. Never share a password with anyone.</p></form>');
    });
  }, { public: true, title: "Apply", after: function () {
    var so = $("[data-dcout]"); if (so) so.onclick = function () { E.api("POST", "/apply/discord/signout", {}).then(function () { history.replaceState(null, "", "/ems/apply"); E.route(); }); };
    var f = $("#applyF"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault(); var d = E.formData(f), err = $("[data-err]", f), btn = $("button", f);
      d.captchaToken = E._cap && E._cap.token; E.busy(btn, true); err.hidden = true;
      var ans = {}; $$("[data-q]", f).forEach(function (el) { if (el.type === "radio") { if (el.checked) ans[el.dataset.q] = el.value; } else ans[el.dataset.q] = el.value.trim(); });
      Object.keys(d).forEach(function (k) { if (/^tq_/.test(k)) delete d[k]; });
      d.answers = ans; d.testVersion = E._test ? E._test.version : undefined;
      E.api("POST", "/apply", d, { quiet: true }).then(function (r) {
        E.busy(btn, false);
        if (r.success) { f.outerHTML = '<div class="msg good"><b>' + esc(r.ref) + "</b><br>" + esc(r.message) + (r.interview ? "<br><b>You passed the test: you can book an interview now.</b>" : "") + "</div>" + (r.statusUrl ? '<p class="small">Keep this private link to follow your application' + (r.interview ? " and book your interview" : "") + ':</p><p><a class="btn pri" href="' + esc(r.statusUrl) + '">My application status</a></p><p class="muted small mono" style="word-break:break-all">' + esc(location.origin + r.statusUrl) + "</p>" : ""); return; }
        err.textContent = r.message; err.hidden = false;
        E.api("GET", "/apply", undefined, { quiet: true }).then(function (n) { if (n.captcha) { E._cap = n.captcha; $("#capImg").innerHTML = n.captcha.svg; f.captcha.value = ""; } });
      });
    };
  } });

  /* ---------- the applicant's own status page (private link, no account) ---------- */
  E.page(/^\/ems\/apply\/status\/([A-Za-z0-9_-]{20,60})$/, function (key) {
    return E.api("GET", "/apply/status/" + key, undefined, { quiet: true }).then(function (d) {
      if (!d.success) return E.authCard('<h2 style="margin:0 0 8px">Link not valid</h2><p class="muted">' + esc(d.message || "") + "</p>");
      if (d.hospital) E.hospital = E.hospital || d.hospital;
      var a = d.application; E._ast = { key: key, d: d };
      var steps = ["New", "Reviewing", "Interview", "Accepted"], at = steps.indexOf(a.status);
      var when = function (iso) { return new Date(iso).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
      return E.authCard('<h2 style="margin:0 0 4px">Application ' + esc(a.ref) + '</h2><p class="muted small" style="margin:0 0 12px">' + esc(a.fullName) + " · sent " + F.date(a.createdAt) + "</p>" +
        (a.status === "Rejected" ? '<div class="msg bad">Not accepted this time.' + (a.decisionNote ? "<br>" + esc(a.decisionNote) : "") + "</div>" : a.status === "Withdrawn" ? '<div class="msg">Withdrawn.</div>' :
          '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">' + steps.map(function (s, i) { return E.badge((i < at ? "✓ " : "") + s, i === at ? "good" : i < at ? "plain" : "plain"); }).join(" ") + "</div>") +
        (a.status === "Accepted" ? '<div class="msg good">Welcome aboard! Command will send you your sign-in link on Discord.</div>' : "") +
        (d.interview ? '<div class="card" style="padding:12px"><b>Your interview</b><p style="margin:6px 0">' + esc(when(d.interview.startsAt)) + " · " + d.interview.minutes + " min" + (d.interview.location ? " · " + esc(d.interview.location) : "") + '<br><span class="muted small">With ' + esc(d.interview.interviewer) + ". Times are shown in your device's time.</span></p><button class=\"btn sm ghost\" data-ivcancel>Cancel this time</button></div>" :
          a.status === "Interview" ? '<div class="card" style="padding:12px"><b>Pick an interview time</b>' + (d.slots.length ? '<p class="muted small">Times are shown in your device\'s time.</p>' + d.slots.map(function (s) { return '<div class="spread" style="border-top:1px solid var(--line);padding:8px 0"><span>' + esc(when(s.startsAt)) + ' <span class="muted small">' + s.minutes + " min" + (s.location ? " · " + esc(s.location) : "") + '</span></span><button class="btn sm pri" data-ivbook="' + s.id + '">Book</button></div>'; }).join("") : '<p class="muted small">No free times right now. Command will add more soon; check back later.</p>') + "</div>" :
          ["New", "Reviewing"].indexOf(a.status) >= 0 ? '<p class="muted">Command is reading your application. You\'ll hear back on Discord.</p>' : ""));
    });
  }, { public: true, title: "My application", after: function () {
    var x = E._ast; if (!x) return;
    $$("[data-ivbook]").forEach(function (b) { b.onclick = function () { E.busy(b, true); E.api("POST", "/apply/status/" + x.key + "/book", { slot: b.dataset.ivbook }, { quiet: true }).then(function (r) { E.toast(r.success ? "Interview booked." : r.message, !r.success); E.route(); }); }; });
    var c = $("[data-ivcancel]"); if (c) c.onclick = function () { E.confirm("Cancel your interview?", "You can pick another time afterwards.", "Cancel interview").then(function (ok) { if (ok) E.api("POST", "/apply/status/" + x.key + "/cancel", {}, { quiet: true }).then(function (r) { E.toast(r.success ? "Cancelled. Pick another time." : r.message, !r.success); E.route(); }); }); };
  } });

  /* ---------- recruitment ---------- */
  E.page(/^\/ems\/recruitment$/, function () {
    var st = E.params().get("status") || "";
    return E.api("GET", "/recruitment" + (st ? "?status=" + st : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._rec = d;
      var c = d.counts || {};
      return '<div class="page-head"><div><h1>Recruitment</h1><p class="sub">Applications are ' + (d.open ? E.badge("open", "good") : E.badge("closed", "plain")) + ' · public form: <a href="/ems/apply" target="_blank">' + esc(location.host) + '/ems/apply</a></p></div><button class="btn" data-recset>' + (d.open ? "Close or edit" : "Open applications") + "</button></div>" +
        '<div class="grid g4" style="margin-bottom:14px">' + [["New", c.New], ["Reviewing", c.Reviewing], ["Interview", c.Interview], ["Accepted", c.Accepted]].map(function (x) { return '<div class="card stat"><span>' + x[0] + "</span><b>" + (x[1] || 0) + "</b></div>"; }).join("") + "</div>" +
        '<div data-iv></div>' + tabs("/ems/recruitment", st, [["", "Open"], ["closed", "Decided"], ["all", "All"]]) +
        E.table(["Ref", "Name", "Discord", "Test", "Status", "Received"], d.items.map(function (a) { return ['<span class="mono">' + esc(a.ref) + "</span>", "<b>" + esc(a.fullName) + "</b>", esc(a.discordName), a.score ? E.badge(a.score.right + " / " + a.score.total, a.score.right / a.score.total >= 0.7 ? "good" : a.score.right / a.score.total >= 0.5 ? "warn" : "bad") : '<span class="muted">–</span>', B(a.status), F.ago(a.createdAt)]; }), E.empty("No applications here", d.open ? "Share the form link above." : "Open applications to accept new ones."), function (i) { return ' data-href="/ems/recruitment/' + d.items[i].id + '"'; });
    });
  }, { title: "Recruitment", perm: "hr.applications", after: function () {
    var b = $("[data-recset]"), d = E._rec; if (!b || !d) return;
    var S = d.settings || {};
    b.onclick = function () { E.dialog({ title: "Recruitment", wide: true, body: '<div class="form"><label class="check"><input type="checkbox" name="open"' + (d.open ? " checked" : "") + '> <span>Applications are open</span></label><label class="f"><span>Text shown on the form</span><textarea class="in" name="intro" rows="4">' + esc(d.intro) + "</textarea></label>" +
      "<h3>Application test</h3><div class=\"two\"><label class=\"f\"><span>Pass mark (% of the knowledge questions, 0 = none)</span><input class=\"in\" type=\"number\" min=\"0\" max=\"100\" name=\"passMark\" value=\"" + (S.passMark || 0) + "\"></label><label class=\"check\" style=\"align-self:end\"><input type=\"checkbox\" name=\"autoInterview\"" + (S.autoInterview ? " checked" : "") + "> <span>A pass moves the application to Interview by itself</span></label></div>" +
      "<h3>Sign in with Discord</h3>" + (S.discordReady ? "" : '<div class="msg small"><b>Pending:</b> Discord sign-in isn\'t connected. On Render, add <code>DISCORD_CLIENT_ID</code> (your bot\'s Application ID) and <code>DISCORD_CLIENT_SECRET</code> (Developer Portal → OAuth2 → Client Secret), and add the redirect <code>' + esc(location.origin) + '/ems/api/v1/apply/discord/callback</code> under OAuth2 → Redirects. Until then applicants type their Discord name.</div>') +
      '<label class="f"><span>Discord sign-in on the form</span><select class="in" name="discordLogin">' + E.opts([["off", "Off: applicants type their Discord name"], ["optional", "Optional: applicants may sign in"], ["required", "Required: only signed-in applicants can apply"]], S.discordLogin) + "</select></label>" +
      '<div class="two"><label class="f"><span>Required role: server ID (optional)</span><input class="in" name="guildId" inputmode="numeric" value="' + esc(S.guildId) + '"></label><label class="f"><span>Role ID</span><input class="in" name="roleId" inputmode="numeric" value="' + esc(S.roleId) + '"></label></div><label class="f"><span>Role name shown to applicants</span><input class="in" name="roleName" value="' + esc(S.roleName) + '" placeholder="e.g. Whitelisted"></label><p class="muted small">The bot checks the role, so it must be in that server. Leave the IDs empty for no role check.</p>' +
      (S.botReady ? "" : '<p class="muted small">Messages to applicants on Discord need the bot token (DISCORD_BOT_TOKEN).</p>') + "</div>",
      submit: function (f) { return E.send("PUT", "/recruitment/settings", { open: f.open.checked, intro: f.intro.value, passMark: Number(f.passMark.value || 0), autoInterview: f.autoInterview.checked, discordLogin: f.discordLogin.value, guildId: f.guildId.value.trim(), roleId: f.roleId.value.trim(), roleName: f.roleName.value }); } }).then(function (r) { if (r) E.route(); }); };
    // interview slots
    var box = $("[data-iv]"); if (box) E.api("GET", "/recruitment/interviews").then(function (iv) {
      if (!iv.success) return;
      box.innerHTML = '<div class="card" style="margin-bottom:14px"><div class="spread"><h2 style="margin:0">Interview slots</h2><button class="btn sm" data-ivadd>Open interview times</button></div><p class="muted small" style="margin:4px 0 8px">Applicants in Interview pick a free time from their status link. A booking goes on the calendar.</p>' +
        (iv.items.length ? iv.items.map(function (s) { return '<div class="spread" style="border-top:1px solid var(--line);padding:7px 0;gap:8px"><span>' + F.dt(s.startsAt) + ' <span class="muted small">' + s.minutes + " min · " + esc(s.interviewer) + (s.location ? " · " + esc(s.location) : "") + "</span> " + (s.application ? E.badge("Booked", "good") + ' <a href="/ems/recruitment/' + s.application.id + '">' + esc(s.application.fullName) + "</a>" : E.badge("Free", "plain")) + '</span><button class="btn sm ghost" data-ivdel="' + s.id + '" data-booked="' + (s.application ? 1 : 0) + '">Remove</button></div>'; }).join("") : E.empty("No interview times open")) + "</div>";
      var add = $("[data-ivadd]", box); add.onclick = function () { E.dialog({ title: "Open interview times", body: '<div class="form"><label class="f"><span>First slot starts</span><input class="in" type="datetime-local" name="startsAt" value="' + E.dayInput() + 'T20:00"></label><div class="two"><label class="f"><span>Minutes each</span><input class="in" type="number" name="minutes" value="30" min="10" max="180"></label><label class="f"><span>Slots in a row</span><input class="in" type="number" name="count" value="4" min="1" max="12"></label></div><label class="f"><span>Where</span><input class="in" name="location" placeholder="e.g. Pillbox lobby, or Discord voice: Interviews"></label><p class="muted small">You are the interviewer. Times are in the hospital timezone.</p></div>', ok: "Open times",
        submit: function (f) { return E.send("POST", "/recruitment/interviews", { startsAt: E.fromInput(f.startsAt.value), minutes: Number(f.minutes.value), count: Number(f.count.value), location: f.location.value }); } }).then(function (r) { if (r) { E.toast(r.created + " interview time" + (r.created > 1 ? "s" : "") + " opened."); E.route(); } }); };
      $$("[data-ivdel]", box).forEach(function (b) { b.onclick = function () { (b.dataset.booked === "1" ? E.confirm("Remove a booked slot?", "The applicant is told on Discord and can pick another time.", "Remove") : Promise.resolve(true)).then(function (ok) { if (ok) E.api("DELETE", "/recruitment/interviews/" + b.dataset.ivdel).then(function (r) { E.toast(r.success ? "Removed." : r.message, !r.success); E.route(); }); }); }; });
    });
  } });
  // the applicant's test answers; scored questions show right or wrong (scored on the server)
  function testCard(a) {
    if (!a.answers || !a.answers.length) return "";
    var sec = null;
    return '<div class="card" style="grid-column:1/-1"><div class="spread"><h2 style="margin:0">Application test</h2>' + (a.score ? E.badge("Knowledge score " + a.score.right + " / " + a.score.total, a.score.right / a.score.total >= 0.7 ? "good" : a.score.right / a.score.total >= 0.5 ? "warn" : "bad") : "") + "</div>" +
      a.answers.map(function (x, i) {
        var h = ""; if (x.section !== sec) { sec = x.section; if (sec) h += '<h3 style="margin:16px 0 6px">' + esc(sec) + "</h3>"; }
        var mark = x.right === true ? " " + E.badge("right", "good") : x.right === false ? " " + E.badge("wrong", "bad") + ' <span class="muted small">right answer: ' + esc(x.rightAnswer) + "</span>" : "";
        return h + '<div style="border-top:1px solid var(--line);padding:8px 0"><div class="muted small">' + (i + 1) + ". " + esc(x.question) + '</div><div style="white-space:pre-line;margin-top:3px">' + (x.answer ? esc(x.answer) : '<span class="muted">(no answer)</span>') + mark + "</div></div>";
      }).join("") + "</div>";
  }
  E.page(/^\/ems\/recruitment\/([a-f0-9]{24})$/, function (id) {
    return Promise.all([E.api("GET", "/recruitment/" + id), E.ranks()]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d);
      var a = d.application, open = ["New", "Reviewing", "Interview"].indexOf(a.status) >= 0; E._app = { a: a, ranks: r[1] };
      var row = function (k, v) { return v ? "<dt>" + k + "</dt><dd>" + v + "</dd>" : ""; };
      return '<div class="page-head"><div><h1>' + esc(a.fullName) + " " + B(a.status) + '</h1><p class="sub"><span class="mono">' + esc(a.ref) + "</span> · received " + F.dt(a.createdAt) + "</p></div>" +
        (open ? '<div class="row"><button class="btn" data-st="Reviewing">Reviewing</button><button class="btn" data-st="Interview">Interview</button>' + (E.can("personnel.create") ? '<button class="btn pri" data-accept>Accept</button>' : "") + '<button class="btn bad" data-st="Rejected">Reject</button></div>' : a.member ? '<a class="btn" href="/ems/roster/' + a.member + '">Open their profile</a>' : "") + "</div>" +
        '<div class="grid g2" style="align-items:start"><div class="card"><h2>Application</h2><dl class="facts">' + row("Discord", esc(a.discordName) + (a.discordId ? ' <span class="mono small muted">' + esc(a.discordId) + "</span>" : "")) + row("Username wanted", a.username ? "@" + esc(a.username) : "") + row("Age", a.age) + row("Timezone", esc(a.timezone)) + row("Availability", esc(a.availability)) + "</dl>" +
        "<h3>Experience</h3><p style=\"white-space:pre-line\">" + (esc(a.experience) || '<span class="muted">–</span>') + "</p><h3>Why they want to join</h3><p style=\"white-space:pre-line\">" + esc(a.motivation) + "</p></div>" + '<div class="card" data-appiv><h2>Interview</h2><p class="muted small">Loading…</p></div>' + testCard(a) +
        '<div class="card"><h2>Notes (recruiters only)</h2><form class="row" id="noteF"><input class="in" name="text" placeholder="Add a note" style="flex:1"><button class="btn">Add</button></form>' + a.notes.map(function (n) { return '<div style="border-top:1px solid var(--line);padding:8px 0"><div class="muted small">' + esc(n.byName) + " · " + F.dt(n.at) + "</div>" + esc(n.text) + "</div>"; }).join("") + (a.decisionNote ? '<div class="msg" style="margin-top:10px">Decision: ' + esc(a.decisionNote) + "</div>" : "") + "</div></div>";
    });
  }, { title: "Application", perm: "hr.applications", crumbs: [["/ems/recruitment", "Recruitment"]], after: function () {
    var x = E._app; if (!x) return; var a = x.a;
    var ivc = $("[data-appiv]"); if (ivc) Promise.all([E.api("GET", "/recruitment/" + a.id + "/interview"), E.api("GET", "/recruitment/interviews")]).then(function (r) {
      var me = r[0], all = r[1]; if (!me.success) return;
      var free = (all.items || []).filter(function (s) { return !s.application && new Date(s.startsAt) > new Date(Date.now() + 3600e3); });
      ivc.innerHTML = "<h2>Interview</h2>" + (me.interview ? "<p><b>" + F.dt(me.interview.startsAt) + "</b> · " + me.interview.minutes + " min · " + esc(me.interview.interviewer) + (me.interview.location ? " · " + esc(me.interview.location) : "") + "</p>" :
        a.status === "Interview" ? (free.length ? '<form class="row" data-bookf><select class="in" name="slot" style="flex:1">' + E.opts(free.map(function (s) { return [s.id, F.dt(s.startsAt) + " · " + s.interviewer]; })) + '</select><button class="btn sm">Book for them</button></form><p class="muted small">Or they pick a time from their status link.</p>' : '<p class="muted small">No free interview times. Open some on the Recruitment page.</p>') : '<p class="muted small">Move the application to Interview to book a time. The applicant is told on Discord and can book from their status link.</p>') +
        "<h3>Discord</h3><p class=\"small\">" + (a.discordVerified ? E.badge("Signed in with Discord", "good") + " " : "") + (me.dmReady ? "" : '<span class="muted">Messages to applicants need the bot token.</span>') + "</p>" +
        (me.told.length ? me.told.map(function (t) { return '<div class="small" style="border-top:1px solid var(--line);padding:5px 0">' + F.dt(t.at) + " · " + esc(t.what) + " · " + (t.ok ? E.badge("delivered", "good") : E.badge("not delivered", "bad") + ' <span class="muted">' + esc(t.error) + "</span>") + "</div>"; }).join("") : '<p class="muted small">No Discord messages sent yet.</p>');
      var bf = $("[data-bookf]", ivc); if (bf) bf.onsubmit = function (e) { e.preventDefault(); E.api("POST", "/recruitment/" + a.id + "/book", { slot: bf.slot.value }).then(function (r) { E.toast(r.success ? "Interview booked." : r.message, !r.success); E.route(); }); };
    });
    var f = $("#noteF"); if (f) f.onsubmit = function (e) { e.preventDefault(); E.api("POST", "/recruitment/" + a.id + "/note", E.formData(f)).then(function (r) { if (r.success) E.route(); else E.toast(r.message, true); }); };
    $$("[data-st]").forEach(function (b) { b.onclick = function () { var s = b.dataset.st; E.dialog({ title: s === "Rejected" ? "Reject " + a.fullName : "Mark as " + s, body: '<label class="f"><span>' + (s === "Rejected" ? "Reason (kept on the application)" : "Note (optional)") + '</span><textarea class="in" name="note"></textarea></label>', danger: s === "Rejected", submit: function (f) { return E.send("POST", "/recruitment/" + a.id + "/status", { status: s, note: f.note.value }); } }).then(function (r) { if (r) E.route(); }); }; });
    var b = $("[data-accept]"); if (b) b.onclick = function () {
      var mine = E.me.isDirector ? 0 : E.me.rank.order, ranks = x.ranks.filter(function (r) { return r.order > mine; });
      E.dialog({ title: "Accept " + a.fullName, body: '<div class="form"><label class="f"><span>Username for their account</span><input class="in" name="username" value="' + esc(a.username) + '" autocapitalize="none"></label><label class="f"><span>Starting rank</span><select class="in" name="rank">' + E.opts(ranks.map(function (r) { return [r.id, r.name]; }), ranks.length ? ranks[ranks.length - 1].id : "") + '</select></label><label class="f"><span>Note (optional)</span><input class="in" name="note"></label><p class="muted small" style="margin:0">An account is made and you get a one-time welcome link to send them on Discord. They choose their own password.</p></div>', ok: "Accept and make account", submit: function (f) { return E.send("POST", "/recruitment/" + a.id + "/accept", E.formData(f)); } })
        .then(function (r) { if (r) E.showLink("Welcome link for " + a.fullName, r.link).then(function () { E.route(); }); });
    };
  } });

  /* ---------- leave ---------- */
  E.page(/^\/ems\/leave$/, function () {
    var st = E.params().get("status") || "";
    return E.api("GET", "/leave" + (st ? "?status=" + st : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._leave = d;
      var mine = '<div class="card"><div class="spread"><h2 style="margin:0">My leave</h2><button class="btn pri" data-askleave>Request leave</button></div><p class="muted small">SOP §22: ask as early as you can. Over two weeks needs an Assistant Director or higher. Missing duty without approved leave may count as resigning.</p>' +
        (d.mine.length ? d.mine.map(function (l) { return '<div class="spread" style="border-top:1px solid var(--line);padding:8px 0;gap:10px"><span><b>' + range(l.from, l.to) + "</b> " + B(l.status) + ' <span class="muted small">' + l.days + " day" + (l.days === 1 ? "" : "s") + " · " + esc(l.reason) + (l.decisionNote ? " · " + esc(l.decisionNote) : "") + "</span></span>" + (["Pending", "Approved"].indexOf(l.status) >= 0 ? '<button class="btn sm" data-cancel="' + l.id + '">Cancel</button>' : "") + "</div>"; }).join("") : '<p class="muted">No leave yet.</p>') + "</div>";
      if (!d.staff) return '<div class="page-head"><div><h1>Leave</h1></div></div>' + mine;
      return '<div class="page-head"><div><h1>Leave</h1><p class="sub">' + d.away + " away today</p></div></div>" + mine + '<h2 style="margin:20px 0 10px">Everyone</h2>' + tabs("/ems/leave", st, [["", "Pending and approved"], ["past", "Past"], ["all", "All"]]) +
        E.table(["Member", "Days", "Reason", "Status", ""], d.items.map(function (l) {
          var act = "";
          if (l.status === "Pending" && d.canDecide && l.member.id !== E.me.id) act = (l.long && !d.canApproveLong ? '<span class="muted small">Needs Assistant Director+</span> ' : '<button class="btn sm pri" data-dec="approve" data-id="' + l.id + '">Approve</button> ') + '<button class="btn sm" data-dec="deny" data-id="' + l.id + '">Deny</button>';
          else if (l.status === "Approved" && d.canDecide && l.member.id !== E.me.id) act = '<button class="btn sm" data-cancel="' + l.id + '">Cancel</button>';
          return [who(l.member), range(l.from, l.to) + '<div class="muted small">' + l.days + " day" + (l.days === 1 ? "" : "s") + (l.long ? " · over 2 weeks" : "") + "</div>", esc(l.reason), B(l.status) + (l.decidedBy ? '<div class="muted small">' + esc(l.decidedBy.fullName) + "</div>" : ""), '<div class="row" style="justify-content:flex-end">' + act + "</div>"];
        }), E.empty("No leave here"));
    });
  }, { title: "Leave", after: function () {
    var b = $("[data-askleave]"); if (b) b.onclick = function () { var t = E.dayInput(); E.dialog({ title: "Request leave", body: '<div class="form"><div class="two"><label class="f"><span>First day</span><input class="in" type="date" name="from" min="' + t + '" value="' + t + '"></label><label class="f"><span>Last day</span><input class="in" type="date" name="to" min="' + t + '" value="' + t + '"></label></div><label class="f"><span>Reason</span><input class="in" name="reason" maxlength="600"></label></div>', ok: "Request", submit: function (f) { return E.send("POST", "/leave", E.formData(f)); } }).then(function (r) { if (r) { E.toast(r.message); E.route(); } }); };
    $$("[data-cancel]").forEach(function (b) { b.onclick = function () { E.confirm("Cancel this leave?", "If it has started, the member goes back to Active.", "Cancel leave", true).then(function (ok) { if (ok) E.api("POST", "/leave/" + b.dataset.cancel + "/cancel", {}).then(function (r) { E.toast(r.success ? "Cancelled." : r.message, !r.success); E.route(); }); }); }; });
    $$("[data-dec]").forEach(function (b) { b.onclick = function () { var dec = b.dataset.dec; E.dialog({ title: dec === "approve" ? "Approve leave" : "Deny leave", body: '<label class="f"><span>' + (dec === "approve" ? "Note (optional)" : "Reason") + '</span><input class="in" name="note"></label>', danger: dec === "deny", ok: dec === "approve" ? "Approve" : "Deny", submit: function (f) { return E.send("POST", "/leave/" + b.dataset.id + "/decide", { decision: dec, note: f.note.value }); } }).then(function (r) { if (r) E.route(); }); }; });
  } });

  /* ---------- promotions ---------- */
  E.page(/^\/ems\/promotions$/, function () {
    var st = E.params().get("status") || "";
    return Promise.all([E.api("GET", "/promotions" + (st ? "?status=" + st : "")), E.ranks()]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d);
      E._promo = { d: d, ranks: r[1] };
      return '<div class="page-head"><div><h1>Promotions</h1><p class="sub">SOP §20: time in rank, certification, performance with no unresolved strikes, and sign-off from someone at least one rank above the position. Nothing is automatic.</p></div>' + (E.can("hr.promotions.recommend") ? '<button class="btn pri" data-rec>Recommend someone</button>' : "") + "</div>" +
        '<div data-sugg></div>' + tabs("/ems/promotions", st, [["", "Waiting"], ["closed", "Decided"], ["all", "All"]]) +
        (d.items.length ? d.items.map(function (p) {
          var mineRec = p.recommendedById === E.me.id, ck = p.checks || {};
          return '<div class="card" style="margin-bottom:12px"><div class="spread" style="flex-wrap:wrap;gap:8px"><div><b>' + who(p.member) + "</b> " + E.rankChip(p.fromRank) + " → " + E.rankChip(p.toRank) + " " + B(p.status) + '<div class="muted small">Recommended by ' + esc(p.recommendedBy) + " · " + F.date(p.createdAt) + (p.decidedBy ? " · decided by " + esc(p.decidedBy.fullName) + (p.decisionNote ? ": " + esc(p.decisionNote) : "") : "") + "</div></div>" +
            (p.status === "Pending" ? '<div class="row">' + (d.canApprove ? '<button class="btn sm pri" data-pdec="approve" data-id="' + p.id + '">Approve</button><button class="btn sm" data-pdec="deny" data-id="' + p.id + '">Deny</button>' : "") + (mineRec || d.canApprove ? '<button class="btn sm ghost" data-pwd="' + p.id + '">Withdraw</button>' : "") + "</div>" : "") + "</div>" +
            '<p style="white-space:pre-line">' + esc(p.reason) + '</p><div class="row small" style="gap:14px;flex-wrap:wrap"><span>In rank <b>' + ck.daysInRank + " days</b></span><span>Duty, last 4 weeks <b>" + ck.hours28 + " h</b></span><span>Training <b>" + esc(ck.training || "–") + "</b></span><span>Active strikes " + (ck.activeStrikes ? E.badge(ck.activeStrikes, "bad") : "<b>0</b>") + "</span>" +
            p.scorecard.map(function (s) { return '<span class="muted">' + esc(s.label.split(" ")[0]) + " <b>" + s.score + "/5</b></span>"; }).join("") + "</div></div>";
        }).join("") : '<div class="card">' + E.empty("Nothing here") + "</div>");
    });
  }, { title: "Promotions", perms: ["hr.promotions", "hr.promotions.recommend"], after: function () {
    var x = E._promo; if (!x) return;
    var sg = $("[data-sugg]"); if (sg) E.api("GET", "/promotions/suggestions").then(function (s) {
      if (!s.success) return;
      if (!s.rulesSet) { sg.innerHTML = E.can("personnel.rank") || E.me.isDirector ? '<p class="muted small">Promotion suggestions: set promotion rules on each rank (Ranks → edit → days in rank, duty hours, certificates) and members who meet them are listed here.</p>' : ""; return; }
      var ready = s.items.filter(function (i) { return i.ready && !i.pending; }), close = s.items.filter(function (i) { return !i.ready && i.met / i.of >= 0.5; }).slice(0, 8);
      var line = function (i) { return '<div class="spread" style="border-top:1px solid var(--line);padding:8px 0;gap:8px;flex-wrap:wrap"><span><b>' + who(i.member) + "</b> " + E.rankChip(i.rank) + " → " + E.rankChip(i.next) + (i.pending ? " " + E.badge("recommended", "plain") : "") + '<br><span class="small">' + i.criteria.map(function (c) { return (c.ok ? "✓ " : "✗ ") + esc(c.label) + (c.need ? " " + c.have + " / " + c.need : ""); }).join(" · ") + "</span></span>" + (i.ready && !i.pending && E.can("hr.promotions.recommend") ? '<button class="btn sm" data-recfor="' + i.member.id + '" data-to="' + i.next.id + '">Recommend</button>' : "") + "</div>"; };
      sg.innerHTML = '<div class="card" style="margin-bottom:14px"><h2 style="margin:0">Ready for promotion</h2><p class="muted small" style="margin:4px 0">From each rank\'s promotion rules. A suggestion only: someone still recommends and an approver decides.</p>' + (ready.length ? ready.map(line).join("") : E.empty("Nobody meets their rank's rules yet")) + (close.length ? '<details><summary class="small" style="cursor:pointer;margin-top:8px">Close (' + close.length + ")</summary>" + close.map(line).join("") + "</details>" : "") + "</div>";
      $$("[data-recfor]", sg).forEach(function (bt) { bt.onclick = function () { E._recPre = { member: bt.dataset.recfor, toRank: bt.dataset.to }; var rb = $("[data-rec]"); if (rb) rb.click(); }; });
    });
    var b = $("[data-rec]"); if (b) b.onclick = function () {
      E.api("GET", "/members/pick").then(function (m) {
        var my = E.me.isDirector ? 0 : E.me.rank.order, people = (m.items || []).filter(function (u) { return u.status === "Active"; });
        E.dialog({ title: "Recommend a promotion", wide: true, body: '<div class="form"><div class="two"><label class="f"><span>Member</span><select class="in" name="member"><option value="">Choose…</option>' + E.opts(people.map(function (u) { return [u.id, u.fullName + " (" + u.rank.name + ")"]; })) + '</select></label><label class="f"><span>To rank</span><select class="in" name="toRank"></select></label></div><div id="pChecks" class="muted small"></div>' +
          '<label class="f"><span>Why (performance, evaluations, conduct)</span><textarea class="in" name="reason" rows="4"></textarea></label><div class="f"><span>Scorecard (1 = poor, 5 = excellent)</span>' + x.d.scorecard.map(function (s) { return '<div class="spread" style="border-top:1px solid var(--line);padding:6px 0;gap:10px"><span class="small">' + esc(s.label) + '</span><select class="in" name="sc_' + s.key + '" style="width:90px"><option value="">–</option>' + [1, 2, 3, 4, 5].map(function (n) { return "<option>" + n + "</option>"; }).join("") + "</select></div>"; }).join("") + "</div></div>",
          onOpen: function (f) { setTimeout(function () { var pr = E._recPre; E._recPre = null; if (pr && f.member.querySelector('option[value="' + pr.member + '"]')) { f.member.value = pr.member; f.member.onchange(); f.toRank.value = pr.toRank; } }); f.member.onchange = function () { var u = people.filter(function (p) { return p.id === f.member.value; })[0]; f.toRank.innerHTML = u ? E.opts(x.ranks.filter(function (r) { return r.order < u.rank.order && r.order >= my; }).reverse().map(function (r) { return [r.id, r.name]; })) : ""; if (u) E.api("GET", "/promotions/check/" + u.id).then(function (c) { if (c.success) $("#pChecks").innerHTML = "In rank " + c.checks.daysInRank + " days · duty in the last 4 weeks " + c.checks.hours28 + " h · training " + esc(c.checks.training || "none") + " · active strikes " + c.checks.activeStrikes + (c.requirements ? "<br>Rank requirements: " + esc(c.requirements) : ""); }); }; },
          ok: "Recommend", submit: function (f) { return E.send("POST", "/promotions", { member: f.member.value, toRank: f.toRank.value, reason: f.reason.value, scorecard: x.d.scorecard.map(function (s) { return { key: s.key, score: f["sc_" + s.key].value }; }) }); } })
          .then(function (r) { if (r) { E.toast(r.warnings && r.warnings.length ? r.warnings[0] : "Recommended. An approver decides.", !!(r.warnings && r.warnings.length)); E.route(); } });
      });
    };
    $$("[data-pdec]").forEach(function (b) { b.onclick = function () { var dec = b.dataset.pdec; E.dialog({ title: dec === "approve" ? "Approve the promotion" : "Deny the promotion", body: '<label class="f"><span>' + (dec === "approve" ? "Note (optional)" : "Reason") + '</span><input class="in" name="note"></label>' + (dec === "approve" ? '<p class="muted small">Their rank changes now. A call-sign position of the old rank is freed.</p>' : ""), danger: dec === "deny", ok: dec === "approve" ? "Approve" : "Deny", submit: function (f) { return E.send("POST", "/promotions/" + b.dataset.id + "/decide", { decision: dec, note: f.note.value }); } }).then(function (r) { if (r) { E.toast(r.message); E.route(); } }); }; });
    $$("[data-pwd]").forEach(function (b) { b.onclick = function () { E.api("POST", "/promotions/" + b.dataset.pwd + "/withdraw", {}).then(function (r) { E.toast(r.success ? "Withdrawn." : r.message, !r.success); E.route(); }); }; });
  } });

  /* ---------- discipline ---------- */
  var discRow = function (d, withMember) { return '<div style="border-top:1px solid var(--line);padding:10px 0"><div class="spread" style="gap:8px;flex-wrap:wrap"><span>' + (withMember ? "<b>" + who(d.member) + "</b> · " : "") + "<b>" + esc(d.kind) + "</b>" + (d.points ? " " + E.badge(d.points + " point" + (d.points === 1 ? "" : "s"), "bad") : "") + " " + B(d.status) + (d.appeal ? " " + E.badge("Appeal: " + d.appeal.status, d.appeal.status === "Pending" ? "warn" : KIND[d.appeal.status]) : "") + '</span><span class="muted small">' + F.date(d.createdAt) + " · by " + esc(d.issuedBy) + (d.expiresAt ? " · until " + F.date(d.expiresAt) : "") + "</span></div>" +
    '<p style="margin:6px 0;white-space:pre-line">' + esc(d.reason) + "</p>" + (d.appeal ? '<div class="msg small"><b>Appeal</b> (' + F.date(d.appeal.at) + "): " + esc(d.appeal.text) + (d.appeal.note ? "<br><b>" + esc(d.appeal.status) + "</b> by " + esc(d.appeal.decidedBy) + ": " + esc(d.appeal.note) : "") + "</div>" : "") + '<div class="row" style="margin-top:6px">' + (d.canAppeal ? '<button class="btn sm" data-appeal="' + d.id + '">Appeal</button>' : "") + (withMember && E.can("hr.discipline") && d.appeal && d.appeal.status === "Pending" ? '<button class="btn sm pri" data-adec="' + d.id + '">Decide appeal</button>' : "") + (withMember && E.can("hr.discipline") && d.status === "Active" ? '<button class="btn sm ghost" data-dst="' + d.id + '">Expire / overturn</button>' : "") + "</div></div>"; };
  E.page(/^\/ems\/discipline$/, function () {
    var st = E.params().get("status") || "";
    return E.api("GET", "/discipline" + (st === "appeals" ? "?appeals=1" : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._disc = d;
      return '<div class="page-head"><div><h1>Discipline</h1><p class="sub">Private: only the member, discipline staff and the Director see these. SOP §23 strike points: 1 — suspension of position, 2 — suspension or demotion, 3 — removal. Actions on status or rank are separate decisions.</p></div><button class="btn pri" data-issue>' + (d.full ? "New record" : "Give a verbal warning") + "</button></div>" +
        (d.full ? tabs("/ems/discipline", st, [["", "All records"], ["appeals", "Appeals waiting"]]) : '<p class="muted small">You can give verbal warnings and see the ones you gave. Report anything more serious up the chain of command (SOP §24).</p>') +
        '<div class="card">' + (d.items.length ? d.items.map(function (x) { return discRow(x, true); }).join("") : E.empty("No records")) + "</div>";
    });
  }, { title: "Discipline", perms: ["hr.discipline", "hr.discipline.limited"], after: function () { wireDisc(); } });
  function wireDisc() {
    var d = E._disc, b = $("[data-issue]");
    if (b && d) b.onclick = function () {
      E.api("GET", "/members/pick").then(function (m) {
        var people = m.items || [];
        E.dialog({ title: d.full ? "New discipline record" : "Verbal warning", body: '<div class="form"><label class="f"><span>Member</span><select class="in" name="member"><option value="">Choose…</option>' + E.opts(people.map(function (u) { return [u.id, u.fullName + " (" + u.rank.name + ")"]; })) + '</select></label><div class="two"><label class="f"><span>Type</span><select class="in" name="kind">' + E.opts(d.kinds.map(function (k) { return [k, k]; })) + '</select></label><label class="f"><span>Strike points</span><select class="in" name="points">' + E.opts([["1", "1"], ["2", "2"], ["3", "3"]]) + '</select></label></div><div class="two"><label class="f"><span>Incident date (optional)</span><input class="in" type="date" name="incidentAt" max="' + E.dayInput() + '"></label><label class="f"><span>Expires (optional)</span><input class="in" type="date" name="expiresAt"></label></div><label class="f"><span>What happened, and why this action</span><textarea class="in" name="reason" rows="4"></textarea></label><p class="muted small" style="margin:0">The member sees this record and can appeal it in writing within 14 days.</p></div>',
          onOpen: function (f) { var sync = function () { f.points.closest("label").hidden = f.kind.value !== "Strike"; }; f.kind.onchange = sync; sync(); },
          ok: "Save record", submit: function (f) { var x = E.formData(f); if (x.kind !== "Strike") delete x.points; return E.send("POST", "/discipline", x); } })
          .then(function (r) { if (r) { if (r.guidance) E.dialog({ title: "Strike points now: " + r.points, body: "<p style='margin:0'>" + esc(r.guidance) + "</p>", ok: false, cancel: "OK" }); E.route(); } });
      });
    };
    $$("[data-appeal]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Appeal this record", body: '<div class="form"><p style="margin:0" class="muted small">SOP §24: appeals go in writing to the Director and are reviewed by command not involved in the decision where possible. The result is final, and you can appeal once.</p><label class="f"><span>Your appeal</span><textarea class="in" name="text" rows="6"></textarea></label></div>', ok: "Send appeal", submit: function (f) { return E.send("POST", "/discipline/" + b.dataset.appeal + "/appeal", { text: f.text.value }); } }).then(function (r) { if (r) { E.toast(r.message); E.route(); } }); }; });
    $$("[data-adec]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Decide the appeal", body: '<div class="form"><label class="f"><span>Decision</span><select class="in" name="decision"><option value="uphold">Uphold the record</option><option value="overturn">Overturn the record</option></select></label><label class="f"><span>Explanation (the member sees it)</span><textarea class="in" name="note"></textarea></label><p class="muted small" style="margin:0">This decision is final.</p></div>', submit: function (f) { return E.send("POST", "/discipline/" + b.dataset.adec + "/appeal/decide", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); }; });
    $$("[data-dst]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Close this record", body: '<div class="form"><label class="f"><span>Change</span><select class="in" name="status"><option>Expired</option><option>Overturned</option></select></label><label class="f"><span>Reason</span><input class="in" name="note"></label></div>', submit: function (f) { return E.send("POST", "/discipline/" + b.dataset.dst + "/status", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); }; });
  }
  E.page(/^\/ems\/my-record$/, function () {
    return E.api("GET", "/discipline/me").then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._disc = null;
      return '<div class="page-head"><div><h1>My record</h1><p class="sub">Only you, discipline staff and the Director can see this. Active strike points: <b>' + d.points + "</b></p></div></div>" + '<div class="card">' + (d.items.length ? d.items.map(function (x) { return discRow(x, false); }).join("") : E.empty("Nothing on your record", "Keep it that way.")) + "</div>";
    });
  }, { title: "My record", after: function () { wireDisc(); } });
  E.memberSections.push({ show: function (m) { return E.can("hr.discipline") && m.id !== E.me.id; }, html: function (m) {
    return E.api("GET", "/discipline?member=" + m.id).then(function (d) { return d.success ? '<div class="card"><div class="spread"><h2 style="margin:0">Discipline</h2>' + (d.points ? E.badge(d.points + " active strike point" + (d.points === 1 ? "" : "s"), "bad") : '<span class="muted small">No active strikes</span>') + "</div>" + (d.items.length ? d.items.slice(0, 5).map(function (x) { return discRow(x, false); }).join("") : '<p class="muted">No records.</p>') + '<a class="small" href="/ems/discipline">All discipline</a></div>' : ""; });
  } });

  /* ---------- calendar ---------- */
  var tz = function () { return (E.hospital && E.hospital.timezone) || "Asia/Kolkata"; };
  var ym = function () { var p = E.params().get("m"); if (/^\d{4}-\d{2}$/.test(p || "")) return p; return E.dayInput().slice(0, 7); };
  var nextDay = function (k) { var d = new Date(k + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
  var shiftMonth = function (m, n) { var y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + n; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12; return y + "-" + String(mo + 1).padStart(2, "0"); };
  E.page(/^\/ems\/calendar$/, function () {
    var m = ym(), first = E.fromInput(m + "-01T00:00"), next = E.fromInput(shiftMonth(m, 1) + "-01T00:00");
    var start = new Date(new Date(first) - 7 * 864e5), end = new Date(new Date(next).getTime() + 7 * 864e5);
    return E.api("GET", "/calendar?from=" + start.toISOString() + "&to=" + end.toISOString()).then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._cal = d;
      var byDay = {}, add = function (k, h) { (byDay[k] = byDay[k] || []).push(h); };
      d.items.forEach(function (x) {
        if (x.type === "leave") { for (var k = x.from; k <= x.to; k = nextDay(k)) add(k, '<span class="ev leave" title="' + esc(x.title) + '">' + esc(x.title) + "</span>"); return; }
        var k = E.dayInput(new Date(x.startsAt)), t = F.time(x.startsAt);
        if (x.type === "shift") add(k, '<a class="ev shift" href="/ems/shifts">' + t + " " + esc(x.title) + (x.going ? " ✓" : "") + "</a>");
        else add(k, '<a class="ev ' + (x.cancelled ? "off" : x.kind.toLowerCase()) + '" href="/ems/calendar/' + x.id + '">' + t + " " + esc(x.title) + (x.rsvp === "yes" ? " ✓" : "") + "</a>");
      });
      // Monday-first grid in the hospital's timezone
      var y = +m.slice(0, 4), mo = +m.slice(5, 7), days = new Date(Date.UTC(y, mo, 0)).getUTCDate(), wd = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7, today = E.dayInput(), cells = "";
      for (var i = 0; i < wd; i++) cells += '<div class="day pad"></div>';
      for (var dd = 1; dd <= days; dd++) { var key = m + "-" + String(dd).padStart(2, "0"); cells += '<div class="day' + (key === today ? " today" : "") + '"><span class="n">' + dd + "</span>" + (byDay[key] || []).join("") + "</div>"; }
      var title = new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
      return '<div class="page-head"><div><h1>Calendar</h1><p class="sub">Times in ' + esc(E.tzName ? E.tzName() : tz()) + "</p></div>" + (d.canManage ? '<button class="btn pri" data-newev>New meeting or training</button>' : "") + "</div>" +
        '<div class="card"><div class="spread" style="margin-bottom:10px"><a class="btn sm" href="/ems/calendar?m=' + shiftMonth(m, -1) + '">←</a><b>' + title + '</b><a class="btn sm" href="/ems/calendar?m=' + shiftMonth(m, 1) + '">→</a></div><div class="cal"><div class="wd">Mon</div><div class="wd">Tue</div><div class="wd">Wed</div><div class="wd">Thu</div><div class="wd">Fri</div><div class="wd">Sat</div><div class="wd">Sun</div>' + cells + '</div><p class="muted small" style="margin:10px 0 0"><span class="ev meeting">Meeting</span> <span class="ev training">Training</span> <span class="ev event">Event</span> <span class="ev shift">Shift</span> <span class="ev leave">Leave</span></p></div>';
    });
  }, { title: "Calendar", after: function () {
    var b = $("[data-newev]"); if (b) b.onclick = function () { eventDialog(); };
  } });
  function eventDialog(ev) {
    Promise.all([E.ranks(), E.departments()]).then(function (r) {
      var e = ev || { kind: "Meeting", ranks: [], required: false }, day = E.dayInput();
      E.dialog({ title: ev ? "Edit " + ev.title : "New meeting or training", wide: true, body: '<div class="form"><div class="two"><label class="f"><span>Title</span><input class="in" name="title" value="' + esc(e.title || "") + '"></label><label class="f"><span>Type</span><select class="in" name="kind">' + E.opts([["Meeting", "Meeting"], ["Training", "Training session"], ["Event", "Event"], ["Other", "Other"]], e.kind) + '</select></label></div>' +
        '<div class="two"><label class="f"><span>Starts</span><input class="in" type="datetime-local" name="startsAt" value="' + (e.startsAt ? E.toInput(e.startsAt) : day + "T20:00") + '"></label><label class="f"><span>Ends</span><input class="in" type="datetime-local" name="endsAt" value="' + (e.endsAt ? E.toInput(e.endsAt) : day + "T21:00") + '"></label></div>' +
        '<label class="f"><span>Where</span><input class="in" name="location" value="' + esc(e.location || "") + '" placeholder="e.g. Pillbox briefing room, Discord stage"></label><label class="f"><span>Details</span><textarea class="in" name="description">' + esc(e.description || "") + '</textarea></label>' +
        '<div class="two"><div class="f"><span>For ranks (none ticked = everyone)</span><div class="checks" style="max-height:150px;overflow:auto">' + r[0].map(function (x) { return '<label class="check"><input type="checkbox" name="rk" value="' + x.id + '"' + (e.ranks.indexOf(x.id) >= 0 ? " checked" : "") + "> <span>" + esc(x.name) + "</span></label>"; }).join("") + '</div></div><div class="stack"><label class="f"><span>Department only (optional)</span><select class="in" name="department"><option value="">Everyone</option>' + E.opts(r[1].map(function (x) { return [x.id, x.name]; }), e.department || "") + '</select></label><label class="check"><input type="checkbox" name="required"' + (e.required ? " checked" : "") + "> <span>Attendance required</span></label></div></div></div>",
        ok: ev ? "Save" : "Create",
        submit: function (f) { var x = { title: f.title.value, kind: f.kind.value, startsAt: E.fromInput(f.startsAt.value), endsAt: E.fromInput(f.endsAt.value), location: f.location.value, description: f.description.value, department: f.department.value || null, required: f.required.checked, ranks: $$("[name=rk]:checked", f).map(function (c) { return c.value; }) }; return E.send(ev ? "PUT" : "POST", ev ? "/events/" + ev.id : "/events", x); } })
        .then(function (res) { if (res) E.go("/ems/calendar/" + res.event.id); });
    });
  }
  E.page(/^\/ems\/calendar\/([a-f0-9]{24})$/, function (id) {
    return E.api("GET", "/events/" + id).then(function (d) {
      if (!d.success) return E.errorBox(d);
      var e = d.event, past = new Date(e.endsAt) < new Date(), started = new Date(e.startsAt) <= new Date(); E._ev = d;
      var rsvp = !e.cancelled && !past ? '<div class="row">' + [["yes", "Going"], ["maybe", "Maybe"], ["no", "Can't go"]].map(function (a) { return '<button class="btn' + (e.rsvp === a[0] ? " pri" : "") + '" data-rsvp="' + a[0] + '">' + a[1] + "</button>"; }).join("") + "</div>" : "";
      var att = d.audience && started ? '<div class="card"><div class="spread"><h2 style="margin:0">Attendance</h2><button class="btn sm pri" data-saveatt>Save</button></div>' + d.audience.map(function (u) { return '<label class="check" style="display:flex;padding:5px 0;border-top:1px solid var(--line);margin:0"><input type="checkbox" name="att" value="' + u.id + '"' + (e.attendedIds.indexOf(u.id) >= 0 ? " checked" : "") + "> <span>" + esc(u.fullName) + ' <span class="muted small">' + esc(u.callSign) + "</span></span></label>"; }).join("") + "</div>" : "";
      var answers = d.event.rsvps ? '<div class="card"><h2>Replies</h2>' + (e.rsvps.length ? e.rsvps.map(function (r) { return '<div class="spread small" style="padding:4px 0">' + esc(r.name) + " " + E.badge({ yes: "Going", no: "Can't go", maybe: "Maybe" }[r.answer], r.answer === "yes" ? "good" : r.answer === "no" ? "bad" : "plain") + "</div>"; }).join("") : '<p class="muted">No replies yet.</p>') + "</div>" : "";
      return '<div class="page-head"><div><h1>' + esc(e.title) + " " + E.badge(e.kind, "plain") + (e.required ? " " + E.badge("Required", "warn") : "") + (e.cancelled ? " " + E.badge("Cancelled", "bad") : "") + '</h1><p class="sub">' + F.dt(e.startsAt) + " – " + F.time(e.endsAt) + (e.location ? " · " + esc(e.location) : "") + "</p></div>" + (d.audience && !e.cancelled ? '<div class="row"><button class="btn" data-editev>Edit</button><button class="btn bad" data-cancelev>Cancel event</button></div>' : "") + "</div>" +
        '<div class="grid g2" style="align-items:start"><div class="stack"><div class="card">' + (e.description ? '<p style="white-space:pre-line;margin-top:0">' + esc(e.description) + "</p>" : "") + '<p class="muted small">' + e.counts.yes + " going · " + e.counts.maybe + " maybe · " + e.counts.no + " can't" + (started ? " · " + e.attended + " attended" : "") + (e.iAttended ? " · you attended" : "") + "</p>" + rsvp + "</div>" + answers + "</div>" + att + "</div>";
    });
  }, { title: "Event", crumbs: [["/ems/calendar", "Calendar"]], after: function () {
    var d = E._ev; if (!d) return; var e = d.event;
    $$("[data-rsvp]").forEach(function (b) { b.onclick = function () { E.api("POST", "/events/" + e.id + "/rsvp", { answer: b.dataset.rsvp }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); E.route(); }); }; });
    var b;
    if ((b = $("[data-editev]"))) b.onclick = function () { eventDialog(e); };
    if ((b = $("[data-cancelev]"))) b.onclick = function () { E.confirm("Cancel " + e.title + "?", "It stays on the calendar, marked cancelled.", "Cancel event", true).then(function (ok) { if (ok) E.api("POST", "/events/" + e.id + "/cancel", {}).then(function () { E.route(); }); }); };
    if ((b = $("[data-saveatt]"))) b.onclick = function () { E.api("PUT", "/events/" + e.id + "/attendance", { attended: $$("[name=att]:checked").map(function (c) { return c.value; }) }).then(function (r) { E.toast(r.success ? "Attendance saved." : r.message, !r.success); if (r.success) E.route(); }); };
  } });
})();
