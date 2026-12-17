// Hiicrow Fitness Phase H: Year in Sport (/fitness/year, /fitness/year/2026). Only the signed-in person's own year,
// from their own activities. Nothing is compared with anyone else.
(function () {
  "use strict";
  var F = window.Fit; if (!F || !F.fmt) return;
  var $ = F.$, esc = F.esc, api = F.api, fmt = F.fmt;
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var km = function (m) { return fmt.dist(m || 0); };
  var hours = function (s) { var h = (s || 0) / 3600; return h >= 10 ? Math.round(h) + " h" : h >= 1 ? Math.round(h * 10) / 10 + " h" : Math.round((s || 0) / 60) + " min"; };
  var day = function (d) { return new Date(d + (d.length === 10 ? "T00:00:00" : "")).toLocaleDateString(undefined, { day: "numeric", month: "short" }); };
  var link = function (r, txt) { return r ? '<a href="/fitness/activity/' + r.id + '" data-link>' + esc(r.title) + "</a>" + (txt ? " · " + txt : "") : "–"; };
  var WHEN = { morning: "a morning person (5 am to noon)", afternoon: "an afternoon person", evening: "an evening person (5 to 10 pm)", night: "a night owl (after 10 pm)" };

  function yearPage(y) {
    F.setTitle("Year in Sport");
    return api("GET", "/me/year" + (y ? "?y=" + y : "")).then(function (d) {
      if (!d.success) return '<div class="card">' + F.empty("trophy", "Couldn't make your year", d.message) + "</div>";
      F.setTitle("Your " + d.year + " in sport");
      var tabs = d.years.length > 1 ? '<div class="tabbar" role="tablist" style="margin-bottom:14px">' + d.years.map(function (x) { return '<a role="tab" aria-selected="' + (x === d.year) + '" href="/fitness/year/' + x + '" data-link>' + x + "</a>"; }).join("") + "</div>" : "";
      var head = '<div class="yr-head"><div class="small">Hiicrow Fitness</div><h1>Your ' + d.year + " in sport</h1>" + (d.partial ? '<div class="small">So far this year, up to today.</div>' : "") + "</div>";
      if (d.empty) return '<div style="max-width:900px;margin:0 auto">' + tabs + head + '<div class="card">' + F.empty("trophy", "Nothing recorded in " + d.year, "Record or import activities and your year will fill in here.", '<a class="btn o" href="/fitness/record" data-link>Record</a>') + "</div></div>";
      var t = d.total, max = Math.max.apply(null, d.months.map(function (m) { return m.distanceM || m.n; }).concat([1]));
      var big = function (v, l) { return '<div class="yr-big"><b>' + esc(v) + "</b><span>" + esc(l) + "</span></div>"; };
      return '<div style="max-width:900px;margin:0 auto" class="stack">' + tabs + head +
        '<div class="yr-bigs">' + big(t.n, t.n === 1 ? "activity" : "activities") + big(km(t.distanceM), "distance") + big(hours(t.movingSec), "moving") + big(Math.round(t.elevGainM).toLocaleString() + " m", "climbed") + big(d.activeDays, d.activeDays === 1 ? "active day" : "active days") + "</div>" +
        '<div class="card"><h2 style="margin-top:0">Month by month</h2><div class="yr-months" role="img" aria-label="Distance each month">' + d.months.map(function (m, i) { var v = m.distanceM || m.n; return '<div><i style="height:' + (v ? Math.max(4, (v / max) * 100) : 0) + '%" title="' + esc(MONTHS[i] + ": " + m.n + " activities, " + km(m.distanceM)) + '"></i><span>' + MONTHS[i][0] + "</span></div>"; }).join("") + "</div></div>" +
        '<div class="grid side-l"><div class="card"><h2 style="margin-top:0">Sports</h2>' + d.sports.map(function (s) { return '<div class="spread yr-row"><b>' + esc(s.sport) + "</b><span>" + s.n + " · " + esc(km(s.distanceM)) + " · " + esc(hours(s.movingSec)) + "</span></div>"; }).join("") + "</div>" +
        '<div class="card"><h2 style="margin-top:0">Highlights</h2>' +
          '<div class="yr-row"><span>Longest</span> ' + link(d.longest, d.longest && esc(km(d.longest.value))) + "</div>" +
          '<div class="yr-row"><span>Longest time</span> ' + link(d.longestTime, d.longestTime && esc(hours(d.longestTime.value))) + "</div>" +
          (d.biggestClimb ? '<div class="yr-row"><span>Biggest climb</span> ' + link(d.biggestClimb, Math.round(d.biggestClimb.value) + " m") + "</div>" : "") +
          (d.streak && d.streak.len > 1 ? '<div class="yr-row"><span>Best streak</span> ' + d.streak.len + " days in a row (" + esc(day(d.streak.from)) + " to " + esc(day(d.streak.to)) + ")</div>" : "") +
          (d.week ? '<div class="yr-row"><span>Biggest week</span> from ' + esc(day(d.week.start)) + ": " + esc(km(d.week.distanceM)) + ", " + d.week.n + " activities</div>" : "") +
          '<div class="yr-row"><span>You were</span> ' + esc(WHEN[d.timeOfDay]) + "</div>" +
          (d.gear ? '<div class="yr-row"><span>Most used gear</span> ' + esc(d.gear.name) + " · " + esc(km(d.gear.distanceM)) + "</div>" : "") + "</div></div>" +
        (d.prs.length ? '<div class="card"><h2 style="margin-top:0">Personal bests set</h2>' + d.prs.map(function (p) { return '<div class="spread yr-row"><span><b>' + esc(p.label) + "</b> " + esc(p.sport.toLowerCase()) + "</span><span>" + (p.sec ? esc(fmt.dur(p.sec)) + " · " : "") + '<a href="/fitness/activity/' + p.id + '" data-link>' + esc(p.title) + "</a></span></div>"; }).join("") + "</div>" : "") +
        '<div class="card"><h2 style="margin-top:0">With others</h2><div class="yr-bigs s">' + big(d.kudos, "kudos received") + big(d.comments, "comments") + big(d.photos, "photos") + big(d.eventsGone, "club events") + big(d.plansFinished, "plans finished") + "</div>" +
          (d.mostKudos ? '<div class="yr-row"><span>Most kudos</span> ' + link(d.mostKudos, d.mostKudos.value + " kudos") + "</div>" : "") + "</div>" +
        '<p class="small faint">Worked out from your own activities in India time. Only you can see this page.' + (d.first ? " First of the year: " + link(d.first) + "." : "") + "</p></div>";
    });
  }
  F.page(/^\/fitness\/year$/, function () { return yearPage(null); }, true);
  F.page(/^\/fitness\/year\/(\d{4})$/, yearPage, true);
})();
