// HIICROW EMS Command, master plan Phase 9: shift types, swap requests, attendance from duty sessions.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  var AT = { Present: "good", Late: "warn", "Left early": "warn", Missed: "bad", Excused: "info", Upcoming: "plain", "Not yet": "plain" };
  E.shiftTypes = null;
  E.loadShiftTypes = function () { return E.shiftTypes ? Promise.resolve(E.shiftTypes) : E.api("GET", "/shifts/config", undefined, { quiet: true }).then(function (d) { E.shiftTypes = (d && d.settings) || { types: [] }; return E.shiftTypes; }); };

  /* ---------- swaps ---------- */
  E.page(/^\/ems\/shifts\/swaps$/, function () {
    return E.api("GET", "/shifts/swaps").then(function (d) {
      if (!d.success) return E.errorBox(d); E._sw = d;
      var st = { Open: "warn", Accepted: "info" };
      return '<div class="page-head"><div><h1>Shift swaps</h1><p class="sub">' + (d.approval ? "A swap needs a taker and then command staff approval." : "A swap is done as soon as someone takes it.") + '</p></div><a class="btn" href="/ems/shifts">Shifts</a></div>' +
        E.table(["Shift", "From", "For", "Status", ""], d.items.map(function (x) {
          var btn = "";
          if (x.mine) btn = '<button class="btn sm" data-sw="cancel" data-id="' + x.id + '">Cancel</button>';
          else if (x.status === "Open" && x.forMe) btn = '<button class="btn sm pri" data-sw="accept" data-id="' + x.id + '">Take it</button>';
          if (d.approver && x.status === "Accepted" && !x.mine) btn += '<button class="btn sm good" data-sw="approve" data-id="' + x.id + '">Approve</button><button class="btn sm bad" data-sw="reject" data-id="' + x.id + '">Reject</button>';
          return ["<b>" + esc(x.shift.title) + '</b><div class="muted small">' + E.fmt.dt(x.shift.startsAt) + "</div>", esc(x.fromName) + (x.note ? '<div class="muted small">' + esc(x.note) + "</div>" : ""), esc(x.toName || "Anyone"), E.badge(x.status, st[x.status]) + (x.takenByName ? '<div class="small">taken by ' + esc(x.takenByName) + "</div>" : ""), '<div class="row" style="justify-content:flex-end">' + btn + "</div>"];
        }), E.empty("No open swap requests", "Ask to swap from a shift you're on."));
    });
  }, { title: "Shift swaps", after: function () {
    $$("[data-sw]").forEach(function (b) { b.onclick = function () { E.api("POST", "/shifts/swaps/" + b.dataset.id + "/" + b.dataset.sw).then(function (r) { E.toast(r.success ? "Done." : r.message, !r.success); E.route(); }); }; });
  } });

  /* ---------- attendance of one shift ---------- */
  E.page(/^\/ems\/shifts\/([a-f0-9]{24})\/attendance$/, function (m) {
    return E.api("GET", "/shifts/" + m + "/attendance").then(function (d) {
      if (!d.success) return E.errorBox(d); E._att = { id: m, d: d };
      return '<div class="page-head"><div><h1>Shift attendance</h1><p class="sub">Worked out from PHMC duty sessions during the shift.' + (d.canMark ? " Change a status only with a reason; it's audited." : "") + '</p></div><a class="btn" href="/ems/shifts">Shifts</a></div>' +
        E.table(["Member", "On duty", "Status", ""], d.items.map(function (r) { return ["<b>" + esc(r.callSign || "") + "</b> " + esc(r.name || ""), r.minutes + " min (" + r.pct + "%)", E.badge(r.status, AT[r.status]) + (r.manual ? '<div class="muted small">set by ' + esc(r.manual.byName) + ": " + esc(r.manual.note) + " (worked out: " + esc(r.auto) + ")</div>" : ""), d.canMark ? '<button class="btn sm" data-mark="' + r.member + '">Change</button>' : ""]; }), E.empty("Nobody on this shift", ""));
    });
  }, { title: "Attendance", after: function () {
    var x = E._att; if (!x) return;
    $$("[data-mark]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Change attendance", body: '<div class="form"><label class="f"><span>Status</span><select class="in" name="status">' + E.opts([["Present", "Present"], ["Late", "Late"], ["Left early", "Left early"], ["Missed", "Missed"], ["Excused", "Excused"], ["auto", "Back to worked out"]]) + '</select></label><label class="f"><span>Why</span><input class="in" name="note" maxlength="200"></label></div>', submit: function (f) { return E.send("POST", "/shifts/" + x.id + "/attendance/" + b.dataset.mark, E.formData(f)); } }).then(function (r) { if (r) E.route(); }); }; });
  } });

  /* ---------- rules ---------- */
  E.page(/^\/ems\/shifts\/settings$/, function () {
    return E.api("GET", "/shifts/config").then(function (d) {
      if (!d.success) return E.errorBox(d); E._sc = d; var s = d.settings;
      return '<div class="page-head"><div><h1>Shift rules</h1><p class="sub">Saved in the settings history.</p></div><a class="btn" href="/ems/shifts">Shifts</a></div>' +
        '<form class="card form" id="scF"><h2>Types</h2><div id="stRows">' + s.types.map(function (t) { return '<div class="row st"><input class="in" data-k="label" value="' + esc(t.label) + '"><input class="in" type="color" data-k="color" value="' + esc(t.color) + '" style="width:70px"><input type="hidden" data-k="key" value="' + esc(t.key) + '"><button type="button" class="btn sm bad" data-delst>Remove</button></div>'; }).join("") + '</div><button type="button" class="btn sm" data-addst>Add type</button>' +
        '<h2>Attendance</h2><div class="two"><label class="f"><span>Late after (minutes)</span><input class="in" type="number" name="lateMinutes" min="0" max="120" value="' + s.lateMinutes + '"></label><label class="f"><span>Present = on duty for at least (% of the shift)</span><input class="in" type="number" name="presentPct" min="1" max="100" value="' + s.presentPct + '"></label></div>' +
        '<label class="check"><input type="checkbox" name="swapApproval"' + (s.swapApproval ? " checked" : "") + "> Swaps need command staff approval</label>" + (d.canEdit ? '<div><button class="btn pri">Save</button></div>' : "") + "</form>";
    });
  }, { title: "Shift rules", perm: "duty.config", after: function () {
    var wire = function () { $$("[data-delst]").forEach(function (b) { b.onclick = function () { b.parentNode.remove(); }; }); }; wire();
    $("[data-addst]").onclick = function () { $("#stRows").insertAdjacentHTML("beforeend", '<div class="row st"><input class="in" data-k="label" placeholder="Name"><input class="in" type="color" data-k="color" value="#38bdf8" style="width:70px"><input type="hidden" data-k="key" value=""><button type="button" class="btn sm bad" data-delst>Remove</button></div>'); wire(); };
    $("#scF").onsubmit = function (e) { e.preventDefault(); var f = e.target, v = E.formData(f); E.api("PUT", "/shifts/config", { types: $$(".st", f).map(function (r) { return { key: r.querySelector("[data-k=key]").value, label: r.querySelector("[data-k=label]").value, color: r.querySelector("[data-k=color]").value }; }), lateMinutes: Number(v.lateMinutes), presentPct: Number(v.presentPct), swapApproval: f.swapApproval.checked }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); if (r.success) E.shiftTypes = null; }); };
  } });

  // the member's shift record on their profile
  E.memberSections.push({ show: function (m) { return m.id === E.me.id || E.can("duty.view"); }, html: function (m) {
    return E.api("GET", "/shifts/record/" + m.id).then(function (d) {
      if (!d.success || !d.totals.shifts) return "";
      var t = d.totals;
      return '<div class="card"><h2>Shift attendance, last ' + d.days + ' days</h2><p>' + t.shifts + " shifts · " + E.badge(t.present + " present", "good") + " " + (t.late ? E.badge(t.late + " late", "warn") : "") + " " + (t.leftEarly ? E.badge(t.leftEarly + " left early", "warn") : "") + " " + (t.missed ? E.badge(t.missed + " missed", "bad") : "") + " " + (t.excused ? E.badge(t.excused + " excused", "info") : "") + "</p></div>";
    });
  } });
})();
