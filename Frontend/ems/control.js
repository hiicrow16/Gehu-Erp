// HIICROW EMS Command: the PHMC Control Centre — health, modules, settings history (compare, restore) and HR rules.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  var see = function () { return E.canAny("sys.settings", "sys.modules", "sys.audit") || (E.me && E.me.isDirector); };
  E.navItem({ group: "Administration", href: "/ems/admin/control", label: "Control centre", icon: "shield", show: see });

  var AREA = { branding: "Branding", system: "System", security: "Security", duty: "Duty", discord: "Discord", fivem: "FiveM", google: "Google", recruitment: "Recruitment", training: "Training", hr: "HR rules", modules: "Modules", logos: "Logos" };
  var tabs = function (on) {
    return '<div class="row" style="margin:-4px 0 16px;gap:6px">' + [["", "Overview"], ["/modules", "Modules"], ["/history", "Settings history"], ["/hr", "HR rules"], ["/fields", "Profile fields"]].map(function (t) {
      return '<a class="btn' + (t[0] === on ? " pri" : "") + '" href="/ems/admin/control' + t[0] + '">' + t[1] + "</a>";
    }).join("") + "</div>";
  };
  var applied = function (a) { return a ? E.badge(a.text, a.state === "applied" ? "good" : "warn") : ""; };
  var dot = function (ok, text) { return E.badge(text, ok === true ? "good" : ok === false ? "bad" : "warn"); };
  var short = function (v) { var s = JSON.stringify(v); return s === undefined ? "–" : s.length > 140 ? s.slice(0, 140) + "…" : s; };

  /* ---------- overview ---------- */
  E.page(/^\/ems\/admin\/control$/, function () {
    return E.api("GET", "/control/overview").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var h = d.health, on = d.modules.filter(function (m) { return m.enabled; }).length;
      var fivem = h.fivem.servers.length ? h.fivem.servers.map(function (s) { return esc(s.name || s.key) + " " + dot(!s.stale && s.active, s.stale ? "no heartbeat" : "live, " + s.players + " players") + (s.framework ? ' <span class="muted small">' + esc(s.framework) + "</span>" : ""); }).join("<br>") : '<span class="muted">No game server registered</span>';
      return '<div class="page-head"><div><h1>Control centre</h1><p class="sub">Everything you can run from the website, and what still needs the server.</p></div></div>' + tabs("") +
        '<div class="cc-grid">' +
        '<div class="card"><h2>Website</h2><p>API ' + dot(h.api.ok, "online") + " · database " + dot(h.database.ok, h.database.ok ? "connected" : "not connected") + '</p><p class="muted small">Up ' + Math.round(h.api.uptime / 60) + " min" + (h.api.version ? " · build " + esc(h.api.version) : "") + '</p></div>' +
        '<div class="card"><h2>Discord</h2><p>' + (h.discord.tokenSet ? dot(h.discord.enabled && h.discord.state === "connected", h.discord.enabled ? (h.discord.state || "unknown") : "off") : dot(null, "pending: no bot token on the server")) + '</p><p class="muted small">' + h.discord.servers + " server" + (h.discord.servers === 1 ? "" : "s") + (h.discord.bot ? " · bot " + esc(h.discord.bot) : "") + ' · <a href="/ems/admin/discord">Open</a></p></div>' +
        '<div class="card"><h2>FiveM</h2><p>' + fivem + '</p><p class="muted small">' + (h.fivem.requireFiveM ? "Hours count only with a verified game connection" : "Hours come from PHMC duty") + ' · <a href="/ems/admin/fivem">Open</a></p></div>' +
        '<div class="card"><h2>Google</h2><p>' + (h.google.keySet ? "Sheets " + dot(h.google.sheets === "connected", h.google.sheets || "off") + " Drive " + dot(h.google.drive === "connected", h.google.drive || "off") : dot(null, "pending: no service account key")) + '</p><p class="muted small"><a href="/ems/admin/google">Open</a></p></div>' +
        "</div>" +
        '<div class="card" style="margin-top:14px"><div class="spread"><h2>Modules</h2><a class="btn" href="/ems/admin/control/modules">Manage</a></div><p>' + on + " of " + d.modules.length + " on. " + d.modules.map(function (m) { return E.badge(m.label, m.enabled ? "good" : "plain"); }).join(" ") + "</p></div>" +
        '<div class="card" style="margin-top:14px"><div class="spread"><h2>Recent settings changes</h2><a class="btn" href="/ems/admin/control/history">All ' + d.versions + "</a></div>" +
        (d.recent.length ? E.table(["#", "Area", "What", "By", "When", "Applied"], d.recent.map(function (v) { return ['<a href="/ems/admin/control/history/' + v.version + '">v' + v.version + "</a>", esc(AREA[v.area] || v.area), '<span class="small mono">' + esc(v.keys.join(", ")) + "</span>", esc(v.actorName), esc(E.fmt.dt(v.at)), applied(v.applied)]; })) : E.empty("No changes yet", "Changes made on any admin page are listed here from now on.")) + "</div>" +
        '<div class="card" style="margin-top:14px"><h2>Needs the server, not this panel</h2><p class="muted small">Normal settings are changed here. These are kept out of the website on purpose (secrets) or need new code:</p><ul>' +
        d.codeLevel.map(function (c) { return "<li><b>" + esc(c.what) + "</b>: " + esc(c.where) + "</li>"; }).join("") + "</ul></div>";
    });
  }, { title: "Control centre", perms: ["sys.settings", "sys.modules", "sys.audit"] });

  /* ---------- modules ---------- */
  E.page(/^\/ems\/admin\/control\/modules$/, function () {
    return E.api("GET", "/modules").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var can = E.can("sys.modules");
      return '<div class="page-head"><div><h1>Modules</h1><p class="sub">Switching a module off hides its pages and stops its API for everyone. Its records are kept and come back when you switch it on.</p></div></div>' + tabs("/modules") +
        E.table(["Module", "What it does", "Needs", "State", ""], d.modules.map(function (m) {
          return ["<b>" + esc(m.label) + "</b>", '<span class="small">' + esc(m.about) + "</span>",
            '<span class="small">' + (m.needs.length ? m.needs.map(function (n) { return esc(n.label); }).join(", ") : "–") + (m.neededBy.length ? '<div class="muted">Used by ' + m.neededBy.map(function (n) { return esc(n.label); }).join(", ") + "</div>" : "") + "</span>",
            E.badge(m.enabled ? "On" : "Off", m.enabled ? "good" : "plain"),
            can ? '<button class="btn' + (m.enabled ? "" : " pri") + '" data-mod="' + m.key + '" data-on="' + (m.enabled ? 0 : 1) + '">' + (m.enabled ? "Switch off" : "Switch on") + "</button>" : ""];
        }));
    });
  }, { title: "Modules", perms: ["sys.settings", "sys.modules", "sys.audit"], after: function () {
    $$("[data-mod]").forEach(function (b) {
      b.onclick = function () {
        var on = b.getAttribute("data-on") === "1", label = b.closest("tr").querySelector("b").textContent;
        E.dialog({ title: (on ? "Switch on " : "Switch off ") + label, danger: !on, ok: on ? "Switch on" : "Switch off",
          body: '<div class="form"><p style="margin:0">' + (on ? "Its pages and records come back for everyone with access." : "Its pages disappear and its API stops for everyone. Nothing is deleted.") + '</p><label class="f"><span>Reason (kept in the history)</span><input class="in" name="reason" maxlength="300"></label></div>',
          submit: function (f) { return E.send("PUT", "/modules/" + b.getAttribute("data-mod"), { enabled: on, reason: E.formData(f).reason }); } })
          .then(function (r) { if (r) { E.toast(r.message); E.loadMe().then(E.route); } });
      };
    });
  } });

  /* ---------- settings history ---------- */
  E.page(/^\/ems\/admin\/control\/history$/, function () {
    var p = E.params(), area = p.get("area") || "", page = p.get("page") || "1";
    return E.api("GET", "/config/history?page=" + encodeURIComponent(page) + (area ? "&area=" + encodeURIComponent(area) : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      return '<div class="page-head"><div><h1>Settings history</h1><p class="sub">Every settings change from every admin page, numbered. Open one to compare and restore.</p></div></div>' + tabs("/history") +
        '<form class="filters" id="chF"><select class="in" name="area"><option value="">All areas</option>' + E.opts(d.areas.map(function (a) { return [a, AREA[a] || a]; }), area) + '</select><button class="btn">Filter</button></form>' +
        E.table(["#", "Area", "Settings", "By", "Reason", "When", "Applied"], d.items.map(function (v) {
          return ["v" + v.version + (v.restoredFrom ? '<div class="muted small">restores v' + v.restoredFrom + "</div>" : ""), esc(AREA[v.area] || v.area), '<span class="small mono">' + esc(v.keys.join(", ")) + "</span>", esc(v.actorName), '<span class="small">' + esc(v.reason || "") + "</span>", esc(E.fmt.dt(v.at)), applied(v.applied)];
        }), E.empty("No changes yet", "Changes appear here as soon as someone saves settings."), function (i) { return ' data-href="/ems/admin/control/history/' + d.items[i].version + '"'; }) +
        (d.pages > 1 ? '<div class="row" style="margin-top:10px">' + (d.page > 1 ? '<a class="btn" href="?page=' + (d.page - 1) + (area ? "&area=" + area : "") + '">Newer</a>' : "") + '<span class="muted">Page ' + d.page + " of " + d.pages + "</span>" + (d.page < d.pages ? '<a class="btn" href="?page=' + (d.page + 1) + (area ? "&area=" + area : "") + '">Older</a>' : "") + "</div>" : "");
    });
  }, { title: "Settings history", perms: ["sys.settings", "sys.modules", "sys.audit"], after: function () {
    var f = $("#chF"); if (f) f.onsubmit = function (e) { e.preventDefault(); var a = E.formData(f).area; E.go("/ems/admin/control/history" + (a ? "?area=" + a : "")); };
  } });

  E.page(/^\/ems\/admin\/control\/history\/(\d+)$/, function (n) {
    return E.api("GET", "/config/history/" + n).then(function (d) {
      if (!d.success) return E.errorBox(d);
      var v = d.version, blocked = d.changedLater.length;
      E._cv = v.version;
      return '<div class="page-head"><div><h1>Settings version ' + v.version + '</h1><p class="sub">' + esc(AREA[v.area] || v.area) + " · " + esc(v.actorName) + " · " + esc(E.fmt.dt(v.at)) + (v.reason ? " · “" + esc(v.reason) + "”" : "") + '</p></div><div class="row"><a class="btn" href="/ems/admin/control/history">All versions</a>' +
        (d.canRestore && !blocked ? '<button class="btn pri" data-restore>Restore what it replaced</button>' : "") + "</div></div>" +
        '<p>' + applied(v.applied) + "</p>" +
        (blocked ? '<div class="msg warn" style="margin-bottom:12px">Can\'t be restored: ' + d.changedLater.map(function (x) { return esc(x.keys.join(", ")) + " changed again in v" + x.version; }).join("; ") + ". Restore the later version first, so nothing newer is overwritten.</div>" : "") +
        E.table(["Setting", "Before", "After"], v.keys.map(function (k) { return ['<span class="mono small">' + esc(k) + "</span>", '<span class="mono small">' + esc(short(v.before[k])) + "</span>", '<span class="mono small">' + esc(short(v.after[k])) + "</span>"]; }));
    });
  }, { title: "Settings version", perms: ["sys.settings", "sys.modules", "sys.audit"], after: function () {
    var b = $("[data-restore]"); if (!b) return;
    b.onclick = function () {
      E.dialog({ title: "Restore version " + E._cv, ok: "Restore", body: '<div class="form"><p style="margin:0">The settings in this version go back to their “Before” values. Nothing else changes. The restore is saved as a new version.</p><label class="f"><span>Why?</span><input class="in" name="reason" required maxlength="300"></label></div>',
        submit: function (f) { return E.send("POST", "/config/history/" + E._cv + "/restore", { reason: E.formData(f).reason }); } })
        .then(function (r) { if (r) { E.toast(r.message); E.loadMe().then(function () { E.go("/ems/admin/control/history/" + r.version); }); } });
    };
  } });

  /* ---------- HR rules ---------- */
  E.page(/^\/ems\/admin\/control\/hr$/, function () {
    return E.api("GET", "/hr/rules").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var r = d.rules, dis = d.canEdit ? "" : " disabled";
      return '<div class="page-head"><div><h1>HR rules</h1><p class="sub">Used by discipline, promotions and the roster. New records use them; existing records keep what they were given.</p></div></div>' + tabs("/hr") +
        '<form class="card form" id="hrF"><div class="two"><label class="f"><span>Appeal window (days)</span><input class="in" type="number" min="1" max="90" name="appealDays" value="' + r.appealDays + '"' + dis + '></label>' +
        '<label class="f"><span>SOP section for strikes</span><input class="in" name="strikeSection" value="' + esc(r.strikeSection) + '"' + dis + "></label></div>" +
        [1, 2, 3].map(function (n) { return '<label class="f"><span>' + n + " strike" + (n > 1 ? "s" : "") + ' usually means</span><input class="in" name="g' + n + '" maxlength="200" value="' + esc(r.strikeGuide[n]) + '"' + dis + "></label>"; }).join("") +
        '<div class="two"><label class="f"><span>Promotion scorecard (one per line)</span><textarea class="in" rows="7" name="scorecard"' + dis + ">" + esc(r.scorecard.join("\n")) + '</textarea></label>' +
        '<label class="f"><span>Specialisations (one per line; also the roster sheet\'s tick columns)</span><textarea class="in" rows="7" name="specialisations"' + dis + ">" + esc(r.specialisations.join("\n")) + "</textarea></label></div>" +
        (d.canEdit ? '<label class="f"><span>Reason (kept in the history)</span><input class="in" name="reason" maxlength="300"></label><div class="row"><button class="btn pri">Save</button></div>' : '<p class="muted small">Only members with “Configure system settings” can change these.</p>') + "</form>";
    });
  }, { title: "HR rules", perms: ["sys.settings", "sys.modules", "sys.audit"], after: function () {
    var f = $("#hrF"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault();
      var v = E.formData(f), lines = function (t) { return String(t || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean); };
      var btn = $("button", f); E.busy(btn, true);
      E.api("PUT", "/hr/rules", { appealDays: Number(v.appealDays), strikeSection: v.strikeSection, strikeGuide: { 1: v.g1, 2: v.g2, 3: v.g3 }, scorecard: lines(v.scorecard), specialisations: lines(v.specialisations), reason: v.reason })
        .then(function (d) { E.busy(btn, false); E.toast(d.success ? d.message : d.message || "Couldn't save."); });
    };
  } });
})();
