// HIICROW EMS Command, Phase 2: duty clock, my duty, shifts, command dashboard, duty admin, departments, call-sign
// positions and the roster import. Every number shown comes from the server; nothing is estimated or made up.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc, F = E.fmt;

  /* ---------- a small SVG bar chart ---------- */
  E.barChart = function (items, o) {
    o = o || {}; var W = 640, H = o.h || 170, pad = 22, max = Math.max.apply(null, items.map(function (x) { return x.value; }).concat([o.min || 1]));
    var bw = (W - pad) / items.length, bars = items.map(function (x, i) {
      var h = Math.round((x.value / max) * (H - pad - 14)), y = H - pad - h, xx = Math.round(pad + i * bw + bw * 0.15);
      return '<g><title>' + esc(x.title || x.label + ": " + x.value) + '</title><rect x="' + xx + '" y="' + y + '" width="' + Math.max(2, Math.round(bw * 0.7)) + '" height="' + Math.max(h, x.value ? 2 : 0) + '" rx="3" fill="' + esc(x.color || "var(--pri)") + '"/>' +
        (o.labels !== false && (items.length <= 16 || i % 2 === 0) ? '<text x="' + (xx + bw * 0.35) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="11" fill="currentColor" opacity=".7">' + esc(x.label) + "</text>" : "") + "</g>";
    }).join("");
    var line = o.line ? '<line x1="' + pad + '" x2="' + W + '" y1="' + (H - pad - Math.round((o.line / max) * (H - pad - 14))) + '" y2="' + (H - pad - Math.round((o.line / max) * (H - pad - 14))) + '" stroke="var(--warn)" stroke-dasharray="4 4"/>' : "";
    return '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.label || "Chart") + '"><line x1="' + pad + '" x2="' + W + '" y1="' + (H - pad) + '" y2="' + (H - pad) + '" stroke="currentColor" opacity=".2"/>' + bars + line + "</svg>";
  };
  var dayLabel = function (k) { return String(+k.slice(8)); };
  var hrs = function (s) { return Math.round((s / 3600) * 10) / 10; };
  var bar = function (val, max) { var pc = max ? Math.min(100, Math.round((val / max) * 100)) : 0; return '<div class="progress" role="progressbar" aria-valuenow="' + pc + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + pc + '%;background:' + (pc >= 100 ? "var(--good)" : "var(--pri)") + '"></i></div>'; };

  /* ---------- live timers ---------- */
  var tick = 0;
  function timers() { clearInterval(tick); tick = setInterval(function () { $$("[data-since]").forEach(function (el) { el.textContent = F.hours((Date.now() - new Date(el.dataset.since)) / 1000 + (+el.dataset.base || 0)); }); }, 1000); E.onLeave(function () { clearInterval(tick); }); }

  /* ---------- the duty card on the dashboard ---------- */
  function dutyCard(d) {
    var open = d.open, w = d.week, away = !open && E.me && E.me.status === "On Leave";
    return '<div class="card" id="dutyCard"><div class="spread"><h2 style="margin:0">Duty</h2>' + (open ? E.badge("On duty", "good") : away ? E.badge("On leave", "info") : E.badge("Off duty", "plain")) + "</div>" +
      (away ? '<div class="msg" style="margin-top:10px">You\'re on approved leave' + (E.me.statusReason ? " (" + esc(E.me.statusReason.replace(/^Leave /, "")) + ")" : "") + '. Clocking in opens again when it ends. <a href="/ems/leave">My leave</a></div>' : "") +
      '<div class="duty-clock">' + (open ? '<div class="big" data-since="' + open.start + '">' + F.hours((Date.now() - new Date(open.start)) / 1000) + '</div><div class="muted small">since ' + F.time(open.start) + "</div>" : '<div class="big muted">–</div><div class="muted small">' + (away ? "Enjoy the break." : "Clock in when you start your shift.") + '</div>') + "</div>" +
      (away ? "" : '<button class="btn ' + (open ? "bad" : "pri") + '" data-clock style="width:100%;justify-content:center">' + (open ? "Clock out" : "Clock in") + "</button>") +
      '<div class="spread" style="margin-top:14px"><span class="muted small">This week</span><b><span ' + (open ? 'data-since="' + open.start + '" data-base="' + (w.seconds - (Date.now() - new Date(open.start)) / 1000) + '"' : "") + ">" + F.hours(w.seconds) + "</span>" + (w.minSeconds ? ' <span class="muted small">of ' + F.hours(w.minSeconds) + "</span>" : "") + "</b></div>" + (w.minSeconds ? bar(w.seconds, w.minSeconds) : '<p class="muted small" style="margin:4px 0 0">Your rank has no weekly minimum.</p>') +
      '<p class="muted small" style="margin:10px 0 4px">Last 14 days</p>' + E.barChart(d.daily.map(function (x) { return { label: dayLabel(x.day), value: hrs(x.seconds), title: F.date(x.day + "T12:00:00Z") + ": " + F.hours(x.seconds) }; }), { h: 110, label: "Hours on duty, last 14 days", min: 1 }) +
      '<div class="spread" style="margin-top:6px"><a href="/ems/duty" class="small">My duty log</a><span class="muted small">Sessions longer than ' + d.maxHours + " h close by themselves.</span></div></div>" +
      (d.shifts.length ? '<div class="card"><div class="spread"><h2 style="margin:0">My next shifts</h2><a href="/ems/shifts" class="small">All shifts</a></div>' + d.shifts.map(shiftLine).join("") + "</div>" : "");
  }
  function shiftLine(s) { return '<div class="spread" style="border-top:1px solid var(--line);padding:8px 0;margin-top:8px"><div><b>' + esc(s.title) + '</b><div class="muted small">' + F.dt(s.startsAt) + " – " + F.time(s.endsAt) + "</div></div>" + E.badge(s.members.length + (s.capacity ? "/" + s.capacity : "") + " going", s.full ? "warn" : "plain") + "</div>"; }
  E.dashboardCards.push(function () { return E.api("GET", "/duty/me").then(function (d) { return d.success ? dutyCard(d) : ""; }); });
  function wireClock() {
    var b = $("[data-clock]"); if (!b) return;
    b.onclick = function () {
      var on = /out/i.test(b.textContent); E.busy(b, true);
      E.api("POST", on ? "/duty/clock-out" : "/duty/clock-in").then(function (r) { E.toast(r.message || (r.success ? "Done." : "Couldn't."), !r.success); E.route(); });
    };
    timers();
  }
  E.ready.push(function (path) { if (path === "/ems/dashboard") wireClock(); });

  /* ---------- my duty log ---------- */
  E.navItem({ group: "Duty", href: "/ems/duty", label: "My duty", icon: "clock" });
  E.navItem({ group: "Duty", href: "/ems/shifts", label: "Shifts", icon: "cal" });
  E.navItem({ group: "Duty", href: "/ems/command", label: "Command dashboard", icon: "chart", show: function () { return E.canAny("duty.view", "personnel.view"); } });
  E.navItem({ group: "Duty", href: "/ems/duty/admin", label: "Duty records", icon: "log", show: function () { return E.can("duty.view"); } });
  function sessionRows(items, manage) {
    return items.map(function (s) {
      var flags = [s.open ? E.badge("On duty", "good") : "", s.autoClosed ? E.badge("Closed automatically", "warn") : "", s.source === "added" ? E.badge("Added by command", "info") : "", s.void ? E.badge("Removed", "bad") : "", s.corrections.length ? E.badge(s.corrections.length + " change" + (s.corrections.length > 1 ? "s" : ""), "plain") : ""].join(" ");
      return [F.date(s.start), F.time(s.start) + " – " + (s.open ? "now" : F.time(s.end)), s.open ? '<span data-since="' + s.start + '"></span>' : F.hours(s.seconds), flags + (s.corrections.length ? '<details class="small"><summary>History</summary>' + s.corrections.map(function (c) { return "<div>" + F.dt(c.at) + " · " + esc(c.byName) + ": " + esc(c.reason) + (c.before.start ? ' <span class="muted">(' + F.time(c.before.start) + "–" + F.time(c.before.end) + " → " + F.time(c.after.start) + "–" + F.time(c.after.end) + ")</span>" : "") + "</div>"; }).join("") + "</details>" : ""),
        manage && !s.open ? '<div class="row" style="justify-content:flex-end"><button class="btn sm" data-fix="' + s.id + '">Correct</button><button class="btn sm ' + (s.void ? "" : "bad") + '" data-void="' + s.id + '" data-on="' + (s.void ? "0" : "1") + '">' + (s.void ? "Restore" : "Remove") + "</button></div>" : ""];
    });
  }
  E.page(/^\/ems\/duty$/, function () {
    var p = E.params(), from = p.get("from") || "", to = p.get("to") || "";
    return Promise.all([E.api("GET", "/duty/me"), E.api("GET", "/duty/sessions?" + (from ? "from=" + from : "") + (to ? "&to=" + to : ""))]).then(function (r) {
      var me = r[0], s = r[1]; if (!s.success) return E.errorBox(s);
      return '<div class="page-head"><div><h1>My duty</h1><p class="sub">Times are in ' + esc(E.tzName()) + ". Weeks run Monday to Sunday.</p></div></div>" +
        '<div class="grid g3"><div class="stat"><span>Today</span><b>' + F.hours(me.today) + '</b></div><div class="stat"><span>This week</span><b>' + F.hours(me.week.seconds) + "</b>" + (me.week.minSeconds ? "<small>minimum " + F.hours(me.week.minSeconds) + "</small>" : "") + '</div><div class="stat"><span>Shown below</span><b>' + F.hours(s.seconds) + "</b><small>" + s.items.length + " sessions</small></div></div>" +
        rangeForm("/ems/duty", s.from, s.to) +
        E.table(["Date", "Time", "Length", ""], sessionRows(s.items, false), E.empty("No duty in these dates", "Clock in from your dashboard.")) +
        '<p class="muted small">Forgot to clock in or out? Ask command staff to correct it. Every correction keeps the original times and the reason.</p>';
    });
  }, { title: "My duty", after: timers });
  function rangeForm(base, fromIso, toIso, extra) {
    var f = fromIso ? E.dayInput(new Date(fromIso)) : "", t = toIso ? E.dayInput(new Date(new Date(toIso) - 1)) : "";
    return '<form class="filters" data-range="' + base + '"><label class="f"><span>From</span><input class="in" type="date" name="from" value="' + f + '"></label><label class="f"><span>To</span><input class="in" type="date" name="to" value="' + t + '"></label>' + (extra || "") + '<button class="btn" style="align-self:end">Show</button></form>';
  }
  E.ready.push(function () { var f = $("[data-range]"); if (f) f.onsubmit = function (e) { e.preventDefault(); var d = E.formData(f), q = Object.keys(d).filter(function (k) { return d[k]; }).map(function (k) { return k + "=" + encodeURIComponent(d[k]); }).join("&"); E.go(f.dataset.range + (q ? "?" + q : "")); }; });

  /* ---------- shifts ---------- */
  E.page(/^\/ems\/shifts$/, function () {
    return Promise.all([E.api("GET", "/shifts"), E.loadShiftTypes ? E.loadShiftTypes() : null]).then(function (rr) {
      var d = rr[0], ST = (rr[1] && rr[1].types) || [], typeOf = function (k) { return ST.filter(function (t) { return t.key === k; })[0]; };
      if (!d.success) return E.errorBox(d);
      E._shifts = d.items; E._stypes = ST;
      var byDay = {}, days = [];
      d.items.forEach(function (s) { var k = F.date(s.startsAt); if (!byDay[k]) { byDay[k] = []; days.push(k); } byDay[k].push(s); });
      return '<div class="page-head"><div><h1>Shifts</h1><p class="sub">The next 14 days.</p></div><div class="row"><a class="btn" href="/ems/shifts/swaps">Swaps</a>' + (E.can("duty.config") ? '<a class="btn" href="/ems/shifts/settings">Rules</a>' : "") + (d.canManage ? '<button class="btn pri" data-newshift>New shift</button>' : "") + "</div></div>" +
        (days.length ? days.map(function (k) {
          return "<h3>" + esc(k) + '</h3><div class="stack">' + byDay[k].map(function (s) {
            var ty = typeOf(s.type); return '<div class="card"' + (ty ? ' style="border-left:4px solid ' + esc(ty.color) + '"' : "") + '><div class="spread"><div><b>' + esc(s.title) + "</b>" + (ty ? ' <span class="muted small">' + esc(ty.label) + "</span>" : "") + '<div class="muted small">' + F.time(s.startsAt) + " – " + F.time(s.endsAt) + (s.open ? "" : " · filled by command") + "</div></div><div class=\"row\">" + E.badge(s.members.length + (s.capacity ? " of " + s.capacity : "") + " going", s.full ? "warn" : "plain") +
              (s.mine ? '<button class="btn sm" data-leave="' + s.id + '">Leave</button>' + (new Date(s.startsAt) > new Date() ? '<button class="btn sm" data-swap="' + s.id + '">Swap</button>' : "") : s.open && !s.full ? '<button class="btn sm pri" data-join="' + s.id + '">Sign up</button>' : "") +
              (new Date(s.startsAt) <= new Date() && (s.mine || E.can("duty.view")) ? '<a class="btn sm" href="/ems/shifts/' + s.id + '/attendance">Attendance</a>' : "") +
              (d.canManage ? '<button class="btn sm" data-editshift="' + s.id + '">Edit</button><button class="btn sm bad" data-delshift="' + s.id + '">Delete</button>' : "") + "</div></div>" +
              (s.notes ? '<p class="small" style="margin:8px 0 0">' + esc(s.notes) + "</p>" : "") + (s.members.length ? '<div class="row small" style="margin-top:8px">' + s.members.map(function (m) { return E.badge((m.callSign ? m.callSign + " " : "") + m.fullName, m.id === E.me.id ? "info" : "plain"); }).join("") + "</div>" : "") + "</div>";
          }).join("") + "</div>";
        }).join("") : '<div class="card">' + E.empty("No shifts planned", d.canManage ? "Plan one with New shift." : "Command staff haven't planned any yet.") + "</div>");
    });
  }, { title: "Shifts", after: function () {
    var shifts = E._shifts || [];
    $$("[data-join],[data-leave]").forEach(function (b) { b.onclick = function () { var j = !!b.dataset.join; E.api("POST", "/shifts/" + (b.dataset.join || b.dataset.leave) + "/" + (j ? "join" : "leave")).then(function (r) { E.toast(r.success ? (j ? "You're on this shift." : "You've left this shift.") : r.message, !r.success); E.route(); }); }; });
    var form = function (s) {
      s = s || { title: "", capacity: 0, open: true, notes: "", members: [], type: "standard" };
      var start = s.startsAt ? E.toInput(s.startsAt) : E.dayInput() + "T20:00", end = s.endsAt ? E.toInput(s.endsAt) : E.dayInput() + "T23:00";
      return '<div class="form"><div class="two"><label class="f"><span>Title</span><input class="in" name="title" value="' + esc(s.title) + '" placeholder="e.g. Evening patrol"></label><label class="f"><span>Type</span><select class="in" name="type">' + E.opts((E._stypes || []).map(function (t) { return [t.key, t.label]; }), s.type || "standard") + "</select></label></div>" + '<div class="two"><label class="f"><span>Starts (' + esc(E.tzName()) + ')</span><input class="in" type="datetime-local" name="startsAt" value="' + start + '"></label><label class="f"><span>Ends</span><input class="in" type="datetime-local" name="endsAt" value="' + end + '"></label></div>' +
        '<div class="two"><label class="f"><span>Places (0 = no limit)</span><input class="in" type="number" min="0" max="100" name="capacity" value="' + (s.capacity || 0) + '"></label><label class="check" style="align-self:end"><input type="checkbox" name="open"' + (s.open ? " checked" : "") + '> <span>Members can sign themselves up</span></label></div><label class="f"><span>Notes</span><textarea class="in" name="notes">' + esc(s.notes) + "</textarea></label></div>";
    };
    var body = function (f) { var d = E.formData(f); var o = { title: d.title, startsAt: E.fromInput(d.startsAt), endsAt: E.fromInput(d.endsAt), capacity: Number(d.capacity || 0), open: f.open.checked, notes: d.notes }; if (d.type) o.type = d.type; return o; };
    $$("[data-swap]").forEach(function (b) { b.onclick = function () { E.api("GET", "/shifts/people").then(function (mm) { var list = mm.items || []; E.dialog({ title: "Ask to swap this shift", body: '<div class="form"><label class="f"><span>Who takes it</span><select class="in" name="to"><option value="">Anyone</option>' + E.opts(list.map(function (x) { return [x.id, x.fullName]; })) + '</select></label><label class="f"><span>Note (optional)</span><input class="in" name="note" maxlength="300"></label></div>', ok: "Ask", submit: function (f) { var v = E.formData(f); return E.send("POST", "/shifts/" + b.dataset.swap + "/swap", { to: v.to || null, note: v.note }); } }).then(function (r) { if (r) E.go("/ems/shifts/swaps"); }); }); }; });
    var nb = $("[data-newshift]"); if (nb) nb.onclick = function () { E.dialog({ title: "New shift", body: form(), ok: "Create", submit: function (f) { return E.send("POST", "/shifts", body(f)); } }).then(function (r) { if (r) { E.toast("Shift planned."); E.route(); } }); };
    $$("[data-editshift]").forEach(function (b) { b.onclick = function () { var s = shifts.filter(function (x) { return x.id === b.dataset.editshift; })[0]; E.dialog({ title: "Edit shift", body: form(s), submit: function (f) { return E.send("PUT", "/shifts/" + s.id, body(f)); } }).then(function (r) { if (r) { E.toast("Saved."); E.route(); } }); }; });
    $$("[data-delshift]").forEach(function (b) { b.onclick = function () { E.confirm("Delete this shift?", "Everyone signed up is taken off it.", "Delete", true).then(function (ok) { if (ok) E.api("DELETE", "/shifts/" + b.dataset.delshift).then(function (r) { E.toast(r.success ? "Deleted." : r.message, !r.success); E.route(); }); }); }; });
  } });

  /* ---------- command dashboard ---------- */
  E.page(/^\/ems\/command$/, function () {
    return Promise.all([E.api("GET", "/stats/command"), E.can("duty.view") ? E.api("GET", "/duty/on") : null]).then(function (r) {
      var d = r[0], on = r[1]; if (!d.success) return E.errorBox(d);
      var st = d.members.byStatus, du = d.duty;
      var stats = '<div class="grid g4"><div class="stat"><span>Members</span><b>' + d.members.total + "</b><small>" + (st.Active || 0) + " active · " + (st["On Leave"] || 0) + " on leave · " + (st.Suspended || 0) + ' suspended</small></div>' +
        (du ? '<div class="stat"><span>On duty now</span><b>' + du.onDuty + '</b></div><div class="stat"><span>Hours this week</span><b>' + F.hours(du.weekSeconds) + "</b><small>since " + F.date(du.weekFrom) + '</small></div><div class="stat"><span>Below weekly minimum (so far)</span><b>' + du.below + "</b><small>of " + du.withMinimum + " with a minimum</small></div>" : "") +
        (d.slots.total ? '<div class="stat"><span>Positions filled</span><b>' + d.slots.filled + " / " + d.slots.total + "</b><small>" + Math.round((d.slots.filled / d.slots.total) * 100) + "% · " + (d.slots.total - d.slots.filled) + " vacant</small></div>" : "") + '<div class="stat"><span>Joined in 30 days</span><b>' + d.members.joined30 + "</b></div></div>";
      var ranks = '<div class="card"><h2>Members by rank</h2>' + E.barChart(d.ranks.map(function (x) { return { label: x.short || x.name.slice(0, 4), value: x.members, color: x.color, title: x.name + ": " + x.members + " members" + (x.slots ? ", " + x.filled + " of " + x.slots + " positions filled" : "") }; }), { label: "Members by rank" }) + "</div>";
      var daily = du ? '<div class="card"><h2>Department hours, last 14 days</h2>' + E.barChart(du.daily.map(function (x) { return { label: dayLabel(x.day), value: hrs(x.seconds), title: F.date(x.day + "T12:00:00Z") + ": " + F.hours(x.seconds) }; }), { label: "Department hours per day" }) + "</div>" : "";
      var onList = on && on.success ? '<div class="card"><div class="spread"><h2 style="margin:0">On duty now</h2><a class="small" href="/ems/duty/admin">Duty records</a></div>' + (on.items.length ? on.items.map(function (s) { return '<div class="spread" style="border-top:1px solid var(--line);padding:8px 0;margin-top:8px"><span>' + E.rankChip(s.rank) + " <b>" + esc(s.member.fullName) + '</b> <span class="muted small">' + esc(s.member.callSign) + '</span></span><span class="mono" data-since="' + s.start + '"></span></div>'; }).join("") : '<p class="muted">Nobody is on duty right now.</p>') + "</div>" : "";
      var top = du && du.top.length ? '<div class="card"><h2>Most hours this week</h2>' + du.top.map(function (t, i) { return '<div class="spread" style="padding:4px 0"><span>' + (i + 1) + ". " + esc(t.fullName) + ' <span class="muted small">' + esc(t.callSign) + "</span></span><b>" + F.hours(t.seconds) + "</b></div>"; }).join("") + "</div>" : "";
      return '<div class="page-head"><div><h1>Command dashboard</h1><p class="sub">Live numbers from the roster and duty records.</p></div></div>' + stats + '<div class="grid g2" style="align-items:start;margin-top:14px"><div class="stack">' + daily + ranks + '</div><div class="stack">' + onList + top + "</div></div>";
    });
  }, { title: "Command dashboard", perms: ["duty.view", "personnel.view"], after: timers });

  /* ---------- duty records (command) ---------- */
  E.page(/^\/ems\/duty\/admin$/, function () {
    var p = E.params(), q = ["from", "to"].filter(function (k) { return p.get(k); }).map(function (k) { return k + "=" + p.get(k); }).join("&");
    return Promise.all([E.api("GET", "/duty/report" + (q ? "?" + q : "")), E.api("GET", "/duty/on")]).then(function (r) {
      var d = r[0], on = r[1]; if (!d.success) return E.errorBox(d);
      E._report = d;
      return '<div class="page-head"><div><h1>Duty records</h1><p class="sub">' + F.date(d.from) + " to " + F.date(new Date(new Date(d.to) - 1)) + (d.partial ? " (so far)" : "") + " · " + F.hours(d.total) + " in total</p></div>" +
        (E.can("duty.export") ? '<div class="row"><a class="btn" download href="/ems/api/v1/duty/export.csv?from=' + d.fromKey + "&to=" + d.toKey + '">Hours CSV</a><a class="btn" download href="/ems/api/v1/duty/export.csv?kind=sessions&from=' + d.fromKey + "&to=" + d.toKey + '">Sessions CSV</a></div>' : "") + "</div>" +
        (on.items && on.items.length ? '<div class="card"><h2>On duty now</h2>' + on.items.map(function (s) { return '<div class="spread" style="padding:6px 0;border-top:1px solid var(--line)"><span>' + esc(s.member.fullName) + ' <span class="muted small">' + esc(s.member.callSign) + " · since " + F.time(s.start) + '</span></span><span class="row"><span class="mono" data-since="' + s.start + '"></span>' + (E.can("duty.correct") && s.member.id !== E.me.id ? '<button class="btn sm" data-forceout="' + s.member.id + '">Clock out</button>' : "") + "</span></div>"; }).join("") + "</div>" : "") +
        rangeForm("/ems/duty/admin", d.from, d.to) +
        E.table(["Member", "Rank", "Hours", "Sessions", "Minimum", ""], d.rows.map(function (x) {
          return ["<b>" + esc(x.member.fullName) + '</b> <span class="muted small">' + esc(x.member.callSign) + "</span>" + (x.onDuty ? " " + E.badge("On duty", "good") : ""), E.rankChip(x.rank), F.hours(x.seconds), x.sessions, x.minSeconds ? F.hours(x.minSeconds) : '<span class="muted">–</span>', x.minSeconds ? (x.meets ? E.badge("Met", "good") : E.badge(d.partial ? "Not yet" : "Missed", d.partial ? "warn" : "bad")) : ""];
        }), E.empty("No members"), function (i) { return ' data-href="/ems/roster/' + d.rows[i].member.id + '#duty"'; }) +
        '<p class="muted small">Open a member to see and correct their sessions. Minimums come from each rank (Ranks page), counted per week.</p>';
    });
  }, { title: "Duty records", perm: "duty.view", after: function () {
    timers();
    $$("[data-forceout]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Clock this member out", body: '<label class="f"><span>Reason</span><input class="in" name="reason" placeholder="e.g. Left the city without clocking out"></label>', ok: "Clock out", danger: true, submit: function (f) { return E.send("POST", "/duty/force-out/" + b.dataset.forceout, { reason: f.reason.value }); } }).then(function (r) { if (r) { E.toast("Clocked out."); E.route(); } }); }; });
  } });

  /* ---------- a member's duty, on their profile ---------- */
  E.memberSections.push({
    show: function (m) { return E.can("duty.view") || m.id === E.me.id; },
    html: function (m) {
      return E.api("GET", "/duty/sessions?member=" + m.id + "&void=1").then(function (s) {
        if (!s.success) return "";
        var manage = E.can("duty.correct") && m.id !== E.me.id;
        return '<div class="card" id="duty"><div class="spread"><h2 style="margin:0">Duty, last 30 days</h2><b>' + F.hours(s.seconds) + "</b></div>" + (manage ? '<div style="margin:10px 0"><button class="btn sm" data-addduty>Add a missed session</button></div>' : "") +
          (s.items.length ? '<div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Date</th><th>Time</th><th>Length</th><th></th><th></th></tr></thead><tbody>' + sessionRows(s.items, manage).map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>" : '<p class="muted">No duty in the last 30 days.</p>') + "</div>";
      });
    },
    wire: function (m) {
      timers();
      var times = function (s) { return '<div class="form"><div class="two"><label class="f"><span>Start (' + esc(E.tzName()) + ')</span><input class="in" type="datetime-local" name="start" value="' + (s ? E.toInput(s.start) : "") + '"></label><label class="f"><span>End</span><input class="in" type="datetime-local" name="end" value="' + (s ? E.toInput(s.end) : "") + '"></label></div><label class="f"><span>Reason (kept in the history and audit log)</span><input class="in" name="reason"></label></div>'; };
      var val = function (f) { return { start: E.fromInput(f.start.value), end: E.fromInput(f.end.value), reason: f.reason.value }; };
      var a = $("[data-addduty]"); if (a) a.onclick = function () { E.dialog({ title: "Add a missed session for " + m.fullName, body: times(), ok: "Add", submit: function (f) { var b = val(f); b.member = m.id; return E.send("POST", "/duty/sessions", b); } }).then(function (r) { if (r) { E.toast("Session added."); E.route(); } }); };
      E.api("GET", "/duty/sessions?member=" + m.id + "&void=1").then(function (s) {
        var by = {}; (s.items || []).forEach(function (x) { by[x.id] = x; });
        $$("[data-fix]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Correct a session", body: times(by[b.dataset.fix]), submit: function (f) { return E.send("PUT", "/duty/sessions/" + b.dataset.fix, val(f)); } }).then(function (r) { if (r) { E.toast("Corrected."); E.route(); } }); }; });
        $$("[data-void]").forEach(function (b) { var on = b.dataset.on === "1"; b.onclick = function () { E.dialog({ title: on ? "Remove this session?" : "Restore this session?", body: '<p style="margin-top:0">' + (on ? "Its hours stop counting. It stays in the history and can be restored." : "Its hours count again.") + '</p><label class="f"><span>Reason</span><input class="in" name="reason"></label>', ok: on ? "Remove" : "Restore", danger: on, submit: function (f) { return E.send("POST", "/duty/sessions/" + b.dataset.void + "/void", { void: on, reason: f.reason.value }); } }).then(function (r) { if (r) { E.toast(on ? "Removed." : "Restored."); E.route(); } }); }; });
      });
    },
  });

  /* ---------- roster extras: on-duty column, department filter, export, import, positions ---------- */
  var onDutyIds = null;
  E.memberColumns.push({ head: "Duty", cell: function (m) { return onDutyIds && onDutyIds[m.id] ? E.badge("On duty", "good") : ""; } });
  E.rosterActions = [function () { return E.can("personnel.edit") || E.can("reports.export") ? '<a class="btn" download href="/ems/api/v1/members/export.csv">Export CSV</a>' : ""; }, function () { return E.can("personnel.create") && E.can("personnel.edit") ? '<a class="btn" href="/ems/roster/import">Import</a>' : ""; }, function () { return '<a class="btn" href="/ems/roster/positions">Positions</a>'; }, function () { return '<a class="btn" href="/ems/roster/sheet">Sheet view</a>'; }];
  var origRoster = E.pages.filter(function (p) { return String(p.re) === String(/^\/ems\/roster$/); })[0];
  if (origRoster) { var v = origRoster.view; origRoster.view = function () { return (E.can("duty.view") ? E.api("GET", "/duty/on") : Promise.resolve({})).then(function (d) { onDutyIds = {}; (d.items || []).forEach(function (s) { onDutyIds[s.member.id] = 1; }); return v(); }); }; }

  E.departments = function () { return E.api("GET", "/departments").then(function (d) { return d.items || []; }); };
  E.navItem({ group: "Department", href: "/ems/admin/departments", label: "Departments", icon: "briefcase", show: function () { return E.can("personnel.view"); } });
  E.page(/^\/ems\/admin\/departments$/, function () {
    return E.departments().then(function (list) {
      E._depts = list;
      return '<div class="page-head"><div><h1>Departments</h1><p class="sub">Sub-units such as the Find &amp; Save Unit or Forensics. Divisions (Executive, Medical, Field) come from ranks.</p></div>' + (E.can("personnel.departments") ? '<button class="btn pri" data-adddept>New department</button>' : "") + "</div>" +
        E.table(["Department", "Members", ""], list.map(function (d) { return ['<span class="rank-chip"><i style="background:' + esc(d.color) + '"></i>' + esc(d.name) + '</span><div class="muted small">' + esc(d.description) + "</div>", '<a href="/ems/roster?department=' + d.id + '">' + d.members + "</a>", E.can("personnel.departments") ? '<div class="row" style="justify-content:flex-end"><button class="btn sm" data-editdept="' + d.id + '">Edit</button><button class="btn sm bad" data-deldept="' + d.id + '">Delete</button></div>' : ""]; }), E.empty("No departments yet", "Add one, then put members in it from their profile."));
    });
  }, { title: "Departments", perm: "personnel.view", after: function () {
    var list = E._depts || [];
    var form = function (d) { d = d || { name: "", description: "", color: "#38bdf8" }; return '<div class="form"><label class="f"><span>Name</span><input class="in" name="name" value="' + esc(d.name) + '"></label><label class="f"><span>Description</span><input class="in" name="description" value="' + esc(d.description) + '"></label><label class="f"><span>Colour</span><input class="in" type="color" name="color" value="' + esc(d.color) + '" style="width:90px"></label></div>'; };
    var a = $("[data-adddept]"); if (a) a.onclick = function () { E.dialog({ title: "New department", body: form(), ok: "Create", submit: function (f) { return E.send("POST", "/departments", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); };
    $$("[data-editdept]").forEach(function (b) { b.onclick = function () { var d = list.filter(function (x) { return x.id === b.dataset.editdept; })[0]; E.dialog({ title: "Edit department", body: form(d), submit: function (f) { return E.send("PUT", "/departments/" + d.id, E.formData(f)); } }).then(function (r) { if (r) E.route(); }); }; });
    $$("[data-deldept]").forEach(function (b) { b.onclick = function () { E.confirm("Delete this department?", "Its members stay, without a department.", "Delete", true).then(function (ok) { if (ok) E.api("DELETE", "/departments/" + b.dataset.deldept).then(function (r) { E.toast(r.success ? "Deleted." : r.message, !r.success); E.route(); }); }); }; });
  } });

  /* positions */
  E.page(/^\/ems\/roster\/positions$/, function () {
    return Promise.all([E.api("GET", "/slots"), E.ranks()]).then(function (r) {
      var d = r[0], ranks = r[1]; if (!d.success) return E.errorBox(d);
      E._slots = d.items;
      var groups = [], by = {};
      d.items.forEach(function (s) { var k = s.rank ? s.rank.name : "?"; if (!by[k]) { by[k] = []; groups.push(k); } by[k].push(s); });
      return '<div class="page-head"><div><h1>Positions</h1><p class="sub">' + (d.total ? d.filled + " of " + d.total + " call signs filled (" + Math.round((d.filled / d.total) * 100) + "%)" : "Numbered call signs per rank") + "</p></div>" + (E.can("personnel.departments") ? '<button class="btn pri" data-addslot>Add a position</button>' : "") + "</div>" +
        (groups.length ? '<div class="grid g3">' + groups.map(function (g) {
          var list = by[g], filled = list.filter(function (s) { return s.member; }).length;
          return '<div class="card"><div class="spread"><h3 style="margin:0">' + E.rankChip(list[0].rank) + '</h3><span class="muted small">' + filled + "/" + list.length + "</span></div>" + list.map(function (s) {
            return '<div class="spread" style="border-top:1px solid var(--line);padding:6px 0;margin-top:6px"><span class="mono">' + esc(s.callSign) + "</span>" + (s.member ? '<a href="/ems/roster/' + s.member.id + '">' + esc(s.member.fullName) + "</a>" : '<span class="muted">Vacant</span>') +
              (E.can("personnel.edit") ? '<button class="btn sm ghost" data-slot="' + s.id + '">' + (s.member ? "Change" : "Fill") + "</button>" : "") + "</div>";
          }).join("") + "</div>";
        }).join("") + "</div>" : '<div class="card">' + E.empty("No positions yet", "Import them from your roster sheet, or add them one by one.", E.can("personnel.create") ? '<a class="btn pri" href="/ems/roster/import">Import the roster</a>' : "") + "</div>");
    });
  }, { title: "Positions", perm: "personnel.view", crumbs: [["/ems/roster", "Roster"]], after: function () {
    var slots = E._slots || [];
    var add = $("[data-addslot]"); if (add) add.onclick = function () { E.ranks().then(function (ranks) { E.dialog({ title: "Add a position", body: '<div class="form"><div class="two"><label class="f"><span>Call sign</span><input class="in" name="callSign" placeholder="P-216"></label><label class="f"><span>Rank</span><select class="in" name="rank">' + E.opts(ranks.map(function (r) { return [r.id, r.name]; })) + '</select></label></div><label class="f"><span>Section (optional)</span><input class="in" name="section" placeholder="Field &amp; Paramedic Staff"></label></div>', ok: "Add", submit: function (f) { return E.send("POST", "/slots", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); }); };
    $$("[data-slot]").forEach(function (b) { b.onclick = function () {
      var s = slots.filter(function (x) { return x.id === b.dataset.slot; })[0];
      E.api("GET", "/members?rank=" + s.rank.id).then(function (d) {
        var list = (d.items || []).filter(function (m) { return m.status !== "Terminated"; });
        E.dialog({ title: s.callSign + " (" + s.rank.name + ")", body: '<label class="f"><span>Member</span><select class="in" name="member"><option value="">Vacant</option>' + E.opts(list.map(function (m) { return [m.id, m.fullName + (m.callSign && m.callSign !== s.callSign ? " (now " + m.callSign + ")" : "")]; }), s.member ? s.member.id : "") + '</select></label><p class="muted small">Only ' + esc(s.rank.name) + 's are listed. The member\'s call sign becomes ' + esc(s.callSign) + ".</p>" + (E.can("personnel.departments") && !s.member ? '<button type="button" class="btn sm bad" data-delslot>Delete this position</button>' : ""), submit: function (f) { return E.send("PUT", "/slots/" + s.id, { member: f.member.value || null }); },
          onOpen: function (f) { var del = $("[data-delslot]", f); if (del) del.onclick = function () { E.api("DELETE", "/slots/" + s.id).then(function (r) { E.toast(r.success ? "Deleted." : r.message, !r.success); $("#modal").hidden = true; E.route(); }); }; } }).then(function (r) { if (r) { E.toast("Saved."); E.route(); } });
      });
    }; });
  } });

  /* roster import */
  E.page(/^\/ems\/roster\/import$/, function () {
    return '<div class="page-head"><div><h1>Import the roster</h1><p class="sub">From your roster sheet (.xlsx or .csv). You see everything first; nothing is saved until you confirm.</p></div></div>' +
      '<div class="card"><form id="impF" class="form"><label class="f"><span>Roster file</span><input class="in" type="file" name="file" accept=".xlsx,.csv"></label><div class="hint">The sheet needs a header row with RANK and CALL SIGN (like Pillbox_Hill_LSEMS_Roster.xlsx). Contact numbers are never imported.</div><div class="msg bad" data-err hidden></div><div><button class="btn pri">Read the file</button></div></form></div><div id="impOut"></div>';
  }, { title: "Import the roster", perms: ["personnel.create"], crumbs: [["/ems/roster", "Roster"]], after: function () {
    var f = $("#impF"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault(); var err = $("[data-err]", f), btn = $("button", f);
      if (!f.file.files[0]) { err.textContent = "Choose the file first."; err.hidden = false; return; }
      var fd = new FormData(); fd.append("file", f.file.files[0]); E.busy(btn, true); err.hidden = true;
      E.api("POST", "/import/roster/preview", fd).then(function (d) { E.busy(btn, false); if (!d.success) { err.textContent = d.message; err.hidden = false; return; } preview(d); });
    };
  } });
  function preview(d) {
    var out = $("#impOut"), c = d.counts;
    out.innerHTML = '<div class="card"><h2>What\'s in ' + esc(d.file) + "</h2>" +
      (d.overview ? '<p class="muted small">The sheet\'s own summary: ' + d.overview.total + " positions, " + d.overview.active + " active, " + d.overview.suspended + " suspended, " + d.overview.vacant + " vacant.</p>" : "") +
      '<div class="grid g3"><div class="stat"><span>Call-sign positions</span><b>' + c.slots + "</b><small>" + c.newSlots + " new</small></div><div class=\"stat\"><span>Named members</span><b>" + c.people + "</b><small>" + c.create + " new · " + c.update + ' to update</small></div><div class="stat"><span>Need a look</span><b>' + d.warnings.length + "</b></div></div>" +
      (d.warnings.length ? '<h3>Need a look</h3><ul class="small">' + d.warnings.map(function (w) { return "<li>Row " + w.row + ": " + esc(w.text) + "</li>"; }).join("") + "</ul>" : "") +
      (d.people.length ? '<h3>Members</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Row</th><th>Name</th><th>Rank</th><th>Call sign</th><th>Status</th><th>Username</th><th>What happens</th></tr></thead><tbody>' + d.people.map(function (m, i) {
        return '<tr><td><input type="checkbox" data-person="' + i + '"' + (m.allowed ? " checked" : " disabled") + ' aria-label="Import ' + esc(m.fullName) + '"></td><td>' + m.row + "</td><td>" + esc(m.fullName) + "</td><td>" + esc(m.rankName) + '</td><td class="mono">' + esc(m.callSign) + "</td><td>" + esc(m.status || "Active") + "</td><td>" + (m.match ? esc(m.username) : '<input class="in" style="min-width:130px" data-uname="' + i + '" value="' + esc(m.username) + '">') + "</td><td>" + (m.match ? E.badge("Update " + m.match.fullName, "warn") : E.badge("New account + welcome link", "info")) + "</td></tr>";
      }).join("") + "</tbody></table></div>" : '<p class="muted">No row has a name, so no member accounts will be made. Positions are still imported.</p>') +
      (d.slots.length ? '<label class="check" style="margin-top:12px"><input type="checkbox" data-doslots checked' + (E.can("personnel.departments") ? "" : " disabled") + "> <span>Add the " + c.newSlots + " new call-sign positions" + (c.slots - c.newSlots ? " (" + (c.slots - c.newSlots) + " already exist and are left as they are)" : "") + "</span></label>" : "") +
      (d.prefixes.length && E.can("sys.ranks") ? '<label class="check"><input type="checkbox" data-doprefix checked> <span>Fill in missing call-sign prefixes on ranks: ' + d.prefixes.map(function (p) { return esc(p.rankName) + " " + esc(p.prefix); }).join(", ") + "</span></label>" : "") +
      '<div style="margin-top:14px"><button class="btn pri" data-commit>Import</button></div></div>';
    $("[data-commit]").onclick = function () {
      var b = this, people = d.people.filter(function (m, i) { var cb = $('[data-person="' + i + '"]'); return cb && cb.checked; }).map(function (m) { var i = d.people.indexOf(m), un = $('[data-uname="' + i + '"]'); return Object.assign({}, m, { username: un ? un.value.trim() : m.username, matchId: m.match ? m.match.id : null }); });
      var doSlots = $("[data-doslots]") && $("[data-doslots]").checked, doPre = $("[data-doprefix]") && $("[data-doprefix]").checked;
      E.busy(b, true);
      E.api("POST", "/import/roster/commit", { file: d.file, slots: doSlots ? d.slots.filter(function (s) { return !s.exists; }) : [], prefixes: doPre ? d.prefixes : [], people: people }).then(function (r) {
        E.busy(b, false); if (!r.success) return E.toast(r.message, true);
        out.innerHTML = '<div class="card"><h2>Imported</h2><p>' + r.slotsCreated + " positions added" + (r.slotsSkipped ? ", " + r.slotsSkipped + " skipped" : "") + ". " + r.created.length + " accounts made, " + r.updated.length + " updated" + (r.prefixes ? ", " + r.prefixes + " rank prefixes filled" : "") + ".</p>" +
          (r.failed.length ? '<div class="msg bad">' + r.failed.map(function (x) { return "Row " + x.row + " " + esc(x.fullName) + ": " + esc(x.reason); }).join("<br>") + "</div>" : "") +
          (r.created.length ? '<h3>Welcome links</h3><p class="muted small">Send each person their own link privately. Each works once, for 24 hours. They won\'t be shown again (you can make new ones from the member\'s page).</p>' + r.created.map(function (x) { return '<div style="margin-bottom:8px"><b>' + esc(x.fullName) + '</b> <span class="muted small">@' + esc(x.username) + '</span><div class="link-box"><input class="in mono" readonly value="' + esc(location.origin + x.link.path) + '"></div></div>'; }).join("") : "") +
          '<div class="row"><a class="btn" href="/ems/roster/positions">See positions</a><a class="btn" href="/ems/roster">Roster</a></div></div>';
      });
    };
  }

  /* ---------- settings: longest duty session ---------- */
  E.settingsSections.push({ show: function () { return E.can("duty.config"); }, html: function (s) { return '<div class="card"><h2>Duty</h2><form class="form" id="dutyF"><label class="f"><span>Close a duty session left open after this many hours</span><input class="in" type="number" name="maxHours" min="2" max="24" value="' + ((s.duty && s.duty.maxHours) || 12) + '" style="max-width:120px"><div class="hint">Forgotten clock-outs end at this length and are marked "closed automatically".</div></label><div><button class="btn pri">Save</button></div></form></div>'; },
    wire: function () { var f = $("#dutyF"); if (f) f.onsubmit = function (e) { e.preventDefault(); E.api("PUT", "/settings", { duty: { maxHours: Number(f.maxHours.value) } }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); }); }; } });
})();
