// HIICROW EMS Command, master plan Phase 6: dispatch board, call pages, units, settings.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  var PRI = { 1: ["P1", "bad"], 2: ["P2", "warn"], 3: ["P3", "info"], 4: ["P4", "plain"] };
  var ST = { Pending: "warn", Assigned: "info", Closed: "good", Cancelled: "plain" };
  var UNIT = ["Assigned", "En route", "On scene", "Transporting", "At hospital", "Cleared"];
  var pri = function (p) { var x = PRI[p] || PRI[2]; return E.badge(x[0], x[1]); };
  var ago = function (t) { var s = Math.max(0, (Date.now() - new Date(t)) / 1000); return s < 60 ? "just now" : s < 3600 ? Math.floor(s / 60) + " min" : Math.floor(s / 3600) + " h " + Math.floor((s % 3600) / 60) + " min"; };
  E.navItem({ group: "Operations", href: "/ems/dispatch", label: "Dispatch", icon: "bell", show: function () { return E.can("dispatch.view"); } });

  var callForm = function (types, c) {
    c = c || { title: "", type: types[0], priority: 2, location: "", postal: "", details: "", caller: "" };
    return '<div class="form"><label class="f"><span>What happened</span><input class="in" name="title" maxlength="120" value="' + esc(c.title) + '" placeholder="e.g. Man down, not breathing"></label>' +
      '<div class="two"><label class="f"><span>Type</span><select class="in" name="type">' + E.opts(types, c.type) + '</select></label><label class="f"><span>Priority</span><select class="in" name="priority">' + E.opts([["1", "P1: life-threatening"], ["2", "P2: urgent"], ["3", "P3: non-urgent"], ["4", "P4: routine / transfer"]], String(c.priority)) + "</select></label></div>" +
      '<div class="two"><label class="f"><span>Location</span><input class="in" name="location" maxlength="160" value="' + esc(c.location) + '"></label><label class="f"><span>Postal</span><input class="in" name="postal" maxlength="12" value="' + esc(c.postal) + '"></label></div>' +
      '<label class="f"><span>Caller</span><input class="in" name="caller" maxlength="80" value="' + esc(c.caller) + '"></label><label class="f"><span>Details</span><textarea class="in" rows="3" name="details" maxlength="2000">' + esc(c.details) + "</textarea></label></div>";
  };

  /* ---------- board ---------- */
  E.page(/^\/ems\/dispatch$/, function () {
    return E.api("GET", "/dispatch/board").then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._db = d;
      var units = function (c) { return c.units.length ? c.units.map(function (u) { return '<span class="badge ' + (u.status === "Cleared" ? "plain" : "info") + '">' + esc(u.callSign || u.name) + " · " + esc(u.status) + "</span>"; }).join(" ") : '<span class="muted small">No units</span>'; };
      var mineOpen = d.open.filter(function (c) { return c.units.some(function (u) { return u.id === E.me.id && u.status !== "Cleared"; }); })[0];
      return '<div class="page-head"><div><h1>Dispatch</h1><p class="sub">Open calls first by priority. Calls also arrive from the game server when its script sends them.</p></div><div class="row">' +
        (d.can.create ? '<button class="btn pri" data-newcall>New call</button>' : "") + '<a class="btn" href="/ems/dispatch/history">All calls</a>' + (d.can.manage ? '<a class="btn" href="/ems/dispatch/settings">Settings</a>' : "") + "</div></div>" +
        (!d.me.onDuty && d.settings.requireDuty ? '<div class="msg warn">You\'re off PHMC duty. Clock in to attach to calls.</div>' : "") +
        (mineOpen ? '<div class="msg good">You\'re on <a href="/ems/dispatch/' + mineOpen.id + '"><b>' + esc(mineOpen.ref) + "</b> " + esc(mineOpen.title) + "</a>.</div>" : "") +
        '<div class="grid g2" style="align-items:start;grid-template-columns:2fr 1fr"><div class="card"><h2>Open calls (' + d.open.length + ")</h2>" +
        E.table(["", "Call", "Location", "Units", "Waiting"], d.open.map(function (c) { return [pri(c.priority), "<b>" + esc(c.ref) + "</b> " + esc(c.title) + '<div class="muted small">' + esc(c.type) + (c.source === "fivem" ? " · from game" : "") + "</div>", esc(c.location || "–") + (c.postal ? ' <span class="muted small">' + esc(c.postal) + "</span>" : ""), units(c), ago(c.createdAt)]; }), E.empty("No open calls", "Quiet for now."), function (i) { return 'data-href="/ems/dispatch/' + d.open[i].id + '"'; }) + "</div>" +
        '<div class="card"><h2>Units on duty (' + d.units.length + ")</h2>" + (d.units.length ? d.units.map(function (u) { return '<div class="spread" style="border-top:1px solid var(--line);padding:6px 0"><span><b>' + esc(u.callSign || "–") + "</b> " + esc(u.name) + "</span>" + (u.busy ? '<a class="badge info" href="/ems/dispatch/' + u.busy.call + '">' + esc(u.busy.ref) + " · " + esc(u.busy.status) + "</a>" : E.badge("Available", "good")) + "</div>"; }).join("") : '<p class="muted">Nobody is clocked in.</p>') + "</div></div>" +
        '<div class="card" style="margin-top:14px"><h2>Recently closed</h2>' + E.table(["Call", "Outcome", "Closed"], d.recent.map(function (c) { return ["<b>" + esc(c.ref) + "</b> " + esc(c.title), E.badge(c.status, ST[c.status]) + " " + esc(c.outcome || ""), E.fmt.dt(c.closedAt)]; }), E.empty("Nothing yet", ""), function (i) { return 'data-href="/ems/dispatch/' + d.recent[i].id + '"'; }) + "</div>";
    });
  }, { title: "Dispatch", perm: "dispatch.view", after: function () {
    var d = E._db; if (!d) return;
    var b = $("[data-newcall]"); if (b) b.onclick = function () { E.dialog({ title: "New call", wide: true, body: callForm(d.settings.types), ok: "Create call", submit: function (f) { return E.send("POST", "/dispatch/calls", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); };
  } });

  /* ---------- all calls ---------- */
  E.page(/^\/ems\/dispatch\/history$/, function () {
    var p = E.params(), st = p.get("status") || "all";
    return E.api("GET", "/dispatch/calls?status=" + st + "&page=" + (p.get("page") || 1)).then(function (d) {
      if (!d.success) return E.errorBox(d);
      return '<div class="page-head"><div><h1>All calls</h1><p class="sub">' + d.total + ' call' + (d.total === 1 ? "" : "s") + '</p></div><a class="btn" href="/ems/dispatch">Board</a></div><div class="filters">' + ["all", "open", "closed"].map(function (k) { return '<a class="btn sm' + (k === st ? " pri" : "") + '" href="/ems/dispatch/history?status=' + k + '">' + k[0].toUpperCase() + k.slice(1) + "</a>"; }).join("") + "</div>" +
        E.table(["", "Call", "Location", "Status", "Created"], d.items.map(function (c) { return [pri(c.priority), "<b>" + esc(c.ref) + "</b> " + esc(c.title), esc(c.location || "–"), E.badge(c.status, ST[c.status]), E.fmt.dt(c.createdAt)]; }), E.empty("No calls", ""), function (i) { return 'data-href="/ems/dispatch/' + d.items[i].id + '"'; });
    });
  }, { title: "All calls", perm: "dispatch.view" });

  /* ---------- one call ---------- */
  E.page(/^\/ems\/dispatch\/([a-f0-9]{24})$/, function (m) {
    return Promise.all([E.api("GET", "/dispatch/calls/" + m), E.api("GET", "/dispatch/board")]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d);
      var c = d.call, me = c.units.filter(function (u) { return u.id === E.me.id; })[0], open = c.status === "Pending" || c.status === "Assigned";
      E._call = { c: c, can: d.can, board: r[1] };
      var actions = '<div class="row" style="flex-wrap:wrap">' +
        (open && !me ? '<button class="btn pri" data-attach>Attach me</button>' : "") +
        (open && me && me.status !== "Cleared" ? UNIT.slice(1).map(function (s) { return '<button class="btn sm' + (me.status === s ? " pri" : "") + '" data-ustat="' + s + '">' + s + "</button>"; }).join("") : "") +
        (open && d.can.manage ? '<button class="btn sm" data-assign>Assign a unit</button><button class="btn sm" data-editcall>Edit</button>' : "") +
        (open && (d.can.manage || me) ? '<button class="btn sm" data-note>Add note</button><button class="btn sm good" data-close>Close call</button>' : "") +
        (open && d.can.manage ? '<button class="btn sm bad" data-cancel>Cancel</button>' : "") +
        (!open && d.can.manage ? '<button class="btn sm" data-reopen>Reopen</button>' : "") + "</div>";
      return '<div class="page-head"><div><h1>' + esc(c.ref) + " " + esc(c.title) + '</h1><p class="sub">' + pri(c.priority) + " " + E.badge(c.status, ST[c.status]) + " · " + esc(c.type) + (c.source === "fivem" ? " · from game server " + esc(c.server) : "") + '</p></div><a class="btn" href="/ems/dispatch">Board</a></div>' +
        '<div class="card">' + actions + "</div>" +
        '<div class="grid g2" style="align-items:start;margin-top:14px"><div class="card"><h2>Details</h2><dl class="facts"><dt>Location</dt><dd>' + esc(c.location || "–") + "</dd><dt>Postal</dt><dd>" + esc(c.postal || "–") + "</dd><dt>Caller</dt><dd>" + esc(c.caller || "–") + "</dd><dt>Created</dt><dd>" + E.fmt.dt(c.createdAt) + "</dd>" + (c.coords ? '<dt>Coordinates</dt><dd class="mono">' + c.coords.x.toFixed(1) + ", " + c.coords.y.toFixed(1) + "</dd>" : "") + (c.outcome ? "<dt>Outcome</dt><dd>" + esc(c.outcome) + "</dd>" : "") + "</dl>" + (c.details ? '<p style="white-space:pre-wrap">' + esc(c.details) + "</p>" : "") +
        "<h3>Units</h3>" + (c.units.length ? E.table(["Unit", "Status", "Since"], c.units.map(function (u) { return ["<b>" + esc(u.callSign || "–") + "</b> " + esc(u.name), (d.can.manage && open && u.status !== "Cleared" && u.id !== E.me.id ? '<select class="in" style="width:auto" data-setunit="' + u.id + '">' + E.opts(UNIT.slice(1), u.status) + "</select>" : esc(u.status)), E.fmt.dt(u.at)]; })) : '<p class="muted">No units yet.</p>') + "</div>" +
        '<div class="card"><h2>Timeline</h2>' + c.timeline.slice().reverse().map(function (t) { return '<div style="border-top:1px solid var(--line);padding:6px 0"><div>' + esc(t.text) + '</div><div class="muted small">' + esc(t.byName) + " · " + E.fmt.dt(t.at) + "</div></div>"; }).join("") + "</div></div>";
    });
  }, { title: "Call", perm: "dispatch.view", after: function () {
    var x = E._call; if (!x) return; var c = x.c, base = "/dispatch/calls/" + c.id;
    var go = function (path, body) { return E.api("POST", base + path, body || {}).then(function (r) { E.toast(r.success ? "Done." : r.message, !r.success); if (r.success) E.route(); return r; }); };
    var b = $("[data-attach]"); if (b) b.onclick = function () { go("/attach"); };
    $$("[data-ustat]").forEach(function (el) { el.onclick = function () { go("/unit", { status: el.dataset.ustat }); }; });
    $$("[data-setunit]").forEach(function (el) { el.onchange = function () { go("/unit", { member: el.dataset.setunit, status: el.value }); }; });
    b = $("[data-assign]"); if (b) b.onclick = function () {
      var free = (x.board.units || []).filter(function (u) { return !c.units.some(function (cu) { return cu.id === u.id; }); });
      if (!free.length) return E.toast("Nobody else is on duty.", true);
      E.dialog({ title: "Assign a unit", body: '<div class="form"><label class="f"><span>Unit on duty</span><select class="in" name="member">' + E.opts(free.map(function (u) { return [u.id, (u.callSign ? u.callSign + " · " : "") + u.name + (u.busy ? " (on " + u.busy.ref + ")" : "")]; })) + "</select></label></div>", ok: "Assign", submit: function (f) { return E.send("POST", base + "/assign", E.formData(f)); } }).then(function (r) { if (r) E.route(); });
    };
    b = $("[data-editcall]"); if (b) b.onclick = function () { E.dialog({ title: "Edit call", wide: true, body: callForm(x.board.settings.types, c), submit: function (f) { return E.send("PUT", base, E.formData(f)); } }).then(function (r) { if (r) E.route(); }); };
    b = $("[data-note]"); if (b) b.onclick = function () { E.dialog({ title: "Add a note", body: '<div class="form"><label class="f"><span>Note</span><input class="in" name="text" maxlength="300"></label></div>', ok: "Add", submit: function (f) { return E.send("POST", base + "/note", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); };
    b = $("[data-close]"); if (b) b.onclick = function () { E.dialog({ title: "Close " + c.ref, body: '<div class="form"><label class="f"><span>Outcome</span><input class="in" name="outcome" maxlength="500" placeholder="e.g. Transported to Pillbox, stable"></label></div>', ok: "Close call", submit: function (f) { return E.send("POST", base + "/close", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); };
    b = $("[data-cancel]"); if (b) b.onclick = function () { E.dialog({ title: "Cancel " + c.ref, danger: true, body: '<div class="form"><label class="f"><span>Why</span><input class="in" name="outcome" maxlength="500"></label></div>', ok: "Cancel call", submit: function (f) { return E.send("POST", base + "/cancel", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); };
    b = $("[data-reopen]"); if (b) b.onclick = function () { go("/reopen"); };
  } });

  /* ---------- settings ---------- */
  E.page(/^\/ems\/dispatch\/settings$/, function () {
    return E.api("GET", "/dispatch/settings").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var s = d.settings;
      return '<div class="page-head"><div><h1>Dispatch settings</h1><p class="sub">Saved changes are kept in the settings history and can be put back.</p></div><a class="btn" href="/ems/dispatch">Board</a></div>' +
        '<form class="card form" id="dsF"><label class="f"><span>Call types (comma-separated)</span><input class="in" name="types" value="' + esc(s.types.join(", ")) + '"></label>' +
        '<label class="check"><input type="checkbox" name="requireDuty"' + (s.requireDuty ? " checked" : "") + "> Members must be on PHMC duty to attach to a call</label>" +
        '<label class="f"><span>Notify everyone on duty for calls of priority</span><select class="in" name="notifyPriority">' + E.opts([["1", "P1 only"], ["2", "P1 and P2"], ["3", "P1 to P3"], ["4", "Every call"]], String(s.notifyPriority)) + "</select></label>" +
        '<label class="f"><span>Reason for the change (optional)</span><input class="in" name="reason" maxlength="300"></label>' + (d.canEdit ? '<div><button class="btn pri">Save</button></div>' : "") + "</form>" +
        '<div class="card" style="margin-top:14px"><h2>From the game server</h2><p class="small">The PHMC bridge resource (1.1.0) adds <b>/emsattach NUMBER</b> and <b>/emsunit STATUS</b>, and other scripts can create calls with <code>exports.phmc_ems_bridge:CreateCall({...})</code>. ' + E.badge("Not yet tested on a live QBCore or Qbox server", "warn") + "</p></div>";
    });
  }, { title: "Dispatch settings", perm: "dispatch.manage", after: function () {
    var f = $("#dsF"); if (f) f.onsubmit = function (e) { e.preventDefault(); var v = E.formData(f); E.api("PUT", "/dispatch/settings", { types: v.types, requireDuty: f.requireDuty.checked, notifyPriority: Number(v.notifyPriority), reason: v.reason }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); }); };
  } });

  // live: refresh the board or the open call when something changes
  var liveT; E.onLive("dispatch", function (ev) { var p = location.pathname; if (p === "/ems/dispatch" || (ev && p === "/ems/dispatch/" + ev.id)) { clearTimeout(liveT); liveT = setTimeout(function () { if (!$("#modal .dialog")) E.route(); }, 400); } });
})();
