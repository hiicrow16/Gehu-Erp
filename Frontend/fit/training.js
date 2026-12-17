// Hiicrow Fitness Phase D pages: gear (/fitness/gear), goals (/fitness/goals) and training plans (/fitness/training),
// plus the dashboard's "today's training" and goals cards and the gear line on an activity. Every number comes
// from the server, which works it out from real activities.
(function () {
  "use strict";
  var F = window.Fit; if (!F || !F.fmt) return;
  var $ = F.$, esc = F.esc, api = F.api, fmt = F.fmt;
  var SPORTS = fmt.ALL;
  var KIND = { shoes: "Shoes", bike: "Bike", other: "Other" };
  var km = function (m) { return (Math.round((m || 0) / 100) / 10).toLocaleString() + " km"; };
  var dayName = function (d) { return new Date(d + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }); };
  // 25 min, 1.5 h
  var hm = function (sec) { return sec >= 3600 ? Math.round((sec / 3600) * 10) / 10 + " h" : Math.round(sec / 60) + " min"; };
  var bar = function (pct, cls) { return '<div class="pbar' + (cls ? " " + cls : "") + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + Math.min(100, pct) + '%"></i></div>'; };
  function dialog(html) { var d = document.createElement("dialog"); d.innerHTML = html; document.body.appendChild(d); d.showModal(); d.addEventListener("close", function () { d.remove(); }); return d; }
  function formDialog(html, onSave) {
    var d = dialog('<form method="dialog">' + html + '<div class="row" style="justify-content:flex-end;margin-top:6px"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="save">Save</button></div></form>');
    var f = $("form", d);
    f.addEventListener("submit", function (e) {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      var b = f.querySelector("[value=save]"); F.busy(b, true, "Saving…");
      onSave(f).then(function (r) { F.busy(b, false); if (!r.success) return F.msg($(".m", f), r.message); d.close(); F.toast(r.message || "Saved"); F.go(location.pathname + location.search, true); });
    });
    return d;
  }
  var tabs = function (on) {
    return '<div class="tabbar" role="tablist" style="margin-bottom:14px">' + [["training", "Training plan"], ["goals", "Goals"], ["gear", "Gear"]].map(function (t) { return '<a role="tab" aria-selected="' + (t[0] === on) + '" class="' + (t[0] === on ? "on" : "") + '" href="/fitness/' + t[0] + '" data-link>' + t[1] + "</a>"; }).join("") + "</div>";
  };

  /* ================= gear ================= */
  function gearPage() {
    F.setTitle("Gear");
    return api("GET", "/gear").then(function (d) {
      if (!d.success) return '<div class="msg bad">' + esc(d.message) + "</div>";
      var live = d.gear.filter(function (g) { return !g.retired; }), old = d.gear.filter(function (g) { return g.retired; });
      F.then(gearPage, function () { wireGear(d.gear); });
      return '<div style="max-width:860px;margin:0 auto">' + tabs("gear") + '<div class="spread"><h1>Gear</h1><button class="btn o sm" data-gearadd>Add shoes or a bike</button></div>' +
        '<p class="muted small" style="margin-top:0">The distance is what was on it when you added it, plus your activities that use it. Set it as the default for a sport and new activities get it.</p>' +
        (live.length ? '<div class="gear-grid">' + live.map(gearCard).join("") + "</div>" : '<div class="card">' + F.empty("route", "No gear yet", "Add your running shoes or bike to see how far they've gone, and get a reminder when shoes are worn out.", '<button class="btn o" data-gearadd>Add gear</button>') + "</div>") +
        (old.length ? '<h2 style="margin-top:22px">Retired</h2><div class="gear-grid">' + old.map(gearCard).join("") + "</div>" : "") + "</div>";
    });
  }
  function gearCard(g) {
    var pct = g.alertM ? Math.round((g.distanceM / g.alertM) * 100) : 0;
    return '<div class="card gear-card' + (g.retired ? " retired" : "") + '" data-gear="' + g.id + '"><div class="spread"><span class="tag">' + KIND[g.kind] + "</span>" + (g.retired ? '<span class="tag">Retired</span>' : g.due ? '<span class="tag warn">Due</span>' : "") + "</div>" +
      "<h3>" + esc(g.name) + "</h3>" + (g.brand || g.model ? '<div class="small muted">' + esc([g.brand, g.model].filter(Boolean).join(" ")) + "</div>" : "") +
      '<div class="gear-km">' + km(g.distanceM) + "</div>" +
      '<div class="small faint">' + g.activities + (g.activities === 1 ? " activity" : " activities") + (g.startM ? " · " + km(g.startM) + " before" : "") + (g.lastUsed ? " · last " + esc(fmt.when(g.lastUsed)) : "") + "</div>" +
      (g.alertM ? bar(pct, g.due ? "warn" : "") + '<div class="small faint">' + (g.due ? "Passed the " + km(g.alertM) + " reminder" : km(Math.max(0, g.alertM - g.distanceM)) + " to the " + km(g.alertM) + " reminder") + "</div>" : "") +
      (g.defaultFor.length ? '<div class="small" style="margin-top:6px">Default for ' + g.defaultFor.map(esc).join(", ") + "</div>" : "") +
      (g.notes ? '<p class="small muted" style="margin:6px 0 0;white-space:pre-line">' + esc(g.notes) + "</p>" : "") +
      '<div class="row wrap" style="margin-top:10px"><button class="btn sm" data-gearedit>Edit</button><button class="btn sm ghost" data-gearretire>' + (g.retired ? "Bring back" : "Retire") + '</button><button class="btn sm danger" data-geardel>Delete</button></div></div>';
  }
  function gearForm(g) {
    g = g || { kind: "shoes", name: "", brand: "", model: "", startM: 0, alertM: null, defaultFor: [], notes: "" };
    return '<h2>' + (g.id ? "Edit gear" : "Add gear") + '</h2><div class="m"></div>' +
      '<div class="two"><label class="f"><span>Kind</span><select class="in" name="kind">' + Object.keys(KIND).map(function (k) { return '<option value="' + k + '"' + (k === g.kind ? " selected" : "") + ">" + KIND[k] + "</option>"; }).join("") + '</select></label>' +
      '<label class="f"><span>Name</span><input class="in" name="name" maxlength="60" required value="' + esc(g.name) + '" placeholder="Blue racers"></label></div>' +
      '<div class="two"><label class="f"><span>Brand</span><input class="in" name="brand" maxlength="40" value="' + esc(g.brand) + '"></label><label class="f"><span>Model</span><input class="in" name="model" maxlength="40" value="' + esc(g.model) + '"></label></div>' +
      '<div class="two"><label class="f"><span>Distance already on it (km)</span><input class="in" name="startKm" type="number" min="0" step="0.1" value="' + (g.startM ? Math.round(g.startM / 100) / 10 : "") + '"></label>' +
      '<label class="f"><span>Remind me at (km)</span><input class="in" name="alertKm" type="number" min="1" step="1" value="' + (g.alertM ? Math.round(g.alertM / 1000) : "") + '" placeholder="e.g. 700 for shoes"><div class="hint">You get one notification when it passes this.</div></label></div>' +
      '<fieldset class="f"><legend>Use for new activities of</legend><div class="chips">' + SPORTS.map(function (s) { return '<label class="chip"><input type="checkbox" name="defaultFor" value="' + s + '"' + (g.defaultFor.indexOf(s) >= 0 ? " checked" : "") + "><span>" + s + "</span></label>"; }).join("") + "</div></fieldset>" +
      '<label class="f"><span>Notes</span><textarea class="in" name="notes" maxlength="300">' + esc(g.notes) + "</textarea></label>";
  }
  function gearBody(f) {
    return { kind: f.kind.value, name: f.name.value, brand: f.brand.value, model: f.model.value, startKm: f.startKm.value, alertKm: f.alertKm.value, notes: f.notes.value,
      defaultFor: Array.prototype.slice.call(f.querySelectorAll("[name=defaultFor]:checked")).map(function (x) { return x.value; }) };
  }
  function wireGear(list) {
    var find = function (el) { var id = el.closest("[data-gear]").dataset.gear; return list.find(function (g) { return g.id === id; }); };
    document.querySelectorAll("[data-gearadd]").forEach(function (b) { b.onclick = function () { formDialog(gearForm(), function (f) { return api("POST", "/gear", gearBody(f)); }); }; });
    document.querySelectorAll("[data-gearedit]").forEach(function (b) { b.onclick = function () { var g = find(b); formDialog(gearForm(g), function (f) { return api("PUT", "/gear/" + g.id, gearBody(f)); }); }; });
    document.querySelectorAll("[data-gearretire]").forEach(function (b) { b.onclick = function () { var g = find(b); api("PUT", "/gear/" + g.id, { retired: !g.retired }).then(function (r) { F.toast(r.success ? (g.retired ? "Back in use" : "Retired") : r.message); if (r.success) F.go("/fitness/gear", true); }); }; });
    document.querySelectorAll("[data-geardel]").forEach(function (b) { b.onclick = function () { var g = find(b); if (!confirm('Delete "' + g.name + '"? Its activities are kept, without gear.')) return; api("DELETE", "/gear/" + g.id).then(function (r) { F.toast(r.message); if (r.success) F.go("/fitness/gear", true); }); }; });
  }
  F.page(/^\/fitness\/gear$/, gearPage, true);

  // on an activity page (owner): "Gear: Blue racers · 412 km"
  F.gearLine = function (a) {
    var el = $("[data-gearline]"); if (!el) return;
    api("GET", "/gear").then(function (d) {
      var g = d.success && d.gear.find(function (x) { return x.id === a.gear; });
      if (g && el.isConnected) el.innerHTML = 'Gear: <a href="/fitness/gear" data-link>' + esc(g.name) + "</a> · " + km(g.distanceM) + " in total";
    });
  };

  /* ================= goals ================= */
  var METRIC = { distance: "Distance", time: "Time", count: "Activities", elevation: "Climb" };
  var PERIOD = { week: "This week", month: "This month", year: "This year" };
  var EVERY = { week: "Weekly", month: "Monthly", year: "Yearly" };
  function amount(metric, v) {
    if (metric === "distance") return km(v);
    if (metric === "time") return hm(v);
    if (metric === "elevation") return Math.round(v).toLocaleString() + " m";
    return v + (v === 1 ? " activity" : " activities");
  }
  function goalCard(g, small) {
    var what = EVERY[g.period] + " " + METRIC[g.metric].toLowerCase() + (g.sport ? " · " + g.sport : " · all sports");
    return '<div class="' + (small ? "goal-mini" : "card goal-card") + '" data-goal="' + g.id + '"><div class="spread"><b>' + esc(what) + "</b>" + (g.hit ? '<span class="tag good">Reached</span>' : '<span class="small faint">' + g.daysLeft + (g.daysLeft === 1 ? " day left" : " days left") + "</span>") + "</div>" +
      '<div class="goal-num"><b>' + esc(amount(g.metric, g.value)) + '</b> <span class="faint">of ' + esc(amount(g.metric, g.target)) + "</span></div>" + bar(g.pct, g.hit ? "good" : "") +
      (!small && g.past && g.past.length ? '<div class="goal-past" aria-label="Earlier periods">' + g.past.slice().reverse().map(function (p) { return '<span class="' + (p.hit ? "hit" : "") + '" title="' + esc(p.key + ": " + amount(g.metric, p.value)) + '"></span>'; }).join("") + '<span class="small faint">last ' + g.past.length + "</span></div>" : "") +
      (small ? "" : '<div class="row wrap" style="margin-top:10px"><button class="btn sm" data-goaledit>Change target</button><button class="btn sm danger" data-goaldel>Remove</button></div>') + "</div>";
  }
  function goalsPage() {
    F.setTitle("Goals");
    return api("GET", "/goals?history=6").then(function (d) {
      if (!d.success) return '<div class="msg bad">' + esc(d.message) + "</div>";
      F.then(goalsPage, function () { wireGoals(d.goals); });
      return '<div style="max-width:860px;margin:0 auto">' + tabs("goals") + '<div class="spread"><h1>Goals</h1><button class="btn o sm" data-goaladd>Set a goal</button></div>' +
        '<p class="muted small" style="margin-top:0">Progress counts your activities in the current week (from Monday), month or year, India time. The dots show earlier periods: filled means reached.</p>' +
        (d.goals.length ? '<div class="goal-grid">' + d.goals.map(function (g) { return goalCard(g); }).join("") + "</div>" : '<div class="card">' + F.empty("route", "No goals yet", "Set a target for the week, month or year: distance, time, number of activities or climb.", '<button class="btn o" data-goaladd>Set a goal</button>') + "</div>") + "</div>";
    });
  }
  var UNIT = { distance: ["km", 1000], time: ["hours", 3600], count: ["activities", 1], elevation: ["metres", 1] };
  function wireGoals(list) {
    document.querySelectorAll("[data-goaladd]").forEach(function (b) {
      b.onclick = function () {
        var d = formDialog('<h2>Set a goal</h2><div class="m"></div><div class="two"><label class="f"><span>Every</span><select class="in" name="period"><option value="week">Week</option><option value="month">Month</option><option value="year">Year</option></select></label>' +
          '<label class="f"><span>Sport</span><select class="in" name="sport"><option value="">All sports</option>' + SPORTS.map(function (s) { return "<option>" + s + "</option>"; }).join("") + "</select></label></div>" +
          '<div class="two"><label class="f"><span>Measure</span><select class="in" name="metric">' + Object.keys(METRIC).map(function (k) { return '<option value="' + k + '">' + METRIC[k] + "</option>"; }).join("") + "</select></label>" +
          '<label class="f"><span>Target (<span data-unit>km</span>)</span><input class="in" name="target" type="number" min="0.1" step="any" required></label></div>', function (f) {
          return api("POST", "/goals", { period: f.period.value, sport: f.sport.value, metric: f.metric.value, target: Number(f.target.value) * UNIT[f.metric.value][1] });
        });
        var f = $("form", d); f.metric.onchange = function () { $("[data-unit]", f).textContent = UNIT[f.metric.value][0]; };
      };
    });
    document.querySelectorAll("[data-goaledit]").forEach(function (b) {
      b.onclick = function () {
        var g = list.find(function (x) { return x.id === b.closest("[data-goal]").dataset.goal; }), u = UNIT[g.metric];
        formDialog('<h2>Change target</h2><div class="m"></div><label class="f"><span>' + esc(EVERY[g.period] + " " + METRIC[g.metric].toLowerCase()) + " (" + u[0] + ')</span><input class="in" name="target" type="number" min="0.1" step="any" required value="' + Math.round((g.target / u[1]) * 10) / 10 + '"></label>', function (f) {
          return api("PUT", "/goals/" + g.id, { target: Number(f.target.value) * u[1] });
        });
      };
    });
    document.querySelectorAll("[data-goaldel]").forEach(function (b) { b.onclick = function () { if (!confirm("Remove this goal?")) return; api("DELETE", "/goals/" + b.closest("[data-goal]").dataset.goal).then(function (r) { F.toast(r.message); if (r.success) F.go("/fitness/goals", true); }); }; });
  }
  F.page(/^\/fitness\/goals$/, goalsPage, true);

  /* ================= training plans ================= */
  var STATE = { done: "Done", missed: "Missed", today: "Today", upcoming: "" };
  function target(x) { return x.timeSec ? hm(x.timeSec) : km(x.distanceM); }
  function session(x, live) {
    return '<li class="sess ' + x.state + '" data-key="' + x.key + '"><div class="sess-day">' + esc(dayName(x.date)) + "</div><div class=\"sess-body\"><b>" + esc(x.title) + '</b> <span class="tag">' + esc(target(x)) + "</span>" +
      (STATE[x.state] ? ' <span class="tag st">' + STATE[x.state] + "</span>" : "") + '<div class="small muted">' + esc(x.text) + "</div>" +
      (x.by && x.by.id ? '<div class="small">Done with <a href="/fitness/activity/' + x.by.id + '" data-link>' + esc(x.by.title) + "</a></div>" : "") +
      (live && x.state !== "upcoming" && !(x.by && x.by.id) ? '<button class="btn sm ' + (x.by === "ticked" ? "ghost" : "") + '" data-tick="' + x.key + '" data-done="' + (x.by !== "ticked") + '">' + (x.by === "ticked" ? "Untick" : "I did this") + "</button>" : "") + "</div></li>";
  }
  function trainingPage() {
    F.setTitle("Training plan");
    return Promise.all([api("GET", "/training"), api("GET", "/training/plans")]).then(function (r) {
      var d = r[0], p = r[1];
      if (!d.success) return '<div class="msg bad">' + esc(d.message) + "</div>";
      F.then(trainingPage, function () { wireTraining(d); });
      var t = d.active, html = '<div style="max-width:860px;margin:0 auto">' + tabs("training");
      if (t) {
        var cur = t.week ? t.week - 1 : 0;
        html += '<div class="card"><div class="spread"><div><span class="faint small" style="font-weight:700">YOUR PLAN</span><h1 style="margin:2px 0">' + esc(t.plan.name) + "</h1>" +
          '<div class="small muted">' + (t.week ? "Week " + t.week + " of " + t.plan.weeks : "Starts in " + t.startsIn + (t.startsIn === 1 ? " day" : " days")) + " · " + esc(dayName(t.start)) + " to " + esc(dayName(t.end)) + "</div></div>" +
          '<button class="btn sm ghost" data-stop>Stop plan</button></div><div class="goal-num"><b>' + t.done + '</b> <span class="faint">of ' + t.total + " sessions done</span></div>" + bar(Math.round((t.done / t.total) * 100), "good") +
          '<p class="small faint" style="margin:8px 0 0">A session is ticked off by itself when you record or import an activity of that sport on that day that reaches 80% of it. You can also tick it yourself.</p></div>' +
          t.weeks.map(function (w, i) { return '<details class="card plan-week"' + (i === cur ? " open" : "") + "><summary><b>Week " + (i + 1) + "</b>" + (i === cur && t.week ? ' <span class="tag o">This week</span>' : "") + ' <span class="small faint">' + w.filter(function (x) { return x.state === "done"; }).length + " of " + w.length + ' done</span></summary><ol class="sess-list">' + w.map(function (x) { return session(x, true); }).join("") + "</ol></details>"; }).join("");
      } else {
        html += '<h1>Training plans</h1><p class="muted small" style="margin-top:0">Fixed, week-by-week plans. Pick one, start this week or next Monday, and your activities tick off the sessions.</p>' +
          '<div class="plan-grid">' + (p.success ? p.plans : []).map(function (x) {
            return '<div class="card plan-card"><span class="tag">' + esc(x.level) + "</span> <span class=\"tag\">" + esc(x.sport) + "</span><h3>" + esc(x.name) + '</h3><p class="small muted">' + esc(x.about) + '</p><p class="small"><b>Before you start:</b> ' + esc(x.for) + '</p><div class="small faint">' + x.weeks + " weeks · up to " + x.perWeek + ' sessions a week</div>' +
              '<div class="row wrap" style="margin-top:10px"><button class="btn sm o" data-start="' + x.id + '">Start</button><button class="btn sm ghost" data-preview="' + x.id + '">See every week</button></div></div>';
          }).join("") + "</div>";
      }
      if (d.history.length) html += '<h2 style="margin-top:22px">Earlier plans</h2><div class="card">' + d.history.map(function (h) { return '<div class="spread hist-row"><span><b>' + esc(h.plan.name) + '</b> <span class="small faint">' + esc(dayName(h.start)) + " to " + esc(dayName(h.end)) + '</span></span><span class="small">' + h.done + " of " + h.total + " done · " + (h.status === "finished" ? "Finished" : "Stopped") + "</span></div>"; }).join("") + "</div>";
      return html + '<p class="small faint" style="margin-top:14px">' + esc(d.note) + "</p></div>";
    });
  }
  function wireTraining(d) {
    document.querySelectorAll("[data-tick]").forEach(function (b) {
      b.onclick = function () { F.busy(b, true); api("POST", "/training/tick", { key: b.dataset.tick, done: b.dataset.done === "true" }).then(function (r) { if (!r.success) { F.busy(b, false); return F.toast(r.message); } F.go("/fitness/training", true); }); };
    });
    var stop = $("[data-stop]");
    if (stop) stop.onclick = function () { if (!confirm("Stop this plan? Your activities are kept, and you can start another plan.")) return; api("POST", "/training/stop").then(function (r) { F.toast(r.message); if (r.success) F.go("/fitness/training", true); }); };
    document.querySelectorAll("[data-start]").forEach(function (b) {
      b.onclick = function () {
        var dl = dialog('<form method="dialog" id="stF"><h2>Start this plan</h2><div class="m"></div><p class="small muted">' + esc(d.note) + '</p><label class="f"><span>When</span><select class="in" name="when"><option value="next">Next Monday</option><option value="this">This week (sessions already past are shown as missed)</option></select></label>' +
          '<div class="row" style="justify-content:flex-end"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="go">Start</button></div></form>');
        var f = $("#stF", dl);
        f.addEventListener("submit", function (e) {
          if (e.submitter && e.submitter.value === "cancel") return;
          e.preventDefault();
          api("POST", "/training", { plan: b.dataset.start, start: f.when.value }).then(function (r) { if (!r.success) return F.msg($(".m", f), r.message); dl.close(); F.toast(r.message); F.go("/fitness/training", true); });
        });
      };
    });
    document.querySelectorAll("[data-preview]").forEach(function (b) {
      b.onclick = function () {
        api("GET", "/training/plans/" + b.dataset.preview).then(function (r) {
          if (!r.success) return F.toast(r.message);
          var names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
          var dl = dialog('<div class="plan-preview"><div class="spread"><h2 style="margin:0">' + esc(r.plan.name) + '</h2><button class="btn sm" data-close>Close</button></div>' + r.plan.weeks.map(function (w, i) {
            return "<h3>Week " + (i + 1) + '</h3><ol class="sess-list">' + w.map(function (x) { return '<li class="sess"><div class="sess-day">' + names[x.d] + '</div><div class="sess-body"><b>' + esc(x.title) + '</b> <span class="tag">' + esc(target(x)) + '</span><div class="small muted">' + esc(x.text) + "</div></div></li>"; }).join("") + "</ol>";
          }).join("") + "</div>");
          $("[data-close]", dl).onclick = function () { dl.close(); };
        });
      };
    });
  }
  F.page(/^\/fitness\/training$/, trainingPage, true);

  /* ================= dashboard cards ================= */
  F.dashPlan = function () {
    var pl = $("[data-plan-today]"), gl = $("[data-goals-mini]");
    if (pl) api("GET", "/training").then(function (d) {
      if (!pl.isConnected || !d.success) return;
      var t = d.active;
      if (!t) { pl.innerHTML = '<div class="card flat"><h3>Training plans</h3><p class="small muted">Follow a week-by-week plan, from your first run to a half marathon.</p><a class="btn sm" href="/fitness/training" data-link>See plans</a></div>'; return; }
      var all = [].concat.apply([], t.weeks), todayKey = new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 10); // India date
      var x = all.find(function (y) { return y.date === todayKey; }), next = all.find(function (y) { return y.state === "upcoming"; });
      pl.innerHTML = '<div class="card"><div class="spread"><h3 style="margin:0">' + (x ? "Today" : "Next session") + '</h3><a class="small" href="/fitness/training" data-link>' + esc(t.plan.name) + "</a></div>" +
        (x ? '<p style="margin:8px 0 4px"><b>' + esc(x.title) + '</b></p><div class="small muted">' + esc(x.text) + "</div>" + (x.state === "done" ? '<span class="tag good" style="margin-top:8px">Done</span>' : "")
          : next ? '<p style="margin:8px 0 4px"><b>' + esc(next.title) + '</b></p><div class="small faint">' + esc(dayName(next.date)) + "</div>" : '<p class="small muted">No sessions left. Well done.</p>') +
        bar(Math.round((t.done / t.total) * 100), "good") + '<div class="small faint">' + t.done + " of " + t.total + " sessions done</div></div>";
    });
    if (gl) api("GET", "/goals").then(function (d) {
      if (!gl.isConnected || !d.success) return;
      gl.innerHTML = d.goals.length ? '<div class="card"><div class="spread"><h3 style="margin:0">Goals</h3><a class="small" href="/fitness/goals" data-link>All</a></div>' + d.goals.slice(0, 3).map(function (g) { return goalCard(g, true); }).join("") + "</div>"
        : '<div class="card flat"><h3>Goals</h3><p class="small muted">Set a weekly, monthly or yearly target.</p><a class="btn sm" href="/fitness/goals" data-link>Set a goal</a></div>';
    });
  };
})();
