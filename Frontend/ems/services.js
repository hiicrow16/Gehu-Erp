/* EMS Command: weekly pay, citizens' medical certificate requests, and the installable app with push notifications.
   API: /pay*, /medical-request*, /push* (Backend/routes/ems/pay.js, applicants.js, pushapi.js). */
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc, F = E.fmt;
  var tabs = function (base, cur, list) { return '<div class="tabs">' + list.map(function (x) { return '<a href="' + base + (x[0] ? "?status=" + x[0] : "") + '" class="' + (cur === x[0] ? "on" : "") + '">' + x[1] + "</a>"; }).join("") + "</div>"; };
  var money = function (n) { return (Math.round(Number(n || 0) * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 }); };

  E.navItem({ group: "HR", href: "/ems/pay", label: "Pay", icon: "file", show: function () { return E.can("hr.pay"); } });
  E.navItem({ group: "Operations", href: "/ems/medical-requests", label: "Certificate requests", icon: "file", show: function () { return E.can("med.requests"); } });

  /* ======================= weekly pay ======================= */
  E.page(/^\/ems\/pay$/, function () {
    var wk = E.params().get("week") || "";
    return E.api("GET", "/pay" + (wk ? "?week=" + wk : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._pay = d; var r = d.run, draft = r.status === "Draft", preview = r.status === "Preview";
      var shift = function (n) { var t = new Date(d.week.start + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n * 7); return t.toISOString().slice(0, 10); };
      return '<div class="page-head"><div><h1>Pay</h1><p class="sub">Verified duty hours × each rank\'s pay per hour. A pay run is a draft until approved; nothing is paid by itself. Pay people in the city from the payout file.</p></div></div>' +
        (d.noRate ? '<div class="msg">No rank has a pay rate yet. Set "pay per verified duty hour" on each rank (Ranks → edit).</div>' : "") +
        '<div class="card" style="margin-bottom:14px"><div class="spread" style="flex-wrap:wrap;gap:8px"><div class="row"><a class="btn sm ghost" href="/ems/pay?week=' + shift(-1) + '">← Week before</a><b>Week of ' + F.date(d.week.from) + "</b>" + E.badge(r.status, r.status === "Paid" ? "good" : r.status === "Approved" ? "good" : r.status === "Draft" ? "warn" : "plain") + '<a class="btn sm ghost" href="/ems/pay?week=' + shift(1) + '">Week after →</a></div><div class="row">' +
        (preview || draft ? (d.week.done ? '<button class="btn" data-pdraft>' + (draft ? "Recount hours" : "Save as draft") + "</button>" : '<span class="muted small">The week isn\'t over yet: this is a live preview.</span>') : "") +
        (draft && r.canApprove ? '<button class="btn pri" data-pact="approve">Approve</button>' : "") + (r.status === "Approved" && r.canApprove ? '<button class="btn" data-pact="reopen">Reopen</button><button class="btn pri" data-pact="paid">Mark paid</button>' : "") +
        (r.id ? '<a class="btn" download href="/ems/api/v1/pay/' + r.id + '/export.xlsx">Excel</a>' : "") + (r.id && (r.status === "Approved" || r.status === "Paid") ? '<a class="btn" download href="/ems/api/v1/pay/' + r.id + '/payout.csv">Payout file</a>' : "") + "</div></div>" +
        '<p class="muted small" style="margin:6px 0 0">Total <b>' + money(r.total) + "</b> for " + r.lines.length + " member" + (r.lines.length === 1 ? "" : "s") + (r.approvedByName ? " · approved by " + esc(r.approvedByName) + " " + F.dt(r.approvedAt) : "") + (r.paidByName ? " · paid by " + esc(r.paidByName) + " " + F.dt(r.paidAt) : "") + "</p></div>" +
        E.table(["Member", "Rank", "Citizen ID", "Hours", "Rate", "Earned", "Adjustment", "Pay", ""], r.lines.map(function (l) {
          return [esc(l.name) + ' <span class="muted small mono">' + esc(l.emsId) + "</span>", esc(l.rank), l.citizenIds.length ? '<span class="mono small">' + esc(l.citizenIds.join(", ")) + "</span>" : '<span class="muted small">not linked</span>', l.hours, money(l.rate), money(l.amount),
            l.adjust ? money(l.adjust) + ' <span class="muted small">' + esc(l.note) + "</span>" : "–", "<b>" + money(l.pay) + "</b>", draft ? '<button class="btn sm ghost" data-padj="' + l.user + '">Adjust</button>' : ""];
        }), E.empty("Nobody has verified duty hours this week")) +
        (d.runs.length ? '<h2 style="margin:20px 0 8px">Recent pay runs</h2><div class="card">' + d.runs.map(function (x) { return '<a class="hit" style="display:flex;justify-content:space-between;gap:12px" href="/ems/pay?week=' + x.weekStart + '"><span>Week of ' + esc(x.weekStart) + "</span><span>" + money(x.total) + " " + E.badge(x.status, x.status === "Draft" ? "warn" : "good") + "</span></a>"; }).join("") + "</div>" : "");
    });
  }, { title: "Pay", perm: "hr.pay", after: function () {
    var d = E._pay; if (!d) return; var r = d.run;
    var b = $("[data-pdraft]"); if (b) b.onclick = function () { E.busy(b, true); E.api("POST", "/pay", { week: d.week.start }).then(function (x) { E.toast(x.success ? "Saved as a draft." : x.message, !x.success); E.route(); }); };
    $$("[data-pact]").forEach(function (bt) { bt.onclick = function () {
      var act = bt.dataset.pact, txt = { approve: ["Approve this week's pay?", "Total " + money(r.total) + ". After approval the payout file can be downloaded. Nothing is paid by itself."], paid: ["Mark as paid?", "Do this once everyone has been paid in the city."], reopen: ["Reopen the pay run?", "It goes back to a draft so hours and adjustments can change."] }[act];
      E.confirm(txt[0], txt[1], bt.textContent).then(function (ok) { if (ok) E.api("POST", "/pay/" + r.id + "/" + act, {}).then(function (x) { E.toast(x.success ? "Done." : x.message, !x.success); E.route(); }); });
    }; });
    $$("[data-padj]").forEach(function (bt) { bt.onclick = function () {
      var l = r.lines.filter(function (y) { return y.user === bt.dataset.padj; })[0];
      E.dialog({ title: "Adjust pay: " + l.name, body: '<div class="form"><label class="f"><span>Adjustment (minus to take off)</span><input class="in" type="number" step="0.01" name="adjust" value="' + (l.adjust || 0) + '"></label><label class="f"><span>Why (kept on the pay run)</span><input class="in" name="note" maxlength="200" value="' + esc(l.note) + '"></label></div>',
        submit: function (f) { return E.send("PUT", "/pay/" + r.id + "/line", { user: l.user, adjust: Number(f.adjust.value || 0), note: f.note.value }); } }).then(function (x) { if (x) E.route(); });
    }; });
  } });

  /* ======================= citizens: medical certificates ======================= */
  E.page(/^\/ems\/medical$/, function () {
    return E.api("GET", "/medical-request", undefined, { quiet: true }).then(function (d) {
      if (!d.success) return E.authCard(E.errorBox(d));
      if (d.hospital) E.hospital = E.hospital || d.hospital;
      if (!d.open) return E.authCard('<h2 style="margin:0 0 8px">Not available</h2><p class="muted">Certificate requests are closed right now.</p>');
      E._medcap = d.captcha;
      return E.authCard('<h2 style="margin:0 0 6px">Request a medical certificate</h2><p class="muted small">For a job, a licence or a police application. A doctor contacts you to arrange an examination, then issues the certificate. Anyone can check it with its code.</p>' +
        '<form class="form" id="medF" novalidate><label class="f"><span>Character\'s full name (printed on the certificate)</span><input class="in" name="name" required maxlength="80"></label>' +
        '<label class="f"><span>Certificate</span><select class="in" name="kind">' + E.opts(d.kinds.map(function (k) { return [k, k]; })) + "</select></label>" +
        '<label class="f"><span>What is it for?</span><input class="in" name="purpose" maxlength="600" placeholder="e.g. LSPD application, taxi job, pilot licence"></label>' +
        '<div class="two"><label class="f"><span>Discord username</span><input class="in" name="discordName" maxlength="40"></label><label class="f"><span>or in-city phone number</span><input class="in" name="phone" maxlength="30"></label></div>' +
        '<input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
        '<div class="f"><span>Type the letters in the picture</span><div class="row"><span class="cap" id="medCap">' + d.captcha.svg + '</span><input class="in" name="captcha" autocomplete="off" autocapitalize="characters" style="max-width:160px"></div></div>' +
        '<div class="msg bad" data-err hidden></div><button class="btn pri" style="justify-content:center">Send request</button><p class="muted small" style="margin:0"><a href="/ems/verify">Check a certificate</a></p></form>');
    });
  }, { public: true, title: "Medical certificate", after: function () {
    var f = $("#medF"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault(); var d = E.formData(f), err = $("[data-err]", f), btn = $("button", f);
      d.captchaToken = E._medcap && E._medcap.token; E.busy(btn, true); err.hidden = true;
      E.api("POST", "/medical-request", d, { quiet: true }).then(function (r) {
        E.busy(btn, false);
        if (r.success) { f.outerHTML = '<div class="msg good"><b>' + esc(r.ref) + "</b><br>" + esc(r.message) + '</div><p><a class="btn pri" href="' + esc(r.statusUrl) + '">Follow my request</a></p><p class="muted small mono" style="word-break:break-all">' + esc(location.origin + r.statusUrl) + "</p>"; return; }
        err.textContent = r.message; err.hidden = false;
        E.api("GET", "/medical-request", undefined, { quiet: true }).then(function (n) { if (n.captcha) { E._medcap = n.captcha; $("#medCap").innerHTML = n.captcha.svg; f.captcha.value = ""; } });
      });
    };
  } });
  E.page(/^\/ems\/medical\/status\/([A-Za-z0-9_-]{20,60})$/, function (key) {
    return E.api("GET", "/medical-request/status/" + key, undefined, { quiet: true }).then(function (d) {
      if (!d.success) return E.authCard('<h2 style="margin:0 0 8px">Link not valid</h2><p class="muted">' + esc(d.message || "") + "</p>");
      var m = d.request;
      return E.authCard('<h2 style="margin:0 0 4px">' + esc(m.kind) + '</h2><p class="muted small">' + esc(m.ref) + " · " + esc(m.name) + " · sent " + F.date(m.createdAt) + "</p>" +
        ({ New: '<p>Waiting for a doctor. They will contact you to arrange the examination.</p>', Scheduled: '<div class="msg"><b>Examination arranged</b><br>' + esc(m.appointment) + "</div>", Declined: '<div class="msg bad">Declined.' + (m.note ? "<br>" + esc(m.note) : "") + "</div>", Cancelled: '<div class="msg">Cancelled.</div>' }[m.status] || "") +
        (m.status === "Issued" ? '<div class="msg good"><b>Issued.</b> Certificate code <b class="mono">' + esc(m.certCode) + '</b></div><p><a class="btn" href="/ems/verify/' + esc(m.certCode.replace(/[^A-Z0-9]/gi, "")) + '">Show the certificate check</a></p>' : ""));
    });
  }, { public: true, title: "My certificate request" });

  E.page(/^\/ems\/medical-requests$/, function () {
    var st = E.params().get("status") || "";
    return E.api("GET", "/medical-requests" + (st ? "?status=" + st : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._medreq = d;
      return '<div class="page-head"><div><h1>Certificate requests</h1><p class="sub">Citizens ask from the public form (<a href="/ems/medical" target="_blank">' + esc(location.host) + '/ems/medical</a>). Arrange the examination, then issue the certificate; the citizen sees the code on their status link.</p></div></div>' +
        tabs("/ems/medical-requests", st, [["", "Open"], ["closed", "Closed"], ["all", "All"]]) +
        (d.items.length ? d.items.map(function (m) {
          var open = m.status === "New" || m.status === "Scheduled";
          return '<div class="card" style="margin-bottom:10px"><div class="spread" style="flex-wrap:wrap;gap:8px"><div><b>' + esc(m.name) + "</b> · " + esc(m.kind) + " " + E.badge(m.status, m.status === "Issued" ? "good" : m.status === "Declined" ? "bad" : m.status === "Scheduled" ? "warn" : "plain") +
            '<div class="muted small"><span class="mono">' + esc(m.ref) + "</span> · " + F.ago(m.createdAt) + (m.discordName ? " · Discord " + esc(m.discordName) : "") + (m.phone ? " · phone " + esc(m.phone) : "") + (m.handledBy ? " · " + esc(m.handledBy) : "") + "</div></div>" +
            (open ? '<div class="row"><button class="btn sm" data-mact="schedule" data-id="' + m.id + '">Arrange</button><button class="btn sm pri" data-mact="issue" data-id="' + m.id + '">Issue</button><button class="btn sm bad" data-mact="decline" data-id="' + m.id + '">Decline</button></div>' : "") + "</div>" +
            '<p class="small" style="margin:6px 0 0">For: ' + esc(m.purpose) + "</p>" + (m.appointment ? '<p class="small" style="margin:4px 0 0">Examination: ' + esc(m.appointment) + "</p>" : "") + (m.certCode ? '<p class="small" style="margin:4px 0 0">Certificate <span class="mono">' + esc(m.certCode) + "</span> · " + esc(m.note) + "</p>" : m.status === "Declined" ? '<p class="small muted">' + esc(m.note) + "</p>" : "") + "</div>";
        }).join("") : '<div class="card">' + E.empty("No requests") + "</div>");
    });
  }, { title: "Certificate requests", perm: "med.requests", after: function () {
    $$("[data-mact]").forEach(function (b) { b.onclick = function () {
      var act = b.dataset.mact, body = {
        schedule: '<label class="f"><span>When and where (the citizen sees this)</span><input class="in" name="appointment" maxlength="200" placeholder="e.g. Saturday 21:00, Pillbox ground floor"></label>',
        issue: '<div class="form"><label class="f"><span>Result of the examination (printed on the certificate)</span><textarea class="in" name="result" rows="3" maxlength="500" placeholder="e.g. Fit for duty. No conditions found."></textarea></label><label class="f"><span>Valid for (days, 0 = no end)</span><input class="in" type="number" name="validDays" min="0" max="730" value="90"></label></div>',
        decline: '<label class="f"><span>Reason (the citizen sees this)</span><textarea class="in" name="note" rows="3" maxlength="600"></textarea></label>' }[act];
      E.dialog({ title: { schedule: "Arrange the examination", issue: "Issue the certificate", decline: "Decline the request" }[act], body: body, ok: { schedule: "Save", issue: "Issue certificate", decline: "Decline" }[act],
        submit: function (f) { var x = { action: act }; ["appointment", "result", "validDays", "note"].forEach(function (k) { if (f[k]) x[k] = k === "validDays" ? Number(f[k].value || 0) : f[k].value; }); return E.send("POST", "/medical-requests/" + b.dataset.id, x); } })
        .then(function (r) { if (r) { E.toast(act === "issue" ? "Issued: " + r.request.certCode : "Saved."); E.route(); } });
    }; });
  } });

  /* ======================= installable app + push notifications ======================= */
  var pushOk = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("/ems/sw.js", { scope: "/ems/" }).catch(function () {}); });
  }
  var deferredInstall = null;
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferredInstall = e; });
  var b64 = function (s) { var p = "=".repeat((4 - (s.length % 4)) % 4), r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; };
  function mySub() { return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription().then(function (s) { return { reg: reg, sub: s }; }); }); }

  E.memberSections.push({ show: function (m) { return E.me && m.id === E.me.id; }, html: function () {
    var standalone = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches;
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return Promise.resolve(pushOk ? mySub().catch(function () { return {}; }) : {}).then(function (x) {
      var on = !!(x && x.sub), denied = pushOk && Notification.permission === "denied";
      return '<div class="card"><h2>App and notifications</h2>' +
        '<p class="muted small">Install EMS Command on your phone\'s home screen and get notifications for calls, approvals and announcements, even when the page is closed.</p>' +
        (standalone ? '<p class="small">' + E.badge("Installed", "good") + " You're using the installed app.</p>" : deferredInstall ? '<button class="btn" data-install>Install the app</button> ' : ios ? '<p class="small">On iPhone: tap <b>Share</b> → <b>Add to Home Screen</b>, then open EMS Command from the home screen to turn on notifications.</p>' : '<p class="small muted">To install: open your browser menu → <b>Install app</b> / <b>Add to Home screen</b>.</p>') +
        (!pushOk ? '<p class="small muted">' + (ios && !standalone ? "Notifications work once the app is on your home screen." : "This browser can't receive push notifications.") + "</p>" :
          denied ? '<div class="msg small">Notifications are blocked for this site. Allow them in your browser\'s site settings, then come back.</div>' :
          '<div class="row" style="margin-top:8px">' + (on ? E.badge("On for this device", "good") + ' <button class="btn sm" data-pushtest>Send a test</button><button class="btn sm ghost" data-pushoff>Turn off</button>' : '<button class="btn pri" data-pushon>Turn on notifications on this device</button>') + "</div>") +
        '<p class="muted small" style="margin-top:8px">Choose which kinds you get under your notification settings. Notifications show only a title and a short line, like the bell.</p></div>';
    });
  }, wire: function () {
    var inst = $("[data-install]"); if (inst) inst.onclick = function () { if (!deferredInstall) return; deferredInstall.prompt(); deferredInstall.userChoice.then(function () { deferredInstall = null; E.route(); }); };
    var on = $("[data-pushon]"); if (on) on.onclick = function () {
      E.busy(on, true);
      Notification.requestPermission().then(function (p) {
        if (p !== "granted") { E.busy(on, false); E.toast("Notifications weren't allowed.", true); return; }
        return Promise.all([E.api("GET", "/push"), navigator.serviceWorker.register("/ems/sw.js", { scope: "/ems/" }).then(function () { return navigator.serviceWorker.ready; })]).then(function (r) {
          return r[1].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(r[0].publicKey) });
        }).then(function (sub) { return E.api("POST", "/push/subscribe", { subscription: sub.toJSON(), device: navigator.userAgent.slice(0, 120) }); })
          .then(function (r) { E.toast(r.success ? "Notifications are on for this device." : r.message, !r.success); E.route(); });
      }).catch(function (e) { E.busy(on, false); E.toast("Couldn't turn on notifications: " + (e && e.message || e), true); });
    };
    var off = $("[data-pushoff]"); if (off) off.onclick = function () { mySub().then(function (x) { if (!x.sub) return E.route(); var ep = x.sub.endpoint; return x.sub.unsubscribe().then(function () { return E.api("POST", "/push/unsubscribe", { endpoint: ep }); }).then(function () { E.toast("Turned off for this device."); E.route(); }); }); };
    var t = $("[data-pushtest]"); if (t) t.onclick = function () { E.api("POST", "/push/test", {}).then(function (r) { E.toast(r.success ? (r.sent ? "Sent. It should appear in a few seconds." : "The push service didn't accept it. Turn notifications off and on again.") : r.message, !(r.success && r.sent)); }); };
  } });
})();
