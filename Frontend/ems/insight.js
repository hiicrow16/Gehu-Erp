// HIICROW EMS Command, master plan Phase 11: operations analytics (dispatch, academy, attendance, stock).
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, esc = E.esc;
  var can = function () { return E.can("analytics.view") || E.can("duty.view") || E.can("reports.view") || E.can("hr.promotions"); };
  var tile = function (n, l, s) { return '<div class="card stat"><b>' + (n === null || n === undefined ? "–" : n) + "</b><span>" + esc(l) + "</span>" + (s ? '<small class="muted">' + s + "</small>" : "") + "</div>"; };
  var hbars = function (rows, label, value) {
    if (!rows.length) return '<p class="muted">Nothing recorded.</p>';
    var max = Math.max.apply(null, rows.map(function (r) { return r[value]; }).concat([1]));
    return rows.map(function (r) { return '<div class="hbar"><span>' + esc(String(r[label])) + '</span><div><i style="width:' + Math.round((r[value] / max) * 100) + '%"></i></div><b>' + r[value] + "</b></div>"; }).join("");
  };
  E.page(/^\/ems\/analytics\/ops$/, function () {
    var days = Number(E.params().get("days")) || 30;
    return E.api("GET", "/analytics/ops?days=" + days).then(function (d) {
      if (!d.success) return E.errorBox(d);
      var x = d.dispatch, a = d.academy, s = d.shifts, i = d.inventory, att = s.attendance, attTotal = Object.keys(att).reduce(function (t, k) { return t + att[k]; }, 0);
      return '<div class="page-head"><div><h1>Operations analytics</h1><p class="sub">The last ' + d.days + ' days. Only real records are counted.</p></div><div class="row"><select class="in" data-days>' + E.opts([["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "A year"]], String(d.days)) + '</select><a class="btn" href="/ems/analytics">Weekly analytics</a></div></div>' +
        "<h2>Dispatch</h2>" + '<div class="grid g4">' + tile(x.total, "calls", x.open + " still open · " + x.cancelled + " cancelled") + tile(x.medianAttachMin === null ? null : x.medianAttachMin + " min", "median time to a unit", "from the call to the first unit attached") + tile(x.medianSceneMin === null ? null : x.medianSceneMin + " min", "median time on scene", "from the call to the first “On scene”") + tile((x.bySource.fivem || 0), "calls from the game server", (x.bySource.web || 0) + " from the website") + "</div>" +
        '<div class="grid g2" style="margin-top:14px"><div class="card"><h3>By priority</h3>' + hbars(x.byPriority.map(function (r) { return { k: "P" + r.p, n: r.count }; }), "k", "n") + '</div><div class="card"><h3>By type</h3>' + hbars(x.byType, "type", "count") + '</div><div class="card"><h3>Busiest units</h3>' + hbars(x.topUnits, "name", "calls") + "</div>" +
        '<div class="card"><h3>Stock used most</h3>' + hbars(i.topUsed, "name", "used") + '<p class="small">' + i.items + " items · " + (i.low ? E.badge(i.low + " low", "warn") : "none low") + " " + (i.out ? E.badge(i.out + " out of stock", "bad") : "") + "</p></div></div>" +
        "<h2>Shifts</h2>" + '<div class="grid g4">' + tile(s.count, "shifts finished") + tile(attTotal ? Math.round((att.Present / attTotal) * 100) + "%" : null, "present", att.Present + " of " + attTotal + " places") + tile(att.Late + att["Left early"], "late or left early") + tile(att.Missed, "missed", att.Excused + " excused") + "</div>" +
        '<div class="card" style="margin-top:14px"><h3>Most missed shifts</h3>' + hbars(s.mostMissed, "name", "missed") + "</div>" +
        "<h2>Academy</h2>" + '<div class="grid g4">' + tile(a.certificates.valid, "certificates held") + tile(a.certificates.expiringIn30Days, "expire within 30 days") + tile(a.certificates.expired, "expired") + tile(a.courses.reduce(function (t, c) { return t + c.overdue; }, 0), "assigned courses overdue") + "</div>" +
        '<div style="margin-top:14px">' + E.table(["Course", "Enrolled", "Took the exam", "Passed", "Pass rate", "Overdue"], a.courses.map(function (c) { return [esc(c.title) + (c.published ? "" : " " + E.badge("Draft", "plain")), c.enrolled, c.tried, c.passed, c.passRate === null ? "–" : c.passRate + "%", c.overdue || "–"]; }), E.empty("No courses yet", "")) + "</div>";
    });
  }, { title: "Operations analytics", show: can, after: function () { var s = $("[data-days]"); if (s) s.onchange = function () { E.go("/ems/analytics/ops?days=" + s.value); }; } });
})();
